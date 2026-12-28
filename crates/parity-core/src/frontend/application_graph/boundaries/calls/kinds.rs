use super::{BTreeMap, Bindings, Index, Sites, bytes, read, stable, state};
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, BindingPattern, Expression, FormalParameters, FunctionBody, Statement,
        VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

mod alternatives;
mod application;
mod borrow;
mod builders;
mod cache;
mod callbacks;
mod closed;
mod completion;
mod consumers;
mod containers;
mod dictionary;
mod dominance;
mod dynamic;
mod fixed;
mod heap;
mod host;
mod intrinsics;
mod iteration;
mod keys;
mod lookups;
mod lower;
mod membership;
mod methods;
mod operations;
mod optional;
mod origins;
mod parameters;
mod persistent;
mod points;
mod props;
mod provenance;
mod relay;
mod rows;
mod selections;
mod store;
mod streams;
mod tables;
mod transfer;
mod values;
mod variants;
mod web;
use lower::Term;

pub(in crate::frontend::application_graph::boundaries) use alternatives::Domain;
pub(in crate::frontend::application_graph::boundaries) use application::CallerSet;
pub(in crate::frontend::application_graph::boundaries) use lower::Query;
type Kind = &'static str;
type Range = [u32; 2];
const UNKNOWN: Kind = "unknown";

#[derive(Default)]
pub(super) struct Definitions {
    tables: tables::Tables,
    lookups: lookups::Lookups,
    stores: store::Stores,
    persistent: persistent::Persistent,
    dynamic: dynamic::Dynamic,
    abrupt: std::collections::BTreeSet<u32>,
    points: points::Points,
    consumers: consumers::Consumers,
    flow: origins::Origins,
    application: application::Application,
    callbacks: callbacks::Callbacks,
    relays: relay::Relays,
    methods: methods::Methods,
    container_reads: BTreeMap<Range, (Range, Kind)>,
    classes: BTreeMap<u32, Range>,
    constructors: std::collections::BTreeSet<Range>,
    builders: BTreeMap<u32, builders::Builder>,
    rows: rows::Rows,
    membership: membership::Membership,
    variants: variants::Variants,
    closed: closed::Closed,
    patterns: intrinsics::Patterns,
    chains: std::collections::BTreeSet<Range>,
    hosts: host::Hosts,
    caches: BTreeMap<u32, Vec<Range>>,
    dictionaries: dictionary::Plans,
    parameters: BTreeMap<u32, parameters::Parameter>,
    asynchronous: std::collections::BTreeSet<u32>,
    resolvers: BTreeMap<u32, Range>,
    pub(super) node_functions: BTreeMap<u32, (Range, Kind)>,
    defaults: BTreeMap<u32, (Range, Term)>,
    aliases: BTreeMap<u32, u32>,
    allocations: BTreeMap<u32, heap::Allocation>,
    arguments: BTreeMap<u32, Vec<heap::Input>>,
    copies: BTreeMap<u32, u32>,
    borrowed: BTreeMap<u32, std::collections::BTreeSet<String>>,
    constants: BTreeMap<u32, (Range, Term)>,
    functions: BTreeMap<u32, Summary>,
    nullable: BTreeMap<u32, (Range, Domain)>,
    established: BTreeMap<u32, (Range, Kind)>,
    pub(super) prop_objects: BTreeMap<u32, u32>,
    prop_defaults: BTreeMap<u32, (u32, String, Range, Term)>,
    pub(super) props: BTreeMap<u32, (u32, String)>,
    configs: BTreeMap<Range, props::Config>,
    inputs: BTreeMap<u32, Vec<(Range, Term)>>,
}

struct Summary {
    slot: u32,
    asynchronous: bool,
    params: Vec<Option<u32>>,
    exits: Vec<Term>,
}

#[derive(Serialize, Clone, PartialEq, Eq)]
pub(in crate::frontend::application_graph::boundaries) struct Source {
    module: String,
    span: Range,
    rule: Kind,
    #[serde(skip_serializing_if = "Option::is_none")]
    domain: Option<(String, Kind)>,
}

impl Definitions {
    fn retract(&mut self, slot: u32) {
        self.established.remove(&slot);
        self.nullable.remove(&slot);
    }

    fn publish(&mut self, slot: u32, span: Range, kind: Kind, empty: Option<Kind>) {
        if empty.is_some() {
            self.nullable.insert(
                slot,
                (
                    span,
                    Domain {
                        payload: Some(kind),
                        empty,
                    },
                ),
            );
        } else {
            self.established.insert(slot, (span, kind));
        }
    }
}

