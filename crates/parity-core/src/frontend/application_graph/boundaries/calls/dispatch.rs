use super::kinds::{Query, Source};
use super::{BTreeMap, Call, Index, Sites, Target, bytes, read, stable, state};
use crate::frontend::emitted_jsx::{fields, name};
use oxc_ast::{
    AstKind,
    ast::{BindingIdentifier, BindingPattern, CallExpression, Expression, FormalParameters},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;
use std::collections::BTreeSet;

pub(super) mod callback;
pub(super) mod closed;
pub(super) mod collection;
mod host;
pub(super) mod mapped;
mod namespace;
mod projection;
mod residual;
pub(super) use residual::explicit;
mod search;

type Range = [u32; 2];

#[derive(Clone, PartialOrd, Ord, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Input {
    Argument(usize),
    Prop(String),
    Result(String),
}

#[derive(Clone, Serialize)]
pub(in crate::frontend::application_graph::boundaries) struct Hop {
    call: Range,
    input: Input,
    provider: String,
    declaration: Range,
    reference: Range,
}

#[derive(Clone, Serialize)]
pub(in crate::frontend::application_graph::boundaries) struct Write {
    pub output: &'static str,
    pub via: Vec<Hop>,
    #[serde(skip)]
    pub(super) terminal: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event: Option<host::Event>,
    #[serde(skip_serializing_if = "Option::is_none")]
    argument: Option<Argument>,
    #[serde(skip_serializing_if = "Option::is_none")]
    selection: Option<collection::Selection>,
    #[serde(skip_serializing_if = "Option::is_none")]
    matched_row: Option<search::Evidence>,
    #[serde(skip_serializing_if = "Option::is_none")]
    array_input: Option<Range>,
}

#[derive(Clone, Serialize)]
struct Argument {
    input: Input,
    span: Range,
}

enum Use {
    Project(Range, Range, Input, Vec<Range>),
    Rest(Range, host::Event),
    Send(u32, Input, Range),
    Invoke(&'static str, Option<host::Event>),
    Copy(u32),
    Field(u32, String),
}

#[derive(Default)]
pub(super) struct Effects {
    selected: BTreeMap<String, Option<BTreeSet<String>>>,
    projected: BTreeMap<u32, u32>,
    rest: BTreeMap<Range, Range>,
    clean_props: BTreeSet<Range>,
    adapters: BTreeMap<Range, u32>,
    pub(super) callbacks: BTreeMap<u32, Range>,
    inputs: BTreeMap<u32, BTreeMap<Input, Vec<Range>>>,
    uses: BTreeMap<Range, Use>,
    formals: BTreeMap<u32, (Range, Input)>,
    aliases: BTreeMap<u32, (Range, Input)>,
    pub(super) actuals: BTreeMap<Range, Query>,
    expressions: BTreeMap<Range, Query>,
    facts: BTreeMap<Range, BTreeMap<Input, (&'static str, Range)>>,
    iterations: collection::Iterations,
    search: search::Registry,
    builders: BTreeMap<Range, BTreeMap<Input, u32>>,
    producers: BTreeMap<u32, collection::Rows>,
    arrays: BTreeMap<Range, BTreeMap<Input, collection::Rows>>,
    choices: BTreeMap<Range, BTreeMap<Input, BTreeMap<String, BTreeSet<String>>>>,
    pub(super) arguments: BTreeSet<u32>,
    pub(super) dynamic: bool,
    react_events: bool,
    pub(super) exports: BTreeSet<u32>,
    closed: bool,
    unsafe_imports: BTreeSet<u32>,
    dense: BTreeMap<u32, closed::Dense>,
    collections: bool,
    globals: bool,
    key_results: BTreeSet<u32>,
}

fn references(sem: &Semantic<'_>, id: &BindingIdentifier<'_>) -> Option<Vec<Range>> {
    let scope = sem.scoping();
    stable(scope, id)?;
    let mut refs = vec![];
    for r in scope.get_resolved_references(id.symbol_id.get()?) {
        let pos = sem.nodes().kind(r.node_id()).span();
        match sem.nodes().parent_kind(r.node_id()) {
            AstKind::UnaryExpression(u) if u.operator.as_str() == "!" => continue,
            AstKind::ConditionalExpression(c) if c.test.span() == pos => continue,
            AstKind::IfStatement(i) if i.test.span() == pos => continue,
            _ => (),
        }
        if refs.len() == 64 {
            return None;
        }
        refs.push(bytes(pos));
    }
    (!refs.is_empty()).then_some(refs)
}

impl Effects {
    pub fn prepare(&mut self, sem: &Semantic<'_>, profile: super::Profile) {
        self.react_events = profile.react_events;
        self.collections = profile.standard_collections;
        self.closed = profile.policy.closed_collections;
        self.globals = profile.standard_globals;
        for n in sem.nodes().iter() {
            if let AstKind::IdentifierReference(id) = n.kind() {
                match id.name.as_str() {
                    "arguments" => {
                        self.arguments.insert(id.span.start);
                    }
                    "eval" => self.dynamic = true,
                    _ => (),
                }
            }
        }
    }

