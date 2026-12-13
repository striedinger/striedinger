use super::{Bytes, Expr, range};
use crate::frontend::emitted_jsx::{
    binding, children, constant, element, read, record_slot, stable,
};
use oxc_ast::ast::{BindingPattern, Expression, Function, Statement};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize, Clone)]
pub(super) struct Control {
    declaration: Bytes,
    iteration: Bytes,
    comparison: Bytes,
    button: Bytes,
    pressed: Bytes,
    listener: Bytes,
    notification: Bytes,
    pub pressed_eq: bool,
    pub notify_eq: bool,
    pub notify_other: bool,
    pub use_current: bool,
}

struct Slots {
    options: u32,
    value: u32,
    update: u32,
}

pub(super) fn mapping<'a>(
    s: &Semantic<'_>,
    e: Expr<'a>,
) -> Option<(Expr<'a>, u32, &'a [Statement<'a>])> {
    let Expression::CallExpression(call) = e.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let Expression::FunctionExpression(f) = arg.as_expression()?.without_parentheses() else {
        return None;
    };
    let [param] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &param.pattern else {
        return None;
    };
    if call.optional
        || m.optional
        || m.property.name != "map"
        || f.r#async
        || f.generator
        || param.initializer.is_some()
        || f.params.rest.is_some()
    {
        return None;
    }
    Some((&m.object, record_slot(s, id)?, &f.body.as_ref()?.statements))
}

fn field(scope: &Scoping, e: Expr<'_>, option: u32) -> bool {
    matches!(e.without_parentheses(),Expression::StaticMemberExpression(m) if !m.optional && m.property.name=="value" && read(scope,&m.object)==Some(option))
}

fn polarity(scope: &Scoping, e: Expr<'_>, key: u32) -> Option<bool> {
    match e.without_parentheses() {
        Expression::UnaryExpression(u)
            if u.operator.as_str() == "!" && read(scope, &u.argument) == Some(key) =>
        {
            Some(false)
        }
        expr if read(scope, expr) == Some(key) => Some(true),
        _ => None,
    }
}

fn listener(
    scope: &Scoping,
    slots: &Slots,
    option: u32,
    selected: u32,
    e: Expr<'_>,
) -> Option<(Bytes, Option<bool>, bool)> {
    let Expression::FunctionExpression(f) = e.without_parentheses() else {
        return None;
    };
    if f.r#async || f.generator || !f.params.items.is_empty() || f.params.rest.is_some() {
        return None;
    }
    let [stmt] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    let (cond, body) = match stmt {
        Statement::IfStatement(i) if i.alternate.is_none() => {
            (Some(polarity(scope, &i.test, selected)?), &i.consequent)
        }
        _ => (None, stmt),
    };
    let stmt = if let Statement::BlockStatement(b) = body {
        let [single] = b.body.as_slice() else {
            return None;
        };
        single
    } else {
        body
    };
    let Statement::ExpressionStatement(x) = stmt else {
        return None;
    };
    let Expression::CallExpression(c) = x.expression.without_parentheses() else {
        return None;
    };
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    if c.optional || read(scope, &c.callee)? != slots.update {
        return None;
    }
    let value = arg.as_expression()?;
    let current = read(scope, value) == Some(slots.value);
    if !current && !field(scope, value, option) {
        return None;
    }
    Some((range(c.span), cond, current))
}

fn button<'a>(s: &'a Semantic<'a>, slots: &Slots, decl: Bytes, e: Expr<'a>) -> Option<Control> {
    let scope = s.scoping();
    let (source, option, body) = mapping(s, e)?;
    if read(scope, source)? != slots.options {
        return None;
    }
    let [test, Statement::ReturnStatement(ret)] = body else {
        return None;
    };
    let local = constant(test)?;
    let BindingPattern::BindingIdentifier(id) = &local.id else {
        return None;
    };
    let selected = stable(scope, id)?;
    let Expression::BinaryExpression(cmp) = local.init.as_ref()?.without_parentheses() else {
        return None;
    };
    if !field(scope, &cmp.left, option) || read(scope, &cmp.right)? != slots.value {
        return None;
    }
    let equal = match cmp.operator.as_str() {
        "===" => true,
        "!==" => false,
        _ => return None,
    };
    let node = ret.argument.as_ref()?.without_parentheses();
    let (Expression::StringLiteral(tag), props) = element(s, node)? else {
        return None;
    };
    if tag.value != "button" {
        return None;
    }
    let pressed = props.get("aria-pressed")?;
    let click = props.get("onClick")?;
    let (notification, condition, use_current) = listener(scope, slots, option, selected, click)?;
    Some(Control {
        declaration: decl,
        iteration: range(e.span()),
        comparison: range(cmp.span),
        button: range(node.span()),
        pressed: range(pressed.span()),
        listener: range(click.span()),
        notification,
        pressed_eq: polarity(scope, pressed, selected)? == equal,
        notify_eq: condition.is_none_or(|flag| flag == equal),
        notify_other: condition.is_none_or(|flag| flag != equal),
        use_current,
    })
}

pub(super) fn extract<'a>(s: &'a Semantic<'a>, f: &'a Function<'a>) -> Option<Control> {
    let [prop] = f.params.items.as_slice() else {
        return None;
    };
    let slot = |key| stable(s.scoping(), binding(&prop.pattern, key)?);
    let slots = Slots {
        options: slot("options")?,
        value: slot("value")?,
        update: slot("onChange")?,
    };
    let mut found = vec![];
    children(f, s, |e| {
        if let Some(c) = button(s, &slots, range(f.span), e) {
            found.push(c);
        }
    })?;
    if found.len() != 1 {
        return None;
    }
    found.pop()
}
