use super::{
    AstKind, BTreeMap, Bindings, CallExpression, Check, Data, Expression, GetSpan, Index, Semantic,
    Sites, Target, bytes, imported, read, stable,
};
use crate::frontend::emitted_jsx::name;
use oxc_ast::ast::{
    BindingPattern, Function, ObjectPropertyKind, Statement, VariableDeclarationKind,
};
use std::collections::BTreeSet;

mod selection;
mod tables;

type Range = [u32; 2];

#[derive(Default)]
pub(super) struct Forwarded {
    pub(super) opaque: BTreeSet<String>,
    uses: BTreeMap<Range, u32>,
    literal_spreads: BTreeSet<Range>,
    escapes: BTreeSet<u32>,
    selected: BTreeMap<u32, BTreeMap<Range, bool>>,
    untracked: BTreeSet<String>,
    tables: tables::Tables,
    inputs: BTreeMap<u32, Inputs>,
    immutable: BTreeMap<u32, Inputs>,
}

#[derive(Default)]
struct Inputs {
    callers: Vec<(String, Range)>,
    blocked: bool,
    indirect: bool,
    children: bool,
}

fn factory(sem: &Semantic<'_>, call: &CallExpression<'_>) -> bool {
    matches!(
        imported(sem, &call.callee),
        Some(("react/jsx-runtime", "jsx" | "jsxs"))
    )
}

fn forwards_rest(sem: &Semantic<'_>, f: &Function<'_>, param: u32, from: u32) -> Option<()> {
    let Statement::VariableDeclaration(decl) = f.body.as_ref()?.statements.first()? else {
        return None;
    };
    let [d] = decl.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::ObjectPattern(o) = &d.id else {
        return None;
    };
    let BindingPattern::BindingIdentifier(rest) = &o.rest.as_ref()?.argument else {
        return None;
    };
    let scope = sem.scoping();
    (decl.kind == VariableDeclarationKind::Const
        && read(scope, d.init.as_ref()?)? == param
        && o.properties.len() <= 64
        && o.properties.iter().all(|p| name(&p.key).is_some())
        && stable(scope, rest)? == from
        && scope.get_resolved_references(rest.symbol_id.get()?).count() == 1)
        .then_some(())
}

fn spread(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<u32> {
    let first = call.arguments.first()?.as_expression()?;
    let Expression::StringLiteral(tag) = first.without_parentheses() else {
        return None;
    };
    let void = Data::void_element(tag.value.as_str()?);
    if !factory(sem, call)
        || call.optional
        || !matches!(call.arguments.len(), 2 | 3)
        || call.arguments.iter().any(|a| a.as_expression().is_none())
    {
        return None;
    }
    let Expression::ObjectExpression(config) =
        call.arguments[1].as_expression()?.without_parentheses()
    else {
        return None;
    };
    if config.properties.len() > 64 {
        return None;
    }
    let mut from = None;
    for p in &config.properties {
        match p {
            ObjectPropertyKind::ObjectProperty(p)
                if !(matches!(name(&p.key)?, "dangerouslySetInnerHTML" | "is")
                    || void && name(&p.key)? == "children") => {}
            ObjectPropertyKind::SpreadProperty(s) if from.is_none() => {
                from = Some(read(sem.scoping(), &s.argument)?);
            }
            _ => return None,
        }
    }
    let AstKind::Function(f) = sem
        .nodes()
        .ancestor_kinds(call.node_id.get())
        .take(16)
        .find(|n| {
            matches!(
                n,
                AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) | AstKind::Class(_)
            )
        })?
    else {
        return None;
    };
    if !f.is_declaration() || f.generator || f.r#async || f.params.rest.is_some() {
        return None;
    }
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    let param = stable(sem.scoping(), id)?;
    let from = from?;
    if p.initializer.is_some()
        || (param != from && forwards_rest(sem, f, param, from).is_none())
        || sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .count()
            != 1
    {
        return None;
    }
    stable(sem.scoping(), f.id.as_ref()?)
}

impl Inputs {
    fn selected(
        &mut self,
        path: &str,
        sites: &BTreeMap<Range, bool>,
        lazy: bool,
        budget: &mut usize,
    ) -> Result<(), String> {
        if lazy || self.callers.len() + sites.len() > 128 {
            self.blocked = true;
            return Ok(());
        }
        self.indirect = true;
        for (&span, &children) in sites {
            *budget = budget
                .checked_sub(1 + path.len() / 32)
                .ok_or("JSX selection budget exceeded")?;
            self.children |= children;
            self.callers.push((path.to_owned(), span));
        }
        Ok(())
    }
}