    pub fn function(
        &mut self,
        sem: &Semantic<'_>,
        slot: u32,
        span: Span,
        params: &FormalParameters<'_>,
    ) {
        if self.dynamic
            || params.items.len() > 16
            || self.arguments.range(span.start..span.end).next().is_some()
        {
            return;
        }
        let mut slots = BTreeMap::new();
        for (i, p) in params.items.iter().enumerate() {
            if p.initializer.is_some() {
                continue;
            }
            match &p.pattern {
                BindingPattern::BindingIdentifier(id) => {
                    if self.react_events
                        && i == 0
                        && params.items.len() == 1
                        && params.rest.is_none()
                    {
                        self.destructured(sem, id, span, &mut slots);
                    }
                    if let Some(uses) = references(sem, id) {
                        let key = Input::Argument(i);
                        self.iterations.register(sem, id);
                        self.formals
                            .insert(id.span.start, (bytes(span), key.clone()));
                        slots.insert(key, uses);
                    }
                }
                BindingPattern::ObjectPattern(o)
                    if self.react_events
                        && i == 0
                        && o.rest.is_none()
                        && o.properties.len() <= 64 =>
                {
                    let mut names = BTreeSet::new();
                    for prop in &o.properties {
                        let Some(key) = name(&prop.key) else { return };
                        if !names.insert(key) {
                            return;
                        }
                        if let BindingPattern::BindingIdentifier(id) = &prop.value
                            && let Some(uses) = references(sem, id)
                        {
                            let key = Input::Prop(key.to_owned());
                            self.iterations.register(sem, id);
                            self.formals
                                .insert(id.span.start, (bytes(span), key.clone()));
                            slots.insert(key, uses);
                        }
                    }
                }
                _ => (),
            }
        }
        if !slots.is_empty() {
            self.inputs.insert(slot, slots);
        }
    }

    fn rows<'a>(&self, sem: &Semantic<'a>, expr: &'a Expression<'a>) -> Option<collection::Rows> {
        collection::Rows::lower(sem, expr).or_else(|| {
            self.collections
                .then(|| mapped::Mapping::lower(sem, expr, self))?
        })
    }

    pub(super) fn producer<'a>(
        &mut self,
        sem: &Semantic<'a>,
        slot: u32,
        output: &'a Expression<'a>,
    ) {
        if let Some(rows) = self.rows(sem, output) {
            self.producers.insert(slot, rows);
        }
    }

