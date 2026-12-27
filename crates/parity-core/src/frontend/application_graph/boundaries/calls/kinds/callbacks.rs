use super::{
    AstKind, BindingIdentifier, BindingPattern, Bindings, Domain, Evaluation, Expression, Frame,
    GetSpan, Kind, Range, Semantic, Term, UNKNOWN, bytes,
    origins::{Caller, Part},
    read, stable,
};
use oxc_ast::ast::{CallExpression, FormalParameters};
use std::collections::BTreeMap;

type Calls = Vec<(Range, Vec<Term>)>;

pub(super) struct Passed {
    span: Range,
    target: u32,
    method: Option<String>,
    position: usize,
    actuals: Vec<Term>,
}

#[derive(Default)]
pub(super) struct Callbacks {
    factories: BTreeMap<(Range, usize), super::Query>,
    pub(super) inline: BTreeMap<Range, Passed>,
    pub(super) methods: BTreeMap<u32, Passed>,
    pub(super) exits: BTreeMap<(Range, usize), super::Query>,
    passed: BTreeMap<u32, Vec<Passed>>,
    pub(super) awaited: std::collections::BTreeSet<u32>,
    pub(super) returned: std::collections::BTreeSet<u32>,
    pub(super) invoked: BTreeMap<(u32, usize), Calls>,
}

