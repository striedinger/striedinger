use super::{Expression, parse_bounded};
use oxc_ast::{AstKind, ast::RegExpLiteral};
use oxc_regular_expression::ast::{
    BoundaryAssertionKind, CharacterClassContents, CharacterClassContentsKind,
    CharacterClassEscapeKind, Disjunction, Term,
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, SourceType};
use serde::Serialize;

#[derive(Serialize)]
pub struct RegExpSite {
    method: &'static str,
    literals: [[u32; 2]; 2],
    unicode_side: usize,
}

pub struct RegExpEquivalence {
    pub sites: Vec<RegExpSite>,
    pub canonical: String,
}

fn units(min: u32, max: u32) -> bool {
    min <= max && max <= 0xffff && (max < 0xd800 || min > 0xdfff)
}

fn positive(kind: CharacterClassEscapeKind) -> bool {
    matches!(
        kind,
        CharacterClassEscapeKind::D | CharacterClassEscapeKind::W | CharacterClassEscapeKind::S
    )
}

fn member(item: &CharacterClassContents<'_>) -> bool {
    match item {
        CharacterClassContents::Character(c) => units(c.value, c.value),
        CharacterClassContents::CharacterClassRange(r) => units(r.min.value, r.max.value),
        CharacterClassContents::CharacterClassEscape(e) => positive(e.kind),
        _ => false,
    }
}

fn consumes(term: &Term<'_>, depth: u8) -> Option<bool> {
    if depth > 32 {
        return None;
    }
    match term {
        Term::BoundaryAssertion(a)
            if matches!(
                a.kind,
                BoundaryAssertionKind::Start | BoundaryAssertionKind::End
            ) =>
        {
            Some(false)
        }
        Term::Character(c) if units(c.value, c.value) => Some(true),
        Term::CharacterClassEscape(e) if positive(e.kind) => Some(true),
        Term::CharacterClass(c)
            if !c.negative
                && !c.strings
                && c.kind == CharacterClassContentsKind::Union
                && !c.body.is_empty()
                && c.body.iter().all(member) =>
        {
            Some(true)
        }
        Term::IgnoreGroup(g) if g.modifiers.is_none() => nonempty(&g.body, depth + 1),
        Term::CapturingGroup(g) if g.name.is_none() => nonempty(&g.body, depth + 1),
        Term::Quantifier(q) if q.min <= 65535 && q.max.is_none_or(|n| n <= 65535) => {
            let mandatory = consumes(&q.body, depth + 1)?;
            Some(mandatory && q.min > 0)
        }
        _ => None,
    }
}

fn nonempty(body: &Disjunction<'_>, depth: u8) -> Option<bool> {
    let mut all = !body.body.is_empty();
    for branch in &body.body {
        let mut required = false;
        for term in &branch.body {
            required |= consumes(term, depth)?;
        }
        all &= required;
    }
    Some(all)
}

type Receiver<'a> = (&'static str, &'a RegExpLiteral<'a>);

fn receivers<'a>(semantic: &Semantic<'a>) -> Vec<Receiver<'a>> {
    let mut result = Vec::new();
    for node in semantic.nodes().iter() {
        let AstKind::CallExpression(call) = node.kind() else {
            continue;
        };
        let Expression::StaticMemberExpression(m) = &call.callee else {
            continue;
        };
        let Expression::RegExpLiteral(re) = &m.object else {
            continue;
        };
        if call.optional
            || m.optional
            || !matches!(call.arguments.as_slice(), [arg] if arg.as_expression().is_some())
        {
            continue;
        }
        let method = match m.property.name.as_str() {
            "test" => "test",
            "exec" => "exec",
            _ => continue,
        };
        result.push((method, &**re));
    }
    result.sort_unstable_by_key(|(_, r)| r.span.start);
    result
}

fn compare(sources: [&str; 2], [left, right]: [Vec<Receiver<'_>>; 2]) -> Option<RegExpEquivalence> {
    if left.len() != right.len() {
        return None;
    }
    let mut sites = Vec::new();
    let mut canonical = String::with_capacity(sources[0].len());
    let mut cursor = [0, 0];
    for ((method, a), (other, b)) in left.into_iter().zip(right) {
        if method != other {
            return None;
        }
        let literals = [a, b].map(|r| [r.span.start, r.span.end]);
        let [[x, y], [u, v]] = literals.map(|span| span.map(|i| i as usize));
        let before = sources[0].get(x..y)?;
        let after = sources[1].get(u..v)?;
        if before == after {
            continue;
        }
        if sites.len() >= 128 || sources[0].get(cursor[0]..x)? != sources[1].get(cursor[1]..u)? {
            return None;
        }
        let (unicode_side, plain) = if before.strip_suffix('u') == Some(after) {
            (0, after)
        } else if after.strip_suffix('u') == Some(before) {
            (1, before)
        } else {
            return None;
        };
        if !plain.ends_with('/') || plain.len() > 514 {
            return None;
        }
        let original = a.regex.pattern.pattern.as_deref()?;
        let candidate = b.regex.pattern.pattern.as_deref()?;
        if !nonempty(&original.body, 0)?
            || !nonempty(&candidate.body, 0)?
            || !original.content_eq(candidate)
        {
            return None;
        }
        canonical.push_str(sources[0].get(cursor[0]..x)?);
        canonical.push_str(plain);
        cursor = [y, v];
        sites.push(RegExpSite {
            method,
            literals,
            unicode_side,
        });
    }
    let tail = sources[0].get(cursor[0]..)?;
    if sites.is_empty() || tail != sources[1].get(cursor[1]..)? {
        return None;
    }
    canonical.push_str(tail);
    Some(RegExpEquivalence { sites, canonical })
}

#[doc = "Requires standard `RegExp` test and exec intrinsics throughout evaluation.\n# Errors\nRejects invalid or over-budget strict ESM inputs."]
pub fn regexp_intrinsic_equivalence(
    sources: [&str; 2],
) -> Result<Option<RegExpEquivalence>, String> {
    let [a, b] = sources;
    let keep = |x: &u8| *x != b'u';
    if a == b || !a.bytes().filter(keep).eq(b.bytes().filter(keep)) {
        return Ok(None);
    }
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        Ok(compare(sources, modules.map(|(_, s)| receivers(s))))
    })
}