    fn send<'a>(
        &mut self,
        sem: &Semantic<'a>,
        expr: &'a Expression<'a>,
        slot: u32,
        input: Input,
        span: Range,
    ) {
        self.record_input(sem, expr, slot, &input, span);
        if self.closed
            && self.collections
            && matches!(input, Input::Prop(_))
            && let Some(choices) = mapped::choices(sem, expr, self)
        {
            self.choices
                .entry(span)
                .or_default()
                .insert(input.clone(), choices);
        }
        if let Some(rows) = mapped::fresh(self, sem, expr).and_then(|e| self.rows(sem, e)) {
            self.arrays
                .entry(span)
                .or_default()
                .insert(input.clone(), rows);
        } else if let Expression::CallExpression(call) = expr.without_parentheses()
            && !call.optional
            && let Some(builder) = read(sem.scoping(), &call.callee)
        {
            self.builders
                .entry(span)
                .or_default()
                .insert(input.clone(), builder);
        }
        if let Some(ty) = state::known_kind(sem, expr) {
            self.facts
                .entry(span)
                .or_default()
                .insert(input, (ty, bytes(expr.span())));
            return;
        }
        self.register_callback(sem, expr, slot, input, span);
    }

    fn send_props<'a>(
        &mut self,
        sem: &Semantic<'a>,
        slot: u32,
        span: Range,
        props: BTreeMap<&str, &'a Expression<'a>>,
    ) {
        for (key, expr) in props {
            if !matches!(key, "key" | "ref" | "children" | "__self" | "__source") {
                self.send(sem, expr, slot, Input::Prop(key.to_owned()), span);
            }
        }
    }

    fn callback_input(&mut self, sem: &Semantic<'_>, call: &CallExpression<'_>, site: &Call) {
        if (call.optional || call.arguments.len() > 1)
            && call.arguments.len() <= 16
            && !self.dynamic
            && self.react_events
            && let Target::Slot(slot) = site.target
            && self.formals.contains_key(&slot)
            && let Some(arg) = call.arguments.first()
            && let Some(expr) = arg.as_expression()
            && let Expression::Identifier(id) = call.callee.without_parentheses()
        {
            self.actuals
                .insert(bytes(id.span), Query::new(sem, expr, None, "="));
        }
    }

    pub fn call<'a>(&mut self, sem: &Semantic<'a>, call: &'a CallExpression<'a>, site: &Call) {
        self.callback_input(sem, call, site);
        if self.dynamic || call.optional || site.args.is_none() {
            return;
        }
        if site.jsx {
            if !self.react_events {
                return;
            }
            let Some(Expression::ObjectExpression(obj)) = call.arguments[1]
                .as_expression()
                .map(Expression::without_parentheses)
            else {
                return;
            };
            if obj.properties.len() > 64 {
                return;
            }
            let Some(props) = fields(obj).filter(|p| p.len() == obj.properties.len()) else {
                match &site.target {
                    Target::Host(tag) => {
                        self.spread_handler(sem, tag, obj);
                    }
                    Target::Slot(slot) => {
                        if let Some(props) = residual::explicit(obj, false) {
                            self.send_props(sem, *slot, site.span, props);
                        }
                    }
                    _ => (),
                }
                return;
            };
            match &site.target {
                Target::Slot(slot) => {
                    if !props.contains_key("is")
                        && !props.contains_key("onChange")
                        && !props.contains_key("onInput")
                    {
                        self.clean_props.insert(site.span);
                    }
                    self.send_props(sem, *slot, site.span, props);
                }
                Target::Host(tag) if !props.contains_key("is") => {
                    for (key, value) in props {
                        if tag == "select" && key == "onChange" {
                            self.record_match(sem, value);
                        }
                        if let Some((reference, event)) = host::handler(sem, tag, key, value) {
                            self.uses
                                .insert(reference, Use::Invoke(event.output(), Some(event)));
                        }
                    }
                }
                _ => (),
            }
            return;
        }
        let Target::Slot(slot) = site.target else {
            return;
        };
        for (i, arg) in call.arguments.iter().enumerate() {
            if let Some(expr) = arg.as_expression() {
                self.send(sem, expr, slot, Input::Argument(i), site.span);
            }
        }
        if let [arg] = call.arguments.as_slice()
            && let Some(expr) = arg.as_expression()
            && let Expression::Identifier(id) = call.callee.without_parentheses()
        {
            if self.formals.contains_key(&slot) || self.aliases.contains_key(&slot) {
                self.actuals
                    .insert(bytes(id.span), Query::new(sem, expr, None, "="));
                self.expressions.insert(
                    bytes(id.span),
                    Query::callback(sem, expr, false).unwrap_or_else(|| {
                        let mut q = Query::new(sem, expr, None, "=");
                        q.action();
                        q
                    }),
                );
            }
            if let Some(output) = state::known_kind(sem, expr) {
                self.uses.insert(bytes(id.span), Use::Invoke(output, None));
            } else if let Some(input) = read(sem.scoping(), expr) {
                self.uses.entry(bytes(id.span)).or_insert(Use::Copy(input));
            } else if let Expression::StaticMemberExpression(m) = expr.without_parentheses()
                && !m.optional
                && m.property.name.len() <= 256
                && let Some(item) = read(sem.scoping(), &m.object)
            {
                self.uses.insert(
                    bytes(id.span),
                    Use::Field(item, m.property.name.to_string()),
                );
            }
        }
    }
}

