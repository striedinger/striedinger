use super::{Context, Lower, range};
use crate::{
    evaluation::{Allocation, Bytes, Closure, Expr},
    frontend::emitted_jsx::stable,
    sha256,
};
use oxc_ast::AstKind;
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
        if f.id.is_some()
            && (f.r#async
                || !matches!(
                    block.statements.as_slice(),
                    [Statement::ExpressionStatement(_) | Statement::ReturnStatement(_)]
                )
                || self.sem.nodes().iter().any(|n| match n.kind() {
                    AstKind::Function(inner) => {
                        inner.span != f.span && f.span.contains_inclusive(inner.span)
                    }
                    AstKind::ChainExpression(c) => f.span.contains_inclusive(c.span),
                    _ => false,
                }))
        {
            return self.allocate(f, name, f.span, false);
        }
        if f.r#async {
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

impl Lower<'_> {
    pub(super) fn method(
        &mut self,
        f: &Function<'_>,
        name: &str,
        span: Span,
        depth: usize,
    ) -> Option<Expr> {
        self.enter(depth)?;
        if self.procedure.is_some()
            || f.generator
            || span.size() > 4096
            || f.params.rest.is_some()
            || !f.params.items.is_empty()
        {
            return None;
        }
        self.allocate(f, name, span, true)
    }

    fn allocate(
        &mut self,
        f: &Function<'_>,
        name: &str,
        source: Span,
        method: bool,
    ) -> Option<Expr> {
        let Context::Caller(frame) = &mut self.context else {
            return None;
        };
        let scope = self.sem.scoping();
        let mut captures = Vec::new();
        let mut globals = Vec::new();
        for node in self.sem.nodes().iter() {
            if matches!(node.kind(),AstKind::Super(s) if f.span.contains_inclusive(s.span)) {
                return None;
            }
            let AstKind::IdentifierReference(id) = node.kind() else {
                continue;
            };
            if !f.span.contains_inclusive(id.span) {
                continue;
            }
            if id.name == "arguments" || id.name.len() > 256 {
                return None;
            }
            let reference = scope.get_reference(id.reference_id.get()?);
            if let Some(sym) = reference.symbol_id() {
                let span = scope.symbol_span(sym);
                if f.span.contains_inclusive(span) || captures.contains(&range(span)) {
                    continue;
                }
                if span.end > self.boundary
                    || !scope.symbol_redeclarations(sym).is_empty()
                    || scope
                        .get_resolved_references(sym)
                        .any(oxc_semantic::Reference::is_write)
                {
                    return None;
                }
                if let Some(path) = frame
                    && path.record(self.sem, id).is_none()
                {
                    *frame = None;
                }
                captures.push(range(span));
            } else {
                if reference.is_write() {
                    return None;
                }
                if !globals.iter().any(|s| s == id.name.as_str()) {
                    globals.push(id.name.to_string());
                }
            }
            if captures.len() + globals.len() > 16 {
                return None;
            }
        }
        Some(Expr::Allocation(Box::new(Allocation {
            name: name.to_owned(),
            method,
            code_sha256: sha256(source.source_text(self.sem.source_text()).as_bytes()),
            arity: f.params.items.len(),
            asynchronous: f.r#async,
            captures,
            globals,
        })))
    }
}
