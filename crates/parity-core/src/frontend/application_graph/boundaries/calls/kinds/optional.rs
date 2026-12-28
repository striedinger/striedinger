use super::{Evaluation, Frame, Range, Term, origins::Part, values::Values};

impl Evaluation<'_> {
    pub(super) fn optional_field(
        &mut self,
        path: &str,
        span: Range,
        receiver: &Term,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Values, String> {
        let module = &self.sites.modules[path];
        if depth >= 24
            || self.remaining == 0
            || !module
                .profile
                .is_some_and(|p| p.standard_collections && p.policy.immutable_data)
            || !self.record(path, span, "immutable_data")?
        {
            return Ok(Values::Top);
        }
        self.remaining -= 1;
        if let Term::Reference(id) = receiver
            && let Some(kind) = self.table_field(path, *id, key, depth)?
        {
            return Ok(Values::one(kind));
        }
        match receiver {
            Term::Method(m)
                if m.name == "exec"
                    && module.profile.is_some_and(|p| p.standard_globals)
                    && (matches!(m.receiver, Term::Value("regexp"))
                        || module.defs.patterns.exec.contains(&m.span))
                    && key
                        .parse::<u32>()
                        .is_ok_and(|i| i.to_string() == key && i < u32::MAX)
                    && self.record(path, m.span, "global")?
                    && self.record(path, span, "collection")? =>
            {
                Ok(Values::one("string").join(Values::one("undefined")))
            }
            Term::Value("null" | "undefined") => Ok(Values::one("undefined")),
            Term::Operator("join", pair) => {
                let a = self.optional_field(path, span, &pair.0, key, frame, depth + 1)?;
                let b = self.optional_field(path, span, &pair.1, key, frame, depth + 1)?;
                Ok(a.join(b))
            }
            Term::FreshRecord(allocation, fields) | Term::PartialRecord(allocation, fields) => {
                let Some((at, value)) = fields.get(key) else {
                    return Ok(Values::Top);
                };
                if !self.record(path, *allocation, "allocation")?
                    || !self.record(path, *at, "field")?
                {
                    return Ok(Values::Top);
                }
                self.values(path, value, frame, depth + 1)
            }
            Term::Reference(slot) | Term::Local(slot, _)
                if !module.effects.exports.contains(slot)
                    && let Some((at, term)) = module.defs.constants.get(slot)
                    && self.path_allowed(path, *slot, &[Part::Field(key.to_owned())], depth)?
                    && self.record(path, *at, "binding")? =>
            {
                self.optional_field(path, span, term, key, frame, depth + 1)
            }
            Term::Call(id, _)
                if let Some((owner, slot)) = self.called(path, *id, frame, depth)?
                    && let Some(summary) = self.sites.modules[owner].defs.functions.get(&slot)
                    && !summary.asynchronous
                    && self.record(
                        owner,
                        self.sites.modules[owner].functions[&slot].0,
                        "return",
                    )? =>
            {
                let child = Self::call_frame(path, summary, receiver, frame);
                let mut result = Values::BOTTOM;
                for exit in &summary.exits {
                    result = result.join(self.optional_field(
                        owner,
                        self.sites.modules[owner].functions[&slot].0,
                        exit,
                        key,
                        &child,
                        depth + 1,
                    )?);
                }
                Ok(result)
            }
            _ => {
                let source = self.values(path, receiver, frame, depth + 1)?;
                self.optional_kind(path, span, key, source)
            }
        }
    }

    fn optional_kind(
        &mut self,
        path: &str,
        span: Range,
        key: &str,
        source: Values,
    ) -> Result<Values, String> {
        let Values::Set(kinds, n) = source else {
            return Ok(Values::Top);
        };
        let mut v = Values::BOTTOM;
        for &kind in &kinds[..n] {
            let k = match (kind, key) {
                ("undefined" | "null", _) => "undefined",
                ("array" | "string", "length") => "number",
                ("typed_array", "length" | "byteLength" | "byteOffset")
                | ("map" | "set", "size")
                | ("array_buffer", "byteLength")
                    if self.record(path, span, "collection")? =>
                {
                    "number"
                }
                _ => return Ok(Values::Top),
            };
            v = v.join(Values::one(k));
        }
        Ok(v)
    }
}
