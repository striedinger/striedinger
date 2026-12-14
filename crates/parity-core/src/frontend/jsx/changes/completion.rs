use super::{BindingPattern, Context, Expression, Function, Scalar, Statement};
use crate::{
    async_exit::{AsyncExit, Completion, MAX_AWAITS},
    promise::{Link, MAX_LINKS, Plan},
};
use oxc_ast::ast::Argument;

fn parameter(f: &Function<'_>, expr: &Expression<'_>) -> Result<u8, String> {
    if let Expression::Identifier(id) = expr.without_parentheses()
        && let Some(index) = f.params.items.iter().position(|param| {
            matches!(&param.pattern,BindingPattern::BindingIdentifier(b) if b.name == id.name)
        })
        && let Ok(slot) = u8::try_from(index)
    {
        return Ok(slot);
    }
    Err("expected a plain callback parameter".into())
}

fn handler(f: &Function<'_>, argument: &Argument<'_>) -> Result<u8, String> {
    parameter(f, argument.as_expression().ok_or("spread argument")?)
}

fn link(f: &Function<'_>, name: &str, args: &[Argument<'_>]) -> Result<Link, String> {
    match (name, args) {
        ("then", []) => Ok(Link::Then {
            fulfill: None,
            reject: None,
        }),
        ("then", [ok]) => Ok(Link::Then {
            fulfill: Some(handler(f, ok)?),
            reject: None,
        }),
        ("then", [ok, fail]) => Ok(Link::Then {
            fulfill: Some(handler(f, ok)?),
            reject: Some(handler(f, fail)?),
        }),
        ("catch", [fail]) => Ok(Link::Catch {
            reject: handler(f, fail)?,
        }),
        _ => Err("unsupported method or handler count".into()),
    }
}

pub(super) fn lower(
    context: &mut Context<'_>,
    f: &Function<'_>,
    statements: &[Statement<'_>],
) -> Result<(Scalar, Plan), String> {
    let mut plan = Plan {
        links: vec![],
        after_await: None,
        exit: AsyncExit {
            awaits: 0,
            completion: Completion::Return,
        },
    };
    let mut operand = match statements {
        [] => return Ok((Scalar::Undefined, plan)),
        [Statement::ReturnStatement(ret)] => {
            let Some(value) = &ret.argument else {
                return Ok((Scalar::Undefined, plan));
            };
            value
        }
        [Statement::ThrowStatement(throw)] => {
            plan.exit.completion = Completion::Throw;
            &throw.argument
        }
        _ => return Ok((context.decision(statements, 0)?, plan)),
    };
    while let Expression::AwaitExpression(wait) = operand.without_parentheses() {
        if plan.exit.awaits == MAX_AWAITS {
            return Err("async exit exceeds await budget".into());
        }
        plan.exit.awaits += 1;
        operand = &wait.argument;
    }
    if let Expression::CallExpression(call) = operand.without_parentheses()
        && !call.optional
        && matches!(call.callee.without_parentheses(), Expression::Identifier(_))
        && let [argument] = call.arguments.as_slice()
        && let Some(Expression::AwaitExpression(wait)) = argument
            .as_expression()
            .map(Expression::without_parentheses)
    {
        if plan.exit.awaits == MAX_AWAITS {
            return Err("async exit exceeds await budget".into());
        }
        plan.after_await = Some(parameter(f, &call.callee)?);
        operand = &wait.argument;
    }
    while let Expression::CallExpression(call) = operand.without_parentheses() {
        let Expression::StaticMemberExpression(member) = call.callee.without_parentheses() else {
            return Err("expected direct promise method".into());
        };
        if plan.links.len() >= MAX_LINKS || member.optional || call.optional {
            return Err("optional or excessive promise links".into());
        }
        plan.links
            .push(link(f, member.property.name.as_str(), &call.arguments)?);
        operand = &member.object;
    }
    if plan.has_calls() && plan.exit.completion == Completion::Throw {
        return Err("throwing a method result is unsupported".into());
    }
    plan.links.reverse();
    let depth = usize::from(plan.exit.awaits)
        + plan.links.len()
        + 2 * usize::from(plan.after_await.is_some());
    Ok((context.scalar(operand, depth)?, plan))
}
