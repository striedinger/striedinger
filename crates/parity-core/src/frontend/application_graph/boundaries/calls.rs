mod components;
pub(super) mod dispatch;
mod flow;
mod forwarded;
pub(super) mod kinds;
mod origins;
pub(super) mod startup;
use super::super::{Index, links};
use super::{
    BTreeMap, Check,
    values::{Data, Signature},
};
use super::{
    framework::{self, Loader, Profile, returned},
    state,
};
use crate::frontend::emitted_jsx::{imported, read, stable};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Expression, FormalParameters, ImportDeclarationSpecifier,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use oxc_syntax::module_record::{ExportExportName, ExportLocalName, ModuleRecord};

#[derive(Default)]
pub(super) struct Sites {
    modules: BTreeMap<String, Bindings>,
    count: usize,
}

#[derive(Default)]
struct Bindings {
    components: BTreeMap<u32, components::Component>,
    effects: dispatch::Effects,
    defs: kinds::Definitions,
    origins: origins::Facts,
    plan: startup::Plan,
    forwarded: forwarded::Forwarded,
    statements: usize,
    profile: Option<Profile>,
    extra: Vec<Check>,
    imports_returned: BTreeMap<u32, String>,
    members: BTreeMap<u32, (u32, String)>,
    wrappers: BTreeMap<u32, usize>,
    loaders: Vec<(Span, Loader)>,
    returns: BTreeMap<u32, (usize, flow::Summary)>,
    functions: BTreeMap<u32, ([u32; 2], Signature)>,
    imports: BTreeMap<u32, (String, String)>,
    exports: BTreeMap<String, u32>,
    calls: Vec<Call>,
}

struct ResolvedInputs {
    inputs: Option<Vec<Data>>,
    trace: Vec<(String, [u32; 2])>,
    sources: Vec<kinds::Source>,
}

struct Call {
    span: [u32; 2],
    jsx: bool,
    target: Target,
    args: Option<Vec<Data>>,
    argument_spans: Vec<[u32; 2]>,
}

enum Target {
    Slot(u32),
    Member(u32, String),
    Fragment,
    Host(String),
    Unknown,
}

pub(super) fn bytes(span: Span) -> [u32; 2] {
    [span.start, span.end]
}

fn tag(sem: &Semantic<'_>, expr: &Expression<'_>) -> Target {
    if let Expression::StringLiteral(s) = expr.without_parentheses() {
        return s
            .value
            .as_str()
            .map_or(Target::Unknown, |s| Target::Host(s.into()));
    }
    if imported(sem, expr) == Some(("react/jsx-runtime", "Fragment")) {
        return Target::Fragment;
    }
    if let Expression::StaticMemberExpression(m) = expr.without_parentheses()
        && !m.optional
        && m.property.name.len() <= 256
        && let Some(slot) = read(sem.scoping(), &m.object)
    {
        return Target::Member(slot, m.property.name.to_string());
    }
    read(sem.scoping(), expr).map_or(Target::Unknown, Target::Slot)
}

impl Call {
    fn plain_config(&self) -> bool {
        self.args
            .as_ref()
            .is_some_and(|a| matches!(a[0], Data::Object(_)))
    }

    fn lower(sem: &Semantic<'_>, call: &CallExpression<'_>, flow: bool) -> Option<Self> {
        let span = bytes(call.span);
        if matches!(
            imported(sem, &call.callee),
            Some(("react/jsx-runtime", "jsx" | "jsxs"))
        ) {
            let target = call
                .arguments
                .first()
                .and_then(|a| a.as_expression())
                .map_or(Target::Unknown, |t| tag(sem, t));
            let args = if !call.optional
                && matches!(call.arguments.len(), 2 | 3)
                && call.arguments.iter().all(|a| a.as_expression().is_some())
            {
                let mut props = Data::props(sem, call.arguments[1].as_expression()?, flow);
                if let Data::Object(map) = &mut props {
                    map.remove("key");
                }
                Some(vec![props])
            } else {
                None
            };
            return Some(Self {
                span,
                jsx: true,
                argument_spans: vec![],
                target,
                args,
            });
        }
        let slot = read(sem.scoping(), &call.callee)?;
        let args: Option<Vec<_>> = if call.arguments.len() <= 16 {
            call.arguments
                .iter()
                .map(|arg| Some(Data::input(sem, arg.as_expression()?, 0, flow)))
                .collect()
        } else {
            None
        };
        Some(Self {
            span,
            jsx: false,
            argument_spans: if flow && args.is_some() {
                call.arguments.iter().map(|a| bytes(a.span())).collect()
            } else {
                vec![]
            },
            target: Target::Slot(slot),
            args,
        })
    }
}

