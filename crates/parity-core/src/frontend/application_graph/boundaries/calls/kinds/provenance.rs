use super::{
    Evaluation, Expression, Frame, Kind, Semantic, Term, UNKNOWN,
    lower::{Method, block},
    origins::Part,
};

pub(super) fn transform(sem: &Semantic<'_>, value: &Expression<'_>) -> Option<Vec<Term>> {
    let body = match value.without_parentheses() {
        Expression::ArrowFunctionExpression(f) if !f.r#async => {
            if let Some(expr) = f.get_expression() {
                return Some(vec![Term::lower(sem, expr)]);
            }
            f.get_function_body()?
        }
        Expression::FunctionExpression(f) if !f.r#async && !f.generator => f.body.as_ref()?,
        _ => return None,
    };
    let mut exits = vec![];
    (block(sem, &body.statements, &mut exits, 0, &mut 128)? && !exits.is_empty()).then_some(exits)
}

impl Evaluation<'_> {
    pub(super) fn method_path(
        &mut self,
        path: &str,
        m: &Method,
        parts: &[Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let module = &self.sites.modules[path];
        if !self.record(path, m.span, "collection")? {
            return Ok(UNKNOWN);
        }
        let name = m.name.as_str();
        let flow = &module.defs.flow;
        let intrinsic = flow.sequences.get(&m.span);
        let exits = flow.transforms.get(&m.span).or(intrinsic);
        if intrinsic.is_some() && !self.record(path, m.span, "global")? {
            return Ok(UNKNOWN);
        }
        match (name, parts) {
            ("fill" | "copyWithin" | "reverse" | "sort", [Part::Numeric | Part::Each])
                if matches!(m.receiver, Term::Global(_, "typed_array")) =>
            {
                self.trace_value(path, &m.receiver, parts, frame, depth + 1)
            }
            ("find" | "findLast", [Part::Field(_) | Part::Index(_), ..]) if exits.is_some() => {
                let mut chain = vec![Part::Each];
                chain.extend_from_slice(parts);
                self.trace_value(path, &m.receiver, &chain, frame, depth + 1)
            }
            ("filter", [Part::Each, ..]) if exits.is_some() => {
                self.trace_value(path, &m.receiver, parts, frame, depth + 1)
            }
            ("slice" | "toReversed" | "toSorted", [Part::Each, ..]) => {
                self.trace_value(path, &m.receiver, parts, frame, depth + 1)
            }
            ("map" | "flatMap", [Part::Each, tail @ ..])
                if self.eval(path, &m.receiver, frame, depth + 1)? == "typed_array"
                    && name == "map"
                    && tail.is_empty() =>
            {
                self.trace_value(path, &m.receiver, parts, frame, depth + 1)
            }
            ("map" | "flatMap", [Part::Each, tail @ ..])
                if self.eval(path, &m.receiver, frame, depth + 1)? == "array"
                    && let Some(exits) = exits
                    && self.trace_value(path, &m.receiver, &[Part::Each], frame, depth + 1)?
                        != UNKNOWN
                    && self.record(path, m.span, "return")? =>
            {
                let projection = if name == "flatMap" { parts } else { tail };
                self.same_path(path, exits, projection, frame, depth)
            }
            ("split", [Part::Each])
                if m.arguments.as_ref().is_some_and(|args| {
                    m.split_strings
                        || args.is_empty()
                        || matches!(args.first(), Some(Term::Text(_) | Term::Value("string")))
                }) && module.profile.is_some_and(|p| p.standard_globals)
                    && self.record(path, m.span, "global")?
                    && self.eval(path, &m.receiver, frame, depth + 1)? == "string" =>
            {
                Ok("string")
            }
            _ => Ok(UNKNOWN),
        }
    }
}

use super::{Bindings, Index, Sites, bytes, operations::unbound};
use oxc_ast::ast::CallExpression;
use std::collections::BTreeSet;

