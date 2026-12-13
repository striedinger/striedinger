use super::{CallExpression, CallbackCheck, Expression, Semantic, Site, Span, Statement, range};
use oxc_ast::{
    AstKind,
    ast::{AwaitExpression, Function, FunctionBody, VariableDeclarationKind, VariableDeclarator},
};
use oxc_span::GetSpan;
use serde::Serialize;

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

fn push_declaration<'a>(
    semantic: &Semantic<'a>,
    push: &CallExpression<'_>,
    site: &CallExpression<'_>,
) -> Option<&'a VariableDeclarator<'a>> {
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
    Some(decl)
}

fn pushed(
    semantic: &Semantic<'_>,
    push: &CallExpression<'_>,
    site: &CallExpression<'_>,
) -> Option<[u32; 2]> {
    let decl = push_declaration(semantic, push, site)?;
    let scope = semantic.scoping();
    let binding = decl.id.get_binding_identifier()?;
    let symbol = binding.symbol_id.get()?;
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
        || binding.span != scope.symbol_span(symbol)
    {
        return None;
    }
    let mut refs = scope.get_resolved_references(symbol);
    let (a, b) = (refs.next()?, refs.next()?);
    if refs.next().is_some() {
        return None;
    }
    let other = if push
        .span
        .contains_inclusive(semantic.nodes().kind(a.node_id()).span())
    {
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

#[derive(Serialize)]
pub struct JoinPath {
    shape: &'static str,
    group: [[u32; 2]; 2],
    caller_await: [Option<[u32; 2]>; 2],
    observer: [[u32; 2]; 2],
}

struct Path {
    group: Span,
    caller: Option<Span>,
    observer: Span,
}

fn following<'a>(semantic: &Semantic<'a>, wait: &AwaitExpression<'_>) -> Option<&'a Statement<'a>> {
    let nodes = semantic.nodes();
    let AstKind::ExpressionStatement(stmt) = nodes.parent_kind(wait.node_id.get()) else {
        return None;
    };
    let statements = match nodes.parent_kind(stmt.node_id.get()) {
        AstKind::BlockStatement(block) => &block.body,
        AstKind::FunctionBody(body) => &body.statements,
        _ => return None,
    };
    let index = statements.iter().position(|s| s.span() == stmt.span)?;
    statements.get(index + 1)
}

fn awaited_call(stmt: &Statement<'_>) -> Option<Span> {
    let Statement::ExpressionStatement(stmt) = stmt else {
        return None;
    };
    let Expression::AwaitExpression(wait) = &stmt.expression else {
        return None;
    };
    let Expression::CallExpression(call) = &wait.argument else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return None;
    };
    (!call.optional
        && !member.optional
        && call.arguments.is_empty()
        && matches!(member.object, Expression::Identifier(_)))
    .then_some(wait.span)
}

fn guarded(semantic: &Semantic<'_>, site: &Site<'_>) -> Option<Path> {
    let nodes = semantic.nodes();
    let AstKind::ConditionalExpression(branch) = nodes.parent_kind(site.call.node_id.get()) else {
        return None;
    };
    let AstKind::ArrayExpression(array) = nodes.parent_kind(branch.node_id.get()) else {
        return None;
    };
    let [sibling, alternative] = array.elements.as_slice() else {
        return None;
    };
    let Expression::CallExpression(other) = sibling.as_expression()? else {
        return None;
    };
    let Expression::CallExpression(fallback) = &branch.alternate else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &fallback.callee else {
        return None;
    };
    let Expression::Identifier(promise) = &member.object else {
        return None;
    };
    if alternative.span() != branch.span
        || branch.consequent.span() != site.call.span
        || other.optional
        || fallback.optional
        || !fallback.arguments.is_empty()
        || member.optional
        || member.property.name != "resolve"
        || promise.name != "Promise"
        || semantic
            .scoping()
            .get_reference(promise.reference_id.get()?)
            .symbol_id()
            .is_some()
    {
        return None;
    }
    let AstKind::CallExpression(all) = nodes.parent_kind(array.node_id.get()) else {
        return None;
    };
    let AstKind::AwaitExpression(wait) = nodes.parent_kind(all.node_id.get()) else {
        return None;
    };
    Some(Path {
        group: wait.span,
        caller: None,
        observer: awaited_call(following(semantic, wait)?)?,
    })
}