pub(super) fn valid_runtime(sem: &Semantic<'_>) -> bool {
    for node in sem.nodes().iter() {
        let AstKind::ImportDeclaration(import) = node.kind() else {
            continue;
        };
        if import.source.value.as_str() != Some("react/jsx-runtime") {
            continue;
        }
        let Some(items) = &import.specifiers else {
            return false;
        };
        if items.is_empty() {
            return false;
        }
        for item in items {
            let ImportDeclarationSpecifier::ImportSpecifier(s) = item else {
                return false;
            };
            let Some(id) = s.local.symbol_id.get() else {
                return false;
            };
            if stable(sem.scoping(), &s.local).is_none() {
                return false;
            }
            let mut used = false;
            for r in sem.scoping().get_resolved_references(id) {
                let AstKind::CallExpression(c) = sem.nodes().parent_kind(r.node_id()) else {
                    return false;
                };
                let span = sem.nodes().kind(r.node_id()).span();
                if c.optional
                    || !matches!(c.arguments.len(), 2 | 3)
                    || c.arguments.iter().any(|a| a.as_expression().is_none())
                {
                    return false;
                }
                match s.imported.name().as_str() {
                    "jsx" | "jsxs" if c.callee.span() == span => used = true,
                    "Fragment"
                        if c.arguments[0].span() == span
                            && matches!(
                                imported(sem, &c.callee),
                                Some(("react/jsx-runtime", "jsx" | "jsxs"))
                            ) =>
                    {
                        used = true;
                    }
                    _ => return false,
                }
            }
            if !used {
                return false;
            }
        }
    }
    true
}

