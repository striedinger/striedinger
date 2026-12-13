use super::{
    Component, Components, Declaration, ExportDefaultDeclarationKind, ImportOrExportKind,
    JsxComparison, Program, Scoping, Specifier, Statement, components, grammar, pair, with_grammar,
};
use crate::{Import, ProjectFile, ProjectGraph, frontend::modules::identifier};
use std::collections::BTreeMap;

mod expand;

struct Module {
    exports: BTreeMap<String, Component>,
    edges: Vec<Import>,
    height: usize,
}

pub struct JsxProject<'a> {
    graph: &'a ProjectGraph,
    files: BTreeMap<String, ProjectFile<'a>>,
    cache: BTreeMap<String, Result<Module, String>>,
}

fn imports(
    path: &str,
    graph: &ProjectGraph,
    declaration: &oxc_ast::ast::ImportDeclaration<'_>,
    edges: &mut Vec<Import>,
) -> Result<(), String> {
    if declaration.phase.is_some() || declaration.with_clause.is_some() {
        return Err("unsupported JSX import attributes or phase".into());
    }
    if declaration.import_kind == ImportOrExportKind::Type {
        return Ok(());
    }
    let request = declaration
        .source
        .value
        .as_str()
        .ok_or("invalid JSX module specifier")?;
    let module = if request == "react" {
        "react".to_owned()
    } else {
        graph.import(path, request)?
    };
    let before = edges.len();
    for specifier in declaration.specifiers.iter().flatten() {
        let (export, local) = match specifier {
            Specifier::ImportSpecifier(item) if item.import_kind == ImportOrExportKind::Type => {
                continue;
            }
            Specifier::ImportSpecifier(item) => (identifier(&item.imported)?, item.local.name),
            Specifier::ImportDefaultSpecifier(item) => ("default", item.local.name),
            Specifier::ImportNamespaceSpecifier(_) => return Err("namespace JSX import".into()),
        };
        if module == "react" && !matches!(export, "useState" | "useMemo") {
            return Err("unmodeled React export".into());
        }
        edges.push(Import {
            module: module.clone(),
            export: export.to_owned(),
            local: local.to_string(),
        });
    }
    if edges.len() == before || edges.len() > 32 {
        return Err("bare import or JSX import budget exceeded".into());
    }
    Ok(())
}

fn inspect(
    path: &str,
    graph: &ProjectGraph,
    program: &Program<'_>,
    scope: &Scoping,
) -> Result<Module, String> {
    if program
        .directives
        .iter()
        .any(|d| d.directive != "use strict")
    {
        return Err("framework directives outside linked JSX semantics".into());
    }
    let mut declarations = components(program, scope)?;
    let mut edges = Vec::new();
    let mut exports = BTreeMap::new();
    for statement in &program.body {
        let (function, default) = match statement {
            Statement::ImportDeclaration(d) => {
                imports(path, graph, d, &mut edges)?;
                continue;
            }
            Statement::ExportDeclaration(d) => match &d.declaration {
                Declaration::FunctionDeclaration(f) => (f, false),
                Declaration::TSTypeAliasDeclaration(_) | Declaration::TSInterfaceDeclaration(_) => {
                    continue;
                }
                _ => return Err("expected only component exports".into()),
            },
            Statement::ExportDefaultDeclaration(d) => match &d.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(f) => (f, true),
                _ => return Err("expected named default component".into()),
            },
            Statement::EmptyStatement(_)
            | Statement::TSTypeAliasDeclaration(_)
            | Statement::TSInterfaceDeclaration(_) => continue,
            _ => return Err("unsupported JSX initialization or export surface".into()),
        };
        let name = function
            .id
            .as_ref()
            .ok_or("anonymous component export")?
            .name
            .as_str();
        let exported = if default { "default" } else { name };
        let component = declarations
            .remove(name)
            .ok_or("expected a named uppercase function component")??;
        if exports.insert(exported.to_owned(), component).is_some() {
            return Err("ambiguous JSX export".into());
        }
    }
    if exports.is_empty() || !declarations.is_empty() {
        return Err("expected a nonempty closed component module".into());
    }
    Ok(Module {
        exports,
        edges,
        height: 1,
    })
}

impl<'a> JsxProject<'a> {
    #[must_use]
    pub fn new(
        graph: &'a ProjectGraph,
        files: impl IntoIterator<Item = (String, ProjectFile<'a>)>,
    ) -> Option<Self> {
        (graph.react_jsx && !graph.inherited).then(|| Self {
            graph,
            files: files.into_iter().collect(),
            cache: BTreeMap::new(),
        })
    }

    fn compile(&mut self, path: &str, depth: usize) -> Result<Module, String> {
        let file = self.files.get(path).ok_or("expected local JSX module")?;
        let text = file.text.ok_or("missing JSX source")?;
        if !matches!(file.path.rsplit_once('.'), Some((_, "tsx" | "jsx")))
            || text.to_ascii_lowercase().contains("@jsx")
        {
            return Err("expected JSX source without pragmas".into());
        }
        let mut module = with_grammar(text, grammar(file.path)?, false, |program, scope| {
            inspect(path, self.graph, program, scope)
        })?;
        for edge in &module.edges {
            if edge.module == "react" {
                continue;
            }
            self.load(&edge.module, depth + 1)?;
            let dependency = self.module(&edge.module)?;
            if !dependency.exports.contains_key(&edge.export) {
                return Err(format!(
                    "missing component export {} from {}",
                    edge.export, edge.module
                ));
            }
            module.height = module.height.max(1 + dependency.height);
            if module.height > 32 {
                return Err("JSX dependency depth exceeded".into());
            }
        }
        Ok(module)
    }

    fn load(&mut self, path: &str, depth: usize) -> Result<(), String> {
        if depth > 32 {
            return Err("JSX dependency depth exceeded".into());
        }
        if !self.cache.contains_key(path) {
            self.cache
                .insert(path.to_owned(), Err("cyclic JSX import".into()));
            let result = self.compile(path, depth);
            if depth > 1 && result.is_err() {
                self.cache.remove(path);
                result?;
            } else {
                self.cache.insert(path.to_owned(), result);
            }
        }
        self.module(path).map(|_| ())
    }

    fn module(&self, path: &str) -> Result<&Module, String> {
        self.cache
            .get(path)
            .ok_or("unlinked component")?
            .as_ref()
            .map_err(Clone::clone)
    }

    fn lower(&mut self, path: &str) -> Result<Components, String> {
        self.load(path, 1)?;
        self.module(path)?
            .exports
            .iter()
            .map(|(name, component)| {
                let expanded = expand::component(self, path, component)?;
                Ok((name.clone(), Ok(expanded)))
            })
            .collect()
    }

    #[doc = "# Errors\nRejects unresolved dependencies, effects, dynamic component instances and resource overruns."]
    pub fn compare(
        &mut self,
        other: &mut Self,
        path: &str,
    ) -> Result<BTreeMap<String, Result<JsxComparison, String>>, String> {
        let left = self.lower(path).map_err(|e| format!("original: {e}"))?;
        let right = other.lower(path).map_err(|e| format!("candidate: {e}"))?;
        if !left.keys().eq(right.keys()) {
            return Err("different public JSX export sets".into());
        }
        Ok(pair(left, right))
    }

    #[must_use]
    pub fn imports(&self, path: &str) -> Option<&[Import]> {
        Some(&self.module(path).ok()?.edges)
    }
}
