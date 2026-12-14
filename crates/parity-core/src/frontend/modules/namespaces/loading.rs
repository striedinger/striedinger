use super::{
    NamespaceIndex, Program, Statement,
    functions::{FunctionDeclaration, Observation},
    project,
};
use oxc_ast::ast::ImportDeclarationSpecifier as Specifier;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, VecDeque};

const MAX_PROVIDERS: usize = 16;
const MAX_MODULES: usize = 64;
const MAX_REQUESTS: usize = 32;

pub(super) struct Request {
    specifier: String,
    span: [u32; 2],
    imports: Option<BTreeSet<String>>,
}

#[derive(Serialize)]
struct Edge {
    specifier: String,
    span: [u32; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    target: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    imports: Option<BTreeSet<String>>,
}

#[derive(Serialize)]
pub struct LoadingModule {
    pub path: String,
    requests: Vec<Edge>,
}

#[derive(Serialize)]
pub struct LoadingPlan {
    pub side: usize,
    pub denied: String,
    pub graphs: [Vec<LoadingModule>; 2],
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub providers: BTreeMap<String, BTreeSet<String>>,
}

#[derive(Serialize)]
pub struct FunctionPlan<'a> {
    export: &'a str,
    declarations: [&'a FunctionDeclaration; 2],
    pub graphs: [Vec<LoadingModule>; 2],
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    providers: BTreeMap<String, BTreeSet<String>>,
}

impl FunctionPlan<'_> {
    #[must_use]
    pub fn predictions(&self) -> [Observation<'_>; 2] {
        self.declarations.map(FunctionDeclaration::observation)
    }
}

fn bare(specifier: &str) -> bool {
    let text = specifier.strip_prefix('@').unwrap_or(specifier);
    (!specifier.starts_with('@') || text.contains('/'))
        && text.split('/').all(|s| {
            s.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_')
                && s.bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
        })
}

fn collect_names(stmt: &Statement<'_>, names: &mut BTreeSet<String>) -> Option<()> {
    let mut add = |name: &str| {
        if name.len() > 128 || !name.is_ascii() {
            return None;
        }
        names.insert(name.to_owned());
        (names.len() <= 32).then_some(())
    };
    match stmt {
        Statement::ImportDeclaration(d) => {
            for item in d.specifiers.iter().flatten() {
                match item {
                    Specifier::ImportSpecifier(s) => add(super::identifier(&s.imported).ok()?)?,
                    Specifier::ImportDefaultSpecifier(_) => add("default")?,
                    Specifier::ImportNamespaceSpecifier(_) => (),
                }
            }
        }
        Statement::ExportFromDeclaration(d) => {
            for item in &d.specifiers {
                add(super::identifier(&item.local).ok()?)?;
            }
        }
        Statement::ExportAllDeclaration(_) => (),
        _ => return None,
    }
    Some(())
}

fn providers(graphs: &[Vec<LoadingModule>; 2]) -> Option<BTreeMap<String, BTreeSet<String>>> {
    let mut providers = BTreeMap::<String, BTreeSet<String>>::new();
    for edge in graphs.iter().flatten().flat_map(|m| &m.requests) {
        if let Some(imports) = &edge.imports {
            let names = providers.entry(edge.specifier.clone()).or_default();
            names.extend(imports.iter().cloned());
            if names.len() > 32 || providers.len() > MAX_PROVIDERS {
                return None;
            }
        }
    }
    Some(providers)
}

pub(super) fn requests(program: &Program<'_>) -> Option<Vec<Request>> {
    let mut items = Vec::<Request>::new();
    for stmt in &program.body {
        let literal = match stmt {
            Statement::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                &d.source
            }
            Statement::ExportFromDeclaration(d) if d.with_clause.is_none() => &d.source,
            Statement::ExportAllDeclaration(d) if d.with_clause.is_none() => &d.source,
            Statement::ImportDeclaration(_)
            | Statement::ExportFromDeclaration(_)
            | Statement::ExportAllDeclaration(_) => return None,
            _ => continue,
        };
        let specifier = literal.value.as_str()?;
        let local = specifier.starts_with("./") || specifier.starts_with("../");
        if !project::safe(specifier)
            || (!local && !bare(specifier))
            || specifier
                .split('/')
                .next_back()
                .is_none_or(|s| matches!(s, "" | "." | ".."))
        {
            return None;
        }
        let item = if let Some(r) = items.iter_mut().find(|r| r.specifier == specifier) {
            r
        } else {
            if items.len() == MAX_REQUESTS {
                return None;
            }
            items.push(Request {
                specifier: specifier.into(),
                span: [literal.span.start, literal.span.end],
                imports: (!local).then(BTreeSet::new),
            });
            items.last_mut()?
        };
        if let Some(names) = &mut item.imports {
            collect_names(stmt, names)?;
        }
    }
    Some(items)
}

