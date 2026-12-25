use super::{Evaluation, Frame, Kind, Range, Term, UNKNOWN};

pub(super) type Names = std::collections::BTreeSet<String>;

impl Evaluation<'_> {
    pub(super) fn names(
        &mut self,
        path: &str,
        term: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Option<Names>, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(None);
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("finite key budget exceeded")?;
        let m = &self.sites.modules[path];
        match term {
            Term::Text(name) => Ok(Some(Names::from([name.clone()]))),
            Term::Reference(slot) if frame.params.contains(&Some(*slot)) => {
                if let Some(c) = &frame.caller
                    && let Some(i) = frame.params.iter().position(|p| *p == Some(*slot))
                    && let Some(arg) = c.args.get(i)
                {
                    self.names(c.path, arg, c.parent, depth + 1)
                } else {
                    Ok(None)
                }
            }
            Term::Reference(slot) => {
                if let Some((span, inner)) = m.defs.constants.get(slot)
                    && self.record(path, *span, "binding")?
                {
                    return self.names(path, inner, frame, depth + 1);
                }
                let Some(inputs) = m.defs.inputs.get(slot) else {
                    return Ok(None);
                };
                if m.defs.defaults.contains_key(slot) {
                    return Ok(None);
                }
                let mut keys = Names::new();
                for (span, input) in inputs {
                    if !self.record(path, *span, "argument")? {
                        return Ok(None);
                    }
                    let Some(items) = self.names(path, input, &Frame::default(), depth + 1)? else {
                        return Ok(None);
                    };
                    keys.extend(items);
                    if keys.len() > 64 {
                        return Ok(None);
                    }
                }
                Ok(Some(keys))
            }
            Term::Iterated(it)
                if let Some((span, array)) = it.row()
                    && self.row_element(path, array)? == Some("string")
                    && self.record(path, span, "collection")? =>
            {
                let (owner, id) = if m.imports.contains_key(&array) {
                    let Some(pair) = self.sites.locate(path, array, self.index, self.budget)?
                    else {
                        return Ok(None);
                    };
                    pair
                } else {
                    (path, array)
                };
                Ok(self.sites.modules[owner].defs.rows.keys.get(&id).cloned())
            }
            _ => Ok(None),
        }
    }

    pub(super) fn lookup(
        &mut self,
        path: &str,
        span: Range,
        slot: u32,
        key: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        if !m.profile.is_some_and(|p| p.policy.immutable_data)
            || m.defs.rows.written.contains(&slot)
            || m.defs.rows.escaped.contains(&slot)
            || m.effects.exports.contains(&slot)
        {
            return Ok(UNKNOWN);
        }
        let Some((binding, Term::FreshRecord(_, fields))) = m.defs.constants.get(&slot) else {
            return Ok(UNKNOWN);
        };
        let Some(keys) = self.names(path, key, frame, depth + 1)? else {
            return Ok(UNKNOWN);
        };
        if !self.record(path, *binding, "immutable_data")? || !self.record(path, span, "binding")? {
            return Ok(UNKNOWN);
        }
        let mut result = None;
        for name in keys {
            let Some((field, value)) = fields.get(&name) else {
                return Ok(UNKNOWN);
            };
            if name == "__proto__" || !self.record(path, *field, "field")? {
                return Ok(UNKNOWN);
            }
            let kind = self.eval(path, value, frame, depth + 1)?;
            if kind == UNKNOWN || result.is_some_and(|prior| prior != kind) {
                return Ok(UNKNOWN);
            }
            result = Some(kind);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}
