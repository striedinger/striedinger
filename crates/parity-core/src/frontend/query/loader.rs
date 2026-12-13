mod pages;
use super::{
    Consumer, Files, QueryProjections, RegExpSite, Span, exported, inspect, module, modules,
    project, query_projections, range, read, sha256, sources, stable, string_intrinsic_equivalence,
};
use crate::frontend::emitted_jsx::{constant, element, imported, name};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, Function, ImportDeclarationSpecifier, Program, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
pub use pages::{QueryChain, QueryPages, query_chain};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Serialize)]
pub struct QueryLoaders {
    candidates: usize,
    truncated: bool,
    matches: Vec<Loader>,
}

#[derive(Serialize)]
struct Loader {
    status: &'static str,
    path: String,
    emitted_sha256: String,
    export: String,
    declaration: Span,
    query_prop: String,
    client: String,
    client_call: Span,
    client_import: Span,
    dependencies: Vec<Dependency>,
    component: String,
    props: Vec<String>,
    descriptor: Span,
}

#[derive(Serialize)]
struct Dependency {
    import: Span,
    path: String,
    export: String,
    emitted_sha256: [String; 2],
    #[serde(skip_serializing_if = "Vec::is_empty")]
    regexp_sites: Vec<RegExpSite>,
}

fn query_prop(f: &Function<'_>, sem: &Semantic<'_>, value: &Expression<'_>) -> Option<String> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::ObjectPattern(obj) = &p.pattern else {
        return None;
    };
    if p.initializer.is_some() || f.params.rest.is_some() || obj.rest.is_some() {
        return None;
    }
    let scope = sem.scoping();
    let awaited = read(scope, value)?;
    let mut seen = BTreeSet::new();
    let mut key = None;
    for prop in &obj.properties {
        let k = name(&prop.key)?;
        let BindingPattern::BindingIdentifier(id) = &prop.value else {
            return None;
        };
        if !seen.insert(k) {
            return None;
        }
        if stable(scope, id)? == awaited {
            if scope.get_resolved_references(id.symbol_id.get()?).count() != 1 {
                return None;
            }
            key = Some(k.to_owned());
        }
    }
    key
}

