use super::{Component, Expression, JsxComparison, Replacement, Scalar, Tree};
use oxc_ast::AstKind;
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, Span};

#[derive(serde::Serialize)]
pub struct StrictSwap {
    context: &'static str,
    ranges: [[u32; 2]; 2],
    operand_ranges: [[u32; 2]; 2],
    arm_ranges: [[u32; 2]; 2],
    arm_sha256: String,
    operators: [&'static str; 2],
    null_first: [bool; 2],
}

pub(super) fn offset([before, after]: [&str; 2]) -> Option<usize> {
    if before.len() != after.len() {
        return None;
    }
    let i = before
        .bytes()
        .zip(after.bytes())
        .position(|(a, b)| a != b)?;
    matches!(
        (before.get(i..i + 3)?, after.get(i..i + 3)?),
        ("!==", "===") | ("===", "!==")
    )
    .then_some(i)
}

struct Site<'a> {
    context: &'static str,
    parent: Span,
    span: Span,
    left: &'a Expression<'a>,
    right: &'a Expression<'a>,
    arm: &'a Expression<'a>,
    negative: bool,
    null_first: bool,
}

fn find<'a>(s: &Semantic<'a>, source: &str, offset: usize) -> Option<Site<'a>> {
    let nodes = s.nodes();
    for node in nodes.iter() {
        let AstKind::ConditionalExpression(c) = node.kind() else {
            continue;
        };
        let Expression::BinaryExpression(test) = &c.test else {
            continue;
        };
        let (context, parent) = match nodes.parent_kind(node.id()) {
            AstKind::ArrayExpression(array) => ("array", array.span),
            AstKind::JSXExpressionContainer(container) => ("jsx", container.span),
            _ => continue,
        };
        let op = test.operator.as_str();
        let between = |a: u32, b: u32| source.get(a as usize..b as usize).map(str::trim_ascii);
        if !matches!(op, "===" | "!==")
            || source.get(offset..offset + 3) != Some(op)
            || offset < test.left.span().end as usize
            || offset + 3 > test.right.span().start as usize
            || between(test.left.span().end, test.right.span().start) != Some(op)
            || test.left.span().start != c.span.start
            || test.right.span().end != test.span.end
            || between(test.span.end, c.consequent.span().start) != Some("?")
            || between(c.consequent.span().end, c.alternate.span().start) != Some(":")
            || c.alternate.span().end != c.span.end
        {
            continue;
        }
        let (arm, null_first) = match (&c.consequent, &c.alternate) {
            (Expression::NullLiteral(_), arm) => (arm, true),
            (arm, Expression::NullLiteral(_)) => (arm, false),
            _ => continue,
        };
        if matches!(
            arm,
            Expression::ParenthesizedExpression(_)
                | Expression::JSXElement(_)
                | Expression::JSXFragment(_)
        ) {
            return Some(Site {
                context,
                parent,
                span: c.span,
                left: &test.left,
                right: &test.right,
                arm,
                negative: op == "!==",
                null_first,
            });
        }
    }
    None
}

fn decision(site: &Site<'_>) -> Component {
    let mut value = Scalar::Equal(
        Box::new(Scalar::Prop("$left".into())),
        Box::new(Scalar::Prop("$right".into())),
    );
    if site.negative {
        value = Scalar::Not(Box::new(value));
    }
    if site.null_first {
        value = Scalar::Not(Box::new(value));
    }
    Component {
        cost: 3 + usize::from(site.negative) + usize::from(site.null_first),
        locals: vec![],
        initial: vec![],
        events: vec![],
        start_byte: site.span.start,
        end_byte: site.span.end,
        tree: Tree::Leaf(value),
    }
}

fn range(span: Span) -> [u32; 2] {
    [span.start, span.end]
}

pub(super) fn compare(
    [before, after]: [&str; 2],
    [left, right]: [&Semantic<'_>; 2],
    offset: usize,
) -> Option<Replacement> {
    let a = find(left, before, offset)?;
    let b = find(right, after, offset)?;
    if a.context != b.context
        || a.parent != b.parent
        || a.span != b.span
        || a.negative == b.negative
        || a.null_first == b.null_first
        || a.left.span() != b.left.span()
        || a.right.span() != b.right.span()
        || before.get(a.span.end as usize..)? != after.get(b.span.end as usize..)?
    {
        return None;
    }
    for (x, y) in [(a.left, b.left), (a.right, b.right), (a.arm, b.arm)] {
        if x.span().source_text(before) != y.span().source_text(after) || !x.content_eq(y) {
            return None;
        }
    }
    let sites = [&a, &b];
    Some(Replacement {
        linked_helpers: [None, None],
        name: format!("strict@{}", a.span.start),
        kind: "strict_branch_swap",
        parameters: vec![],
        object_input: None,
        site_bindings: None,
        preserved_operation: None,
        preserved_test: None,
        strict_swap: Some(StrictSwap {
            context: a.context,
            ranges: sites.map(|s| range(s.span)),
            operand_ranges: [range(a.left.span()), range(a.right.span())],
            arm_ranges: sites.map(|s| range(s.arm.span())),
            arm_sha256: crate::sha256(a.arm.span().source_text(before).as_bytes()),
            operators: sites.map(|s| if s.negative { "!==" } else { "===" }),
            null_first: sites.map(|s| s.null_first),
        }),
        comparison: JsxComparison::encode(sites.map(decision), true),
    })
}
