use super::{Context, Lower, direct};
use crate::evaluation::{Binary, Call, Expr, Substitution};
use oxc_ast::ast::{CallExpression, ChainElement, Expression, TemplateElement, TemplateLiteral};

impl Lower<'_> {
    pub(super) fn extension(&mut self, expr: &Expression<'_>, depth: usize) -> Option<Expr> {
        if !matches!(self.context, Context::Caller(_)) {
            return None;
        }
        let (op, left, right) = match expr {
            Expression::BinaryExpression(b) => {
                let op = match b.operator.as_str() {
                    "===" => Binary::StrictEqual,
                    "!==" => Binary::StrictNotEqual,
                    ">" => Binary::GreaterThan,
                    "+" => Binary::Add,
                    "*" => Binary::Multiply,
                    "/" => Binary::Divide,
                    _ => return None,
                };
                (op, &b.left, &b.right)
            }
            Expression::ComputedMemberExpression(m) if !m.optional => {
                (Binary::ComputedGet, &m.object, &m.expression)
            }
            Expression::ChainExpression(c) => {
                let ChainElement::StaticMemberExpression(m) = &c.expression else {
                    return None;
                };
                if !m.optional || m.property.name.len() > 256 {
                    return None;
                }
                return Some(Expr::OptionalGet {
                    base: Box::new(self.expr(&m.object, depth)?),
                    key: m.property.name.to_string(),
                });
            }
            Expression::TemplateLiteral(t) => return self.template(t, depth),
            Expression::FunctionExpression(f) => {
                return self.closure(f, f.id.as_ref()?.name.as_str(), depth);
            }
            _ => return None,
        };
        Some(Expr::Binary {
            op,
            left: Box::new(self.expr(left, depth)?),
            right: Box::new(self.expr(right, depth)?),
        })
    }

    fn segment(&mut self, q: &TemplateElement<'_>) -> Option<String> {
        let s = q.value.cooked.as_ref()?.as_str()?;
        if s.len() > 1024 {
            return None;
        }
        self.remaining = self.remaining.checked_sub(s.len().div_ceil(256))?;
        Some(s.to_owned())
    }

    fn template(&mut self, t: &TemplateLiteral<'_>, depth: usize) -> Option<Expr> {
        if t.expressions.len() > 16 || t.quasis.len() != t.expressions.len() + 1 {
            return None;
        }
        let head = self.segment(&t.quasis[0])?;
        let mut parts = Vec::with_capacity(t.expressions.len());
        for (value, q) in t.expressions.iter().zip(t.quasis.iter().skip(1)) {
            parts.push(Substitution {
                value: self.expr(value, depth)?,
                tail: self.segment(q)?,
            });
        }
        Some(Expr::Template { head, parts })
    }

    fn arguments(&mut self, call: &CallExpression<'_>, depth: usize) -> Option<Vec<Expr>> {
        call.arguments
            .iter()
            .map(|a| self.expr(a.as_expression()?, depth))
            .collect()
    }

    pub(super) fn call(&mut self, call: &CallExpression<'_>, depth: usize) -> Option<Expr> {
        if call.optional || call.arguments.len() > 8 {
            return None;
        }
        let in_caller = matches!(self.context, Context::Caller(_));
        let callee = call.callee.without_parentheses();
        if let Expression::StaticMemberExpression(m) = callee {
            if !in_caller || m.optional || m.property.name.len() > 256 {
                return None;
            }
            return Some(Expr::Method {
                receiver: Box::new(self.expr(&m.object, depth)?),
                key: m.property.name.to_string(),
                arguments: self.arguments(call, depth)?,
            });
        }
        let Expression::Identifier(id) = callee else {
            return None;
        };
        if id.name == "eval" {
            return None;
        }
        let scope = self.sem.scoping();
        if self.procedure.is_none()
            && let Some(symbol) = scope.get_reference(id.reference_id.get()?).symbol_id()
            && scope.symbol_scope_id(symbol) != scope.root_scope_id()
            && matches!(
                self.sem.symbol_declaration(symbol).kind(),
                oxc_ast::AstKind::Function(_)
            )
            && let Context::Caller(frame) = &mut self.context
        {
            *frame = None;
        }
        let target = self.expr(callee, depth)?;
        let arguments = self.arguments(call, depth)?;
        match target {
            Expr::Local(index) => Some(Expr::Invoke { index, arguments }),
            Expr::Read(slot) if let Some(binding) = direct(self.sem, call) => {
                if arguments.is_empty()
                    || (binding.factory() && !matches!(arguments.as_slice(), [_, Expr::Object(_)]))
                {
                    return None;
                }
                Some(Expr::Call(Box::new(Call {
                    slot,
                    binding,
                    arguments,
                })))
            }
            Expr::Read(_) | Expr::GlobalBoolean {} if in_caller => Some(Expr::Apply {
                callee: Box::new(target),
                arguments,
            }),
            _ => None,
        }
    }
}
