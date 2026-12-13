use super::{Expr, Machine, Value, range};
use oxc_ast::ast::{
    Argument, AssignmentTarget, BindingPattern, CallExpression, ChainElement, Expression,
    ForOfStatement, ForStatementLeft, IdentifierReference, Statement, VariableDeclarationKind,
};
use std::cmp::Ordering;

fn binary(op: &str, a: f64, b: f64) -> Option<Value> {
    match op {
        "+" => Value::finite(a + b),
        "-" => Value::finite(a - b),
        "*" => Value::finite(a * b),
        "/" => Value::finite(a / b),
        "===" => Some(Value::Bool(a.partial_cmp(&b) == Some(Ordering::Equal))),
        "!==" => Some(Value::Bool(a.partial_cmp(&b) != Some(Ordering::Equal))),
        ">" => Some(Value::Bool(a > b)),
        "<" => Some(Value::Bool(a < b)),
        _ => None,
    }
}

enum Slot {
    Global,
    Local(u32),
}

impl Machine<'_> {
    fn step(&mut self, depth: u8) -> Option<u8> {
        *self.fuel = self.fuel.checked_sub(1)?;
        (depth < 48).then_some(depth + 1)
    }

    pub(super) fn bind(&mut self, id: u32, mutable: bool, value: Value) -> Option<()> {
        if self.locals.len() >= 64 || self.locals.iter().any(|v| v.0 == id) {
            return None;
        }
        self.locals.push((id, mutable, value));
        Some(())
    }

    fn slot(&self, id: &IdentifierReference<'_>) -> Option<Slot> {
        let symbol = self.scope.get_reference(id.reference_id.get()?).symbol_id();
        Some(symbol.map_or(Slot::Global, |sym| {
            Slot::Local(self.scope.symbol_span(sym).start)
        }))
    }

    pub(super) fn block(&mut self, body: &[Statement<'_>], depth: u8) -> Option<()> {
        let start = self.locals.len();
        for s in body {
            self.statement(s, depth)?;
        }
        self.locals.truncate(start);
        Some(())
    }

    pub(super) fn statement(&mut self, s: &Statement<'_>, depth: u8) -> Option<()> {
        let next = self.step(depth)?;
        match s {
            Statement::BlockStatement(b) => self.block(&b.body, next)?,
            Statement::VariableDeclaration(d)
                if matches!(
                    d.kind,
                    VariableDeclarationKind::Const | VariableDeclarationKind::Let
                ) =>
            {
                for decl in &d.declarations {
                    let BindingPattern::BindingIdentifier(id) = &decl.id else {
                        return None;
                    };
                    let value = self.expr(decl.init.as_ref()?, next)?;
                    self.bind(id.span.start, d.kind == VariableDeclarationKind::Let, value)?;
                }
            }
            Statement::IfStatement(i) => {
                if self.expr(&i.test, next)?.truthy() {
                    self.statement(&i.consequent, next)?;
                } else if let Some(alt) = &i.alternate {
                    self.statement(alt, next)?;
                }
            }
            Statement::ExpressionStatement(e) => {
                self.expr(&e.expression, next)?;
            }
            Statement::ForOfStatement(f) if !f.r#await => self.entries(f, next)?,
            _ => return None,
        }
        Some(())
    }

    fn entries(&mut self, f: &ForOfStatement<'_>, depth: u8) -> Option<()> {
        let ForStatementLeft::VariableDeclaration(d) = &f.left else {
            return None;
        };
        let [decl] = d.declarations.as_slice() else {
            return None;
        };
        let BindingPattern::ArrayPattern(p) = &decl.id else {
            return None;
        };
        let [
            Some(BindingPattern::BindingIdentifier(index)),
            Some(BindingPattern::BindingIdentifier(sample)),
        ] = p.elements.as_slice()
        else {
            return None;
        };
        let Expression::CallExpression(c) = f.right.without_parentheses() else {
            return None;
        };
        if p.rest.is_some()
            || decl.init.is_some()
            || d.kind != VariableDeclarationKind::Const
            || !matches!(self.call(c, depth)?, Value::Entries)
        {
            return None;
        }
        let start = self.locals.len();
        for i in 0..self.device.buffer? {
            self.bind(index.span.start, false, Value::Num(f64::from(i)))?;
            self.bind(
                sample.span.start,
                false,
                Value::Num(f64::from(self.device.sample)),
            )?;
            self.statement(&f.body, depth)?;
            self.locals.truncate(start);
        }
        Some(())
    }

    fn args(&mut self, args: &[Argument<'_>], depth: u8) -> Option<[Value; 4]> {
        let mut values = [Value::Void; 4];
        for (out, arg) in values.get_mut(..args.len())?.iter_mut().zip(args) {
            *out = self.expr(arg.as_expression()?, depth)?;
        }
        Some(values)
    }

    fn call(&mut self, c: &CallExpression<'_>, depth: u8) -> Option<Value> {
        let span = range(c.span);
        match c.callee.without_parentheses() {
            Expression::Identifier(id) if matches!(self.slot(id)?, Slot::Global) => {
                let args = self.args(&c.arguments, depth)?;
                self.device
                    .global(id.name.as_str(), &args[..c.arguments.len()], span)
            }
            Expression::StaticMemberExpression(m) => {
                let receiver = self.expr(&m.object, depth)?;
                let args = self.args(&c.arguments, depth)?;
                self.device.method(
                    receiver,
                    m.property.name.as_str(),
                    &args[..c.arguments.len()],
                    span,
                    self.link,
                )
            }
            _ => None,
        }
    }

    fn expr(&mut self, e: Expr<'_>, depth: u8) -> Option<Value> {
        let next = self.step(depth)?;
        match e.without_parentheses() {
            Expression::Identifier(id) => match self.slot(id)? {
                Slot::Local(key) => self.locals.iter().rev().find(|v| v.0 == key).map(|v| v.2),
                Slot::Global => match id.name.as_str() {
                    "Math" => Some(Value::Math),
                    "window" => Some(Value::Window),
                    _ => None,
                },
            },
            Expression::NumericLiteral(n) => Value::finite(n.value),
            Expression::BooleanLiteral(b) => Some(Value::Bool(b.value)),
            Expression::StringLiteral(s) => match s.value.as_str()? {
                "2d" => Some(Value::ContextName),
                "aria-valuenow" => Some(Value::Attribute),
                _ => None,
            },
            Expression::TemplateLiteral(t) => {
                let [prefix, suffix] = t.quasis.as_slice() else {
                    return None;
                };
                let [x] = t.expressions.as_slice() else {
                    return None;
                };
                self.expr(x, next)?.number()?;
                (prefix.value.cooked.as_ref()?.as_str()? == "scaleX("
                    && suffix.value.cooked.as_ref()?.as_str()? == ")")
                    .then_some(Value::Transform)
            }
            Expression::UnaryExpression(u) => {
                let value = self.expr(&u.argument, next)?;
                match u.operator.as_str() {
                    "!" => Some(Value::Bool(!value.truthy())),
                    "-" => Some(Value::Num(-value.number()?)),
                    _ => None,
                }
            }
            Expression::LogicalExpression(l) => {
                let left = self.expr(&l.left, next)?;
                match l.operator.as_str() {
                    "||" if left.truthy() => Some(left),
                    "&&" if !left.truthy() => Some(left),
                    "||" | "&&" => self.expr(&l.right, next),
                    _ => None,
                }
            }
            Expression::BinaryExpression(b) => {
                let a = self.expr(&b.left, next)?.number()?;
                binary(b.operator.as_str(), a, self.expr(&b.right, next)?.number()?)
            }
            Expression::ConditionalExpression(i) => {
                let take = self.expr(&i.test, next)?.truthy();
                self.expr(if take { &i.consequent } else { &i.alternate }, next)
            }
            Expression::StaticMemberExpression(m) => {
                let object = self.expr(&m.object, next)?;
                self.device.get(object, m.property.name.as_str())
            }
            Expression::NewExpression(c) => {
                let Expression::Identifier(id) = c.callee.without_parentheses() else {
                    return None;
                };
                if !matches!(self.slot(id)?, Slot::Global) {
                    return None;
                }
                let args = self.args(&c.arguments, next)?;
                self.device
                    .construct(id.name.as_str(), &args[..c.arguments.len()])
            }
            Expression::ChainExpression(chain) => {
                let ChainElement::CallExpression(c) = &chain.expression else {
                    return None;
                };
                self.call(c, next)
            }
            Expression::CallExpression(c) => self.call(c, next),
            Expression::AssignmentExpression(a) if a.operator.as_str() == "=" => match &a.left {
                AssignmentTarget::AssignmentTargetIdentifier(id) => {
                    let Slot::Local(key) = self.slot(id)? else {
                        return None;
                    };
                    let value = self.expr(&a.right, next)?;
                    self.locals.iter_mut().find(|v| v.0 == key && v.1)?.2 = value;
                    Some(value)
                }
                AssignmentTarget::StaticMemberExpression(m) => {
                    let receiver = self.expr(&m.object, next)?;
                    let value = self.expr(&a.right, next)?;
                    self.device.set(receiver, m.property.name.as_str(), value)?;
                    Some(value)
                }
                _ => None,
            },
            _ => None,
        }
    }
}
