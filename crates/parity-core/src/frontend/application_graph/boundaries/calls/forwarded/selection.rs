use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Data, GetSpan, Range, Semantic,
    VariableDeclarationKind, bytes, factory, stable,
};
use crate::frontend::emitted_jsx::fields;
use oxc_semantic::NodeId;

impl Bindings {
    pub(super) fn selections(
        &self,
        sem: &Semantic<'_>,
        node: NodeId,
        configs: &BTreeMap<Range, bool>,
        budget: &mut usize,
    ) -> Option<BTreeMap<Range, bool>> {
        let nodes = sem.nodes();
        let mut todo = vec![(node, false)];
        let mut left = 64usize;
        let mut sites = BTreeMap::new();
        while let Some((id, table)) = todo.pop() {
            *budget = budget.checked_sub(1)?;
            let parent = nodes.parent_id(id);
            let span = nodes.kind(id).span();
            match nodes.kind(parent) {
                AstKind::ConditionalExpression(c) if !table && c.test.span() != span => {
                    todo.push((parent, false));
                }
                AstKind::ObjectProperty(p) if !table && p.value.span() == span => {
                    let object = nodes.parent_id(parent);
                    let AstKind::ObjectExpression(o) = nodes.kind(object) else {
                        return None;
                    };
                    if o.properties.len() > 64 || fields(o)?.len() != o.properties.len() {
                        return None;
                    }
                    todo.push((object, true));
                }
                AstKind::ComputedMemberExpression(m)
                    if table && !m.optional && m.object.span() == span =>
                {
                    todo.push((parent, false));
                }
                AstKind::StaticMemberExpression(m)
                    if table && !m.optional && m.object.span() == span =>
                {
                    todo.push((parent, false));
                }
                AstKind::VariableDeclarator(v)
                    if v.init.as_ref()?.span() == span
                        && matches!(nodes.parent_kind(parent),AstKind::VariableDeclaration(d) if d.kind==VariableDeclarationKind::Const) =>
                {
                    let BindingPattern::BindingIdentifier(binding) = &v.id else {
                        return None;
                    };
                    let slot = stable(sem.scoping(), binding)?;
                    if self.effects.exports.contains(&slot) {
                        return None;
                    }
                    for r in sem
                        .scoping()
                        .get_resolved_references(binding.symbol_id.get()?)
                    {
                        left = left.checked_sub(1)?;
                        todo.push((r.node_id(), table));
                    }
                }
                AstKind::CallExpression(call)
                    if !table && call.arguments.first()?.span() == span && factory(sem, call) =>
                {
                    let range = bytes(call.span);
                    sites.insert(range, *configs.get(&range)?);
                }
                _ => return None,
            }
        }
        (!sites.is_empty()).then_some(sites)
    }

    pub(super) fn host_configs(&self) -> BTreeMap<Range, bool> {
        self.calls
            .iter()
            .filter_map(|call| {
                let [Data::Object(props)] = call.args.as_deref()? else {
                    return None;
                };
                (call.jsx
                    && !props.contains_key("dangerouslySetInnerHTML")
                    && !props.contains_key("is"))
                .then_some((call.span, props.contains_key("children")))
            })
            .collect()
    }
}