impl Bindings {
    pub(super) fn sequence(&mut self, sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<()> {
        let Expression::StaticMemberExpression(m) = call.callee.without_parentheses() else {
            return None;
        };
        if m.optional || call.optional {
            return None;
        }
        if matches!(
            m.property.name.as_str(),
            "at" | "includes" | "indexOf" | "slice" | "join" | "entries"
        ) {
            self.defs.flow.observers.insert(bytes(m.span));
        }
        if m.property.name == "includes" {
            self.defs.flow.traversals.insert(bytes(m.span));
        }
        self.fold_callback(sem, call);
        let global = unbound(sem, &m.object);
        let results = match (global, m.property.name.as_str(), call.arguments.as_slice()) {
            (Some(name), "from" | "of", _) if super::operations::typed_array(name) => {
                self.defs.flow.buffers.insert(
                    bytes(call.span),
                    if name.starts_with("Big") {
                        "bigint"
                    } else {
                        "number"
                    },
                );
                return Some(());
            }
            (Some("Array"), "from", [arg]) => {
                self.defs
                    .flow
                    .copied
                    .insert(bytes(call.span), Term::lower(sem, arg.as_expression()?));
                return Some(());
            }
            (Some("Object"), "keys" | "getOwnPropertyNames", [_])
            | (Some("Intl"), "supportedValuesOf", [_]) => vec![Term::Value("string")],
            (Some("Object"), "entries", [_]) => vec![Term::FreshArray(
                bytes(call.span),
                vec![Term::Value("string"), Term::Value(UNKNOWN)],
            )],
            (Some("Array"), "from", [first, mapper])
                if first.as_expression().is_some()
                    && super::super::dispatch::callback::callback_params(
                        sem,
                        mapper.as_expression()?,
                    )
                    .is_some() =>
            {
                self.array_from_callback(
                    sem,
                    call,
                    first.as_expression()?,
                    mapper.as_expression()?,
                );
                transform(sem, mapper.as_expression()?)?
            }
            (_, "map", [mapper]) | (Some("Array"), "from", [_, mapper])
                if call.arguments.iter().all(|v| v.as_expression().is_some()) =>
            {
                let kind = match unbound(sem, mapper.as_expression()?)? {
                    "Number" | "parseFloat" | "parseInt" => "number",
                    "String" => "string",
                    "Boolean" => "boolean",
                    "BigInt" => "bigint",
                    _ => return None,
                };
                self.defs.flow.traversals.insert(bytes(m.span));
                vec![Term::Value(kind)]
            }
            _ => return None,
        };
        self.defs.flow.sequences.insert(bytes(call.span), results);
        Some(())
    }

    fn readable(&self, id: u32) -> bool {
        let d = &self.defs;
        !self.effects.dynamic
            && !d.rows.written.contains(&id)
            && (!d.rows.escaped.contains(&id) || d.flow.forwarded.contains(&id))
            && d.flow
                .receivers
                .get(&id)
                .is_none_or(|s| s.len() <= 32 && s.is_subset(&d.flow.traversals))
    }
}

impl Sites {
    pub(in super::super) fn link_literals(
        &mut self,
        index: &Index,
        budget: &mut usize,
    ) -> Result<(), String> {
        self.link_forwarded(index, budget)?;
        let opaque = self.opaque_modules(index, |_, _, _| false);
        let mut linked = BTreeSet::new();
        for (path, m) in &self.modules {
            if opaque.contains(path.as_str())
                || !m.profile.is_some_and(|p| {
                    p.standard_collections && p.policy.immutable_data && p.policy.closed_collections
                })
            {
                continue;
            }
            for &slot in m.exports.values() {
                if m.readable(slot)
                    && matches!(
                        m.defs.constants.get(&slot),
                        Some((_, Term::FreshArray(..) | Term::FreshRecord(..)))
                    )
                {
                    linked.insert((path.as_str(), slot));
                }
            }
        }
        if linked.is_empty() {
            return Ok(());
        }
        for (path, m) in &self.modules {
            for &slot in m.imports.keys() {
                if !m.readable(slot)
                    && let Some(target) = self.locate(path, slot, index, budget)?
                {
                    linked.remove(&target);
                }
            }
        }
        let linked: Vec<_> = linked
            .into_iter()
            .map(|(path, slot)| (path.to_owned(), slot))
            .collect();
        for (path, slot) in linked {
            self.modules
                .get_mut(&path)
                .ok_or("missing literal provider")?
                .defs
                .flow
                .linked
                .insert(slot);
        }
        Ok(())
    }
}

impl Bindings {
    pub(in super::super) fn array_exits(&self, slot: u32) -> Option<Vec<([u32; 2], Kind)>> {
        if !self.profile.is_some_and(|p| {
            p.standard_globals && p.standard_collections && p.policy.immutable_data
        }) {
            return None;
        }
        let summary = self.defs.functions.get(&slot)?;
        if summary.asynchronous {
            return None;
        }
        summary
            .exits
            .iter()
            .map(|term| match term {
                Term::FreshArray(span, _) | Term::Global(span, "array") => Some((*span, "array")),
                Term::Reference(id) => self
                    .defs
                    .array(*id)
                    .or_else(|| {
                        let (span, domain) = self.defs.nullable.get(id)?;
                        (domain.payload == Some("array")).then_some(*span)
                    })
                    .map(|span| (span, "state")),
                _ => None,
            })
            .collect()
    }
}

impl Sites {
    fn link_forwarded(&mut self, index: &Index, budget: &mut usize) -> Result<(), String> {
        use super::super::Target;
        use std::collections::BTreeMap;
        let mut edges = BTreeMap::new();
        for (path, m) in &self.modules {
            if m.defs.flow.prop_uses.is_empty() {
                continue;
            }
            let targets = m
                .calls
                .iter()
                .filter_map(|site| match site.target {
                    Target::Slot(id) if site.jsx => Some((site.span, id)),
                    _ => None,
                })
                .collect::<BTreeMap<_, _>>();
            for (&slot, (at, name)) in &m.defs.flow.prop_uses {
                let Some(&target) = targets.get(at) else {
                    continue;
                };
                let Some((owner, id)) = self.locate(path, target, index, budget)? else {
                    continue;
                };
                let dest = &self.modules[owner];
                let Some(callers) = dest.forwarded.immutable_callers(id) else {
                    continue;
                };
                if !callers.iter().any(|(p, site)| p == path && site == at) {
                    continue;
                }
                let Some((span, _)) = dest.functions.get(&id) else {
                    continue;
                };
                if dest
                    .effects
                    .arguments
                    .range(span[0]..span[1])
                    .next()
                    .is_some()
                {
                    continue;
                }
                let mut params = dest
                    .defs
                    .props
                    .range(span[0]..span[1])
                    .filter(|(_, (component, key))| *component == id && key == name);
                if let Some((&param, _)) = params.next()
                    && params.next().is_none()
                {
                    edges.insert((path.as_str(), slot), (owner, param));
                }
            }
        }
        let mut valid = vec![];
        for &(path, id) in edges.keys() {
            let mut cursor = (path, id);
            for _ in 0..8 {
                *budget = budget
                    .checked_sub(1)
                    .ok_or("prop forwarding budget exceeded")?;
                let Some(&(p, slot)) = edges.get(&cursor) else {
                    break;
                };
                let m = &self.modules[p];
                if m.defs.rows.written.contains(&slot) {
                    break;
                }
                if m.readable(slot) {
                    valid.push((path.to_owned(), id));
                    break;
                }
                cursor = (p, slot);
            }
        }
        for (path, id) in valid {
            self.modules
                .get_mut(&path)
                .ok_or("missing prop provider")?
                .defs
                .flow
                .forwarded
                .insert(id);
        }
        Ok(())
    }
}
