use super::{
    Comparison, DefaultExport, ImportOrExportKind, Intrinsics, Parsed, compare, identifier,
    parse_side, with_module,
};
use crate::{Expr, Function, Language, ProjectFile, ProjectGraph, Shape, Value};
use oxc_ast::ast::{
    Declaration, Expression, ImportDeclarationSpecifier as Specifier, Program, Statement,
    VariableDeclarationKind,
};
use oxc_span::GetSpan;
use serde::Serialize;
use std::{collections::BTreeMap, sync::Arc};

#[derive(Clone, Copy)]
pub struct ModuleSource<'a> {
    pub text: &'a str,
    pub language: Language,
}

#[derive(Clone, Debug, Serialize)]
pub struct Import {
    pub module: String,
    pub export: String,
    pub local: String,
}

#[derive(Default)]
pub(in crate::frontend) struct Imports {
    pub(in crate::frontend) functions: BTreeMap<String, Arc<Function>>,
    pub(in crate::frontend) constants: BTreeMap<String, Value>,
}

struct Module {
    edges: Vec<Import>,
    initializes_constants: bool,
}

struct Linked {
    bindings: Imports,
    depth: usize,
}

pub struct Application<'a> {
    pub(in crate::frontend) initialized: BTreeMap<String, (BTreeMap<String, u32>, bool)>,
    sources: BTreeMap<String, ModuleSource<'a>>,
    modules: BTreeMap<String, Result<Module, String>>,
    links: BTreeMap<String, Result<Linked, String>>,
    exports: BTreeMap<String, Imports>,
    intrinsics: Intrinsics,
    remaining: usize,
}

pub(in crate::frontend) fn resolve(path: &str, specifier: &str) -> Result<String, String> {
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
                        && item.init.is_some()
                })
        }
        _ => false,
    }
}

