mod entry;
use super::{Bytes, Shape, imported, name, range, slots::Frame};
pub(super) use entry::{Entry, entry};
use oxc_ast::ast::{Expression, ObjectExpression, ObjectPropertyKind};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

pub(super) type Config = Vec<Part>;

#[derive(PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Part {
    Field { key: String, value: Expr },
    Branch { test: Expr, yes: Config, no: Config },
}

#[derive(PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Expr {
    Literal(String),
    Read(Bytes),
    Get {
        base: Box<Self>,
        key: String,
    },
    Negate(Box<Self>),
    Choose {
        test: Box<Self>,
        yes: Box<Self>,
        no: Box<Self>,
    },
    Object(Config),
    Jsx {
        factory: Box<Self>,
        tag: Box<Self>,
        fields: Config,
    },
}

struct Lower<'a> {
    sem: &'a Semantic<'a>,
    boundary: u32,
    remaining: usize,
    frame: Option<Frame>,
}

pub(super) fn lower(
    sem: &Semantic<'_>,
    obj: &ObjectExpression<'_>,
    frame: Option<Frame>,
) -> Option<(Config, Option<Frame>)> {
    let mut lower = Lower {
        frame,
        sem,
        boundary: obj.span.start,
        remaining: 96,
    };
    let plan = lower.object(obj, 0)?;
    Some((plan, lower.frame))
}

impl Lower<'_> {
    fn enter(&mut self, depth: usize) -> Option<()> {
        self.remaining = self.remaining.checked_sub(1)?;
        (depth <= 12).then_some(())
    }

    fn expr(&mut self, expr: &Expression<'_>, depth: usize) -> Option<Expr> {
        self.enter(depth)?;
        let expr = expr.without_parentheses();
        let d = depth + 1;
        match expr {
            Expression::Identifier(id) => {
                if let Some(frame) = &mut self.frame
                    && frame.record(self.sem, expr).is_none()
                {
                    self.frame = None;
                }
                let scope = self.sem.scoping();
                let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
                let span = scope.symbol_span(symbol);
                (span.end <= self.boundary
                    && scope.symbol_redeclarations(symbol).is_empty()
                    && !scope
                        .get_resolved_references(symbol)
                        .any(oxc_semantic::Reference::is_write))
                .then(|| Expr::Read(range(span)))
            }
            Expression::StringLiteral(_)
            | Expression::BooleanLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::NullLiteral(_) => {
                let raw = expr.span().source_text(self.sem.source_text());
                (raw.len() <= 256).then(|| Expr::Literal(raw.to_owned()))
            }
            Expression::StaticMemberExpression(m)
                if !m.optional && m.property.name.len() <= 256 =>
            {
                Some(Expr::Get {
                    base: Box::new(self.expr(&m.object, d)?),
                    key: m.property.name.to_string(),
                })
            }
            Expression::ComputedMemberExpression(m) if !m.optional => {
                let Expression::StringLiteral(key) = m.expression.without_parentheses() else {
                    return None;
                };
                let key = key.value.as_str()?;
                (key.len() <= 256).then_some(())?;
                Some(Expr::Get {
                    base: Box::new(self.expr(&m.object, d)?),
                    key: key.to_owned(),
                })
            }
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                Some(Expr::Negate(Box::new(self.expr(&u.argument, d)?)))
            }
            Expression::ConditionalExpression(c) => Some(Expr::Choose {
                test: Box::new(self.expr(&c.test, d)?),
                yes: Box::new(self.expr(&c.consequent, d)?),
                no: Box::new(self.expr(&c.alternate, d)?),
            }),
            Expression::ObjectExpression(obj) => {
                Shape::supplied(obj)?;
                Some(Expr::Object(self.object(obj, d)?))
            }
            Expression::CallExpression(call) if !call.optional => {
                let ("react/jsx-runtime", "jsx" | "jsxs") = imported(self.sem, &call.callee)?
                else {
                    return None;
                };
                let [tag, props] = call.arguments.as_slice() else {
                    return None;
                };
                let Expression::ObjectExpression(obj) = props.as_expression()? else {
                    return None;
                };
                Shape::supplied(obj)?;
                Some(Expr::Jsx {
                    factory: Box::new(self.expr(&call.callee, d)?),
                    tag: Box::new(self.expr(tag.as_expression()?, d)?),
                    fields: self.object(obj, d)?,
                })
            }
            _ => None,
        }
    }

    fn object(&mut self, obj: &ObjectExpression<'_>, depth: usize) -> Option<Config> {
        self.enter(depth)?;
        let mut parts = Vec::new();
        for item in &obj.properties {
            match item {
                ObjectPropertyKind::ObjectProperty(p) => parts.push(Part::Field {
                    key: name(&p.key)?.to_owned(),
                    value: self.expr(&p.value, depth + 1)?,
                }),
                ObjectPropertyKind::SpreadProperty(p) => {
                    parts.extend(self.spread(&p.argument, depth + 1)?);
                }
                ObjectPropertyKind::MethodProperty(_) => return None,
            }
        }
        Some(parts)
    }

    fn spread(&mut self, expr: &Expression<'_>, depth: usize) -> Option<Config> {
        self.enter(depth)?;
        let d = depth + 1;
        match expr.without_parentheses() {
            Expression::ObjectExpression(obj) => self.object(obj, d),
            Expression::NullLiteral(_) => Some(vec![]),
            Expression::ConditionalExpression(c) => Some(vec![Part::Branch {
                test: self.expr(&c.test, d)?,
                yes: self.spread(&c.consequent, d)?,
                no: self.spread(&c.alternate, d)?,
            }]),
            _ => None,
        }
    }
}
pub(super) fn closed(sem: &Semantic<'_>, value: &Expression<'_>) -> Option<Expr> {
    fn literal_tree(expr: &Expr) -> bool {
        match expr {
            Expr::Literal(_) => true,
            Expr::Object(fields) => fields
                .iter()
                .all(|p| matches!(p,Part::Field {value,..} if literal_tree(value))),
            Expr::Negate(e) => literal_tree(e),
            Expr::Choose { test, yes, no } => [test, yes, no].into_iter().all(|e| literal_tree(e)),
            _ => false,
        }
    }
    let mut lower = Lower {
        sem,
        boundary: 0,
        remaining: 96,
        frame: None,
    };
    let expr = lower.expr(value, 0)?;
    literal_tree(&expr).then_some(expr)
}
