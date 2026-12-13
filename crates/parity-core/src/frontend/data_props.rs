use super::{
    continuations::{dynamic, range},
    emitted_jsx::{constant, exported, name, read, stable},
    parse_bounded,
};
use oxc_ast::ast::{BindingPattern, Expression, Function, ObjectPattern, Program};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct DataProps {
    pub(super) export: String,
    parameter_side: usize,
    pub(super) declarations: [[u32; 2]; 2],
    patterns: [[u32; 2]; 2],
    input: [u32; 2],
    initializer: [u32; 2],
    pub(super) properties: Vec<String>,
    pub(super) defaults: usize,
    rest: bool,
}

fn immutable(scope: &Scoping, binding: &BindingPattern<'_>) -> Option<()> {
    let BindingPattern::BindingIdentifier(id) = binding else {
        return None;
    };
    stable(scope, id)?;
    Some(())
}

fn pattern(scope: &Scoping, obj: &ObjectPattern<'_>) -> Option<(Vec<String>, usize)> {
    if !(1..=64).contains(&obj.properties.len()) {
        return None;
    }
    let mut keys = Vec::with_capacity(obj.properties.len());
    let mut defaults = 0;
    for p in &obj.properties {
        if !p.shorthand {
            return None;
        }
        keys.push(name(&p.key)?.to_owned());
        if let BindingPattern::AssignmentPattern(a) = &p.value {
            if !matches!(
                a.right,
                Expression::StringLiteral(_)
                    | Expression::BooleanLiteral(_)
                    | Expression::NumericLiteral(_)
                    | Expression::NullLiteral(_)
            ) {
                return None;
            }
            immutable(scope, &a.left)?;
            defaults += 1;
        } else {
            immutable(scope, &p.value)?;
        }
    }
    if let Some(rest) = &obj.rest {
        immutable(scope, &rest.argument)?;
    }
    Some((keys, defaults))
}

fn parameter<'a>(f: &'a Function<'a>) -> Option<&'a BindingPattern<'a>> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    (!f.r#async
        && f.params.rest.is_none()
        && p.initializer.is_none()
        && f.body.as_ref()?.directives.is_empty())
    .then_some(&p.pattern)
}

fn compare(
    sources: [&str; 2],
    scopes: [&Scoping; 2],
    functions: [&Function<'_>; 2],
    side: usize,
) -> Option<DataProps> {
    let [a, b] = [side, 1 - side];
    let [left, right] = [functions[a], functions[b]];
    let BindingPattern::ObjectPattern(formal) = parameter(left)? else {
        return None;
    };
    let BindingPattern::BindingIdentifier(input) = parameter(right)? else {
        return None;
    };
    let (body, changed) = (left.body.as_ref()?, right.body.as_ref()?);
    let (first, tail) = changed.statements.split_first()?;
    let local = constant(first)?;
    let BindingPattern::ObjectPattern(obj) = &local.id else {
        return None;
    };
    let init = local.init.as_ref()?;
    if !matches!(init, Expression::Identifier(_))
        || read(scopes[b], init)? != stable(scopes[b], input)?
        || scopes[b]
            .get_resolved_references(input.symbol_id.get()?)
            .count()
            != 1
        || !formal.content_eq(obj)
        || body.statements.len() != tail.len()
        || !body
            .statements
            .iter()
            .zip(tail)
            .all(|(a, b)| a.content_eq(b))
    {
        return None;
    }
    let (properties, defaults) = pattern(scopes[a], formal)?;
    pattern(scopes[b], obj)?;
    let (s, t) = (sources[a], sources[b]);
    if s.get(..formal.span.start as usize)? != t.get(..input.span.start as usize)?
        || formal.span.source_text(s) != obj.span.source_text(t)
        || s.get(formal.span.end as usize..=body.span.start as usize)?
            != t.get(input.span.end as usize..=changed.span.start as usize)?
        || !t
            .get(changed.span.start as usize + 1..first.span().start as usize)?
            .trim_ascii()
            .is_empty()
        || s.get(body.span.start as usize + 1..)?.trim_ascii_start()
            != t.get(first.span().end as usize..)?.trim_ascii_start()
    {
        return None;
    }
    let mut patterns = [range(formal.span); 2];
    patterns[b] = range(obj.span);
    Some(DataProps {
        export: left.id.as_ref()?.name.to_string(),
        parameter_side: side,
        declarations: functions.map(|f| range(f.span)),
        patterns,
        input: range(input.span),
        initializer: range(first.span()),
        properties,
        defaults,
        rest: formal.rest.is_some(),
    })
}

fn locate<'a>(
    sources: [&str; 2],
    modules: [(&'a Program<'a>, &'a Semantic<'a>); 2],
) -> Option<DataProps> {
    let [(a, sa), (b, sb)] = modules;
    if dynamic(sa) || dynamic(sb) {
        return None;
    }
    let (mut left, mut right) = (exported(a), exported(b));
    let mut pair = None;
    loop {
        match (left.next(), right.next()) {
            (None, None) => break,
            (Some(x), Some(y)) if x.content_eq(y) => {}
            (Some(x), Some(y)) if pair.is_none() => pair = Some([x, y]),
            _ => return None,
        }
    }
    let functions = pair?;
    let scopes = [sa.scoping(), sb.scoping()];
    (0..2).find_map(|side| compare(sources, scopes, functions, side))
}

#[doc = "# Errors\nRejects malformed or over-budget strict modules. A match requires plain data props at every invocation."]
pub fn data_props(sources: [&str; 2]) -> Result<Option<DataProps>, String> {
    if sources[0] == sources[1]
        || !sources.iter().any(|s| s.contains("const {"))
        || !sources.iter().any(|s| s.contains("({"))
    {
        return Ok(None);
    }
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        Ok(locate(sources, modules))
    })
}
