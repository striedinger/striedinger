use super::{
    AstKind, BindingPattern, Expression, GetSpan, Semantic, Statement, Term,
    VariableDeclarationKind, bytes, origins::Origins,
};
use oxc_ast::ast::{AssignmentTarget, VariableDeclarator};

impl Origins {
    pub(super) fn assignment(
        &mut self,
        sem: &Semantic<'_>,
        d: &VariableDeclarator<'_>,
    ) -> Option<()> {
        if d.init.is_some() {
            return None;
        }
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let scope = sem.scoping();
        let symbol = id.symbol_id.get()?;
        if !scope.symbol_redeclarations(symbol).is_empty() {
            return None;
        }
        let nodes = sem.nodes();
        let AstKind::VariableDeclaration(v) = nodes.parent_kind(d.node_id.get()) else {
            return None;
        };
        if v.kind != VariableDeclarationKind::Let || v.declarations.len() != 1 {
            return None;
        }
        let body = nodes.parent_id(v.node_id.get());
        let statements = match nodes.kind(body) {
            AstKind::FunctionBody(f) => &f.statements,
            AstKind::BlockStatement(b) => &b.body,
            _ => return None,
        };
        let next = statements.get(
            statements
                .binary_search_by_key(&v.span.start, |s| s.span().start)
                .ok()?
                + 1,
        )?;
        let mut writes = vec![];
        let mut exits = vec![];
        reaching(sem, next, id.span.start, &mut writes, &mut exits, 0)?;
        if exits.is_empty() {
            return None;
        }
        for r in scope.get_resolved_references(symbol) {
            if writes.contains(&bytes(nodes.kind(r.node_id()).span())) {
                continue;
            }
            if r.is_write() || nodes.kind(r.node_id()).span().start < next.span().end {
                return None;
            }
            for n in nodes.ancestors(r.node_id()) {
                if n.id() == body {
                    break;
                }
                if matches!(
                    n.kind(),
                    AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) | AstKind::Class(_)
                ) {
                    return None;
                }
            }
        }
        let span = bytes(next.span());
        let term = if exits.len() == 1 {
            exits.pop()?
        } else {
            Term::Exits(span, exits)
        };
        self.assigned.insert(id.span.start, (span, term));
        Some(())
    }
}

fn reaching(
    sem: &Semantic<'_>,
    stmt: &Statement<'_>,
    slot: u32,
    writes: &mut Vec<super::Range>,
    exits: &mut Vec<Term>,
    depth: u8,
) -> Option<()> {
    if depth >= 8 || exits.len() >= 16 {
        return None;
    }
    match stmt {
        Statement::ReturnStatement(_) | Statement::ThrowStatement(_) => {}
        Statement::BlockStatement(b) => {
            let [only] = b.body.as_slice() else {
                return None;
            };
            reaching(sem, only, slot, writes, exits, depth + 1)?;
        }
        Statement::IfStatement(branch) => {
            reaching(sem, &branch.consequent, slot, writes, exits, depth + 1)?;
            let other = branch.alternate.as_ref()?;
            reaching(sem, other, slot, writes, exits, depth + 1)?;
        }
        Statement::TryStatement(t) if t.finalizer.is_none() => {
            let [only] = t.block.body.as_slice() else {
                return None;
            };
            reaching(sem, only, slot, writes, exits, depth + 1)?;
            if let Some(h) = &t.handler {
                let last = h.body.body.last()?;
                if h.body.body.len() > 1
                    && !matches!(
                        last,
                        Statement::ReturnStatement(_) | Statement::ThrowStatement(_)
                    )
                {
                    return None;
                }
                reaching(sem, last, slot, writes, exits, depth + 1)?;
            }
        }
        Statement::ExpressionStatement(e) => {
            let Expression::AssignmentExpression(a) = &e.expression else {
                return None;
            };
            let AssignmentTarget::AssignmentTargetIdentifier(left) = &a.left else {
                return None;
            };
            let scope = sem.scoping();
            let symbol = scope.get_reference(left.reference_id.get()?).symbol_id()?;
            if a.operator.as_str() != "=" || scope.symbol_span(symbol).start != slot {
                return None;
            }
            writes.push(bytes(left.span));
            exits.push(Term::lower(sem, &a.right));
        }
        _ => return None,
    }
    Some(())
}
