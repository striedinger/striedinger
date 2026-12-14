use super::{
    BindingPattern, Declaration, Program, Statement,
    application::{inert_data, variables},
};
use crate::frontend::{
    continuations::dynamic,
    emitted_jsx::fields,
    parse_bounded,
    project::{self, ProjectFile},
};
use oxc_ast::ast::{Expression, ImportDeclarationSpecifier, VariableDeclarationKind};
use oxc_semantic::Semantic;
use oxc_span::SourceType;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, PartialEq, Eq)]
pub struct ReplayModule {
    pub id: String,
    pub path: Option<String>,
    pub word_segmenters: usize,
}

fn unbound(expr: &Expression<'_>, name: &str, sem: &Semantic<'_>) -> bool {
    matches!(expr,Expression::Identifier(id) if id.name==name &&
        id.reference_id.get().is_some_and(|r| sem.scoping().get_reference(r).symbol_id().is_none()))
}

fn word_segmenter(expr: &Expression<'_>, sem: &Semantic<'_>) -> Option<()> {
    let Expression::NewExpression(call) = expr else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return None;
    };
    let [locale, options] = call.arguments.as_slice() else {
        return None;
    };
    let Expression::ObjectExpression(obj) = options.as_expression()? else {
        return None;
    };
    let properties = fields(obj)?;
    let Expression::StringLiteral(s) = properties.get("granularity")? else {
        return None;
    };
    (member.property.name == "Segmenter"
        && !member.optional
        && unbound(&member.object, "Intl", sem)
        && unbound(locale.as_expression()?, "undefined", sem)
        && obj.properties.len() == 1
        && s.value == "word")
        .then_some(())
}

#[derive(Default)]
struct Surface {
    requests: Vec<String>,
    segmenters: usize,
}

fn surface(program: &Program<'_>, sem: &Semantic<'_>) -> Option<Surface> {
    if dynamic(sem) {
        return None;
    }
    let mut surface = Surface::default();
    for stmt in &program.body {
        if let Some(vars) = variables(stmt) {
            if vars.kind != VariableDeclarationKind::Const {
                return None;
            }
            for d in &vars.declarations {
                if !matches!(d.id, BindingPattern::BindingIdentifier(_)) {
                    return None;
                }
                let value = d.init.as_ref()?;
                if !matches!(
                    value,
                    Expression::FunctionExpression(_)
                        | Expression::ArrowFunctionExpression(_)
                        | Expression::RegExpLiteral(_)
                ) && !inert_data(value, 1)
                {
                    word_segmenter(value, sem)?;
                    surface.segmenters += 1;
                }
            }
            continue;
        }
        match stmt {
            Statement::FunctionDeclaration(_) | Statement::EmptyStatement(_) => (),
            Statement::ExportDeclaration(d)
                if matches!(d.declaration, Declaration::FunctionDeclaration(_)) => {}
            Statement::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                let specifiers = d.specifiers.as_ref()?;
                if specifiers.is_empty()
                    || !specifiers
                        .iter()
                        .all(|s| matches!(s, ImportDeclarationSpecifier::ImportSpecifier(_)))
                {
                    return None;
                }
                let request = d.source.value.as_str()?;
                if request.len() > 512 || surface.requests.len() >= 8 {
                    return None;
                }
                surface.requests.push(request.to_owned());
            }
            _ => return None,
        }
    }
    Some(surface)
}

#[derive(Default)]
struct Graph {
    seen: BTreeSet<String>,
    ordered: Vec<ReplayModule>,
}