struct Walk<'a> {
    sites: &'a Sites,
    index: &'a Index,
    budget: &'a mut usize,
    via: Vec<Hop>,
    writes: Vec<Write>,
    remaining: usize,
    root: &'a str,
    trace: &'a mut Vec<Source>,
    prior: Option<&'static str>,
}

impl<'a> Walk<'a> {
    fn frame(&self, path: &str, slot: u32) -> Option<(&'a Effects, Range, &'a Input)> {
        let (last, prior) = self.via.split_last()?;
        let (declaration, input) = self.sites.modules[path].effects.formals.get(&slot)?;
        if matches!(last.input, Input::Result(_)) || last.declaration != *declaration {
            return None;
        }
        let caller = prior.last().map_or(self.root, |hop| hop.provider.as_str());
        Some((&self.sites.modules[caller].effects, last.call, input))
    }

    fn argument(&self, path: &str, slot: u32) -> Option<(&'static str, Argument)> {
        let (effects, call, input) = self.frame(path, slot)?;
        let (ty, span) = effects.facts.get(&call)?.get(input)?;
        Some((
            *ty,
            Argument {
                input: input.clone(),
                span: *span,
            },
        ))
    }

    fn select(
        &mut self,
        path: &str,
        item: u32,
        key: &str,
    ) -> Result<Option<(&'static str, collection::Selection)>, String> {
        let iterations = &self.sites.modules[path].effects.iterations;
        let Some((effects, call, input)) =
            iterations.source(item).and_then(|s| self.frame(path, s))
        else {
            return Ok(None);
        };
        let mut caller = self
            .via
            .iter()
            .rev()
            .nth(1)
            .map_or(self.root, |hop| hop.provider.as_str());
        let mut producer = None;
        let rows = if let Some(rows) = effects.arrays.get(&call).and_then(|a| a.get(input)) {
            rows
        } else {
            let Some(&slot) = effects.builders.get(&call).and_then(|a| a.get(input)) else {
                return Ok(None);
            };
            let Some((owner, id)) = self.sites.locate(caller, slot, self.index, self.budget)?
            else {
                return Ok(None);
            };
            let module = &self.sites.modules[owner];
            let Some(rows) = module.effects.producers.get(&id) else {
                return Ok(None);
            };
            *self.budget = self
                .budget
                .checked_sub(1 + owner.len())
                .ok_or("row producer evidence budget exceeded")?;
            producer = Some((owner.to_owned(), module.functions[&id].0));
            caller = owner;
            rows
        };
        let Some((mut ty, mut evidence)) = iterations.select(item, key, input, rows) else {
            return Ok(None);
        };
        evidence.producer = producer;
        if let Some(map) = &mut evidence.mapping
            && !map.link(
                self.sites,
                caller,
                self.index,
                self.budget,
                &mut ty,
                &mut evidence.length,
            )?
        {
            return Ok(None);
        }
        Ok(Some((ty, evidence)))
    }

