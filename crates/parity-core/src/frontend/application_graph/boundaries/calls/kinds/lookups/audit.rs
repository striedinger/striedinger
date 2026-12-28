use super::{Evaluation, Kind, Selector, Shape, Term, Use};

pub(in super::super) struct Projection<'a> {
    pub kind: Kind,
    pub provider: &'a str,
    pub selector: super::Range,
    pub table: super::Range,
}

impl<'g> Evaluation<'g> {
    pub(in super::super) fn lookup_field<'a>(
        &mut self,
        path: &'a str,
        id: u32,
        key: &str,
        depth: u8,
    ) -> Result<Option<Projection<'a>>, String>
    where
        'g: 'a,
    {
        let defs = &self.sites.modules[path].defs;
        let Some((_, Term::Call(target, args))) = defs.constants.get(&id) else {
            return Ok(None);
        };
        let Some((owner, slot)) = self.callee(path, *target, depth)? else {
            return Ok(None);
        };
        let Some((selector, _)) = self.sites.modules[owner].defs.lookups.selectors.get(&slot)
        else {
            return Ok(None);
        };
        let (provider, root, field) = match selector {
            Selector::Root(_) => (owner, slot, None),
            Selector::Child(key) => {
                let Some(Term::Reference(parent)) = args.first() else {
                    return Ok(None);
                };
                let Some((_, Term::Call(source, _))) = defs.constants.get(parent) else {
                    return Ok(None);
                };
                let Some((p, s)) = self.callee(path, *source, depth)? else {
                    return Ok(None);
                };
                (p, s, Some(key))
            }
        };
        let m = &self.sites.modules[provider];
        let lookups = &m.defs.lookups;
        let Some((Selector::Root(table), _)) = lookups.selectors.get(&root) else {
            return Ok(None);
        };
        let Some(consumers) = m.defs.tables.consumers.get(table) else {
            return Ok(None);
        };
        let Some((_, Term::FreshArray(span, _))) = m.defs.constants.get(table) else {
            return Ok(None);
        };
        let row = &lookups.tables[table];
        let selected = if let Some(field) = field {
            row.nested.get(field)
        } else {
            Some(row)
        };
        let Some(kind) = selected.and_then(|r| {
            r.fields
                .get(key)
                .copied()
                .or_else(|| r.nested.contains_key(key).then_some("array"))
        }) else {
            return Ok(None);
        };
        if !self.record(provider, *span, "immutable_data")?
            || !self.lookup_consumers(provider, root, row, depth + 1)?
        {
            return Ok(None);
        }
        for (p, reader) in consumers {
            if !self.safe_row(p, *reader, row, depth + 1)? {
                return Ok(None);
            }
        }
        Ok(Some(Projection {
            kind,
            provider,
            selector: m.functions[&root].0,
            table: *span,
        }))
    }

    fn lookup_consumers(
        &mut self,
        path: &str,
        id: u32,
        row: &Shape,
        depth: u8,
    ) -> Result<bool, String> {
        let m = &self.sites.modules[path];
        let Some(inputs) = m.defs.application.incoming.get(&id) else {
            return Ok(false);
        };
        let Some((_, predicate)) = m.defs.lookups.selectors.get(&id) else {
            return Ok(false);
        };
        if depth >= 20
            || !self.record(path, m.functions[&id].0, "return")?
            || !self.safe_row(path, *predicate, row, depth + 1)?
        {
            return Ok(false);
        }
        for (caller, s) in inputs {
            let d = &self.sites.modules[caller].defs;
            for (site, _) in &d.application.uses[s] {
                let Some(binding) = d.lookups.destinations.get(site) else {
                    return Ok(false);
                };
                if !self.record(caller, *site, "application_argument")?
                    || !self.safe_row(caller, *binding, row, depth + 1)?
                {
                    return Ok(false);
                }
            }
        }
        Ok(!inputs.is_empty())
    }

    fn safe_row(&mut self, path: &str, slot: u32, row: &Shape, depth: u8) -> Result<bool, String> {
        if depth >= 20
            || self.remaining == 0
            || self.sites.modules[path].effects.exports.contains(&slot)
        {
            return Ok(false);
        }
        self.remaining -= 1;
        let Some(uses) = self.sites.modules[path].defs.lookups.readers.get(&slot) else {
            return Ok(false);
        };
        for access in uses {
            match access {
                Use::Field(key) if !row.nested.contains_key(key) => (),
                Use::Method(key) if row.methods.contains(key) => (),
                Use::Map(key, reader)
                    if let Some(child) = row.nested.get(key)
                        && self.safe_row(path, *reader, child, depth + 1)? => {}
                Use::Pass(site, target, index) => {
                    let Some((p, id)) = self.callee(path, *target, depth)? else {
                        return Ok(false);
                    };
                    let m = &self.sites.modules[p];
                    let span = m.functions[&id].0;
                    if !self.record(path, *site, "argument")?
                        || !self.record(p, span, "argument")?
                        || m.effects.arguments.range(span[0]..span[1]).next().is_some()
                    {
                        return Ok(false);
                    }
                    if *index == 0
                        && let Some((Selector::Child(key), _)) = m.defs.lookups.selectors.get(&id)
                    {
                        let Some(child) = row.nested.get(key) else {
                            return Ok(false);
                        };
                        if !self.lookup_consumers(p, id, child, depth + 1)? {
                            return Ok(false);
                        }
                    } else {
                        let Some(Some(param)) = m
                            .defs
                            .points
                            .params
                            .get(&id)
                            .and_then(|params| params.get(*index))
                        else {
                            return Ok(false);
                        };
                        if !self.safe_row(p, *param, row, depth + 1)? {
                            return Ok(false);
                        }
                    }
                }
                _ => return Ok(false),
            }
        }
        Ok(true)
    }
}
