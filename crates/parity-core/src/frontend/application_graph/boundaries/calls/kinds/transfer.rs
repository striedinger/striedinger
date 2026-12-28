use super::{Evaluation, Frame, Kind, Range, Term, UNKNOWN, origins::Part};

impl<'g> Evaluation<'g> {
    pub(super) fn callee<'a>(
        &mut self,
        mut path: &'a str,
        mut slot: u32,
        depth: u8,
    ) -> Result<Option<(&'a str, u32)>, String>
    where
        'g: 'a,
    {
        for _ in depth..24 {
            if self.remaining == 0 {
                break;
            }
            if let Some((owner, id)) = self.sites.locate(path, slot, self.index, self.budget)? {
                if self.sites.modules[owner].functions.contains_key(&id) {
                    return Ok(Some((owner, id)));
                }
                path = owner;
                slot = id;
            }
            let flow = &self.sites.modules[path].defs.flow;
            if let Some((at, loader)) = flow.loaded.get(&slot) {
                if !self.record(path, *at, "binding")? {
                    return Ok(None);
                }
                return self.sites.loaded(path, loader, self.index, self.budget);
            }
            let Some(&(span, next)) = flow.aliases.get(&slot) else {
                break;
            };
            if !self.record(path, span, "binding")? {
                break;
            }
            self.remaining -= 1;
            slot = next;
        }
        Ok(None)
    }

    pub(super) fn read_field(
        &mut self,
        path: &str,
        term: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        match term {
            Term::Optional(span, receiver, key) => Ok(self
                .optional_field(path, *span, receiver, key, frame, depth)?
                .domain()
                .only()
                .unwrap_or(UNKNOWN)),
            Term::Tuple(span, value, index) if self.record(path, *span, "collection")? => {
                self.trace_value(path, value, &[Part::Index(*index)], frame, depth + 1)
            }
            Term::Projection(object, key) => {
                let start = self.trace.len();
                let kind = self.project_result(path, object, key, None, frame, depth)?;
                if kind != UNKNOWN {
                    return Ok(kind);
                }
                self.trace.truncate(start);
                self.trace_value(path, object, &[Part::Field(key.clone())], frame, depth)
            }
            Term::Read(slot, key) => {
                let start = self.trace.len();
                if matches!(key.as_str(), "name" | "type" | "lastModified")
                    && self.file_receiver(path, &Term::Reference(*slot), frame, depth)?
                {
                    return Ok(if key == "lastModified" {
                        "number"
                    } else {
                        "string"
                    });
                }
                self.trace.truncate(start);
                if let Some(v) = self.stored(path, *slot, "record", key, depth)? {
                    return Ok(v.domain().only().unwrap_or(UNKNOWN));
                }
                if depth < 8
                    && matches!(
                        self.sites.modules[path].defs.constants.get(slot),
                        Some((_, Term::Call(..)))
                    )
                {
                    let result = self.field_invariant(path, *slot, key)?;
                    if result != UNKNOWN {
                        return Ok(result);
                    }
                }
                let kind = self.project(path, *slot, key, frame, depth)?;
                if kind != UNKNOWN {
                    return Ok(kind);
                }
                self.trace.truncate(start);
                let inferred =
                    self.follow_binding(path, *slot, &[Part::Field(key.clone())], frame, depth)?;
                if inferred == UNKNOWN
                    && matches!(key.as_str(), "sampleRate" | "currentTime")
                    && self.sites.modules[path]
                        .profile
                        .is_some_and(|p| p.browser_globals && p.policy.immutable_data)
                    && self.receiver_kind(path, &Term::Reference(*slot), frame, depth)?
                        == "audio_context"
                {
                    return Ok("number");
                }
                if inferred == UNKNOWN {
                    self.trace.truncate(start);
                    return self.shared_field(path, *slot, key, depth);
                }
                Ok(inferred)
            }
            _ => Ok(UNKNOWN),
        }
    }

    pub(super) fn called<'a>(
        &mut self,
        path: &'a str,
        slot: u32,
        frame: &'a Frame<'a>,
        depth: u8,
    ) -> Result<Option<(&'a str, u32)>, String>
    where
        'g: 'a,
    {
        if depth >= 24 || self.remaining == 0 {
            return Ok(None);
        }
        let m = &self.sites.modules[path];
        if let Some((function, i, parts)) = m.defs.flow.formals.get(&slot)
            && parts.is_empty()
            && let Some(call) = &frame.caller
            && *function == call.function
        {
            let Some(Term::Reference(target)) = call.args.get(*i) else {
                return Ok(None);
            };
            if !self.record(path, m.functions[function].0, "argument")? {
                return Ok(None);
            }
            self.remaining -= 1;
            return self.called(call.path, *target, call.parent, depth + 1);
        }
        if let Some((owner, i, fields)) = m.defs.flow.formals.get(&slot)
            && fields.is_empty()
        {
            return self.captured_callee(path, *owner, *i, depth);
        }
        self.callee(path, slot, depth)
    }

    fn step(&mut self, depth: u8, parts: &[Part]) -> Result<bool, String> {
        if depth >= 24 || self.remaining == 0 || parts.len() > 8 {
            return Ok(false);
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1 + parts.len())
            .ok_or("access path budget exceeded")?;
        Ok(true)
    }

    pub(super) fn buffer_kind(
        &mut self,
        path: &str,
        slot: u32,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Option<Kind>, String> {
        let m = &self.sites.modules[path];
        if !m
            .profile
            .is_some_and(|p| p.standard_globals && p.standard_collections)
        {
            return Ok(None);
        }
        if let Some(&(span, ty)) = m.defs.flow.typed.get(&slot)
            && self.record(path, span, "global")?
        {
            return Ok(Some(ty));
        }
        if let Some((span, method @ Term::Method(inner))) = m.defs.constants.get(&slot)
            && matches!(inner.receiver, Term::Global(_, "typed_array"))
            && self.record(path, *span, "binding")?
        {
            let kind = self.trace_value(path, method, &[Part::Numeric], frame, depth + 1)?;
            return Ok((kind != UNKNOWN).then_some(kind));
        }
        Ok(None)
    }

    fn projected_field(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        let d = &m.defs;
        let start = self.trace.len();
        if d.props.contains_key(&slot)
            && m.profile.is_some_and(|p| p.policy.immutable_data)
            && self.dictionary(path, slot, key, depth)?
        {
            return Ok("string");
        }
        self.trace.truncate(start);
        if let Some(origin) = self.lookup_field(path, slot, key, depth)? {
            return Ok(origin.kind);
        }
        self.trace.truncate(start);
        if let Some(k) = self.table_field(path, slot, key, depth)? {
            return Ok(k);
        }
        self.trace.truncate(start);
        if let Some(k) = self.match_field(path, slot, key, frame, depth)? {
            return Ok(k);
        }
        self.trace.truncate(start);
        let k = self.cell_field(path, slot, key, depth)?;
        if k != UNKNOWN {
            return Ok(k);
        }
        self.trace.truncate(start);
        let k = self.persistent_field(path, slot, key, depth)?;
        if k != UNKNOWN {
            return Ok(k);
        }
        self.trace.truncate(start);
        self.receiver_field(path, slot, key, frame, depth)
    }

    pub(super) fn follow_binding(
        &mut self,
        path: &str,
        slot: u32,
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if !self.step(depth, parts)? {
            return Ok(UNKNOWN);
        }
        let m = &self.sites.modules[path];
        let d = &m.defs;
        let f = &d.flow;
        if matches!(parts, [Part::Numeric])
            && let Some(kind) = self.buffer_kind(path, slot, frame, depth)?
        {
            return Ok(kind);
        }
        if !parts.is_empty() && m.imports.contains_key(&slot) {
            let Some((owner, id)) = self.sites.locate(path, slot, self.index, self.budget)? else {
                return Ok(UNKNOWN);
            };
            if !self.sites.modules[owner].defs.flow.linked.contains(&id) {
                return Ok(UNKNOWN);
            }
            return self.follow_binding(owner, id, parts, &Frame::default(), depth + 1);
        }
        if let Some(k) = self.stored_element(path, slot, parts, depth)? {
            return Ok(k);
        }
        if !parts.is_empty() && d.builders.contains_key(&slot) {
            return self.built(path, slot, frame, depth, parts);
        }
        if let [Part::Field(key)] = parts {
            let start = self.trace.len();
            let kind = self.projected_field(path, slot, key, frame, depth)?;
            if kind != UNKNOWN {
                return Ok(kind);
            }
            self.trace.truncate(start);
        }
        if !parts.is_empty() && !self.path_allowed(path, slot, parts, depth)? {
            return Ok(UNKNOWN);
        }
        if !parts.is_empty()
            && let Some(k) = self.boundary_input(path, slot, parts, depth)?
        {
            return Ok(k);
        }
        if let Some((span, src, fields)) = f.destructured.get(&slot)
            && self.record(path, *span, "binding")?
        {
            let mut chain = fields.clone();
            chain.extend_from_slice(parts);
            return self.trace_value(path, &f.initializers[src], &chain, frame, depth + 1);
        }
        if let Some((owner, index, fields)) = f.formals.get(&slot) {
            let mut chain = fields.clone();
            chain.extend_from_slice(parts);
            let span = m.functions[owner].0;
            if !chain.is_empty() && m.effects.arguments.range(span[0]..span[1]).next().is_some() {
                return Ok(UNKNOWN);
            }
            if let Some(c) = &frame.caller
                && c.function == *owner
            {
                let Some(input) = c.args.get(*index) else {
                    return Ok(UNKNOWN);
                };
                if !self.record(path, span, "argument")? {
                    return Ok(UNKNOWN);
                }
                return self.trace_value(c.path, input, &chain, c.parent, depth + 1);
            }
            if let Some(calls) = f.callers.get(owner) {
                let mut result = None;
                for (at, args) in calls {
                    let Some(arg) = args.get(*index) else {
                        return Ok(UNKNOWN);
                    };
                    if !self.record(path, *at, "argument")? {
                        return Ok(UNKNOWN);
                    }
                    let k = self.trace_value(path, arg, &chain, &Frame::default(), depth + 1)?;
                    if k == UNKNOWN || result.is_some_and(|p| p != k) {
                        return Ok(UNKNOWN);
                    }
                    result = Some(k);
                }
                return Ok(result.unwrap_or(UNKNOWN));
            }
            if let Some(kind) = self.application_input(path, *owner, *index, slot, &chain, depth)? {
                return Ok(kind);
            }
            return self.callback_input(path, *owner, *index, &chain, depth);
        }
        if parts.is_empty() {
            return Ok(UNKNOWN);
        }
        if let Some((span, value)) = d.constants.get(&slot)
            && (!m.effects.exports.contains(&slot)
                || f.linked.contains(&slot) && self.record(path, *span, "immutable_data")?)
            && self.record(path, *span, "binding")?
        {
            return self.trace_value(path, value, parts, frame, depth + 1);
        }
        Ok(UNKNOWN)
    }

    fn boundary_input(
        &mut self,
        path: &str,
        slot: u32,
        parts: &[Part],
        depth: u8,
    ) -> Result<Option<Kind>, String> {
        let m = &self.sites.modules[path];
        let d = &m.defs;
        if !parts.is_empty()
            && !d.defaults.contains_key(&slot)
            && let Some(inputs) = d.inputs.get(&slot)
            && inputs.iter().any(|(_, t)| matches!(t, Term::Incoming(_)))
        {
            return self.input_path(path, inputs, parts, depth).map(Some);
        }
        if !parts.is_empty() {
            let prop = if let Some((component, key)) = d.props.get(&slot) {
                Some((*component, key, parts))
            } else if let Some(component) = d.prop_objects.get(&slot)
                && let [Part::Field(key), rest @ ..] = parts
            {
                Some((*component, key, rest))
            } else {
                None
            };
            if let Some((component, key, rest)) = prop
                && super::props::ordinary(key)
                && m.forwarded.immutable_callers(component).is_some()
            {
                return self
                    .prop(
                        path,
                        component,
                        key,
                        Some(super::props::Read::Path(rest)),
                        depth,
                    )
                    .map(Some);
            }
        }
        Ok(None)
    }

    pub(super) fn input_path(
        &mut self,
        path: &str,
        inputs: &[(Range, Term)],
        parts: &[Part],
        depth: u8,
    ) -> Result<Kind, String> {
        let mut result = None;
        for (span, term) in inputs {
            if !self.record(path, *span, "argument")? {
                return Ok(UNKNOWN);
            }
            let k = self.trace_value(path, term, parts, &Frame::default(), depth + 1)?;
            if k == UNKNOWN || result.is_some_and(|ty| k != ty) {
                return Ok(UNKNOWN);
            }
            result = Some(k);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }

    pub(super) fn trace_value(
        &mut self,
        path: &str,
        term: &Term,
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let Some((step, tail)) = parts.split_first() else {
            return self.eval(path, term, frame, depth);
        };
        if !self.step(depth, parts)?
            || !self.sites.modules[path]
                .profile
                .is_some_and(|p| p.policy.immutable_data && p.standard_collections)
        {
            return Ok(UNKNOWN);
        }
        match term {
            Term::Global(span, "typed_array")
                if matches!(parts, [Part::Numeric | Part::Each])
                    && let Some(kind) = self.sites.modules[path].defs.flow.buffers.get(span)
                    && self.record(path, *span, "global")?
                    && self.record(path, *span, "collection")? =>
            {
                Ok(*kind)
            }
            Term::Global(span, "array")
                if matches!(parts, [Part::Each]) && self.file_copy(path, *span)? =>
            {
                Ok("file")
            }
            Term::Global(span, "array") | Term::FreshArray(span, _)
                if matches!(step, Part::Each)
                    && let Some(src) = self.sites.modules[path].defs.flow.copied.get(span)
                    && self.record(path, *span, "global")?
                    && self.record(path, *span, "collection")? =>
            {
                self.trace_value(path, src, parts, frame, depth + 1)
            }
            Term::Global(span, "array")
                if matches!(step, Part::Each)
                    && let Some(exits) = self.sites.modules[path].defs.flow.sequences.get(span)
                    && self.record(path, *span, "global")?
                    && self.record(path, *span, "collection")? =>
            {
                self.same_path(path, exits, tail, frame, depth)
            }
            Term::Index(..) | Term::Operator("??", _) => {
                self.selected_path(path, term, parts, frame, depth)
            }
            Term::Column(..) => self.column_path(path, term, parts, frame, depth),
            Term::Iterated(it) => self.item_path(path, it, parts, frame, depth),
            Term::Method(method) => self.method_path(path, method, parts, frame, depth),
            Term::Exits(at, exits) if self.record(path, *at, "return")? => {
                self.same_path(path, exits, parts, frame, depth)
            }
            Term::Incoming(span) => self.incoming(path, *span, parts, depth),
            Term::Reference(slot) | Term::Local(slot, _) => {
                self.follow_binding(path, *slot, parts, frame, depth + 1)
            }
            Term::FreshRecord(span, fields) | Term::PartialRecord(span, fields)
                if let Part::Field(key) = step
                    && let Some((at, value)) = fields.get(key)
                    && self.record(path, *span, "immutable_data")?
                    && self.record(path, *at, "field")? =>
            {
                self.trace_value(path, value, tail, frame, depth + 1)
            }
            Term::FreshArray(span, items)
                if self.record(path, *span, "immutable_data")?
                    && self.record(path, *span, "collection")? =>
            {
                self.array_path(path, items, parts, frame, depth)
            }
            Term::Operator("join" | "&&" | "||", p) => {
                self.joined_path(path, p, parts, frame, depth)
            }
            Term::Call(..) => self.result_path(path, term, parts, frame, depth, false),
            Term::Then(at, t)
                if let Term::Call(id, _) = t.as_ref()
                    && let Some((provider, slot)) = self.callee(path, *id, depth)?
                    && self.sites.modules[provider]
                        .defs
                        .asynchronous
                        .contains(&slot)
                    && self.record(path, *at, "global")? =>
            {
                self.result_path(path, t, parts, frame, depth, true)
            }
            Term::Await(t) => self.result_path(path, t, parts, frame, depth, true),
            Term::Projection(inner, key) => {
                let mut chain = vec![Part::Field(key.clone())];
                chain.extend_from_slice(parts);
                self.trace_value(path, inner, &chain, frame, depth + 1)
            }
            Term::Read(slot, key) => {
                let mut chain = vec![Part::Field(key.clone())];
                chain.extend_from_slice(parts);
                self.follow_binding(path, *slot, &chain, frame, depth + 1)
            }
            _ => Ok(UNKNOWN),
        }
    }

    fn joined_path(
        &mut self,
        path: &str,
        pair: &(Term, Term),
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let kind = self.trace_value(path, &pair.0, parts, frame, depth + 1)?;
        if kind == UNKNOWN || self.trace_value(path, &pair.1, parts, frame, depth + 1)? != kind {
            return Ok(UNKNOWN);
        }
        Ok(kind)
    }
    fn result_path(
        &mut self,
        path: &str,
        t: &Term,
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
        awaited: bool,
    ) -> Result<Kind, String> {
        let Term::Call(slot, _) = t else {
            return Ok(UNKNOWN);
        };
        let Some((owner, id)) = self.called(path, *slot, frame, depth)? else {
            return Ok(UNKNOWN);
        };
        let m = &self.sites.modules[owner];
        let Some(summary) = m.defs.functions.get(&id) else {
            return Ok(UNKNOWN);
        };
        let span = m.functions[&id].0;
        if !awaited && summary.asynchronous
            || awaited
                && (!m.profile.is_some_and(|p| p.standard_globals)
                    || !summary
                        .exits
                        .iter()
                        .all(|e| matches!(e, Term::FreshRecord(..) | Term::FreshArray(..)))
                    || !self.record(owner, span, "global")?)
        {
            return Ok(UNKNOWN);
        }
        if !self.record(
            owner,
            span,
            if awaited {
                "async_return"
            } else {
                "record_return"
            },
        )? {
            return Ok(UNKNOWN);
        }
        let child = Self::call_frame(path, summary, t, frame);
        self.same_path(owner, &summary.exits, parts, &child, depth)
    }

    pub(super) fn same_path(
        &mut self,
        path: &str,
        items: &[Term],
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let mut result = None;
        for item in items {
            let k = self.trace_value(path, item, parts, frame, depth + 1)?;
            if k == UNKNOWN || result.is_some_and(|p| p != k) {
                return Ok(UNKNOWN);
            }
            result = Some(k);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}

impl Evaluation<'_> {
    fn stored_element(
        &mut self,
        path: &str,
        slot: u32,
        parts: &[Part],
        depth: u8,
    ) -> Result<Option<Kind>, String> {
        if matches!(parts, [Part::Each | Part::Numeric])
            && let Some(v) = self.stored(
                path,
                slot,
                if matches!(parts, [Part::Each]) {
                    "dense"
                } else {
                    "array"
                },
                "value",
                depth,
            )?
        {
            return Ok(Some(v.domain().only().unwrap_or(UNKNOWN)));
        }

        Ok(None)
    }
}

impl Evaluation<'_> {
    fn array_path(
        &mut self,
        path: &str,
        items: &[Term],
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let Some((step, tail)) = parts.split_first() else {
            return Ok(UNKNOWN);
        };
        match step {
            Part::Field(key)
                if let Ok(i) = key.parse::<usize>()
                    && i.to_string() == *key
                    && let Some(value) = items.get(i) =>
            {
                self.trace_value(path, value, tail, frame, depth + 1)
            }
            Part::Index(i) if let Some(value) = items.get(*i) => {
                self.trace_value(path, value, tail, frame, depth + 1)
            }
            Part::Each => self.same_path(path, items, tail, frame, depth),
            _ => Ok(UNKNOWN),
        }
    }
}