pub(super) fn actuals(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<Vec<Term>> {
    if call.optional || call.arguments.len() > 16 {
        return None;
    }
    call.arguments
        .iter()
        .map(|a| Some(Term::lower(sem, a.as_expression()?)))
        .collect()
}

impl Bindings {
    pub(super) fn passed(&mut self, sem: &Semantic<'_>, id: &BindingIdentifier<'_>) -> Option<()> {
        let mut routes = vec![];
        for r in sem.scoping().get_resolved_references(id.symbol_id.get()?) {
            if r.is_write() || routes.len() >= 16 {
                return None;
            }
            let AstKind::CallExpression(c) = sem.nodes().parent_kind(r.node_id()) else {
                return None;
            };
            let span = sem.nodes().kind(r.node_id()).span();
            let position = c.arguments.iter().position(|a| a.span() == span)?;
            routes.push(Passed {
                span: bytes(c.span),
                method: None,
                target: read(sem.scoping(), &c.callee)?,
                position,
                actuals: actuals(sem, c)?,
            });
        }
        if !routes.is_empty() {
            self.defs.callbacks.passed.insert(id.span.start, routes);
        }
        Some(())
    }

    pub(super) fn invoked(&mut self, sem: &Semantic<'_>, slot: u32, params: &FormalParameters<'_>) {
        let [start, end] = self.functions[&slot].0;
        if self.effects.arguments.range(start..end).next().is_some() {
            return;
        }
        for (i, p) in params.items.iter().enumerate() {
            if p.initializer.is_none()
                && let BindingPattern::BindingIdentifier(id) = &p.pattern
                && let Some(key) = stable(sem.scoping(), id)
                && let Some(symbol) = id.symbol_id.get()
                && sem.scoping().get_resolved_references(symbol).all(|r| {
                    matches!(
                        sem.nodes().parent_kind(r.node_id()),
                        AstKind::AwaitExpression(_)
                    )
                })
            {
                self.defs.callbacks.awaited.insert(key);
            }
            if p.initializer.is_none()
                && let BindingPattern::BindingIdentifier(id) = &p.pattern
                && let Some(symbol) = id.symbol_id.get()
                && let Some(first) = sem.scoping().get_resolved_references(symbol).next()
                && matches!(sem.nodes().parent_kind(first.node_id()),AstKind::CallExpression(c) if c.callee.span()==sem.nodes().kind(first.node_id()).span())
                && let Some(calls) = self.closed_calls(sem, id)
                && let Some(args) = calls
                    .into_iter()
                    .map(|c| Some((bytes(c.span), actuals(sem, c)?)))
                    .collect::<Option<Calls>>()
            {
                self.defs.callbacks.invoked.insert((slot, i), args);
            }
        }
    }

    pub(super) fn inline_arguments(
        &mut self,
        sem: &Semantic<'_>,
        c: &CallExpression<'_>,
    ) -> Option<()> {
        if let Expression::StaticMemberExpression(m) = c.callee.without_parentheses()
            && !m.optional
            && !c.optional
            && c.arguments.len() <= 16
            && m.property.name.len() <= 32
            && self.profile?.policy.immutable_data
        {
            let target = read(sem.scoping(), &m.object)?;
            for (position, a) in c.arguments.iter().enumerate() {
                let f = a.as_expression()?.without_parentheses();
                if let Some(params) = super::super::dispatch::callback::callback_params(sem, f)
                    && let Some(p) = params.items.first()
                    && p.initializer.is_none()
                    && let BindingPattern::BindingIdentifier(id) = &p.pattern
                    && let Some(slot) = stable(sem.scoping(), id)
                {
                    if let Some(query) = super::Query::callback(sem, f, false) {
                        self.defs
                            .callbacks
                            .exits
                            .insert((bytes(c.span), position), query);
                    }
                    self.defs.callbacks.methods.insert(
                        slot,
                        Passed {
                            span: bytes(c.span),
                            target,
                            method: Some(m.property.name.to_string()),
                            position,
                            actuals: actuals(sem, c)?,
                        },
                    );
                }
            }
            return Some(());
        }
        let target = read(sem.scoping(), &c.callee)?;
        if c.optional || c.arguments.len() > 16 {
            return None;
        }
        for (position, a) in c.arguments.iter().enumerate() {
            let f = a.as_expression()?.without_parentheses();
            if super::super::dispatch::callback::callback_params(sem, f).is_some() {
                if let Some(query) = super::Query::callback(sem, f, true) {
                    self.defs
                        .callbacks
                        .factories
                        .insert((bytes(c.span), position), query);
                }
                self.defs.callbacks.inline.insert(
                    bytes(f.span()),
                    Passed {
                        span: bytes(c.span),
                        target,
                        method: None,
                        position,
                        actuals: actuals(sem, c)?,
                    },
                );
            }
        }
        Some(())
    }
    pub(super) fn then_input(&mut self, sem: &Semantic<'_>, c: &CallExpression<'_>) -> Option<()> {
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        if m.optional || c.optional || m.property.name != "then" || !self.profile?.standard_globals
        {
            return None;
        }
        let f = c.arguments.first()?.as_expression()?;
        let params = super::super::dispatch::callback::callback_params(sem, f)?;
        let p = params.items.first()?;
        let BindingPattern::BindingIdentifier(id) = &p.pattern else {
            return None;
        };
        if p.initializer.is_some() {
            return None;
        }
        let slot = stable(sem.scoping(), id)?;
        let source = Term::lower(sem, &m.object);
        if matches!(source, Term::Call(..) | Term::WebPromise(..)) {
            self.defs.constants.insert(
                slot,
                (bytes(c.span), Term::Then(bytes(c.span), Box::new(source))),
            );
        }
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn callback_input(
        &mut self,
        path: &str,
        owner: u32,
        index: usize,
        parts: &[Part],
        depth: u8,
    ) -> Result<Kind, String> {
        let Some(routes) = self.sites.modules[path].defs.callbacks.passed.get(&owner) else {
            return Ok(UNKNOWN);
        };
        self.routes(path, routes, index, parts, depth)
    }
    pub(super) fn routes(
        &mut self,
        path: &str,
        routes: &[Passed],
        index: usize,
        parts: &[Part],
        depth: u8,
    ) -> Result<Kind, String> {
        Ok(self
            .route_domains(path, routes, index, Some(parts), depth)?
            .only()
            .unwrap_or(UNKNOWN))
    }

    pub(super) fn route_domains(
        &mut self,
        path: &str,
        routes: &[Passed],
        index: usize,
        parts: Option<&[Part]>,
        depth: u8,
    ) -> Result<Domain, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(Domain::default());
        }
        self.remaining -= 1;
        let mut result = None;
        for route in routes {
            let resolved = if let Some(key) = &route.method {
                self.named_method(path, route.target, key, depth)?
            } else {
                self.callee(path, route.target, depth)?
            };
            let Some((provider, target)) = resolved else {
                return Ok(Domain::default());
            };
            let defs = &self.sites.modules[provider].defs;
            let Some(calls) = defs.callbacks.invoked.get(&(target, route.position)) else {
                return Ok(Domain::default());
            };
            if !self.record(path, route.span, "argument")? {
                return Ok(Domain::default());
            }
            let parent = Frame::default();
            let child = Frame {
                caller: Some(Caller {
                    path,
                    function: target,
                    args: &route.actuals,
                    parent: &parent,
                }),
                ..Frame::default()
            };
            for (at, args) in calls {
                let Some(term) = args.get(index) else {
                    return Ok(Domain::default());
                };
                if !self.record(provider, *at, "argument")? {
                    return Ok(Domain::default());
                }
                let next = if let Some(fields) = parts {
                    Domain::single(self.trace_value(provider, term, fields, &child, depth + 1)?)
                } else {
                    self.results(provider, term, &child, depth + 1)?
                };
                let joined = result.map_or(next, |d: Domain| d.union(next));
                if !joined.known() {
                    return Ok(Domain::default());
                }
                result = Some(joined);
            }
        }
        Ok(result.unwrap_or_default())
    }
    pub(super) fn then_value(
        &mut self,
        path: &str,
        span: Range,
        source: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let genuine = match source {
            Term::WebPromise(..) => true,
            Term::Call(id, _) => self
                .callee(path, *id, depth)?
                .is_some_and(|(owner, k)| self.sites.modules[owner].defs.asynchronous.contains(&k)),
            _ => false,
        };
        if !genuine
            || !self.sites.modules[path]
                .profile
                .is_some_and(|p| p.standard_globals && p.standard_collections)
            || !self.record(path, span, "global")?
        {
            return Ok(UNKNOWN);
        }
        Ok(self
            .settle(path, source, frame, depth + 1)?
            .only()
            .unwrap_or(UNKNOWN))
    }
}

