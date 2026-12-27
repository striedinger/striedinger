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
        let statement = match next {
            Statement::TryStatement(t)
                if t.finalizer.is_none()
                    && t.block.body.len() == 1
                    && t.handler.as_ref().is_none_or(|h| {
                        matches!(
                            h.body.body.last(),
                            Some(Statement::ReturnStatement(_) | Statement::ThrowStatement(_))
                        )
                    }) =>
            {
                t.block.body.first()?
            }
            s => s,
        };
        let Statement::ExpressionStatement(e) = statement else {
            return None;
        };
        let Expression::AssignmentExpression(a) = &e.expression else {
            return None;
        };
        let AssignmentTarget::AssignmentTargetIdentifier(left) = &a.left else {
            return None;
        };
        if a.operator.as_str() != "="
            || scope.get_reference(left.reference_id.get()?).symbol_id()? != symbol
        {
            return None;
        }
        for r in scope.get_resolved_references(symbol) {
            if nodes.kind(r.node_id()).span() == left.span {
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
        self.assigned.insert(
            id.span.start,
            (bytes(next.span()), Term::lower(sem, &a.right)),
        );
        Some(())
    }
}
