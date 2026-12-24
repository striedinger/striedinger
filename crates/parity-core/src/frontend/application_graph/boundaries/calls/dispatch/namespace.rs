use super::super::Bindings;
use super::{BTreeSet, Effects, name};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, ImportExpression},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

fn selected<'a>(
    sem: &Semantic<'a>,
    import: &'a ImportExpression<'a>,
    effects: &Effects,
) -> Option<&'a str> {
    if import.phase.is_some() || import.options.is_some() || effects.dynamic {
        return None;
    }
    let nodes = sem.nodes();
    match nodes.parent_kind(import.node_id.get()) {
        AstKind::AwaitExpression(a) => {
            let mut parent = nodes.parent_kind(a.node_id.get());
            if let AstKind::ParenthesizedExpression(p) = parent {
                parent = nodes.parent_kind(p.node_id.get());
            }
            let AstKind::StaticMemberExpression(m) = parent else {
                return None;
            };
            if m.optional
                || !matches!(
                    nodes.parent_kind(m.node_id.get()),
                    AstKind::ReturnStatement(_)
                )
            {
                return None;
            }
            Some(m.property.name.as_str())
        }
        AstKind::StaticMemberExpression(m) if !m.optional && m.property.name == "then" => {
            let AstKind::CallExpression(call) = nodes.parent_kind(m.node_id.get()) else {
                return None;
            };
            if call.optional || call.callee.span() != m.span {
                return None;
            }
            let [arg] = call.arguments.as_slice() else {
                return None;
            };
            let callback = arg.as_expression()?.without_parentheses();
            let params = super::callback::callback_params(sem, callback)?;
            if effects
                .arguments
                .range(callback.span().start..callback.span().end)
                .next()
                .is_some()
                || params.rest.is_some()
            {
                return None;
            }
            let [param] = params.items.as_slice() else {
                return None;
            };
            let BindingPattern::ObjectPattern(o) = &param.pattern else {
                return None;
            };
            if param.initializer.is_some() || o.rest.is_some() {
                return None;
            }
            let [prop] = o.properties.as_slice() else {
                return None;
            };
            if !matches!(prop.value, BindingPattern::BindingIdentifier(_)) {
                return None;
            }
            name(&prop.key)
        }
        _ => None,
    }
}

impl Effects {
    pub(in super::super) fn namespace(&mut self, sem: &Semantic<'_>) {
        if !self.closed {
            return;
        }
        for node in sem.nodes().iter() {
            let AstKind::ImportExpression(d) = node.kind() else {
                continue;
            };
            let Expression::StringLiteral(lit) = &d.source else {
                continue;
            };
            let Some(spec) = lit.value.as_str() else {
                continue;
            };
            let key = selected(sem, d, self);
            let prior = self
                .selected
                .entry(spec.to_owned())
                .or_insert_with(|| Some(BTreeSet::new()));
            if let Some(values) = prior
                && let Some(k) = key
                && k.len() <= 256
                && values.len() < 16
            {
                values.insert(k.to_owned());
            } else {
                *prior = None;
            }
        }
    }

    pub(in super::super) fn only_functions(&self, spec: &str, provider: &Bindings) -> bool {
        self.selected
            .get(spec)
            .and_then(Option::as_ref)
            .is_some_and(|keys| {
                keys.iter().all(|key| {
                    provider
                        .exports
                        .get(key)
                        .is_some_and(|s| provider.functions.contains_key(s))
                })
            })
    }
}
