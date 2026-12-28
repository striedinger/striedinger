use super::{
    AstKind, BindingIdentifier, BindingPattern, Evaluation, Expression, GetSpan, Kind, Semantic,
    Term, UNKNOWN, VariableDeclarationKind, read, stable,
};
use crate::frontend::emitted_jsx::{fields, imported, name};
use oxc_ast::ast::{CallExpression, ObjectProperty};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub(super) struct Persistent {
    calls: BTreeSet<u32>,
    pub(super) captured: BTreeSet<u32>,
    outputs: BTreeSet<u32>,
    aliases: BTreeMap<u32, Vec<u32>>,
}

fn stored_identity(sem: &Semantic<'_>, property: &ObjectProperty<'_>) -> Option<()> {
    let nodes = sem.nodes();
    let key = name(&property.key)?;
    let AstKind::ObjectExpression(obj) = nodes.parent_kind(property.node_id.get()) else {
        return None;
    };
    let AstKind::CallExpression(call) = nodes.parent_kind(obj.node_id.get()) else {
        return None;
    };
    if call.optional || !matches!(call.arguments.as_slice(),[v] if v.span()==obj.span) {
        return None;
    }
    let Expression::Identifier(callee) = &call.callee else {
        return None;
    };
    let scope = sem.scoping();
    let sym = scope
        .get_reference(callee.reference_id.get()?)
        .symbol_id()?;
    let AstKind::VariableDeclarator(decl) = sem.symbol_declaration(sym).kind() else {
        return None;
    };
    let BindingPattern::ArrayPattern(pair) = &decl.id else {
        return None;
    };
    let [
        Some(BindingPattern::BindingIdentifier(state)),
        Some(BindingPattern::BindingIdentifier(setter)),
    ] = pair.elements.as_slice()
    else {
        return None;
    };
    let Expression::CallExpression(hook) = decl.init.as_ref()? else {
        return None;
    };
    if pair.rest.is_some()
        || setter.symbol_id.get() != Some(sym)
        || hook.optional
        || imported(sem, &hook.callee) != Some(("react", "useState"))
    {
        return None;
    }
    stable(scope, setter)?;
    stable(scope, state)?;
    for (i, r) in scope.get_resolved_references(sym).enumerate() {
        let AstKind::CallExpression(send) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        if i >= 32 || send.optional || send.callee.span() != nodes.kind(r.node_id()).span() {
            return None;
        }
        let [arg] = send.arguments.as_slice() else {
            return None;
        };
        let Expression::ObjectExpression(data) = arg.as_expression()?.without_parentheses() else {
            return None;
        };
        if data.properties.len() > 64 || fields(data)?.len() != data.properties.len() {
            return None;
        }
    }
    for (i, r) in scope
        .get_resolved_references(state.symbol_id.get()?)
        .enumerate()
    {
        let AstKind::StaticMemberExpression(member) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        if i >= 32 || member.object.span() != nodes.kind(r.node_id()).span() {
            return None;
        }
        let mut parent = nodes.parent_kind(member.node_id.get());
        if let AstKind::ChainExpression(e) = parent {
            parent = nodes.parent_kind(e.node_id.get());
        }
        if member.property.name == key {
            if !matches!(parent,AstKind::BinaryExpression(b) if matches!(b.operator.as_str(),"==="|"!=="))
            {
                return None;
            }
        } else if !super::heap::read_only(parent, member.span) {
            return None;
        }
    }
    Some(())
}

pub(super) fn capture(sem: &Semantic<'_>, p: &ObjectProperty<'_>) -> bool {
    stored_identity(sem, p).is_some()
}

impl Persistent {
    pub(super) fn call(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        arg: &Expression<'_>,
    ) -> Option<()> {
        let Expression::ConditionalExpression(branch) = arg.without_parentheses() else {
            return None;
        };
        let Expression::ObjectExpression(record) = branch.consequent.without_parentheses() else {
            return None;
        };
        if record.properties.len() > 64
            || !matches!(
                branch.alternate.without_parentheses(),
                Expression::NullLiteral(_)
            )
        {
            return None;
        }
        let props = fields(record)?;
        if props.len() != record.properties.len() || props.contains_key("toJSON") {
            return None;
        }
        self.calls.insert(stable(sem.scoping(), id)?);
        Some(())
    }