impl Bindings {
    fn framework(&mut self, sem: &Semantic<'_>, profile: Profile) {
        let scope = sem.scoping();
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::VariableDeclarator(d) => {
                    if let Some(check) = state::binding(sem, d) {
                        self.extra.push(check);
                    }
                }
                AstKind::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                    let Some(from) = d.source.value.as_str() else {
                        continue;
                    };
                    for spec in d.specifiers.iter().flatten() {
                        let (binding, name) = match spec {
                            ImportDeclarationSpecifier::ImportSpecifier(s) => {
                                (&s.local, s.imported.name().as_str())
                            }
                            ImportDeclarationSpecifier::ImportDefaultSpecifier(s) => {
                                (&s.local, "default")
                            }
                            ImportDeclarationSpecifier::ImportNamespaceSpecifier(_) => continue,
                        };
                        let next = from == "next/dynamic" && name == "default" && profile.next;
                        let react = from == "react" && profile.react;
                        if !(next
                            || react
                                && matches!(
                                    name,
                                    "useState"
                                        | "useReducer"
                                        | "lazy"
                                        | "useOptimistic"
                                        | "useActionState"
                                ))
                        {
                            continue;
                        }
                        let kind = if next || name == "lazy" {
                            "loader"
                        } else {
                            "hook_state"
                        };
                        let Some(id) = binding.symbol_id.get() else {
                            continue;
                        };
                        let immutable = stable(scope, binding).is_some();
                        for r in scope.get_resolved_references(id) {
                            let nodes = sem.nodes();
                            let span = nodes.kind(r.node_id()).span();
                            let call = match nodes.parent_kind(r.node_id()) {
                                AstKind::CallExpression(c)
                                    if c.callee.span() == span && immutable =>
                                {
                                    c
                                }
                                _ => {
                                    self.extra.push(Check::at(
                                        kind,
                                        "indirect_framework_reference",
                                        span,
                                    ));
                                    continue;
                                }
                            };
                            if name == "useState" {
                                self.extra.push(state::hook(sem, call));
                            } else if name == "useOptimistic" {
                                self.extra.push(state::optimistic(sem, call));
                            } else if kind == "loader" {
                                if let Some(loader) = framework::loader(sem, call, next) {
                                    if let Some(slot) = framework::binding(sem, call) {
                                        self.wrappers.insert(slot, self.loaders.len());
                                    }
                                    self.loaders.push((call.span, loader));
                                } else {
                                    self.extra.push(Check::at(
                                        kind,
                                        "unsupported_loader",
                                        call.span,
                                    ));
                                }
                            } else {
                                self.extra.push(Check::at(
                                    kind,
                                    "unsupported_state_protocol",
                                    call.span,
                                ));
                            }
                        }
                    }
                }
                _ => (),
            }
        }
    }

    fn function(
        &mut self,
        sem: &Semantic<'_>,
        slot: u32,
        span: Span,
        params: &FormalParameters<'_>,
    ) {
        if self.profile.is_some() {
            self.effects.function(sem, slot, span, params);
        }
        self.functions
            .insert(slot, (bytes(span), Signature::lower(sem, params)));
    }
    fn exported_bindings(&mut self, sem: &Semantic<'_>, record: &ModuleRecord<'_>) {
        let scope = sem.scoping();
        for entry in &record.local_export_entries {
            let ExportLocalName::Name(local) = &entry.local_name else {
                continue;
            };
            let Some(symbol) = scope.get_root_binding(local.name.as_str().into()) else {
                continue;
            };
            let export = match &entry.export_name {
                ExportExportName::Name(name) => name.name.as_str(),
                ExportExportName::Default(_) => "default",
                ExportExportName::Null => continue,
            };
            self.exports
                .insert(export.to_owned(), scope.symbol_span(symbol).start);
        }
        self.effects.exports.extend(self.exports.values().copied());
    }

    fn index_call<'a>(
        &mut self,
        sem: &Semantic<'a>,
        c: &'a oxc_ast::ast::CallExpression<'a>,
        site: Call,
    ) {
        if self.profile.is_some() {
            self.effects.call(sem, c, &site);
            self.host_inputs(sem, c, &site);
            if site.jsx && matches!(site.target, Target::Slot(_)) && site.plain_config() {
                self.prop_values(sem, c);
            }
        }
        self.calls.push(site);
    }

    fn scan(&mut self, sem: &Semantic<'_>, record: &ModuleRecord<'_>) {
        let scope = sem.scoping();
        self.exported_bindings(sem, record);
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                    let Some(from) = d.source.value.as_str() else {
                        continue;
                    };
                    for spec in d.specifiers.iter().flatten() {
                        let (id, export) = match spec {
                            ImportDeclarationSpecifier::ImportSpecifier(s) => {
                                (&s.local, s.imported.name().as_str())
                            }
                            ImportDeclarationSpecifier::ImportDefaultSpecifier(s) => {
                                (&s.local, "default")
                            }
                            ImportDeclarationSpecifier::ImportNamespaceSpecifier(_) => continue,
                        };
                        if let Some(slot) = stable(scope, id) {
                            if let Some(kind) = kinds::node_output(from, export) {
                                self.defs
                                    .node_functions
                                    .insert(slot, (bytes(id.span), kind));
                            }
                            self.imports
                                .insert(slot, (from.to_owned(), export.to_owned()));
                        } else {
                            self.forwarded.opaque.insert(from.to_owned());
                        }
                    }
                }
                AstKind::Function(f) if f.is_declaration() && !f.generator => {
                    if let Some(slot) = f.id.as_ref().and_then(|id| stable(scope, id)) {
                        self.function(sem, slot, f.span, &f.params);
                        self.prop_parameters(sem, slot, &f.params);
                        if !f.r#async {
                            self.summary(
                                sem,
                                slot,
                                &f.params,
                                f.body.as_deref().and_then(returned),
                            );
                        }
                    }
                }
                AstKind::VariableDeclarator(d) if matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==oxc_ast::ast::VariableDeclarationKind::Const) =>
                {
                    let BindingPattern::BindingIdentifier(id) = &d.id else {
                        continue;
                    };
                    let Some(slot) = stable(scope, id) else {
                        continue;
                    };
                    if self.profile.is_some() && !self.effects.dynamic {
                        self.effects.alias(sem, d, id);
                    }
                    match d.init.as_ref().map(Expression::without_parentheses) {
                        Some(Expression::StaticMemberExpression(m))
                            if !m.optional && m.property.name.len() <= 256 =>
                        {
                            if let Some(object) = read(scope, &m.object) {
                                self.members
                                    .insert(slot, (object, m.property.name.to_string()));
                            }
                        }
                        Some(Expression::ArrowFunctionExpression(f)) => {
                            self.function(sem, slot, f.span, &f.params);
                            self.prop_parameters(sem, slot, &f.params);
                            if !f.r#async {
                                self.summary(
                                    sem,
                                    slot,
                                    &f.params,
                                    f.get_expression()
                                        .or_else(|| f.get_function_body().and_then(returned)),
                                );
                            }
                        }
                        Some(Expression::FunctionExpression(f)) if !f.generator => {
                            self.function(sem, slot, f.span, &f.params);
                            if !f.r#async {
                                self.summary(
                                    sem,
                                    slot,
                                    &f.params,
                                    f.body.as_deref().and_then(returned),
                                );
                            }
                        }
                        _ => (),
                    }
                }
                AstKind::CallExpression(c)
                    if let Some(site) = Call::lower(sem, c, self.profile.is_some()) =>
                {
                    self.index_call(sem, c, site);
                }
                _ => (),
            }
        }
    }
}

