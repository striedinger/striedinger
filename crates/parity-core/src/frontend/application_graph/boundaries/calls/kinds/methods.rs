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
struct Receiver {
    calls: BTreeSet<String>,
    reads: BTreeSet<String>,
}

#[derive(Default)]
pub(super) struct Methods {
    pub(super) plain: BTreeSet<Range>,
    uses: BTreeMap<u32, Receiver>,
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
        let mut uses = Receiver::default();
        for (i, r) in sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 32 {
                return None;
            }
            if let AstKind::VariableDeclarator(decl) = nodes.parent_kind(r.node_id())
                && decl.init.as_ref()?.span() == nodes.kind(r.node_id()).span()
                && let Some(fields) = super::heap::required(&decl.id)
            {
                uses.reads.extend(fields);
                continue;
            }
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if m.optional
                || m.object.span() != nodes.kind(r.node_id()).span()
                || m.property.name.len() > 32
            {
                return None;
            }
            match nodes.parent_kind(m.node_id.get()) {
                AstKind::CallExpression(c) if !c.optional && c.callee.span() == m.span => {
                    uses.calls.insert(m.property.name.to_string());
                }
                AstKind::StaticMemberExpression(parent) if parent.object.span() == m.span => {
                    uses.reads.insert(m.property.name.to_string());
                }
                parent if super::heap::read_only(parent, m.span) => {
                    uses.reads.insert(m.property.name.to_string());
                }
                _ => return None,
            }
        }
        if !uses.calls.is_empty() {
            self.defs.methods.uses.insert(slot, uses);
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
    pub(super) fn uses_receiver(&self, span: Range) -> bool {
        self.receiver_sensitive
            .range(span[0]..span[1])
            .next()
            .is_some()
    }

    pub(super) fn sensitive(&mut self, start: u32) {
        self.receiver_sensitive.insert(start);
    }
}

impl<'g> Evaluation<'g> {
    pub(super) fn named_method<'a>(
        &mut self,
        path: &'a str,
        slot: u32,
        name: &str,
        depth: u8,
    ) -> Result<Option<(&'a str, u32)>, String>
    where
        'g: 'a,
    {
        self.validate_receiver(path, slot, Some(name), depth)
    }

    pub(super) fn receiver_field(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let defs = &self.sites.modules[path].defs;
        if !defs
            .methods
            .uses
            .get(&slot)
            .is_some_and(|uses| uses.reads.contains(key))
            || self.validate_receiver(path, slot, None, depth)?.is_none()
        {
            return Ok(UNKNOWN);
        }
        self.project_result(path, &defs.constants[&slot].1, key, None, frame, depth + 1)
    }

    fn validate_receiver<'a>(
        &mut self,
        path: &'a str,
        slot: u32,
        name: Option<&str>,
        depth: u8,
    ) -> Result<Option<(&'a str, u32)>, String>
    where
        'g: 'a,
    {
        let defs = &self.sites.modules[path].defs;
        let Some(uses) = defs.methods.uses.get(&slot) else {
            return Ok(None);
        };
        let Some((at, Term::Call(factory, _))) = defs.constants.get(&slot) else {
            return Ok(None);
        };
        let Some((owner, id)) = self.callee(path, *factory, depth)? else {
            return Ok(None);
        };
        let provider = &self.sites.modules[owner];
        let Some(summary) = provider.defs.functions.get(&id) else {
            return Ok(None);
        };
        if summary.asynchronous
            || provider.effects.dynamic
            || !self.record(path, *at, "binding")?
            || !self.record(owner, provider.functions[&id].0, "record_return")?
        {
            return Ok(None);
        }
        let mut target = None;
        for exit in &summary.exits {
            let Term::FreshRecord(span, fields) = exit else {
                return Ok(None);
            };
            if !uses.reads.iter().all(|key| fields.contains_key(key))
                || !self.record(owner, *span, "allocation")?
            {
                return Ok(None);
            }
            for key in &uses.calls {
                let Some((_, Term::Reference(function))) = fields.get(key) else {
                    return Ok(None);
                };
                let Some((loc, _)) = provider.functions.get(function) else {
                    return Ok(None);
                };
                if provider
                    .defs
                    .methods
                    .receiver_sensitive
                    .range(loc[0]..loc[1])
                    .next()
                    .is_some()
                    || !self.record(owner, *loc, "return")?
                {
                    return Ok(None);
                }
                if Some(key.as_str()) == name {
                    if target.is_some_and(|prev| prev != *function) {
                        return Ok(None);
                    }
                    target = Some(*function);
                }
            }
        }
        Ok(if name.is_none() {
            Some((owner, id))
        } else {
            target.map(|f| (owner, f))
        })
    }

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
        let Some(Receiver { calls: names, .. }) =
            defs.methods.uses.get(slot).filter(|u| u.reads.is_empty())
        else {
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

impl Methods {
    pub(super) fn owns(&self, object: Range, key: &str) -> bool {
        self.functions
            .get(&object)
            .is_some_and(|methods| methods.contains_key(key))
    }
}

impl Bindings {
    pub(super) fn factory_parameters(&mut self) {
        let defs = &mut self.defs;
        for (&slot, summary) in &defs.functions {
            let [Term::Factory(object)] = summary.exits.as_slice() else {
                continue;
            };
            if summary.asynchronous
                || !self.effects.exports.contains(&slot)
                || defs
                    .methods
                    .receiver_sensitive
                    .range(object[0]..object[1])
                    .next()
                    .is_some()
                || self
                    .effects
                    .arguments
                    .range(object[0]..object[1])
                    .next()
                    .is_some()
            {
                continue;
            }
            if let Some(methods) = defs.methods.functions.get(object) {
                for (key, method) in methods {
                    for (index, id) in method.params.iter().enumerate() {
                        if let Some(id) = id {
                            defs.consumers
                                .params
                                .insert(*id, (slot, *object, key.clone(), index));
                        }
                    }
                }
            }
        }
    }
}
