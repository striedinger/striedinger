use super::{
    continuations::{dynamic, range},
    emitted_jsx::{exported, imported, inspect, read, stable},
    parse_bounded,
    project::{self, ProjectFile},
};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, Function, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, SourceType, Span};
use serde::Serialize;
use std::collections::BTreeMap;

mod composition;
pub use composition::{ArrayComparison, ArrayComposition, ArrayPatterns, compose_array_callbacks};

type Bytes = [u32; 2];
type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

#[derive(Serialize)]
pub struct ArrayCallback {
    method: String,
    wrapped_side: usize,
    calls: [Bytes; 2],
    arguments: [Bytes; 2],
    references: [Bytes; 2],
    target: String,
    declarations: [Bytes; 2],
    provider: Option<Provider>,
}

#[derive(Serialize)]
struct Provider {
    path: String,
    export: String,
    emitted_sha256: [String; 2],
}

pub(super) const METHODS: [&str; 9] = [
    "map",
    "filter",
    "some",
    "every",
    "find",
    "findIndex",
    "findLast",
    "findLastIndex",
    "flatMap",
];

struct Site<'a> {
    method: &'a str,
    call: Span,
    argument: &'a Expression<'a>,
}

fn sites<'a>(semantic: &'a Semantic<'a>) -> Vec<Site<'a>> {
    let mut found = Vec::new();
    for node in semantic.nodes().iter() {
        let AstKind::CallExpression(c) = node.kind() else {
            continue;
        };
        let Expression::StaticMemberExpression(m) = &c.callee else {
            continue;
        };
        let [arg] = c.arguments.as_slice() else {
            continue;
        };
        let method = m.property.name.as_str();
        if !m.optional
            && !c.optional
            && METHODS.contains(&method)
            && let Some(argument) = arg.as_expression()
        {
            found.push(Site {
                method,
                call: c.span,
                argument,
            });
        }
    }
    found.sort_unstable_by_key(|s| s.argument.span().start);
    found
}

fn forwarded<'a>(sem: &Semantic<'_>, f: &'a Function<'a>) -> Option<&'a Expression<'a>> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    let body = f.body.as_ref()?;
    let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
        return None;
    };
    let Expression::CallExpression(c) = ret.argument.as_ref()? else {
        return None;
    };
    let [value] = c.arguments.as_slice() else {
        return None;
    };
    if f.r#async
        || f.generator
        || f.params.rest.is_some()
        || p.initializer.is_some()
        || c.optional
        || !body.directives.is_empty()
        || stable(sem.scoping(), id)? != read(sem.scoping(), value.as_expression()?)?
    {
        return None;
    }
    Some(&c.callee)
}

fn declaration(sem: &Semantic<'_>, f: &Function<'_>) -> Option<Bytes> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    if !f.is_function_declaration()
        || f.generator
        || f.params.rest.is_some()
        || p.initializer.is_some()
        || f.body.is_none()
    {
        return None;
    }
    stable(sem.scoping(), f.id.as_ref()?)?;
    if sem.nodes().iter().any(|n| {
        matches!(n.kind(), AstKind::IdentifierReference(id)
            if id.name == "arguments" && f.span.contains_inclusive(id.span))
    }) {
        return None;
    }
    Some(range(f.span))
}

enum Resolution {
    Local(Bytes),
    Imported(String, String),
}

