mod predicate;
mod receivers;
mod rows;

use super::{BTreeMap, BTreeSet, Effects, Hop, Index, Input, Range, Sites, Walk, bytes, read};
use oxc_ast::ast::Expression;
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use predicate::Predicate;
use rows::{Keys, Origin, Receiver, Rows, Shared};
use serde::Serialize;

type Destination = (u32, Input);
type Step = (String, Range, &'static str);

#[derive(Default)]
pub(super) struct Registry {
    predicates: BTreeMap<Range, Predicate>,
    destinations: BTreeMap<Range, Destination>,
    inputs: BTreeMap<Range, BTreeMap<Input, (u32, Origin)>>,
    shared: BTreeMap<u32, Shared>,
    builders: BTreeMap<u32, Rows>,
    arrays: BTreeMap<u32, Range>,
    states: BTreeSet<u32>,
    readers: BTreeSet<(Range, Input)>,
    dependencies: BTreeMap<u32, Option<Vec<Destination>>>,
    forwards: BTreeSet<u32>,
}

#[derive(Clone, Serialize)]
pub(super) struct Evidence {
    input: Input,
    predicate: Predicate,
    sources: Vec<Step>,
}

impl Effects {
    fn search_enabled(&self) -> bool {
        self.closed && self.collections && self.react_events
    }

    pub(super) fn record_match(&mut self, sem: &Semantic<'_>, value: &Expression<'_>) {
        if self.search_enabled()
            && let Some((r, p)) = predicate::lower(sem, value)
        {
            self.search.predicates.insert(r, p);
        }
    }

    pub(super) fn record_input(
        &mut self,
        sem: &Semantic<'_>,
        expr: &Expression<'_>,
        slot: u32,
        input: &Input,
        span: Range,
    ) {
        if !self.search_enabled() {
            return;
        }
        let e = expr.without_parentheses();
        if read(sem.scoping(), e).is_some() || matches!(e, Expression::ArrayExpression(_)) {
            self.search
                .destinations
                .insert(bytes(e.span()), (slot, input.clone()));
        }
        if matches!(input, Input::Prop(_))
            && let Some(origin) = Origin::lower(sem, e, self)
        {
            self.search
                .inputs
                .entry(span)
                .or_default()
                .insert(input.clone(), (slot, origin));
        }
    }
}

struct Resolver<'a> {
    sites: &'a Sites,
    index: &'a Index,
    via: &'a [Hop],
    root: &'a str,
    budget: &'a mut usize,
    pending: Option<Range>,
    sources: Vec<Step>,
}

impl<'a> Resolver<'a> {
    fn step(&mut self, path: &str, span: Range, rule: &'static str) -> Result<(), String> {
        *self.budget = self
            .budget
            .checked_sub(path.len() + 64)
            .ok_or("matched row evidence budget exceeded")?;
        self.sources.push((path.to_owned(), span, rule));
        Ok(())
    }