    fn follow(&mut self, path: &str, usage: Option<&Use>) -> Result<bool, String> {
        match usage {
            Some(Use::Project(call, declaration, key, refs)) if self.via.len() < 8 => {
                for &r in refs {
                    if self.remaining == 0 {
                        break;
                    }
                    self.via.push(Hop {
                        call: *call,
                        input: key.clone(),
                        provider: path.to_owned(),
                        declaration: *declaration,
                        reference: r,
                    });
                    self.visit(path, r)?;
                    self.via.pop();
                }
                return Ok(true);
            }
            Some(Use::Send(slot, input, call)) if self.via.len() < 8 => {
                let slot = self.sites.modules[path]
                    .effects
                    .projected
                    .get(slot)
                    .unwrap_or(slot);
                if let Some((provider, id)) =
                    self.sites.locate(path, *slot, self.index, self.budget)?
                {
                    let owner = &self.sites.modules[provider];
                    if let Some(refs) = owner.effects.inputs.get(&id).and_then(|m| m.get(input)) {
                        for &r in refs {
                            if self.remaining == 0 {
                                break;
                            }
                            self.via.push(Hop {
                                call: *call,
                                input: input.clone(),
                                provider: provider.to_owned(),
                                declaration: owner.functions[&id].0,
                                reference: r,
                            });
                            if provider == path && owner.effects.forwarded_result(r, *call) {
                                self.visit(provider, *call)?;
                            } else {
                                self.visit(provider, r)?;
                            }
                            self.via.pop();
                        }
                        return Ok(true);
                    }
                }
            }
            _ => (),
        }
        Ok(false)
    }

    fn visit(&mut self, path: &str, reference: Range) -> Result<(), String> {
        if self.remaining == 0 {
            return Ok(());
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("callback search budget exceeded")?;
        let mut output = "unknown";
        let mut event = None;
        let mut argument = None;
        let mut selection = None;
        let mut matched_row = None;
        let mut pending = None;
        match self.sites.modules[path].effects.uses.get(&reference) {
            Some(Use::Rest(decl, host)) => {
                if let Some((last, prior)) = self.via.split_last()
                    && last.declaration == *decl
                    && last.provider == path
                    && matches!(last.input, Input::Prop(_))
                    && self.sites.modules[prior.last().map_or(self.root, |h| h.provider.as_str())]
                        .effects
                        .clean_props
                        .contains(&last.call)
                {
                    output = host.output();
                    event = Some(host.clone());
                }
            }
            Some(Use::Invoke(kind, host)) => {
                output = kind;
                event.clone_from(host);
            }
            Some(Use::Field(item, key)) => {
                if let Some((ty, evidence)) = self.select(path, *item, key)? {
                    output = ty;
                    selection = Some(evidence);
                } else if let Some(evidence) =
                    self.matched(path, reference, *item, key, &mut pending)?
                {
                    output = "string";
                    matched_row = Some(evidence);
                }
            }
            Some(Use::Copy(slot)) => {
                if let Some((kind, source)) = self.argument(path, *slot) {
                    output = kind;
                    argument = Some(source);
                }
            }
            usage if self.follow(path, usage)? => return Ok(()),
            _ => (),
        }
        if output == "unknown"
            && !self.via.is_empty()
            && let Some(prior) = self.prior
            && let Some(expr) = self.sites.modules[path].effects.expressions.get(&reference)
        {
            let before = self.trace.len();
            output =
                self.sites
                    .evaluate_kind(path, expr, prior, self.index, self.budget, self.trace)?;
            if output == "unknown" {
                self.trace.truncate(before);
            }
        }
        let cost = self
            .via
            .iter()
            .map(|hop| hop.provider.len() + 64)
            .sum::<usize>();
        *self.budget = self
            .budget
            .checked_sub(cost)
            .ok_or("callback evidence budget exceeded")?;
        self.writes.push(Write {
            output,
            terminal: self
                .via
                .last()
                .is_some_and(|h| h.provider == path && h.reference == reference),
            via: self.via.clone(),
            event,
            argument,
            selection,
            matched_row,
            array_input: pending.filter(|_| output == "unknown"),
        });
        Ok(())
    }
}

impl Sites {
    pub(super) fn dispatch(
        &self,
        path: &str,
        reference: Range,
        prior: Option<&'static str>,
        index: &Index,
        budget: &mut usize,
        trace: &mut Vec<Source>,
    ) -> Result<Vec<Write>, String> {
        let mut walk = Walk {
            sites: self,
            index,
            budget,
            via: vec![],
            writes: vec![],
            remaining: 64,
            root: path,
            trace,
            prior,
        };
        walk.visit(path, reference)?;
        if walk.remaining == 0 {
            return Ok(vec![]);
        }
        Ok(walk.writes)
    }
}

pub(super) struct Choice<'a> {
    pub(super) provider: &'a str,
    pub(super) span: Range,
    pub(super) values: BTreeSet<String>,
}

