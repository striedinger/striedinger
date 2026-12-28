use super::super::{
    dispatch::callback::callback_params,
    framework::{Loader, Request},
};
use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Expression, GetSpan, Index, Semantic, Sites,
    VariableDeclarationKind, bytes, callbacks::actuals, stable,
};
use crate::frontend::emitted_jsx::name;
use oxc_ast::ast::{ImportExpression, ObjectPattern};
use std::collections::BTreeSet;

type Link = (String, u32, String, u32);
#[derive(Default)]
pub(super) struct Dynamic {
    groups: BTreeMap<String, Option<Vec<u32>>>,
    pub(super) closed: BTreeSet<String>,
}

fn selection<'a>(
    sem: &Semantic<'a>,
    effects: &super::super::dispatch::Effects,
    import: &'a ImportExpression<'a>,
) -> Option<&'a ObjectPattern<'a>> {
    if import.phase.is_some() || import.options.is_some() {
        return None;
    }
    let nodes = sem.nodes();
    let binding = match nodes.parent_kind(import.node_id.get()) {
        AstKind::AwaitExpression(a) => {
            let AstKind::VariableDeclarator(d) = nodes.parent_kind(a.node_id.get()) else {
                return None;
            };
            if !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
            {
                return None;
            }
            &d.id
        }
        AstKind::StaticMemberExpression(m)
            if !m.optional && m.object.span() == import.span && m.property.name == "then" =>
        {
            let AstKind::CallExpression(call) = nodes.parent_kind(m.node_id.get()) else {
                return None;
            };
            if call.optional || call.callee.span() != m.span {
                return None;
            }
            let [callback] = call.arguments.as_slice() else {
                return None;
            };
            if effects
                .arguments
                .range(callback.span().start..callback.span().end)
                .next()
                .is_some()
            {
                return None;
            }
            let params = callback_params(sem, callback.as_expression()?)?;
            let [param] = params.items.as_slice() else {
                return None;
            };
            if param.initializer.is_some() || params.rest.is_some() {
                return None;
            }
            &param.pattern
        }
        _ => return None,
    };
    let BindingPattern::ObjectPattern(pattern) = binding else {
        return None;
    };
    (pattern.rest.is_none() && pattern.properties.len() <= 16).then_some(pattern)
}

impl Bindings {
    pub(super) fn dynamic_uses(&mut self, sem: &Semantic<'_>) {
        for node in sem.nodes().iter() {
            let AstKind::ImportExpression(import) = node.kind() else {
                continue;
            };
            let Expression::StringLiteral(src) = import.source.without_parentheses() else {
                self.defs.dynamic.groups.clear();
                return;
            };
            let Some(spec) = src.value.as_str().filter(|s| s.len() <= 1024) else {
                continue;
            };
            let group = self
                .defs
                .dynamic
                .groups
                .entry(spec.to_owned())
                .or_insert_with(|| Some(Vec::new()));
            if group.is_none() {
                continue;
            }
            let Some(pattern) = selection(sem, &self.effects, import) else {
                *group = None;
                continue;
            };
            let mut slots = group.take().unwrap_or_default();
            if slots.len() + pattern.properties.len() > 32 {
                continue;
            }
            if self.dynamic_group(sem, pattern, spec, &mut slots).is_some() {
                self.defs
                    .dynamic
                    .groups
                    .insert(spec.to_owned(), Some(slots));
            }
        }
    }

    fn dynamic_group(
        &mut self,
        sem: &Semantic<'_>,
        pattern: &ObjectPattern<'_>,
        spec: &str,
        slots: &mut Vec<u32>,
    ) -> Option<()> {
        for prop in &pattern.properties {
            let BindingPattern::BindingIdentifier(id) = &prop.value else {
                return None;
            };
            let slot = stable(sem.scoping(), id)?;
            let key = name(&prop.key)?;
            let calls = self.direct_calls(sem, id.symbol_id.get()?, false)?;
            let args = calls
                .iter()
                .map(|c| Some((bytes(c.span), actuals(sem, c)?)))
                .collect::<Option<Vec<_>>>()?;
            self.defs.flow.loaded.insert(
                slot,
                (
                    bytes(pattern.span),
                    Loader {
                        from: Request::Import(spec.into()),
                        name: key.into(),
                    },
                ),
            );
            self.defs.application.uses.insert(slot, args);
            slots.push(slot);
        }
        Some(())
    }
}

impl Sites {
    pub(super) fn dynamic_links(
        &mut self,
        index: &Index,
        budget: &mut usize,
    ) -> Result<Vec<Link>, String> {
        let mut links = vec![];
        for (path, module) in &self.modules {
            for (spec, entries) in &module.defs.dynamic.groups {
                let Some(entries) = entries.as_ref().filter(|s| !s.is_empty()) else {
                    continue;
                };
                let mut targets = Vec::new();
                for &slot in entries {
                    let (_, loader) = &module.defs.flow.loaded[&slot];
                    let Some((provider, id)) = self.loaded(path, loader, index, budget)? else {
                        break;
                    };
                    targets.push((path.clone(), slot, provider.to_owned(), id));
                }
                if targets.len() == entries.len() {
                    links.push((path.clone(), spec.clone(), targets));
                }
            }
        }
        let mut edges = Vec::new();
        for (path, spec, targets) in links {
            self.modules
                .get_mut(&path)
                .ok_or("missing dynamic caller")?
                .defs
                .dynamic
                .closed
                .insert(spec);
            edges.extend(targets);
        }
        Ok(edges)
    }
}
