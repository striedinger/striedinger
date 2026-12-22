use super::{Range, bytes, stable};
use crate::frontend::emitted_jsx::read;
use oxc_ast::ast::{BindingPattern, Expression, FunctionBody, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Clone, Serialize)]
pub(in crate::frontend::application_graph::boundaries) struct Event {
    element: &'static str,
    listener: &'static str,
    field: &'static str,
    handler: Range,
}

impl Event {
    pub(super) fn output(&self) -> &'static str {
        match self.field {
            "checked" => "boolean",
            "valueAsNumber" => "number",
            "value" => "string",
            _ => "unknown",
        }
    }
}

fn single<'a>(
    sem: &Semantic<'_>,
    body: &'a FunctionBody<'a>,
) -> Option<(&'a Expression<'a>, Option<(u32, &'a Expression<'a>)>)> {
    match body.statements.as_slice() {
        [Statement::ExpressionStatement(s)] => Some((&s.expression, None)),
        [Statement::ReturnStatement(s)] => Some((s.argument.as_ref()?, None)),
        [Statement::VariableDeclaration(decl), tail]
            if decl.kind == oxc_ast::ast::VariableDeclarationKind::Const =>
        {
            let [d] = decl.declarations.as_slice() else {
                return None;
            };
            let BindingPattern::BindingIdentifier(id) = &d.id else {
                return None;
            };
            let call = match tail {
                Statement::ExpressionStatement(s) => &s.expression,
                Statement::ReturnStatement(s) => s.argument.as_ref()?,
                _ => return None,
            };
            Some((call, Some((stable(sem.scoping(), id)?, d.init.as_ref()?))))
        }
        _ => None,
    }
}

pub(super) fn handler(
    sem: &Semantic<'_>,
    tag: &str,
    key: &str,
    expr: &Expression<'_>,
) -> Option<(Range, Event)> {
    let element = match tag {
        "input" => "input",
        "select" => "select",
        "textarea" => "textarea",
        _ => return None,
    };
    let listener = match key {
        "onChange" => "onChange",
        "onInput" => "onInput",
        _ => return None,
    };
    let expr = match expr.without_parentheses() {
        Expression::ConditionalExpression(c) if matches!(c.alternate.without_parentheses(),Expression::Identifier(id) if id.name=="undefined" && sem.scoping().get_reference(id.reference_id.get()?).symbol_id().is_none()) => {
            c.consequent.without_parentheses()
        }
        other => other,
    };
    let (params, (body, alias)) = match expr {
        Expression::FunctionExpression(f) if !f.generator && !f.r#async => {
            (&f.params, single(sem, f.body.as_deref()?)?)
        }
        Expression::ArrowFunctionExpression(a) if !a.r#async => (
            &a.params,
            a.get_expression()
                .map(|e| (e, None))
                .or_else(|| single(sem, a.get_function_body()?))?,
        ),
        _ => return None,
    };
    let [param] = params.items.as_slice() else {
        return None;
    };
    if params.rest.is_some() || param.initializer.is_some() {
        return None;
    }
    let BindingPattern::BindingIdentifier(event) = &param.pattern else {
        return None;
    };
    let Expression::CallExpression(call) = body.without_parentheses() else {
        return None;
    };
    let Expression::Identifier(callee) = call.callee.without_parentheses() else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let arg = arg.as_expression()?;
    let value = match alias {
        Some((slot, e)) if read(sem.scoping(), arg) == Some(slot) => e,
        Some(_) => return None,
        None => arg,
    };
    let Expression::StaticMemberExpression(property) = value.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(target) = property.object.without_parentheses() else {
        return None;
    };
    let scope = sem.scoping();
    if call.optional
        || property.optional
        || target.optional
        || target.property.name != "currentTarget"
        || read(scope, &target.object)? != stable(scope, event)?
    {
        return None;
    }
    let field = match property.property.name.as_str() {
        "value" => "value",
        "checked" if element == "input" => "checked",
        "valueAsNumber" if element == "input" => "valueAsNumber",
        _ => return None,
    };
    Some((
        bytes(callee.span),
        Event {
            element,
            listener,
            field,
            handler: bytes(expr.span()),
        },
    ))
}