fn inspect(
    path: &str,
    program: &Program<'_>,
    resolver: &impl Fn(&str, &str) -> Result<String, String>,
) -> Result<Module, String> {
    if program
        .directives
        .iter()
        .any(|d| d.directive != "use strict")
    {
        return Err("application directive outside the strict ESM model".into());
    }
    let mut edges = Vec::new();
    let mut initializes_constants = false;
    for statement in &program.body {
        if let Some(d) = variables(statement) {
            initializes_constants |= d
                .declarations
                .iter()
                .any(|item| !matches!(item.init, Some(Expression::ArrowFunctionExpression(_))));
        }
        match statement {
            Statement::ImportDeclaration(d) => {
                if d.import_kind == ImportOrExportKind::Type {
                    continue;
                }
                if d.phase.is_some() || d.with_clause.is_some() {
                    return Err("import attributes or phases unsupported".into());
                }
                let specifier = d.source.value.as_str().ok_or("invalid module specifier")?;
                let module = resolver(path, specifier)?;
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
    Ok(Module {
        edges,
        initializes_constants,
    })
}

pub(super) fn variables<'a>(
    statement: &'a Statement<'a>,
) -> Option<&'a oxc_ast::ast::VariableDeclaration<'a>> {
    match statement {
        Statement::ExportDeclaration(d) => match &d.declaration {
            Declaration::VariableDeclaration(v) => Some(v),
            _ => None,
        },
        Statement::VariableDeclaration(v) => Some(v),
        _ => None,
    }
}

pub(super) fn inert_data(expression: &Expression<'_>, depth: usize) -> bool {
    use oxc_ast::ast::{ObjectPropertyKind, PropertyKey};
    if depth >= 32 {
        return false;
    }
    let inert = |item| inert_data(item, depth + 1);
    match expression {
        Expression::ArrayExpression(array) => array
            .elements
            .iter()
            .all(|item| item.as_expression().is_some_and(inert)),
        Expression::ObjectExpression(object) => object.properties.iter().all(|item| {
            let ObjectPropertyKind::ObjectProperty(property) = item else {
                return false;
            };
            matches!(
                property.key,
                PropertyKey::StaticIdentifier(_)
                    | PropertyKey::StaticStringLiteral(_)
                    | PropertyKey::StaticNumericLiteral(_)
            ) && inert(&property.value)
        }),
        Expression::NumericLiteral(_)
        | Expression::StringLiteral(_)
        | Expression::BooleanLiteral(_)
        | Expression::NullLiteral(_) => depth > 0,
        Expression::UnaryExpression(u) if depth > 0 && matches!(u.operator.as_str(), "-" | "+") => {
            matches!(u.argument, Expression::NumericLiteral(_))
        }
        _ => false,
    }
}

fn erased<'a>(init: &'a Expression<'a>) -> &'a Expression<'a> {
    match init {
        Expression::TSAsExpression(cast) => &cast.expression,
        Expression::TSSatisfiesExpression(check) => &check.expression,
        _ => init,
    }
}

fn primitive(
    init: &Expression<'_>,
    scoping: &oxc_semantic::Scoping,
    bindings: &Imports,
) -> Result<Value, String> {
    use super::super::{Context, Env, expr};
    let context = Context {
        intrinsics: Intrinsics::None,
        records: false,
        body: &[],
        scoping,
        imports: Some(bindings),
        state: std::cell::RefCell::default(),
    };
    let result = expr(init, &Env::new(), &context, 0, &mut 0)?;
    result.validate(0, 1, &mut 4096, true)?;
    crate::evaluate(&Function { arity: 0, result }, &[])
}

pub(super) fn local_constants(program: &Program<'_>, scoping: &oxc_semantic::Scoping) -> Imports {
    let mut bindings = Imports::default();
    for declaration in program.body.iter().filter_map(variables) {
        if declaration.declare || declaration.kind != VariableDeclarationKind::Const {
            continue;
        }
        for item in &declaration.declarations {
            if let oxc_ast::ast::BindingPattern::BindingIdentifier(id) = &item.id
                && let Some(init) = &item.init
                && let Some(symbol) = id.symbol_id.get()
                && scoping.get_root_binding(id.name) == Some(symbol)
                && !scoping
                    .get_resolved_references(symbol)
                    .any(oxc_semantic::Reference::is_write)
                && let Ok(value) = primitive(erased(init), scoping, &bindings)
            {
                bindings.constants.insert(id.name.to_string(), value);
            }
        }
    }
    bindings
}

fn initialize(source: ModuleSource<'_>, mut bindings: Imports) -> Result<Imports, String> {
    with_module(source.text, source.language, false, |program, scoping| {
        for reserved in Intrinsics::None.reserved() {
            if scoping.get_root_binding((*reserved).into()).is_some() {
                return Err(format!("module shadows reserved name {reserved}"));
            }
        }
        for declaration in program.body.iter().filter_map(variables) {
            for item in &declaration.declarations {
                let oxc_ast::ast::BindingPattern::BindingIdentifier(id) = &item.id else {
                    return Err("expected a simple constant".into());
                };
                let init = item.init.as_ref().ok_or("missing initializer")?;
                let init = erased(init);
                if matches!(init, Expression::ArrowFunctionExpression(_)) || inert_data(init, 0) {
                    continue;
                }
                let value = primitive(init, scoping, &bindings)
                    .map_err(|e| format!("unverified initializer for {}: {e}", id.name))?;
                if bindings
                    .constants
                    .insert(id.name.to_string(), value)
                    .is_some()
                {
                    return Err("duplicate constant".into());
                }
            }
        }
        Ok(bindings)
    })
}

impl<'a> Application<'a> {
    #[must_use]
    pub fn new(sources: BTreeMap<String, ModuleSource<'a>>, intrinsics: Intrinsics) -> Self {
        Self::linked(sources, intrinsics, resolve)
    }

    #[doc = "# Errors\nRejects invalid project configuration and inconsistent runtime paths."]
    pub fn project(
        config: &str,
        files: &BTreeMap<String, ProjectFile<'a>>,
        intrinsics: Intrinsics,
    ) -> Result<(Self, ProjectGraph), String> {
        let graph = ProjectGraph::new(config, files)?;
        let mut sources = BTreeMap::new();
        for (key, file) in files {
            let path = std::path::Path::new(file.path);
            let (extension, language) = match path.extension().and_then(std::ffi::OsStr::to_str) {
                Some("ts") => ("js", Some(Language::TypeScript)),
                Some("mts") => ("mjs", Some(Language::TypeScript)),
                Some("js") => ("js", Some(Language::JavaScript)),
                Some("mjs") => ("mjs", Some(Language::JavaScript)),
                Some("tsx" | "jsx") => ("js", None),
                _ => return Err("unrecognized project module".into()),
            };
            if path.with_extension(extension).to_str() != Some(key.as_str())
                || file.path.ends_with(".d.ts")
                || file.path.ends_with(".d.mts")
            {
                return Err(format!("invalid runtime mapping for {}", file.path));
            }
            if let (Some(text), Some(language)) = (file.text, language) {
                sources.insert(key.clone(), ModuleSource { text, language });
            }
        }
        Ok((
            Self::linked(sources, intrinsics, |p, s| graph.import(p, s)),
            graph,
        ))
    }

    pub(in crate::frontend) fn linked(
        sources: BTreeMap<String, ModuleSource<'a>>,
        intrinsics: Intrinsics,
        resolver: impl Fn(&str, &str) -> Result<String, String> + Sync,
    ) -> Self {
        let modules = sources
            .iter()
            .map(|(path, source)| {
                let result = with_module(source.text, source.language, false, |program, _| {
                    inspect(path, program, &resolver)
                });
                (path.clone(), result)
            })
            .collect();
        Self {
            initialized: BTreeMap::new(),
            sources,
            modules,
            links: BTreeMap::new(),
            exports: BTreeMap::new(),
            intrinsics,
            remaining: 1_000_000,
        }
    }

    #[must_use]
    pub fn initialized_data(&self, path: &str) -> Option<&BTreeMap<String, u32>> {
        self.initialized.get(path).map(|(data, _)| data)
    }

    #[must_use]
    pub fn only_initialized_data(&self, path: &str) -> Option<&BTreeMap<String, u32>> {
        self.initialized
            .get(path)
            .filter(|x| x.1)
            .map(|(data, _)| data)
    }

    #[must_use]
    pub fn imports(&self, path: &str) -> Option<&[Import]> {
        Some(&self.modules.get(path)?.as_ref().ok()?.edges)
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
        let module = self
            .modules
            .get(path)
            .ok_or_else(|| format!("missing module {path}"))?
            .as_ref()
            .map_err(Clone::clone)?;
        let mut bindings = Imports::default();
        let mut depth = 1;
        let initialize_constants = module.initializes_constants;
        for edge in module.edges.clone() {
            depth = depth.max(1 + self.load(&edge.module, stack)?);
            if !self.exports.contains_key(&edge.module) {
                self.cache_exports(&edge.module)?;
            }
            let exports = &self.exports[&edge.module];
            if bindings.functions.contains_key(&edge.local)
                || bindings.constants.contains_key(&edge.local)
            {
                return Err("duplicate import binding".into());
            }
            if let Some(function) = exports.functions.get(&edge.export) {
                bindings.functions.insert(edge.local, Arc::clone(function));
            } else if let Some(value) = exports.constants.get(&edge.export) {
                bindings.constants.insert(edge.local, *value);
            } else {
                return Err(format!(
                    "missing or unsupported scalar import {} from {}",
                    edge.export, edge.module
                ));
            }
        }
        if initialize_constants {
            bindings = initialize(self.sources[path], bindings)?;
        }
        Ok(Linked { bindings, depth })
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
            Some(&linked.bindings),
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
        let mut bindings = Imports::default();
        for (name, draft) in entries {
            let Ok(draft) = draft else { continue };
            if draft.result.shape == Shape::Constant {
                if let [Expr::Literal(value)] = draft.result.values.as_slice() {
                    bindings.constants.insert(name, *value);
                }
            } else if let Ok(f) = draft.finish(None) {
                let size = super::super::metrics(f.function.result()).0;
                self.remaining = self
                    .remaining
                    .checked_sub(size)
                    .ok_or("imported IR exceeds one million nodes")?;
                bindings.functions.insert(name, Arc::new(f.function));
            }
        }
        self.exports.insert(path.to_owned(), bindings);
        Ok(())
    }

    #[doc = "# Errors\nRejects unresolved or cyclic imports and any unverified initialization."]
    pub fn contract_exports(&mut self, path: &str) -> Result<crate::contracts::Routines, String> {
        let isolated;
        let bindings = match self.load(path, &mut Vec::new()) {
            Ok(_) => &self.links[path].as_ref().map_err(Clone::clone)?.bindings,
            Err(_) if self.initialized.contains_key(path) => {
                let source = self.sources[path];
                isolated = with_module(source.text, source.language, false, |program, scope| {
                    Ok(local_constants(program, scope))
                })?;
                &isolated
            }
            Err(e) => return Err(e),
        };
        let source = self.sources[path];
        crate::contracts::lower_linked(
            source.text,
            source.language,
            self.intrinsics,
            Some(bindings),
            None,
        )
    }

    #[doc = "# Errors\nRejects unresolved or cyclic imports and any unverified initialization."]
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
