use super::{Bytes, Frame, name, range};
use crate::frontend::emitted_jsx::{constant, constructor, exported, stable};
use crate::{
    evaluation::{Expr, Expressions, Logic},
    frontend::evaluation::{Lower, direct, logical},
};
use oxc_ast::ast::{BindingPattern, CallExpression, Expression, ObjectPropertyKind, Statement};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;

#[derive(PartialEq, Serialize)]
pub(super) struct Entry {
    pub(super) export: String,
    body_start: u32,
    fragments: usize,
    pub(super) actions: Vec<Action>,
}

impl Entry {
    pub(super) fn has_hoists(&self) -> bool {
        self.actions
            .iter()
            .any(|a| matches!(a.operation, Operation::Hoist { .. }))
    }

    pub(super) fn count(&self, counts: &mut Expressions) {
        for action in &self.actions {
            match &action.operation {
                Operation::Store { value, .. }
                | Operation::Iterate { value, .. }
                | Operation::Evaluate(value) => counts.visit(value),
                Operation::Fragment | Operation::Hoist { .. } | Operation::Call { .. } => {}
            }
        }
    }

    pub(super) fn remaining(&self, count: usize) -> Option<(usize, usize)> {
        if !self
            .actions
            .get(..count)?
            .iter()
            .all(|a| a.role == Role::Declaration)
        {
            return None;
        }
        Some((
            self.actions[count..]
                .iter()
                .filter(|a| matches!(a.operation, Operation::Fragment))
                .count(),
            self.actions[count..]
                .iter()
                .filter(|a| matches!(a.operation, Operation::Call { .. }))
                .count(),
        ))
    }
}

#[derive(PartialEq, Serialize)]
pub(super) struct Action {
    pub(super) role: Role,
    source: Bytes,
    pub(super) operation: Operation,
}

#[derive(PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Role {
    Declaration,
    Factory,
    Tag,
    Element,
    Field,
    Truthy,
    Falsy,
    Nullish,
}

#[derive(PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Operation {
    Evaluate(Expr),
    Store {
        slot: Bytes,
        value: Expr,
    },
    Iterate {
        slots: Vec<Option<Bytes>>,
        value: Expr,
    },
    Hoist {
        slot: Bytes,
        name: String,
        code_sha256: String,
        arity: usize,
        asynchronous: bool,
    },
    Call {
        slot: Bytes,
        callee: Expr,
    },
    Fragment,
}

struct Path<'a> {
    lower: Lower<'a>,
    target: Span,
    actions: Vec<Action>,
}

impl<'env> Path<'env> {
    fn push(&mut self, role: Role, span: Span, op: Option<Operation>) -> Option<()> {
        if self.actions.len() == 64 || span.end > self.lower.boundary {
            return None;
        }
        self.actions.push(Action {
            role,
            source: range(span),
            operation: op.unwrap_or(Operation::Fragment),
        });
        Some(())
    }

    fn eval(&mut self, role: Role, expr: &Expression<'_>) -> Option<()> {
        let op = self.lower.expr(expr, 0).map(Operation::Evaluate);
        self.push(role, expr.span(), op)
    }

    fn init(&mut self, pattern: &BindingPattern<'_>, value: &Expression<'_>) -> Option<Operation> {
        if let BindingPattern::ArrayPattern(array) = pattern {
            if array.rest.is_some() || array.elements.len() > 16 {
                return None;
            }
            let mut slots = Vec::with_capacity(array.elements.len());
            for item in &array.elements {
                slots.push(match item {
                    None => None,
                    Some(BindingPattern::BindingIdentifier(id)) => {
                        stable(self.lower.sem.scoping(), id)?;
                        Some(range(id.span))
                    }
                    _ => return None,
                });
            }
            return Some(Operation::Iterate {
                slots,
                value: self.lower.expr(value, 0)?,
            });
        }
        let BindingPattern::BindingIdentifier(id) = pattern else {
            return None;
        };
        stable(self.lower.sem.scoping(), id)?;
        let slot = range(id.span);
        if let Expression::CallExpression(call) = value.without_parentheses()
            && call.arguments.is_empty()
        {
            direct(self.lower.sem, call)?;
            return Some(Operation::Call {
                slot,
                callee: self.lower.expr(&call.callee, 0)?,
            });
        }
        Some(Operation::Store {
            slot,
            value: self.lower.expr(value, 0)?,
        })
    }

