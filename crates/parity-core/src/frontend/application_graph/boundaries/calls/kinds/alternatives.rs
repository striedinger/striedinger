use super::{Evaluation, Frame, Index, Kind, Query, Sites, Source, Term, UNKNOWN};

#[derive(Default, Clone, Copy)]
pub(in crate::frontend::application_graph::boundaries) struct Domain {
    pub(in crate::frontend::application_graph::boundaries) payload: Option<Kind>,
    pub(in crate::frontend::application_graph::boundaries) empty: Option<Kind>,
}

impl Domain {
    pub(super) fn single(kind: Kind) -> Self {
        match kind {
            UNKNOWN | "function" => Self::default(),
            "null" | "undefined" => Self {
                empty: Some(kind),
                payload: None,
            },
            _ => Self {
                payload: Some(kind),
                empty: None,
            },
        }
    }

    pub(in crate::frontend::application_graph::boundaries) fn known(self) -> bool {
        self.payload.is_some() || self.empty.is_some()
    }

    pub(in crate::frontend::application_graph::boundaries) fn union(self, other: Self) -> Self {
        let conflict = |a: Option<Kind>, b: Option<Kind>| a.is_some() && b.is_some() && a != b;
        if !self.known()
            || !other.known()
            || conflict(self.payload, other.payload)
            || conflict(self.empty, other.empty)
        {
            return Self::default();
        }
        Self {
            payload: self.payload.or(other.payload),
            empty: self.empty.or(other.empty),
        }
    }
}

