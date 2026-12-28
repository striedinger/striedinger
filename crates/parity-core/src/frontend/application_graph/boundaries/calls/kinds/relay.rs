use super::{
    AstKind, BindingPattern, Bindings, Evaluation, Expression, GetSpan, Kind, Range, Semantic,
    Term, UNKNOWN, VariableDeclarationKind, bytes, read, stable,
};
use crate::frontend::emitted_jsx::imported;
use oxc_ast::ast::VariableDeclarator;
use std::collections::BTreeMap;

#[derive(Default)]
pub(super) struct Relays {
    records: BTreeMap<u32, Vec<Term>>,
    pub(super) selections: BTreeMap<u32, (String, Vec<(Range, Term)>)>,
    sources: BTreeMap<u32, Range>,
    deferred: std::collections::BTreeSet<u32>,
    pub(super) uses: BTreeMap<u32, (Range, u32, u32)>,
    outputs: BTreeMap<u32, Range>,
}

impl Relays {
    fn selection(
        &mut self,
        sem: &Semantic<'_>,
        first: &Expression<'_>,
        setter: &oxc_ast::ast::BindingIdentifier<'_>,
        value: u32,
    ) -> Option<()> {
        let scope = sem.scoping();
        let nodes = sem.nodes();
        if let Expression::StringLiteral(seed) = first.without_parentheses()
            && let Some(name) = seed.value.as_str().filter(|n| n.len() <= 128)
            && stable(scope, setter).is_some()
        {
            let deliveries = scope
                .get_resolved_references(setter.symbol_id.get()?)
                .take(17)
                .map(|r| {
                    let at = nodes.kind(r.node_id()).span();
                    if let AstKind::CallExpression(call) = nodes.parent_kind(r.node_id()) {
                        if !call.optional
                            && call.callee.span() == at
                            && let [arg] = call.arguments.as_slice()
                            && let Some(e) = arg.as_expression()
                        {
                            return (bytes(call.span), Term::lower(sem, e));
                        }
                        return (bytes(at), Term::Value(UNKNOWN));
                    }
                    (bytes(at), Term::Incoming(bytes(at)))
                })
                .collect::<Vec<_>>();
            if (1..=16).contains(&deliveries.len()) {
                self.selections.insert(value, (name.to_owned(), deliveries));
            }
        }
        Some(())
    }
}

