use super::super::{Range, bytes, callback, mapped, read, stable};
use oxc_ast::ast::{BindingPattern, Expression, FunctionBody, Statement, VariableDeclarationKind};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Clone, Serialize)]
pub(super) struct Predicate {
    handler: Range,
    iteration: Range,
    comparison: Range,
    pub field: String,
    #[serde(skip)]
    pub result: u32,
}

fn body<'a>(f: &'a Expression<'a>) -> Option<&'a FunctionBody<'a>> {
    match f.without_parentheses() {
        Expression::FunctionExpression(f) if !f.generator && !f.r#async => f.body.as_deref(),
        Expression::ArrowFunctionExpression(f) if !f.r#async => f.get_function_body(),
        _ => None,
    }
}

fn only_parameter(sem: &Semantic<'_>, f: &Expression<'_>) -> Option<u32> {
    let params = callback::callback_params(sem, f)?;
    let [p] = params.items.as_slice() else {
        return None;
    };
    if params.rest.is_some() || p.initializer.is_some() {
        return None;
    }
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    stable(sem.scoping(), id)
}

fn field<'a>(sem: &Semantic<'_>, e: &'a Expression<'a>, slot: u32) -> Option<&'a str> {
    let Expression::StaticMemberExpression(m) = e.without_parentheses() else {
        return None;
    };
    (!m.optional && read(sem.scoping(), &m.object)? == slot && m.property.name.len() <= 256)
        .then(|| m.property.name.as_str())
}

fn compares(
    sem: &Semantic<'_>,
    predicate: &Expression<'_>,
    event: u32,
    key: &str,
) -> Option<Range> {
    let row = only_parameter(sem, predicate)?;
    let result = match predicate.without_parentheses() {
        Expression::ArrowFunctionExpression(a) if !a.r#async && a.get_expression().is_some() => {
            a.get_expression()?
        }
        _ => super::super::super::returned(body(predicate)?)?,
    };
    let Expression::BinaryExpression(b) = result.without_parentheses() else {
        return None;
    };
    if b.operator.as_str() != "===" || field(sem, &b.left, row)? != key {
        return None;
    }
    let Expression::StaticMemberExpression(m) = b.right.without_parentheses() else {
        return None;
    };
    (!m.optional && m.property.name == "value" && field(sem, &m.object, event)? == "currentTarget")
        .then(|| bytes(b.span))
}

pub(super) fn lower(sem: &Semantic<'_>, handler: &Expression<'_>) -> Option<(Range, Predicate)> {
    let event = only_parameter(sem, handler)?;
    let [
        Statement::VariableDeclaration(d),
        Statement::IfStatement(branch),
    ] = body(handler)?.statements.as_slice()
    else {
        return None;
    };
    let [decl] = d.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    let result = stable(sem.scoping(), id)?;
    if d.kind != VariableDeclarationKind::Const
        || branch.alternate.is_some()
        || read(sem.scoping(), &branch.test) != Some(result)
    {
        return None;
    }
    let Expression::CallExpression(find) = decl.init.as_ref()? else {
        return None;
    };
    mapped::callee(sem, find, "find")?;
    let statement = match &branch.consequent {
        Statement::BlockStatement(b) => {
            let [s] = b.body.as_slice() else { return None };
            s
        }
        s => s,
    };
    let Statement::ExpressionStatement(s) = statement else {
        return None;
    };
    let Expression::CallExpression(send) = s.expression.without_parentheses() else {
        return None;
    };
    let [value] = send.arguments.as_slice() else {
        return None;
    };
    if send.optional || read(sem.scoping(), &send.callee).is_none() {
        return None;
    }
    let key = field(sem, value.as_expression()?, result)?;
    let f = find.arguments[0].as_expression()?;
    let comparison = compares(sem, f, event, key)?;
    Some((
        bytes(send.callee.without_parentheses().span()),
        Predicate {
            handler: bytes(handler.span()),
            iteration: bytes(find.span),
            comparison,
            field: key.to_owned(),
            result,
        },
    ))
}
