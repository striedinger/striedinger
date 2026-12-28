use super::{AstKind, BindingPattern, Bindings, Expression, Kind, Semantic, bytes, read, stable};
use crate::frontend::emitted_jsx::{fields, name};
use oxc_ast::ast::{ArrayExpression, ObjectExpression, ObjectPropertyKind, Statement};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub(in super::super) struct Shape {
    pub fields: BTreeMap<String, Kind>,
    pub methods: BTreeSet<String>,
    pub nested: BTreeMap<String, Shape>,
}

impl Shape {
    fn intersect(&mut self, other: &Self) {
        self.fields.retain(|k, v| other.fields.get(k) == Some(v));
        self.methods.retain(|k| other.methods.contains(k));
        self.nested.retain(|k, v| {
            let Some(next) = other.nested.get(k) else {
                return false;
            };
            v.intersect(next);
            true
        });
    }
}

fn scalar(x: &Expression<'_>) -> Option<Kind> {
    match x.without_parentheses() {
        Expression::StringLiteral(_) => Some("string"),
        Expression::NumericLiteral(_) => Some("number"),
        Expression::BooleanLiteral(_) => Some("boolean"),
        Expression::BigIntLiteral(_) => Some("bigint"),
        _ => None,
    }
}

fn fresh_keys(seen: &mut BTreeSet<String>, expr: &Expression<'_>) -> Option<()> {
    let Expression::ObjectExpression(obj) = expr.without_parentheses() else {
        return None;
    };
    let map = fields(obj)?;
    if map.len() != obj.properties.len() {
        return None;
    }
    for key in map.keys() {
        if !seen.insert((*key).to_owned()) {
            return None;
        }
    }
    Some(())
}

impl Bindings {
    pub(super) fn shape(
        &self,
        sem: &Semantic<'_>,
        array: &ArrayExpression<'_>,
        nested: bool,
        left: &mut usize,
    ) -> Option<Shape> {
        if array.elements.is_empty() || array.elements.len() > 128 {
            return None;
        }
        let mut shape: Option<Shape> = None;
        for item in &array.elements {
            let x = item.as_expression()?.without_parentheses();
            let current = match x {
                Expression::ObjectExpression(obj) => {
                    self.object_shape(sem, obj, nested, left, &BTreeMap::new())?
                }
                Expression::CallExpression(c)
                    if nested && !c.optional && c.arguments.len() <= 16 =>
                {
                    let Expression::Identifier(reference) = c.callee.without_parentheses() else {
                        return None;
                    };
                    let symbol = sem
                        .scoping()
                        .get_reference(reference.reference_id.get()?)
                        .symbol_id()?;
                    let AstKind::Function(f) = sem.symbol_declaration(symbol).kind() else {
                        return None;
                    };
                    if f.r#async
                        || f.generator
                        || stable(sem.scoping(), f.id.as_ref()?)? != read(sem.scoping(), &c.callee)?
                        || f.params.rest.is_some()
                        || f.params.items.len() > 16
                    {
                        return None;
                    }
                    let [Statement::ReturnStatement(exit)] = f.body.as_ref()?.statements.as_slice()
                    else {
                        return None;
                    };
                    let Expression::ObjectExpression(obj) =
                        exit.argument.as_ref()?.without_parentheses()
                    else {
                        return None;
                    };
                    let mut args = BTreeMap::new();
                    for (i, arg) in c.arguments.iter().enumerate() {
                        let param = f.params.items.get(i)?;
                        let BindingPattern::BindingIdentifier(id) = &param.pattern else {
                            return None;
                        };
                        if param.initializer.is_some() {
                            return None;
                        }
                        if let Some(k) = scalar(arg.as_expression()?) {
                            args.insert(stable(sem.scoping(), id)?, k);
                        }
                    }
                    self.object_shape(sem, obj, true, left, &args)?
                }
                _ => return None,
            };
            if let Some(ref mut previous) = shape {
                previous.intersect(&current);
            } else {
                shape = Some(current);
            }
        }
        shape
    }

    fn object_shape(
        &self,
        sem: &Semantic<'_>,
        obj: &ObjectExpression<'_>,
        nested: bool,
        left: &mut usize,
        args: &BTreeMap<u32, Kind>,
    ) -> Option<Shape> {
        *left = left.checked_sub(1 + obj.properties.len())?;
        if obj.properties.len() > 32 {
            return None;
        }
        let mut output = Shape::default();
        let mut seen = BTreeSet::new();
        for prop in &obj.properties {
            match prop {
                ObjectPropertyKind::ObjectProperty(p) => {
                    let key = name(&p.key)?;
                    if !seen.insert(key.to_owned()) {
                        return None;
                    }
                    let x = p.value.without_parentheses();
                    if let Some(k) =
                        scalar(x).or_else(|| args.get(&read(sem.scoping(), x)?).copied())
                    {
                        output.fields.insert(key.to_owned(), k);
                    } else if let Expression::ArrayExpression(a) = x
                        && !nested
                    {
                        output
                            .nested
                            .insert(key.to_owned(), self.shape(sem, a, true, left)?);
                    } else if let Expression::FunctionExpression(f) = x
                        && !self.defs.methods.uses_receiver(bytes(f.span))
                    {
                        output.methods.insert(key.to_owned());
                    }
                }
                ObjectPropertyKind::SpreadProperty(s) if nested => {
                    let Expression::ConditionalExpression(c) = s.argument.without_parentheses()
                    else {
                        return None;
                    };
                    fresh_keys(&mut seen, &c.consequent)?;
                    fresh_keys(&mut seen, &c.alternate)?;
                }
                _ => return None,
            }
        }
        Some(output)
    }
}
