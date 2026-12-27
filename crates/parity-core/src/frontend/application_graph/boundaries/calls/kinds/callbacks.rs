use super::{
    AstKind, BindingIdentifier, BindingPattern, Bindings, Evaluation, Expression, Frame, GetSpan,
    Kind, Range, Semantic, Term, UNKNOWN, bytes,
    origins::{Caller, Part},
    read, stable,
};
use oxc_ast::ast::{CallExpression, FormalParameters};
use std::collections::BTreeMap;

type Calls = Vec<(Range, Vec<Term>)>;

pub(super) struct Passed {
    span: Range,
    target: u32,
    position: usize,
    actuals: Vec<Term>,
}

#[derive(Default)]
pub(super) struct Callbacks {
    pub(super) inline: BTreeMap<Range, Passed>,
    passed: BTreeMap<u32, Vec<Passed>>,
    pub(super) awaited: std::collections::BTreeSet<u32>,
    invoked: BTreeMap<(u32, usize), Calls>,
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
        let target = read(sem.scoping(), &c.callee)?;
        if c.optional || c.arguments.len() > 16 {
            return None;
        }
        for (position, a) in c.arguments.iter().enumerate() {
            let f = a.as_expression()?.without_parentheses();
            if super::super::dispatch::callback::callback_params(sem, f).is_some() {
                self.defs.callbacks.inline.insert(
                    bytes(f.span()),
                    Passed {
                        span: bytes(c.span),
                        target,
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
        if depth >= 24 || self.remaining == 0 {
            return Ok(UNKNOWN);
        }
        self.remaining -= 1;
        let mut result = None;
        for route in routes {
            let Some((provider, target)) = self.callee(path, route.target, depth)? else {
                return Ok(UNKNOWN);
            };
            let defs = &self.sites.modules[provider].defs;
            let Some(calls) = defs.callbacks.invoked.get(&(target, route.position)) else {
                return Ok(UNKNOWN);
            };
            if !self.record(path, route.span, "argument")? {
                return Ok(UNKNOWN);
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
                    return Ok(UNKNOWN);
                };
                if !self.record(provider, *at, "argument")? {
                    return Ok(UNKNOWN);
                }
                let k = self.trace_value(provider, term, parts, &child, depth + 1)?;
                if k == UNKNOWN || result.is_some_and(|prev| prev != k) {
                    return Ok(UNKNOWN);
                }
                result = Some(k);
            }
        }
        Ok(result.unwrap_or(UNKNOWN))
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
