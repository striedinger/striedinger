use super::range;
use oxc_ast::ast::{Expression, Function, Statement, VariableDeclarationKind};
use oxc_semantic::Scoping;
use oxc_span::{ContentEq, GetSpan, Span};
use serde::Serialize;

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CallbackCheck {
    ProvenEquivalent {
        method: &'static str,
        common_sha256: String,
        common_bytes: usize,
        tails: [Option<[u32; 2]>; 2],
    },
    Unsupported {
        diagnostic: &'static str,
    },
}

struct Prefix<'a, 'b> {
    bytes: &'b str,
    statements: &'a [Statement<'a>],
    tail: Option<Span>,
}

fn prefix<'a, 'b>(f: &'a Function<'a>, text: &'b str, scope: &Scoping) -> Option<Prefix<'a, 'b>> {
    let body = f.body.as_ref()?;
    let (statements, tail) = match body.statements.split_last() {
        Some((Statement::ReturnStatement(ret), earlier))
            if matches!(ret.span.source_text(text), "return;" | "return undefined;") =>
        {
            if let Some(argument) = &ret.argument {
                let Expression::Identifier(id) = argument else {
                    return None;
                };
                let reference = scope.get_reference(id.reference_id.get()?);
                if id.name != "undefined" || reference.symbol_id().is_some() {
                    return None;
                }
            }
            (earlier, Some(ret.span))
        }
        _ => (body.statements.as_slice(), None),
    };
    if statements.iter().any(|s| {
        matches!(s, Statement::VariableDeclaration(d) if matches!(
            d.kind, VariableDeclarationKind::Using | VariableDeclarationKind::AwaitUsing
        ))
    }) {
        return None;
    }
    let end = statements
        .last()
        .map(|s| s.span().end)
        .or_else(|| body.directives.last().map(|d| d.span.end))
        .unwrap_or(body.span.start + 1);
    let close = body.span.end.checked_sub(1)?;
    let blank = |start: u32, stop: u32| {
        text.get(start as usize..stop as usize)
            .is_some_and(|s| s.bytes().all(|b| b.is_ascii_whitespace()))
    };
    if !blank(end, tail.map_or(close, |s| s.start)) || !blank(tail.map_or(close, |s| s.end), close)
    {
        return None;
    }
    Some(Prefix {
        bytes: text.get(f.span.start as usize..end as usize)?,
        statements,
        tail,
    })
}

pub(in crate::frontend) fn check<'a>(
    left: &'a Function<'a>,
    right: &'a Function<'a>,
    [original, candidate]: [&str; 2],
    [before, after]: [&Scoping; 2],
) -> CallbackCheck {
    let source = left.span.source_text(original);
    if source == right.span.source_text(candidate) && left.content_eq(right) {
        return CallbackCheck::ProvenEquivalent {
            method: "identical",
            common_sha256: crate::sha256(source.as_bytes()),
            common_bytes: source.len(),
            tails: [None, None],
        };
    }
    if let (Some(a), Some(b)) = (
        prefix(left, original, before),
        prefix(right, candidate, after),
    ) && (a.tail.is_some() || b.tail.is_some())
        && a.bytes == b.bytes
        && a.statements.len() == b.statements.len()
        && a.statements
            .iter()
            .zip(b.statements)
            .all(|(x, y)| x.content_eq(y))
        && left.params.content_eq(&right.params)
        && left.id.content_eq(&right.id)
        && left
            .body
            .as_ref()
            .zip(right.body.as_ref())
            .is_some_and(|(x, y)| x.directives.content_eq(&y.directives))
    {
        return CallbackCheck::ProvenEquivalent {
            method: "tail_completion",
            common_sha256: crate::sha256(a.bytes.as_bytes()),
            common_bytes: a.bytes.len(),
            tails: [a.tail.map(range), b.tail.map(range)],
        };
    }
    CallbackCheck::Unsupported {
        diagnostic: "Expected identical ordinary callbacks or a shared body prefix with a terminal bare or unshadowed undefined return",
    }
}
