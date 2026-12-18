use super::{parse_bounded, range};
use crate::frontend::{
    continuations::dynamic,
    emitted_jsx::{constant, read, stable},
};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, Expression, FunctionBody, Statement, TryStatement, VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, SourceType, Span};
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Plan {
    pub(super) rewrite: &'static str,
    pub(super) expanded_side: usize,
    pub(super) statements: [[u32; 2]; 2],
    pub(super) operands: Vec<[[u32; 2]; 2]>,
}

fn returned<'a>(stmt: &'a Statement<'a>) -> Option<&'a Expression<'a>> {
    let Statement::ReturnStatement(ret) = stmt else {
        return None;
    };
    Some(ret.argument.as_ref()?.without_parentheses())
}

fn branch<'a>(stmt: &'a Statement<'a>) -> Option<&'a Expression<'a>> {
    if let Statement::BlockStatement(block) = stmt {
        let [only] = block.body.as_slice() else {
            return None;
        };
        returned(only)
    } else {
        returned(stmt)
    }
}

fn value<'a>(
    sem: &Semantic<'_>,
    stmt: &'a Statement<'a>,
    result: &Expression<'_>,
) -> Option<&'a Expression<'a>> {
    let local = constant(stmt)?;
    let BindingPattern::BindingIdentifier(id) = &local.id else {
        return None;
    };
    let scope = sem.scoping();
    if read(scope, result)? != stable(scope, id)?
        || scope.get_resolved_references(id.symbol_id.get()?).count() != 1
    {
        return None;
    }
    let expression = local.init.as_ref()?.without_parentheses();
    matches!(
        expression,
        Expression::CallExpression(_)
            | Expression::AwaitExpression(_)
            | Expression::ImportExpression(_)
            | Expression::ComputedMemberExpression(_)
            | Expression::StaticMemberExpression(_)
    )
    .then_some(expression)
}

fn fallthrough(
    side: usize,
    texts: [&str; 2],
    before: &FunctionBody<'_>,
    after: &FunctionBody<'_>,
) -> Option<Plan> {
    let (Statement::ReturnStatement(ret), prior) = before.statements.split_last()? else {
        return None;
    };
    if ret.argument.is_some()
        || !prior
            .iter()
            .zip(&after.statements)
            .all(|(a, b)| a.span() == b.span() && a.content_eq(b))
    {
        return None;
    }
    let close = after.span.end.checked_sub(1)?;
    let a = texts[side];
    let b = texts[1 - side];
    if a.get(..ret.span.start as usize)?.trim_ascii_end()
        != b.get(..close as usize)?.trim_ascii_end()
        || !a
            .get(ret.span.end as usize..before.span.end.checked_sub(1)? as usize)?
            .trim_ascii()
            .is_empty()
        || a.get(before.span.end as usize - 1..)? != b.get(close as usize..)?
        || !b.get(close as usize..)?.starts_with('}')
    {
        return None;
    }
    let mut statements = [range(ret.span), [close, close]];
    statements.swap(side, 0);
    Some(Plan {
        rewrite: "fallthrough",
        expanded_side: side,
        statements,
        operands: Vec::new(),
    })
}

fn same_block(a: &[Statement<'_>], b: &[Statement<'_>], texts: [&str; 2]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(s,t)| {
        !matches!(s, Statement::VariableDeclaration(d) if matches!(d.kind, VariableDeclarationKind::Using | VariableDeclarationKind::AwaitUsing))
        && s.content_eq(t) && s.span().source_text(texts[0]) == t.span().source_text(texts[1])
    })
}

fn settlement<'a>(
    a: &'a TryStatement<'a>,
    b: &'a TryStatement<'a>,
    texts: [&str; 2],
) -> Option<(&'static str, &'a Expression<'a>)> {
    let (left, right) = (a.handler.as_ref()?, b.handler.as_ref()?);
    if a.finalizer.is_some()
        || b.finalizer.is_some()
        || !left.param.content_eq(&right.param)
        || left
            .param
            .as_ref()
            .is_some_and(|p| !matches!(p.pattern, BindingPattern::BindingIdentifier(_)))
    {
        return None;
    }
    let bodies = [a.block.body.as_slice(), b.block.body.as_slice()];
    let handlers = [left.body.body.as_slice(), right.body.body.as_slice()];
    for (rule, [prefix, full], [fixed, other]) in [
        ("try_result", bodies, handlers),
        ("catch_result", handlers, bodies),
    ] {
        if let Some((tail, prior)) = full.split_last()
            && matches!(fixed.last(), Some(Statement::ReturnStatement(_)))
            && same_block(fixed, other, texts)
            && same_block(prefix, prior, texts)
        {
            return Some((rule, returned(tail)?));
        }
    }
    None
}