fn target(files: [&Files<'_>; 2], path: &str, spec: &str) -> Option<String> {
    let [a, b] = files.map(|fs| project::resolve(fs, &BTreeMap::new(), path, spec, false).ok());
    let path = a?;
    (path == b? && module(&path)).then_some(path)
}

fn dependencies(
    files: [&Files<'_>; 2],
    path: &str,
    program: &Program<'_>,
    sem: &Semantic<'_>,
    client: &Consumer,
    callee: &Expression<'_>,
) -> Option<(Span, Vec<Dependency>)> {
    let mut selected = None;
    let mut deps = vec![];
    let scope = sem.scoping();
    let mut seen = BTreeSet::new();
    for stmt in &program.body {
        let d = match stmt {
            Statement::ImportDeclaration(d) => d,
            Statement::FunctionDeclaration(_) | Statement::ExportDeclaration(_) => continue,
            _ => return None,
        };
        if d.with_clause.is_some() || d.phase.is_some() || seen.len() >= 16 {
            return None;
        }
        let [ImportDeclarationSpecifier::ImportSpecifier(s)] = d.specifiers.as_ref()?.as_slice()
        else {
            return None;
        };
        let spec = d.source.value.as_str()?;
        let export = modules::identifier(&s.imported).ok()?;
        let binding = stable(scope, &s.local)?;
        if spec == "react/jsx-runtime" {
            if !matches!(export, "jsx" | "jsxs") || !seen.insert(spec.to_owned()) {
                return None;
            }
            continue;
        }
        let dep = target(files, path, spec)?;
        if !seen.insert(dep.clone()) || dep == path {
            return None;
        }
        if dep == client.path {
            if export != client.sides[0].export
                || read(scope, callee)? != binding
                || scope
                    .get_resolved_references(s.local.symbol_id.get()?)
                    .count()
                    != 1
            {
                return None;
            }
            selected = Some(range(d.span));
            continue;
        }
        let texts = sources(files, &dep)?;
        let regexp_sites = if texts[0] == texts[1] {
            vec![]
        } else {
            let proof = string_intrinsic_equivalence(texts).ok()??;
            if proof.binding_commas.is_some() {
                return None;
            }
            proof.sites
        };
        deps.push(Dependency {
            import: range(d.span),
            path: dep,
            export: export.to_owned(),
            emitted_sha256: texts.map(|t| sha256(t.as_bytes())),
            regexp_sites,
        });
    }
    Some((selected?, deps))
}

fn loader(
    files: [&Files<'_>; 2],
    path: &str,
    text: &str,
    clients: &BTreeMap<&str, &Consumer>,
) -> Option<Loader> {
    inspect(text, |program, sem| {
        if sem.nodes().iter().any(|n| {
            matches!(
                n.kind(),
                AstKind::ImportExpression(_) | AstKind::ThisExpression(_)
            ) || matches!(n.kind(), AstKind::IdentifierReference(id) if id.name == "arguments")
        }) {
            return None;
        }
        let mut exports = exported(program);
        let f = exports.next()?;
        let id = f.id.as_ref()?;
        stable(sem.scoping(), id)?;
        if !f.r#async
            || exports.next().is_some()
            || program
                .body
                .iter()
                .filter(|s| matches!(s, Statement::ExportDeclaration(_)))
                .count()
                != 1
            || sem
                .scoping()
                .get_resolved_references(id.symbol_id.get()?)
                .next()
                .is_some()
        {
            return None;
        }
        let body = &f.body.as_ref()?.statements;
        let Expression::CallExpression(call) = constant(body.first()?)?.init.as_ref()? else {
            return None;
        };
        let [arg] = call.arguments.as_slice() else {
            return None;
        };
        let Expression::AwaitExpression(wait) = arg.as_expression()? else {
            return None;
        };
        if call.optional {
            return None;
        }
        let query_prop = query_prop(f, sem, &wait.argument)?;
        let (spec, _) = imported(sem, &call.callee)?;
        let client = clients.get(target(files, path, spec)?.as_str())?;
        let Statement::ReturnStatement(ret) = body.last()? else {
            return None;
        };
        let expr = ret.argument.as_ref()?;
        let (tag, props) = element(sem, expr)?;
        let (module, component) = imported(sem, tag)?;
        if module == "react/jsx-runtime" || props.is_empty() || props.len() > 64 {
            return None;
        }
        let (client_import, dependencies) =
            dependencies(files, path, program, sem, client, &call.callee)?;
        Some(Loader {
            status: "PROVEN_EQUIVALENT",
            path: path.to_owned(),
            emitted_sha256: sha256(text.as_bytes()),
            export: id.name.to_string(),
            declaration: range(f.span),
            query_prop,
            client: client.path.clone(),
            client_call: range(call.span),
            client_import,
            dependencies,
            component: component.to_owned(),
            props: props.into_keys().map(str::to_owned).collect(),
            descriptor: range(expr.span()),
        })
    })
    .ok()?
}

#[must_use]
pub fn query_analysis(files: [&Files<'_>; 2]) -> Option<(QueryProjections, Option<QueryLoaders>)> {
    let projections = query_projections(files)?;
    let clients: BTreeMap<_, _> = projections
        .providers
        .iter()
        .flat_map(|p| &p.consumers)
        .map(|c| (c.path.as_str(), c))
        .collect();
    let mut result = QueryLoaders {
        candidates: 0,
        truncated: false,
        matches: vec![],
    };
    if !clients.is_empty() {
        for path in files[0].keys().filter(|p| module(p)) {
            let Some([a, b]) = sources(files, path) else {
                continue;
            };
            if a != b
                || !a.contains("await")
                || !a.contains("react/jsx-runtime")
                || !clients.values().any(|c| a.contains(&c.sides[0].export))
            {
                continue;
            }
            if result.candidates >= 64 || result.matches.len() >= 8 {
                result.truncated = true;
                break;
            }
            result.candidates += 1;
            if let Some(item) = loader(files, path, a, &clients) {
                result.matches.push(item);
            }
        }
    }
    let present = result.truncated || !result.matches.is_empty();
    Some((projections, present.then_some(result)))
}
