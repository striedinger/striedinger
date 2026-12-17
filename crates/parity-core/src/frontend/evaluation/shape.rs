use super::name;
use oxc_ast::ast::{Expression, ObjectExpression, ObjectPropertyKind};
use serde::Serialize;
use std::collections::BTreeSet;

#[derive(Serialize, PartialEq)]
#[serde(untagged)]
pub(in crate::frontend) enum Shape {
    Fields(Vec<String>),
    Append {
        left: Box<Self>,
        right: Box<Self>,
    },
    Branch {
        index: usize,
        yes: Box<Self>,
        no: Box<Self>,
    },
}

impl Shape {
    fn append(self, other: Self) -> Self {
        match (self, other) {
            (Self::Fields(v), x) | (x, Self::Fields(v)) if v.is_empty() => x,
            (Self::Fields(mut a), Self::Fields(b)) => {
                a.extend(b);
                Self::Fields(a)
            }
            (left, right) => Self::Append {
                left: Box::new(left),
                right: Box::new(right),
            },
        }
    }

    pub(super) fn nested(obj: &ObjectExpression<'_>) -> Option<Self> {
        Budget {
            nested: true,
            ..Budget::default()
        }
        .object(obj, &mut BTreeSet::new())
    }

    pub(in crate::frontend) fn supplied(obj: &ObjectExpression<'_>) -> Option<Self> {
        Budget::default().object(obj, &mut BTreeSet::new())
    }
}

#[derive(Default)]
struct Budget {
    nested: bool,
    spreads: usize,
    choices: usize,
    fields: usize,
}

impl Budget {
    fn object<'a>(
        &mut self,
        obj: &'a ObjectExpression<'a>,
        seen: &mut BTreeSet<&'a str>,
    ) -> Option<Shape> {
        let mut shape = Shape::Fields(vec![]);
        let mut keys = vec![];
        for item in &obj.properties {
            match item {
                ObjectPropertyKind::ObjectProperty(_) | ObjectPropertyKind::MethodProperty(_) => {
                    let key = match item {
                        ObjectPropertyKind::ObjectProperty(p) => name(&p.key)?,
                        ObjectPropertyKind::MethodProperty(p)
                            if self.nested && p.kind == oxc_ast::ast::ObjectMethodKind::Method =>
                        {
                            name(&p.key)?
                        }
                        _ => return None,
                    };
                    self.fields += 1;
                    if self.fields > 32
                        || key.starts_with(|c: char| c.is_ascii_digit())
                        || (!self.nested && key == "ref")
                        || matches!(key, "key" | "__self" | "__source")
                        || !seen.insert(key)
                    {
                        return None;
                    }
                    keys.push(key.to_owned());
                }
                ObjectPropertyKind::SpreadProperty(p) if self.spreads < 8 => {
                    self.spreads += 1;
                    shape = shape
                        .append(Shape::Fields(std::mem::take(&mut keys)))
                        .append(self.source(&p.argument, seen)?);
                }
                ObjectPropertyKind::SpreadProperty(_) => return None,
            }
        }
        Some(shape.append(Shape::Fields(keys)))
    }

    fn source<'a>(
        &mut self,
        expr: &'a Expression<'a>,
        seen: &mut BTreeSet<&'a str>,
    ) -> Option<Shape> {
        match expr.without_parentheses() {
            Expression::ObjectExpression(obj) => self.object(obj, seen),
            Expression::NullLiteral(_) => Some(Shape::Fields(vec![])),
            Expression::ConditionalExpression(branch) if self.choices < 3 => {
                let index = self.choices;
                self.choices += 1;
                let mut other = seen.clone();
                let yes = self.source(&branch.consequent, seen)?;
                let no = self.source(&branch.alternate, &mut other)?;
                seen.extend(other);
                Some(Shape::Branch {
                    index,
                    yes: Box::new(yes),
                    no: Box::new(no),
                })
            }
            _ => None,
        }
    }
}