impl Bindings {
    pub(super) fn definitions(&mut self, sem: &Semantic<'_>) {
        let Some(p) = self.profile.filter(|_| !self.effects.dynamic) else {
            return;
        };
        if p.policy.immutable_data {
            self.defs.dictionaries.collect(sem, p.react);
        }
        if p.policy.closed_calls {
            self.application_uses(sem);
        }
        self.seed_inputs();
        let mut flow = heap::Flow::default();
        let exports = self
            .exports
            .values()
            .copied()
            .collect::<std::collections::BTreeSet<_>>();
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::Function(f) if f.is_declaration() && !f.generator => {
                    self.defs.membership.predicate(sem, f);
                    if let Some(id) = &f.id {
                        if !exports.contains(&id.span.start)
                            && matches!(
                                sem.nodes().parent_kind(node.id()),
                                AstKind::Program(_)
                                    | AstKind::FunctionBody(_)
                                    | AstKind::BlockStatement(_)
                            )
                        {
                            self.inputs(sem, id, &f.params, &mut flow);
                        }
                        self.define(sem, id, &f.params, f.body.as_deref(), None, f.r#async);
                    }
                }
                AstKind::ArrayExpression(a)
                    if p.policy.immutable_data && p.standard_globals && p.standard_collections =>
                {
                    if let [oxc_ast::ast::ArrayExpressionElement::SpreadElement(e)] =
                        a.elements.as_slice()
                    {
                        self.defs
                            .flow
                            .copied
                            .insert(bytes(a.span), Term::lower(sem, &e.argument));
                    }
                }
                AstKind::BooleanLiteral(v) if p.policy.immutable_data => {
                    self.defs.variants.flags.insert(bytes(v.span), v.value);
                }
                AstKind::ObjectExpression(obj) => {
                    self.object_methods(sem, obj);
                }
                AstKind::ThisExpression(_) | AstKind::Super(_) => {
                    self.defs.methods.sensitive(node.kind().span().start);
                }
                AstKind::FormalParameter(p) => self.defs.rest(sem, &p.pattern),
                AstKind::FormalParameterRest(p) => {
                    if let BindingPattern::BindingIdentifier(id) = &p.rest.argument
                        && let Some(slot) = stable(sem.scoping(), id)
                    {
                        self.defs
                            .constants
                            .insert(slot, (bytes(p.span), Term::Value("array")));
                    }
                }
                AstKind::Class(c) => {
                    self.base_class(sem, c);
                }
                AstKind::NewExpression(n) => self.constructor(sem, n),
                AstKind::ForOfStatement(f) if !f.r#await => self.defs.iteration(sem, f),
                AstKind::ForOfStatement(f)
                    if p.browser_globals
                        && p.standard_globals
                        && p.standard_collections
                        && p.policy.immutable_data =>
                {
                    self.defs.async_iteration(sem, f);
                }
                AstKind::CallExpression(call) if p.standard_collections => {
                    self.collection_call(sem, call, p);
                }
                AstKind::VariableDeclarator(d) => {
                    self.variable(sem, d, &exports, &mut flow);
                }
                _ => (),
            }
        }
        self.collection_origins(sem, p, &flow);
        flow.finish(&mut self.defs, sem, &exports, p.standard_globals);
    }

    fn collection_origins(
        &mut self,
        sem: &Semantic<'_>,
        p: super::super::framework::Profile,
        flow: &heap::Flow,
    ) {
        if p.policy.immutable_data && p.standard_collections {
            self.rows(sem);
            if p.standard_globals {
                if p.policy.closed_calls {
                    self.factory_parameters();
                }
                self.closed_receivers(sem);
                self.stores(sem, flow);
                self.borrows(sem);
                if p.policy.closed_collections && p.policy.closed_calls {
                    self.table_uses(sem);
                    self.lookups(sem);
                }
                self.containers(sem, p.react);
            }
        }
    }

    fn collection_call(
        &mut self,
        sem: &Semantic<'_>,
        call: &oxc_ast::ast::CallExpression<'_>,
        p: super::super::framework::Profile,
    ) {
        self.iteration_callback(sem, call);
        if p.policy.immutable_data && p.standard_globals {
            self.sequence(sem, call);
        }
        self.then_input(sem, call);
        if p.standard_globals {
            self.inline_arguments(sem, call);
        }
    }
    fn variable<'a>(
        &mut self,
        sem: &Semantic<'a>,
        d: &'a oxc_ast::ast::VariableDeclarator<'a>,
        exports: &std::collections::BTreeSet<u32>,
        flow: &mut heap::Flow<'a>,
    ) {
        let Some(p) = self.profile else { return };
        if p.standard_globals {
            self.defs.flow.imported(sem, d);
            self.defs.flow.assignment(sem, d);
            self.defs.closed.local(sem, d);
            self.defs.membership.fulfilled(sem, d);
        }
        if p.react && p.closed_jsx && p.standard_collections && p.policy.immutable_data {
            self.relay(sem, d);
            if p.browser_globals && p.react_events {
                self.defs.hosts.unpack(sem, d);
            }
        }
        if p.policy.immutable_data {
            self.variant(sem, d);
        }
        self.defs.flow.local(sem, d);
        if let BindingPattern::BindingIdentifier(id) = &d.id
            && let Some(Expression::AwaitExpression(_)) = d.init.as_ref()
            && let Some(symbol) = id.symbol_id.get()
            && sem.scoping().get_resolved_references(symbol).all(|r| {
                matches!(
                    sem.nodes().parent_kind(r.node_id()),
                    AstKind::ReturnStatement(_)
                )
            })
        {
            self.defs.callbacks.returned.insert(id.span.start);
        }
        self.builder(sem, d);
        self.receiver(sem, d);
        self.pattern(sem, d);
        self.chain(sem, d);
        self.cache(sem, d);
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return;
        };
        let Some(expr) = &d.init else { return };
        let AstKind::VariableDeclaration(v) = sem.nodes().parent_kind(d.node_id.get()) else {
            return;
        };
        if !matches!(
            v.kind,
            VariableDeclarationKind::Const | VariableDeclarationKind::Let
        ) || stable(sem.scoping(), id).is_none()
        {
            return;
        }
        if !exports.contains(&id.span.start)
            && v.kind == VariableDeclarationKind::Const
            && !matches!(
                sem.nodes().parent_kind(v.node_id.get()),
                AstKind::ExportDeclaration(_)
            )
        {
            match expr.without_parentheses() {
                Expression::ArrowFunctionExpression(f) => {
                    self.inputs(sem, id, &f.params, flow);
                }
                Expression::FunctionExpression(f) if f.id.is_none() && !f.generator => {
                    self.inputs(sem, id, &f.params, flow);
                }
                _ => (),
            }
        }
        match expr.without_parentheses() {
            Expression::FunctionExpression(f) if !f.generator => {
                self.define(sem, id, &f.params, f.body.as_deref(), None, f.r#async);
            }
            Expression::ArrowFunctionExpression(f) => self.define(
                sem,
                id,
                &f.params,
                f.get_function_body(),
                f.get_expression(),
                f.r#async,
            ),
            _ => {
                let term = Term::lower(sem, expr);
                if !matches!(term, Term::Value(UNKNOWN)) {
                    self.defs
                        .constants
                        .insert(id.span.start, (bytes(d.span), term));
                }
            }
        }
    }
    fn promise_executor(&mut self, sem: &Semantic<'_>, n: &oxc_ast::ast::NewExpression<'_>) {
        if operations::unbound(sem, &n.callee) == Some("Promise")
            && let [arg] = n.arguments.as_slice()
            && let Some(executor) = arg.as_expression()
            && let Some(params) = super::dispatch::callback::callback_params(sem, executor)
        {
            for p in params.items.iter().take(2) {
                if let BindingPattern::BindingIdentifier(id) = &p.pattern
                    && let Some(slot) = stable(sem.scoping(), id)
                {
                    self.defs.resolvers.insert(slot, bytes(n.span));
                }
            }
        }
    }

    fn seed_inputs(&mut self) {
        for check in &self.extra {
            if check.status == "MODEL_CHECKED"
                && let Some(state) = &check.state
                && state.invariant != "function"
                && let Some(slot) = state.symbol
                && let Some(span) = check.span
            {
                self.defs
                    .publish(slot, span, state.invariant, state.initial_empty);
            }
        }
        for (&slot, &span) in &self.effects.callbacks {
            self.defs
                .inputs
                .insert(slot, vec![(span, Term::Incoming(span))]);
        }
    }

    fn inputs<'a>(
        &mut self,
        sem: &Semantic<'a>,
        id: &BindingIdentifier<'_>,
        params: &'a FormalParameters<'a>,
        flow: &mut heap::Flow<'a>,
    ) {
        let Some(symbol) = id.symbol_id.get() else {
            return;
        };
        if params.items.len() > 16 || !self.functions.contains_key(&id.span.start) {
            return;
        }
        self.index_calls(sem, id);
        let mut calls = vec![];
        let mut sends = vec![];
        let mut frames = vec![];
        for r in sem.scoping().get_resolved_references(symbol) {
            if calls.len() + sends.len() + frames.len() >= 16 {
                return;
            }
            let reference = bytes(sem.nodes().kind(r.node_id()).span());
            if self.effects.sent(reference) {
                sends.push(reference);
                continue;
            }
            let AstKind::CallExpression(c) = sem.nodes().parent_kind(r.node_id()) else {
                return;
            };
            if !c.optional
                && c.arguments.len() == 1
                && bytes(c.arguments[0].span()) == reference
                && c.arguments[0].as_expression().is_some()
                && self.profile.is_some_and(|p| p.browser_globals)
                && operations::unbound(sem, &c.callee) == Some("requestAnimationFrame")
            {
                frames.push(bytes(c.span));
                continue;
            }
            if c.optional
                || c.callee.span() != sem.nodes().kind(r.node_id()).span()
                || c.arguments.len() > 16
                || c.arguments.iter().any(|a| a.as_expression().is_none())
            {
                return;
            }
            calls.push(c);
        }
        if calls.is_empty() && sends.is_empty() && frames.is_empty() {
            return;
        }
        let [start, end] = self.functions[&id.span.start].0;
        calls.sort_by_key(|c| (start..end).contains(&c.span.start));
        for (i, param) in params.items.iter().enumerate() {
            if i > 0 && (!sends.is_empty() || !frames.is_empty()) {
                continue;
            }
            if param.initializer.is_none()
                && sends.is_empty()
                && frames.is_empty()
                && self.effects.arguments.range(start..end).next().is_none()
            {
                flow.parameter(sem, &param.pattern, &calls, i);
                if let [call] = calls.as_slice()
                    && let BindingPattern::BindingIdentifier(cb) = &param.pattern
                {
                    self.callback_transfers(sem, flow, cb, call, i);
                    self.defs.hosts.indexed(sem, cb, call, i);
                }
            }
            let BindingPattern::BindingIdentifier(binding) = &param.pattern else {
                continue;
            };
            let Some(slot) = stable(sem.scoping(), binding) else {
                continue;
            };
            let facts = calls
                .iter()
                .map(|c| {
                    let arg = c.arguments.get(i).and_then(|a| a.as_expression());
                    (
                        bytes(c.span),
                        arg.map_or(Term::Value("undefined"), |e| Term::lower(sem, e)),
                    )
                })
                .chain(frames.iter().map(|&s| (s, Term::Browser(s, "number"))))
                .chain(sends.iter().map(|&s| (s, Term::Incoming(s))))
                .collect();
            self.defs.inputs.insert(slot, facts);
        }
    }

    fn define(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        params: &FormalParameters<'_>,
        body: Option<&FunctionBody<'_>>,
        expression: Option<&Expression<'_>>,
        asynchronous: bool,
    ) {
        let slot = id.span.start;
        if !self.functions.contains_key(&slot) {
            return;
        }
        if asynchronous {
            self.defs.asynchronous.insert(slot);
        }
        if params.items.len() > 16 {
            return;
        }
        self.defs.flow.params(sem, slot, params);
        if self
            .profile
            .is_some_and(|p| p.policy.closed_calls && p.policy.immutable_data)
        {
            self.defs.points.signature(sem, slot, params);
        }
        self.invoked(sem, slot, params);
        for (index, param) in params.items.iter().enumerate() {
            if let Some(expr) = &param.initializer
                && let BindingPattern::BindingIdentifier(binding) = &param.pattern
                && let Some(key) = stable(sem.scoping(), binding)
            {
                self.defs.application.defaults.insert(key, (slot, index));
                self.defs
                    .defaults
                    .insert(key, (bytes(expr.span()), Term::lower(sem, expr)));
            }
        }
        if body.is_none() && expression.is_none() {
            return;
        }
        let mut exits = vec![];
        if let Some(e) = expression {
            exits.push(Term::lower(sem, e));
        } else if let Some(b) = body
            && !matches!(
                lower::block(sem, &b.statements, &mut exits, 0, &mut 128),
                Some(true)
            )
        {
            return;
        }
        if exits.is_empty()
            && !asynchronous
            && body.is_some_and(|b| {
                matches!(
                    b.statements.last(),
                    Some(oxc_ast::ast::Statement::ThrowStatement(_))
                )
            })
        {
            self.defs.abrupt.insert(slot);
        }
        if exits.is_empty() || exits.iter().any(|e| matches!(e, Term::Value(UNKNOWN))) {
            return;
        }
        let params = params
            .items
            .iter()
            .map(|p| {
                let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                    return None;
                };
                stable(sem.scoping(), id)
            })
            .collect();
        self.defs.functions.insert(
            slot,
            Summary {
                slot,
                asynchronous,
                params,
                exits,
            },
        );
    }
}

