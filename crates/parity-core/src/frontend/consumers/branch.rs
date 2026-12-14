use super::{
    AstKind, BindingPattern, CallExpression, Consumer, Expression, Function, Semantic, Span,
    Statement, bounded, constant, parameter, read, stable,
};
use crate::frontend::emitted_jsx::fields;
use oxc_ast::ast::ObjectExpression;

fn literal(expr: &Expression<'_>) -> Option<String> {
    let Expression::StringLiteral(text) = expr else {
        return None;
    };
    bounded(text.value.as_str()?)
}

fn record<'a>(expr: &'a Expression<'a>, size: usize) -> Option<&'a ObjectExpression<'a>> {
    let Expression::ObjectExpression(obj) = expr else {
        return None;
    };
    (obj.properties.len() == size).then_some(obj)
}

fn result(
    s: &Semantic<'_>,
    statement: &Statement<'_>,
    slot: u32,
    case: String,
    field: String,
) -> Option<Consumer> {
    let Statement::ReturnStatement(ret) = statement else {
        return None;
    };
    let Expression::ConditionalExpression(select) = ret.argument.as_ref()? else {
        return None;
    };
    if read(s.scoping(), &select.test)? != slot {
        return None;
    }
    let mut yes = fields(record(&select.consequent, 2)?)?;
    let no = fields(record(&select.alternate, 1)?)?;
    let (&tag, empty) = no.first_key_value()?;
    let present = literal(yes.remove(tag)?)?;
    let (&payload, value) = yes.first_key_value()?;
    if read(s.scoping(), value)? != slot {
        return None;
    }
    Some(Consumer::TaggedReturn {
        case,
        field,
        tag: bounded(tag)?,
        present,
        empty: literal(empty)?,
        payload: bounded(payload)?,
    })
}

pub(super) fn tagged(
    s: &Semantic<'_>,
    f: &Function<'_>,
    call: &CallExpression<'_>,
    input: &Expression<'_>,
) -> Option<(Consumer, Span)> {
    let body = f.body.as_ref()?;
    if f.r#async
        || f.generator
        || f.params.items.len() != 2
        || f.params.rest.is_some()
        || !body.directives.is_empty()
        || !matches!(
            s.nodes().parent_kind(f.node_id.get()),
            AstKind::ExportDeclaration(_)
        )
    {
        return None;
    }
    let [Statement::SwitchStatement(switch)] = body.statements.as_slice() else {
        return None;
    };
    let first = switch.cases.first()?;
    let [Statement::BlockStatement(block)] = first.consequent.as_slice() else {
        return None;
    };
    let [decl, ret] = block.body.as_slice() else {
        return None;
    };
    let entry = constant(decl)?;
    let BindingPattern::BindingIdentifier(id) = &entry.id else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = input else {
        return None;
    };
    let scope = s.scoping();
    if member.optional
        || member.property.name == "__proto__"
        || !matches!(&entry.init,Some(Expression::CallExpression(c)) if c.span==call.span)
        || read(scope, &switch.discriminant)? != stable(scope, parameter(f, 0)?)?
        || read(scope, &member.object)? != stable(scope, parameter(f, 1)?)?
    {
        return None;
    }
    let projection = result(
        s,
        ret,
        stable(scope, id)?,
        literal(first.test.as_ref()?)?,
        bounded(member.property.name.as_str())?,
    )?;
    Some((projection, first.span))
}

pub(super) fn switch_argument(
    s: &Semantic<'_>,
    f: &Function<'_>,
    call: &CallExpression<'_>,
    input: &Expression<'_>,
) -> Option<(Consumer, Span)> {
    let scope = s.scoping();
    if f.r#async
        || f.generator
        || f.params.rest.is_some()
        || !matches!(
            s.nodes().parent_kind(f.node_id.get()),
            AstKind::ExportDeclaration(_)
        )
        || read(scope, input)? != stable(scope, parameter(f, 0)?)?
    {
        return None;
    }
    let [.., Statement::SwitchStatement(switch)] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    if read(scope, &switch.discriminant)? != stable(scope, parameter(f, 1)?)? {
        return None;
    }
    let mut seen = std::collections::BTreeSet::new();
    for arm in &switch.cases {
        let case = literal(arm.test.as_ref()?)?;
        if !seen.insert(case.clone()) {
            return None;
        }
        let [Statement::ReturnStatement(ret)] = arm.consequent.as_slice() else {
            continue;
        };
        let Some(Expression::CallExpression(outer)) = &ret.argument else {
            continue;
        };
        let [arg] = outer.arguments.as_slice() else {
            continue;
        };
        if outer.optional
            || !matches!(arg.as_expression(),Some(Expression::CallExpression(inner)) if call.span==inner.span)
        {
            continue;
        }
        let (request, wrapper) = super::imported(s, &outer.callee)?;
        let op = Consumer::SwitchArgument {
            case,
            request: bounded(request)?,
            wrapper: bounded(wrapper)?,
        };
        return Some((op, arm.span));
    }
    None
}