impl Evaluation<'_> {
    fn buffer_index(
        &mut self,
        path: &str,
        slot: u32,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Option<Domain>, String> {
        let module = &self.sites.modules[path];
        if let Some((span, _)) = module.defs.constants.get(&slot)
            && module
                .profile
                .is_some_and(|p| p.standard_globals && p.standard_collections)
            && let Some(kind) = self.buffer_kind(path, slot, frame, depth)?
            && self.record(path, *span, "collection")?
        {
            return Ok(Some(Domain {
                payload: Some(kind),
                empty: Some("undefined"),
            }));
        }
        Ok(None)
    }

    pub(super) fn results(
        &mut self,
        path: &str,
        term: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Domain, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(Domain::default());
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("state alternatives budget exceeded")?;
        if let Some(v) = self.read_store(path, term, depth)? {
            return Ok(v.domain());
        }
        match term {
            Term::Method(m) if matches!(m.name.as_str(), "match" | "exec") => {
                self.optional_result(path, term, frame, depth)
            }
            Term::BrowserMaybe(..)
            | Term::Projection(..)
            | Term::OptionalJoin(..)
            | Term::Optional(..) => self.optional_result(path, term, frame, depth),
            Term::Await(inner) => self.settle(path, inner, frame, depth + 1),
            Term::Method(m)
                if self.sites.modules[path]
                    .defs
                    .closed
                    .targets
                    .contains_key(&m.span) =>
            {
                self.method_result(path, m.span)
            }
            Term::Reference(slot) => self.binding_results(path, *slot, frame, depth),
            Term::Method(m)
                if matches!(m.name.as_str(), "at" | "find" | "findLast")
                    && let Term::Reference(slot) | Term::Local(slot, _) = &m.receiver
                    && self.sites.modules[path]
                        .profile
                        .is_some_and(|p| p.standard_collections)
                    && matches!(
                        self.eval(path, &m.receiver, frame, depth + 1)?,
                        "array" | "typed_array"
                    )
                    && let Some(kind) = self.index_element(path, *slot, frame, depth)?
                    && !matches!(kind, "null" | "undefined" | "function" | UNKNOWN)
                    && self.record(path, m.span, "collection")? =>
            {
                Ok(Domain {
                    payload: Some(kind),
                    empty: Some("undefined"),
                })
            }
            Term::Read(slot, key)
                if key.parse::<u32>().is_ok_and(|i| i.to_string() == *key)
                    && let Some(domain) = self.buffer_index(path, *slot, frame, depth)? =>
            {
                Ok(domain)
            }
            Term::Index(span, slot, index)
                if self.eval(path, index, frame, depth + 1)? == "number"
                    && let Some(kind) = self.index_element(path, *slot, frame, depth)?
                    && !matches!(kind, "null" | "undefined" | "function" | UNKNOWN)
                    && self.record(path, *span, "collection")? =>
            {
                Ok(Domain {
                    payload: Some(kind),
                    empty: Some("undefined"),
                })
            }
            Term::Operator(op @ ("join" | "&&" | "||" | "??"), pair) => {
                self.logical_paths(path, op, pair, frame, depth)
            }
            Term::Exits(span, exits) if self.record(path, *span, "return")? => {
                self.paths(path, exits, frame, depth)
            }
            Term::Call(slot, _) | Term::Action(slot) | Term::Initializer(slot) => {
                if let Some((owner, id)) = self.called(path, *slot, frame, depth)? {
                    let m = &self.sites.modules[owner];
                    if let Some(summary) = m.defs.functions.get(&id)
                        && !summary.asynchronous
                        && self.record(owner, m.functions[&id].0, "return")?
                    {
                        let child = Self::call_frame(path, summary, term, frame);
                        return self.paths(owner, &summary.exits, &child, depth);
                    }
                }
                if !matches!(term, Term::Call(..)) {
                    return self.results(path, &Term::Reference(*slot), frame, depth + 1);
                }
                Ok(Domain::single(self.eval(path, term, frame, depth + 1)?))
            }
            _ => Ok(Domain::single(self.eval(path, term, frame, depth + 1)?)),
        }
    }

    fn string_match(
        &mut self,
        path: &str,
        m: &super::lower::Method,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<bool, String> {
        Ok(m.name == "match"
            && self.search_safe(path, m, depth)?
            && self.sites.modules[path]
                .profile
                .is_some_and(|p| p.standard_globals && p.standard_collections)
            && self.receiver_kind(path, &m.receiver, frame, depth)? == "string"
            && self.record(path, m.span, "global")?)
    }

    fn optional_result(
        &mut self,
        path: &str,
        term: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Domain, String> {
        match term {
            Term::Method(m)
                if m.name == "exec"
                    && self.sites.modules[path]
                        .defs
                        .patterns
                        .exec
                        .contains(&m.span)
                    && self.record(path, m.span, "immutable_data")?
                    && self.record(path, m.span, "global")? =>
            {
                Ok(Domain {
                    payload: Some("array"),
                    empty: Some("null"),
                })
            }
            Term::BrowserMaybe(source, call, kind)
                if self.sites.modules[path]
                    .profile
                    .is_some_and(|p| p.browser_globals)
                    && self.record(path, *source, "browser")?
                    && self.record(path, *call, "browser")? =>
            {
                Ok(Domain {
                    payload: Some(kind),
                    empty: Some("null"),
                })
            }
            Term::Projection(receiver, key)
                if let Term::Method(m) = receiver.as_ref()
                    && matches!(
                        m.name.as_str(),
                        "getTracks" | "getVideoTracks" | "getAudioTracks"
                    )
                    && key
                        .parse::<u32>()
                        .is_ok_and(|n| n.to_string() == *key && n < u32::MAX)
                    && self.sites.modules[path]
                        .profile
                        .is_some_and(|p| p.browser_globals && p.standard_collections)
                    && self.receiver_kind(path, &m.receiver, frame, depth)? == "media_stream"
                    && self.record(path, m.span, "browser")?
                    && self.record(path, m.span, "collection")? =>
            {
                Ok(Domain {
                    payload: Some("media_track"),
                    empty: Some("undefined"),
                })
            }
            Term::OptionalJoin(at, receiver)
                if let Term::Method(m) = receiver.as_ref()
                    && self.string_match(path, m, frame, depth)?
                    && self.record(path, *at, "collection")? =>
            {
                Ok(Domain {
                    payload: Some("string"),
                    empty: Some("undefined"),
                })
            }
            Term::Optional(span, receiver, key) => Ok(self
                .optional_field(path, *span, receiver, key, frame, depth + 1)?
                .domain()),
            Term::Method(m) if self.string_match(path, m, frame, depth)? => Ok(Domain {
                payload: Some("array"),
                empty: Some("null"),
            }),
            _ => Ok(Domain::single(self.eval(path, term, frame, depth + 1)?)),
        }
    }

    fn binding_results(
        &mut self,
        path: &str,
        id: u32,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Domain, String> {
        let defs = &self.sites.modules[path].defs;
        if let Some(&(span, domain)) = defs.nullable.get(&id)
            && self.record(path, span, "state")?
        {
            return Ok(domain);
        }
        if let Some((owner, _, _)) = defs.flow.formals.get(&id)
            && let Some((span, _)) = self.sites.modules[path].functions.get(owner)
            && self.file_element(path, id, None, frame, depth)?
            && self.record(path, *span, "argument")?
        {
            return Ok(Domain {
                payload: Some("file"),
                empty: Some("undefined"),
            });
        }
        if let Some((at, source, fields)) = defs.flow.destructured.get(&id)
            && matches!(fields.as_slice(), [super::origins::Part::Index(_)])
            && self.record(path, *at, "binding")?
            && self.file_element(
                path,
                id,
                Some(&defs.flow.initializers[source]),
                frame,
                depth,
            )?
        {
            return Ok(Domain {
                payload: Some("file"),
                empty: Some("undefined"),
            });
        }
        if let Some((at, inner)) = defs
            .flow
            .assigned
            .get(&id)
            .or_else(|| defs.constants.get(&id))
            && self.record(path, *at, "binding")?
        {
            return self.results(path, inner, frame, depth + 1);
        }
        if let Some([(_, Term::Incoming(span))]) = defs.inputs.get(&id).map(Vec::as_slice)
            && !defs.defaults.contains_key(&id)
            && let Some(route) = defs.callbacks.inline.get(span)
        {
            let start = self.trace.len();
            let result =
                self.route_domains(path, std::slice::from_ref(route), 0, None, depth + 1)?;
            if result.known() {
                return Ok(result);
            }
            self.trace.truncate(start);
        }
        Ok(Domain::single(self.eval(
            path,
            &Term::Reference(id),
            frame,
            depth + 1,
        )?))
    }

    fn logical_paths(
        &mut self,
        path: &str,
        op: Kind,
        pair: &(Term, Term),
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Domain, String> {
        let first = self.results(path, &pair.0, frame, depth + 1)?;
        if !first.known() {
            return Ok(first);
        }
        if first.empty.is_none()
            && first.payload.is_some_and(|k| {
                matches!(
                    k,
                    "array"
                        | "typed_array"
                        | "map"
                        | "set"
                        | "record"
                        | "promise"
                        | "regexp"
                        | "date"
                )
            })
            && op == "||"
        {
            return Ok(first);
        }
        if op == "??" && first.empty.is_none() {
            return Ok(first);
        }
        if op == "&&" && first.payload.is_none() {
            return Ok(first);
        }
        let right = self.results(path, &pair.1, frame, depth + 1)?;
        if matches!(op, "||" | "??") {
            return Ok(first
                .payload
                .map_or(right, |k| Domain::single(k).union(right)));
        }
        Ok(super::values::Values::from_domain(first)
            .apply(op, super::values::Values::from_domain(right))
            .domain())
    }

    fn paths(
        &mut self,
        path: &str,
        exits: &[Term],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Domain, String> {
        let mut out = None;
        for exit in exits {
            let next = self.results(path, exit, frame, depth + 1)?;
            let joined = out.map_or(next, |current: Domain| current.union(next));
            if !joined.known() {
                return Ok(joined);
            }
            out = Some(joined);
        }
        Ok(out.unwrap_or_default())
    }
}

impl Sites {
    pub(in super::super) fn alternatives(
        &self,
        path: &str,
        query: &Query,
        prior: Kind,
        index: &Index,
        budget: &mut usize,
        trace: &mut Vec<Source>,
    ) -> Result<Domain, String> {
        if !matches!(query.op, "store" | "=" | "??" | "&&" | "||") {
            return Ok(Domain::default());
        }
        let mut engine = Evaluation {
            sites: self,
            index,
            budget,
            trace,
            heap: vec![],
            remaining: 256,
        };
        let frame = Frame {
            previous: query.previous.map(|s| (s, prior)),
            action_input: Some(prior),
            ..Frame::default()
        };
        let start = engine.trace.len();
        let result = engine.results(path, &query.term, &frame, 0)?;
        if result.known() {
            return Ok(result);
        }
        engine.trace.truncate(start);
        Ok(engine.values(path, &query.term, &frame, 0)?.domain())
    }
}

impl Evaluation<'_> {
    pub(super) fn read_store(
        &mut self,
        path: &str,
        term: &Term,
        depth: u8,
    ) -> Result<Option<super::values::Values>, String> {
        match term {
            Term::Method(m)
                if matches!(
                    m.name.as_str(),
                    "get" | "pop" | "shift" | "at" | "find" | "findLast"
                ) && let Term::Reference(slot) | Term::Local(slot, _) = &m.receiver
                    && let Some(v) = self.stored(
                        path,
                        *slot,
                        if m.name == "get" { "map" } else { "array" },
                        "value",
                        depth,
                    )?
                    && self.record(path, m.span, "collection")? =>
            {
                Ok(Some(v.join(super::values::Values::one("undefined"))))
            }
            Term::Read(slot, key)
                if key.parse::<u32>().is_ok_and(|i| i.to_string() == *key)
                    && let Some(v) = self.stored(path, *slot, "array", "value", depth)? =>
            {
                Ok(Some(v.join(super::values::Values::one("undefined"))))
            }
            Term::Read(slot, key)
                if let Some(v) = self.stored(path, *slot, "record", key, depth)? =>
            {
                Ok(Some(v))
            }

            _ => Ok(None),
        }
    }
}
