use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Evaluation, Expression, Frame, GetSpan, Kind,
    Range, Semantic, Summary, Term, UNKNOWN, bytes,
    lower::{self, Method},
    stable,
};
use crate::frontend::emitted_jsx::name;
use oxc_ast::ast::{ObjectExpression, ObjectMethodKind, ObjectPropertyKind, VariableDeclarator};
use std::collections::BTreeSet;

#[derive(Default)]
pub(super) struct Methods {
    pub(super) plain: BTreeSet<Range>,
    uses: BTreeMap<u32, BTreeSet<String>>,
    receiver_sensitive: BTreeSet<u32>,
    functions: BTreeMap<Range, BTreeMap<String, Summary>>,
}

impl Bindings {
    pub(super) fn receiver(
        &mut self,
        sem: &Semantic<'_>,
        d: &VariableDeclarator<'_>,
    ) -> Option<()> {
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let slot = stable(sem.scoping(), id)?;
        if self.effects.exports.contains(&slot)
            || !matches!(
                d.init.as_ref()?.without_parentheses(),
                Expression::CallExpression(_) | Expression::ObjectExpression(_)
            )
        {
            return None;
        }
        let nodes = sem.nodes();
        let mut names = BTreeSet::new();
        for (i, r) in sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            let AstKind::CallExpression(c) = nodes.parent_kind(m.node_id.get()) else {
                return None;
            };
            if i >= 32
                || c.optional
                || m.optional
                || m.object.span() != nodes.kind(r.node_id()).span()
                || c.callee.span() != m.span
                || m.property.name.len() > 32
            {
                return None;
            }
            names.insert(m.property.name.to_string());
        }
        if !names.is_empty() {
            self.defs.methods.uses.insert(slot, names);
        }
        Some(())
    }

    pub(super) fn object_methods(
        &mut self,
        sem: &Semantic<'_>,
        obj: &ObjectExpression<'_>,
    ) -> Option<()> {
        if obj.properties.len() > 16 {
            return None;
        }
        if obj
            .properties
            .iter()
            .any(|p| matches!(p, ObjectPropertyKind::MethodProperty(_)))
            && obj.properties.iter().all(|p| match p {
                ObjectPropertyKind::ObjectProperty(p) => name(&p.key).is_some_and(|s| s != "then"),
                ObjectPropertyKind::MethodProperty(p) => name(&p.key).is_some_and(|s| s != "then"),
                ObjectPropertyKind::SpreadProperty(_) => false,
            })
        {
            self.defs.methods.plain.insert(bytes(obj.span));
        }
        let mut functions = BTreeMap::new();
        for prop in &obj.properties {
            let ObjectPropertyKind::MethodProperty(m) = prop else {
                return None;
            };
            let key = name(&m.key)?;
            let f = &m.value;
            if m.kind != ObjectMethodKind::Method
                || key == "then"
                || f.generator
                || f.r#async
                || f.params.items.len() > 16
                || functions.contains_key(key)
            {
                return None;
            }
            let mut exits = vec![];
            if !lower::block(sem, &f.body.as_ref()?.statements, &mut exits, 0, &mut 128)?
                || exits.is_empty()
            {
                return None;
            }
            let params = f
                .params
                .items
                .iter()
                .map(|p| match &p.pattern {
                    BindingPattern::BindingIdentifier(id) if p.initializer.is_none() => {
                        stable(sem.scoping(), id)
                    }
                    _ => None,
                })
                .collect();
            functions.insert(
                key.to_owned(),
                Summary {
                    slot: f.span.start,
                    params,
                    exits,
                    asynchronous: false,
                },
            );
        }
        if !functions.is_empty() {
            self.defs
                .methods
                .functions
                .insert(bytes(obj.span), functions);
        }
        Some(())
    }
}

impl Methods {
    pub(super) fn sensitive(&mut self, start: u32) {
        self.receiver_sensitive.insert(start);
    }
}

impl Evaluation<'_> {
    pub(super) fn factory_method(
        &mut self,
        path: &str,
        m: &Method,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let Term::Reference(slot) = &m.receiver else {
            return Ok(UNKNOWN);
        };
        let defs = &self.sites.modules[path].defs;
        let Some(names) = defs.methods.uses.get(slot) else {
            return Ok(UNKNOWN);
        };
        let Some((at, source)) = defs.constants.get(slot) else {
            return Ok(UNKNOWN);
        };
        if !self.record(path, *at, "binding")? {
            return Ok(UNKNOWN);
        }
        let (owner, exits) = match source {
            Term::Call(id, _) => {
                let Some((owner, id)) = self.callee(path, *id, depth)? else {
                    return Ok(UNKNOWN);
                };
                let provider = &self.sites.modules[owner];
                let Some(summary) = provider.defs.functions.get(&id) else {
                    return Ok(UNKNOWN);
                };
                if summary.asynchronous
                    || !self.record(owner, provider.functions[&id].0, "record_return")?
                {
                    return Ok(UNKNOWN);
                }
                (owner, summary.exits.as_slice())
            }
            Term::Factory(_) => (path, std::slice::from_ref(source)),
            _ => return Ok(UNKNOWN),
        };
        let methods = &self.sites.modules[owner].defs.methods;
        let mut result = None;
        for exit in exits {
            let Term::Factory(span) = exit else {
                return Ok(UNKNOWN);
            };
            let Some(all) = methods.functions.get(span) else {
                return Ok(UNKNOWN);
            };
            if methods
                .receiver_sensitive
                .range(span[0]..span[1])
                .next()
                .is_some()
                || !names.iter().all(|k| all.contains_key(k))
                || !self.record(owner, *span, "allocation")?
            {
                return Ok(UNKNOWN);
            }
            let Some(summary) = all.get(&m.name) else {
                return Ok(UNKNOWN);
            };
            let Some(args) = &m.arguments else {
                return Ok(UNKNOWN);
            };
            if !self.record(path, m.span, "return")? {
                return Ok(UNKNOWN);
            }
            let child = Frame {
                params: &summary.params,
                caller: Some(super::origins::Caller {
                    path,
                    function: summary.slot,
                    args,
                    parent: frame,
                }),
                ..Frame::default()
            };
            let k = self.join(owner, &summary.exits, &child, depth + 1)?;
            if k == UNKNOWN || result.is_some_and(|p| p != k) {
                return Ok(UNKNOWN);
            }
            result = Some(k);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}