    fn caller(&self, depth: usize) -> &'a str {
        depth
            .checked_sub(1)
            .map_or(self.root, |i| self.via[i].provider.as_str())
    }

    fn origin(&self, depth: usize, slot: u32) -> Option<(&'a Input, u32, &'a Origin)> {
        let hop = self.via.get(depth)?;
        let effects = &self.sites.modules[&hop.provider].effects;
        let (decl, input) = effects.formals.get(&slot)?;
        if *decl != hop.declaration || !matches!(hop.input, Input::Prop(_)) {
            return None;
        }
        let registry = &self.sites.modules[self.caller(depth)].effects.search;
        let (target, origin) = registry.inputs.get(&hop.call)?.get(input)?;
        Some((input, *target, origin))
    }

    fn receiver(
        &mut self,
        mut path: &'a str,
        mut slot: u32,
        depth: Option<usize>,
    ) -> Result<bool, String> {
        let module = &self.sites.modules[path];
        if let Some(formal) = module.effects.formals.get(&slot) {
            let Some(i) = depth else { return Ok(false) };
            if !module.effects.search.readers.contains(formal) {
                return Ok(false);
            }
            let Some((_, _, origin)) = self.origin(i, slot) else {
                return Ok(false);
            };
            path = self.caller(i);
            self.step(path, self.via[i].call, "forward")?;
            match origin {
                Origin::Local(parent) => slot = *parent,
                Origin::Field(record, key) => {
                    let Some((owner, span, array)) =
                        self.sites
                            .record_array(path, *record, key, self.index, self.budget)?
                    else {
                        return Ok(false);
                    };
                    self.step(owner, span, "record")?;
                    self.step(owner, array, "array_field")?;
                    return Ok(true);
                }
                _ => return Ok(false),
            }
        }
        let m = &self.sites.modules[path];
        if let Some(&span) = m.origins.filtered.get(&slot) {
            self.step(path, span, "finite_lookup")?;
            return Ok(true);
        }
        if m.effects.search.states.contains(&slot)
            && let Some(span) = m.defs.array(slot)
        {
            self.step(path, span, "state")?;
            return Ok(true);
        }
        if m.imports.contains_key(&slot) {
            let Some((provider, id)) = self.sites.locate(path, slot, self.index, self.budget)?
            else {
                return Ok(false);
            };
            path = provider;
            slot = id;
        }
        let Some(&span) = self.sites.modules[path].effects.search.arrays.get(&slot) else {
            return Ok(false);
        };
        self.step(path, span, "array")?;
        Ok(true)
    }

    fn field(&mut self, path: &'a str, id: u32, key: &str) -> Result<bool, String> {
        if let Some(history) = self.sites.modules[path].origins.histories.get(&id)
            && history.fields.contains(key)
            && self.sources.len() + history.writes.len() < 32
        {
            self.step(path, history.span, "history")?;
            for &write in &history.writes {
                self.step(path, write, "snapshot")?;
            }
            return Ok(true);
        }
        if let Some((owner, span, source)) =
            self.sites
                .record_array(path, id, key, self.index, self.budget)?
        {
            self.step(owner, span, "record")?;
            self.step(owner, source, "array_field")?;
            return Ok(true);
        }
        if let Some((owner, selector, table)) =
            self.sites
                .lookup_array(path, id, key, self.index, self.budget)?
        {
            self.step(&owner, selector, "record")?;
            self.step(&owner, table, "array_field")?;
            return Ok(true);
        }
        Ok(false)
    }

    fn produced(&mut self, path: &'a str, slot: u32, at: Range) -> Result<bool, String> {
        let Some((owner, id)) = self.sites.locate(path, slot, self.index, self.budget)? else {
            return Ok(false);
        };
        let provider = &self.sites.modules[owner];
        let Some(sources) = provider.array_exits(id) else {
            return Ok(false);
        };
        self.step(path, at, "map")?;
        self.step(owner, provider.functions[&id].0, "builder")?;
        for (span, rule) in sources {
            self.step(owner, span, rule)?;
        }
        Ok(true)
    }

    fn verify(&mut self, mut depth: usize, mut slot: u32, mut keys: Keys) -> Result<bool, String> {
        loop {
            let Some((input, target, mut origin)) = self.origin(depth, slot) else {
                return Ok(false);
            };
            let mut path = self.caller(depth);
            let registry = &self.sites.modules[path].effects.search;
            if let Origin::Extended(_, prefix) = origin
                && !keys.is_subset(prefix)
            {
                return Ok(false);
            }
            if let Origin::Local(id) | Origin::Extended(id, _) = origin {
                if registry.forwards.contains(id) && depth > 0 {
                    self.step(path, self.via[depth].call, "forward")?;
                    slot = *id;
                    depth -= 1;
                    continue;
                }
                let Some(shared) = registry.shared.get(id) else {
                    return Ok(false);
                };
                let dest = (target, input.clone());
                if !shared
                    .uses
                    .iter()
                    .all(|r| registry.destinations.get(r) == Some(&dest))
                {
                    return Ok(false);
                }
                keys.extend(shared.reads.iter().cloned());
                origin = &shared.origin;
                self.step(path, self.via[depth].call, "shared")?;
            }
            let (rows, frame) = match origin {
                Origin::Fresh(rows) => (rows, depth.checked_sub(1)),
                Origin::Builder(builder, reads) => {
                    let Some((owner, id)) =
                        self.sites.locate(path, *builder, self.index, self.budget)?
                    else {
                        return Ok(false);
                    };
                    path = owner;
                    let m = &self.sites.modules[path];
                    let Some(rows) = m.effects.search.builders.get(&id) else {
                        return Ok(false);
                    };
                    keys.extend(reads.iter().cloned());
                    self.step(path, m.functions[&id].0, "builder")?;
                    (rows, None)
                }
                Origin::Local(_) | Origin::Extended(..) | Origin::Field(..) => return Ok(false),
            };
            if !keys.is_subset(&rows.common) {
                return Ok(false);
            }
            self.step(path, rows.span, rows.rule)?;
            for receiver in &rows.receivers {
                let missing = match receiver {
                    Receiver::Fresh(at) => {
                        self.step(path, *at, "fresh")?;
                        continue;
                    }
                    Receiver::Produced(slot, at) => {
                        if !self.produced(path, *slot, *at)? {
                            return Ok(false);
                        }
                        continue;
                    }
                    Receiver::Local(slot, at) => {
                        if self.receiver(path, *slot, frame)? {
                            continue;
                        }
                        *at
                    }
                    Receiver::Field(id, key, at) => {
                        if self.field(path, *id, key)? {
                            continue;
                        }
                        *at
                    }
                };
                if depth == 0
                    && self.via.len() == 1
                    && path == self.root
                    && rows.can_guard
                    && rows.receivers.len() == 1
                    && matches!(origin, Origin::Fresh(_))
                {
                    self.pending = Some(missing);
                }
                return Ok(false);
            }
            if self.sources.len() > 32 {
                return Ok(false);
            }
            return Ok(true);
        }
    }
}

impl Walk<'_> {
    pub(super) fn matched(
        &mut self,
        path: &str,
        reference: Range,
        item: u32,
        key: &str,
        pending: &mut Option<Range>,
    ) -> Result<Option<Evidence>, String> {
        let effects = &self.sites.modules[path].effects;
        let Some(predicate) = effects.search.predicates.get(&reference) else {
            return Ok(None);
        };
        if predicate.result != item
            || predicate.field != key
            || self.via.last().is_none_or(|hop| hop.provider != path)
        {
            return Ok(None);
        }
        let Some(slot) = effects.iterations.source(item) else {
            return Ok(None);
        };
        let Some(keys) = effects.iterations.reads(item) else {
            return Ok(None);
        };
        let Some((_, _, input)) = self.frame(path, slot) else {
            return Ok(None);
        };
        let mut resolver = Resolver {
            sites: self.sites,
            index: self.index,
            via: &self.via,
            root: self.root,
            budget: self.budget,
            pending: None,
            sources: vec![],
        };
        if !resolver.verify(self.via.len() - 1, slot, keys.clone())? {
            *pending = resolver.pending;
            return Ok(None);
        }
        Ok(Some(Evidence {
            input: input.clone(),
            predicate: predicate.clone(),
            sources: resolver.sources,
        }))
    }
}
