use super::super::super::framework;
use super::{
    AstKind, BindingIdentifier, BindingPattern, Bindings, Frame, GetSpan, Range, Semantic, Term,
    VariableDeclarationKind, bytes, stable,
};
use crate::frontend::emitted_jsx::name;
use oxc_ast::ast::{CallExpression, FormalParameters};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone)]
pub(super) enum Part {
    Field(String),
    Index(usize),
    Each,
    Numeric,
}

#[derive(Default)]
pub(super) struct Origins {
    pub(super) loaded: BTreeMap<u32, (Range, framework::Loader)>,
    pub(super) selections: BTreeSet<u32>,
    pub(super) prop_uses: BTreeMap<u32, (Range, String)>,
    pub(super) forwarded: BTreeSet<u32>,
    pub(super) linked: BTreeSet<u32>,
    pub(super) folds: BTreeMap<Range, super::iteration::Fold>,
    pub(super) columns: BTreeMap<Range, Term>,
    pub(super) copied: BTreeMap<Range, Term>,
    pub(super) assigned: BTreeMap<u32, (Range, Term)>,
    pub(super) loans: BTreeMap<u32, Vec<super::borrow::Borrow>>,
    pub(super) borrows: BTreeMap<u32, Vec<super::borrow::Borrow>>,
    pub(super) observers: BTreeSet<Range>,
    pub(super) sequences: BTreeMap<Range, Vec<Term>>,
    pub(super) receivers: BTreeMap<u32, BTreeSet<Range>>,
    pub(super) transforms: BTreeMap<Range, Vec<Term>>,
    pub(super) traversals: BTreeSet<Range>,
    pub(super) single_inputs: BTreeSet<u32>,
    pub(super) buffers: BTreeMap<Range, super::Kind>,
    pub(super) typed: BTreeMap<u32, (Range, super::Kind)>,
    pub(super) formals: BTreeMap<u32, (u32, usize, Vec<Part>)>,
    pub(super) destructured: BTreeMap<u32, (Range, u32, Vec<Part>)>,
    pub(super) initializers: BTreeMap<u32, Term>,
    pub(super) callers: BTreeMap<u32, Vec<(Range, Vec<Term>)>>,
    pub(super) aliases: BTreeMap<u32, (Range, u32)>,
}

pub(super) struct Caller<'a> {
    pub(super) path: &'a str,
    pub(super) function: u32,
    pub(super) args: &'a [Term],
    pub(super) parent: &'a Frame<'a>,
}

fn visit<'a>(
    sem: &Semantic<'a>,
    pattern: &BindingPattern<'a>,
    parts: &mut Vec<Part>,
    emit: &mut impl FnMut(u32, &[Part]),
) {
    if parts.len() > 6 {
        return;
    }
    match pattern {
        BindingPattern::BindingIdentifier(id) => {
            if let Some(slot) = stable(sem.scoping(), id) {
                emit(slot, parts);
            }
        }
        BindingPattern::ObjectPattern(o) if o.properties.len() <= 32 => {
            for prop in &o.properties {
                if let Some(key) = name(&prop.key) {
                    parts.push(Part::Field(key.to_owned()));
                    visit(sem, &prop.value, parts, emit);
                    parts.pop();
                }
            }
        }
        BindingPattern::ArrayPattern(a) if a.elements.len() <= 32 => {
            for (index, p) in a.elements.iter().enumerate() {
                if let Some(p) = p {
                    parts.push(Part::Index(index));
                    visit(sem, p, parts, emit);
                    parts.pop();
                }
            }
        }
        _ => (),
    }
}

impl Origins {
    pub(super) fn local(&mut self, sem: &Semantic<'_>, d: &oxc_ast::ast::VariableDeclarator<'_>) {
        let Some(expr) = &d.init else { return };
        if !matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return;
        }
        if let BindingPattern::BindingIdentifier(id) = &d.id {
            let Some(slot) = stable(sem.scoping(), id) else {
                return;
            };
            if let Some(src) = super::read(sem.scoping(), expr) {
                self.aliases.insert(slot, (bytes(d.span), src));
            }
            if let oxc_ast::ast::Expression::NewExpression(n) = expr.without_parentheses()
                && let Some(name) = super::operations::unbound(sem, &n.callee)
                && super::operations::typed_array(name)
            {
                self.typed.insert(
                    slot,
                    (
                        bytes(n.span),
                        if name.starts_with("Big") {
                            "bigint"
                        } else {
                            "number"
                        },
                    ),
                );
            }
            if let Some(sym) = id.symbol_id.get() {
                let mut refs = sem.scoping().get_resolved_references(sym);
                if let Some(r) = refs.next()
                    && refs.next().is_none()
                    && let AstKind::CallExpression(c) = sem.nodes().parent_kind(r.node_id())
                    && c.arguments
                        .iter()
                        .any(|arg| arg.span() == sem.nodes().kind(r.node_id()).span())
                {
                    self.single_inputs.insert(slot);
                }
            }
            return;
        }
        visit(sem, &d.id, &mut vec![], &mut |slot, parts| {
            self.destructured
                .insert(slot, (bytes(d.span), d.span.start, parts.to_vec()));
        });
        self.initializers
            .insert(d.span.start, Term::lower(sem, expr));
    }

    pub(super) fn params(&mut self, sem: &Semantic<'_>, slot: u32, params: &FormalParameters<'_>) {
        for (i, p) in params.items.iter().enumerate() {
            if p.initializer.is_none() {
                visit(sem, &p.pattern, &mut vec![], &mut |id, parts| {
                    self.formals.insert(id, (slot, i, parts.to_vec()));
                });
            }
        }
    }
}

