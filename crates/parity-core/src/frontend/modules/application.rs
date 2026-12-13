use super::{
    Comparison, DefaultExport, ImportOrExportKind, Intrinsics, Parsed, compare, identifier,
    parse_side, with_module,
};
use crate::{Expr, Function, Language};
use oxc_ast::ast::{
    Declaration, Expression, ImportDeclarationSpecifier as Specifier, Program, Statement,
    VariableDeclarationKind,
};
use oxc_span::GetSpan;
use serde::Serialize;
use std::{collections::BTreeMap, sync::Arc};

/// One immutable snapshot file, keyed by its relative runtime ESM path.
#[derive(Clone, Copy)]
pub struct ModuleSource<'a> {
    /// Source text before erasure.
    pub text: &'a str,
    /// Grammar of this snapshot.
    pub language: Language,
}

/// A statically resolved runtime import.
#[derive(Clone, Debug, Serialize)]
pub struct Import {
    /// Resolved path in this snapshot.
    pub module: String,
    /// Public binding in the dependency.
    pub export: String,
    /// Local alias.
    pub local: String,
}

pub(in crate::frontend) type Imports = BTreeMap<String, Arc<Function>>;

struct Linked {
    functions: Imports,
    depth: usize,
}

/// Closed, acyclic module graph for one snapshot. No cross-snapshot cache.
pub struct Application<'a> {
    sources: BTreeMap<String, ModuleSource<'a>>,
    edges: BTreeMap<String, Result<Vec<Import>, String>>,
    links: BTreeMap<String, Result<Linked, String>>,
    exports: BTreeMap<String, Imports>,
    intrinsics: Intrinsics,
    remaining: usize,
}

fn resolve(path: &str, specifier: &str) -> Result<String, String> {
    if !(specifier.starts_with("./") || specifier.starts_with("../"))
        || !matches!(specifier.rsplit_once('.'), Some((_, "js" | "mjs")))
        || !specifier
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"./_-".contains(&c))
    {
        return Err("expected a relative .js or .mjs import with a simple path".into());
    }
    let mut parts: Vec<_> = path.split('/').collect();
    parts.pop();
    for part in specifier.split('/') {
        match part {
            "." => (),
            ".." => {
                parts.pop().ok_or("import leaves the application root")?;
            }
            "" => return Err("empty import path segment".into()),
            other => parts.push(other),
        }
    }
    Ok(parts.join("/"))
}

fn pure_binding(d: &Declaration<'_>) -> bool {
    match d {
        Declaration::TSTypeAliasDeclaration(_) | Declaration::TSInterfaceDeclaration(_) => true,
        Declaration::FunctionDeclaration(f) => !f.declare && f.body.is_some(),
        Declaration::VariableDeclaration(v) => {
            !v.declare
                && v.kind == VariableDeclarationKind::Const
                && v.declarations.iter().all(|item| {
                    matches!(item.id, oxc_ast::ast::BindingPattern::BindingIdentifier(_))
                        && matches!(item.init, Some(Expression::ArrowFunctionExpression(_)))
                })
        }
        _ => false,
    }
}

fn inspect(path: &str, program: &Program<'_>) -> Result<Vec<Import>, String> {
    if program
        .directives
        .iter()
        .any(|d| d.directive != "use strict")
    {
        return Err("application directive outside the strict ESM model".into());
    }
    let mut edges = Vec::new();
    for statement in &program.body {
        match statement {
            Statement::ImportDeclaration(d) => {
                if d.import_kind == ImportOrExportKind::Type {
                    continue;
                }
                if d.phase.is_some() || d.with_clause.is_some() {
                    return Err("import attributes or phases unsupported".into());
                }
                let module = resolve(
                    path,
                    d.source.value.as_str().ok_or("invalid module specifier")?,
                )?;
                let before = edges.len();
                for spec in d
                    .specifiers
                    .as_ref()
                    .ok_or("bare runtime import unsupported")?
                {
                    let (export, local) = match spec {
                        Specifier::ImportSpecifier(s)
                            if s.import_kind == ImportOrExportKind::Type =>
                        {
                            continue;
                        }
                        Specifier::ImportSpecifier(s) => {
                            (identifier(&s.imported)?, s.local.name.as_str())
                        }
                        Specifier::ImportDefaultSpecifier(s) => ("default", s.local.name.as_str()),
                        Specifier::ImportNamespaceSpecifier(_) => {
                            return Err("namespace import unsupported".into());
                        }
                    };
                    edges.push(Import {
                        module: module.clone(),
                        export: export.to_owned(),
                        local: local.to_owned(),
                    });
                }
                if before == edges.len() {
                    return Err("bare runtime import unsupported".into());
                }
            }
            Statement::ExportDeclaration(d) if pure_binding(&d.declaration) => (),
            Statement::ExportDefaultDeclaration(d)
                if matches!(
                    &d.declaration,
                    DefaultExport::FunctionDeclaration(_)
                        | DefaultExport::ArrowFunctionExpression(_)
                ) => {}
            Statement::ExportNamedDeclaration(_) | Statement::EmptyStatement(_) => (),
            s if s.as_declaration().is_some_and(pure_binding) => (),
            _ => {
                return Err(format!(
                    "unverified module initialization at {:?}",
                    statement.span()
                ));
            }
        }
    }
    if edges.len() > 32 {
        return Err("over 32 imports in a module".into());
    }
    Ok(edges)
}

