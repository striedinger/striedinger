use super::{range, tail::Plan};
use oxc_ast::{
    AstKind,
    ast::{Expression, FunctionBody, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, Span};

fn unwrap_block<'a>(s: &'a Statement<'a>) -> Option<&'a Statement<'a>> {
    if let Statement::BlockStatement(block) = s {
        let [only] = block.body.as_slice() else {
            return None;
        };
        Some(only)
    } else {
        Some(s)
    }
}

fn same(a: &Expression<'_>, b: &Expression<'_>, texts: [&str; 2]) -> Option<[[u32; 2]; 2]> {
    let [a, b] = [a.without_parentheses(), b.without_parentheses()];
    (a.content_eq(b) && a.span().source_text(texts[0]) == b.span().source_text(texts[1]))
        .then(|| [range(a.span()), range(b.span())])
}

fn rewrite<'a>(
    before: &'a Statement<'a>,
    after: &'a Statement<'a>,
    last: bool,
) -> Option<(&'static str, [(&'a Expression<'a>, &'a Expression<'a>); 2])> {
    let Statement::IfStatement(guard) = before else {
        return None;
    };
    if guard.alternate.is_some() {
        return None;
    }
    match (unwrap_block(&guard.consequent)?, after) {
        (Statement::ExpressionStatement(a), Statement::ExpressionStatement(b)) => {
            let Expression::LogicalExpression(op) = b.expression.without_parentheses() else {
                return None;
            };
            let test = match op.operator.as_str() {
                "&&" => &guard.test,
                "||" if let Expression::UnaryExpression(t) = guard.test.without_parentheses()
                    && t.operator.as_str() == "!" =>
                {
                    &t.argument
                }
                _ => return None,
            };
            Some((
                "guarded_effect",
                [(test, &op.left), (&a.expression, &op.right)],
            ))
        }
        (Statement::ReturnStatement(a), Statement::ReturnStatement(b)) if last => {
            let Expression::ConditionalExpression(c) = b.argument.as_ref()?.without_parentheses()
            else {
                return None;
            };
            let Expression::UnaryExpression(void) = c.alternate.without_parentheses() else {
                return None;
            };
            if void.operator.as_str() != "void"
                || !matches!(&void.argument,Expression::NumericLiteral(n) if n.value==0.0)
            {
                return None;
            }
            Some((
                "guarded_return",
                [
                    (&guard.test, &c.test),
                    (a.argument.as_ref()?, &c.consequent),
                ],
            ))
        }
        _ => None,
    }
}

pub(super) fn compare(
    side: usize,
    sem: &Semantic<'_>,
    texts: [&str; 2],
    before: &FunctionBody<'_>,
    after: &FunctionBody<'_>,
) -> Option<Plan> {
    if !before.directives.content_eq(&after.directives)
        || before.statements.len() != after.statements.len()
    {
        return None;
    }
    if !before
        .statements
        .iter()
        .zip(&after.statements)
        .any(|(a, b)| {
            matches!(a, Statement::IfStatement(_)) && !matches!(b, Statement::IfStatement(_))
        })
    {
        return None;
    }
    match sem.nodes().parent_kind(before.node_id.get()) {
        AstKind::Function(f) if !f.generator => (),
        AstKind::ArrowFunctionExpression(_) => (),
        _ => return None,
    }
    let mut changes = before
        .statements
        .iter()
        .zip(&after.statements)
        .enumerate()
        .filter(|(_, (x, y))| !x.content_eq(y));
    let (index, (a, b)) = changes.next()?;
    if changes.next().is_some() {
        return None;
    }
    let (rule, exprs) = rewrite(a, b, index + 1 == before.statements.len())?;
    let [left, right] = [texts[side], texts[1 - side]];
    let [x, y] = [a.span(), b.span()];
    if left.get(..x.start as usize)? != right.get(..y.start as usize)?
        || left.get(x.end as usize..)? != right.get(y.end as usize..)?
    {
        return None;
    }
    let mut operands = Vec::new();
    for (p, q) in exprs {
        let mut pair = same(p, q, [left, right])?;
        pair.swap(side, 0);
        operands.push(pair);
    }
    let mut statements = [range(x), range(y)];
    statements.swap(side, 0);
    Some(Plan {
        rewrite: rule,
        expanded_side: side,
        statements,
        operands,
    })
}

fn receiver<'a>(value: &'a Expression<'a>) -> Option<(&'a Expression<'a>, Span)> {
    let Expression::CallExpression(c) = value else {
        return None;
    };
    let member = c.callee.as_member_expression()?;
    if c.optional || member.optional() {
        return None;
    }
    let object = member.object();
    Some((
        object.without_parentheses(),
        Span::new(object.span().end, c.span.end),
    ))
}

pub(super) fn receivers<'a>(
    x: &'a Expression<'a>,
    y: &'a Expression<'a>,
    texts: [&str; 2],
) -> Option<(&'a Expression<'a>, &'a Expression<'a>)> {
    let (left, a) = receiver(x)?;
    let (right, b) = receiver(y)?;
    (a.source_text(texts[0]) == b.source_text(texts[1])).then_some((left, right))
}

fn arrows<'a>(
    sem: &'a Semantic<'a>,
) -> impl Iterator<Item = &'a oxc_ast::ast::ArrowFunctionExpression<'a>> {
    sem.nodes().iter().filter_map(|n| match n.kind() {
        AstKind::ArrowFunctionExpression(f) => Some(f),
        _ => None,
    })
}

pub(super) fn arrow<'a>(
    texts: [&str; 2],
    left: &'a Semantic<'a>,
    right: &'a Semantic<'a>,
) -> Option<Plan> {
    use oxc_ast::ast::ArrowFunctionBody;
    for (a, b) in arrows(left).zip(arrows(right)) {
        if a.span.start != b.span.start {
            return None;
        }
        let (side, body, compact) = match (&a.body, &b.body) {
            (ArrowFunctionBody::FunctionBody(block), rhs) if rhs.as_expression().is_some() => {
                (0, block, rhs.as_expression()?)
            }
            (lhs, ArrowFunctionBody::FunctionBody(block)) if lhs.as_expression().is_some() => {
                (1, block, lhs.as_expression()?)
            }
            _ => continue,
        };
        let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
            return None;
        };
        let [x, y] = [a.body.span(), b.body.span()];
        let suffix = texts[0].get(x.end as usize..)?;
        if !body.directives.is_empty()
            || a.r#async != b.r#async
            || !a.params.content_eq(&b.params)
            || texts[0].get(..x.start as usize)? != texts[1].get(..y.start as usize)?
            || suffix != texts[1].get(y.end as usize..)?
            || !matches!(
                suffix.trim_ascii_start().as_bytes().first(),
                None | Some(b';' | b',' | b')' | b']' | b'}')
            )
        {
            return None;
        }
        let mut pair = same(
            ret.argument.as_ref()?,
            compact,
            [texts[side], texts[1 - side]],
        )?;
        pair.swap(side, 0);
        return Some(Plan {
            rewrite: "arrow_return",
            expanded_side: side,
            statements: [range(x), range(y)],
            operands: vec![pair],
        });
    }
    None
}
