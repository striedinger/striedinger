use super::{Env, Expression, Semantic, Statement, Value, read};
use num_traits::ToPrimitive;
use oxc_ast::ast::{
    BindingPattern, ForStatementInit, SimpleAssignmentTarget, VariableDeclarationKind,
};

pub(super) fn bound(sem: &Semantic<'_>, body: &[Statement<'_>], env: &Env) -> Option<usize> {
    let [
        Statement::VariableDeclaration(decl),
        Statement::ForStatement(f),
        Statement::ReturnStatement(ret),
    ] = body
    else {
        return None;
    };
    let [output] = decl.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(array) = &output.id else {
        return None;
    };
    if !matches!(
        decl.kind,
        VariableDeclarationKind::Let | VariableDeclarationKind::Const
    ) || !matches!(output.init.as_ref()?,Expression::ArrayExpression(a) if a.elements.is_empty())
    {
        return None;
    }
    let ForStatementInit::VariableDeclaration(init) = f.init.as_ref()? else {
        return None;
    };
    let [counter] = init.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(i) = &counter.id else {
        return None;
    };
    if init.kind != VariableDeclarationKind::Let
        || !matches!(counter.init.as_ref()?,Expression::NumericLiteral(n) if n.value==0.0)
    {
        return None;
    }
    let Expression::BinaryExpression(test) = f.test.as_ref()? else {
        return None;
    };
    let Expression::UpdateExpression(update) = f.update.as_ref()? else {
        return None;
    };
    let SimpleAssignmentTarget::AssignmentTargetIdentifier(target) = &update.argument else {
        return None;
    };
    let scope = sem.scoping();
    let index = scope
        .get_reference(target.reference_id.get()?)
        .symbol_id()?;
    if test.operator.as_str() != "<"
        || update.operator.as_str() != "++"
        || read(scope, &test.left)? != i.span.start
        || scope.symbol_span(index).start != i.span.start
    {
        return None;
    }
    let Value::Number(n) = env.get(&read(scope, &test.right)?)? else {
        return None;
    };
    if !(0.0..=65536.0).contains(n) || n.fract() != 0.0 {
        return None;
    }
    let Statement::ExpressionStatement(step) = &f.body else {
        return None;
    };
    let Expression::CallExpression(call) = &step.expression else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    if m.optional
        || call.optional
        || m.property.name != "push"
        || read(scope, &m.object)? != array.span.start
        || read(scope, ret.argument.as_ref()?)? != array.span.start
        || !env.contains_key(&read(scope, arg.as_expression()?)?)
    {
        return None;
    }
    n.to_usize()
}
