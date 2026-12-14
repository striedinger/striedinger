use super::{
    BindingPattern, Declaration, DefaultExport, Program, Statement,
    application::{inert_data, variables},
    exports, identifier,
};
use crate::frontend::project;
use oxc_ast::ast::{Expression, ImportDeclarationSpecifier, VariableDeclarationKind};
use std::collections::{BTreeMap, BTreeSet};

mod functions;
mod loading;
pub use loading::{FunctionPlan, LoadingModule, LoadingPlan};

struct IndexedModule {
    surface: Option<Surface>,
    functions: BTreeMap<String, functions::FunctionDeclaration>,
    requests: Option<Vec<loading::Request>>,
}

struct Surface {
    names: Vec<String>,
    requests: BTreeMap<String, BTreeSet<String>>,
}

#[derive(Default)]
pub struct NamespaceIndex {
    modules: BTreeMap<String, IndexedModule>,
    truncated: bool,
}

pub struct NamespacePair<'a> {
    pub path: &'a str,
    pub original: &'a [String],
    pub candidate: &'a [String],
    pub imports: [BTreeMap<String, String>; 2],
}

fn surface(program: &Program<'_>) -> Option<Surface> {
    let mut requests = BTreeMap::<String, BTreeSet<String>>::new();
    for stmt in &program.body {
        if let Some(v) = variables(stmt) {
            if v.kind != VariableDeclarationKind::Const
                || !v.declarations.iter().all(|d| {
                    matches!(d.id, BindingPattern::BindingIdentifier(_))
                        && d.init.as_ref().is_some_and(|expr| {
                            matches!(
                                expr,
                                Expression::ArrowFunctionExpression(_)
                                    | Expression::FunctionExpression(_)
                            ) || inert_data(expr, 1)
                        })
                })
            {
                return None;
            }
            continue;
        }
        match stmt {
            Statement::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                let text = d.source.value.as_str()?;
                let tail = text
                    .strip_prefix("./")
                    .unwrap_or_else(|| text.trim_start_matches("../"));
                if !text.starts_with("./") && !text.starts_with("../")
                    || tail.split('/').any(|p| matches!(p, "" | "." | ".."))
                {
                    return None;
                }
                let names = requests.entry(text.to_owned()).or_default();
                for spec in d.specifiers.as_ref()? {
                    let ImportDeclarationSpecifier::ImportSpecifier(s) = spec else {
                        return None;
                    };
                    names.insert(identifier(&s.imported).ok()?.to_owned());
                }
                if requests.len() > 8 {
                    return None;
                }
            }
            Statement::FunctionDeclaration(_) | Statement::ExportNamedDeclaration(_) => (),
            Statement::ExportDeclaration(d)
                if matches!(d.declaration, Declaration::FunctionDeclaration(_)) => {}
            Statement::ExportDefaultDeclaration(d)
                if matches!(
                    d.declaration,
                    DefaultExport::FunctionDeclaration(_)
                        | DefaultExport::ArrowFunctionExpression(_)
                ) => {}
            _ => return None,
        }
    }
    let names = exports(program).ok()?.into_keys().collect::<Vec<_>>();
    names
        .iter()
        .all(|n| n.is_ascii() && n.len() <= 128)
        .then_some(Surface { names, requests })
}

impl NamespaceIndex {
    pub(in crate::frontend) fn add(&mut self, path: &str, program: &Program<'_>) {
        if self.modules.len() >= 20_000
            || path.len() > 1024
            || self
                .modules
                .insert(
                    path.to_owned(),
                    IndexedModule {
                        surface: surface(program),
                        functions: functions::index(program),
                        requests: loading::requests(program),
                    },
                )
                .is_some()
        {
            self.truncated = true;
        }
    }

    fn imports(
        &self,
        path: &str,
        item: &Surface,
        other: &Self,
    ) -> Option<BTreeMap<String, String>> {
        let mut result = BTreeMap::new();
        for (specifier, imports) in &item.requests {
            let id = project::request_path(&BTreeMap::new(), path, specifier).ok()?;
            let target = project::resolve_runtime(&self.modules, id.clone()).ok()?;
            if (target != id && target != format!("{id}.js"))
                || project::resolve_runtime(&other.modules, id.clone()).ok()? != target
            {
                return None;
            }
            let module = self.modules.get(&target)?.surface.as_ref()?;
            if !module.requests.is_empty()
                || !imports.iter().all(|name| module.names.contains(name))
            {
                return None;
            }
            if result.values().any(|p| p == &target) || result.insert(id, target).is_some() {
                return None;
            }
        }
        Some(result)
    }

    pub fn differences<'a>(&'a self, other: &'a Self) -> impl Iterator<Item = NamespacePair<'a>> {
        self.modules.iter().filter_map(move |(path, original)| {
            let left = original.surface.as_ref()?;
            let right = other.modules.get(path)?.surface.as_ref()?;
            if self.truncated || other.truncated || left.names == right.names {
                return None;
            }
            Some(NamespacePair {
                path,
                original: &left.names,
                candidate: &right.names,
                imports: [
                    self.imports(path, left, other)?,
                    other.imports(path, right, self)?,
                ],
            })
        })
    }
}
