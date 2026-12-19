use super::{Context, Env, Expr, Expression, expr, metrics};
use oxc_ast::ast::{ObjectPropertyKind, PropertyKey};
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Shape {
    Constant,
    Scalar,
    Record { keys: Vec<String> },
    Array { length: usize },
}

pub(super) struct Returned {
    pub shape: Shape,
    pub values: Vec<Expr>,
    pub normal: Option<Expr>,
}

impl Returned {
    pub(super) fn scalar(value: Expr) -> Self {
        Self {
            shape: Shape::Scalar,
            values: vec![value],
            normal: None,
        }
    }

    pub(super) fn into_scalar(mut self) -> Result<Expr, String> {
        if self.normal.is_some() {
            return Err("throwing helpers unsupported".into());
        }
        if self.shape != Shape::Scalar {
            return Err("expected a primitive result".into());
        }
        Ok(self.values.pop().expect("scalar"))
    }

    pub(super) fn select(
        test: Expr,
        mut yes: Self,
        mut no: Self,
        nodes: &mut usize,
    ) -> Result<Self, String> {
        if yes.shape != no.shape {
            return Err("return shape must be identical on every path".into());
        }
        if yes.shape == Shape::Scalar {
            let normal = match (yes.normal.take(), no.normal.take()) {
                (None, None) => None,
                (a, b) => {
                    let success = || Expr::Literal(super::Value::Boolean(true));
                    Some(Expr::Select(
                        Box::new(test.clone()),
                        Box::new(a.unwrap_or_else(success)),
                        Box::new(b.unwrap_or_else(success)),
                    ))
                }
            };
            let mut result = Self::scalar(Expr::Select(
                Box::new(test),
                Box::new(yes.into_scalar()?),
                Box::new(no.into_scalar()?),
            ));
            result.normal = normal;
            return Ok(result);
        }
        *nodes += (yes.values.len() - 1) * (1 + metrics(&test).0);
        if *nodes > 4096 {
            return Err("expanded return exceeds 4096 nodes".into());
        }
        let values = yes
            .values
            .into_iter()
            .zip(no.values)
            .map(|(a, b)| Expr::Select(Box::new(test.clone()), Box::new(a), Box::new(b)))
            .collect();
        Ok(Self {
            shape: yes.shape,
            normal: None,
            values,
        })
    }
}

pub(super) fn returned(
    expression: &Expression<'_>,
    env: &Env,
    context: &Context<'_>,
    depth: usize,
    nodes: &mut usize,
) -> Result<Returned, String> {
    if depth >= 128 {
        return Err("expression depth exceeds 128".into());
    }
    match expression {
        Expression::ParenthesizedExpression(group) => {
            returned(&group.expression, env, context, depth + 1, nodes)
        }
        Expression::ConditionalExpression(choice) => {
            *nodes += 1;
            let test = expr(&choice.test, env, context, depth + 1, nodes)?;
            if context.records {
                context.state.borrow_mut().reads.condition(&test);
            }
            let yes = context.guarded(&test, true, || {
                returned(&choice.consequent, env, context, depth + 1, nodes)
            })?;
            let no = context.guarded(&test, false, || {
                returned(&choice.alternate, env, context, depth + 1, nodes)
            })?;
            Returned::select(test, yes, no, nodes)
        }
        Expression::ObjectExpression(object) => {
            if !(1..=8).contains(&object.properties.len()) {
                return Err("expected one to eight output fields".into());
            }
            let mut keys = Vec::new();
            let mut values = Vec::new();
            for prop in &object.properties {
                let ObjectPropertyKind::ObjectProperty(p) = prop else {
                    return Err("accessors, methods and spreads unsupported".into());
                };
                let PropertyKey::StaticIdentifier(key) = &p.key else {
                    return Err("output keys must be static identifiers".into());
                };
                let key = key.name.to_string();
                if key == "__proto__" || key.len() > 64 || keys.contains(&key) {
                    return Err("invalid or duplicate output key".into());
                }
                keys.push(key);
                values.push(expr(&p.value, env, context, depth + 1, nodes)?);
            }
            Ok(Returned {
                normal: None,
                shape: Shape::Record { keys },
                values,
            })
        }
        Expression::ArrayExpression(array) => {
            let length = array.elements.len();
            if !(1..=8).contains(&length) {
                return Err("expected one to eight array elements".into());
            }
            let mut values = Vec::new();
            for element in &array.elements {
                values.push(expr(
                    element
                        .as_expression()
                        .ok_or("holes and spreads unsupported")?,
                    env,
                    context,
                    depth + 1,
                    nodes,
                )?);
            }
            Ok(Returned {
                normal: None,
                shape: Shape::Array { length },
                values,
            })
        }
        _ => expr(expression, env, context, depth, nodes).map(Returned::scalar),
    }
}