fn match_body<'a>(
    side: usize,
    sem: &Semantic<'_>,
    texts: [&str; 2],
    before: &'a FunctionBody<'a>,
    after: &'a FunctionBody<'a>,
) -> Option<Plan> {
    if before.statements.len() != after.statements.len() + 1
        || !before.directives.content_eq(&after.directives)
    {
        return None;
    }
    if !matches!(sem.nodes().parent_kind(before.node_id.get()), AstKind::Function(f) if f.generator)
        && let Some(plan) = fallthrough(side, texts, before, after)
    {
        return Some(plan);
    }
    let [.., first, last] = before.statements.as_slice() else {
        return None;
    };
    let direct = after.statements.last()?;
    let span = Span::new(first.span().start, last.span().end);
    let other = direct.span();
    if span.start != other.start
        || texts[side][..span.start as usize] != texts[1 - side][..other.start as usize]
        || texts[side][span.end as usize..] != texts[1 - side][other.end as usize..]
        || !before
            .statements
            .iter()
            .take(before.statements.len() - 2)
            .zip(&after.statements)
            .all(|(x, y)| x.span() == y.span() && x.content_eq(y))
    {
        return None;
    }
    let result = returned(last)?;
    let (rewrite, pairs) = if let (Statement::TryStatement(a), Statement::TryStatement(b)) =
        (first, direct)
    {
        if !matches!(result, Expression::BooleanLiteral(_))
            || !matches!(sem.nodes().parent_kind(before.node_id.get()), AstKind::Function(f) if f.r#async && !f.generator)
        {
            return None;
        }
        let (rule, moved) = settlement(a, b, [texts[side], texts[1 - side]])?;
        (rule, vec![(result, moved)])
    } else {
        let compact = returned(direct)?;
        if let Statement::IfStatement(guard) = first {
            if guard.alternate.is_some() {
                return None;
            }
            let Expression::ConditionalExpression(c) = compact else {
                return None;
            };
            (
                "conditional",
                vec![
                    (
                        guard.test.without_parentheses(),
                        c.test.without_parentheses(),
                    ),
                    (
                        branch(&guard.consequent)?,
                        c.consequent.without_parentheses(),
                    ),
                    (result, c.alternate.without_parentheses()),
                ],
            )
        } else if let Some((base, receiver)) =
            super::guard::receivers(result, compact, [texts[side], texts[1 - side]])
        {
            ("receiver", vec![(value(sem, first, base)?, receiver)])
        } else {
            let stored = value(sem, first, result)?;
            ("return_value", vec![(stored, compact)])
        }
    };
    let mut operands = Vec::new();
    for (left, right) in pairs {
        if !left.content_eq(right)
            || left.span().source_text(texts[side]) != right.span().source_text(texts[1 - side])
        {
            return None;
        }
        let mut operand = [range(left.span()), range(right.span())];
        operand.swap(side, 0);
        operands.push(operand);
    }
    let mut statements = [range(span), range(other)];
    statements.swap(side, 0);
    Some(Plan {
        rewrite,
        expanded_side: side,
        statements,
        operands,
    })
}

fn bodies<'a>(sem: &'a Semantic<'a>) -> impl Iterator<Item = &'a FunctionBody<'a>> {
    sem.nodes().iter().filter_map(|node| match node.kind() {
        AstKind::FunctionBody(body) => Some(body),
        _ => None,
    })
}

pub(super) fn compare(texts: [&str; 2]) -> Option<Plan> {
    parse_bounded(
        texts,
        SourceType::mjs(),
        true,
        8192,
        true,
        |[(_, left), (_, right)]| {
            if dynamic(left) || dynamic(right) {
                return Ok(None);
            }
            if let Some(plan) = super::guard::arrow(texts, left, right) {
                return Ok(Some(plan));
            }
            for (a, b) in bodies(left).zip(bodies(right)) {
                if a.span.start != b.span.start {
                    break;
                }
                if let Some(plan) = super::guard::compare(0, left, texts, a, b)
                    .or_else(|| super::guard::compare(1, right, texts, b, a))
                {
                    return Ok(Some(plan));
                }
                if a.statements.len() != b.statements.len() {
                    return Ok(match_body(0, left, texts, a, b)
                        .or_else(|| match_body(1, right, texts, b, a)));
                }
            }
            Ok(None)
        },
    )
    .ok()
    .flatten()
}
