use super::{Named, imported, range};
use crate::{
    evaluation::Bytes,
    frontend::emitted_jsx::{exported, stable},
};
use oxc_ast::{AstKind, ast::Expression};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(in crate::frontend) enum Kind {
    Local,
    Import,
    ModuleFunction,
}

pub(in crate::frontend) struct Read {
    pub(in crate::frontend) slot: Bytes,
    pub(in crate::frontend) import: Option<Named>,
    pub(in crate::frontend) declaration: Span,
    pub(in crate::frontend) kind: Kind,
}

impl Read {
    pub(in crate::frontend) fn resolve(
        sem: &Semantic<'_>,
        expr: &Expression<'_>,
        body: Span,
    ) -> Option<Self> {
        let Expression::Identifier(id) = expr else {
            return None;
        };
        let scope = sem.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        let span = scope.symbol_span(symbol);
        let node = sem.symbol_declaration(symbol);
        let mut import = None;
        let (kind, declaration) = if body.contains_inclusive(span) {
            (Kind::Local, node.kind().span())
        } else {
            if scope.symbol_scope_id(symbol) != scope.root_scope_id() {
                return None;
            }
            match node.kind() {
                AstKind::ImportSpecifier(_) => {
                    import = Named::new(imported(sem, expr)?);
                    (Kind::Import, sem.nodes().parent_kind(node.id()).span())
                }
                AstKind::Function(f) if f.id.as_ref()?.symbol_id.get() == Some(symbol) => {
                    (Kind::ModuleFunction, f.span)
                }
                _ => return None,
            }
        };
        declaration.contains_inclusive(span).then_some(Self {
            slot: range(span),
            import,
            declaration,
            kind,
        })
    }
}

pub(in crate::frontend) struct Frame {
    pub(in crate::frontend) function: Span,
    pub(in crate::frontend) reads: Vec<Read>,
}

impl Frame {
    pub(in crate::frontend) fn new(sem: &Semantic<'_>, target: Span) -> Option<Self> {
        let f = exported(sem.nodes().program()).find(|f| f.span.contains_inclusive(target))?;
        stable(sem.scoping(), f.id.as_ref()?)?;
        Some(Self {
            function: f.span,
            reads: Vec::new(),
        })
    }

    pub(in crate::frontend) fn record(
        &mut self,
        sem: &Semantic<'_>,
        expr: &Expression<'_>,
    ) -> Option<()> {
        self.reads.push(Read::resolve(sem, expr, self.function)?);
        Some(())
    }
}