#[derive(Default)]
struct Frame<'a> {
    caller: Option<origins::Caller<'a>>,
    method: Option<Range>,
    params: &'a [Option<u32>],
    previous: Option<(u32, Kind)>,
    action_input: Option<Kind>,
}

struct Evaluation<'a> {
    sites: &'a Sites,
    index: &'a Index,
    budget: &'a mut usize,
    trace: &'a mut Vec<Source>,
    heap: Vec<store::Hypothesis>,
    remaining: usize,
}

impl Evaluation<'_> {
    fn record(&mut self, path: &str, span: Range, rule: Kind) -> Result<bool, String> {
        if self.trace.len() >= 64 {
            return Ok(false);
        }
        *self.budget = self
            .budget
            .checked_sub(1 + path.len() / 32)
            .ok_or("state evidence budget exceeded")?;
        let source = Source {
            module: path.to_owned(),
            span,
            rule,
            domain: None,
        };
        if !self.trace.contains(&source) {
            self.trace.push(source);
        }
        Ok(true)
    }

    fn argument(
        &mut self,
        path: &str,
        slot: u32,
        value: Kind,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if value == "undefined"
            && let Some((span, term)) = self.sites.modules[path].defs.defaults.get(&slot)
        {
            if !self.record(path, *span, "binding")? {
                return Ok(UNKNOWN);
            }
            return self.eval(path, term, frame, depth + 1);
        }
        Ok(value)
    }

    fn reference(
        &mut self,
        path: &str,
        slot: u32,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let start = self.trace.len();
        let mut inferred = self.infer_reference(path, slot, frame, depth)?;
        if inferred == UNKNOWN
            && frame.previous.is_none_or(|(s, _)| s != slot)
            && !frame.params.contains(&Some(slot))
        {
            self.trace.truncate(start);
            inferred = self.follow_binding(path, slot, &[], frame, depth)?;
        }
        if inferred == UNKNOWN
            && frame.previous.is_none_or(|(id, _)| id != slot)
            && let Some(route) = self.sites.modules[path].defs.callbacks.methods.get(&slot)
        {
            self.trace.truncate(start);
            inferred = self.routes(path, std::slice::from_ref(route), 0, &[], depth)?;
        }
        if inferred == UNKNOWN
            && frame.previous.is_none_or(|(id, _)| id != slot)
            && self.sites.modules[path].defs.parameters.contains_key(&slot)
        {
            self.trace.truncate(start);
            return self.parameter(path, slot, "");
        }
        if inferred == UNKNOWN
            && depth < 6
            && frame.previous.is_none_or(|(s, _)| s != slot)
            && self.sites.modules[path]
                .defs
                .flow
                .formals
                .contains_key(&slot)
        {
            self.trace.truncate(start);
            return self.invariant(path, slot, false);
        }
        Ok(inferred)
    }

    fn infer_reference(
        &mut self,
        path: &str,
        slot: u32,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let module = &self.sites.modules[path];

        if let Some((prev, kind)) = frame.previous
            && prev == slot
        {
            return Ok(kind);
        }
        if let Some(i) = frame.params.iter().position(|p| *p == Some(slot)) {
            let value = if let Some(c) = &frame.caller
                && let Some(arg) = c.args.get(i)
            {
                self.eval(c.path, arg, c.parent, depth + 1)?
            } else if i == 0 {
                frame.action_input.unwrap_or("undefined")
            } else {
                "undefined"
            };
            return self.argument(path, slot, value, frame, depth);
        }
        let (owner, id) = if module.imports.contains_key(&slot) {
            let Some(pair) = self.sites.locate(path, slot, self.index, self.budget)? else {
                return Ok(UNKNOWN);
            };
            pair
        } else {
            (path, slot)
        };
        let defs = &self.sites.modules[owner].defs;
        if defs.consumers.params.contains_key(&id) {
            return self.method_input(owner, id, depth);
        }
        if defs.relays.uses.contains_key(&id) {
            let start = self.trace.len();
            let k = self.relay_kind(owner, id, depth)?;
            if k != UNKNOWN {
                return Ok(k);
            }
            self.trace.truncate(start);
        }
        if let Some((span, t)) = defs.flow.assigned.get(&id)
            && self.record(owner, *span, "binding")?
        {
            return self.eval(owner, t, frame, depth + 1);
        }
        if let Some(&(span, kind)) = defs.established.get(&id) {
            return Ok(if self.record(owner, span, "state")? {
                kind
            } else {
                UNKNOWN
            });
        }
        if let Some((component, key, span, fallback)) = defs.prop_defaults.get(&id) {
            return self.prop(
                owner,
                *component,
                key,
                Some(props::Read::Default(*span, fallback)),
                depth,
            );
        }
        if let Some((component, key)) = defs.props.get(&id) {
            if depth < 5
                && let Some((inputs, _)) = self.sites.modules[owner].prop_inputs(*component)
                && inputs.len() > 1
            {
                let result = self.invariant(owner, id, false)?;
                if result != UNKNOWN {
                    return Ok(result);
                }
            }
            return self.prop(owner, *component, key, None, depth);
        }
        if let Some(inputs) = defs.inputs.get(&id) {
            return self.join_arguments(owner, id, inputs, depth);
        }
        if let Some(&(function, index)) = defs.application.defaults.get(&id)
            && let Some(kind) = self.application_input(owner, function, index, id, &[], depth)?
        {
            return Ok(kind);
        }
        let Some((span, expr)) = defs.constants.get(&id) else {
            return Ok(UNKNOWN);
        };
        if !self.record(owner, *span, "binding")? {
            return Ok(UNKNOWN);
        }
        if owner == path {
            self.eval(owner, expr, frame, depth + 1)
        } else {
            self.eval(owner, expr, &Frame::default(), depth + 1)
        }
    }

    fn join_arguments(
        &mut self,
        owner: &str,
        id: u32,
        inputs: &[(Range, Term)],
        depth: u8,
    ) -> Result<Kind, String> {
        let defs = &self.sites.modules[owner].defs;
        if inputs.len() > 1 && defs.flow.formals.contains_key(&id) {
            let k = self.invariant(owner, id, false)?;
            if k != UNKNOWN {
                return Ok(k);
            }
        }
        let mut result = None;
        for (span, term) in inputs {
            if !self.record(owner, *span, "argument")? {
                return Ok(UNKNOWN);
            }
            let hypothesis = Frame {
                previous: result.map(|kind| (id, kind)),
                ..Frame::default()
            };
            let ty = self.eval(owner, term, &hypothesis, depth + 1)?;
            let ty = self.argument(owner, id, ty, &Frame::default(), depth)?;
            if ty == UNKNOWN || result.is_some_and(|k| k != ty) {
                return Ok(UNKNOWN);
            }
            result = Some(ty);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }

    fn incoming(
        &mut self,
        path: &str,
        span: Range,
        parts: &[origins::Part],
        depth: u8,
    ) -> Result<Kind, String> {
        if let Some(route) = self.sites.modules[path].defs.callbacks.inline.get(&span) {
            let start = self.trace.len();
            let k = self.routes(path, std::slice::from_ref(route), 0, parts, depth)?;
            if k != UNKNOWN {
                return Ok(k);
            }
            self.trace.truncate(start);
        }
        let writes = self
            .sites
            .dispatch(path, span, None, self.index, self.budget, self.trace)?;
        let mut result = None;
        for write in &writes {
            let Some((provider, reference, _)) = write.origins().last() else {
                return Ok(UNKNOWN);
            };
            for (module, site, rule) in write.origins() {
                if !self.record(module, site, rule)? {
                    return Ok(UNKNOWN);
                }
            }
            let mut kind = if parts.is_empty() {
                write.output
            } else {
                UNKNOWN
            };
            if kind == UNKNOWN
                && write.terminal
                && let Some(actual) = self.sites.modules[provider].effects.actuals.get(&reference)
            {
                kind =
                    self.trace_value(provider, &actual.term, parts, &Frame::default(), depth + 1)?;
            }
            if kind == UNKNOWN || result.is_some_and(|k| k != kind) {
                return Ok(UNKNOWN);
            }
            result = Some(kind);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }

    fn fulfilled(kind: Kind) -> Kind {
        match kind {
            "number" | "string" | "boolean" | "bigint" | "undefined" | "null" => kind,
            _ => UNKNOWN,
        }
    }
    fn invoke(
        &mut self,
        path: &str,
        slot: u32,
        term: &Term,
        frame: &Frame<'_>,
        depth: u8,
        awaited: bool,
    ) -> Result<Kind, String> {
        let caller = &self.sites.modules[path];
        if matches!(term, Term::Call(..))
            && !caller.effects.dynamic
            && caller
                .profile
                .is_some_and(|p| p.node_builtins && p.standard_globals)
            && let Some(&(at, kind)) = caller.defs.node_functions.get(&slot)
            && self.record(path, at, "global")?
        {
            return Ok(kind);
        }
        let target = self
            .called(path, slot, frame, depth)?
            .and_then(|(provider, id)| {
                let m = &self.sites.modules[provider];
                Some((
                    provider,
                    m.functions.get(&id)?.0,
                    m.defs.asynchronous.contains(&id),
                    m.defs.functions.get(&id),
                ))
            });
        if !awaited && let Some((provider, span, true, _)) = target {
            return Ok(if self.record(provider, span, "async_return")? {
                "promise"
            } else {
                UNKNOWN
            });
        }
        let Some((provider, span, _, Some(summary))) = target else {
            return if matches!(term, Term::Initializer(_) | Term::Action(_)) {
                self.reference(path, slot, frame, depth)
            } else if !awaited && matches!(term, Term::Call(_, args) if args.is_empty()) {
                self.factory_output(path, slot, depth)
            } else {
                Ok(UNKNOWN)
            };
        };
        if !self.record(
            provider,
            span,
            if summary.asynchronous {
                "async_return"
            } else {
                "return"
            },
        )? {
            return Ok(UNKNOWN);
        }
        if !awaited
            && summary
                .exits
                .iter()
                .any(|e| matches!(e, Term::Call(..) | Term::Operator("join", _)))
        {
            let k = self.invariant(provider, summary.slot, true)?;
            if k != UNKNOWN {
                return Ok(k);
            }
        }
        let child = Self::call_frame(path, summary, term, frame);
        if awaited {
            let start = self.trace.len();
            let result = self.settlements(provider, &summary.exits, &child, depth + 1)?;
            if let Some(k) = result.only() {
                return Ok(k);
            }
            self.trace.truncate(start);
        }
        let ty = self.join(provider, &summary.exits, &child, depth)?;
        self.completed(provider, span, summary, ty, awaited)
    }

    fn call_frame<'a>(
        path: &'a str,
        summary: &'a Summary,
        term: &'a Term,
        frame: &'a Frame<'a>,
    ) -> Frame<'a> {
        let caller = if let Term::Call(_, args) = term {
            Some(origins::Caller {
                path,
                function: summary.slot,
                args,
                parent: frame,
            })
        } else {
            None
        };
        Frame {
            params: &summary.params,
            caller,
            action_input: matches!(term, Term::Action(_))
                .then_some(frame.action_input.unwrap_or(UNKNOWN)),
            ..Frame::default()
        }
    }

    fn completed(
        &mut self,
        provider: &str,
        span: Range,
        summary: &Summary,
        ty: Kind,
        awaited: bool,
    ) -> Result<Kind, String> {
        if awaited
            && ty == "record"
            && self.sites.modules[provider]
                .profile
                .is_some_and(|p| p.standard_globals)
            && summary
                .exits
                .iter()
                .all(|t| matches!(t, Term::FreshRecord(..)))
            && self.record(provider, span, "global")?
        {
            return Ok("record");
        }
        if awaited
            && ty == "data_view"
            && self.sites.modules[provider]
                .profile
                .is_some_and(|p| p.standard_globals && p.standard_collections)
            && summary
                .exits
                .iter()
                .all(|term| matches!(term, Term::Global(_, "data_view")))
            && self.record(provider, span, "collection")?
        {
            return Ok("data_view");
        }
        if awaited
            && ty == "array"
            && self.sites.modules[provider]
                .profile
                .is_some_and(|p| p.standard_collections && p.standard_globals)
            && summary.exits.iter().all(|exit| match exit {
                Term::FreshArray(..) => true,
                Term::Method(m) => matches!(m.name.as_str(), "map" | "filter" | "slice"),
                _ => false,
            })
            && self.record(provider, span, "fresh_array")?
        {
            return Ok("array");
        }
        Ok(if awaited { Self::fulfilled(ty) } else { ty })
    }

    fn join(
        &mut self,
        path: &str,
        exits: &[Term],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let mut joined = None;
        for exit in exits {
            if let Term::Call(target, _) = exit
                && let Some((owner, id)) = self.callee(path, *target, depth)?
                && self.sites.modules[owner].defs.abrupt.contains(&id)
                && self.record(owner, self.sites.modules[owner].functions[&id].0, "return")?
            {
                continue;
            }
            let next = self.eval(path, exit, frame, depth + 1)?;
            if next == UNKNOWN || joined.is_some_and(|ty| ty != next) {
                return Ok(UNKNOWN);
            }
            joined = Some(next);
        }
        Ok(joined.unwrap_or(UNKNOWN))
    }

    fn operator(
        &mut self,
        path: &str,
        op: Kind,
        pair: &(Term, Term),
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let left = self.eval(path, &pair.0, frame, depth + 1)?;
        if op == "??" && !matches!(left, UNKNOWN | "null" | "undefined") {
            return Ok(left);
        }
        if matches!(op, "??" | "||") && left == UNKNOWN {
            let start = self.trace.len();
            let possible = self.results(path, &pair.0, frame, depth + 1)?;
            if possible.payload.is_some() && possible.empty.is_some() {
                let right = self.eval(path, &pair.1, frame, depth + 1)?;
                return Ok(if possible.payload == Some(right) {
                    right
                } else {
                    UNKNOWN
                });
            }
            self.trace.truncate(start);
        }
        let right = self.eval(path, &pair.1, frame, depth + 1)?;
        Ok(match op {
            "??" if matches!(left, "null" | "undefined") => right,
            "join" | "&&" | "||" if left == right => left,
            "&&" if matches!(left, "null" | "undefined") => left,
            "||" if matches!(left, "null" | "undefined") => right,
            "+" if matches!(left, "number" | "bigint")
                && right == UNKNOWN
                && self.numeric(path, &pair.1, depth + 1)? =>
            {
                left
            }
            "+" if matches!(right, "number" | "bigint")
                && left == UNKNOWN
                && self.numeric(path, &pair.0, depth + 1)? =>
            {
                right
            }
            "numeric" if left == "bigint" => "bigint",
            "numeric" if matches!(left, "string" | "number" | "boolean" | "null" | "undefined") => {
                "number"
            }
            _ => state::binary(op, left, right),
        })
    }

    fn present(
        &mut self,
        path: &str,
        span: Range,
        slot: u32,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if let Some(lookup) = self.sites.modules[path].origins.selected.get(&slot)
            && self.record(path, span, "guard")?
            && self.record(path, *lookup, "finite_lookup")?
        {
            Ok("string")
        } else {
            self.restricted(path, slot, span, "both", frame, depth)
        }
    }

    fn web_result(&mut self, path: &str, span: Range, kind: Kind) -> Result<Kind, String> {
        let rule = if kind == "array" {
            "media_sequence"
        } else {
            "browser"
        };
        if self.sites.modules[path]
            .profile
            .is_some_and(|p| p.browser_globals && p.standard_collections && p.standard_globals)
            && self.record(path, span, rule)?
        {
            Ok(kind)
        } else {
            Ok(UNKNOWN)
        }
    }

    fn await_result(
        &mut self,
        path: &str,
        inner: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if let Term::Method(m) = inner
            && matches!(m.name.as_str(), "text" | "arrayBuffer")
            && self.file_receiver(path, &m.receiver, frame, depth)?
        {
            return self.web_result(
                path,
                m.span,
                if m.name == "text" {
                    "string"
                } else {
                    "array_buffer"
                },
            );
        }
        if let Term::WebPromise(span, kind) = inner {
            return self.web_result(path, *span, kind);
        }
        if matches!(inner, Term::Reference(_)) {
            return Ok(self
                .settle(path, inner, frame, depth + 1)?
                .only()
                .unwrap_or(UNKNOWN));
        }
        if let Term::Call(slot, _) = inner {
            self.invoke(path, *slot, inner, frame, depth, true)
        } else {
            Ok(Self::fulfilled(self.eval(path, inner, frame, depth + 1)?))
        }
    }
    fn guarded_kind(
        &mut self,
        path: &str,
        term: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let module = &self.sites.modules[path];
        match term {
            Term::MemberOf(span, slot, test) => {
                if let Some((owner, id)) = self.callee(path, *test, depth)?
                    && let Some(&(at, kind)) = self.sites.modules[owner]
                        .defs
                        .membership
                        .primitives
                        .get(&id)
                    && !self.sites.modules[owner].effects.dynamic
                    && self.record(path, *span, "guard")?
                    && self.record(owner, at, "return")?
                {
                    Ok(kind)
                } else if self.membership(path, *span, *test, depth)?.is_some() {
                    Ok("string")
                } else {
                    self.reference(path, *slot, frame, depth)
                }
            }
            Term::BuiltinTest(span, slot, kind) => {
                if module.profile.is_some_and(|p| {
                    p.standard_globals && (*kind == "number" || p.standard_collections)
                }) && self.record(path, *span, "global")?
                    && (*kind == "number" || self.record(path, *span, "collection")?)
                {
                    Ok(kind)
                } else {
                    self.reference(path, *slot, frame, depth)
                }
            }
            Term::Guard(span, kind) => Ok(if self.record(path, *span, "guard")? {
                kind
            } else {
                UNKNOWN
            }),
            _ => Ok(UNKNOWN),
        }
    }

    fn eval(
        &mut self,
        path: &str,
        term: &Term,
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
            .ok_or("state value budget exceeded")?;
        let module = &self.sites.modules[path];
        match term {
            Term::Value(k) | Term::Local(_, k) => Ok(k),
            Term::Text(_) => Ok("string"),
            Term::Construct(span, slot) => self.instance(path, *slot, *span),
            Term::Transform(..) | Term::BrowserMaybe(..) | Term::OptionalJoin(..) => Ok(UNKNOWN),
            Term::StreamItem(span, src) => self.stream_item(path, *span, src, frame, depth),
            Term::Host(span) => self.host_read(path, *span),
            Term::HostProduct(at, call, kind) => Ok(
                if module.profile.is_some_and(|p| p.browser_globals)
                    && self.record(path, *at, "browser")?
                    && self.record(path, *call, "browser")?
                {
                    kind
                } else {
                    UNKNOWN
                },
            ),
            Term::FreshArray(..) => Ok("array"),
            Term::FreshRecord(..) | Term::PartialRecord(..) | Term::Factory(_) => Ok("record"),
            Term::Promise(span) => Ok(if self.record(path, *span, "async_return")? {
                "promise"
            } else {
                UNKNOWN
            }),
            Term::Unpack(span, value)
                if module.profile.is_some_and(|p| p.standard_collections)
                    && self.record(path, *span, "collection")? =>
            {
                self.eval(path, value, frame, depth + 1)
            }
            Term::Incoming(span) => self.incoming(path, *span, &[], depth),
            Term::Exits(span, exits) if self.record(path, *span, "return")? => {
                self.join(path, exits, frame, depth)
            }
            Term::LastIndex(span, _)
                if module.defs.patterns.indices.contains(span)
                    && self.record(path, *span, "immutable_data")? =>
            {
                Ok("number")
            }
            Term::Read(..) | Term::Projection(..) | Term::Optional(..) | Term::Tuple(..) => {
                self.read_field(path, term, frame, depth)
            }
            Term::LastIndex(_, slot) => self.project(path, *slot, "lastIndex", frame, depth),
            Term::Index(span, slot, key) => self.lookup(path, *span, *slot, key, frame, depth),
            Term::Column(..) => self.column_path(path, term, &[], frame, depth),
            Term::Iterated(iteration) => self.iterated(path, iteration, frame, depth),
            Term::Metadata(span, inner, key) => {
                self.metadata(path, *span, inner, key, frame, depth)
            }
            Term::Tagged(tag) => self.reference(path, tag.slot, frame, depth),
            Term::Selected(tag, key) => self.selected(path, tag, key, frame, depth),
            Term::Reference(slot) => self.reference(path, *slot, frame, depth),
            Term::MemberOf(..) | Term::BuiltinTest(..) | Term::Guard(..) => {
                self.guarded_kind(path, term, frame, depth)
            }
            Term::Call(slot, _) | Term::Initializer(slot) | Term::Action(slot) => {
                self.invoke(path, *slot, term, frame, depth, false)
            }
            Term::WebResult(span, kind) => self.web_result(path, *span, kind),
            Term::WebPromise(span, kind) => Ok(if self.web_result(path, *span, kind)? == UNKNOWN {
                UNKNOWN
            } else {
                "promise"
            }),
            Term::Restricted(span, slot, which) => {
                self.restricted(path, *slot, *span, which, frame, depth)
            }
            Term::Present(span, slot) => self.present(path, *span, *slot, frame, depth),
            Term::Then(span, t) => self.then_value(path, *span, t, frame, depth),
            Term::Await(inner) => self.await_result(path, inner, frame, depth),
            Term::Operator(op, pair) => self.operator(path, op, pair, frame, depth),
            Term::Method(m) => self.method(path, m, frame, depth),
            Term::Random(span, output) => self.random_result(path, *span, output),
            Term::Browser(span, output)
                if module.profile.is_some_and(|p| p.browser_globals)
                    && self.record(path, *span, "browser")? =>
            {
                Ok(output)
            }
            Term::Global(span, output)
                if module.profile.is_some_and(|p| p.standard_globals)
                    && self.record(path, *span, "global")? =>
            {
                Ok(output)
            }
            Term::Unpack(..) | Term::Exits(..) | Term::Browser(..) | Term::Global(..) => {
                Ok(UNKNOWN)
            }
        }
    }
}

