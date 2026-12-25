mod eager;
mod imports;
mod sequences;
use super::super::{ReactRuntime, StartupPolicy, dependency::Registry};
use super::{Bindings, Index, Sites, bytes, flow, read, stable};
use crate::frontend::emitted_jsx::name;
use oxc_ast::ast::{
    BindingPattern, CallExpression, Class, ClassElement, Declaration, ExportDefaultDeclarationKind,
    Expression, ObjectExpression, ObjectMethodKind, ObjectPropertyKind, PropertyKey, Statement,
    VariableDeclaration, VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, VecDeque};

type Span = [u32; 2];
type Rule = &'static str;

#[derive(Default)]
pub(super) struct Plan {
    surface: Option<usize>,
    standard: bool,
    browser: bool,
    collections: bool,
    summaries: BTreeMap<u32, imports::Summary>,
    helpers: BTreeMap<u32, (String, imports::Summary)>,
    applications: Vec<(Span, String, Span)>,
    active: BTreeSet<u32>,
    frames: Vec<u32>,
    values: BTreeMap<u32, Value>,
    client: bool,
    directive: Option<Span>,
    eager: Vec<(Span, Span)>,
    data: Vec<(u32, String, u32)>,
    intrinsics: Vec<Span>,
    ready: BTreeSet<u32>,
    imports: BTreeSet<u32>,
    calls: Vec<(Span, u32)>,
    failure: Option<Span>,
    allocations: usize,
    properties: usize,
    nodes: usize,
}

#[derive(Serialize)]
pub(in crate::frontend::application_graph::boundaries) struct Startup {
    pub local: Rule,
    pub closure: Rule,
    #[serde(skip_serializing_if = "Option::is_none")]
    order: Option<usize>,
    pub reason: Rule,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    intrinsics: Vec<Span>,
    #[serde(skip_serializing_if = "Option::is_none")]
    client_directive: Option<Span>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    eager_calls: Vec<(Span, Span)>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    imported_data: Vec<(u32, String, u32)>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    imported_calls: Vec<(Span, String, Span)>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    host_requests: Vec<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    dependency_requests: Vec<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    factory_calls: Vec<(Span, String, String)>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    registrations: Vec<(Span, String, Rule)>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    deferred: Vec<(Span, String, Span)>,
    statements: usize,
    allocations: usize,
    properties: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    span: Option<Span>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    identities: Vec<(Span, String, Span)>,
    #[serde(skip_serializing_if = "Option::is_none")]
    blocked_request: Option<usize>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub data_exports: BTreeMap<String, u32>,
    #[serde(skip)]
    pub data_only: bool,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
enum Value {
    Data,
    IfIdentity(Span),
    Number,
    Text(u32),
    Function,
    Record(u32),
    Dense(sequences::Dense),
    Encoder,
    Typed,
    Date,
    #[default]
    Other,
}

impl Value {
    fn data(self) -> bool {
        !matches!(self, Self::Other | Self::IfIdentity(_) | Self::Function)
    }

    fn text_bound(self) -> Option<u32> {
        match self {
            Self::Number => Some(32),
            Self::Text(n) => Some(n),
            _ => None,
        }
    }

