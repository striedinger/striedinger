use super::{boolean, conditional};
use crate::frontend::{Context, Env, Expr, Returned, StaticMemberExpression};
use crate::{BinaryOp, UnaryOp, Value};
use oxc_ast::ast::Expression;

#[derive(Default)]
pub(in crate::frontend) struct Checks {
    pub field: Option<String>,
    path: Vec<(Expr, bool)>,
    failures: Vec<(Expr, Expr)>,
    retained: usize,
}

pub(in crate::frontend) fn nullish(value: &Expr) -> Expr {
    let test = |v| {
        Expr::Binary(
            BinaryOp::StrictEqual,
            Box::new(value.clone()),
            Box::new(Expr::Literal(v)),
        )
    };
    Expr::Binary(
        BinaryOp::Or,
        Box::new(test(Value::Null)),
        Box::new(test(Value::Undefined)),
    )
}

impl Checks {
    pub fn branch(&mut self, test: &Expr, positive: bool) -> Result<(), String> {
        self.retain(test)?;
        self.path.push((test.clone(), positive));
        Ok(())
    }

    pub fn leave(&mut self) {
        self.path.pop();
    }

    fn retain(&mut self, test: &Expr) -> Result<(), String> {
        self.retained += crate::frontend::metrics(test).0;
        if self.retained > 16_384 {
            return Err("completion condition budget exceeded".into());
        }
        Ok(())
    }

    pub fn failure(&mut self, mut trigger: Expr, payload: Expr) -> Result<(), String> {
        if self.failures.len() >= 32 {
            return Err("over 32 abrupt completion sites".into());
        }
        for (condition, positive) in self.path.iter().rev() {
            trigger = if *positive {
                conditional(condition.clone(), trigger, boolean(false))
            } else {
                conditional(condition.clone(), boolean(false), trigger)
            };
        }
        self.retain(&trigger)?;
        self.retain(&payload)?;
        self.failures.push((trigger, payload));
        Ok(())
    }

    pub fn finish(&mut self, result: &mut Returned, arity: usize) -> Result<(), String> {
        if self.field.is_some() && result.normal.is_some() {
            return Err("explicit throws and nullable receivers cannot be mixed".into());
        }
        if self.failures.is_empty() {
            return Ok(());
        }
        if result.shape != crate::Shape::Scalar {
            return Err("abrupt completion requires a scalar result".into());
        }
        let mut normal = result.normal.take().unwrap_or_else(|| boolean(true));
        let mut value = result.values.pop().expect("scalar");
        for (trigger, payload) in self.failures.drain(..).rev() {
            normal = conditional(trigger.clone(), boolean(false), normal);
            value = conditional(trigger, payload, value);
        }
        normal.validate(arity, 1, &mut 4096, true)?;
        value.validate(arity, 1, &mut 4096, true)?;
        result.normal = Some(normal);
        result.values.push(value);
        Ok(())
    }
}

impl Context<'_> {
    pub(in crate::frontend) fn nullable(&self) -> bool {
        self.state
            .borrow()
            .checks
            .as_ref()
            .is_some_and(|c| c.field.is_some())
    }

    pub(in crate::frontend) fn receiver(&self, value: &Expression<'_>, env: &Env) -> bool {
        self.nullable()
            && matches!(value.without_parentheses(),Expression::Identifier(id) if env.get(id.name.as_str()).is_some_and(|binding|binding.expression==Expr::Input(0)))
    }

    pub(in crate::frontend) fn nullable_read(
        &self,
        member: &StaticMemberExpression<'_>,
        env: &Env,
    ) -> Result<Expr, String> {
        if !self.receiver(&member.object, env) {
            return Err("expected the nullable receiver".into());
        }
        let mut state = self.state.borrow_mut();
        let checks = state.checks.as_mut().ok_or("missing field contract")?;
        if checks.field.as_deref() != Some(member.property.name.as_str()) {
            return Err("read outside the declared field".into());
        }
        let absent = nullish(&Expr::Input(0));
        if member.optional {
            Ok(conditional(
                absent,
                Expr::Literal(Value::Undefined),
                Expr::Input(1),
            ))
        } else {
            checks.failure(absent, Expr::Literal(Value::Undefined))?;
            Ok(Expr::Input(1))
        }
    }

    pub(in crate::frontend) fn propagate(&self, result: &mut Returned) -> Result<(), String> {
        if let Some(normal) = result.normal.take() {
            let mut state = self.state.borrow_mut();
            let checks = state.checks.as_mut().ok_or("throwing helper unsupported")?;
            if checks.field.is_some() {
                return Err("throwing helper in nullable mode".into());
            }
            checks.failure(
                Expr::Unary(UnaryOp::Not, Box::new(normal)),
                result.values[0].clone(),
            )?;
        }
        Ok(())
    }
}
