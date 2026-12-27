use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Expression, GetSpan, Index, ObjectPropertyKind,
    Range, Semantic, Sites, VariableDeclarationKind, bytes, factory, name, read, stable,
};
use crate::frontend::application_graph::boundaries::framework::returned;
use oxc_ast::ast::{BindingIdentifier, VariableDeclarator};
use oxc_semantic::NodeId;

#[derive(Default)]
pub(super) struct Tables {
    occurrences: BTreeMap<String, usize>,
    sources: BTreeMap<u32, Vec<String>>,
    edges: BTreeMap<u32, Edge>,
    pub(super) linked: std::collections::BTreeSet<String>,
}
enum Edge {
    Copy(u32),
    Render(Range),
}

fn binding<'a>(
    sem: &Semantic<'a>,
    d: &'a VariableDeclarator<'a>,
) -> Option<&'a BindingIdentifier<'a>> {
    let BindingPattern::BindingIdentifier(id) = &d.id else {
        return None;
    };
    matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const).then_some(id)
}

impl Bindings {
    pub(super) fn table(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<()> {
        let Expression::ObjectExpression(obj) = d.init.as_ref()? else {
            return None;
        };
        if !(1..=128).contains(&obj.properties.len()) {
            return None;
        }
        let id = binding(sem, d)?;
        let slot = stable(sem.scoping(), id)?;
        if !self.effects.exports.contains(&slot)
            || sem
                .scoping()
                .get_resolved_references(id.symbol_id.get()?)
                .next()
                .is_some()
        {
            return None;
        }
        let mut specifiers = vec![];
        let mut copies = vec![];
        for prop in &obj.properties {
            match prop {
                ObjectPropertyKind::ObjectProperty(p) => {
                    name(&p.key)?;
                    let expr = match p.value.without_parentheses() {
                        Expression::FunctionExpression(f)
                            if !f.generator && !f.r#async && f.params.items.is_empty() =>
                        {
                            returned(f.body.as_ref()?)?
                        }
                        Expression::ArrowFunctionExpression(f)
                            if !f.r#async && f.params.items.is_empty() =>
                        {
                            f.get_expression()?
                        }
                        _ => return None,
                    };
                    let Expression::ImportExpression(import) = expr.without_parentheses() else {
                        return None;
                    };
                    let Expression::StringLiteral(s) = &import.source else {
                        return None;
                    };
                    specifiers.push(s.value.as_str()?.to_owned());
                }
                ObjectPropertyKind::SpreadProperty(s) => {
                    let symbol = unique(sem, &s.argument)?;
                    if !self.imports.contains_key(&symbol) {
                        return None;
                    }
                    copies.push(symbol);
                }
                ObjectPropertyKind::MethodProperty(_) => return None,
            }
        }
        self.forwarded.tables.sources.insert(slot, specifiers);
        for from in copies {
            self.forwarded.tables.edges.insert(from, Edge::Copy(slot));
        }
        Some(())
    }

    pub(super) fn render_table(
        &mut self,
        sem: &Semantic<'_>,
        d: &VariableDeclarator<'_>,
        configs: &BTreeMap<Range, bool>,
    ) -> Option<()> {
        let Expression::ComputedMemberExpression(m) = d.init.as_ref()? else {
            return None;
        };
        let from = unique(sem, &m.object)?;
        if m.optional || !self.imports.contains_key(&from) {
            return None;
        }
        let loader = binding(sem, d)?;
        if self
            .effects
            .exports
            .contains(&stable(sem.scoping(), loader)?)
        {
            return None;
        }
        let nodes = sem.nodes();
        let mut result = None;
        for r in sem
            .scoping()
            .get_resolved_references(loader.symbol_id.get()?)
        {
            let call = match nodes.parent_kind(r.node_id()) {
                AstKind::UnaryExpression(u) if u.operator.as_str() == "!" => continue,
                AstKind::CallExpression(c)
                    if !c.optional
                        && c.arguments.is_empty()
                        && c.callee.span() == nodes.kind(r.node_id()).span() =>
                {
                    c
                }
                _ => return None,
            };
            let component = default_component(sem, call.node_id.get())?;
            if self
                .effects
                .exports
                .contains(&stable(sem.scoping(), component)?)
            {
                return None;
            }
            let mut uses = sem
                .scoping()
                .get_resolved_references(component.symbol_id.get()?);
            let id = uses.next()?.node_id();
            let AstKind::CallExpression(jsx) = nodes.parent_kind(id) else {
                return None;
            };
            let site = bytes(jsx.span);
            if uses.next().is_some()
                || jsx.optional
                || jsx.arguments.first()?.span() != nodes.kind(id).span()
                || !factory(sem, jsx)
                || !configs.contains_key(&site)
                || result.replace(site).is_some()
            {
                return None;
            }
        }
        self.forwarded
            .tables
            .edges
            .insert(from, Edge::Render(result?));
        Some(())
    }
}

fn unique(sem: &Semantic<'_>, e: &Expression<'_>) -> Option<u32> {
    let Expression::Identifier(id) = e else {
        return None;
    };
    let scope = sem.scoping();
    let sym = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    (scope.get_resolved_references(sym).take(2).count() == 1).then(|| scope.symbol_span(sym).start)
}

fn default_component<'a>(sem: &Semantic<'a>, call: NodeId) -> Option<&'a BindingIdentifier<'a>> {
    let nodes = sem.nodes();
    let AstKind::ArrayExpression(items) = nodes.parent_kind(call) else {
        return None;
    };
    if items.elements.len() > 16
        || items
            .elements
            .iter()
            .any(|item| item.as_expression().is_none())
    {
        return None;
    }
    let position = items
        .elements
        .iter()
        .position(|a| a.span() == nodes.kind(call).span())?;
    let AstKind::CallExpression(all) = nodes.parent_kind(items.node_id.get()) else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = &all.callee else {
        return None;
    };
    let Expression::Identifier(global) = &m.object else {
        return None;
    };
    if all.optional
        || all.arguments.len() != 1
        || all.arguments[0].span() != items.span
        || m.optional
        || m.property.name != "all"
        || global.name != "Promise"
        || read(sem.scoping(), &m.object).is_some()
    {
        return None;
    }
    let AstKind::AwaitExpression(a) = nodes.parent_kind(all.node_id.get()) else {
        return None;
    };
    let AstKind::VariableDeclarator(d) = nodes.parent_kind(a.node_id.get()) else {
        return None;
    };
    if !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
    {
        return None;
    }
    let BindingPattern::ArrayPattern(tuple) = &d.id else {
        return None;
    };
    let BindingPattern::ObjectPattern(obj) = tuple.elements.get(position)?.as_ref()? else {
        return None;
    };
    let [p] = obj.properties.as_slice() else {
        return None;
    };
    if obj.rest.is_some() || name(&p.key)? != "default" {
        return None;
    }
    let BindingPattern::BindingIdentifier(id) = &p.value else {
        return None;
    };
    Some(id)
}