impl Sites {
    pub fn add(
        &mut self,
        path: &str,
        sem: &Semantic<'_>,
        record: &ModuleRecord<'_>,
        profile: Option<Profile>,
        domains: Option<&BTreeMap<String, String>>,
    ) -> Result<(), String> {
        let mut bindings = Bindings {
            profile,
            ..Bindings::default()
        };
        if let Some(p) = profile {
            bindings.effects.prepare(sem, p);
            bindings.framework(sem, p);
            if bindings.effects.dynamic {
                for check in &mut bindings.extra {
                    if matches!(check.kind, "binding_state" | "hook_state") {
                        check.state = None;
                        check.status = "UNSUPPORTED";
                        check.reason = "dynamic_state_access";
                    }
                }
            }
        }
        bindings.scan(sem, record);
        bindings.components(sem);
        bindings.effects.projections(sem);
        bindings.effects.namespace(sem);
        bindings.collection_uses(sem);
        bindings.search_rows(sem);
        bindings.forwarded(sem);
        bindings.definitions(sem);
        if !bindings.effects.dynamic
            && let Some(domains) = domains
        {
            bindings.defs.parameters(sem, domains);
        }
        bindings.collect_origins(sem);
        if profile.is_some() {
            bindings.plan(sem);
        }
        self.count += bindings.calls.len();
        if self.count > 250_000 {
            return Err("over 250000 direct calls and JSX factories".into());
        }
        self.modules.insert(path.to_owned(), bindings);
        Ok(())
    }