impl<'a> Application<'a> {
    /// Index static import edges and check initialization independently of export lowering.
    #[must_use]
    pub fn new(sources: BTreeMap<String, ModuleSource<'a>>, intrinsics: Intrinsics) -> Self {
        let edges = sources
            .iter()
            .map(|(path, source)| {
                let result = with_module(source.text, source.language, false, |program, _| {
                    inspect(path, program)
                });
                (path.clone(), result)
            })
            .collect();
        Self {
            sources,
            edges,
            links: BTreeMap::new(),
            exports: BTreeMap::new(),
            intrinsics,
            remaining: 1_000_000,
        }
    }

    /// Direct bindings in source order when the initialization check succeeded.
    #[must_use]
    pub fn imports(&self, path: &str) -> Option<&[Import]> {
        self.edges.get(path)?.as_ref().ok().map(Vec::as_slice)
    }

    fn load(&mut self, path: &str, stack: &mut Vec<String>) -> Result<usize, String> {
        if stack.len() >= 32 {
            return Err("import graph exceeds 32 levels".into());
        }
        if stack.iter().any(|key| key == path) {
            return Err(format!("cyclic import at {path}"));
        }
        if !self.links.contains_key(path) {
            stack.push(path.to_owned());
            let linked = self.link(path, stack);
            stack.pop();
            self.links.insert(path.to_owned(), linked);
        }
        let linked = self.links[path].as_ref().map_err(Clone::clone)?;
        if stack.len() + linked.depth > 32 {
            return Err("import graph exceeds 32 levels".into());
        }
        Ok(linked.depth)
    }

    fn link(&mut self, path: &str, stack: &mut Vec<String>) -> Result<Linked, String> {
        let edges = self
            .edges
            .get(path)
            .ok_or_else(|| format!("missing module {path}"))?
            .clone()?;
        let mut functions = Imports::new();
        let mut depth = 1;
        for edge in edges {
            depth = depth.max(1 + self.load(&edge.module, stack)?);
            if !self.exports.contains_key(&edge.module) {
                self.cache_exports(&edge.module)?;
            }
            let function = self.exports[&edge.module]
                .get(&edge.export)
                .ok_or_else(|| {
                    format!(
                        "missing or unsupported scalar import {} from {}",
                        edge.export, edge.module
                    )
                })?;
            if functions.insert(edge.local, Arc::clone(function)).is_some() {
                return Err("duplicate import binding".into());
            }
        }
        Ok(Linked { functions, depth })
    }

    fn parse(&self, path: &str, records: bool) -> Result<Parsed, String> {
        let source = self.sources[path];
        let linked = self.links[path].as_ref().map_err(Clone::clone)?;
        let parsed = parse_side(
            source.text,
            source.language,
            None,
            self.intrinsics,
            records,
            Some(&linked.functions),
        )?;
        if matches!(parsed, Parsed::Single(_)) {
            return Err("expected public application exports".into());
        }
        Ok(parsed)
    }

    fn cache_exports(&mut self, path: &str) -> Result<(), String> {
        let Parsed::Exports(entries) = self.parse(path, false)? else {
            return Err("no importable exports".into());
        };
        let mut functions = Imports::new();
        for (name, draft) in entries {
            if let Ok(f) = draft.and_then(|d| d.finish(None)) {
                let size = super::super::metrics(f.function.result()).0;
                self.remaining = self
                    .remaining
                    .checked_sub(size)
                    .ok_or("imported IR exceeds one million nodes")?;
                functions.insert(name, Arc::new(f.function));
            }
        }
        self.exports.insert(path.to_owned(), functions);
        Ok(())
    }

    /// Resolve both graphs independently before comparing the public operations at a path.
    ///
    /// # Errors
    /// Rejects unresolved or cyclic imports and any unverified initialization.
    pub fn compare(
        &mut self,
        other: &mut Self,
        path: &str,
        records: bool,
    ) -> Result<Comparison, String> {
        if self.intrinsics != other.intrinsics {
            return Err("incompatible application assumptions".into());
        }
        self.load(path, &mut Vec::new())
            .map_err(|e| format!("original: {e}"))?;
        other
            .load(path, &mut Vec::new())
            .map_err(|e| format!("candidate: {e}"))?;
        let a = self
            .parse(path, records)
            .map_err(|e| format!("original: {e}"))?;
        let b = other
            .parse(path, records)
            .map_err(|e| format!("candidate: {e}"))?;
        compare(a, b, false)
    }
}

pub(in crate::frontend) fn instantiate(
    function: &Function,
    args: &[Expr],
    depth: usize,
    nodes: &mut usize,
) -> Result<Expr, String> {
    if args.len() != function.arity() {
        return Err("import arity mismatch".into());
    }
    *nodes -= 1;
    substitute(function.result(), args, depth, nodes)
}

fn substitute(expr: &Expr, args: &[Expr], depth: usize, nodes: &mut usize) -> Result<Expr, String> {
    if depth >= 128 || *nodes >= 4096 {
        return Err("import expansion exceeds IR budget".into());
    }
    if let Expr::Input(i) = expr {
        let value = &args[*i];
        let (size, height) = super::super::metrics(value);
        *nodes += size;
        if *nodes > 4096 || depth + height > 128 {
            return Err("expanded argument exceeds IR budget".into());
        }
        return Ok(value.clone());
    }
    *nodes += 1;
    let mut child = |x| substitute(x, args, depth + 1, nodes).map(Box::new);
    Ok(match expr {
        Expr::Input(_) => unreachable!(),
        Expr::Literal(v) => Expr::Literal(*v),
        Expr::Unary(op, a) => Expr::Unary(*op, child(a)?),
        Expr::Binary(op, a, b) => Expr::Binary(*op, child(a)?, child(b)?),
        Expr::Select(t, a, b) => Expr::Select(child(t)?, child(a)?, child(b)?),
    })
}
