use super::super::Bindings;
use super::{Index, Range, Sites, bytes, mapped, stable, state};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, VariableDeclarationKind},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

pub(super) struct Dense {
    pub span: Range,
    pub kind: &'static str,
    pub length: usize,
}

fn dense(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<Dense> {
    let Expression::ArrayExpression(a) = expr.without_parentheses() else {
        return None;
    };
    if !(1..=64).contains(&a.elements.len()) {
        return None;
    }
    let mut kind = None;
    for item in &a.elements {
        let ty = state::known_kind(sem, item.as_expression()?)?;
        if !matches!(
            ty,
            "string" | "number" | "bigint" | "boolean" | "null" | "undefined"
        ) || kind.is_some_and(|k| k != ty)
        {
            return None;
        }
        kind = Some(ty);
    }
    Some(Dense {
        span: bytes(a.span),
        kind: kind?,
        length: a.elements.len(),
    })
}

impl super::Effects {
    pub(in super::super) fn element(&self, id: u32) -> Option<(Range, &'static str)> {
        self.dense.get(&id).map(|d| (d.span, d.kind))
    }
}

pub(in super::super) fn literal_element(
    sem: &Semantic<'_>,
    e: &Expression<'_>,
) -> Option<&'static str> {
    dense(sem, e).map(|d| d.kind)
}

pub(in super::super) fn iterates(method: &str) -> bool {
    matches!(
        method,
        "map"
            | "filter"
            | "every"
            | "some"
            | "find"
            | "findIndex"
            | "forEach"
            | "flatMap"
            | "findLast"
            | "findLastIndex"
    )
}

impl Bindings {
    pub(in super::super) fn observer(
        &self,
        sem: &Semantic<'_>,
        node: oxc_syntax::node::NodeId,
    ) -> bool {
        let nodes = sem.nodes();
        if let AstKind::ForOfStatement(f) = nodes.parent_kind(node)
            && !f.r#await
            && f.right.span() == nodes.kind(node).span()
        {
            return true;
        }
        let AstKind::StaticMemberExpression(m) = nodes.parent_kind(node) else {
            return false;
        };
        if m.optional || m.object.span() != nodes.kind(node).span() {
            return false;
        }
        let AstKind::CallExpression(call) = nodes.parent_kind(m.node_id.get()) else {
            return false;
        };
        if call.callee.span() != m.span || call.optional {
            return false;
        }
        match m.property.name.as_str() {
            "includes" | "indexOf" | "lastIndexOf" | "join" => true,
            method if iterates(method) => {
                matches!(call.arguments.as_slice(),[arg] if arg.as_expression().and_then(|e|mapped::params(e,&self.effects)).is_some())
            }
            _ => false,
        }
    }

    pub(in crate::frontend::application_graph::boundaries::calls) fn collection_uses(
        &mut self,
        sem: &Semantic<'_>,
    ) {
        if !self.effects.closed {
            return;
        }
        let scope = sem.scoping();
        for sym in scope.symbol_ids() {
            let slot = scope.symbol_span(sym).start;
            let import = self.imports.contains_key(&slot);
            if !import && !scope.symbol_flags(sym).is_const_variable() {
                continue;
            }
            let safe = !self.effects.dynamic
                && scope
                    .get_resolved_references(sym)
                    .enumerate()
                    .all(|(i, r)| i < 64 && self.observer(sem, r.node_id()));
            if import {
                if !safe {
                    self.effects.unsafe_imports.insert(slot);
                }
            } else if safe
                && let AstKind::VariableDeclarator(d) = sem.symbol_declaration(sym).kind()
                && let BindingPattern::BindingIdentifier(id) = &d.id
                && stable(scope, id) == Some(slot)
                && matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(decl) if decl.kind==VariableDeclarationKind::Const)
                && let Some(array) = d.init.as_ref().and_then(|expr| dense(sem, expr))
            {
                self.effects.dense.insert(slot, array);
            }
        }
    }
}

impl Sites {
    pub(in crate::frontend::application_graph::boundaries) fn connect_arrays(
        &mut self,
        index: &Index,
        budget: &mut usize,
    ) -> Result<(), String> {
        let opaque = self.opaque_modules(index, |m, spec, provider| {
            m.effects.only_functions(spec, provider)
        });
        self.connect_receivers(index, budget, &opaque)?;
        self.link_literals(index, budget)?;
        let mut invalid = std::collections::BTreeSet::new();
        for (path, m) in &self.modules {
            let exported = m
                .exports
                .values()
                .filter(|_| opaque.contains(path.as_str()));
            for &slot in m.effects.unsafe_imports.iter().chain(exported) {
                if m.effects.dense.contains_key(&slot) {
                    invalid.insert((path.clone(), slot));
                } else if let Some((provider, id)) = self.locate(path, slot, index, budget)?
                    && self.modules[provider].effects.dense.contains_key(&id)
                {
                    invalid.insert((provider.to_owned(), id));
                }
            }
        }
        for (path, slot) in invalid {
            self.modules
                .get_mut(&path)
                .ok_or("missing array provider")?
                .effects
                .dense
                .remove(&slot);
        }
        Ok(())
    }
}
