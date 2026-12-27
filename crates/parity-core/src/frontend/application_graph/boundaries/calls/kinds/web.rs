use super::{
    AstKind, BindingPattern, Expression, Semantic, Term, VariableDeclarationKind, bytes,
    operations::unbound, stable,
};
use oxc_ast::ast::{CallExpression, StaticMemberExpression};
use oxc_span::GetSpan;

fn origin<'a>(sem: &'a Semantic<'a>, e: &'a Expression<'a>) -> Option<&'a CallExpression<'a>> {
    let e = if let Expression::Identifier(id) = e.without_parentheses() {
        let scope = sem.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        let AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(binding) = &d.id else {
            return None;
        };
        if !matches!(sem.nodes().parent_kind(d.node_id.get()), AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
            || binding.symbol_id.get() != Some(symbol)
        {
            return None;
        }
        stable(scope, binding)?;
        let nodes = sem.nodes();
        for (i, r) in scope.get_resolved_references(symbol).enumerate() {
            let AstKind::StaticMemberExpression(member) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if i >= 32
                || member.optional
                || !matches!(nodes.parent_kind(member.node_id.get()),AstKind::CallExpression(call) if !call.optional && call.callee.span()==member.span)
            {
                return None;
            }
        }
        d.init.as_ref()?
    } else {
        e
    };
    let Expression::CallExpression(c) = e.without_parentheses() else {
        return None;
    };
    (!c.optional).then_some(c)
}

pub(super) fn nullable(
    sem: &Semantic<'_>,
    c: &CallExpression<'_>,
    m: &StaticMemberExpression<'_>,
) -> Option<Term> {
    let method = m.property.name.as_str();
    if !matches!(
        method,
        "nextNode"
            | "previousNode"
            | "parentNode"
            | "firstChild"
            | "lastChild"
            | "nextSibling"
            | "previousSibling"
            | "getContext"
    ) {
        return None;
    }
    let source = origin(sem, &m.object)?;
    let Expression::StaticMemberExpression(factory) = source.callee.without_parentheses() else {
        return None;
    };
    if factory.optional || unbound(sem, &factory.object)? != "document" {
        return None;
    }
    let kind = match (factory.property.name.as_str(), method) {
        (
            "createTreeWalker",
            "nextNode" | "previousNode" | "parentNode" | "firstChild" | "lastChild" | "nextSibling"
            | "previousSibling",
        ) if c.arguments.is_empty() => "dom_node",
        ("createElement", "getContext")
            if source.arguments.len() == 1
                && matches!(source.arguments[0].as_expression()?, Expression::StringLiteral(s) if s.value.as_str()==Some("canvas"))
                && matches!(c.arguments.first()?.as_expression()?,Expression::StringLiteral(s) if s.value.as_str()==Some("2d")) =>
        {
            "canvas_context_2d"
        }
        _ => return None,
    };
    Some(Term::BrowserMaybe(bytes(source.span), bytes(c.span), kind))
}
