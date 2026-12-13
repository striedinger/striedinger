use super::{AstFunction, BindingPattern, Expression, Program, Semantic, Statement, read, stable};
use crate::frontend::emitted_jsx::{exported, fields};
use oxc_ast::ast::{CallExpression, VariableDeclarationKind};
use serde::Serialize;

#[derive(Serialize, PartialEq)]
pub(super) struct Witness {
    status: &'static str,
    arguments: usize,
    false_guards: Vec<String>,
    calls: Vec<String>,
}

fn literal(expr: &Expression<'_>) -> bool {
    matches!(
        expr,
        Expression::BooleanLiteral(_)
            | Expression::StringLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::NullLiteral(_)
    )
}

fn argument(sem: &Semantic<'_>, params: &[u32], expr: &Expression<'_>) -> bool {
    if let Expression::ObjectExpression(obj) = expr {
        return fields(obj)
            .is_some_and(|m| m.len() == obj.properties.len() && m.values().all(|v| literal(v)));
    }
    literal(expr) || read(sem.scoping(), expr).is_some_and(|slot| params.contains(&slot))
}

fn field<'a>(sem: &Semantic<'_>, params: &[u32], expr: &'a Expression<'_>) -> Option<&'a str> {
    let Expression::StaticMemberExpression(m) = expr else {
        return None;
    };
    (!m.optional && params.contains(&read(sem.scoping(), &m.object)?))
        .then_some(m.property.name.as_str())
}

fn slot(sem: &Semantic<'_>, expr: &Expression<'_>, param: u32) -> Option<()> {
    (read(sem.scoping(), expr)? == param).then_some(())
}

fn method(sem: &Semantic<'_>, params: &[u32], call: &CallExpression<'_>) -> Option<String> {
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return None;
    };
    let name = m.property.name.as_str();
    (!m.optional
        && !call.optional
        && name.len() <= 128
        && call.arguments.len() <= 16
        && call
            .arguments
            .iter()
            .all(|a| a.as_expression().is_some_and(|e| argument(sem, params, e))))
    .then(|| name.to_owned())
}

fn intermediate(
    program: &Program<'_>,
    sem: &Semantic<'_>,
    params: &[u32],
    call: &CallExpression<'_>,
) -> Option<String> {
    let scope = sem.scoping();
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    if call.optional || !params.contains(&read(scope, arg.as_expression()?)?) {
        return None;
    }
    let callee = read(scope, &call.callee)?;
    let f = exported(program).find(|f| f.id.as_ref().is_some_and(|id| id.span.start == callee))?;
    stable(scope, f.id.as_ref()?)?;
    let [param] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(p) = &param.pattern else {
        return None;
    };
    let input = stable(scope, p)?;
    if f.r#async || f.params.rest.is_some() || param.initializer.is_some() {
        return None;
    }
    let [
        Statement::VariableDeclaration(vars),
        Statement::IfStatement(guard),
        Statement::ReturnStatement(ret),
    ] = f.body.as_ref()?.statements.as_slice()
    else {
        return None;
    };
    let [decl] = vars.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    let local = stable(scope, id)?;
    let Expression::CallExpression(init) = decl.init.as_ref()? else {
        return None;
    };
    let Expression::UnaryExpression(test) = &guard.test else {
        return None;
    };
    if vars.kind != VariableDeclarationKind::Const
        || test.operator.as_str() != "!"
        || guard.alternate.is_some()
        || !matches!(guard.consequent, Statement::ThrowStatement(_))
    {
        return None;
    }
    slot(sem, &test.argument, local)?;
    slot(sem, ret.argument.as_ref()?, local)?;
    field(sem, &[input], &init.callee)?;
    method(sem, &[input], init)
}

fn path(
    program: &Program<'_>,
    sem: &Semantic<'_>,
    f: &AstFunction<'_>,
    tail: usize,
) -> Option<Witness> {
    let params = f
        .params
        .items
        .iter()
        .map(|item| {
            let BindingPattern::BindingIdentifier(id) = &item.pattern else {
                return None;
            };
            stable(sem.scoping(), id)
        })
        .collect::<Option<Vec<_>>>()?;
    if params.len() > 16 {
        return None;
    }
    let body = &f.body.as_ref()?.statements;
    let prefix = body.get(..body.len().checked_sub(tail)?)?;
    if prefix.len() > 16 {
        return None;
    }
    let mut witness = Witness {
        status: "NOT_EQUIVALENT",
        arguments: params.len(),
        false_guards: vec![],
        calls: vec![],
    };
    for stmt in prefix {
        match stmt {
            Statement::IfStatement(guard)
                if guard.alternate.is_none()
                    && matches!(guard.consequent, Statement::ExpressionStatement(_)) =>
            {
                let Expression::BinaryExpression(test) = &guard.test else {
                    return None;
                };
                let key = field(sem, &params, &test.left)?;
                if test.operator.as_str() != "!=="
                    || key.len() > 128
                    || key != field(sem, &params, &test.right)?
                {
                    return None;
                }
                witness.false_guards.push(key.to_owned());
            }
            Statement::ExpressionStatement(s) => {
                let Expression::CallExpression(call) = &s.expression else {
                    return None;
                };
                let name = method(sem, &params, call)?;
                let Expression::StaticMemberExpression(m) = &call.callee else {
                    return None;
                };
                if let Expression::CallExpression(inner) = &m.object {
                    witness
                        .calls
                        .push(intermediate(program, sem, &params, inner)?);
                } else {
                    field(sem, &params, &call.callee)?;
                }
                witness.calls.push(name);
            }
            _ => return None,
        }
    }
    Some(witness)
}

pub(super) fn check(
    modules: [(&Program<'_>, &Semantic<'_>); 2],
    functions: [&AstFunction<'_>; 2],
) -> Option<Witness> {
    let left = path(modules[0].0, modules[0].1, functions[0], 0)?;
    let right = path(modules[1].0, modules[1].1, functions[1], 1)?;
    (left == right).then_some(left)
}
