use super::{Context, Expression, Scalar, Statement};
use crate::async_exit::{AsyncExit, Completion, MAX_AWAITS};

pub(super) fn lower(
    context: &mut Context<'_>,
    statements: &[Statement<'_>],
) -> Result<(Scalar, AsyncExit), String> {
    let mut exit = AsyncExit {
        awaits: 0,
        completion: Completion::Return,
    };
    let mut operand = match statements {
        [] => return Ok((Scalar::Undefined, exit)),
        [Statement::ReturnStatement(ret)] => {
            let Some(value) = &ret.argument else {
                return Ok((Scalar::Undefined, exit));
            };
            value
        }
        [Statement::ThrowStatement(throw)] => {
            exit.completion = Completion::Throw;
            &throw.argument
        }
        _ => return Ok((context.decision(statements, 0)?, exit)),
    };
    while let Expression::AwaitExpression(wait) = operand.without_parentheses() {
        if exit.awaits == MAX_AWAITS {
            return Err("async exit exceeds await budget".into());
        }
        exit.awaits += 1;
        operand = &wait.argument;
    }
    Ok((context.scalar(operand, usize::from(exit.awaits))?, exit))
}