    fn locate<'a>(
        &'a self,
        path: &'a str,
        slot: u32,
        index: &'a Index,
        budget: &mut usize,
    ) -> Result<Option<(&'a str, u32)>, String> {
        let m = &self.modules[path];
        if m.functions.contains_key(&slot) || m.wrappers.contains_key(&slot) {
            return Ok(Some((path, slot)));
        }
        let Some((from, name)) = m.imports.get(&slot) else {
            return Ok(None);
        };
        let Some(target) = index[path]
            .requests
            .iter()
            .find(|r| r.kind == "import" && r.specifier == *from)
            .and_then(|r| r.target.as_deref())
        else {
            return Ok(None);
        };
        let Some((provider, export)) = links::provider(index, target, name, budget)? else {
            return Ok(None);
        };
        Ok(self.modules[provider]
            .exports
            .get(export)
            .map(|&slot| (provider, slot)))
    }

    fn loaded<'a>(
        &'a self,
        path: &str,
        loader: &'a Loader,
        index: &'a Index,
        budget: &mut usize,
    ) -> Result<Option<(&'a str, u32)>, String> {
        if self.modules[path].effects.dynamic {
            return Ok(None);
        }
        let (path, from) = match &loader.from {
            framework::Request::Helper(slot) => {
                let Some((owner, id)) = self.locate(path, *slot, index, budget)? else {
                    return Ok(None);
                };
                let Some(from) = self.modules[owner].imports_returned.get(&id) else {
                    return Ok(None);
                };
                (owner, from)
            }
            framework::Request::Import(from) => (path, from),
        };
        let Some(target) = index[path]
            .requests
            .iter()
            .find(|r| r.kind == "dynamic" && r.specifier == *from)
            .and_then(|r| r.target.as_deref())
        else {
            return Ok(None);
        };
        if !index[target].exports.excludes_then() {
            return Ok(None);
        }
        let Some((provider, export)) = links::provider(index, target, &loader.name, budget)? else {
            return Ok(None);
        };
        let m = &self.modules[provider];
        Ok(m.exports
            .get(export)
            .filter(|slot| !m.effects.dynamic && m.functions.contains_key(slot))
            .map(|slot| (provider, *slot)))
    }

    fn namespace_component(
        &self,
        path: &str,
        site: &Call,
        id: u32,
        key: &str,
        interfaces: &super::interface::Interfaces,
    ) -> Option<Check> {
        let module = &self.modules[path];
        if !site.jsx
            || module.effects.dynamic
            || !matches!(
                site.args.as_deref(),
                Some([Data::Object(_) | Data::SpreadProps])
            )
        {
            return None;
        }
        let (spec, namespace) = module.imports.get(&id)?;
        let provider = interfaces.component(path, spec, namespace, key)?;
        let mut check = Check::new("jsx_component", "MODEL_CHECKED", "esm_namespace_component");
        check.provider = Some(provider);
        Some(check)
    }

    fn react_builtin(&self, path: &str, site: &Call, slot: u32) -> Option<Check> {
        if site.jsx
            && self.modules[path].profile.is_some_and(|p| p.react)
            && let Some((from, name)) = self.modules[path].imports.get(&slot)
            && from == "react"
            && matches!(
                name.as_str(),
                "Fragment" | "Suspense" | "StrictMode" | "Activity" | "ViewTransition"
            )
        {
            let known = site.plain_config();
            return Some(if known {
                Check::new("jsx_builtin", "MODEL_CHECKED", "react_data_config")
            } else {
                Check::new("jsx_builtin", "UNSUPPORTED", "unknown_component_config")
            });
        }
        None
    }

    fn resolve_inputs(
        &self,
        path: &str,
        site: &Call,
        signature: &Signature,
        index: &Index,
        budget: &mut usize,
    ) -> Result<ResolvedInputs, String> {
        let mut trace = vec![];
        let mut sources = vec![];
        let mut inputs = None;
        if self.modules[path].profile.is_some()
            && let Some(args) = &site.args
        {
            let mut values = args.clone();
            for v in &mut values {
                self.propagate(path, v, index, budget, &mut trace)?;
            }
            if site.jsx
                && let Data::Object(map) = &mut values[0]
            {
                map.remove("key");
            }
            signature.resolve(&mut values, |s| {
                self.shape(path, s, index, budget, &mut sources)
            })?;
            inputs = Some(values);
        }
        Ok(ResolvedInputs {
            inputs,
            trace,
            sources,
        })
    }

    fn evaluate(
        &self,
        path: &str,
        site: &Call,
        interfaces: &super::interface::Interfaces,
        index: &Index,
        budget: &mut usize,
    ) -> Result<Option<Check>, String> {
        let kind = if site.jsx {
            "jsx_component"
        } else {
            "call_pattern"
        };
        let unknown = |reason| Check::new(kind, "UNSUPPORTED", reason);
        let slot = match &site.target {
            Target::Host(tag) => {
                return Ok(Some(site.args.as_ref().map_or_else(
                    || Check::new("jsx_host", "UNSUPPORTED", "factory_signature"),
                    |a| self.modules[path].host(tag, &a[0], site.span),
                )));
            }
            Target::Fragment => {
                return Ok(Some(if site.plain_config() {
                    Check::new("jsx_fragment", "MODEL_CHECKED", "data_config")
                } else {
                    Check::new("jsx_fragment", "UNSUPPORTED", "unknown_fragment_config")
                }));
            }
            Target::Member(id, key) => {
                return Ok(Some(
                    self.namespace_component(path, site, *id, key, interfaces)
                        .unwrap_or_else(|| unknown("dynamic_tag")),
                ));
            }
            Target::Unknown => return Ok(Some(unknown("dynamic_tag"))),
            Target::Slot(slot) => *slot,
        };
        if let Some(check) = self.react_builtin(path, site, slot) {
            return Ok(Some(check));
        }
        let mut location = self.locate(path, slot, index, budget)?;
        if site.jsx
            && let Some(check) = self.component(path, slot, location, site, index)
        {
            return Ok(Some(check));
        }
        if site.jsx && !interfaces.empty() && !self.modules[path].effects.dynamic {
            let (owner, id) = location.unwrap_or((path, slot));
            if let Some((object, key)) = self.modules[owner].members.get(&id)
                && let Some(check) = self.namespace_component(owner, site, *object, key, interfaces)
            {
                return Ok(Some(check));
            }
        }
        if site.jsx
            && let Some((owner, id)) = location
            && let Some(wrapper) = self.modules[owner].wrappers.get(&id)
        {
            location = self.loaded(
                owner,
                &self.modules[owner].loaders[*wrapper].1,
                index,
                budget,
            )?;
        }
        let target = location.and_then(|(provider, id)| {
            self.modules[provider]
                .functions
                .get(&id)
                .map(|s| (provider, s))
        });
        let Some((provider, (span, signature))) = target else {
            return Ok(site.jsx.then(|| unknown("unknown_component")));
        };
        if !site.jsx && !signature.destructures() {
            return Ok(None);
        }
        if self.modules[provider].effects.dynamic || self.modules[path].effects.dynamic {
            return Ok(Some(unknown("dynamic_binding_access")));
        }
        let ResolvedInputs {
            inputs,
            trace,
            sources,
        } = self.resolve_inputs(path, site, signature, index, budget)?;
        let mut result = match inputs.as_ref().or(site.args.as_ref()) {
            None => unknown("spread_or_unsupported_arity"),
            Some(args) if site.jsx && !matches!(args[0], Data::Object(_) | Data::SpreadProps) => {
                unknown("unknown_component_config")
            }
            Some(args) => {
                let mut check = signature.check(kind, args);
                if !site.jsx && check.reason == "unestablished_input_shape" {
                    check.guard_inputs = signature
                        .guard_inputs(args, &site.argument_spans)
                        .unwrap_or_default();
                }
                check
            }
        };
        result.returns = trace;
        result.sources = sources;
        result.provider = Some((provider.to_owned(), *span));
        Ok(Some(result))
    }

    fn resolve_state(
        &self,
        path: &str,
        check: &mut Check,
        index: &Index,
        budget: &mut usize,
    ) -> Result<(), String> {
        if check.reason == "unsupported_state_protocol" {
            return Ok(());
        }
        let Some(mut state) = check.state.take() else {
            return Ok(());
        };
        state.refine(|query, prior, trace| {
            self.evaluate_kind(path, query, prior, index, budget, trace)
        })?;
        state.resolve_paths(|query, prior, trace| {
            self.alternatives(path, query, prior, index, budget, trace)
        })?;
        if check.kind == "binding_state"
            && let Some(cache) = state
                .symbol
                .and_then(|slot| self.modules[path].cache_sources(path, slot))
        {
            state.resolve_cache(cache);
        }
        *check = if check.kind == "hook_state" {
            let prior = if state.initial_empty.is_some() {
                "unknown"
            } else {
                state.invariant
            };
            state.link(check, |span, trace| {
                self.dispatch(path, span, Some(prior), index, budget, trace)
            })?
        } else {
            let [a, b] = check.span.ok_or("missing state range")?;
            state.check(check.kind, Span::new(a, b))
        };
        Ok(())
    }

    pub fn check(
        &self,
        path: &str,
        index: &Index,
        budget: &mut usize,
        interfaces: &super::interface::Interfaces,
    ) -> Result<Vec<Check>, String> {
        let mut out = self.modules[path].extra.clone();
        for check in &mut out {
            self.resolve_state(path, check, index, budget)?;
        }
        for (span, loader) in &self.modules[path].loaders {
            let mut check = Check::at("loader", "unknown_loader_export", *span);
            if let Some((provider, id)) = self.loaded(path, loader, index, budget)? {
                check.status = "MODEL_CHECKED";
                check.reason = "resolved_function_export";
                check.provider =
                    Some((provider.to_owned(), self.modules[provider].functions[&id].0));
            }
            out.push(check);
        }
        let mut factories = 0;
        for call in &self.modules[path].calls {
            if let Some(mut check) = self.evaluate(path, call, interfaces, index, budget)? {
                check.span = Some(call.span);
                out.push(check);
                factories += usize::from(call.jsx);
            }
        }
        if factories != index[path].inventory.jsx_factories {
            return Err(format!("factory inventory mismatch at {path}"));
        }
        Ok(out)
    }
}
