use super::{
    AstKind, BTreeMap, Bindings, Evaluation, Expression, Frame, Index, Kind, Range, Semantic,
    Sites, Term, UNKNOWN, bytes, callbacks::actuals, origins::Part,
};

type Calls = Vec<(Range, Vec<Term>)>;

#[derive(Default)]
pub(super) struct Application {
    pub(super) defaults: BTreeMap<u32, (u32, usize)>,
    pub(super) uses: BTreeMap<u32, Calls>,
    pub(super) incoming: BTreeMap<u32, Vec<(String, u32)>>,
}

fn entry(path: &str) -> bool {
    let stem = path
        .rsplit('/')
        .next()
        .unwrap_or(path)
        .split('.')
        .next()
        .unwrap_or_default();
    path.starts_with("__packages__/")
        || path.starts_with("scripts/")
        || path.starts_with("pages/")
        || matches!(
            stem,
            "page"
                | "layout"
                | "route"
                | "template"
                | "loading"
                | "error"
                | "global-error"
                | "not-found"
                | "default"
                | "middleware"
                | "proxy"
                | "instrumentation"
                | "sitemap"
                | "robots"
                | "manifest"
        )
}

impl Bindings {
    pub(super) fn application_uses(&mut self, sem: &Semantic<'_>) {
        if self.profile.is_some_and(|p| p.standard_globals) {
            self.dynamic_uses(sem);
        }
        let scope = sem.scoping();
        for symbol in scope.symbol_ids() {
            let slot = scope.symbol_span(symbol).start;
            let imported = self.imports.contains_key(&slot);
            if !imported {
                if !self.functions.contains_key(&slot) || !self.effects.exports.contains(&slot) {
                    continue;
                }
                match sem.nodes().kind(scope.symbol_declaration(symbol)) {
                    AstKind::Function(f) if f.is_declaration() => (),
                    AstKind::VariableDeclarator(d)
                        if matches!(
                            d.init.as_ref().map(Expression::without_parentheses),
                            Some(Expression::ArrowFunctionExpression(_))
                        ) => {}
                    _ => continue,
                }
            }
            if let Some(calls) = self.direct_calls(sem, symbol, !imported)
                && let Some(inputs) = calls
                    .iter()
                    .map(|c| Some((bytes(c.span), actuals(sem, c)?)))
                    .collect::<Option<Calls>>()
            {
                if self.profile.is_some_and(|p| p.policy.immutable_data) {
                    for call in calls {
                        self.consumer(sem, call);
                    }
                }
                self.defs.application.uses.insert(slot, inputs);
            }
        }
    }
}

#[derive(serde::Serialize)]
pub(in super::super::super) struct CallerSet {
    definition: Range,
    reason: Kind,
    calls: Vec<(String, Range)>,
}

#[derive(Default)]
struct Consumers {
    blocked: Option<Kind>,
    count: usize,
    sources: Vec<(String, u32)>,
}

impl Consumers {
    fn observe(&mut self, path: &str, slot: u32, uses: Option<&Calls>) {
        if self.blocked.is_some() {
            return;
        }
        let Some(uses) = uses else {
            self.blocked = Some("untracked_reference");
            return;
        };
        self.count += uses.len();
        if self.count > 32 {
            self.blocked = Some("call_limit");
        } else if !uses.is_empty() {
            self.sources.push((path.to_owned(), slot));
        }
    }
}