impl Forwarded {
    pub(super) fn immutable_callers(&self, slot: u32) -> Option<&[(String, Range)]> {
        let inputs = self.immutable.get(&slot)?;
        (!inputs.blocked && !inputs.callers.is_empty()).then_some(&inputs.callers)
    }
    pub(super) fn callers(&self, slot: u32) -> Option<&[(String, Range)]> {
        let inputs = self.inputs.get(&slot)?;
        (!inputs.blocked && !inputs.indirect && !inputs.callers.is_empty())
            .then_some(&inputs.callers)
    }
}

impl Bindings {
    fn tracked_import(&self, spec: &str, request: oxc_span::Span) -> bool {
        self.wrappers.values().take(128).any(|i| {
            let (span, loader) = &self.loaders[*i];
            span.contains_inclusive(request)
                && matches!(&loader.from,super::framework::Request::Import(from) if from==spec)
        })
    }

    fn forwarded_configs(&self) -> Option<BTreeMap<Range, bool>> {
        (!self.effects.dynamic
            && self
                .profile
                .is_some_and(|p| p.closed_jsx && p.policy.immutable_data))
        .then(|| self.host_configs())
    }

    pub(super) fn forwarded(&mut self, sem: &Semantic<'_>) {
        let Some(profile) = self.profile else { return };
        if !profile.closed_jsx && !profile.policy.closed_collections {
            return;
        }
        let configs = self.forwarded_configs();
        let mut budget = 4096usize;
        for n in sem.nodes().iter() {
            match n.kind() {
                AstKind::VariableDeclarator(d)
                    if let Some(configs) = &configs
                        && profile.standard_globals
                        && profile.standard_collections
                        && profile.policy.closed_calls =>
                {
                    self.table(sem, d);
                    self.render_table(sem, d, configs);
                }
                AstKind::ExportAllDeclaration(d) if d.exported.is_some() => {
                    if let Some(source) = d.source.value.as_str() {
                        self.forwarded.opaque.insert(source.to_owned());
                    }
                }
                AstKind::ImportDeclaration(d)
                    if d.specifiers.iter().flatten().any(|s| {
                        matches!(
                            s,
                            oxc_ast::ast::ImportDeclarationSpecifier::ImportNamespaceSpecifier(_)
                        )
                    }) =>
                {
                    if let Some(source) = d.source.value.as_str() {
                        self.forwarded.opaque.insert(source.to_owned());
                    }
                }
                AstKind::CallExpression(c)
                    if self.profile.is_some_and(|p| p.closed_jsx)
                        && !self.effects.dynamic
                        && self.effects.arguments.is_empty() =>
                {
                    if self.literal_spread(sem, c).is_some() {
                        self.forwarded.literal_spreads.insert(bytes(c.span));
                    } else if let Some(slot) = spread(sem, c) {
                        self.forwarded.uses.insert(bytes(c.span), slot);
                    }
                }
                AstKind::ImportExpression(e)
                    if self.profile.is_some_and(|p| p.policy.immutable_data) =>
                {
                    if let Expression::StringLiteral(s) = &e.source
                        && let Some(spec) = s.value.as_str()
                    {
                        self.forwarded.tables.count(spec);
                        if !self.tracked_import(spec, e.span) {
                            self.forwarded.untracked.insert(spec.to_owned());
                        }
                    }
                }
                AstKind::IdentifierReference(id) => {
                    let Some(r) = id.reference_id.get() else {
                        continue;
                    };
                    let Some(sym) = sem.scoping().get_reference(r).symbol_id() else {
                        continue;
                    };
                    let slot = sem.scoping().symbol_span(sym).start;
                    if !self.imports.contains_key(&slot)
                        && !self.functions.contains_key(&slot)
                        && !self.wrappers.contains_key(&slot)
                    {
                        continue;
                    }
                    if matches!(sem.nodes().parent_kind(n.id()), AstKind::ExportSpecifier(_))
                        && self.functions.contains_key(&slot)
                        && self.exports.values().any(|s| *s == slot)
                    {
                        continue;
                    }
                    if !self.effects.dynamic
                        && let AstKind::CallExpression(c) = sem.nodes().parent_kind(n.id())
                        && c.arguments.first().is_some_and(|a| a.span() == id.span)
                        && factory(sem, c)
                    {
                        continue;
                    }
                    if let Some(configs) = &configs
                        && let Some(sites) = self.selections(sem, n.id(), configs, &mut budget)
                    {
                        self.forwarded
                            .selected
                            .entry(slot)
                            .or_default()
                            .extend(sites);
                    } else {
                        self.forwarded.escapes.insert(slot);
                    }
                }
                _ => (),
            }
        }
    }

