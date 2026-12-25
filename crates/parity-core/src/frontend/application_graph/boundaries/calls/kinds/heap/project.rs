use super::super::{Evaluation, Frame, Kind, Term, UNKNOWN};
use super::{Allocation, Input};
use std::collections::BTreeSet;

impl Evaluation<'_> {
    pub(in super::super) fn project(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let (owner, id) = if self.sites.modules[path].imports.contains_key(&slot) {
            let Some(pair) = self.sites.locate(path, slot, self.index, self.budget)? else {
                return Ok(UNKNOWN);
            };
            pair
        } else {
            (path, slot)
        };
        if key == "isIntersecting" {
            let kind = self.observer_field(owner, id)?;
            if kind != UNKNOWN {
                return Ok(kind);
            }
        }
        let defs = &self.sites.modules[owner].defs;
        if !key.is_empty()
            && key != "[]"
            && !key.contains('.')
            && defs.parameters.contains_key(&id)
            && frame.previous.is_none_or(|(s, _)| s != id)
        {
            let ty = self.parameter(owner, id, key)?;
            if ty != UNKNOWN {
                return Ok(ty);
            }
        }
        if self.sites.modules[owner]
            .profile
            .is_some_and(|p| p.policy.immutable_data)
        {
            let start = self.trace.len();
            if let Some(kind) = self.row_field(owner, id, key)? {
                return Ok(kind);
            }
            if self.dictionary(owner, id, key, depth)? {
                return Ok("string");
            }
            self.trace.truncate(start);
        }
        if let Some((provider, span, field)) =
            self.sites
                .record_field(owner, id, key, self.index, self.budget)?
            && let Some(kind) = field.primitive()
            && self.record(provider, span, "record_return")?
            && self.record(provider, field.span, "field")?
        {
            return Ok(kind);
        }
        let empty = Frame::default();
        self.project_local(
            owner,
            id,
            key,
            if owner == path { frame } else { &empty },
            depth,
        )
    }

    fn project_local(
        &mut self,
        owner: &str,
        id: u32,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(UNKNOWN);
        }
        self.remaining -= 1;
        let defs = &self.sites.modules[owner].defs;
        if let Some(&component) = defs.prop_objects.get(&id)
            && defs
                .borrowed
                .get(&id)
                .is_some_and(|keys| keys.contains(key))
            && super::super::props::ordinary(key)
        {
            let start = self.trace.len();
            let kind = self.prop(owner, component, key, None, depth + 1)?;
            if kind != UNKNOWN {
                return Ok(kind);
            }
            self.trace.truncate(start);
        }
        if let Some((component, prop)) = defs.props.get(&id)
            && let Some(keys) = defs.borrowed.get(&id)
            && self.sites.modules[owner]
                .profile
                .is_some_and(|p| p.policy.immutable_data)
        {
            return self.prop(
                owner,
                *component,
                prop,
                Some(super::super::props::Read::Field(key, keys)),
                depth + 1,
            );
        }
        if let Some(origins) = defs.arguments.get(&id) {
            let mut joined = None;
            for origin in origins {
                let span = match origin {
                    Input::Source(span, _) | Input::Result(span, ..) => *span,
                    Input::Literal(shape) => shape.span,
                };
                if !self.record(owner, span, "argument")? {
                    return Ok(UNKNOWN);
                }
                let ty = match origin {
                    Input::Result(_, term, keys) => self.project_result(
                        owner,
                        term,
                        key,
                        Some(keys),
                        &Frame::default(),
                        depth + 1,
                    )?,
                    Input::Literal(shape) => {
                        self.field(owner, shape, key, &Frame::default(), depth)?
                    }
                    Input::Source(_, src) => {
                        self.project_local(owner, *src, key, &Frame::default(), depth + 1)?
                    }
                };
                if ty == UNKNOWN || joined.is_some_and(|previous| previous != ty) {
                    return Ok(UNKNOWN);
                }
                joined = Some(ty);
            }
            return Ok(joined.unwrap_or(UNKNOWN));
        }
        if let Some(src) = defs.copies.get(&id) {
            return self.project_local(owner, *src, key, frame, depth + 1);
        }
        if let Some(keys) = defs.borrowed.get(&id)
            && let Some((span, term)) = defs.constants.get(&id)
            && self.record(owner, *span, "binding")?
        {
            return self.project_result(owner, term, key, Some(keys), frame, depth + 1);
        }
        let Some(shape) = defs.aliases.get(&id).and_then(|s| defs.allocations.get(s)) else {
            return Ok(UNKNOWN);
        };
        self.field(owner, shape, key, frame, depth)
    }

    fn field(
        &mut self,
        owner: &str,
        shape: &Allocation,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let Some((span, term)) = shape.data.get(key) else {
            return Ok(UNKNOWN);
        };
        if shape.frozen && !self.record(owner, shape.span, "global")?
            || !self.record(owner, shape.span, "allocation")?
            || !self.record(owner, *span, "field")?
        {
            return Ok(UNKNOWN);
        }
        self.eval(owner, term, frame, depth + 1)
    }
}

impl Evaluation<'_> {
    pub(in super::super) fn project_result(
        &mut self,
        path: &str,
        term: &Term,
        key: &str,
        reads: Option<&BTreeSet<String>>,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(UNKNOWN);
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("record result budget exceeded")?;
        match term {
            Term::FreshRecord(span, fields) => {
                let Some((field, value)) = fields.get(key) else {
                    return Ok(UNKNOWN);
                };
                if reads.is_some_and(|keys| keys.iter().any(|name| !fields.contains_key(name)))
                    || !self.record(path, *span, "allocation")?
                    || !self.record(path, *field, "field")?
                {
                    return Ok(UNKNOWN);
                }
                self.eval(path, value, frame, depth + 1)
            }
            Term::Operator("join" | "&&" | "||", pair) => {
                let left = self.project_result(path, &pair.0, key, reads, frame, depth + 1)?;
                Ok(
                    if left != UNKNOWN
                        && self.project_result(path, &pair.1, key, reads, frame, depth + 1)? == left
                    {
                        left
                    } else {
                        UNKNOWN
                    },
                )
            }
            Term::Call(slot, args) => {
                let Some((provider, id)) =
                    self.sites.locate(path, *slot, self.index, self.budget)?
                else {
                    return Ok(UNKNOWN);
                };
                let m = &self.sites.modules[provider];
                let Some(summary) = m.defs.functions.get(&id) else {
                    return Ok(UNKNOWN);
                };
                if summary.asynchronous
                    || !self.record(provider, m.functions[&id].0, "record_return")?
                {
                    return Ok(UNKNOWN);
                }
                let mut child = Frame {
                    params: &summary.params,
                    ..Frame::default()
                };
                for input in args.iter().take(summary.params.len()) {
                    child.args.push(self.eval(path, input, frame, depth + 1)?);
                }
                let mut result = None;
                for exit in &summary.exits {
                    let kind =
                        self.project_result(provider, exit, key, reads, &child, depth + 1)?;
                    if kind == UNKNOWN || result.is_some_and(|k| k != kind) {
                        return Ok(UNKNOWN);
                    }
                    result = Some(kind);
                }
                Ok(result.unwrap_or(UNKNOWN))
            }
            _ => Ok(UNKNOWN),
        }
    }
}
