use super::{CallExpression, Expression, Semantic, range};
use oxc_ast::{AstKind, ast::VariableDeclarationKind};
use oxc_span::GetSpan;

fn awaited(semantic: &Semantic<'_>, call: &CallExpression<'_>) -> Option<[u32; 2]> {
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return None;
    };
    let Expression::Identifier(object) = &member.object else {
        return None;
    };
    if object.name != "Promise"
        || member.property.name != "all"
        || member.optional
        || call.optional
        || call.arguments.len() != 1
        || semantic
            .scoping()
            .get_reference(object.reference_id.get()?)
            .symbol_id()
            .is_some()
    {
        return None;
    }
    let AstKind::AwaitExpression(wait) = semantic.nodes().parent_kind(call.node_id.get()) else {
        return None;
    };
    Some(range(wait.span))
}

fn pushed(
    semantic: &Semantic<'_>,
    push: &CallExpression<'_>,
    site: &CallExpression<'_>,
) -> Option<[u32; 2]> {
    let Expression::StaticMemberExpression(member) = &push.callee else {
        return None;
    };
    let Expression::Identifier(object) = &member.object else {
        return None;
    };
    if member.property.name != "push"
        || member.optional
        || push.optional
        || push.arguments.len() != 1
        || push.arguments[0].as_expression()?.span() != site.span
    {
        return None;
    }
    let scope = semantic.scoping();
    let symbol = scope
        .get_reference(object.reference_id.get()?)
        .symbol_id()?;
    let AstKind::VariableDeclarator(decl) = semantic.symbol_declaration(symbol).kind() else {
        return None;
    };
    let Expression::ArrayExpression(init) = decl.init.as_ref()? else {
        return None;
    };
    let AstKind::VariableDeclaration(vars) = semantic.nodes().parent_kind(decl.node_id.get())
    else {
        return None;
    };
    if vars.kind != VariableDeclarationKind::Const
        || !init.elements.is_empty()
        || decl.span.end > site.span.start
        || decl.id.get_binding_identifier()?.span != scope.symbol_span(symbol)
    {
        return None;
    }
    let mut refs = scope.get_resolved_references(symbol);
    let (a, b) = (refs.next()?, refs.next()?);
    if refs.next().is_some() {
        return None;
    }
    let other = if a.node_id() == object.node_id.get() {
        b
    } else {
        a
    };
    let AstKind::CallExpression(all) = semantic.nodes().parent_kind(other.node_id()) else {
        return None;
    };
    if all.span.start < push.span.end
        || all.arguments.first()?.as_expression()?.span()
            != semantic.nodes().kind(other.node_id()).span()
    {
        return None;
    }
    awaited(semantic, all)
}

pub(super) fn locate(semantic: &Semantic<'_>, site: &CallExpression<'_>) -> Option<[u32; 2]> {
    let nodes = semantic.nodes();
    let parent = nodes.parent_kind(site.node_id.get());
    let array = match parent {
        AstKind::CallExpression(push) => return pushed(semantic, push, site),
        AstKind::ConditionalExpression(expr) if expr.test.span() != site.span => {
            nodes.parent_kind(expr.node_id.get())
        }
        other => other,
    };
    let AstKind::ArrayExpression(list) = array else {
        return None;
    };
    let AstKind::CallExpression(all) = nodes.parent_kind(list.node_id.get()) else {
        return None;
    };
    if all.arguments.first()?.as_expression()?.span() != list.span {
        return None;
    }
    awaited(semantic, all)
}