fn return_path(semantic: &Semantic<'_>, body: &FunctionBody<'_>) -> Option<(Span, Span)> {
    let nodes = semantic.nodes();
    let AstKind::Function(f) = nodes.parent_kind(body.node_id.get()) else {
        return None;
    };
    let symbol = f.id.as_ref()?.symbol_id.get()?;
    let scope = semantic.scoping();
    if !f.r#async
        || f.generator
        || !scope.symbol_redeclarations(symbol).is_empty()
        || scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
    {
        return None;
    }
    let mut paths = scope
        .get_resolved_references(symbol)
        .filter_map(|reference| {
            let AstKind::CallExpression(call) = nodes.parent_kind(reference.node_id()) else {
                return None;
            };
            if call.optional || call.callee.span() != nodes.kind(reference.node_id()).span() {
                return None;
            }
            let AstKind::AwaitExpression(wait) = nodes.parent_kind(call.node_id.get()) else {
                return None;
            };
            let Statement::ReturnStatement(ret) = following(semantic, wait)? else {
                return None;
            };
            matches!(&ret.argument,Some(Expression::BooleanLiteral(b)) if b.value)
                .then_some((wait.span, ret.span))
        });
    let path = paths.next()?;
    paths.next().is_none().then_some(path)
}

fn collected(semantic: &Semantic<'_>, site: &Site<'_>) -> Option<Path> {
    let nodes = semantic.nodes();
    let AstKind::CallExpression(push) = nodes.parent_kind(site.call.node_id.get()) else {
        return None;
    };
    let AstKind::ExpressionStatement(stmt) = nodes.parent_kind(push.node_id.get()) else {
        return None;
    };
    let AstKind::BlockStatement(block) = nodes.parent_kind(stmt.node_id.get()) else {
        return None;
    };
    let AstKind::ForOfStatement(each) = nodes.parent_kind(block.node_id.get()) else {
        return None;
    };
    let AstKind::FunctionBody(body) = nodes.parent_kind(each.node_id.get()) else {
        return None;
    };
    let [
        Statement::VariableDeclaration(vars),
        _,
        Statement::ExpressionStatement(last),
    ] = body.statements.as_slice()
    else {
        return None;
    };
    if each.r#await
        || vars.declarations.len() != 1
        || vars.declarations[0].span != push_declaration(semantic, push, site.call)?.span
        || range(last.expression.span()) != site.await_all?
        || block.body.last()?.span() != stmt.span
    {
        return None;
    }
    let (caller, observer) = return_path(semantic, body)?;
    Some(Path {
        group: body.span,
        caller: Some(caller),
        observer,
    })
}

fn effect(stmt: &Statement<'_>) -> bool {
    matches!(stmt, Statement::ExpressionStatement(e) if matches!(e.expression, Expression::CallExpression(_)))
}

fn normal_void(f: &Function<'_>, tail: Option<[u32; 2]>) -> Option<()> {
    let mut body = f.body.as_ref()?.statements.as_slice();
    if let Some(end) = tail {
        let (last, rest) = body.split_last()?;
        if end != range(last.span()) {
            return None;
        }
        body = rest;
    }
    let [stmt] = body else { return None };
    match stmt {
        Statement::IfStatement(test) if test.alternate.is_none() => effect(&test.consequent),
        _ => effect(stmt),
    }
    .then_some(())
}

fn context<'a>(
    site: &Site<'_>,
    semantic: &Semantic<'_>,
    text: &'a str,
    tail: Option<[u32; 2]>,
) -> Option<(Path, [&'a str; 4])> {
    site.await_all?;
    normal_void(site.callbacks[0], tail)?;
    let path = guarded(semantic, site).or_else(|| collected(semantic, site))?;
    if semantic.nodes().iter().any(|node| {
        let suspension = match node.kind() {
            AstKind::AwaitExpression(wait) if Some(range(wait.span)) != site.await_all => wait.span,
            AstKind::ForOfStatement(each) if each.r#await => each.span,
            AstKind::VariableDeclaration(vars)
                if vars.kind == VariableDeclarationKind::AwaitUsing =>
            {
                vars.span
            }
            AstKind::YieldExpression(expr) => expr.span,
            _ => return false,
        };
        path.group.contains_inclusive(suspension)
    }) {
        return None;
    }
    let context = [
        text.get(path.group.start as usize..site.call.span.start as usize)?,
        text.get(site.call.span.end as usize..path.group.end as usize)?,
        path.caller.map_or("", |s| s.source_text(text)),
        path.observer.source_text(text),
    ];
    Some((path, context))
}

pub(super) fn pair(
    [x, y]: [&Site<'_>; 2],
    [a, b]: [&Semantic<'_>; 2],
    [original, candidate]: [&str; 2],
    checks: &[CallbackCheck],
) -> Option<JoinPath> {
    let [CallbackCheck::ProvenEquivalent { tails, .. }] = checks else {
        return None;
    };
    let (left, before) = context(x, a, original, tails[0])?;
    let (right, after) = context(y, b, candidate, tails[1])?;
    if before != after {
        return None;
    }
    Some(JoinPath {
        shape: if left.caller.is_some() {
            "collected_return"
        } else {
            "guarded_call"
        },
        group: [left.group, right.group].map(range),
        caller_await: [left.caller, right.caller].map(|s| s.map(range)),
        observer: [left.observer, right.observer].map(range),
    })
}
