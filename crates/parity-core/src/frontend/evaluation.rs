mod closure;
use closure::Procedure;
mod operations;
mod reads;
mod shape;
use super::{
    continuations::range,
    emitted_jsx::{imported, name},
};
use crate::evaluation::{Config, Expr, Logic, Named, Part};
use oxc_ast::AstKind;
use oxc_ast::ast::{
    CallExpression, Expression, LogicalExpression, ObjectExpression, ObjectPropertyKind,
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
pub(super) use reads::{Frame, Kind};
pub(super) use shape::Shape;

pub(super) fn logical(l: &LogicalExpression<'_>) -> Option<Logic> {
    match l.operator.as_str() {
        "&&" => Some(Logic::And),
        "||" => Some(Logic::Or),
        "??" => Some(Logic::Nullish),
        _ => None,
    }
}

pub(super) fn direct(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<Named> {
    if call.optional || call.arguments.len() > 8 {
        return None;
    }
    Named::new(imported(sem, &call.callee)?)
}

enum Context {
    Caller(Option<Frame>),
    Module,
    Closed,
}

pub(super) struct Lower<'a> {
    pub(super) sem: &'a Semantic<'a>,
    pub(super) boundary: u32,
    remaining: usize,
    context: Context,
    procedure: Option<Procedure>,
}

pub(super) fn config(
    sem: &Semantic<'_>,
    obj: &ObjectExpression<'_>,
    frame: Option<Frame>,
) -> Option<(Config, Option<Frame>)> {
    let mut lower = Lower {
        procedure: None,
        context: Context::Caller(frame),
        sem,
        boundary: obj.span.start,
        remaining: 256,
    };
    let plan = lower.object(obj, 0)?;
    let Context::Caller(frame) = lower.context else {
        return None;
    };
    Some((plan, frame))
}

impl<'a> Lower<'a> {
    pub(super) fn entry(sem: &'a Semantic<'a>, boundary: u32, target: oxc_span::Span) -> Self {
        Self {
            sem,
            boundary,
            remaining: 128,
            procedure: None,
            context: Context::Caller(Frame::new(sem, target)),
        }
    }

    pub(super) fn into_frame(self) -> Option<Frame> {
        match self.context {
            Context::Caller(frame) => frame,
            _ => None,
        }
    }

    fn read(&mut self, id: &oxc_ast::ast::IdentifierReference<'_>) -> Option<Expr> {
        let scope = self.sem.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id();
        if let Some(proc) = &self.procedure {
            if id.name == "arguments" {
                return None;
            }
            let span = scope.symbol_span(symbol?);
            if proc.span.contains_inclusive(span) {
                return proc
                    .parameters
                    .iter()
                    .position(|p| *p == range(span))
                    .map(Expr::Local);
            }
        }
        match &mut self.context {
            Context::Closed => return None,
            Context::Caller(frame) => {
                if symbol.is_none() && id.name == "Math" {
                    return Some(Expr::GlobalMath {});
                }
                if symbol.is_none() && id.name == "Boolean" {
                    return Some(Expr::GlobalBoolean {});
                }
                if symbol.is_none() && id.name == "undefined" {
                    return Some(Expr::GlobalUndefined {});
                }
                if let Some(f) = frame
                    && f.record(self.sem, id).is_none()
                {
                    *frame = None;
                }
            }
            Context::Module => {
                if id.name == "undefined" {
                    return symbol.is_none().then_some(Expr::GlobalUndefined {});
                }
                let sym = symbol?;
                if scope.symbol_scope_id(sym) != scope.root_scope_id()
                    || !matches!(
                        self.sem.symbol_declaration(sym).kind(),
                        AstKind::ImportSpecifier(_) | AstKind::VariableDeclarator(_)
                    )
                {
                    return None;
                }
            }
        }
        let symbol = symbol?;
        let span = scope.symbol_span(symbol);
        if span.end > self.boundary || !scope.symbol_redeclarations(symbol).is_empty() {
            return None;
        }
        if scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
        {
            let Context::Caller(frame) = &mut self.context else {
                return None;
            };
            let declaration = self.sem.symbol_declaration(symbol);
            if self.procedure.is_some()
                || !matches!(self.sem.nodes().parent_kind(declaration.id()),AstKind::VariableDeclaration(d)
                if d.kind==oxc_ast::ast::VariableDeclarationKind::Let)
            {
                return None;
            }
            *frame = None;
        }
        let slot = range(span);
        match &mut self.procedure {
            None => Some(Expr::Read(slot)),
            Some(proc) => proc.capture(slot).map(Expr::Local),
        }
    }

    fn enter(&mut self, depth: usize) -> Option<()> {
        self.remaining = self.remaining.checked_sub(1)?;
        (depth <= 24).then_some(())
    }

    pub(super) fn expr(&mut self, expr: &Expression<'_>, depth: usize) -> Option<Expr> {
        self.enter(depth)?;
        let expr = expr.without_parentheses();
        let d = depth + 1;
        match expr {
            Expression::Identifier(id) => self.read(id),
            Expression::StringLiteral(_)
            | Expression::BooleanLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::NullLiteral(_) => {
                let raw = expr.span().source_text(self.sem.source_text());
                if raw.len() > 256 {
                    if !matches!(self.context, Context::Caller(_)) || raw.len() > 1024 {
                        return None;
                    }
                    self.remaining = self.remaining.checked_sub((raw.len() - 1) / 256)?;
                }
                Some(Expr::Literal(raw.to_owned()))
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
                    return self.extension(expr, d);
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
                Shape::nested(obj)?;
                Some(Expr::Object(self.object(obj, d)?))
            }
            Expression::LogicalExpression(l) => Some(Expr::Logical {
                op: logical(l)?,
                left: Box::new(self.expr(&l.left, d)?),
                right: Box::new(self.expr(&l.right, d)?),
            }),
            Expression::ArrayExpression(a) if a.elements.len() <= 32 => {
                let items = a
                    .elements
                    .iter()
                    .map(|e| self.expr(e.as_expression()?, d))
                    .collect::<Option<_>>()?;
                Some(Expr::Array(items))
            }
            Expression::CallExpression(call) => self.call(call, d),
            _ => self.extension(expr, d),
        }
    }

    fn object(&mut self, obj: &ObjectExpression<'_>, depth: usize) -> Option<Config> {
        self.enter(depth)?;
        let mut parts = Vec::new();
        for item in &obj.properties {
            match item {
                ObjectPropertyKind::ObjectProperty(p) => {
                    let key = name(&p.key)?;
                    let value = match p.value.without_parentheses() {
                        Expression::FunctionExpression(f) => self.closure(f, key, depth + 1)?,
                        _ => self.expr(&p.value, depth + 1)?,
                    };
                    parts.push(Part::Field {
                        key: key.to_owned(),
                        value,
                    });
                }
                ObjectPropertyKind::SpreadProperty(p) => {
                    parts.extend(self.spread(&p.argument, depth + 1)?);
                }
                ObjectPropertyKind::MethodProperty(m) => {
                    if depth == 0 || m.kind != oxc_ast::ast::ObjectMethodKind::Method {
                        return None;
                    }
                    let key = name(&m.key)?;
                    parts.push(Part::Field {
                        key: key.to_owned(),
                        value: self.method(&m.value, key, m.span, depth + 1)?,
                    });
                }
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
        procedure: None,
        context: Context::Closed,
    };
    let expr = lower.expr(value, 0)?;
    literal_tree(&expr).then_some(expr)
}

pub(super) fn module(sem: &Semantic<'_>, value: &Expression<'_>) -> Option<Expr> {
    Lower {
        sem,
        boundary: u32::MAX,
        remaining: 96,
        procedure: None,
        context: Context::Module,
    }
    .expr(value, 0)
}
