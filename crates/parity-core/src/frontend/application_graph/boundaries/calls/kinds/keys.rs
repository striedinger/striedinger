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
            Term::Restricted(span, slot, which)
                if let Some((at, input)) = m.defs.constants.get(slot)
                    && self.record(path, *at, "binding")?
                    && self.record(path, *span, "guard")? =>
            {
                self.returned_names(path, input, Some(which), frame, depth)
            }
            Term::MemberOf(span, _, test) => self.membership(path, *span, *test, depth),
            Term::Await(inner)
                if m.profile
                    .is_some_and(|p| p.standard_globals && p.policy.immutable_data) =>
            {
                self.returned_names(path, inner, Some("await"), frame, depth)
            }
            Term::Call(..) => self.returned_names(path, term, None, frame, depth),
            Term::Operator("join", pair) => {
                let Some(mut a) = self.names(path, &pair.0, frame, depth + 1)? else {
                    return Ok(None);
                };
                let Some(b) = self.names(path, &pair.1, frame, depth + 1)? else {
                    return Ok(None);
                };
                a.extend(b);
                Ok((a.len() <= 64).then_some(a))
            }
            Term::Incoming(span) => self.choice_names(path, *span, depth),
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
                if let Some((component, key)) = m.defs.props.get(slot) {
                    return self.prop_names(path, *component, key, depth);
                }
                if let Some((seed, sends)) = m.defs.relays.selections.get(slot)
                    && let Some(&(at, "string")) = m.defs.established.get(slot)
                    && self.record(path, at, "state")?
                {
                    return self.selection_names(path, *slot, seed, sends, depth);
                }
                self.argument_names(path, *slot, depth)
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

    fn argument_names(
        &mut self,
        path: &str,
        slot: u32,
        depth: u8,
    ) -> Result<Option<Names>, String> {
        let m = &self.sites.modules[path];
        let Some(inputs) = m.defs.inputs.get(&slot) else {
            return self.fulfilled_names(path, slot, depth);
        };
        if m.defs.defaults.contains_key(&slot) {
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

    fn choice_names(
        &mut self,
        path: &str,
        send: Range,
        depth: u8,
    ) -> Result<Option<Names>, String> {
        if self.incoming(path, send, &[], depth + 1)? == "string"
            && let Some(choice) = self
                .sites
                .literal_choice(path, send, self.index, self.budget)?
            && self.record(choice.provider, choice.span, "collection")?
        {
            return Ok(Some(choice.values));
        }
        Ok(None)
    }

    fn selection_names(
        &mut self,
        path: &str,
        state: u32,
        initial: &str,
        sends: &[(Range, Term)],
        depth: u8,
    ) -> Result<Option<Names>, String> {
        let d = &self.sites.modules[path].defs;
        let mut keys = Names::from([initial.to_owned()]);
        let mut work = vec![sends];
        let mut seen = std::collections::BTreeSet::from([state]);
        while let Some(edges) = work.pop() {
            for (at, term) in edges {
                if self.remaining == 0 || !self.record(path, *at, "argument")? {
                    return Ok(None);
                }
                self.remaining -= 1;
                match term {
                    Term::Reference(id) => {
                        if !seen.insert(*id) {
                            continue;
                        }
                        if seen.len() > 16 || d.defaults.contains_key(id) {
                            return Ok(None);
                        }
                        let Some(inputs) = d.inputs.get(id).filter(|v| !v.is_empty()) else {
                            return Ok(None);
                        };
                        work.push(inputs);
                    }
                    Term::Text(value) => {
                        keys.insert(value.clone());
                    }
                    Term::Incoming(send) => {
                        let Some(values) = self.choice_names(path, *send, depth)? else {
                            return Ok(None);
                        };
                        keys.extend(values);
                    }
                    _ => return Ok(None),
                }
                if keys.len() > 64 {
                    return Ok(None);
                }
            }
        }
        Ok(Some(keys))
    }

    fn returned_names(
        &mut self,
        path: &str,
        input: &Term,
        exclude: Option<&str>,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Option<Names>, String> {
        let Term::Call(slot, _) = input else {
            return Ok(None);
        };
        let Some((owner, id)) = self.called(path, *slot, frame, depth)? else {
            return Ok(None);
        };
        let provider = &self.sites.modules[owner];
        let Some(summary) = provider.defs.functions.get(&id) else {
            return Ok(None);
        };
        if summary.asynchronous != (exclude == Some("await"))
            || (summary.asynchronous
                && !self.record(owner, provider.functions[&id].0, "async_return")?)
            || !self.record(owner, provider.functions[&id].0, "return")?
        {
            return Ok(None);
        }
        let child = Self::call_frame(path, summary, input, frame);
        let mut keys = Names::new();
        for exit in &summary.exits {
            if let Term::Value(k @ ("null" | "undefined")) = exit
                && (exclude == Some(*k) || exclude == Some("both"))
            {
                continue;
            }
            let Some(items) = self.names(owner, exit, &child, depth + 1)? else {
                return Ok(None);
            };
            keys.extend(items);
            if keys.len() > 64 {
                return Ok(None);
            }
        }
        Ok((!keys.is_empty()).then_some(keys))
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
        let Some(keys) = self.names(path, key, frame, depth + 1)? else {
            return Ok(UNKNOWN);
        };
        if m.imports.contains_key(&slot)
            && let Some((owner, id)) = self.sites.locate(path, slot, self.index, self.budget)?
            && self.sites.modules[owner].defs.flow.linked.contains(&id)
            && let Some((binding, Term::FreshRecord(_, fields))) =
                self.sites.modules[owner].defs.constants.get(&id)
        {
            if !self.record(path, span, "immutable_data")?
                || !self.record(owner, *binding, "binding")?
            {
                return Ok(UNKNOWN);
            }
            return self.table_kind(owner, fields, keys, &Frame::default(), depth);
        }
        let Some((binding, Term::FreshRecord(_, fields))) = m.defs.constants.get(&slot) else {
            if keys.is_empty() || !self.record(path, span, "immutable_data")? {
                return Ok(UNKNOWN);
            }
            for name in keys {
                if !super::props::ordinary(&name)
                    || !self.dictionary(path, slot, &name, depth + 1)?
                {
                    return Ok(UNKNOWN);
                }
            }
            return Ok("string");
        };
        if !self.record(path, *binding, "immutable_data")? || !self.record(path, span, "binding")? {
            return Ok(UNKNOWN);
        }
        self.table_kind(path, fields, keys, frame, depth)
    }

    fn table_kind(
        &mut self,
        path: &str,
        fields: &super::props::Config,
        keys: Names,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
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
