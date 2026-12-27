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
    let init = d.init.as_ref()?.without_parentheses();
    let name = empty_collection(sem, init)?;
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
    let mut returned = None;
    for (i, r) in scope
        .get_resolved_references(binding.symbol_id.get()?)
        .enumerate()
    {
        if i >= 64 {
            return None;
        }
        if let AstKind::ReturnStatement(exit) = nodes.parent_kind(r.node_id()) {
            if returned.replace(bytes(exit.span)).is_some() || !terminal(sem, d, binding, exit)? {
                return None;
            }
            continue;
        }
        let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        if !m.optional
            && matches!(
                (name, m.property.name.as_str()),
                ("Map", "size") | ("Array", "length")
            )
            && super::heap::read_only(nodes.parent_kind(m.node_id.get()), m.span)
        {
            continue;
        }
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
        match (name, m.property.name.as_str()) {
            ("Map" | "WeakMap", "set") | ("Array", "push" | "unshift") => {
                let value = match (name, call.arguments.as_slice()) {
                    ("Array", [value]) => value,
                    ("Map" | "WeakMap", [key, value]) if key.as_expression().is_some() => value,
                    _ => return None,
                };
                if !matches!(
                    nodes.parent_kind(call.node_id.get()),
                    AstKind::ExpressionStatement(_)
                ) {
                    return None;
                }
                stores.push((read(scope, value.as_expression()?)?, bytes(call.span)));
            }
            ("Map" | "WeakMap", "get") | ("Array", "at" | "pop" | "shift") => {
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
            ("Map" | "WeakMap", "has" | "delete")
            | ("Map", "clear" | "keys" | "values" | "entries") => {}
            _ => return None,
        }
    }
    let id = stores.first()?.0;
    if stores.iter().any(|(s, _)| *s != id) {
        return None;
    }
    let get = reads.into_iter().find(|(s, _)| *s == id)?.1;
    let mut evidence = vec![bytes(init.span()), get];
    evidence.extend(returned);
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

fn terminal(
    sem: &Semantic<'_>,
    d: &VariableDeclarator<'_>,
    id: &oxc_ast::ast::BindingIdentifier<'_>,
    exit: &oxc_ast::ast::ReturnStatement<'_>,
) -> Option<bool> {
    let nodes = sem.nodes();
    let body = nodes.parent_id(nodes.parent_id(d.node_id.get()));
    let AstKind::FunctionBody(block) = nodes.kind(body) else {
        return None;
    };
    if nodes.parent_id(exit.node_id.get()) != body || block.statements.last()?.span() != exit.span {
        return None;
    }
    let enclosing = |node| {
        nodes
            .ancestors(node)
            .take(48)
            .find(|a| {
                matches!(
                    a.kind(),
                    AstKind::FunctionBody(_)
                        | AstKind::Class(_)
                        | AstKind::Function(_)
                        | AstKind::ArrowFunctionExpression(_)
                )
            })
            .map(oxc_semantic::AstNode::id)
    };
    let scope = sem.scoping();
    let mut budget = 64usize;
    for r in scope.get_resolved_references(id.symbol_id.get()?) {
        budget = budget.checked_sub(1)?;
        let owner = enclosing(r.node_id())?;
        if owner == body {
            continue;
        }
        let AstKind::Function(f) = nodes.parent_kind(owner) else {
            return None;
        };
        if !matches!(nodes.kind(owner), AstKind::FunctionBody(_))
            || nodes.parent_id(f.node_id.get()) != body
            || f.r#async
            || f.generator
            || !f.is_declaration()
        {
            return None;
        }
        let name = f.id.as_ref()?;
        stable(scope, name)?;
        for usage in scope.get_resolved_references(name.symbol_id.get()?) {
            budget = budget.checked_sub(1)?;
            let AstKind::CallExpression(c) = nodes.parent_kind(usage.node_id()) else {
                return None;
            };
            let caller = enclosing(usage.node_id())?;
            if c.callee.span() != nodes.kind(usage.node_id()).span()
                || caller != body && caller != owner
            {
                return None;
            }
        }
    }
    Some(true)
}

fn empty_collection(sem: &Semantic<'_>, init: &Expression<'_>) -> Option<&'static str> {
    match init {
        Expression::NewExpression(n) if n.arguments.is_empty() => {
            match super::operations::unbound(sem, &n.callee)? {
                "Map" => Some("Map"),
                "WeakMap" => Some("WeakMap"),
                _ => None,
            }
        }
        Expression::ArrayExpression(a) if a.elements.is_empty() => Some("Array"),
        _ => None,
    }
}
