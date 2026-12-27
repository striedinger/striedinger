use super::{Domain, Evaluation, Frame, Kind, Range, Term, UNKNOWN};

impl Domain {
    pub(super) fn only(self) -> Option<Kind> {
        if self.payload.is_some() && self.empty.is_some() {
            None
        } else {
            self.payload.or(self.empty)
        }
    }
}

impl Evaluation<'_> {
    pub(super) fn restricted(
        &mut self,
        path: &str,
        slot: u32,
        span: Range,
        which: Kind,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let start = self.trace.len();
        let k = self.reference(path, slot, frame, depth)?;
        if k != UNKNOWN {
            return Ok(k);
        }
        self.trace.truncate(start);
        let d = self.results(path, &Term::Reference(slot), frame, depth + 1)?;
        if let (Some(payload), Some(empty)) = (d.payload, d.empty)
            && (which == "both" || empty == which)
            && self.record(path, span, "guard")?
        {
            return Ok(payload);
        }
        Ok(UNKNOWN)
    }

    pub(super) fn settlements(
        &mut self,
        path: &str,
        items: &[Term],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Domain, String> {
        let mut out = None;
        for t in items {
            let next = self.settle(path, t, frame, depth + 1)?;
            let joined = out.map_or(next, |p: Domain| p.union(next));
            if !joined.known() {
                return Ok(joined);
            }
            out = Some(joined);
        }
        Ok(out.unwrap_or_default())
    }

    fn settle_call(
        &mut self,
        path: &str,
        slot: u32,
        t: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Domain, String> {
        let Some((owner, id)) = self.called(path, slot, frame, depth)? else {
            return Ok(Domain::default());
        };
        let provider = &self.sites.modules[owner];
        let Some(summary) = provider.defs.functions.get(&id) else {
            return Ok(Domain::default());
        };
        if !self.record(
            owner,
            provider.functions[&id].0,
            if summary.asynchronous {
                "async_return"
            } else {
                "return"
            },
        )? {
            return Ok(Domain::default());
        }
        let child = Self::call_frame(path, summary, t, frame);
        self.settlements(owner, &summary.exits, &child, depth)
    }
    pub(super) fn settle(
        &mut self,
        path: &str,
        t: &Term,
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
            .ok_or("async result budget exceeded")?;
        let m = &self.sites.modules[path];
        let standard = m.profile.is_some_and(|p| p.standard_globals);
        if standard
            && let Term::Reference(id) = t
            && let Some((caller, arg, owner)) = frame.awaited(m, *id)
            && self.record(path, owner, "argument")?
        {
            return self.settle(caller.path, arg, caller.parent, depth + 1);
        }
        match t {
            Term::Call(slot, _) => self.settle_call(path, *slot, t, frame, depth),
            Term::Operator("join", p) => {
                let a = self.settle(path, &p.0, frame, depth + 1)?;
                if !a.known() {
                    return Ok(a);
                }
                Ok(a.union(self.settle(path, &p.1, frame, depth + 1)?))
            }
            Term::Reference(id) | Term::Local(id, _) if m.defs.builders.contains_key(id) => {
                Ok(Domain::single(self.built(path, *id, frame, depth, &[])?))
            }
            Term::Reference(id)
                if standard
                    && let Some((span, inner)) = m.defs.constants.get(id)
                    && self.record(path, *span, "binding")? =>
            {
                if matches!(inner, Term::WebPromise(..))
                    || matches!(inner, Term::Call(..))
                        && self.eval(path, inner, frame, depth + 1)? == "promise"
                        && self.record(path, *span, "global")?
                {
                    self.settle(path, inner, frame, depth + 1)
                } else {
                    Ok(Domain::single(Self::fulfilled(self.eval(
                        path,
                        inner,
                        frame,
                        depth + 1,
                    )?)))
                }
            }
            Term::WebPromise(span, k) | Term::WebResult(span, k) => {
                Ok(Domain::single(self.web_result(path, *span, k)?))
            }
            Term::Global(span, "typed_array" | "array_buffer" | "data_view")
            | Term::Browser(span, "blob" | "offscreen_canvas")
                if standard
                    && m.defs.constructors.contains(span)
                    && m.profile.is_some_and(|p| p.standard_collections)
                    && self.record(path, *span, "collection")? =>
            {
                Ok(Domain::single(self.eval(path, t, frame, depth + 1)?))
            }
            Term::FreshRecord(span, _) | Term::Factory(span)
                if standard
                    && (matches!(t, Term::FreshRecord(..))
                        || m.defs.methods.plain.contains(span))
                    && self.record(path, *span, "global")? =>
            {
                Ok(Domain::single("record"))
            }
            Term::FreshArray(span, _)
                if standard
                    && m.profile.is_some_and(|p| p.standard_collections)
                    && self.record(path, *span, "fresh_array")? =>
            {
                Ok(Domain::single("array"))
            }
            Term::Await(arg) => self.settle(path, arg, frame, depth + 1),
            _ => Ok(Domain::single(Self::fulfilled(self.eval(
                path,
                t,
                frame,
                depth + 1,
            )?))),
        }
    }
}

impl<'a> Frame<'a> {
    fn awaited(
        &self,
        m: &super::Bindings,
        id: u32,
    ) -> Option<(&super::origins::Caller<'a>, &Term, Range)> {
        let (owner, index, parts) = m.defs.flow.formals.get(&id)?;
        let caller = self.caller.as_ref()?;
        (m.defs.callbacks.awaited.contains(&id) && parts.is_empty() && caller.function == *owner)
            .then_some((caller, caller.args.get(*index)?, m.functions[owner].0))
    }
}