    fn join(self, other: Self) -> Option<Self> {
        let size = self.text_bound()?.checked_add(other.text_bound()?)?;
        (size <= 65536).then_some(Self::Text(size))
    }
}

fn global(sem: &Semantic<'_>, e: &Expression<'_>, name: &str) -> bool {
    matches!(e.without_parentheses(),Expression::Identifier(id) if id.name==name && id.reference_id.get().is_some_and(|r|sem.scoping().get_reference(r).symbol_id().is_none()))
}

impl Plan {
    fn expr(&mut self, sem: &Semantic<'_>, e: &Expression<'_>, depth: u8) -> Option<Value> {
        if depth >= 24 || self.nodes >= 8192 {
            return None;
        }
        self.nodes += 1;
        let next = depth + 1;
        match e.without_parentheses() {
            Expression::BooleanLiteral(_)
            | Expression::NullLiteral(_)
            | Expression::BigIntLiteral(_) => return Some(Value::Data),
            Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) => {
                return Some(Value::Function);
            }
            Expression::RegExpLiteral(_) => {
                self.allocations += 1;
                return Some(Value::Data);
            }
            Expression::NumericLiteral(_) => return Some(Value::Number),
            Expression::StringLiteral(s) => return Some(Value::Text(s.span.size())),
            Expression::TemplateLiteral(t) => {
                let mut bound = Value::Text(t.span.size());
                for item in &t.expressions {
                    bound = bound.join(self.expr(sem, item, next)?)?;
                }
                return Some(bound);
            }
            Expression::Identifier(id) => {
                if let Some(slot) = read(sem.scoping(), e) {
                    if !self.ready.contains(&slot) && !self.imports.contains(&slot) {
                        return None;
                    }
                    return Some(self.values.get(&slot).copied().unwrap_or_default());
                }
                if !matches!(id.name.as_str(), "undefined" | "Infinity" | "NaN")
                    || !global(sem, e, id.name.as_str())
                {
                    return None;
                }
                if id.name != "undefined" {
                    return Some(Value::Number);
                }
            }
            Expression::UnaryExpression(u) => {
                let arg = self.expr(sem, &u.argument, next)?;
                match u.operator.as_str() {
                    "!" | "void" => (),
                    "typeof" => return Some(Value::Text(9)),
                    "-" | "+" | "~" if arg == Value::Number => return Some(Value::Number),
                    _ => return None,
                }
            }
            Expression::BinaryExpression(binary) => {
                let left = self.expr(sem, &binary.left, next)?;
                let right = self.expr(sem, &binary.right, next)?;
                if binary.operator.as_str() == "+"
                    && matches!((left, right), (Value::Text(_), _) | (_, Value::Text(_)))
                {
                    return left.join(right);
                }
                if left == Value::Number
                    && right == Value::Number
                    && matches!(
                        binary.operator.as_str(),
                        "+" | "-" | "*" | "**" | "/" | "%" | "&" | "|" | "^" | "<<" | ">>" | ">>>"
                    )
                {
                    return Some(Value::Number);
                }
                return None;
            }
            Expression::StaticMemberExpression(m) if self.standard && !m.optional => {
                if global(sem, &m.object, "Math")
                    && matches!(
                        m.property.name.as_str(),
                        "PI" | "E" | "LN2" | "LN10" | "LOG2E" | "LOG10E" | "SQRT1_2" | "SQRT2"
                    )
                {
                    self.intrinsic(m.span)?;
                    return Some(Value::Number);
                }
                if m.property.name == "length"
                    && matches!(
                        self.expr(sem, &m.object, next)?,
                        Value::Dense(_) | Value::Text(_)
                    )
                {
                    return Some(Value::Number);
                }
                return None;
            }
            Expression::NewExpression(n) => return self.construct(sem, n, next),
            Expression::ArrayExpression(a) => return self.array(sem, a, next),
            Expression::ObjectExpression(o) => {
                self.record(sem, o, depth)?;
                return Some(Value::Record(u32::try_from(o.properties.len()).ok()?));
            }
            Expression::CallExpression(c) if !c.optional => return self.invoke(sem, c, next),
            _ => return None,
        }
        Some(Value::Data)
    }

    fn intrinsic(&mut self, span: oxc_span::Span) -> Option<()> {
        if self.intrinsics.contains(&bytes(span)) {
            return Some(());
        }
        if self.intrinsics.len() >= 64 {
            return None;
        }
        self.intrinsics.push(bytes(span));
        Some(())
    }

    fn linked_call(
        &mut self,
        sem: &Semantic<'_>,
        c: &CallExpression<'_>,
        slot: u32,
        next: u8,
    ) -> Option<Value> {
        if !self.active.is_empty() || c.arguments.len() != 1 || self.calls.len() >= 64 {
            return None;
        }
        let arg = self.expr(sem, c.arguments[0].as_expression()?, next)?;
        self.calls.push((bytes(c.span), slot));
        Some(if arg.data() {
            Value::IfIdentity(bytes(c.span))
        } else {
            Value::Other
        })
    }

