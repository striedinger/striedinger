use super::{Bytes, Site, exported, imported, initialize::Named, range, stable};
use oxc_ast::{AstKind, ast::Expression};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Kind {
    Local,
    Import,
    ModuleFunction,
}

pub(super) struct Read {
    pub(super) slot: Bytes,
    pub(super) import: Option<Named>,
    declaration: Span,
    kind: Kind,
}

impl Read {
    pub(super) fn resolve(sem: &Semantic<'_>, expr: &Expression<'_>, body: Span) -> Option<Self> {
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

pub(super) struct Frame {
    pub(super) function: Span,
    pub(super) reads: Vec<Read>,
}

impl Frame {
    pub(super) fn new(sem: &Semantic<'_>, target: Span) -> Option<Self> {
        let f = exported(sem.nodes().program()).find(|f| f.span.contains_inclusive(target))?;
        stable(sem.scoping(), f.id.as_ref()?)?;
        Some(Self {
            function: f.span,
            reads: Vec::new(),
        })
    }

    pub(super) fn record(&mut self, sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<()> {
        self.reads.push(Read::resolve(sem, expr, self.function)?);
        Some(())
    }
}

#[derive(Serialize)]
struct Pair {
    kind: Kind,
    slots: [Bytes; 2],
    declarations: [Bytes; 2],
}

#[derive(Serialize)]
pub(super) struct Mapping {
    functions: [Bytes; 2],
    pairs: Vec<Pair>,
}

impl Mapping {
    pub(super) fn between(sources: [&str; 2], a: &Site, b: &Site) -> Option<Self> {
        let (x, y) = (a.frame.as_ref()?, b.frame.as_ref()?);
        if x.function.source_text(sources[0]) != y.function.source_text(sources[1])
            || a.call[0] - x.function.start != b.call[0] - y.function.start
            || x.reads.len() != y.reads.len()
            || x.reads.is_empty()
        {
            return None;
        }
        let mut pairs: Vec<Pair> = Vec::new();
        for (l, r) in x.reads.iter().zip(&y.reads) {
            if l.kind != r.kind
                || l.declaration.source_text(sources[0]) != r.declaration.source_text(sources[1])
                || l.slot[0] - l.declaration.start != r.slot[0] - r.declaration.start
                || l.slot[1] - l.declaration.start != r.slot[1] - r.declaration.start
                || (l.kind == Kind::Local
                    && l.slot[0] - x.function.start != r.slot[0] - y.function.start)
            {
                return None;
            }
            if let Some(prev) = pairs
                .iter()
                .find(|p| p.slots[0] == l.slot || p.slots[1] == r.slot)
            {
                if prev.slots != [l.slot, r.slot] {
                    return None;
                }
                continue;
            }
            pairs.push(Pair {
                kind: l.kind,
                slots: [l.slot, r.slot],
                declarations: [range(l.declaration), range(r.declaration)],
            });
        }
        Some(Self {
            functions: [range(x.function), range(y.function)],
            pairs,
        })
    }
}