    pub(super) fn output(
        &mut self,
        sem: &Semantic<'_>,
        owner: u32,
        hook: &CallExpression<'_>,
        setter: u32,
        state: &BindingIdentifier<'_>,
    ) -> Option<()> {
        let scope = sem.scoping();
        let nodes = sem.nodes();
        let Expression::Identifier(first) = hook.arguments.first()?.as_expression()? else {
            return None;
        };
        let sym = scope.get_reference(first.reference_id.get()?).symbol_id()?;
        let mut returned = false;
        for (i, r) in scope.get_resolved_references(sym).enumerate() {
            if i >= 32 {
                return None;
            }
            let at = nodes.kind(r.node_id()).span();
            let AstKind::CallExpression(c) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if c.optional || !matches!(c.arguments.as_slice(),[x] if x.span()==at) {
                return None;
            }
            if c.span == hook.span || read(scope, &c.callee) == Some(setter) {
                continue;
            }
            let Expression::StaticMemberExpression(m) = &c.callee else {
                return None;
            };
            if m.optional
                || m.property.name != "stringify"
                || super::operations::unbound(sem, &m.object) != Some("JSON")
            {
                return None;
            }
        }
        for r in scope.get_resolved_references(state.symbol_id.get()?) {
            if returned || !matches!(nodes.parent_kind(r.node_id()), AstKind::ReturnStatement(_)) {
                return None;
            }
            returned = true;
        }
        if returned {
            self.outputs.insert(owner);
        }
        Some(())
    }

    pub(super) fn aliases(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        slot: u32,
    ) -> Option<()> {
        if !self.calls.contains(&slot) {
            return None;
        }
        let scope = sem.scoping();
        let nodes = sem.nodes();
        let mut found = vec![];
        for (i, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 32 {
                return None;
            }
            let at = nodes.kind(r.node_id()).span();
            match nodes.parent_kind(r.node_id()) {
                AstKind::BinaryExpression(b) if matches!(b.operator.as_str(), "===" | "!==") => (),
                AstKind::IfStatement(b) if b.test.span() == at => (),
                AstKind::ArrayExpression(a) if matches!(nodes.parent_kind(a.node_id.get()),AstKind::CallExpression(c) if c.arguments.len()==2 && c.arguments[1].span()==a.span && imported(sem,&c.callee)==Some(("react","useEffect"))) =>
                    {}
                AstKind::VariableDeclarator(d)
                    if d.init.as_ref()?.span() == at
                        && matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) =>
                {
                    let BindingPattern::BindingIdentifier(alias) = &d.id else {
                        return None;
                    };
                    found.push(stable(scope, alias)?);
                }
                _ => return None,
            }
        }
        if !found.is_empty() {
            self.captured.extend(&found);
            self.aliases.insert(slot, found);
        }
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn persistent_field(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        depth: u8,
    ) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        let d = &m.defs;
        if depth >= 23
            || self.remaining == 0
            || !super::props::ordinary(key)
            || !m.profile.is_some_and(|p| p.policy.closed_calls && p.react)
        {
            return Ok(UNKNOWN);
        }
        let Some((at, Term::Restricted(guard, src, "null" | "both"))) = d.constants.get(&slot)
        else {
            return Ok(UNKNOWN);
        };
        let Some(aliases) = d.persistent.aliases.get(src) else {
            return Ok(UNKNOWN);
        };
        let Some((call, Term::Call(target, args))) = d.constants.get(src) else {
            return Ok(UNKNOWN);
        };
        let Some(Term::Operator("join", pair)) = args.first() else {
            return Ok(UNKNOWN);
        };
        let (Term::FreshRecord(alloc, fields), Term::Value("null")) = (&pair.0, &pair.1) else {
            return Ok(UNKNOWN);
        };
        if fields.contains_key("toJSON") || !aliases.contains(&slot) {
            return Ok(UNKNOWN);
        }
        let Some((prop, term)) = fields.get(key) else {
            return Ok(UNKNOWN);
        };
        let Some((owner, function)) = self.callee(path, *target, depth)? else {
            return Ok(UNKNOWN);
        };
        let provider = &self.sites.modules[owner];
        if !provider.defs.persistent.outputs.contains(&function) {
            return Ok(UNKNOWN);
        }
        for alias in aliases {
            if !self.read_only_loan(path, *alias, depth + 1)? {
                return Ok(UNKNOWN);
            }
        }
        if !self.record(path, *at, "binding")?
            || !self.record(path, *guard, "guard")?
            || !self.record(path, *call, "binding")?
            || !self.record(owner, provider.functions[&function].0, "return")?
            || !self.record(path, *alloc, "immutable_data")?
            || !self.record(path, *prop, "field")?
        {
            return Ok(UNKNOWN);
        }
        Ok(match term {
            Term::Reference(id)
                if let Some(&(state, k)) = d.established.get(id)
                    && matches!(k, "number" | "string" | "boolean" | "bigint")
                    && self.record(path, state, "state")? =>
            {
                k
            }
            Term::Text(_) => "string",
            Term::Value(k @ ("number" | "string" | "boolean" | "bigint")) => k,
            _ => UNKNOWN,
        })
    }
}