impl Bindings {
    pub(super) fn closed_calls<'a>(
        &self,
        sem: &Semantic<'a>,
        root: &BindingIdentifier<'a>,
    ) -> Option<Vec<&'a CallExpression<'a>>> {
        let calls = self.direct_calls(sem, root.symbol_id.get()?, false)?;
        (!calls.is_empty()).then_some(calls)
    }

    pub(super) fn direct_calls<'a>(
        &self,
        sem: &Semantic<'a>,
        root: oxc_syntax::symbol::SymbolId,
        exported: bool,
    ) -> Option<Vec<&'a CallExpression<'a>>> {
        let mut pending = vec![root];
        let mut seen = BTreeSet::new();
        let mut calls = vec![];
        let scope = sem.scoping();
        let nodes = sem.nodes();
        while let Some(symbol) = pending.pop() {
            if seen.len() >= 16
                || !seen.insert(symbol)
                || !(exported && symbol == root)
                    && self
                        .effects
                        .exports
                        .contains(&scope.symbol_span(symbol).start)
            {
                return None;
            }
            for r in scope.get_resolved_references(symbol) {
                if calls.len() + pending.len() >= 32 || r.is_write() {
                    return None;
                }
                let span = nodes.kind(r.node_id()).span();
                match nodes.parent_kind(r.node_id()) {
                    AstKind::CallExpression(c)
                        if c.callee.span() == span
                            && !c.optional
                            && c.arguments.len() <= 16
                            && c.arguments.iter().all(|a| a.as_expression().is_some()) =>
                    {
                        calls.push(c);
                    }
                    AstKind::VariableDeclarator(d)
                        if d.init.as_ref()?.span() == span
                            && matches!(nodes.parent_kind(d.node_id.get()), AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) =>
                    {
                        let BindingPattern::BindingIdentifier(id) = &d.id else {
                            return None;
                        };
                        stable(scope, id)?;
                        pending.push(id.symbol_id.get()?);
                    }
                    _ => return None,
                }
            }
        }
        Some(calls)
    }

    pub(super) fn index_calls(&mut self, sem: &Semantic<'_>, id: &BindingIdentifier<'_>) {
        let slot = id.span.start;
        if !self.functions.contains_key(&slot) {
            return;
        }
        if let Some(calls) = self.closed_calls(sem, id) {
            if let Some(inputs) = calls
                .into_iter()
                .map(|c| Some((bytes(c.span), super::callbacks::actuals(sem, c)?)))
                .collect::<Option<Vec<_>>>()
            {
                self.defs.flow.callers.insert(slot, inputs);
            }
        } else {
            self.passed(sem, id);
        }
    }
}

impl Origins {
    pub(super) fn imported(
        &mut self,
        sem: &Semantic<'_>,
        d: &oxc_ast::ast::VariableDeclarator<'_>,
    ) -> Option<()> {
        let BindingPattern::ObjectPattern(pattern) = &d.id else {
            return None;
        };
        if pattern.rest.is_some()
            || pattern.properties.len() > 16
            || !matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let super::Expression::AwaitExpression(a) = d.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let spec = framework::request(&a.argument)?;
        if spec.len() > 1024 {
            return None;
        }
        for prop in &pattern.properties {
            let BindingPattern::BindingIdentifier(id) = &prop.value else {
                continue;
            };
            let Some(slot) = stable(sem.scoping(), id) else {
                continue;
            };
            if let Some(key) = name(&prop.key) {
                self.loaded.insert(
                    slot,
                    (
                        bytes(d.span),
                        framework::Loader {
                            from: framework::Request::Import(spec.clone()),
                            name: key.into(),
                        },
                    ),
                );
            }
        }
        Some(())
    }
}
