use super::{
    binding_identity,
    continuations::range,
    data_props::{DataProps, data_props},
    emitted_jsx::{
        constant, constructor, element, exported, fields, imported, inspect, name, read, stable,
    },
    project::{self, ProjectFile},
};
use crate::sha256;
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, Function, ObjectPropertyKind, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Span = [u32; 2];

const SEARCH: &str = r#""search", { "#;

#[derive(Serialize)]
pub struct ControlChecks {
    candidates: usize,
    truncated: bool,
    matches: Vec<Pair>,
}

impl ControlChecks {
    pub const EVENTS: [&str; 4] = ["onChange", "onFocus", "onBlur", "onKeyDown"];
}

#[derive(Serialize)]
struct Pair {
    view: String,
    caller: String,
    binding: DataProps,
    sides: [Side; 2],
    calls: [Call; 2],
}

#[derive(Clone, Serialize)]
struct Side {
    view_sha256: String,
    search: bool,
    frame: Span,
    handlers: [Span; 4],
    spread: Span,
}

#[derive(Serialize)]
struct Call {
    caller_sha256: String,
    site: Span,
    supplied: Vec<String>,
}

fn rest(sem: &Semantic<'_>, f: &Function<'_>) -> Option<u32> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let pattern = match &p.pattern {
        BindingPattern::ObjectPattern(obj) => obj,
        BindingPattern::BindingIdentifier(_) => {
            let BindingPattern::ObjectPattern(obj) =
                &constant(f.body.as_ref()?.statements.first()?)?.id
            else {
                return None;
            };
            obj
        }
        _ => return None,
    };
    let BindingPattern::BindingIdentifier(id) = &pattern.rest.as_ref()?.argument else {
        return None;
    };
    let scope = sem.scoping();
    if scope.get_resolved_references(id.symbol_id.get()?).count() != 1 {
        return None;
    }
    stable(scope, id)
}

fn children<'a>(
    sem: &'a Semantic<'a>,
    expr: &'a Expression<'a>,
    tag: &str,
) -> Option<&'a oxc_ast::ast::ArrayExpression<'a>> {
    let (kind, props) = element(sem, expr)?;
    if !matches!(kind, Expression::StringLiteral(s) if s.value.as_str()==Some(tag)) {
        return None;
    }
    let Expression::ArrayExpression(items) = props.get("children")? else {
        return None;
    };
    Some(items)
}

fn input(sem: &Semantic<'_>, expr: &Expression<'_>, slot: u32) -> Option<([Span; 4], Span)> {
    let (kind, props) = constructor(sem, expr)?;
    if !matches!(kind, Expression::StringLiteral(s) if s.value.as_str() == Some("input")) {
        return None;
    }
    let (ObjectPropertyKind::SpreadProperty(spread), entries) = props.properties.split_last()?
    else {
        return None;
    };
    if read(sem.scoping(), &spread.argument)? != slot {
        return None;
    }
    let mut seen = BTreeSet::new();
    let mut handlers = [[0; 2]; 4];
    for entry in entries {
        let ObjectPropertyKind::ObjectProperty(p) = entry else {
            return None;
        };
        let key = name(&p.key)?;
        if !seen.insert(key) {
            return None;
        }
        if let Some(index) = ControlChecks::EVENTS.iter().position(|event| *event == key) {
            let Expression::FunctionExpression(handler) = &p.value else {
                return None;
            };
            if handler.r#async || handler.generator {
                return None;
            }
            handlers[index] = range(handler.span);
        }
    }
    (!handlers.contains(&[0; 2])).then_some((handlers, range(spread.span)))
}

