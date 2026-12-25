use crate::frontend::emitted_jsx::read;
use oxc_ast::{
    AstKind,
    ast::{Expression, IdentifierReference, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};

fn establishes(
    sem: &Semantic<'_>,
    test: &Expression<'_>,
    positive: bool,
    slot: u32,
    depth: u8,
) -> bool {
    if depth >= 8 {
        return false;
    }
    match test.without_parentheses() {
        Expression::Identifier(_) => positive && read(sem.scoping(), test) == Some(slot),
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
            establishes(sem, &u.argument, !positive, slot, depth + 1)
        }
        Expression::BinaryExpression(b)
            if matches!(
                (b.operator.as_str(), positive),
                ("!=", true) | ("==", false)
            ) =>
        {
            let pair = |x: &Expression<'_>, y: &Expression<'_>| {
                matches!(y.without_parentheses(), Expression::NullLiteral(_))
                    && read(sem.scoping(), x) == Some(slot)
            };
            pair(&b.left, &b.right) || pair(&b.right, &b.left)
        }
        Expression::LogicalExpression(b)
            if matches!(
                (b.operator.as_str(), positive),
                ("&&", true) | ("||", false)
            ) =>
        {
            establishes(sem, &b.left, positive, slot, depth + 1)
                || establishes(sem, &b.right, positive, slot, depth + 1)
        }
        _ => false,
    }
}

fn exits(statement: &Statement<'_>) -> bool {
    match statement {
        Statement::ReturnStatement(_) | Statement::ThrowStatement(_) => true,
        Statement::BlockStatement(b) => matches!(
            b.body.as_slice(),
            [Statement::ReturnStatement(_) | Statement::ThrowStatement(_)]
        ),
        _ => false,
    }
}

fn prior<'a>(body: &'a [Statement<'a>], pos: Span) -> Option<&'a Expression<'a>> {
    let i = body.partition_point(|s| s.span().end <= pos.start);
    let Statement::IfStatement(branch) = body.get(i.checked_sub(1)?)? else {
        return None;
    };
    (branch.alternate.is_none() && exits(&branch.consequent)).then_some(&branch.test)
}

fn guard_subject(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(oxc_semantic::NodeId, u32)> {
    let scope = sem.scoping();
    let reference = scope.get_reference(id.reference_id.get()?);
    let symbol = reference.symbol_id()?;
    if !(scope.symbol_flags(symbol).is_const_variable()
        || matches!(
            sem.symbol_declaration(symbol).kind(),
            AstKind::FormalParameter(_)
        ))
        || scope.symbol_flags(symbol).is_import()
        || !scope.symbol_redeclarations(symbol).is_empty()
        || scope.root_scope_flags().contains_direct_eval()
        || scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
    {
        return None;
    }
    let slot = scope.symbol_span(symbol).start;
    Some((reference.node_id(), slot))
}

fn guarded<T>(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
    mut check: impl FnMut(&Expression<'_>, bool, u32) -> Option<T>,
) -> Option<(T, [u32; 2])> {
    let (node, slot) = guard_subject(sem, id)?;
    let pos = id.span;
    for ancestor in sem.nodes().ancestor_kinds(node).take(32) {
        let (test, positive) = match ancestor {
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) | AstKind::Class(_) => break,
            AstKind::LogicalExpression(b)
                if b.right.span().contains_inclusive(pos) && b.operator.as_str() == "&&" =>
            {
                (&b.left, true)
            }
            AstKind::ConditionalExpression(b) if !b.test.span().contains_inclusive(pos) => {
                (&b.test, b.consequent.span().contains_inclusive(pos))
            }
            AstKind::IfStatement(b) if !b.test.span().contains_inclusive(pos) => {
                (&b.test, b.consequent.span().contains_inclusive(pos))
            }
            AstKind::BlockStatement(b) => {
                if let Some(test) = prior(&b.body, pos) {
                    (test, false)
                } else {
                    continue;
                }
            }
            AstKind::FunctionBody(b) => {
                if let Some(test) = prior(&b.statements, pos) {
                    (test, false)
                } else {
                    continue;
                }
            }
            _ => continue,
        };
        if let Some(value) = check(test, positive, slot) {
            return Some((value, [test.span().start, test.span().end]));
        }
    }
    None
}

pub(super) fn nonnull(sem: &Semantic<'_>, id: &IdentifierReference<'_>) -> Option<[u32; 2]> {
    guarded(sem, id, |test, positive, slot| {
        establishes(sem, test, positive, slot, 0).then_some(())
    })
    .map(|((), span)| span)
}

fn comparison(
    sem: &Semantic<'_>,
    test: &Expression<'_>,
    positive: bool,
    slot: u32,
    depth: u8,
) -> Option<&'static str> {
    if depth >= 8 {
        return None;
    }
    match test.without_parentheses() {
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
            comparison(sem, &u.argument, !positive, slot, depth + 1)
        }
        Expression::LogicalExpression(l) if matches!(l.operator.as_str(), "||" | "&&") => {
            let left = comparison(sem, &l.left, positive, slot, depth + 1);
            let right = comparison(sem, &l.right, positive, slot, depth + 1);
            if (l.operator.as_str() == "&&") == positive {
                left.or(right)
            } else {
                left.filter(|_| left == right)
            }
        }
        Expression::BinaryExpression(c)
            if matches!(
                (c.operator.as_str(), positive),
                ("===", true) | ("!==", false)
            ) =>
        {
            let pair = |a: &Expression<'_>, b: &Expression<'_>| {
                if read(sem.scoping(), a) == Some(slot) {
                    return match b.without_parentheses() {
                        Expression::BooleanLiteral(_) => Some("boolean"),
                        Expression::NumericLiteral(_) => Some("number"),
                        Expression::StringLiteral(_) => Some("string"),
                        Expression::BigIntLiteral(_) => Some("bigint"),
                        Expression::NullLiteral(_) => Some("null"),
                        _ => None,
                    };
                }
                let Expression::UnaryExpression(u) = a.without_parentheses() else {
                    return None;
                };
                let Expression::StringLiteral(t) = b.without_parentheses() else {
                    return None;
                };
                if u.operator.as_str() != "typeof" || read(sem.scoping(), &u.argument) != Some(slot)
                {
                    return None;
                }
                match t.value.as_str()? {
                    "string" => Some("string"),
                    "number" => Some("number"),
                    "boolean" => Some("boolean"),
                    "bigint" => Some("bigint"),
                    _ => None,
                }
            };
            pair(&c.left, &c.right).or_else(|| pair(&c.right, &c.left))
        }
        _ => None,
    }
}