    fn class(&mut self, sem: &Semantic<'_>, class: &Class<'_>) -> Option<()> {
        if !class.decorators.is_empty() {
            return None;
        }
        if let Some(heritage) = &class.heritage {
            let base = &heritage.expression;
            if !self.standard || !global(sem, base, "Error") {
                return None;
            }
            self.intrinsic(base.span())?;
        }
        for member in &class.body.body {
            let key = match member {
                ClassElement::MethodDefinition(m) if m.decorators.is_empty() && !m.r#static => {
                    &m.key
                }
                ClassElement::PropertyDefinition(p) if p.decorators.is_empty() && !p.r#static => {
                    &p.key
                }
                _ => return None,
            };
            name(key)?;
        }
        if let Some(id) = &class.id
            && let Some(slot) = stable(sem.scoping(), id)
        {
            self.ready.insert(slot);
        }
        self.allocations += 1;
        Some(())
    }

    fn record(&mut self, sem: &Semantic<'_>, o: &ObjectExpression<'_>, depth: u8) -> Option<()> {
        self.allocations += 1;
        self.properties += o.properties.len();
        let mut keys = BTreeSet::new();
        for entry in &o.properties {
            let (key, value) = match entry {
                ObjectPropertyKind::ObjectProperty(p) => (&p.key, Some(&p.value)),
                ObjectPropertyKind::MethodProperty(m) if m.kind == ObjectMethodKind::Method => {
                    (&m.key, None)
                }
                _ => return None,
            };
            let key = match key {
                PropertyKey::StaticNumericLiteral(n)
                    if n.value.fract() == 0.0 && (0.0..=4_294_967_294.0).contains(&n.value) =>
                {
                    Cow::Owned(n.value.to_string())
                }
                key => Cow::Borrowed(name(key)?),
            };
            if !keys.insert(key) {
                return None;
            }
            if let Some(v) = value {
                self.expr(sem, v, depth + 1)?;
            }
        }
        Some(())
    }

    fn declare(&mut self, sem: &Semantic<'_>, v: &VariableDeclaration<'_>) -> Option<()> {
        if !matches!(
            v.kind,
            VariableDeclarationKind::Const
                | VariableDeclarationKind::Let
                | VariableDeclarationKind::Var
        ) {
            return None;
        }
        for d in &v.declarations {
            let BindingPattern::BindingIdentifier(id) = &d.id else {
                return None;
            };
            let value = if let Some(init) = &d.init {
                self.expr(sem, init, 0)?
            } else {
                Value::Other
            };
            if let Some(slot) = stable(sem.scoping(), id) {
                self.ready.insert(slot);
                if v.kind == VariableDeclarationKind::Const && value != Value::Other {
                    self.values.insert(slot, value);
                }
            }
        }
        Some(())
    }

    fn statement(&mut self, sem: &Semantic<'_>, s: &Statement<'_>) -> Option<()> {
        match s {
            Statement::EmptyStatement(_)
            | Statement::FunctionDeclaration(_)
            | Statement::ExportNamedDeclaration(_) => Some(()),
            Statement::ImportDeclaration(i) if i.phase.is_none() && i.with_clause.is_none() => {
                Some(())
            }
            Statement::ExportFromDeclaration(e) if e.with_clause.is_none() => Some(()),
            Statement::ExportAllDeclaration(e) if e.with_clause.is_none() => Some(()),
            Statement::VariableDeclaration(v) => self.declare(sem, v),
            Statement::ClassDeclaration(c) => self.class(sem, c),
            Statement::ExportDeclaration(e) => match &e.declaration {
                Declaration::VariableDeclaration(v) => self.declare(sem, v),
                Declaration::ClassDeclaration(c) => self.class(sem, c),
                Declaration::FunctionDeclaration(_) => Some(()),
                _ => None,
            },
            Statement::ExportDefaultDeclaration(e) => match &e.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(_) => Some(()),
                v => self.expr(sem, v.as_expression()?, 0).map(|_| ()),
            },
            _ => None,
        }
    }
}

impl Bindings {
    fn local_surface(&self, sem: &Semantic<'_>) -> Option<usize> {
        use crate::frontend::modules::{Binding, exports};
        let names = exports(sem.nodes().program()).ok()?;
        if names.is_empty() || names.len() != self.exports.len() {
            return None;
        }
        for (public, binding) in &names {
            let Binding::Local(local) = binding else {
                return None;
            };
            let symbol = sem.scoping().get_root_binding((*local).into())?;
            if self.exports.get(public) != Some(&sem.scoping().symbol_span(symbol).start) {
                return None;
            }
        }
        Some(names.len())
    }

