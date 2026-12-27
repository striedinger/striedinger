use super::{
    AstKind, BindingIdentifier, BindingPattern, Bindings, CallExpression, Expression, Index, Names,
    Range, Semantic, Sites, Value, binding, bytes, collection, fields, mapped, read,
};
use oxc_span::GetSpan;

fn literal(e: &Expression<'_>) -> Option<String> {
    let Expression::StringLiteral(s) = e.without_parentheses() else {
        return None;
    };
    s.value
        .as_str()
        .filter(|s| s.len() <= 128)
        .map(str::to_owned)
}

pub(super) fn literals(e: &Expression<'_>) -> Option<Names> {
    if let Expression::ConditionalExpression(c) = e.without_parentheses() {
        Some(Names::from([
            literal(&c.consequent)?,
            literal(&c.alternate)?,
        ]))
    } else {
        Some(Names::from([literal(e)?]))
    }
}

fn dictionary(module: &Bindings, sem: &Semantic<'_>, e: &Expression<'_>) -> Option<Names> {
    let (id, expr) = binding(sem, e)?;
    if module.effects.exports.contains(&id.span.start) {
        return None;
    }
    let Expression::ObjectExpression(o) = expr else {
        return None;
    };
    if !(1..=32).contains(&o.properties.len()) {
        return None;
    }
    let members = fields(o)?;
    if members.len() != o.properties.len() {
        return None;
    }
    for v in members.values() {
        let Expression::ArrayExpression(a) = v.without_parentheses() else {
            return None;
        };
        if !(1..=64).contains(&a.elements.len())
            || a.elements
                .iter()
                .any(|v| v.as_expression().and_then(literal).is_none())
        {
            return None;
        }
    }
    let nodes = sem.nodes();
    for (i, r) in sem
        .scoping()
        .get_resolved_references(id.symbol_id.get()?)
        .enumerate()
    {
        let AstKind::ComputedMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        if i >= 64 || m.optional || m.object.span() != nodes.kind(r.node_id()).span() {
            return None;
        }
        let AstKind::StaticMemberExpression(method) = nodes.parent_kind(m.node_id.get()) else {
            return None;
        };
        let AstKind::CallExpression(call) = nodes.parent_kind(method.node_id.get()) else {
            return None;
        };
        let name = method.property.name.as_str();
        if !matches!(name, "find" | "filter") || mapped::callee(sem, call, name)?.span() != m.span {
            return None;
        }
        mapped::params(call.arguments[0].as_expression()?, &module.effects)?;
    }
    Some(members.into_keys().map(str::to_owned).collect())
}

fn access<'a>(
    module: &Bindings,
    sem: &Semantic<'_>,
    c: &'a CallExpression<'a>,
    method: &str,
) -> Option<(Names, &'a Expression<'a>)> {
    let Expression::ComputedMemberExpression(m) = mapped::callee(sem, c, method)? else {
        return None;
    };
    Some((dictionary(module, sem, &m.object)?, &m.expression))
}

pub(super) fn static_find(module: &Bindings, sem: &Semantic<'_>, e: &Expression<'_>) -> bool {
    let Expression::CallExpression(call) = e.without_parentheses() else {
        return false;
    };
    let Some((keys, key)) = access(module, sem, call, "find") else {
        return false;
    };
    literals(binding(sem, key).map_or(key, |(_, init)| init)).is_some_and(|v| v.is_subset(&keys))
}

enum Source {
    Keys(Names),
    Callback(Range),
    Field(u32, String),
}

fn source(module: &Bindings, sem: &Semantic<'_>, e: &Expression<'_>) -> Option<Source> {
    if let Some(keys) = literals(e) {
        return Some(Source::Keys(keys));
    }
    if let Expression::StaticMemberExpression(m) = e.without_parentheses()
        && !m.optional
        && m.property.name.len() <= 256
    {
        return Some(Source::Field(
            read(sem.scoping(), &m.object)?,
            m.property.name.to_string(),
        ));
    }
    let slot = read(sem.scoping(), e)?;
    if let Some(span) = module.effects.callbacks.get(&slot) {
        return Some(Source::Callback(*span));
    }
    Some(Source::Keys(literals(binding(sem, e)?.1)?))
}