pub(super) fn primitive(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(&'static str, [u32; 2])> {
    guarded(sem, id, |test, positive, slot| {
        comparison(sem, test, positive, slot, 0)
    })
}

pub(super) fn number_test(sem: &Semantic<'_>, id: &IdentifierReference<'_>) -> Option<[u32; 2]> {
    guarded(sem, id, |test, positive, slot| {
        let (test, positive) = match test.without_parentheses() {
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                (&u.argument, !positive)
            }
            _ => (test, positive),
        };
        let Expression::CallExpression(c) = test.without_parentheses() else {
            return None;
        };
        if !positive
            || c.optional
            || c.arguments.len() != 1
            || read(sem.scoping(), c.arguments[0].as_expression()?) != Some(slot)
        {
            return None;
        }
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        let Expression::Identifier(base) = m.object.without_parentheses() else {
            return None;
        };
        (!m.optional
            && base.name == "Number"
            && sem
                .scoping()
                .get_reference(base.reference_id.get()?)
                .symbol_id()
                .is_none()
            && matches!(
                m.property.name.as_str(),
                "isFinite" | "isNaN" | "isSafeInteger" | "isInteger"
            ))
        .then_some(())
    })
    .map(|((), span)| span)
}

fn receiver(sem: &Semantic<'_>, e: &Expression<'_>, slot: u32, left: &mut usize) -> Option<Span> {
    *left = left.checked_sub(1)?;
    let mut sub = |v: &Expression<'_>| receiver(sem, v, slot, left);
    match e.without_parentheses() {
        Expression::StaticMemberExpression(m) if !m.optional => {
            if read(sem.scoping(), &m.object) == Some(slot) {
                Some(m.span)
            } else {
                sub(&m.object)
            }
        }
        Expression::ComputedMemberExpression(m) if !m.optional => {
            if read(sem.scoping(), &m.object) == Some(slot) {
                Some(m.span)
            } else {
                sub(&m.object).or_else(|| sub(&m.expression))
            }
        }
        Expression::BinaryExpression(b) => sub(&b.left).or_else(|| sub(&b.right)),
        Expression::LogicalExpression(b) => sub(&b.left),
        Expression::ConditionalExpression(c) => sub(&c.test),
        Expression::UnaryExpression(u) => sub(&u.argument),
        Expression::AwaitExpression(a) => sub(&a.argument),
        Expression::CallExpression(c) if !c.optional && c.arguments.len() <= 16 => {
            sub(&c.callee).or_else(|| c.arguments.iter().find_map(|a| sub(a.as_expression()?)))
        }
        _ => None,
    }
}

pub(super) fn prior_read(sem: &Semantic<'_>, id: &IdentifierReference<'_>) -> Option<[u32; 2]> {
    let (node, slot) = guard_subject(sem, id)?;
    let mut remaining = 128;
    let mut check =
        |e: &Expression<'_>| receiver(sem, e, slot, &mut remaining).map(|s| [s.start, s.end]);
    for node in sem.nodes().ancestor_kinds(node).take(32) {
        let body = match node {
            AstKind::FunctionBody(f) => &f.statements,
            AstKind::BlockStatement(b) => &b.body,
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) | AstKind::Class(_) => break,
            _ => {
                let prior = match node {
                    AstKind::IfStatement(i) => Some(&i.test),
                    AstKind::ConditionalExpression(c) => Some(&c.test),
                    AstKind::BinaryExpression(b) => Some(&b.left),
                    AstKind::LogicalExpression(l) => Some(&l.left),
                    AstKind::CallExpression(c) if !c.optional => {
                        for a in c.arguments.iter().take(16) {
                            if a.span().end > id.span.start {
                                break;
                            }
                            if let Some(span) = a.as_expression().and_then(&mut check) {
                                return Some(span);
                            }
                        }
                        Some(&c.callee)
                    }
                    _ => None,
                };
                if let Some(e) = prior
                    && e.span().end <= id.span.start
                    && let Some(span) = check(e)
                {
                    return Some(span);
                }
                continue;
            }
        };
        let end = body.partition_point(|s| s.span().end <= id.span.start);
        for stmt in body[..end].iter().rev().take(16) {
            let span = match stmt {
                Statement::ExpressionStatement(e) => check(&e.expression),
                Statement::IfStatement(i) => check(&i.test),
                Statement::VariableDeclaration(d) => d
                    .declarations
                    .iter()
                    .take(16)
                    .find_map(|v| check(v.init.as_ref()?)),
                _ => None,
            };
            if span.is_some() {
                return span;
            }
        }
    }
    None
}
