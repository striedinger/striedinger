use super::{NamespaceIndex, Program, Statement, project};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, VecDeque};

const LIMIT: usize = 16;

pub(super) struct Request {
    specifier: String,
    span: [u32; 2],
}

#[derive(Serialize)]
struct Edge {
    specifier: String,
    span: [u32; 2],
    target: String,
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
        if !project::safe(specifier)
            || !(specifier.starts_with("./") || specifier.starts_with("../"))
            || specifier
                .split('/')
                .next_back()
                .is_none_or(|s| matches!(s, "" | "." | ".."))
        {
            return None;
        }
        if items.iter().any(|r| r.specifier == specifier) {
            continue;
        }
        if items.len() == LIMIT {
            return None;
        }
        items.push(Request {
            specifier: specifier.into(),
            span: [literal.span.start, literal.span.end],
        });
    }
    Some(items)
}

impl NamespaceIndex {
    fn edges(&self, path: &str) -> Option<Vec<Edge>> {
        let requests = self.modules.get(path)?.requests.as_ref()?;
        requests
            .iter()
            .map(|r| {
                let base = project::request_path(&BTreeMap::new(), path, &r.specifier).ok()?;
                let target = project::resolve_runtime(&self.modules, base).ok()?;
                (target.len() <= 1024).then(|| Edge {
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
            for edge in &current.requests {
                if seen.insert(edge.target.clone()) {
                    if seen.len() > LIMIT {
                        return None;
                    }
                    queue.push_back(edge.target.clone());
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
        let denied = larger
            .iter()
            .find(|y| !smaller.iter().any(|x| x.specifier == y.specifier))?
            .specifier
            .clone();
        Some(LoadingPlan {
            side,
            denied,
            graphs: [self.graph(path, a)?, other.graph(path, b)?],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::index_runtime;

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
        assert_eq!(root.requests[0].target, "y.js");
        assert_eq!(root.requests[0].span, [19, 24]);
        assert_eq!(plan(b, a).unwrap().side, 0);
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
