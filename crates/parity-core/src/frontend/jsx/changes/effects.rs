use super::{Context, Expression, Scalar};
use oxc_ast::ast::{ChainElement, MemberExpression};
use oxc_span::{ContentEq, GetSpan};

pub(in super::super) const COMPLETION: &str = "$completion";

#[derive(PartialEq, Eq, serde::Serialize)]
pub struct Receiver {
    pub binding: String,
    pub path: Vec<String>,
    pub invoke: bool,
}

#[derive(serde::Serialize)]
pub struct PreservedOperation {
    pub operand_ranges: [[u32; 2]; 2],
    pub operand_sha256: String,
    pub receiver: Option<Receiver>,
}

pub(super) fn operand<'a>(e: &'a Expression<'a>, depth: usize) -> Option<&'a Expression<'a>> {
    if depth > 32 {
        return None;
    }
    let next = |child| operand(child, depth + 1);
    match e {
        Expression::ParenthesizedExpression(p) => next(&p.expression),
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => next(&u.argument),
        Expression::BinaryExpression(b) if matches!(b.operator.as_str(), "===" | "!==") => {
            next(&b.left).or_else(|| next(&b.right))
        }
        Expression::BinaryExpression(b)
            if matches!(b.operator.as_str(), "<" | "<=" | ">" | ">=") =>
        {
            Some(e)
        }
        Expression::LogicalExpression(l) => next(&l.left),
        Expression::ConditionalExpression(c) => next(&c.test),
        Expression::CallExpression(_)
        | Expression::StaticMemberExpression(_)
        | Expression::ComputedMemberExpression(_)
        | Expression::ChainExpression(_) => Some(e),
        _ => None,
    }
}

pub(super) fn receiver(ctx: &mut Context<'_>, e: &Expression<'_>) -> Option<Receiver> {
    let call = match e {
        Expression::CallExpression(c) => Some(&**c),
        Expression::ChainExpression(chain) => match &chain.expression {
            ChainElement::CallExpression(c) => Some(&**c),
            _ => None,
        },
        _ => None,
    };
    let mut current = if let Some(c) = call {
        if !c.arguments.is_empty() {
            return None;
        }
        &c.callee
    } else {
        e
    };
    let mut path = vec![];
    while let Some(MemberExpression::StaticMemberExpression(m)) = current.get_member_expr() {
        if path.len() >= 16 || m.property.name.len() > 256 {
            return None;
        }
        path.push(m.property.name.to_string());
        current = &m.object;
    }
    let Expression::Identifier(id) = current else {
        return None;
    };

    let Scalar::Prop(binding) = ctx.identifier(id).ok()? else {
        return None;
    };
    path.reverse();
    Some(Receiver {
        binding,
        path,
        invoke: call.is_some(),
    })
}

pub(super) fn pair(
    operands: [&Expression<'_>; 2],
    receivers: [Option<Receiver>; 2],
    sources: [&str; 2],
) -> Option<PreservedOperation> {
    let [a, b] = operands;
    let [left, right] = receivers;
    let before = a.span().source_text(sources[0]);
    if before != b.span().source_text(sources[1]) || !a.content_eq(b) || left != right {
        return None;
    }
    Some(PreservedOperation {
        operand_ranges: operands.map(|v| [v.span().start, v.span().end]),
        operand_sha256: crate::sha256(before.as_bytes()),
        receiver: left,
    })
}