    pub(super) fn plan(&mut self, sem: &Semantic<'_>) {
        let body = &sem.nodes().program().body;
        self.statements = body.len();
        let surface = (!self.exports.is_empty())
            .then(|| self.local_surface(sem))
            .flatten();
        let plan = &mut self.plan;
        plan.surface = surface;
        let directives = &sem.nodes().program().directives;
        for directive in directives {
            match directive.directive.as_str() {
                "use strict" => (),
                "use client" if !plan.client => {
                    plan.client = true;
                    plan.directive = Some(bytes(directive.span));
                }
                _ if self
                    .profile
                    .is_some_and(|p| p.policy.startup != StartupPolicy::Closed) =>
                {
                    plan.failure = Some(bytes(directive.span));
                    return;
                }
                _ => (),
            }
        }
        plan.browser = self.profile.is_some_and(|p| p.browser_globals);
        plan.collections = self
            .profile
            .is_some_and(|p| p.standard_globals && p.standard_collections);
        plan.standard = self.profile.is_some_and(|p| p.standard_globals);
        plan.imports.extend(self.imports.keys());
        for stmt in body {
            let f = match stmt {
                Statement::FunctionDeclaration(f) => f,
                Statement::ExportDeclaration(e) => match &e.declaration {
                    Declaration::FunctionDeclaration(f) => f,
                    _ => continue,
                },
                _ => continue,
            };
            if let Some(slot) = f.id.as_ref().and_then(|id| stable(sem.scoping(), id)) {
                plan.ready.insert(slot);
                plan.values.insert(slot, Value::Function);
            }
        }
        let exported = self.exports.values().copied().collect::<BTreeSet<_>>();

        if self.profile.is_some_and(|p| p.policy.immutable_data) {
            plan.summarize(sem, &exported);
        }
        for stmt in body {
            if plan.statement(sem, stmt).is_none() {
                plan.failure = Some(bytes(stmt.span()));
                break;
            }
        }
        plan.ready.clear();
        plan.helpers.clear();
        plan.values.retain(|slot, _| exported.contains(slot));
        plan.imports.clear();
    }
}

impl Sites {
    fn local(
        &self,
        path: &str,
        index: &Index,
        budget: &mut usize,
        deps: &Registry,
        react: Option<&ReactRuntime>,
    ) -> Result<Startup, String> {
        let m = &self.modules[path];
        let mut out = Startup {
            local: "UNSUPPORTED",
            closure: "UNSUPPORTED",
            order: None,
            reason: "unsupported_top_level",
            intrinsics: m.plan.intrinsics.clone(),
            client_directive: m.plan.directive,
            eager_calls: m.plan.eager.clone(),
            imported_data: m.plan.data.clone(),
            imported_calls: m.plan.applications.clone(),
            statements: m.statements,
            allocations: m.plan.allocations,
            properties: m.plan.properties,
            span: m.plan.failure,
            host_requests: vec![],
            dependency_requests: vec![],
            factory_calls: vec![],
            registrations: vec![],
            deferred: vec![],
            identities: vec![],
            blocked_request: None,
            data_exports: BTreeMap::new(),
            data_only: false,
        };
        if out.span.is_some() {
            return Ok(out);
        }
        for &(span, slot) in &m.plan.calls {
            out.span = Some(span);
            out.reason = "unverified_initializer_call";
            if m.profile
                .is_some_and(|p| p.policy.startup == StartupPolicy::DeferredLoaders)
                && let Some((_, loader)) = m.loaders.iter().find(|(s, _)| bytes(*s) == span)
            {
                let Some((provider, id)) = self.loaded(path, loader, index, budget)? else {
                    return Ok(out);
                };
                out.deferred.push((
                    span,
                    provider.to_owned(),
                    self.modules[provider].functions[&id].0,
                ));
                continue;
            }
            if let Some((module, export)) = m.imports.get(&slot)
                && module == "react"
                && m.profile.is_some_and(|p| p.react)
                && let Some(condition) =
                    react.and_then(|snapshot| snapshot.condition(export, m.plan.client))
            {
                out.registrations.push((span, export.clone(), condition));
                continue;
            }
            if let Some((name, export)) = m.imports.get(&slot)
                && deps.factory(path, name, export)
            {
                out.factory_calls.push((span, name.clone(), export.clone()));
                continue;
            }
            let Some((provider, id)) = self.locate(path, slot, index, budget)? else {
                return Ok(out);
            };
            let source = &self.modules[provider];
            if !matches!(
                source.returns.get(&id),
                Some((1, flow::Summary::Identity(0)))
            ) {
                return Ok(out);
            }
            out.identities
                .push((span, provider.to_owned(), source.functions[&id].0));
        }
        for (name, slot) in &m.exports {
            if let Some(&value) = m.plan.values.get(slot)
                && (value.data()
                    || matches!(value,Value::IfIdentity(call) if out.identities.iter().any(|i|i.0==call)))
            {
                out.data_exports.insert(name.clone(), *slot);
            }
        }
        out.data_only = m.plan.surface == Some(out.data_exports.len());
        out.local = "MODEL_CHECKED";
        out.span = None;
        out.reason = "dependency_or_cycle";
        Ok(out)
    }