impl NamespaceIndex {
    #[must_use]
    pub fn render_graph(&self, path: &str) -> Option<Vec<LoadingModule>> {
        if self.truncated || !project::safe(path) {
            return None;
        }
        self.graph(path, self.edges(path)?)
    }

    fn edges(&self, path: &str) -> Option<Vec<Edge>> {
        let requests = self.modules.get(path)?.requests.as_ref()?;
        requests
            .iter()
            .map(|r| {
                let target = if r.imports.is_some() {
                    None
                } else {
                    let base = project::request_path(&BTreeMap::new(), path, &r.specifier).ok()?;
                    let target = project::resolve_runtime(&self.modules, base).ok()?;
                    if target.len() > 1024 {
                        return None;
                    }
                    Some(target)
                };
                Some(Edge {
                    imports: r.imports.clone(),
                    specifier: r.specifier.clone(),
                    span: r.span,
                    target,
                })
            })
            .collect()
    }

    fn graph(&self, root: &str, requests: Vec<Edge>) -> Option<Vec<LoadingModule>> {
        let mut queue = VecDeque::new();
        let mut seen = BTreeSet::from([root.to_owned()]);
        let mut graph = Vec::new();
        let mut current = LoadingModule {
            path: root.to_owned(),
            requests,
        };
        loop {
            for target in current.requests.iter().filter_map(|e| e.target.as_ref()) {
                if seen.insert(target.clone()) {
                    if seen.len() > MAX_MODULES {
                        return None;
                    }
                    queue.push_back(target.clone());
                }
            }
            graph.push(current);
            let Some(path) = queue.pop_front() else {
                return Some(graph);
            };
            current = LoadingModule {
                requests: self.edges(&path)?,
                path,
            };
        }
    }

    #[must_use]
    pub fn function_plan<'a>(&'a self, other: &'a Self, path: &str) -> Option<FunctionPlan<'a>> {
        if self.truncated || other.truncated || !project::safe(path) {
            return None;
        }
        let left = self.modules.get(path)?;
        let right = other.modules.get(path)?;
        let (export, declarations) = left.functions.iter().find_map(|(key, a)| {
            let b = right.functions.get(key)?;
            (a.observation() != b.observation()).then_some((key.as_str(), [a, b]))
        })?;
        let a = self.edges(path)?;
        let b = other.edges(path)?;
        if !a
            .iter()
            .map(|e| (&e.specifier, &e.target))
            .eq(b.iter().map(|e| (&e.specifier, &e.target)))
        {
            return None;
        }
        let graphs = [self.graph(path, a)?, other.graph(path, b)?];
        Some(FunctionPlan {
            export,
            declarations,
            providers: providers(&graphs)?,
            graphs,
        })
    }