    fn hoist(&mut self, f: &oxc_ast::ast::Function<'_>) -> Option<()> {
        let id = f.id.as_ref()?;
        let sem = self.lower.sem;
        stable(sem.scoping(), id)?;
        if f.generator
            || f.body.is_none()
            || f.span.size() > 8192
            || id.name.len() > 256
            || f.params.rest.is_some()
            || f.params.items.len() > 8
            || f.params.items.iter().any(|p| {
                p.initializer.is_some()
                    || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
            })
        {
            return None;
        }
        self.push(
            Role::Declaration,
            f.span,
            Some(Operation::Hoist {
                slot: range(id.span),
                name: id.name.to_string(),
                code_sha256: crate::sha256(f.span.source_text(sem.source_text()).as_bytes()),
                arity: f.params.items.len(),
                asynchronous: f.r#async,
            }),
        )
    }

    fn statement(&mut self, stmt: &Statement<'_>) -> Option<()> {
        if let Statement::IfStatement(branch) = stmt {
            let early = match &branch.consequent {
                Statement::BlockStatement(block) => {
                    matches!(block.body.as_slice(), [Statement::ReturnStatement(_)])
                }
                Statement::ReturnStatement(_) => true,
                _ => false,
            };
            if !early || branch.alternate.is_some() {
                return None;
            }
            return self.eval(Role::Falsy, &branch.test);
        }
        let decl = constant(stmt)?;
        let op = self.init(&decl.id, decl.init.as_ref()?);
        self.push(Role::Declaration, stmt.span(), op)
    }

    fn object<'a>(
        &mut self,
        obj: &'a oxc_ast::ast::ObjectExpression<'a>,
    ) -> Option<&'a Expression<'a>> {
        for property in &obj.properties {
            let ObjectPropertyKind::ObjectProperty(p) = property else {
                return None;
            };
            name(&p.key)?;
            if p.value.span().contains_inclusive(self.target) {
                return Some(&p.value);
            }
            self.eval(Role::Field, &p.value)?;
        }
        None
    }

    fn descend<'a>(&mut self, mut expr: &'a Expression<'a>) -> Option<()>
    where
        'env: 'a,
    {
        for _ in 0..32 {
            expr = expr.without_parentheses();
            if !expr.span().contains_inclusive(self.target) {
                return None;
            }
            expr = match expr {
                Expression::CallExpression(call) => {
                    let (tag, obj) = constructor(self.lower.sem, expr)?;
                    self.eval(Role::Factory, &call.callee)?;
                    self.eval(Role::Tag, tag)?;
                    if call.span == self.target {
                        return Some(());
                    }
                    self.object(obj)?
                }
                Expression::ObjectExpression(obj) => self.object(obj)?,
                Expression::ArrayExpression(array) => {
                    let mut child = None;
                    for item in &array.elements {
                        let e = item.as_expression()?;
                        if e.span().contains_inclusive(self.target) {
                            child = Some(e);
                            break;
                        }
                        self.eval(Role::Element, e)?;
                    }
                    child?
                }
                Expression::ConditionalExpression(c) => {
                    if c.consequent.span().contains_inclusive(self.target) {
                        self.eval(Role::Truthy, &c.test)?;
                        &c.consequent
                    } else if c.alternate.span().contains_inclusive(self.target) {
                        self.eval(Role::Falsy, &c.test)?;
                        &c.alternate
                    } else {
                        return None;
                    }
                }
                Expression::LogicalExpression(l)
                    if l.right.span().contains_inclusive(self.target) =>
                {
                    let role = match logical(l)? {
                        Logic::And => Role::Truthy,
                        Logic::Or => Role::Falsy,
                        Logic::Nullish => Role::Nullish,
                    };
                    self.eval(role, &l.left)?;
                    &l.right
                }
                _ => return None,
            };
        }
        None
    }
}

pub(super) fn entry(
    sem: &Semantic<'_>,
    call: &CallExpression<'_>,
    boundary: u32,
) -> Option<(Entry, Option<Frame>)> {
    let f = exported(sem.nodes().program()).find(|f| f.span.contains_inclusive(call.span))?;
    let id = f.id.as_ref()?;
    if f.r#async || id.name.len() > 256 {
        return None;
    }
    stable(sem.scoping(), id)?;
    let body = f.body.as_ref()?;
    let (Statement::ReturnStatement(ret), prior) = body.statements.split_last()? else {
        return None;
    };
    let mut path = Path {
        lower: Lower::entry(sem, boundary, call.span),
        target: call.span,
        actions: Vec::new(),
    };
    for stmt in prior {
        if let Statement::FunctionDeclaration(f) = stmt {
            path.hoist(f)?;
        }
    }
    for stmt in prior {
        if !matches!(stmt, Statement::FunctionDeclaration(_)) {
            path.statement(stmt)?;
        }
    }
    path.descend(ret.argument.as_ref()?)?;
    let fragments = path
        .actions
        .iter()
        .filter(|a| matches!(a.operation, Operation::Fragment))
        .count();
    Some((
        Entry {
            export: id.name.to_string(),
            body_start: body.span.start,
            fragments,
            actions: path.actions,
        },
        path.lower.into_frame(),
    ))
}