    pub(super) fn host(&self, tag: &str, config: &Data, span: Range) -> Check {
        let mut check = config.host(tag);
        if check.status == "UNSUPPORTED" && self.forwarded.literal_spreads.contains(&span) {
            return Check::new("jsx_host", "MODEL_CHECKED", "literal_spread_content");
        }
        if check.status == "UNSUPPORTED"
            && let Some(slot) = self.forwarded.uses.get(&span)
            && let Some(inputs) = self.forwarded.inputs.get(slot)
            && !inputs.blocked
            && !(inputs.children && Data::void_element(tag))
            && !inputs.callers.is_empty()
        {
            check.status = "MODEL_CHECKED";
            check.reason = "forwarded_host_content";
            check.callers.clone_from(&inputs.callers);
        }
        check
    }
}

impl Sites {
    pub(super) fn opaque_modules<'a>(
        &self,
        index: &'a Index,
        transparent: impl Fn(&Bindings, &str, &Bindings) -> bool,
    ) -> BTreeSet<&'a str> {
        let mut todo = Vec::new();
        for (path, m) in index {
            if m.barriers.iter().any(|b| {
                matches!(
                    *b,
                    "unknown_request_or_attributes" | "unindexed_binding" | "invalid_specifier"
                )
            }) {
                return index.keys().map(String::as_str).collect();
            }
            let opaque = &self.modules[path].forwarded.opaque;
            for e in &m.requests {
                if let Some(target) = e.target.as_deref()
                    && (opaque.contains(&e.specifier)
                        || e.kind == "dynamic"
                            && !self.modules.get(target).is_some_and(|provider| {
                                transparent(&self.modules[path], &e.specifier, provider)
                            }))
                {
                    todo.push(target);
                }
            }
        }
        let mut seen = BTreeSet::new();
        while let Some(path) = todo.pop() {
            if seen.insert(path)
                && let Some(m) = index.get(path)
            {
                todo.extend(
                    m.requests
                        .iter()
                        .filter(|r| matches!(r.kind, "star" | "reexport"))
                        .filter_map(|r| r.target.as_deref()),
                );
            }
        }
        seen
    }

    fn prop_targets(&self) -> BTreeMap<(&str, u32), Inputs> {
        let mut table = BTreeMap::<(&str, u32), Inputs>::new();
        for (path, m) in &self.modules {
            for &slot in m
                .forwarded
                .uses
                .values()
                .chain(m.defs.prop_objects.values())
                .chain(m.defs.default_components())
                .chain(m.defs.props.values().map(|(s, _)| s))
            {
                table.entry((path, slot)).or_default();
            }
        }
        table
    }

    pub(in crate::frontend::application_graph::boundaries) fn connect_props(
        &mut self,
        index: &Index,
        budget: &mut usize,
        lazy: bool,
    ) -> Result<(), String> {
        let routes = if lazy {
            self.routes(index, budget)?
        } else {
            vec![]
        };
        let mut table = self.prop_targets();
        if table.is_empty() {
            return Ok(());
        }
        let opaque = self.opaque_modules(index, |m, spec, _| {
            lazy && (!m.forwarded.untracked.contains(spec)
                || m.forwarded.tables.linked.contains(spec))
        });
        for route in &routes {
            if let Some(inputs) = table.get_mut(&(route.target.as_str(), route.component)) {
                inputs.indirect = true;
                inputs.children = true;
                inputs.callers.push((route.caller.clone(), route.site));
            }
        }
        let resolve = |path: &str, slot, budget: &mut usize| -> Result<_, String> {
            let path = self
                .modules
                .get_key_value(path)
                .ok_or("missing component module")?
                .0
                .as_str();
            let Some(pair) = self.locate(path, slot, index, budget)? else {
                return Ok(None);
            };
            if lazy && let Some(&i) = self.modules[pair.0].wrappers.get(&pair.1) {
                return self.loaded(pair.0, &self.modules[pair.0].loaders[i].1, index, budget);
            }
            Ok(Some(pair))
        };
        for (path, m) in &self.modules {
            if opaque.contains(path.as_str()) {
                for &slot in m.exports.values() {
                    if let Some(pair) = resolve(path, slot, budget)?
                        && let Some(inputs) = table.get_mut(&pair)
                    {
                        inputs.blocked = true;
                    }
                }
            }
            for (&slot, sites) in &m.forwarded.selected {
                let Some(pair) = resolve(path, slot, budget)? else {
                    continue;
                };
                let Some(inputs) = table.get_mut(&pair) else {
                    continue;
                };
                inputs.selected(path, sites, lazy, budget)?;
            }
            for &slot in &m.forwarded.escapes {
                if let Some(pair) = resolve(path, slot, budget)?
                    && let Some(inputs) = table.get_mut(&pair)
                {
                    inputs.blocked = true;
                }
            }
            for site in &m.calls {
                let Target::Slot(slot) = site.target else {
                    continue;
                };
                if !site.jsx {
                    continue;
                }
                let Some(pair) = resolve(path, slot, budget)? else {
                    continue;
                };
                let Some(inputs) = table.get_mut(&pair) else {
                    continue;
                };
                if inputs.callers.len() >= 128
                    || !matches!(site.args.as_deref(),Some([Data::Object(fields)]) if !fields.contains_key("dangerouslySetInnerHTML") && !fields.contains_key("is"))
                {
                    inputs.blocked = true;
                } else {
                    *budget = budget
                        .checked_sub(1 + path.len() / 32)
                        .ok_or("JSX caller budget exceeded")?;
                    inputs.children |= matches!(site.args.as_deref(),Some([Data::Object(fields)]) if fields.contains_key("children"));
                    inputs.callers.push((path.clone(), site.span));
                }
            }
        }
        let rows: Vec<_> = table
            .into_iter()
            .map(|((p, s), inputs)| (p.to_owned(), s, inputs))
            .collect();
        for (path, slot, inputs) in rows {
            let m = self.modules.get_mut(&path).ok_or("missing JSX provider")?;
            if lazy {
                m.forwarded.immutable.insert(slot, inputs);
            } else {
                m.forwarded.inputs.insert(slot, inputs);
            }
        }
        Ok(())
    }
}