impl Sites {
    fn open_modules<'a>(&self, index: &'a Index) -> std::collections::BTreeSet<&'a str> {
        let mut blocked = self.opaque_modules(index, |caller, spec, _| {
            caller.defs.dynamic.closed.contains(spec)
        });
        let mut roots = index
            .keys()
            .filter(|p| entry(p))
            .map(String::as_str)
            .collect::<Vec<_>>();
        while let Some(path) = roots.pop() {
            if blocked.insert(path) {
                roots.extend(
                    index[path]
                        .requests
                        .iter()
                        .filter(|r| matches!(r.kind, "star" | "reexport"))
                        .filter_map(|r| r.target.as_deref()),
                );
            }
        }
        blocked
    }

    pub(in super::super::super) fn connect_calls(
        &mut self,
        index: &Index,
        budget: &mut usize,
    ) -> Result<BTreeMap<String, Vec<CallerSet>>, String> {
        self.link_tables(index, budget)?;
        let dynamic = self.dynamic_links(index, budget)?;
        let blocked = self.open_modules(index);
        let mut candidates = BTreeMap::new();
        for (path, m) in &self.modules {
            for &slot in m.exports.values() {
                let Some((span, _)) = m.functions.get(&slot) else {
                    continue;
                };
                let mut consumers = Consumers {
                    blocked: if entry(path) {
                        Some("entry_point")
                    } else if blocked.contains(path.as_str()) {
                        Some("opaque_module")
                    } else if m.effects.arguments.range(span[0]..span[1]).next().is_some() {
                        Some("arguments_access")
                    } else {
                        None
                    },
                    ..Consumers::default()
                };
                consumers.observe(path, slot, m.defs.application.uses.get(&slot));
                candidates.insert((path.as_str(), slot), consumers);
            }
        }
        for (path, m) in &self.modules {
            for &slot in m.imports.keys() {
                if let Some(target) = self.locate(path, slot, index, budget)?
                    && let Some(uses) = candidates.get_mut(&target)
                {
                    uses.observe(path, slot, m.defs.application.uses.get(&slot));
                }
            }
        }
        for (caller, slot, target, id) in &dynamic {
            if let Some(uses) = candidates.get_mut(&(target.as_str(), *id)) {
                uses.observe(
                    caller,
                    *slot,
                    self.modules[caller].defs.application.uses.get(slot),
                );
            }
        }
        let mut graph = BTreeMap::<String, Vec<CallerSet>>::new();
        let mut accepted = vec![];
        for ((path, id), consumers) in candidates {
            let mut calls = vec![];
            let reason = if let Some(reason) = consumers.blocked {
                reason
            } else if consumers.count == 0 {
                "no_calls"
            } else {
                for (origin, slot) in &consumers.sources {
                    for (span, _) in &self.modules[origin].defs.application.uses[slot] {
                        *budget = budget
                            .checked_sub(1 + origin.len() / 32)
                            .ok_or("application caller budget exceeded")?;
                        calls.push((origin.clone(), *span));
                    }
                }
                accepted.push((path.to_owned(), id, consumers.sources));
                "direct_calls"
            };
            graph.entry(path.to_owned()).or_default().push(CallerSet {
                definition: self.modules[path].functions[&id].0,
                reason,
                calls,
            });
        }
        for (path, id, sources) in accepted {
            self.modules
                .get_mut(&path)
                .ok_or("missing application provider")?
                .defs
                .application
                .incoming
                .insert(id, sources);
        }
        Ok(graph)
    }
}

impl Evaluation<'_> {
    pub(super) fn application_input(
        &mut self,
        path: &str,
        owner: u32,
        index: usize,
        parameter: u32,
        chain: &[Part],
        depth: u8,
    ) -> Result<Option<Kind>, String> {
        let module = &self.sites.modules[path];
        let Some(sources) = module.defs.application.incoming.get(&owner) else {
            return Ok(None);
        };
        if !self.record(path, module.functions[&owner].0, "application_argument")? {
            return Ok(Some(UNKNOWN));
        }
        if chain.is_empty() && !module.defs.defaults.contains_key(&parameter) && !sources.is_empty()
        {
            let k = self.invariant(path, parameter, false)?;
            if k != UNKNOWN {
                return Ok(Some(k));
            }
        }
        let mut result = None;
        for (caller, slot) in sources {
            for (span, args) in &self.sites.modules[caller].defs.application.uses[slot] {
                if !self.record(caller, *span, "application_argument")? {
                    return Ok(Some(UNKNOWN));
                }
                let arg = args.get(index).unwrap_or(&Term::Value("undefined"));
                let mut k = self.trace_value(caller, arg, chain, &Frame::default(), depth + 1)?;
                if chain.is_empty() {
                    k = self.argument(path, parameter, k, &Frame::default(), depth)?;
                }
                if k == UNKNOWN || result.is_some_and(|p| p != k) {
                    return Ok(Some(UNKNOWN));
                }
                result = Some(k);
            }
        }
        Ok(result)
    }
}

impl<'g> Evaluation<'g> {
    pub(super) fn captured_callee<'a>(
        &mut self,
        path: &'a str,
        owner: u32,
        parameter: usize,
        depth: u8,
    ) -> Result<Option<(&'a str, u32)>, String>
    where
        'g: 'a,
    {
        let m = &self.sites.modules[path];
        let span = m.functions[&owner].0;
        if depth >= 20
            || self.remaining == 0
            || !m.profile.is_some_and(|p| p.policy.closed_calls)
            || m.effects.arguments.range(span[0]..span[1]).next().is_some()
        {
            return Ok(None);
        }
        let mut target = None;
        let modules = &self.sites.modules;
        let mut observe = |caller: &'a str, calls: &Calls, rule: Kind| -> Result<bool, String> {
            for (site, args) in calls {
                let Some(Term::Reference(function)) = args.get(parameter) else {
                    return Ok(false);
                };
                if self.remaining == 0 || !self.record(caller, *site, rule)? {
                    return Ok(false);
                }
                self.remaining -= 1;
                let Some(resolved) = self.callee(caller, *function, depth + 1)? else {
                    return Ok(false);
                };
                if target.is_some_and(|previous| previous != resolved) {
                    return Ok(false);
                }
                target = Some(resolved);
            }
            Ok(true)
        };
        if let Some(inputs) = m.defs.application.incoming.get(&owner) {
            for (caller, id) in inputs {
                let calls = &modules[caller].defs.application.uses[id];
                if !observe(caller, calls, "application_argument")? {
                    return Ok(None);
                }
            }
        } else if let Some(calls) = m.defs.flow.callers.get(&owner)
            && !observe(path, calls, "argument")?
        {
            return Ok(None);
        }
        if target.is_some() && self.record(path, span, "argument")? {
            Ok(target)
        } else {
            Ok(None)
        }
    }
}