fn inputs(module: &Bindings, sem: &Semantic<'_>, e: &Expression<'_>) -> Option<Vec<Source>> {
    if let Some(input) = source(module, sem, e) {
        return Some(vec![input]);
    }
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let scope = sem.scoping();
    let sym = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    let slot = scope.symbol_span(sym).start;
    if !module
        .extra
        .iter()
        .any(|c| c.kind == "hook_state" && c.state.as_ref().and_then(|s| s.symbol) == Some(slot))
    {
        return None;
    }
    let AstKind::VariableDeclarator(decl) = sem.symbol_declaration(sym).kind() else {
        return None;
    };
    let BindingPattern::ArrayPattern(pattern) = &decl.id else {
        return None;
    };
    let Some(BindingPattern::BindingIdentifier(setter)) = pattern.elements.get(1)? else {
        return None;
    };
    let Expression::CallExpression(init) = decl.init.as_ref()? else {
        return None;
    };
    let mut values = vec![Source::Keys(literals(
        init.arguments.first()?.as_expression()?,
    )?)];
    let nodes = sem.nodes();
    for (i, r) in scope
        .get_resolved_references(setter.symbol_id.get()?)
        .enumerate()
    {
        let AstKind::CallExpression(c) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        if i >= 16
            || c.optional
            || c.arguments.len() != 1
            || c.callee.span() != nodes.kind(r.node_id()).span()
        {
            return None;
        }
        values.push(source(module, sem, c.arguments[0].as_expression()?)?);
    }
    Some(values)
}

fn observes_result(
    module: &Bindings,
    sem: &Semantic<'_>,
    id: &BindingIdentifier<'_>,
) -> Option<()> {
    let nodes = sem.nodes();
    for (i, r) in sem
        .scoping()
        .get_resolved_references(id.symbol_id.get()?)
        .enumerate()
    {
        if i >= 64 {
            return None;
        }
        if module.observer(sem, r.node_id()) {
            continue;
        }
        let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        if m.property.name != "length" || !collection::read_only(sem, m) {
            return None;
        }
    }
    Some(())
}

pub(super) struct Lookup {
    slot: u32,
    span: Range,
    keys: Names,
    inputs: Vec<Source>,
    filter: bool,
}

impl Lookup {
    pub fn lower(
        module: &Bindings,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        e: &Expression<'_>,
    ) -> Option<Self> {
        let Expression::CallExpression(call) = e else {
            return None;
        };
        let Expression::StaticMemberExpression(method) = call.callee.without_parentheses() else {
            return None;
        };
        let filter = match method.property.name.as_str() {
            "filter" => true,
            "find" => false,
            _ => return None,
        };
        let (keys, key) = access(module, sem, call, method.property.name.as_str())?;
        if filter {
            observes_result(module, sem, id)?;
        }
        Some(Self {
            slot: id.span.start,
            span: bytes(call.span),
            keys,
            inputs: inputs(module, sem, key)?,
            filter,
        })
    }

    fn valid(
        &self,
        sites: &Sites,
        path: &str,
        index: &Index,
        budget: &mut usize,
    ) -> Result<bool, String> {
        for input in &self.inputs {
            *budget = budget.checked_sub(1).ok_or("finite key budget exceeded")?;
            let domain = match input {
                Source::Keys(keys) => keys,
                Source::Field(slot, key) => {
                    let Some((_, _, field)) =
                        sites.record_field(path, *slot, key, index, budget)?
                    else {
                        return Ok(false);
                    };
                    let Value::Strings(keys) = &field.value else {
                        return Ok(false);
                    };
                    keys
                }
                Source::Callback(span) => {
                    let Some(choice) = sites.literal_choice(path, *span, index, budget)? else {
                        return Ok(false);
                    };
                    if !choice.values.is_subset(&self.keys) {
                        return Ok(false);
                    }
                    continue;
                }
            };
            if !domain.is_subset(&self.keys) {
                return Ok(false);
            }
        }
        Ok(true)
    }
}

impl Sites {
    pub(in crate::frontend::application_graph::boundaries) fn connect_keys(
        &mut self,
        index: &Index,
        budget: &mut usize,
    ) -> Result<(), String> {
        let mut resolved = Vec::new();
        for (path, module) in &self.modules {
            for lookup in &module.origins.pending {
                if lookup.valid(self, path, index, budget)? {
                    resolved.push((path.clone(), lookup.slot, lookup.span, lookup.filter));
                }
            }
        }
        for (path, slot, span, filter) in resolved {
            let facts = &mut self
                .modules
                .get_mut(&path)
                .ok_or("missing dictionary owner")?
                .origins;
            if filter {
                facts.filtered.insert(slot, span);
            } else {
                facts.selected.insert(slot, span);
            }
        }
        Ok(())
    }
}
