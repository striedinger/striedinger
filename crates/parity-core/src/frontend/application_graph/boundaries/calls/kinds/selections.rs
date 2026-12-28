use super::{
    AstKind, BindingIdentifier, BindingPattern, Evaluation, Frame, GetSpan, Kind, Semantic, Term,
    UNKNOWN, origins::Part,
};

pub(super) fn private(sem: &Semantic<'_>, id: &BindingIdentifier<'_>) -> bool {
    let Some(sym) = id.symbol_id.get() else {
        return false;
    };
    let nodes = sem.nodes();
    let mut indexed = false;
    for (i, r) in sem.scoping().get_resolved_references(sym).enumerate() {
        let AstKind::ComputedMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
            return false;
        };
        if i >= 32 || m.optional || m.object.span() != nodes.kind(r.node_id()).span() {
            return false;
        }
        let expr = match nodes.parent_kind(m.node_id.get()) {
            AstKind::LogicalExpression(l)
                if l.operator.as_str() == "??" && l.left.span() == m.span =>
            {
                l.node_id.get()
            }
            _ => m.node_id.get(),
        };
        let AstKind::VariableDeclarator(d) = nodes.parent_kind(expr) else {
            return false;
        };
        if d.init
            .as_ref()
            .is_none_or(|e| e.span() != nodes.kind(expr).span())
        {
            return false;
        }
        match &d.id {
            BindingPattern::ArrayPattern(p)
                if p.rest.is_none()
                    && p.elements
                        .iter()
                        .flatten()
                        .all(|e| matches!(e, BindingPattern::BindingIdentifier(_))) => {}
            BindingPattern::ObjectPattern(p)
                if p.rest.is_none()
                    && p.properties.iter().all(|e| {
                        crate::frontend::emitted_jsx::name(&e.key).is_some()
                            && matches!(e.value, BindingPattern::BindingIdentifier(_))
                    }) => {}
            _ => return false,
        }
        indexed = true;
    }
    indexed
}

impl Evaluation<'_> {
    pub(super) fn selected_path(
        &mut self,
        path: &str,
        term: &Term,
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let (lhs, fallback) = if let Term::Operator("??", pair) = term {
            (&pair.0, Some(&pair.1))
        } else {
            (term, None)
        };
        let Term::Index(at, slot, index) = lhs else {
            return Ok(UNKNOWN);
        };
        let defs = &self.sites.modules[path].defs;
        if !defs.flow.selections.contains(slot)
            || parts.len() != 1
            || matches!(parts,[Part::Field(key)] if !super::props::ordinary(key))
            || !self.record(path, *at, "immutable_data")?
        {
            return Ok(UNKNOWN);
        }
        let Some((binding, source)) = defs.constants.get(slot) else {
            return Ok(UNKNOWN);
        };
        if !self.record(path, *binding, "binding")? {
            return Ok(UNKNOWN);
        }
        let kind = if let Term::FreshRecord(_, fields) = source {
            let Some(names) = self.names(path, index, frame, depth + 1)? else {
                return Ok(UNKNOWN);
            };
            let mut result = None;
            for name in names {
                let Some((span, value)) = fields.get(&name) else {
                    return Ok(UNKNOWN);
                };
                if !matches!(value, Term::FreshArray(..) | Term::FreshRecord(..))
                    || !super::props::ordinary(&name)
                    || !self.record(path, *span, "field")?
                {
                    return Ok(UNKNOWN);
                }
                let k = self.trace_value(path, value, parts, frame, depth + 1)?;
                if k == UNKNOWN || result.is_some_and(|prev| prev != k) {
                    return Ok(UNKNOWN);
                }
                result = Some(k);
            }
            result.unwrap_or(UNKNOWN)
        } else {
            if self.eval(path, index, frame, depth + 1)? != "number"
                || !self.record(path, *at, "collection")?
            {
                return Ok(UNKNOWN);
            }
            self.fresh_rows(path, source, parts, frame, depth + 1)?
        };
        if kind != UNKNOWN
            && let Some(other) = fallback
            && self.trace_value(path, other, parts, frame, depth + 1)? != kind
        {
            return Ok(UNKNOWN);
        }
        Ok(kind)
    }

    fn fresh_rows(
        &mut self,
        path: &str,
        source: &Term,
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if depth >= 16 || self.remaining == 0 {
            return Ok(UNKNOWN);
        }
        self.remaining -= 1;
        let m = &self.sites.modules[path];
        let rows = match source {
            Term::FreshArray(at, items) if self.record(path, *at, "allocation")? => items,
            Term::Global(at, "array")
                if m.profile.is_some_and(|p| p.standard_globals)
                    && self.record(path, *at, "global")? =>
            {
                let Some(items) = m.defs.flow.sequences.get(at) else {
                    return Ok(UNKNOWN);
                };
                items
            }
            Term::Call(slot, _) => {
                let Some((provider, id)) = self.callee(path, *slot, depth)? else {
                    return Ok(UNKNOWN);
                };
                let owner = &self.sites.modules[provider];
                let Some(summary) = owner.defs.functions.get(&id) else {
                    return Ok(UNKNOWN);
                };
                if summary.asynchronous
                    || !self.record(provider, owner.functions[&id].0, "record_return")?
                {
                    return Ok(UNKNOWN);
                }
                let child = Self::call_frame(path, summary, source, frame);
                let mut result = None;
                for exit in &summary.exits {
                    let k = self.fresh_rows(provider, exit, parts, &child, depth + 1)?;
                    if k == UNKNOWN || result.is_some_and(|prev| prev != k) {
                        return Ok(UNKNOWN);
                    }
                    result = Some(k);
                }
                return Ok(result.unwrap_or(UNKNOWN));
            }
            _ => return Ok(UNKNOWN),
        };
        if !rows
            .iter()
            .all(|t| matches!(t, Term::FreshArray(..) | Term::FreshRecord(..)))
        {
            return Ok(UNKNOWN);
        }
        self.same_path(path, rows, parts, frame, depth)
    }
}