impl Bindings {
    pub(super) fn relay(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<()> {
        let Expression::CallExpression(c) = d.init.as_ref()? else {
            return None;
        };
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let AstKind::VariableDeclaration(v) = nodes.parent_kind(d.node_id.get()) else {
            return None;
        };
        let AstKind::FunctionBody(body) = nodes.parent_kind(v.node_id.get()) else {
            return None;
        };
        if v.kind != VariableDeclarationKind::Const
            || c.optional
            || c.arguments.len() > 16
            || c.arguments.iter().any(|a| a.as_expression().is_none())
        {
            return None;
        }
        let span = bytes(body.span);
        let first = c.arguments.first().and_then(|v| v.as_expression());
        if let BindingPattern::BindingIdentifier(id) = &d.id {
            let first = first?;
            self.defs.persistent.call(sem, id, first);
            let input = read(scope, first)?;
            if self.defs.relays.sources.get(&input) == Some(&span) {
                let slot = stable(scope, id)?;
                if c.arguments.len() == 1
                    && imported(sem, &c.callee) == Some(("react", "useDeferredValue"))
                {
                    self.defs.relays.deferred.insert(slot);
                }
                self.defs
                    .relays
                    .uses
                    .insert(slot, (bytes(c.span), read(scope, &c.callee)?, input));
            }
            return Some(());
        }
        let BindingPattern::ArrayPattern(pair) = &d.id else {
            return None;
        };
        let [
            Some(BindingPattern::BindingIdentifier(value)),
            Some(BindingPattern::BindingIdentifier(setter)),
        ] = pair.elements.as_slice()
        else {
            return None;
        };
        if pair.rest.is_some()
            || c.arguments.len() > 1
            || imported(sem, &c.callee) != Some(("react", "useState"))
        {
            return None;
        }
        let state = value;
        let value = stable(scope, value)?;
        self.defs
            .relays
            .record_cell(sem, first, state, setter, value);
        let first = first?;
        self.defs.relays.sources.insert(value, span);
        self.defs.relays.selection(sem, first, setter, value)?;
        let AstKind::Function(f) = nodes.parent_kind(body.node_id.get()) else {
            return None;
        };
        let owner = stable(scope, f.id.as_ref()?)?;
        let input = read(scope, first)?;
        let summary = self.defs.functions.get(&owner)?;
        if summary.asynchronous
            || summary.params.first() != Some(&Some(input))
            || self.defs.defaults.contains_key(&input)
            || !matches!(summary.exits.as_slice(),[Term::Reference(id)] if *id==value)
            || self
                .effects
                .arguments
                .range(f.span.start..f.span.end)
                .next()
                .is_some()
        {
            return None;
        }
        stable(scope, setter)?;
        for r in scope.get_resolved_references(setter.symbol_id.get()?) {
            let AstKind::CallExpression(call) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if call.optional
                || call.callee.span() != nodes.kind(r.node_id()).span()
                || call.arguments.len() != 1
                || read(scope, call.arguments[0].as_expression()?) != Some(input)
            {
                return None;
            }
        }
        self.defs
            .persistent
            .output(sem, owner, c, stable(scope, setter)?, state);
        self.defs.relays.outputs.insert(owner, bytes(c.span));
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn relay_kind(&mut self, path: &str, id: u32, depth: u8) -> Result<Kind, String> {
        let defs = &self.sites.modules[path].defs;
        let Some(&(call, target, input)) = defs.relays.uses.get(&id) else {
            return Ok(UNKNOWN);
        };
        let Some(&(state, kind)) = defs.established.get(&input) else {
            return Ok(UNKNOWN);
        };
        if !matches!(kind, "string" | "number" | "boolean" | "bigint") {
            return Ok(UNKNOWN);
        }
        if defs.relays.deferred.contains(&id)
            && self.record(path, call, "binding")?
            && self.record(path, state, "state")?
        {
            return Ok(kind);
        }
        let Some((owner, function)) = self.callee(path, target, depth)? else {
            return Ok(UNKNOWN);
        };
        let provider = &self.sites.modules[owner];
        if let Some(&hook) = provider.defs.relays.outputs.get(&function)
            && self.record(path, call, "binding")?
            && self.record(path, state, "state")?
            && self.record(owner, provider.functions[&function].0, "return")?
            && self.record(owner, hook, "argument")?
        {
            return Ok(kind);
        }
        Ok(UNKNOWN)
    }
}

impl Relays {
    fn record_cell(
        &mut self,
        sem: &Semantic<'_>,
        first: Option<&Expression<'_>>,
        state: &oxc_ast::ast::BindingIdentifier<'_>,
        setter: &oxc_ast::ast::BindingIdentifier<'_>,
        value: u32,
    ) -> Option<()> {
        if first.is_some_and(|v| {
            !matches!(
                v.without_parentheses(),
                Expression::ObjectExpression(_) | Expression::NullLiteral(_)
            )
        }) {
            return None;
        }
        let scope = sem.scoping();
        let nodes = sem.nodes();
        stable(scope, setter)?;
        for (i, r) in scope
            .get_resolved_references(state.symbol_id.get()?)
            .enumerate()
        {
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if i >= 64 || m.object.span() != nodes.kind(r.node_id()).span() {
                return None;
            }
            let member = super::heap::access(sem, m.node_id.get());
            let outer = nodes.parent_kind(member);
            let at = nodes.kind(member).span();
            if !super::heap::read_only(outer, at)
                && !matches!(outer,AstKind::StaticMemberExpression(next) if next.object.span()==at)
            {
                return None;
            }
        }
        let lower = |expr: &Expression<'_>| {
            let Expression::ObjectExpression(o) = expr.without_parentheses() else {
                return None;
            };
            if o.properties.len() > 24
                || crate::frontend::emitted_jsx::fields(o)?.len() != o.properties.len()
            {
                return None;
            }
            Some(Term::lower(sem, expr))
        };
        let mut records = Vec::new();
        if let Some(seed) = first
            && !matches!(seed.without_parentheses(), Expression::NullLiteral(_))
        {
            records.push(lower(seed)?);
        }
        for (i, r) in scope
            .get_resolved_references(setter.symbol_id.get()?)
            .enumerate()
        {
            let AstKind::CallExpression(c) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if i >= 16 || c.optional || c.callee.span() != nodes.kind(r.node_id()).span() {
                return None;
            }
            let [arg] = c.arguments.as_slice() else {
                return None;
            };
            let rhs = arg.as_expression()?.without_parentheses();
            if matches!(rhs, Expression::NullLiteral(_))
                || super::operations::unbound(sem, rhs) == Some("undefined")
            {
                continue;
            }
            records.push(lower(rhs)?);
        }
        self.records.insert(value, records);
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn cell_field(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        depth: u8,
    ) -> Result<Kind, String> {
        let d = &self.sites.modules[path].defs;
        let Some(records) = d.relays.records.get(&slot) else {
            return Ok(UNKNOWN);
        };
        let Some(state) = d
            .established
            .get(&slot)
            .filter(|(_, k)| *k == "record")
            .map(|x| x.0)
            .or_else(|| {
                d.nullable
                    .get(&slot)
                    .filter(|(_, domain)| domain.payload == Some("record"))
                    .map(|x| x.0)
            })
        else {
            return Ok(UNKNOWN);
        };
        if depth >= 20 || !super::props::ordinary(key) || !self.record(path, state, "state")? {
            return Ok(UNKNOWN);
        }
        let mut result = None;
        for record in records {
            let Term::FreshRecord(at, fields) = record else {
                return Ok(UNKNOWN);
            };
            let Some((span, term)) = fields.get(key) else {
                return Ok(UNKNOWN);
            };
            if !self.record(path, *at, "immutable_data")? || !self.record(path, *span, "field")? {
                return Ok(UNKNOWN);
            }
            let kind = self.eval(path, term, &super::Frame::default(), depth + 1)?;
            if !matches!(kind, "string" | "number" | "boolean" | "bigint")
                || result.is_some_and(|p| p != kind)
            {
                return Ok(UNKNOWN);
            }
            result = Some(kind);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}