    #[must_use]
    pub fn loading_plan(&self, other: &Self, path: &str) -> Option<LoadingPlan> {
        if self.truncated || other.truncated || !project::safe(path) {
            return None;
        }
        let left = self.modules.get(path)?.requests.as_ref()?;
        let right = other.modules.get(path)?.requests.as_ref()?;
        if left.len() == right.len() {
            return None;
        }
        let a = self.edges(path)?;
        let b = other.edges(path)?;
        let (side, larger, smaller) = if a.len() > b.len() {
            (0, &a, &b)
        } else {
            (1, &b, &a)
        };
        if !smaller.iter().all(|x| {
            larger
                .iter()
                .any(|y| x.specifier == y.specifier && x.target == y.target)
        }) {
            return None;
        }
        if larger
            .iter()
            .any(|y| y.target.is_none() && !smaller.iter().any(|x| x.specifier == y.specifier))
        {
            return None;
        }
        let denied = larger
            .iter()
            .find(|y| !smaller.iter().any(|x| x.specifier == y.specifier))?
            .specifier
            .clone();
        let graphs = [self.graph(path, a)?, other.graph(path, b)?];
        Some(LoadingPlan {
            side,
            denied,
            providers: providers(&graphs)?,
            graphs,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::index_runtime;
    use std::fmt::Write;

    fn plan(a: &str, b: &str) -> Option<LoadingPlan> {
        let mut indices = [NamespaceIndex::default(), NamespaceIndex::default()];
        for (index, root) in indices.iter_mut().zip([a, b]) {
            index_runtime(
                [
                    ("r.js", root),
                    ("x.js", "export * from './y'"),
                    ("y.js", "import './x'; export const n=1"),
                ]
                .into_iter(),
                None,
                Some(index),
            )
            .unwrap();
        }
        indices[0].loading_plan(&indices[1], "r.js")
    }

    #[test]
    fn requests_follow_source_order_and_preserve_referrer_identity() {
        let a = "import './x'; import('./y')";
        let b = "export * as y from './y'; export {n} from './x'; import './y'";
        let pair = plan(a, b).unwrap();
        assert_eq!(pair.side, 1);
        assert_eq!(pair.denied, "./y");
        assert_eq!(pair.graphs[0].len(), 3);
        let root = &pair.graphs[1][0];
        assert_eq!(root.requests.len(), 2);
        assert_eq!(root.requests[0].target.as_deref(), Some("y.js"));
        assert_eq!(root.requests[0].span, [19, 24]);
        assert_eq!(plan(b, a).unwrap().side, 0);
    }

    #[test]
    fn one_host_covers_both_graphs_and_repeated_requests() {
        let a = "import d, {b as c} from '@pkg/x';export {a as y} from '@pkg/x';import 'side'";
        let b =
            "import * as ns from '@pkg/x';import 'side';import './x';import {z,b} from '@pkg/x'";
        for pair in [plan(a, b).unwrap(), plan(b, a).unwrap()] {
            assert_eq!(pair.denied, "./x");
            assert_eq!(pair.providers.len(), 2);
            assert_eq!(
                pair.providers["@pkg/x"]
                    .iter()
                    .map(String::as_str)
                    .collect::<Vec<_>>(),
                ["a", "b", "default", "z"]
            );
            assert!(pair.providers["side"].is_empty());
            assert_eq!(pair.graphs[pair.side].len(), 3);
            assert_eq!(pair.graphs[1 - pair.side].len(), 1);
        }
    }

    #[test]
    fn external_contract_is_bounded_and_only_relative_requests_can_be_denied() {
        for name in [
            "", "@", "@x", "node:fs", "/abs", "a//b", "pkg/../x", "pkg?x", "pkg#x", "#pkg",
            "http://a",
        ] {
            let a = format!("import '{name}';");
            assert!(plan(&a, &format!("{a}import './x'")).is_none());
        }
        let names = (0..32)
            .map(|i| format!("a{i}"))
            .collect::<Vec<_>>()
            .join(",");
        let a = format!("import {{{names}}} from 'p';");
        assert!(plan(&a, "import 'p';import './x'").is_some());
        assert!(plan(&a, "import {extra} from 'p';import './x'").is_none());
        assert!(plan(&a, "import 'new';import 'p';import './x'").is_none());
    }

    fn graph_plan(nodes: usize, width: usize) -> Option<LoadingPlan> {
        let paths: Vec<_> = (0..nodes).map(|i| format!("m{i}.js")).collect();
        let mut modules: Vec<_> = (0..nodes)
            .map(|i| format!("import './m{}'", (i + 1) % nodes))
            .collect();
        modules[0].clear();
        for i in 1..=width {
            write!(modules[0], "import './m{i}';").unwrap();
        }
        let mut indices = [NamespaceIndex::default(), NamespaceIndex::default()];
        for index in &mut indices {
            index_runtime(
                paths
                    .iter()
                    .zip(&modules)
                    .map(|(p, m)| (p.as_str(), m.as_str())),
                None,
                Some(index),
            )
            .unwrap();
            modules[0].push_str("import './m0';");
        }
        indices[0].loading_plan(&indices[1], "m0.js")
    }

    #[test]
    fn wide_and_deep_cyclic_graphs_must_be_complete() {
        let plan = graph_plan(64, 31).unwrap();
        assert_eq!(plan.denied, "./m0");
        for graph in &plan.graphs {
            assert_eq!(graph.len(), 64);
            for (i, module) in graph.iter().enumerate() {
                assert_eq!(module.path, format!("m{i}.js"));
            }
        }
        assert!(graph_plan(65, 31).is_none());
        assert!(graph_plan(64, 32).is_none());
    }

    #[test]
    fn request_changes_must_be_a_strict_local_extension() {
        for (a, b) in [
            ("import './x'", "import './y'"),
            ("import './x'", "import './x';import './x'"),
            ("import './x'", "import './y'; import './y.js'"),
            ("", "import('./x')"),
            ("", "import '../x'"),
            ("", "import 'pkg'"),
            ("", "import './x' with {type:'json'}"),
            ("", "export * from './missing'"),
            ("", "export {n} from './y' with {type:'json'}"),
        ] {
            assert!(plan(a, b).is_none(), "{a} -> {b}");
        }
    }
}