impl Graph {
    fn visit(
        &mut self,
        files: &BTreeMap<String, ProjectFile<'_>>,
        id: String,
        path: Option<String>,
    ) -> Option<()> {
        if id.is_empty() || id.len() > 1024 || id.contains('\0') {
            return None;
        }
        if !self.seen.insert(id.clone()) {
            return self
                .ordered
                .iter()
                .any(|m| m.id == id && m.path == path)
                .then_some(());
        }
        if self.seen.len() > 9 {
            return None;
        }
        let mut word_segmenters = 0;
        if let Some(key) = &path {
            let text = files.get(key)?.text?;
            if text.contains('\0') {
                return None;
            }
            let info = parse_bounded([text], SourceType::mjs(), false, 8192, true, |[(p, s)]| {
                Ok(surface(p, s))
            })
            .ok()??;
            word_segmenters = info.segmenters;
            for request in info.requests {
                if !request.starts_with('.') {
                    if !request
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b))
                    {
                        return None;
                    }
                    self.visit(files, request, None)?;
                    continue;
                }
                let tail = request
                    .strip_prefix("./")
                    .unwrap_or_else(|| request.trim_start_matches("../"));
                if tail.split('/').any(|s| matches!(s, "" | "." | "..")) {
                    return None;
                }
                let target = project::request_path(&BTreeMap::new(), key, &request).ok()?;
                let resolved = project::resolve_runtime(files, target.clone()).ok()?;
                if resolved != target && resolved != format!("{target}.js") {
                    return None;
                }
                self.visit(files, target, Some(resolved))?;
            }
        }
        self.ordered.push(ReplayModule {
            id,
            path,
            word_segmenters,
        });
        Some(())
    }
}

#[must_use]
pub fn replay_graph(
    root: &str,
    files: &BTreeMap<String, ProjectFile<'_>>,
) -> Option<Vec<ReplayModule>> {
    let mut graph = Graph::default();
    graph.visit(files, root.to_owned(), Some(root.to_owned()))?;
    let mut paths = BTreeSet::new();
    if graph
        .ordered
        .iter()
        .filter_map(|m| m.path.as_ref())
        .any(|p| !paths.insert(p))
    {
        return None;
    }
    Some(graph.ordered)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn graph(pairs: &[(&str, &str)]) -> Option<Vec<ReplayModule>> {
        let files = pairs
            .iter()
            .map(|&(path, text)| {
                (
                    path.to_owned(),
                    ProjectFile {
                        path,
                        text: Some(text),
                    },
                )
            })
            .collect();
        replay_graph("root.js", &files)
    }

    #[test]
    fn links_shared_dependencies_once_in_evaluation_order() {
        let modules = graph(&[
            (
                "root.js",
                "import {x} from './nested/a'; import {b} from './b';",
            ),
            (
                "nested/a.js",
                "import {b} from '../b'; export const x = () => b;",
            ),
            (
                "b.js",
                "export const b = new Intl.Segmenter(undefined,{granularity:'word'});",
            ),
        ])
        .unwrap();
        assert_eq!(
            modules
                .iter()
                .map(|m| (m.id.as_str(), m.word_segmenters))
                .collect::<Vec<_>>(),
            [("b", 1), ("nested/a", 0), ("root.js", 0)]
        );
    }

    #[test]
    fn rejects_ambiguous_graphs_and_active_initializers() {
        let root = ("root.js", "import {x} from './other';");
        let leaf = ("other.js", "export const x = 1;");
        assert!(graph(&[root]).is_none());
        assert!(graph(&[root, leaf, ("other/index.js", leaf.1)]).is_none());
        assert!(
            graph(&[
                (
                    "root.js",
                    "import {x} from './other'; import {x as y} from './other.js';"
                ),
                leaf
            ])
            .is_none()
        );
        for source in [
            "import {y} from './root.js';",
            "import {x} from '../other';",
            "import {x} from './a/../other';",
            "import 'other';",
            "const x = await Promise.resolve();",
            "export const x = new Intl.Segmenter(undefined,{granularity:'word',localeMatcher:'lookup'});",
            "const Intl={}; export const x = new Intl.Segmenter(undefined,{granularity:'word'});",
            "const undefined=0; export const x = new Intl.Segmenter(undefined,{granularity:'word'});",
            "const x = new Intl.Segmenter(undefined,{get granularity(){throw 1}});",
            "export const x = {[run()]:1};",
            "export const x=()=>eval('1');",
            "export let x=0;",
            "throw 1;",
        ] {
            assert!(graph(&[root, ("other.js", source)]).is_none(), "{source}");
        }
    }
}
