use super::{
    BindingPattern, Bytes, Expression, Function, Semantic, Statement, call, constant, fields,
    plain, range, read, stable,
};
use oxc_ast::ast::CallExpression;
use oxc_span::GetSpan;

pub(super) fn member(s: &Semantic<'_>, e: &Expression<'_>, key: &str) -> Option<u32> {
    let Expression::StaticMemberExpression(m) = e else {
        return None;
    };
    if m.optional || m.property.name != key {
        return None;
    }
    read(s.scoping(), &m.object)
}

pub(super) fn launch(
    s: &Semantic<'_>,
    stmt: &Statement<'_>,
    worker: u32,
    doc: u32,
) -> Option<Bytes> {
    let Statement::ExpressionStatement(e) = stmt else {
        return None;
    };
    let expr = match &e.expression {
        Expression::UnaryExpression(v) if v.operator.as_str() == "void" => &v.argument,
        Expression::CallExpression(c) if !c.optional => {
            let Expression::StaticMemberExpression(m) = &c.callee else {
                return None;
            };
            let [arg] = c.arguments.as_slice() else {
                return None;
            };
            let Expression::FunctionExpression(handler) = arg.as_expression()? else {
                return None;
            };
            if m.optional || m.property.name != "catch" || !plain(handler, 0) {
                return None;
            }
            &m.object
        }
        _ => return None,
    };
    let Expression::CallExpression(c) = expr else {
        return None;
    };
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    (!c.optional
        && read(s.scoping(), &c.callee)? == worker
        && read(s.scoping(), arg.as_expression()?)? == doc)
        .then_some(range(c.span))
}

pub(super) fn cleanup(s: &Semantic<'_>, stmt: &Statement<'_>, controller: u32) -> Option<Bytes> {
    let Statement::ReturnStatement(ret) = stmt else {
        return None;
    };
    let Expression::FunctionExpression(f) = ret.argument.as_ref()? else {
        return None;
    };
    let [only] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    let c = call(only)?;
    (plain(f, 0) && c.arguments.is_empty() && member(s, &c.callee, "abort")? == controller)
        .then_some(range(c.span))
}

pub(super) fn invocation<'a>(
    s: &Semantic<'_>,
    worker: &'a Function<'a>,
    controller: u32,
) -> Option<(&'a CallExpression<'a>, u32)> {
    if !worker.r#async || worker.generator || worker.params.rest.is_some() {
        return None;
    }
    let [arg] = worker.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(param) = &arg.pattern else {
        return None;
    };
    if arg.initializer.is_some() {
        return None;
    }
    let body = worker.body.as_ref()?;
    let first = match body.statements.first()? {
        Statement::TryStatement(t) => t.block.body.first()?,
        stmt => stmt,
    };
    let Expression::AwaitExpression(wait) = constant(first)?.init.as_ref()? else {
        return None;
    };
    let Expression::CallExpression(c) = &wait.argument else {
        return None;
    };
    let open = stable(s.scoping(), param)?;
    if c.optional
        || !(2..=3).contains(&c.arguments.len())
        || read(s.scoping(), c.arguments[0].as_expression()?)? != open
        || member(s, c.arguments.last()?.as_expression()?, "signal")? != controller
    {
        return None;
    }
    Some((c, open))
}

pub(super) fn progress(s: &Semantic<'_>, expr: &Expression<'_>, doc: u32) -> Option<(u32, Bytes)> {
    let Expression::FunctionExpression(f) = expr else {
        return None;
    };
    if !plain(f, 1) {
        return None;
    }
    let BindingPattern::BindingIdentifier(id) = &f.params.items[0].pattern else {
        return None;
    };
    let [stmt] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    let c = call(stmt)?;
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    let Expression::ObjectExpression(o) = arg.as_expression()? else {
        return None;
    };
    let props = fields(o)?;
    if props.len() != 2
        || o.properties.len() != 2
        || read(s.scoping(), props.get("document")?)? != doc
        || read(s.scoping(), props.get("progress")?)? != stable(s.scoping(), id)?
    {
        return None;
    }
    Some((read(s.scoping(), &c.callee)?, range(c.span())))
}