    pub(in crate::frontend::application_graph::boundaries) fn startup(
        &mut self,
        files: &super::super::Files<'_>,
        index: &Index,
        budget: &mut usize,
        deps: &Registry,
        react: Option<&ReactRuntime>,
    ) -> Result<BTreeMap<String, Startup>, String> {
        let mut results = BTreeMap::new();
        let mut users = BTreeMap::<&str, Vec<&str>>::new();
        let mut pending = BTreeMap::new();
        let mut queue = VecDeque::new();
        for (path, module) in index {
            let mut status = self.local(path, index, budget, deps, react)?;
            let retry = status.local != "MODEL_CHECKED"
                && self.modules[path]
                    .profile
                    .is_some_and(|p| p.policy.immutable_data)
                && !self.modules[path].imports.is_empty();
            if status.local == "MODEL_CHECKED" || retry {
                let profile = self.modules[path].profile.unwrap_or_default();
                let mut dependencies = 0;
                for (i, e) in module.requests.iter().enumerate() {
                    if matches!(e.kind, "dynamic" | "module_url") {
                        continue;
                    }
                    if let Some(provider) = &e.target {
                        users.entry(provider).or_default().push(path);
                        dependencies += 1;
                    } else if deps.linked(path, e) {
                        status.dependency_requests.push(i);
                    } else if profile.initialized(module, e) {
                        status.host_requests.push(i);
                    } else {
                        status.blocked_request = Some(i);
                        break;
                    }
                }
                if status.blocked_request.is_some()
                    || !module.unresolved_bindings.is_empty()
                    || module.barriers.iter().any(|b| {
                        matches!(
                            *b,
                            "unindexed_binding"
                                | "invalid_specifier"
                                | "unknown_request_or_attributes"
                        )
                    })
                {
                    if retry {
                        status.blocked_request = None;
                        status.host_requests.clear();
                        status.dependency_requests.clear();
                    } else {
                        status.reason = "unverified_static_link";
                    }
                } else {
                    pending.insert(path.as_str(), dependencies);
                    if dependencies == 0 {
                        queue.push_back(path.as_str());
                    }
                }
            }
            results.insert(path.clone(), status);
        }
        let mut order = 0;
        while let Some(path) = queue.pop_front() {
            if results[path].local != "MODEL_CHECKED" {
                if !self.refine(path, files, index, budget)? {
                    pending.remove(path);
                    continue;
                }
                let mut checked = self.local(path, index, budget, deps, react)?;
                if checked.local != "MODEL_CHECKED" {
                    pending.remove(path);
                    continue;
                }
                let old = results.get_mut(path).ok_or("missing startup module")?;
                checked.host_requests = std::mem::take(&mut old.host_requests);
                checked.dependency_requests = std::mem::take(&mut old.dependency_requests);
                *old = checked;
            }
            let status = results.get_mut(path).ok_or("missing startup module")?;
            status.closure = "MODEL_CHECKED";
            status.order = Some(order);
            order += 1;
            status.reason = "closed_initialization";
            for &caller in users.get(path).into_iter().flatten() {
                if let Some(left) = pending.get_mut(caller) {
                    *left -= 1;
                    if *left == 0 {
                        queue.push_back(caller);
                    }
                }
            }
        }
        Self::explain(index, &pending, &mut results);
        Ok(results)
    }

    fn explain(
        index: &Index,
        pending: &BTreeMap<&str, usize>,
        results: &mut BTreeMap<String, Startup>,
    ) {
        for (path, row) in results {
            if row.local != "MODEL_CHECKED" {
                row.host_requests.clear();
                row.dependency_requests.clear();
            }
            if row.reason == "dependency_or_cycle" {
                row.blocked_request = index[path].requests.iter().position(|e| {
                    matches!(e.kind, "import" | "reexport" | "star")
                        && e.target
                            .as_ref()
                            .is_some_and(|p| pending.get(p.as_str()) != Some(&0))
                });
            }
        }
    }
}