impl Sites {
    pub(super) fn literal_choice<'a>(
        &'a self,
        path: &'a str,
        reference: Range,
        index: &'a Index,
        budget: &mut usize,
    ) -> Result<Option<Choice<'a>>, String> {
        let caller = &self.modules[path].effects;
        if !caller.react_events || caller.dynamic {
            return Ok(None);
        }
        let Some(Use::Send(target, Input::Prop(prop), call)) = caller.uses.get(&reference) else {
            return Ok(None);
        };
        let Some((owner, id)) = self.locate(path, *target, index, budget)? else {
            return Ok(None);
        };
        let module = &self.modules[owner];
        let effects = &module.effects;
        let Some([at]) = effects
            .inputs
            .get(&id)
            .and_then(|m| m.get(&Input::Prop(prop.clone())))
            .map(Vec::as_slice)
        else {
            return Ok(None);
        };
        let Some(Use::Field(item, key)) = effects.uses.get(at) else {
            return Ok(None);
        };
        let Some((decl, input)) = effects
            .iterations
            .source(*item)
            .and_then(|s| effects.formals.get(&s))
        else {
            return Ok(None);
        };
        if module.functions.get(&id).is_none_or(|f| f.0 != *decl) {
            return Ok(None);
        }
        let Some(rows) = caller.arrays.get(call).and_then(|m| m.get(input)) else {
            return Ok(None);
        };
        let Some((kind, selection)) = effects.iterations.select(*item, key, input, rows) else {
            return Ok(None);
        };
        if kind == "element"
            && let Some(slot) = selection.mapping.and_then(|map| map.helper)
        {
            let (provider, binding) = if self.modules[path].imports.contains_key(&slot) {
                let Some(target) = self.locate(path, slot, index, budget)? else {
                    return Ok(None);
                };
                target
            } else {
                (path, slot)
            };
            let source = &self.modules[provider];
            let Some((span, "string")) = source.effects.element(binding) else {
                return Ok(None);
            };
            return Ok(source.literal_strings(binding).map(|values| Choice {
                provider,
                span,
                values,
            }));
        }
        if kind != "string" {
            return Ok(None);
        }
        Ok(caller
            .choices
            .get(call)
            .and_then(|m| m.get(input))
            .and_then(|choice| choice.get(key))
            .cloned()
            .map(|values| Choice {
                provider: path,
                span: rows.span,
                values,
            }))
    }
}
