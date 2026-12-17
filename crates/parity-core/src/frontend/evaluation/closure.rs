use super::{Context, Lower, range};
use crate::{
    evaluation::{Bytes, Closure, Expr},
    frontend::emitted_jsx::stable,
    sha256,
};
use oxc_ast::ast::{BindingPattern, Expression, Function, Statement};
use oxc_span::Span;

pub(super) struct Procedure {
    pub(super) span: Span,
    pub(super) parameters: Vec<Bytes>,
    captures: Vec<Bytes>,
}

impl Procedure {
    pub(super) fn capture(&mut self, slot: Bytes) -> Option<usize> {
        let i = if let Some(i) = self.captures.iter().position(|s| *s == slot) {
            i
        } else {
            let i = self.captures.len();
            if i >= 16 {
                return None;
            }
            self.captures.push(slot);
            i
        };
        Some(self.parameters.len() + i)
    }
}

impl Lower<'_> {
    pub(super) fn closure(&mut self, f: &Function<'_>, key: &str, depth: usize) -> Option<Expr> {
        self.enter(depth)?;
        if !matches!(self.context, Context::Caller(_))
            || self.procedure.is_some()
            || f.r#async
            || f.generator
            || f.params.rest.is_some()
            || f.params.items.len() > 8
            || f.span.size() > 4096
        {
            return None;
        }
        let name = f.id.as_ref().map_or(key, |id| id.name.as_str());
        if name.len() > 256 {
            return None;
        }
        let mut parameters = Vec::with_capacity(f.params.items.len());
        for param in &f.params.items {
            let BindingPattern::BindingIdentifier(id) = &param.pattern else {
                return None;
            };
            if param.initializer.is_some() || !param.decorators.is_empty() {
                return None;
            }
            stable(self.sem.scoping(), id)?;
            parameters.push(range(id.span));
        }
        let block = f.body.as_ref()?;
        if !block.directives.is_empty() {
            return None;
        }
        let (value, returns) = match block.statements.as_slice() {
            [Statement::ReturnStatement(r)] => (r.argument.as_ref()?, true),
            [Statement::ExpressionStatement(e)] => (&e.expression, false),
            _ => return None,
        };
        let (value, returns) = match value.without_parentheses() {
            Expression::UnaryExpression(u) if u.operator.as_str() == "void" => (&u.argument, false),
            _ => (value, returns),
        };
        self.procedure = Some(Procedure {
            span: f.span,
            parameters,
            captures: vec![],
        });
        let body = self.expr(value, depth + 1);
        let proc = self.procedure.take()?;
        let body = body?;
        let code_sha256 = sha256(f.span.source_text(self.sem.source_text()).as_bytes());
        Some(Expr::Closure(Box::new(Closure {
            name: name.to_owned(),
            arity: proc.parameters.len(),
            code_sha256,
            captures: proc.captures,
            returns,
            body,
        })))
    }
}