fn resolve(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<Resolution> {
    let Expression::Identifier(id) = expr else {
        return None;
    };
    let symbol = sem
        .scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()?;
    match sem.symbol_declaration(symbol).kind() {
        AstKind::Function(f) if f.id.as_ref()?.symbol_id.get() == Some(symbol) => {
            Some(Resolution::Local(declaration(sem, f)?))
        }
        AstKind::ImportSpecifier(_) => {
            let (request, name) = imported(sem, expr)?;
            Some(Resolution::Imported(request.into(), name.into()))
        }
        _ => None,
    }
}

struct Pending {
    method: String,
    wrapped_side: usize,
    calls: [Bytes; 2],
    arguments: [Bytes; 2],
    references: [Bytes; 2],
    target: String,
    resolutions: [Resolution; 2],
}

struct Candidate {
    changes: Vec<Pending>,
    exact: bool,
}

fn match_sites(sources: [&str; 2], sem: [&Semantic<'_>; 2]) -> Option<Candidate> {
    if sem.into_iter().any(dynamic) {
        return None;
    }
    let [a, b] = sem.map(sites);
    if a.len() != b.len() {
        return None;
    }
    let mut exact = true;
    let mut changes = Vec::new();
    let mut cursor = [0, 0];
    for (left, right) in a.into_iter().zip(b) {
        let args = [left.argument, right.argument];
        let spans = args.map(GetSpan::span);
        if spans[0].source_text(sources[0]) == spans[1].source_text(sources[1]) {
            continue;
        }
        if changes.len() >= 32 || left.method != right.method {
            return None;
        }
        let (side, wrapper) = match args {
            [Expression::Identifier(_), Expression::FunctionExpression(f)] => (1, f),
            [Expression::FunctionExpression(f), Expression::Identifier(_)] => (0, f),
            _ => {
                exact = false;
                continue;
            }
        };
        exact &= sources[0].get(cursor[0]..spans[0].start as usize)?
            == sources[1].get(cursor[1]..spans[1].start as usize)?;
        let mut refs = args;
        refs[side] = forwarded(sem[side], wrapper)?;
        let [Expression::Identifier(x), Expression::Identifier(y)] = refs else {
            return None;
        };
        if x.name != y.name || x.span.source_text(sources[0]) != y.span.source_text(sources[1]) {
            return None;
        }
        changes.push(Pending {
            method: left.method.to_owned(),
            wrapped_side: side,
            calls: [range(left.call), range(right.call)],
            arguments: spans.map(range),
            references: [range(x.span), range(y.span)],
            target: x.name.to_string(),
            resolutions: [resolve(sem[0], refs[0])?, resolve(sem[1], refs[1])?],
        });
        cursor = spans.map(|s| s.end as usize);
    }
    exact &= sources[0].get(cursor[0]..)? == sources[1].get(cursor[1]..)?;
    (!changes.is_empty()).then_some(Candidate { changes, exact })
}

fn provider(
    path: &str,
    files: [&Files<'_>; 2],
    request: &str,
    name: &str,
) -> Option<([Bytes; 2], Provider)> {
    let [a, b] =
        files.map(|tree| project::resolve(tree, &BTreeMap::new(), path, request, false).ok());
    let target = a?;
    if target == path || target != b? {
        return None;
    }
    let [original, candidate] = files.map(|tree| tree.get(&target).and_then(|f| f.text));
    let sources = [original?, candidate?];
    let [left, right] = sources.map(|src| {
        inspect(src, |program, sem| {
            let f = exported(program).find(|f| f.name().is_some_and(|n| n == name))?;
            declaration(sem, f)
        })
        .ok()
        .flatten()
    });
    Some((
        [left?, right?],
        Provider {
            path: target,
            export: name.to_owned(),
            emitted_sha256: sources.map(|src| crate::sha256(src.as_bytes())),
        },
    ))
}

impl Pending {
    fn finish(self, path: &str, files: [&Files<'_>; 2]) -> Option<ArrayCallback> {
        let (declarations, provider) = match self.resolutions {
            [Resolution::Local(a), Resolution::Local(b)] => ([a, b], None),
            [Resolution::Imported(a, x), Resolution::Imported(b, y)] if a == b && x == y => {
                let (spans, link) = provider(path, files, &a, &x)?;
                (spans, Some(link))
            }
            _ => return None,
        };
        Some(ArrayCallback {
            method: self.method,
            wrapped_side: self.wrapped_side,
            calls: self.calls,
            arguments: self.arguments,
            references: self.references,
            target: self.target,
            declarations,
            provider,
        })
    }
}

#[doc = "# Errors\nRejects missing, malformed or over-budget strict modules. Requires the specified Array intrinsics at every changed dispatch."]
pub fn array_callbacks(
    path: &str,
    files: [&Files<'_>; 2],
) -> Result<Option<Vec<ArrayCallback>>, String> {
    Ok(compare(path, files, None)?.map(|result| result.callbacks))
}

fn compare(
    path: &str,
    files: [&Files<'_>; 2],
    patterns: Option<ArrayPatterns>,
) -> Result<Option<ArrayComparison>, String> {
    let [a, b] = files.map(|tree| tree.get(path).and_then(|f| f.text));
    let (Some(left), Some(right)) = (a, b) else {
        return Err("missing array callback caller".into());
    };
    if left == right
        || !METHODS
            .iter()
            .any(|m| left.contains(m) && right.contains(m))
    {
        return Ok(None);
    }
    let sources = [left, right];
    let Some(candidate) =
        parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
            Ok(match_sites(sources, modules.map(|(_, s)| s)))
        })?
    else {
        return Ok(None);
    };
    let composition = if candidate.exact {
        None
    } else {
        let Some(profile) = patterns else {
            return Ok(None);
        };
        let Some(steps) = composition::check(sources, &candidate.changes, profile)? else {
            return Ok(None);
        };
        Some(steps)
    };
    let callbacks = candidate
        .changes
        .into_iter()
        .map(|p| p.finish(path, files))
        .collect::<Option<_>>();
    Ok(callbacks.map(|callbacks| ArrayComparison {
        callbacks,
        composition,
    }))
}
