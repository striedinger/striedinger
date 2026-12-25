use super::{
    AstKind, BindingPattern, Bindings, Expression, GetSpan, Range, Semantic, Source,
    VariableDeclarationKind, bytes, read, stable,
};
use oxc_ast::ast::VariableDeclarator;

fn cache(
    sem: &Semantic<'_>,
    d: &VariableDeclarator<'_>,
    exports: &std::collections::BTreeSet<u32>,
) -> Option<(u32, Vec<Range>)> {
    let Expression::NewExpression(n) = d.init.as_ref()?.without_parentheses() else {
        return None;
    };
    let name = super::operations::unbound(sem, &n.callee)?;
    if !n.arguments.is_empty() || !matches!(name, "Map" | "WeakMap") {
        return None;
    }
    let nodes = sem.nodes();
    if !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
    {
        return None;
    }
    let BindingPattern::BindingIdentifier(binding) = &d.id else {
        return None;
    };
    let scope = sem.scoping();
    let slot = stable(scope, binding)?;
    if exports.contains(&slot) {
        return None;
    }
    let mut stores = vec![];
    let mut reads = vec![];
    for (i, r) in scope
        .get_resolved_references(binding.symbol_id.get()?)
        .enumerate()
    {
        if i >= 64 {
            return None;
        }
        let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        let AstKind::CallExpression(call) = nodes.parent_kind(m.node_id.get()) else {
            return None;
        };
        if m.optional
            || call.optional
            || call.callee.span() != m.span
            || read(scope, &m.object) != Some(slot)
        {
            return None;
        }
        match m.property.name.as_str() {
            "set" => {
                let [key, value] = call.arguments.as_slice() else {
                    return None;
                };
                key.as_expression()?;
                if !matches!(
                    nodes.parent_kind(call.node_id.get()),
                    AstKind::ExpressionStatement(_)
                ) {
                    return None;
                }
                stores.push((read(scope, value.as_expression()?)?, bytes(call.span)));
            }
            "get" => {
                if let AstKind::VariableDeclarator(v) = nodes.parent_kind(call.node_id.get())
                    && v.init.as_ref()?.span() == call.span
                    && let BindingPattern::BindingIdentifier(id) = &v.id
                    && matches!(nodes.parent_kind(v.node_id.get()),AstKind::VariableDeclaration(decl) if decl.kind==VariableDeclarationKind::Let)
                {
                    let symbol = id.symbol_id.get()?;
                    if scope.symbol_redeclarations(symbol).is_empty()
                        && scope.symbol_span(symbol) == id.span
                    {
                        reads.push((id.span.start, bytes(call.span)));
                    }
                }
            }
            "has" | "delete" => {}
            "clear" if name == "Map" => {}
            _ => return None,
        }
    }
    let id = stores.first()?.0;
    if stores.iter().any(|(s, _)| *s != id) {
        return None;
    }
    let get = reads.into_iter().find(|(s, _)| *s == id)?.1;
    let mut evidence = vec![bytes(n.span), get];
    evidence.extend(stores.into_iter().map(|(_, span)| span));
    Some((id, evidence))
}

impl Bindings {
    pub(super) fn cache(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) {
        if self
            .profile
            .is_some_and(|p| p.standard_globals && p.standard_collections)
            && let Some((id, evidence)) = cache(sem, d, &self.effects.exports)
        {
            self.defs.caches.insert(id, evidence);
        }
    }

    pub(in super::super) fn cache_sources(&self, path: &str, slot: u32) -> Option<Vec<Source>> {
        let ranges = self.defs.caches.get(&slot)?;
        Some(
            ranges
                .iter()
                .enumerate()
                .map(|(i, span)| Source {
                    module: path.to_owned(),
                    span: *span,
                    rule: if i == 0 { "global" } else { "collection" },
                    domain: None,
                })
                .collect(),
        )
    }
}
