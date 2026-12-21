use super::super::{StartupPolicy, dependency::Registry};
use super::{Bindings, Index, Sites, bytes, flow, read, stable};
use crate::frontend::emitted_jsx::name;
use oxc_ast::ast::{
    BindingPattern, Declaration, ExportDefaultDeclarationKind, Expression, ObjectExpression,
    ObjectPropertyKind, PropertyKey, Statement, VariableDeclaration, VariableDeclarationKind,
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
    standard: bool,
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
    #[serde(skip_serializing_if = "Vec::is_empty")]
    host_requests: Vec<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    dependency_requests: Vec<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    factory_calls: Vec<(Span, String, String)>,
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
}

impl Plan {
    fn expr(&mut self, sem: &Semantic<'_>, e: &Expression<'_>, depth: u8) -> Option<()> {
        if depth >= 24 || self.nodes >= 8192 {
            return None;
        }
        self.nodes += 1;
        let scope = sem.scoping();
        match e.without_parentheses() {
            Expression::BooleanLiteral(_)
            | Expression::NullLiteral(_)
            | Expression::StringLiteral(_)
            | Expression::BigIntLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::FunctionExpression(_)
            | Expression::ArrowFunctionExpression(_) => (),
            Expression::TemplateLiteral(t) if t.expressions.is_empty() => (),
            Expression::Identifier(id) => {
                if let Some(slot) = read(scope, e) {
                    if !self.ready.contains(&slot) && !self.imports.contains(&slot) {
                        return None;
                    }
                } else if !matches!(id.name.as_str(), "undefined" | "Infinity" | "NaN")
                    || scope
                        .get_reference(id.reference_id.get()?)
                        .symbol_id()
                        .is_some()
                {
                    return None;
                }
            }
            Expression::UnaryExpression(u)
                if matches!(u.operator.as_str(), "!" | "void" | "typeof") =>
            {
                self.expr(sem, &u.argument, depth + 1)?;
            }
            Expression::UnaryExpression(u)
                if matches!(u.operator.as_str(), "-" | "+")
                    && matches!(
                        u.argument.without_parentheses(),
                        Expression::NumericLiteral(_)
                    ) => {}
            Expression::NewExpression(n) if self.standard && self.intrinsics.len() < 64 => {
                let Expression::Identifier(id) = n.callee.without_parentheses() else {
                    return None;
                };
                if scope
                    .get_reference(id.reference_id.get()?)
                    .symbol_id()
                    .is_some()
                {
                    return None;
                }
                match (id.name.as_str(), n.arguments.as_slice()) {
                    ("Set" | "Map" | "WeakSet" | "WeakMap", []) => (),
                    ("Set", [v])
                        if matches!(
                            v.as_expression()?.without_parentheses(),
                            Expression::ArrayExpression(_)
                        ) =>
                    {
                        self.expr(sem, v.as_expression()?, depth + 1)?;
                    }
                    _ => return None,
                }
                self.allocations += 1;
                self.intrinsics.push(bytes(n.span));
            }
            Expression::ArrayExpression(a) => {
                self.allocations += 1;
                self.properties += a.elements.len();
                for v in &a.elements {
                    self.expr(sem, v.as_expression()?, depth + 1)?;
                }
            }
            Expression::ObjectExpression(o) => self.record(sem, o, depth)?,
            Expression::CallExpression(c) if !c.optional && c.arguments.len() == 1 => {
                let slot = read(scope, &c.callee)?;
                if !self.ready.contains(&slot) && !self.imports.contains(&slot) {
                    return None;
                }
                self.expr(sem, c.arguments[0].as_expression()?, depth + 1)?;
                if self.calls.len() >= 64 {
                    return None;
                }
                self.calls.push((bytes(c.span), slot));
            }
            _ => return None,
        }
        Some(())
    }

    fn record(&mut self, sem: &Semantic<'_>, o: &ObjectExpression<'_>, depth: u8) -> Option<()> {
        self.allocations += 1;
        self.properties += o.properties.len();
        let mut keys = BTreeSet::new();
        for entry in &o.properties {
            let ObjectPropertyKind::ObjectProperty(p) = entry else {
                return None;
            };
            let key = match &p.key {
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
            self.expr(sem, &p.value, depth + 1)?;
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
            if let Some(init) = &d.init {
                self.expr(sem, init, 0)?;
            }
            if let Some(slot) = stable(sem.scoping(), id) {
                self.ready.insert(slot);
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
            Statement::ExportDeclaration(e) => match &e.declaration {
                Declaration::VariableDeclaration(v) => self.declare(sem, v),
                Declaration::FunctionDeclaration(_) => Some(()),
                _ => None,
            },
            Statement::ExportDefaultDeclaration(e) => match &e.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(_) => Some(()),
                v => self.expr(sem, v.as_expression()?, 0),
            },
            _ => None,
        }
    }
}

impl Bindings {
    pub(super) fn plan(&mut self, sem: &Semantic<'_>) {
        let body = &sem.nodes().program().body;
        self.statements = body.len();
        let plan = &mut self.plan;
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
            }
        }
        for stmt in body {
            if plan.statement(sem, stmt).is_none() {
                plan.failure = Some(bytes(stmt.span()));
                break;
            }
        }
        plan.ready.clear();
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
    ) -> Result<Startup, String> {
        let m = &self.modules[path];
        let mut out = Startup {
            local: "UNSUPPORTED",
            closure: "UNSUPPORTED",
            order: None,
            reason: "unsupported_top_level",
            intrinsics: m.plan.intrinsics.clone(),
            statements: m.statements,
            allocations: m.plan.allocations,
            properties: m.plan.properties,
            span: m.plan.failure,
            host_requests: vec![],
            dependency_requests: vec![],
            factory_calls: vec![],
            deferred: vec![],
            identities: vec![],
            blocked_request: None,
        };
        if out.span.is_some() {
            return Ok(out);
        }
        for &(span, slot) in &m.plan.calls {
            out.span = Some(span);
            out.reason = "unverified_initializer_call";
            if m.profile
                .is_some_and(|p| p.startup == StartupPolicy::DeferredLoaders)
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
        out.local = "MODEL_CHECKED";
        out.span = None;
        out.reason = "dependency_or_cycle";
        Ok(out)
    }

    pub(in crate::frontend::application_graph::boundaries) fn startup(
        &self,
        index: &Index,
        budget: &mut usize,
        deps: &Registry,
    ) -> Result<BTreeMap<String, Startup>, String> {
        let mut results = BTreeMap::new();
        let mut users = BTreeMap::<&str, Vec<&str>>::new();
        let mut pending = BTreeMap::new();
        let mut queue = VecDeque::new();
        for (path, module) in index {
            let mut status = self.local(path, index, budget, deps)?;
            if status.local == "MODEL_CHECKED" {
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
                    } else if profile.startup != StartupPolicy::Closed
                        && !e.names.is_empty()
                        && profile.external(module, e).is_some()
                    {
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
                    status.reason = "unverified_static_link";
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
        for (path, row) in &mut results {
            if row.reason == "dependency_or_cycle" {
                row.blocked_request = index[path].requests.iter().position(|e| {
                    matches!(e.kind, "import" | "reexport" | "star")
                        && e.target
                            .as_ref()
                            .is_some_and(|p| pending.get(p.as_str()) != Some(&0))
                });
            }
        }
        Ok(results)
    }
}