impl Bindings {
    fn literal_spread(&self, sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<()> {
        let Expression::StringLiteral(tag) = call
            .arguments
            .first()?
            .as_expression()?
            .without_parentheses()
        else {
            return None;
        };
        if !factory(sem, call)
            || call.optional
            || !matches!(call.arguments.len(), 2 | 3)
            || call.arguments.iter().any(|a| a.as_expression().is_none())
        {
            return None;
        }
        let Expression::ObjectExpression(config) =
            call.arguments[1].as_expression()?.without_parentheses()
        else {
            return None;
        };
        if config.properties.len() > 64
            || !config
                .properties
                .iter()
                .any(|p| matches!(p, ObjectPropertyKind::SpreadProperty(_)))
        {
            return None;
        }
        let mut budget = 128;
        self.content_keys(
            sem,
            config,
            Data::void_element(tag.value.as_str()?),
            0,
            &mut budget,
        )
    }

    fn content_keys(
        &self,
        sem: &Semantic<'_>,
        object: &oxc_ast::ast::ObjectExpression<'_>,
        void: bool,
        depth: u8,
        budget: &mut usize,
    ) -> Option<()> {
        for p in &object.properties {
            *budget = budget.checked_sub(1)?;
            match p {
                ObjectPropertyKind::ObjectProperty(p)
                    if !matches!(name(&p.key)?, "dangerouslySetInnerHTML" | "is")
                        && (!void || name(&p.key)? != "children") => {}
                ObjectPropertyKind::SpreadProperty(s) => {
                    self.content_source(sem, &s.argument, void, depth + 1, budget)?;
                }
                _ => return None,
            }
        }
        Some(())
    }

    fn content_source(
        &self,
        sem: &Semantic<'_>,
        expr: &Expression<'_>,
        void: bool,
        depth: u8,
        budget: &mut usize,
    ) -> Option<()> {
        if depth > 6 {
            return None;
        }
        *budget = budget.checked_sub(1)?;
        match expr.without_parentheses() {
            Expression::ObjectExpression(o) => self.content_keys(sem, o, void, depth, budget),
            Expression::NullLiteral(_) => Some(()),
            Expression::ConditionalExpression(c) => {
                self.content_source(sem, &c.consequent, void, depth + 1, budget)?;
                self.content_source(sem, &c.alternate, void, depth + 1, budget)
            }
            Expression::Identifier(id) => {
                let scope = sem.scoping();
                let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
                let AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind() else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(binding) = &d.id else {
                    return None;
                };
                let slot = stable(scope, binding)?;
                if !matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(decl) if decl.kind==VariableDeclarationKind::Const)
                    || self.exports.values().any(|s| *s == slot)
                {
                    return None;
                }
                for r in scope.get_resolved_references(symbol) {
                    *budget = budget.checked_sub(1)?;
                    let AstKind::SpreadElement(spread) = sem.nodes().parent_kind(r.node_id())
                    else {
                        return None;
                    };
                    if !matches!(
                        sem.nodes().parent_kind(spread.node_id.get()),
                        AstKind::ObjectExpression(_)
                    ) {
                        return None;
                    }
                }
                self.content_source(sem, d.init.as_ref()?, void, depth + 1, budget)
            }
            _ => None,
        }
    }
}
