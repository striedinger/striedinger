use super::{Component, Expression, JsxComparison, PreservedTest, Replacement, Scalar, Tree};
use oxc_ast::ast::JSXExpressionContainer;
use oxc_span::{ContentEq, GetSpan, Span};

fn test<'a>(node: &'a JSXExpressionContainer<'a>) -> Option<&'a Expression<'a>> {
    let Expression::ConditionalExpression(branch) = node.expression.as_expression()? else {
        return None;
    };
    Some(&branch.test)
}

fn wrapped<'a>(
    expr: &'a Expression<'a>,
    plain: &Expression<'_>,
    sources: [&str; 2],
) -> Option<Span> {
    let Expression::UnaryExpression(outer) = expr else {
        return None;
    };
    let Expression::UnaryExpression(inner) = &outer.argument else {
        return None;
    };
    if outer.operator.as_str() != "!" || inner.operator.as_str() != "!" {
        return None;
    }
    let enclosed = match &inner.argument {
        Expression::ParenthesizedExpression(group) if group.expression.content_eq(plain) => {
            &group.expression
        }
        value => value,
    };
    let span = enclosed.span();
    let [wrapped, original] = sources;
    let text = span.source_text(wrapped);
    if text != plain.span().source_text(original) || !enclosed.content_eq(plain) {
        return None;
    }
    let prefix = wrapped.get(outer.span.start as usize..span.start as usize)?;
    let suffix = wrapped.get(span.end as usize..outer.span.end as usize)?;
    matches!((prefix, suffix), ("!!", "") | ("!!(", ")")).then_some(span)
}

fn continuation(span: Span, negations: u8) -> Component {
    let mut value = Scalar::Prop("$completion".into());
    for _ in 0..negations + 2 {
        value = Scalar::Not(Box::new(value));
    }
    Component {
        cost: usize::from(negations) + 3,
        locals: vec![],
        initial: vec![],
        events: vec![],
        start_byte: span.start,
        end_byte: span.end,
        tree: Tree::Leaf(value),
    }
}

fn replacement(tests: [&Expression<'_>; 2], sources: [&str; 2]) -> Option<Replacement> {
    let [a, b] = tests;
    let [before, after] = sources;
    let (operands, negations) = if let Some(span) = wrapped(a, b, sources) {
        ([span, b.span()], [2, 0])
    } else {
        ([a.span(), wrapped(b, a, [after, before])?], [0, 2])
    };
    let operand_sha256 = crate::sha256(operands[0].source_text(before).as_bytes());
    let declarations = [0, 1].map(|i| continuation(tests[i].span(), negations[i]));
    Some(Replacement {
        object_input: None,
        strict_swap: None,
        linked_helpers: [None, None],
        name: format!("jsx@{}", a.span().start),
        kind: "jsx_guard",
        parameters: vec![],
        site_bindings: None,
        preserved_operation: None,
        preserved_test: Some(PreservedTest {
            operand_sha256,
            operand_ranges: operands.map(|s| [s.start, s.end]),
            negations,
        }),
        comparison: JsxComparison::encode(declarations, true),
    })
}

pub(super) fn compare(
    sources: [&str; 2],
    containers: &[Vec<&JSXExpressionContainer<'_>>; 2],
) -> Option<Vec<Replacement>> {
    if !sources.iter().any(|s| s.contains("!!")) {
        return None;
    }
    let [left, right] = containers.each_ref().map(|nodes| {
        nodes
            .iter()
            .filter_map(|node| test(node))
            .collect::<Vec<_>>()
    });
    if left.len() != right.len() {
        return None;
    }
    let [before, after] = sources;
    let (mut i, mut j) = (0, 0);
    let mut edits = vec![];
    for (a, b) in left.into_iter().zip(right) {
        if before.get(i..a.span().start as usize)? != after.get(j..b.span().start as usize)? {
            return None;
        }
        i = a.span().end as usize;
        j = b.span().end as usize;
        if a.span().source_text(before) != b.span().source_text(after) {
            edits.push(replacement([a, b], sources)?);
        }
    }
    (!edits.is_empty() && before[i..] == after[j..]).then_some(edits)
}
