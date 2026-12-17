use oxc_ast::ast::{
    AssignmentTarget, BindingPattern, CatchClause, Expression, Function, Statement,
    VariableDeclarationKind,
};

fn name<'b>(pattern: &'b BindingPattern<'_>) -> Option<&'b str> {
    let BindingPattern::BindingIdentifier(id) = pattern else {
        return None;
    };
    Some(id.name.as_str())
}

fn identifier(expr: &Expression<'_>, key: &str) -> bool {
    matches!(expr,Expression::Identifier(id) if id.name==key)
}

fn invoke(expr: &Expression<'_>, callee: &str, value: &str) -> bool {
    let Expression::CallExpression(call) = expr else {
        return false;
    };
    !call.optional
        && identifier(&call.callee, callee)
        && matches!(call.arguments.as_slice(),[arg] if arg.as_expression().is_some_and(|e|identifier(e,value)))
}

fn handler(catch: &CatchClause<'_>, rejected: &str, allow_positive: bool) -> Option<()> {
    if allow_positive
        && let [
            Statement::IfStatement(check),
            Statement::ThrowStatement(raise),
        ] = catch.body.body.as_slice()
    {
        let error = name(&catch.param.as_ref()?.pattern)?;
        let Statement::BlockStatement(block) = &check.consequent else {
            return None;
        };
        let [
            Statement::ExpressionStatement(call),
            Statement::ReturnStatement(ret),
        ] = block.body.as_slice()
        else {
            return None;
        };
        return (error != rejected
            && identifier(&check.test, rejected)
            && check.alternate.is_none()
            && invoke(&call.expression, rejected, error)
            && ret.argument.is_none()
            && identifier(&raise.argument, error))
        .then_some(());
    }
    let error = name(&catch.param.as_ref()?.pattern)?;
    let [
        Statement::IfStatement(check),
        Statement::ExpressionStatement(on_error),
        Statement::ReturnStatement(end),
    ] = catch.body.body.as_slice()
    else {
        return None;
    };
    let Expression::UnaryExpression(test) = &check.test else {
        return None;
    };
    let Statement::ThrowStatement(raise) = &check.consequent else {
        return None;
    };
    (error != rejected
        && test.operator.as_str() == "!"
        && identifier(&test.argument, rejected)
        && check.alternate.is_none()
        && identifier(&raise.argument, error)
        && invoke(&on_error.expression, rejected, error)
        && end.argument.is_none())
    .then_some(())
}

pub(super) fn classify(f: &Function<'_>) -> Option<()> {
    recognize(f, false)
}

pub(in crate::frontend) fn recognize(f: &Function<'_>, allow_positive: bool) -> Option<()> {
    let [first, second, third] = f.params.items.as_slice() else {
        return None;
    };
    let body = f.body.as_ref()?;
    if !f.r#async
        || f.generator
        || f.params.rest.is_some()
        || !body.directives.is_empty()
        || f.params.items.iter().any(|p| p.initializer.is_some())
    {
        return None;
    }
    let pending = name(&first.pattern)?;
    let consume = name(&second.pattern)?;
    let rejected = name(&third.pattern)?;
    let [
        Statement::VariableDeclaration(decl),
        Statement::TryStatement(attempt),
        Statement::ExpressionStatement(last),
    ] = body.statements.as_slice()
    else {
        return None;
    };
    let [local] = decl.declarations.as_slice() else {
        return None;
    };
    let value = name(&local.id)?;
    if decl.kind != VariableDeclarationKind::Let
        || local.init.is_some()
        || attempt.finalizer.is_some()
    {
        return None;
    }
    let [Statement::ExpressionStatement(set)] = attempt.block.body.as_slice() else {
        return None;
    };
    let Expression::AssignmentExpression(assign) = &set.expression else {
        return None;
    };
    let AssignmentTarget::AssignmentTargetIdentifier(target) = &assign.left else {
        return None;
    };
    let Expression::AwaitExpression(wait) = &assign.right else {
        return None;
    };
    let Expression::AwaitExpression(done) = &last.expression else {
        return None;
    };
    handler(attempt.handler.as_ref()?, rejected, allow_positive)?;
    (target.name == value
        && assign.operator.as_str() == "="
        && identifier(&wait.argument, pending)
        && invoke(&done.argument, consume, value))
    .then_some(())
}
