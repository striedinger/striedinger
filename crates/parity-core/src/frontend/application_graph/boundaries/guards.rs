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

pub(super) fn nonnull(sem: &Semantic<'_>, id: &IdentifierReference<'_>) -> Option<[u32; 2]> {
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
    let pos = id.span;
    for ancestor in sem.nodes().ancestor_kinds(reference.node_id()).take(32) {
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
        if establishes(sem, test, positive, slot, 0) {
            return Some([test.span().start, test.span().end]);
        }
    }
    None
}