pub(super) struct Route {
    pub(super) target: String,
    pub(super) component: u32,
    pub(super) caller: String,
    pub(super) site: Range,
}

impl Sites {
    fn table_component(&self, index: &Index, path: &str, spec: &str) -> Option<(String, u32)> {
        let target = index[path]
            .requests
            .iter()
            .find(|e| e.kind == "dynamic" && e.specifier == spec)?
            .target
            .as_ref()?;
        let provider = self.modules.get(target)?;
        let &component = provider.exports.get("default")?;
        (index[target].exports.excludes_then()
            && !provider.effects.dynamic
            && provider.functions.contains_key(&component))
        .then(|| (target.clone(), component))
    }

    pub(super) fn routes(
        &mut self,
        index: &Index,
        budget: &mut usize,
    ) -> Result<Vec<Route>, String> {
        let mut blocked = self.opaque_modules(index, |_, _, _| false);
        let mut consumers = BTreeMap::new();
        for (path, m) in &self.modules {
            for r in &index[path].requests {
                if matches!(r.kind, "star" | "reexport")
                    && let Some(target) = r.target.as_deref()
                {
                    blocked.insert(target);
                }
            }
            for &slot in m.imports.keys() {
                if let Some(target) = self.locate(path, slot, index, budget)?
                    && self.modules[target.0]
                        .forwarded
                        .tables
                        .sources
                        .contains_key(&target.1)
                {
                    consumers
                        .entry(target)
                        .and_modify(|v| *v = None)
                        .or_insert_with(|| {
                            m.forwarded
                                .tables
                                .edges
                                .get(&slot)
                                .map(|edge| (path.as_str(), edge))
                        });
                }
            }
        }
        let mut links = vec![];
        for (path, m) in &self.modules {
            let tables = &m.forwarded.tables;
            for (&slot, specs) in &tables.sources {
                if specs.is_empty() {
                    continue;
                }
                let mut root = (path.as_str(), slot);
                for _ in 0..8 {
                    if blocked.contains(root.0) {
                        break;
                    }
                    let Some(Some((caller, edge))) = consumers.get(&root) else {
                        break;
                    };
                    match edge {
                        Edge::Copy(next) => root = (*caller, *next),
                        Edge::Render(site) => {
                            for spec in specs {
                                *budget = budget
                                    .checked_sub(1 + index[path].requests.len())
                                    .ok_or("loader table budget exceeded")?;
                                if tables.occurrences.get(spec) != Some(&1) {
                                    continue;
                                }
                                if let Some((target, component)) =
                                    self.table_component(index, path, spec)
                                {
                                    links.push((
                                        path.clone(),
                                        spec.clone(),
                                        Route {
                                            target,
                                            component,
                                            caller: (*caller).to_owned(),
                                            site: *site,
                                        },
                                    ));
                                }
                            }
                            break;
                        }
                    }
                }
            }
        }
        Ok(links
            .into_iter()
            .map(|(path, spec, route)| {
                self.modules
                    .get_mut(&path)
                    .unwrap()
                    .forwarded
                    .tables
                    .linked
                    .insert(spec);
                route
            })
            .collect())
    }
}

impl Tables {
    pub(super) fn count(&mut self, spec: &str) {
        *self.occurrences.entry(spec.to_owned()).or_default() += 1;
    }
}