fn frame(text: &str, sem: &Semantic<'_>, f: &Function<'_>) -> Option<Side> {
    let Statement::ReturnStatement(ret) = f.body.as_ref()?.statements.last()? else {
        return None;
    };
    let expr = ret.argument.as_ref()?;
    let (Expression::StringLiteral(tag), obj) = constructor(sem, expr)? else {
        return None;
    };
    let host = tag.value.as_str()?;
    let props = fields(obj)?;
    let (search, token) = match host {
        "search" if !props.contains_key("role") => (true, SEARCH),
        "div" if matches!(props.get("role")?, Expression::StringLiteral(s) if s.value.as_str() == Some("search")) => {
            (false, r#""div", { role: "search", "#)
        }
        _ => return None,
    };
    let frame = [
        tag.span.start,
        obj.properties.get(usize::from(!search))?.span().start,
    ];
    if text.get(frame[0] as usize..frame[1] as usize)? != token {
        return None;
    }
    let label = children(sem, expr, host)?
        .elements
        .first()?
        .as_expression()?;
    let field = children(sem, label, "label")?
        .elements
        .get(1)?
        .as_expression()?;
    let (handlers, spread) = input(sem, field, rest(sem, f)?)?;
    Some(Side {
        view_sha256: sha256(text.as_bytes()),
        search,
        frame,
        handlers,
        spread,
    })
}

fn view(text: &str) -> Option<(String, Side)> {
    inspect(text, |program, sem| {
        let mut funcs = exported(program);
        let f = funcs.next()?;
        if funcs.next().is_some() {
            return None;
        }
        Some((f.id.as_ref()?.name.to_string(), frame(text, sem, f)?))
    })
    .ok()?
}

fn compare(texts: [&str; 2]) -> Option<(DataProps, [Side; 2])> {
    let (component, a) = view(texts[0])?;
    let (other, b) = view(texts[1])?;
    if component != other || a.search == b.search {
        return None;
    }
    let sides = [a, b];
    let i = usize::from(sides[0].search);
    let [start, end] = sides[i].frame;
    let mut canonical = texts[i].to_owned();
    canonical.replace_range(start as usize..end as usize, SEARCH);
    let mut sources = texts;
    sources[i] = &canonical;
    let mut binding = data_props(sources).ok()??;
    if binding.export != component
        || binding.pattern.defaults != 0
        || binding.pattern.properties.len() > 32
    {
        return None;
    }
    binding.pattern.declarations[i][1] += u32::try_from(texts[i].len() - canonical.len()).ok()?;
    Some((binding, sides))
}

fn caller(text: &str, binding: &DataProps) -> Option<(String, Call)> {
    inspect(text, |_, sem| {
        let mut found = None;
        for node in sem.nodes().iter() {
            let AstKind::CallExpression(call) = node.kind() else {
                continue;
            };
            if !matches!(
                imported(sem, &call.callee),
                Some(("react/jsx-runtime", "jsx" | "jsxs"))
            ) {
                continue;
            }
            let Some((spec, export)) = call
                .arguments
                .first()
                .and_then(|a| a.as_expression())
                .and_then(|arg| imported(sem, arg))
            else {
                continue;
            };
            if export != binding.export {
                continue;
            }
            if found.is_some() || call.optional || call.arguments.len() != 2 {
                return None;
            }
            let Expression::ObjectExpression(obj) = call.arguments[1].as_expression()? else {
                return None;
            };
            let args = fields(obj)?;
            if args.len() != obj.properties.len()
                || args.len() > 32
                || args.contains_key("key")
                || args.contains_key("ref")
                || ControlChecks::EVENTS.iter().any(|k| {
                    args.contains_key(k) && !binding.pattern.properties.iter().any(|p| p == k)
                })
            {
                return None;
            }
            found = Some((
                spec.to_owned(),
                Call {
                    caller_sha256: sha256(text.as_bytes()),
                    site: range(call.span),
                    supplied: args.into_keys().map(str::to_owned).collect(),
                },
            ));
        }
        found
    })
    .ok()?
}

fn link(
    files: [&Files<'_>; 2],
    path: &str,
    provider: &str,
    texts: [&str; 2],
    binding: &DataProps,
) -> Option<[Call; 2]> {
    if texts[0] != texts[1] {
        binding_identity(texts).ok()??;
    }
    let [a, b] = texts.map(|t| caller(t, binding));
    let (spec, left) = a?;
    let (other, right) = b?;
    if spec != other
        || left.supplied != right.supplied
        || !spec.starts_with('.')
        || !files.iter().all(|fs| {
            project::resolve(fs, &BTreeMap::new(), path, &spec, false).as_deref() == Ok(provider)
        })
    {
        return None;
    }
    Some([left, right])
}

fn sources<'a>(files: [&Files<'a>; 2], path: &str) -> Option<[&'a str; 2]> {
    if !matches!(path.rsplit_once('.'), Some((_, "js" | "mjs"))) {
        return None;
    }
    Some([files[0].get(path)?.text?, files[1].get(path)?.text?])
}

#[must_use]
pub fn control_checks(files: [&Files<'_>; 2]) -> Option<ControlChecks> {
    let mut out = ControlChecks {
        candidates: 0,
        truncated: false,
        matches: vec![],
    };
    for view in files[0].keys() {
        let Some(texts) = sources(files, view) else {
            continue;
        };
        if texts[0] == texts[1]
            || !texts.iter().all(|t| {
                t.contains("\"search\"")
                    && t.contains("onKeyDown")
                    && t.contains("react/jsx-runtime")
            })
        {
            continue;
        }
        if out.candidates >= 64 {
            out.truncated = true;
            break;
        }
        out.candidates += 1;
        let Some((binding, sides)) = compare(texts) else {
            continue;
        };
        for path in files[0].keys() {
            let Some(pair) = sources(files, path) else {
                continue;
            };
            if path == view || !pair[0].contains(&binding.export) {
                continue;
            }
            if out.candidates >= 64 || out.matches.len() >= 8 {
                out.truncated = true;
                return Some(out);
            }
            out.candidates += 1;
            if let Some(calls) = link(files, path, view, pair, &binding) {
                out.matches.push(Pair {
                    view: view.clone(),
                    caller: path.clone(),
                    binding: binding.clone(),
                    sides: sides.clone(),
                    calls,
                });
            }
        }
    }
    (out.truncated || !out.matches.is_empty()).then_some(out)
}