impl Sites {
    pub(super) fn shape(
        &self,
        path: &str,
        data: &super::Data,
        index: &Index,
        budget: &mut usize,
        trace: &mut Vec<Source>,
    ) -> Result<Option<super::Data>, String> {
        use super::Data;
        let term = match data {
            Data::Builtin(span, slot, kind) => Term::BuiltinTest(*span, *slot, kind),
            Data::Reference(s) => Term::Reference(*s),
            Data::Field(s, key) => Term::Read(*s, key.clone()),
            Data::Choice(pair) => {
                let start = trace.len();
                let mut branch = |v: &Data| match v {
                    Data::NonNull | Data::Primitive | Data::Object(_) => Ok(Some(Data::NonNull)),
                    Data::Array => Ok(Some(Data::Array)),
                    Data::Guarded(span, _) => {
                        let mut engine = Evaluation {
                            sites: self,
                            index,
                            budget,
                            trace,
                            heap: vec![],
                            remaining: 256,
                        };
                        Ok(engine
                            .record(path, *span, "guard")?
                            .then_some(Data::NonNull))
                    }
                    _ => self.shape(path, v, index, budget, trace),
                };
                return match (branch(&pair.0)?, branch(&pair.1)?) {
                    (Some(Data::Array), Some(Data::Array)) => Ok(Some(Data::Array)),
                    (Some(_), Some(_)) => Ok(Some(Data::NonNull)),
                    _ => {
                        trace.truncate(start);
                        Ok(None)
                    }
                };
            }
            Data::Invocation(s, args) => Term::Call(*s, vec![Term::Value(UNKNOWN); args.len()]),
            _ => return Ok(None),
        };
        let count = trace.len();
        let mut engine = Evaluation {
            sites: self,
            index,
            budget,
            trace,
            heap: vec![],
            remaining: 256,
        };
        let ty = engine.eval(path, &term, &Frame::default(), 0)?;
        if matches!(ty, UNKNOWN | "null" | "undefined") {
            trace.truncate(count);
            return Ok(None);
        }
        if ty == "array"
            && self.modules[path]
                .profile
                .is_some_and(|p| p.standard_collections)
        {
            return Ok(Some(Data::Array));
        }
        Ok(Some(Data::NonNull))
    }