impl Bindings {
    pub(super) fn callback_transfers<'a>(
        &self,
        sem: &Semantic<'a>,
        flow: &mut super::heap::Flow<'a>,
        callback: &BindingIdentifier<'a>,
        caller: &'a CallExpression<'a>,
        position: usize,
    ) -> Option<()> {
        let expr = caller.arguments.get(position)?.as_expression()?;
        let Expression::ArrowFunctionExpression(arrow) = expr.without_parentheses() else {
            return None;
        };
        if arrow.params.items.len() > 16 || arrow.params.rest.is_some() {
            return None;
        }
        let calls = self.closed_calls(sem, callback)?;
        for (i, p) in arrow.params.items.iter().enumerate() {
            if p.initializer.is_none()
                && let BindingPattern::BindingIdentifier(id) = &p.pattern
                && let Some(args) = calls
                    .iter()
                    .map(|c| c.arguments.get(i)?.as_expression())
                    .collect::<Option<Vec<_>>>()
            {
                flow.connect(sem, id, &args);
            }
        }
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn factory_output(
        &mut self,
        path: &str,
        slot: u32,
        depth: u8,
    ) -> Result<Kind, String> {
        let module = &self.sites.modules[path];
        let Some((owner, index, parts)) = module.defs.flow.formals.get(&slot) else {
            return Ok(UNKNOWN);
        };
        if !parts.is_empty()
            || !module.profile.is_some_and(|p| p.policy.immutable_data)
            || depth >= 24
            || self.remaining == 0
        {
            return Ok(UNKNOWN);
        }
        self.remaining -= 1;
        let span = module.functions[owner].0;
        if module
            .effects
            .arguments
            .range(span[0]..span[1])
            .next()
            .is_some()
        {
            return Ok(UNKNOWN);
        }
        let mut result = None;
        let modules = &self.sites.modules;
        let mut merge = |caller: &str, at: Range, rule| -> Result<bool, String> {
            let Some(query) = self.sites.modules[caller]
                .defs
                .callbacks
                .factories
                .get(&(at, *index))
            else {
                return Ok(false);
            };
            if !self.record(caller, at, rule)? {
                return Ok(false);
            }
            let kind = self.eval(caller, &query.term, &Frame::default(), depth + 1)?;
            if kind == UNKNOWN || result.is_some_and(|k| k != kind) {
                return Ok(false);
            }
            result = Some(kind);
            Ok(true)
        };
        if let Some(sources) = module.defs.application.incoming.get(owner) {
            for (caller, binding) in sources {
                for (at, _) in &modules[caller].defs.application.uses[binding] {
                    if !merge(caller, *at, "application_argument")? {
                        return Ok(UNKNOWN);
                    }
                }
            }
            if !self.record(path, span, "application_argument")? {
                return Ok(UNKNOWN);
            }
        } else if let Some(calls) = module.defs.flow.callers.get(owner) {
            for (at, _) in calls {
                if !merge(path, *at, "argument")? {
                    return Ok(UNKNOWN);
                }
            }
            if !self.record(path, span, "argument")? {
                return Ok(UNKNOWN);
            }
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}
