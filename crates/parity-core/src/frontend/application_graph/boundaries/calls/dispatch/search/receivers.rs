use super::super::super::Bindings;
use super::super::{Index, Input, Sites, bytes, stable};
use super::rows::{self, Origin, Rows};
use oxc_ast::{
    AstKind,
    ast::{ArrayExpressionElement, BindingPattern, Expression, VariableDeclarationKind},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use oxc_syntax::node::NodeId;
use std::collections::BTreeSet;

impl Bindings {
    fn observes_array(&self, sem: &Semantic<'_>, node: NodeId) -> bool {
        let nodes = sem.nodes();
        let span = nodes.kind(node).span();
        match nodes.parent_kind(node) {
            AstKind::ComputedMemberExpression(m) if m.object.span() == span => {
                let numeric = match m.expression.without_parentheses() {
                    Expression::NumericLiteral(_) => true,
                    Expression::CallExpression(call) if self.effects.globals => matches!(
                        call.callee.without_parentheses(),Expression::Identifier(id) if id.name=="Number" && id.reference_id.get().is_some_and(|r|sem.scoping().get_reference(r).symbol_id().is_none())
                    ),
                    _ => false,
                };
                numeric
                    && matches!(
                        nodes.parent_kind(m.node_id.get()),
                        AstKind::LogicalExpression(_)
                    )
            }
            AstKind::SpreadElement(s) => matches!(
                nodes.parent_kind(s.node_id.get()),
                AstKind::ArrayExpression(_)
            ),
            AstKind::VariableDeclarator(v) => {
                matches!(v.id, BindingPattern::ArrayPattern(_))
                    && v.init.as_ref().is_some_and(|e| e.span() == span)
            }
            _ => self.observer(sem, node),
        }
    }

    fn row_binding(&mut self, sem: &Semantic<'_>, slot: u32, kind: AstKind<'_>) {
        let effects = &mut self.effects;
        if effects.dynamic {
            return;
        }
        match kind {
            AstKind::Function(f)
                if f.is_declaration()
                    && !f.generator
                    && !f.r#async
                    && self.functions.contains_key(&slot) =>
            {
                if let Some(rows) = f
                    .body
                    .as_deref()
                    .and_then(super::super::super::returned)
                    .and_then(|e| Rows::lower(sem, e, effects))
                    .or_else(|| rows::appended(sem, f, effects))
                {
                    effects.search.builders.insert(slot, rows);
                }
            }
            AstKind::VariableDeclarator(d) if matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(decl) if decl.kind==VariableDeclarationKind::Const) =>
            {
                let BindingPattern::BindingIdentifier(id) = &d.id else {
                    return;
                };
                let Some(expr) = &d.init else { return };
                if stable(sem.scoping(), id) != Some(slot) {
                    return;
                }
                if let Expression::ArrayExpression(a) = expr.without_parentheses()
                    && !a
                        .elements
                        .iter()
                        .any(|v| matches!(v, ArrayExpressionElement::Elision(_)))
                {
                    effects.search.arrays.insert(slot, bytes(a.span));
                }
                if !effects.exports.contains(&slot)
                    && let Some(origin) = Origin::lower(sem, expr, effects)
                    && !matches!(origin, Origin::Local(_))
                    && let Some(shared) = rows::shared(sem, id, origin, effects)
                {
                    effects.search.shared.insert(slot, shared);
                }
            }
            _ => (),
        }
    }

    pub(in crate::frontend::application_graph::boundaries::calls) fn search_rows(
        &mut self,
        sem: &Semantic<'_>,
    ) {
        if !self.effects.closed || !self.effects.collections {
            return;
        }
        let scope = sem.scoping();
        for sym in scope.symbol_ids() {
            let slot = scope.symbol_span(sym).start;
            let kind = sem.symbol_declaration(sym).kind();
            self.row_binding(sem, slot, kind);
            let formal = self.effects.formals.get(&slot);
            let imported = self.imports.contains_key(&slot);
            let state = matches!(kind,AstKind::VariableDeclarator(d) if matches!(d.id,BindingPattern::ArrayPattern(_)));
            if formal.is_none()
                && !imported
                && !state
                && !self.effects.search.arrays.contains_key(&slot)
            {
                continue;
            }
            let mut sends = vec![];
            let safe = !self.effects.dynamic
                && scope
                    .get_resolved_references(sym)
                    .enumerate()
                    .all(|(i, r)| {
                        if i >= 64 {
                            return false;
                        }
                        if self.observes_array(sem, r.node_id()) {
                            return true;
                        }
                        let span = bytes(sem.nodes().kind(r.node_id()).span());
                        let Some(dest) = self.effects.search.destinations.get(&span) else {
                            return false;
                        };
                        sends.push(dest.clone());
                        true
                    });
            let registry = &mut self.effects.search;
            if let Some(key) = formal {
                if safe && sends.is_empty() {
                    registry.readers.insert(key.clone());
                }
                if safe
                    && sends.len() == 1
                    && scope.get_resolved_references(sym).take(2).count() == 1
                {
                    registry.forwards.insert(slot);
                }
            } else if imported || registry.arrays.contains_key(&slot) {
                if !safe || !sends.is_empty() {
                    registry.dependencies.insert(slot, safe.then_some(sends));
                }
            } else if state && safe && sends.is_empty() {
                registry.states.insert(slot);
            }
        }
    }
}

impl Sites {
    fn readers(
        &self,
        path: &str,
        targets: &[(u32, Input)],
        index: &Index,
        budget: &mut usize,
    ) -> Result<bool, String> {
        for (slot, input) in targets {
            let Some((provider, id)) = self.locate(path, *slot, index, budget)? else {
                return Ok(false);
            };
            let m = &self.modules[provider];
            let Some((decl, _)) = m.functions.get(&id) else {
                return Ok(false);
            };
            if !m.effects.search.readers.contains(&(*decl, input.clone())) {
                return Ok(false);
            }
        }
        Ok(true)
    }

    pub(in super::super) fn connect_receivers(
        &mut self,
        index: &Index,
        budget: &mut usize,
        opaque: &BTreeSet<&str>,
    ) -> Result<(), String> {
        let mut invalid = BTreeSet::new();
        for (path, m) in &self.modules {
            let registry = &m.effects.search;
            let exposed = m
                .exports
                .values()
                .filter(|_| opaque.contains(path.as_str()))
                .map(|&slot| (slot, None));
            let dependencies = registry
                .dependencies
                .iter()
                .map(|(&slot, sends)| (slot, sends.as_deref()));
            for (slot, sends) in dependencies.chain(exposed) {
                let (owner, id) = if registry.arrays.contains_key(&slot) {
                    (path.as_str(), slot)
                } else if let Some((owner, id)) = self.locate(path, slot, index, budget)?
                    && self.modules[owner].effects.search.arrays.contains_key(&id)
                {
                    (owner, id)
                } else {
                    continue;
                };
                if let Some(targets) = sends
                    && self.readers(path, targets, index, budget)?
                {
                    continue;
                }
                invalid.insert((owner.to_owned(), id));
            }
        }
        for (path, id) in invalid {
            self.modules
                .get_mut(&path)
                .ok_or("missing receiver module")?
                .effects
                .search
                .arrays
                .remove(&id);
        }
        Ok(())
    }
}