    pub(in crate::frontend::application_graph::boundaries) fn establish(
        &mut self,
        index: &Index,
        budget: &mut usize,
    ) -> Result<(), String> {
        for _ in 0..3 {
            let mut next = vec![];
            for (path, m) in &self.modules {
                for (i, check) in m.extra.iter().enumerate() {
                    let Some(state) = &check.state else { continue };
                    let Some(slot) = state.symbol else { continue };
                    if check.status != "UNSUPPORTED" || check.reason == "unsupported_state_protocol"
                    {
                        continue;
                    }
                    let Some(span) = check.span else { continue };
                    let mut resolved = check.clone();
                    self.resolve_state(path, &mut resolved, index, budget)?;
                    if resolved.status == "MODEL_CHECKED"
                        && let Some(s) = &resolved.state
                        && s.invariant != "function"
                    {
                        next.push((
                            path.clone(),
                            i,
                            slot,
                            span,
                            s.invariant,
                            s.initial_empty,
                            resolved,
                        ));
                    }
                }
            }
            if next.is_empty() {
                break;
            }
            for (path, i, slot, span, kind, empty, check) in next {
                let m = self.modules.get_mut(&path).ok_or("state module missing")?;
                m.defs.publish(slot, span, kind, empty);
                m.extra[i] = check;
            }
        }
        self.induct(index, budget)
    }

    fn induct(&mut self, index: &Index, budget: &mut usize) -> Result<(), String> {
        let mut candidates = vec![];
        for (path, m) in &self.modules {
            for (i, check) in m.extra.iter().enumerate() {
                if check.status != "UNSUPPORTED" || check.reason == "unsupported_state_protocol" {
                    continue;
                }
                let (Some(state), Some(span)) = (&check.state, check.span) else {
                    continue;
                };
                let Some(slot) = state.symbol else { continue };
                if m.defs.nullable.contains_key(&slot) || m.defs.established.contains_key(&slot) {
                    continue;
                }
                let proposal = state.proposal(|query, trace| {
                    self.evaluate_kind(path, query, UNKNOWN, index, budget, trace)
                })?;
                if let Some(kind) = proposal {
                    let entry = (span, kind, state.initial_empty);
                    candidates.push((path.clone(), i, slot, entry));
                }
            }
        }
        for (path, _, slot, entry) in &candidates {
            self.modules
                .get_mut(path)
                .ok_or("state module missing")?
                .defs
                .publish(*slot, entry.0, entry.1, entry.2);
        }
        for _ in 0..8 {
            if candidates.is_empty() {
                break;
            }
            let mut proven = vec![];
            let mut failed = vec![];
            for (path, i, slot, entry) in candidates {
                let mut check = self.modules[&path].extra[i].clone();
                self.resolve_state(&path, &mut check, index, budget)?;
                if check.status == "MODEL_CHECKED"
                    && check
                        .state
                        .as_ref()
                        .is_some_and(|s| s.invariant == entry.1 && s.initial_empty == entry.2)
                {
                    proven.push((path, i, slot, entry, check));
                } else {
                    failed.push((path, slot));
                }
            }
            if failed.is_empty() {
                for (path, i, _, _, check) in proven {
                    self.modules
                        .get_mut(&path)
                        .ok_or("state module missing")?
                        .extra[i] = check;
                }
                return Ok(());
            }
            for (path, slot) in failed {
                self.modules
                    .get_mut(&path)
                    .ok_or("state module missing")?
                    .defs
                    .retract(slot);
            }
            candidates = proven
                .into_iter()
                .map(|(path, i, slot, entry, _)| (path, i, slot, entry))
                .collect();
        }
        for (path, _, slot, _) in candidates {
            self.modules
                .get_mut(&path)
                .ok_or("state module missing")?
                .defs
                .retract(slot);
        }
        Ok(())
    }

    pub(super) fn evaluate_kind(
        &self,
        path: &str,
        query: &Query,
        prior: Kind,
        index: &Index,
        budget: &mut usize,
        trace: &mut Vec<Source>,
    ) -> Result<Kind, String> {
        let mut engine = Evaluation {
            sites: self,
            index,
            budget,
            trace,
            heap: vec![],
            remaining: 256,
        };
        let frame = Frame {
            previous: query.previous.map(|s| (s, prior)),
            action_input: Some(prior),
            ..Frame::default()
        };
        if query.op == "store"
            && let Term::Reference(id) = query.term
            && let Some(span) = self.modules[path].defs.resolvers.get(&id)
            && self.modules[path]
                .profile
                .is_some_and(|p| p.standard_globals)
            && engine.record(path, *span, "global")?
        {
            return Ok("function");
        }
        let start = engine.trace.len();
        let mut rhs = engine.eval(path, &query.term, &frame, 0)?;
        if rhs == UNKNOWN && !matches!(query.term, Term::Value(_)) {
            engine.trace.truncate(start);
            let values = engine.values(path, &query.term, &frame, 0)?;
            rhs = values.domain().only().unwrap_or(UNKNOWN);
            if rhs == UNKNOWN
                && matches!(
                    query.op,
                    "+" | "-" | "*" | "/" | "%" | "**" | "<<" | ">>" | "&" | "|" | "^"
                )
                && let Some(kind) = values::Values::one(prior)
                    .apply(query.op, values)
                    .domain()
                    .only()
            {
                return Ok(kind);
            }
        }
        Ok(match query.op {
            "=" | "store" | "??" | "||" | "&&" => rhs,
            "increment" if prior == "bigint" => "bigint",
            "increment" if matches!(prior, "number" | "string" | "boolean") => "number",
            "+" if matches!(prior, "number" | "bigint")
                && rhs == UNKNOWN
                && engine.numeric(path, &query.term, 0)? =>
            {
                prior
            }
            op => state::binary(op, prior, rhs),
        })
    }
}

impl Definitions {
    pub(super) fn array(&self, slot: u32) -> Option<Range> {
        let &(span, kind) = self.established.get(&slot)?;
        (kind == "array").then_some(span)
    }
}

impl Bindings {
    fn constructor(&mut self, sem: &Semantic<'_>, n: &oxc_ast::ast::NewExpression<'_>) {
        self.defs.constructors.insert(bytes(n.span));
        if let Some(name) = operations::unbound(sem, &n.callee)
            && operations::typed_array(name)
        {
            self.defs.flow.buffers.insert(
                bytes(n.span),
                if name.starts_with("Big") {
                    "bigint"
                } else {
                    "number"
                },
            );
        }
        self.promise_executor(sem, n);
        self.observer_input(sem, n);
    }
}

pub(super) fn node_output(spec: &str, key: &str) -> Option<Kind> {
    match (spec, key) {
        (
            "node:path",
            "dirname" | "basename" | "extname" | "normalize" | "relative" | "resolve" | "join",
        )
        | ("node:url", "fileURLToPath") => Some("string"),
        ("node:path", "isAbsolute") => Some("boolean"),
        ("node:path", "parse") => Some("record"),
        (
            "node:fs/promises",
            "readFile" | "writeFile" | "copyFile" | "mkdir" | "readdir" | "stat" | "unlink"
            | "rename" | "rm",
        ) => Some("promise"),
        _ => None,
    }
}

impl Bindings {
    pub(super) fn literal_strings(&self, id: u32) -> Option<std::collections::BTreeSet<String>> {
        self.defs.rows.keys.get(&id).cloned()
    }
}
