use super::{
    AstKind, BindingPattern, Bindings, Evaluation, GetSpan, Range, Semantic, bytes, origins::Part,
    read, stable,
};

pub(super) struct Borrow {
    span: Range,
    callee: u32,
    index: usize,
}

impl Bindings {
    pub(super) fn borrows(&mut self, sem: &Semantic<'_>) {
        for node in sem.nodes().iter() {
            if let AstKind::BindingIdentifier(id) = node.kind()
                && let Some(slot) = stable(sem.scoping(), id)
                && !self.effects.exports.contains(&slot)
            {
                self.defs.persistent.aliases(sem, id, slot);
            }
            if let AstKind::BindingIdentifier(id) = node.kind()
                && let Some(slot) = stable(sem.scoping(), id)
                && matches!(
                    self.defs.constants.get(&slot),
                    Some((_, super::Term::FreshRecord(..)))
                )
                && !self.effects.exports.contains(&slot)
            {
                self.defs.dictionaries.delivered(sem, id, slot);
            }
            if let AstKind::BindingIdentifier(id) = node.kind()
                && self.profile.is_some_and(|p| p.policy.closed_calls)
                && let Some(slot) = stable(sem.scoping(), id)
                && !self.effects.exports.contains(&slot)
                && (self.defs.flow.formals.contains_key(&slot)
                    || self.defs.flow.aliases.contains_key(&slot)
                    || matches!(
                        self.defs.constants.get(&slot),
                        Some((_, super::Term::FreshRecord(..)))
                    ))
            {
                self.defs.points.collect(sem, id, slot);
            }
            if let AstKind::BindingIdentifier(id) = node.kind()
                && let Some(slot) = stable(sem.scoping(), id)
                && self.defs.constants.contains_key(&slot)
                && !self.effects.exports.contains(&slot)
                && super::selections::private(sem, id)
            {
                self.defs.flow.selections.insert(slot);
            }
            if let AstKind::BindingIdentifier(id) = node.kind()
                && let Some(slot) = stable(sem.scoping(), id)
                && (self.defs.flow.formals.contains_key(&slot)
                    || self.defs.constants.contains_key(&slot))
                && !self.effects.exports.contains(&slot)
                && let Some(loans) =
                    Self::loans(sem, id, self.defs.persistent.captured.contains(&slot))
            {
                self.defs.flow.loans.insert(slot, loans);
            }
            if let AstKind::BindingIdentifier(id) = node.kind()
                && id.symbol_id.get().is_some_and(|s| {
                    sem.scoping().symbol_flags(s).is_const_variable()
                        || matches!(
                            sem.symbol_declaration(s).kind(),
                            AstKind::FormalParameter(_)
                        )
                })
                && let Some(slot) = stable(sem.scoping(), id)
                && self.defs.rows.escaped.contains(&slot)
                && let Some(uses) = Self::readers(sem, id)
            {
                self.defs.flow.borrows.insert(slot, uses);
            }
        }
    }

    fn readers(sem: &Semantic<'_>, id: &super::BindingIdentifier<'_>) -> Option<Vec<Borrow>> {
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let mut uses = vec![];
        let mut delivery = None;
        let mut unpacked = false;
        let mut elements_only = true;
        let mut only_length = true;
        for (count, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if count >= 64 {
                return None;
            }
            let span = nodes.kind(r.node_id()).span();
            match nodes.parent_kind(r.node_id()) {
                AstKind::ForOfStatement(f) if f.right.span() == span => only_length = false,
                AstKind::VariableDeclarator(v)
                    if v.init.as_ref()?.span() == span
                        && matches!(&v.id, BindingPattern::ArrayPattern(a) if a.rest.is_none() && matches!(a.elements.as_slice(), [Some(BindingPattern::BindingIdentifier(_))])) =>
                {
                    only_length = false;
                    unpacked = true;
                }
                AstKind::StaticMemberExpression(m) if m.object.span() == span => {
                    elements_only = false;
                    only_length &= m.property.name == "length"
                        && super::heap::read_only(nodes.parent_kind(m.node_id.get()), m.span);
                }
                AstKind::ComputedMemberExpression(m) if m.object.span() == span => {
                    elements_only = false;
                    only_length = false;
                }
                AstKind::CallExpression(c)
                    if !c.optional && c.arguments.iter().all(|a| a.as_expression().is_some()) =>
                {
                    delivery = Some(r.node_id());
                    let index = c.arguments.iter().position(|a| a.span() == span)?;
                    let callee = read(scope, &c.callee)?;
                    uses.push(Borrow {
                        span: bytes(c.span),
                        callee,
                        index,
                    });
                }
                _ => return None,
            }
        }
        if unpacked || uses.is_empty() {
            return (unpacked && elements_only && uses.is_empty()).then_some(uses);
        }
        if only_length
            && uses.len() == 1
            && let Some(node) = delivery
            && delivered_once(sem, id, node)
        {
            uses.clear();
        }
        Some(uses)
    }
}

impl Evaluation<'_> {
    fn shared_sequence(&mut self, path: &str, slot: u32, depth: u8) -> Result<bool, String> {
        let Some(borrows) = self.sites.modules[path].defs.flow.borrows.get(&slot) else {
            return Ok(false);
        };
        for b in borrows {
            let Some((owner, id)) = self.callee(path, b.callee, depth)? else {
                return Ok(false);
            };
            let m = &self.sites.modules[owner];
            let span = m.functions[&id].0;
            let Some(summary) = m.defs.functions.get(&id) else {
                return Ok(false);
            };
            let Some(Some(param)) = summary.params.get(b.index) else {
                return Ok(false);
            };
            if m.defs.defaults.contains_key(param)
                || m.effects.arguments.range(span[0]..span[1]).next().is_some()
                || m.defs.rows.escaped.contains(param)
                || m.defs.rows.written.contains(param)
                || m.defs.flow.receivers.contains_key(param)
                || !self.record(path, b.span, "argument")?
                || !self.record(owner, span, "argument")?
            {
                return Ok(false);
            }
        }
        Ok(true)
    }

    pub(super) fn path_allowed(
        &mut self,
        path: &str,
        slot: u32,
        parts: &[Part],
        depth: u8,
    ) -> Result<bool, String> {
        let m = &self.sites.modules[path];
        let d = &m.defs;
        let f = &d.flow;
        let shallow = matches!(parts, [Part::Each | Part::Numeric]);
        if matches!(parts, [Part::Field(_)])
            && (d.rows.escaped.contains(&slot) || d.rows.written.contains(&slot))
            && self.read_only_loan(path, slot, depth)?
        {
            return Ok(true);
        }
        if !m
            .profile
            .is_some_and(|p| p.standard_collections && p.policy.immutable_data)
            || d.rows.written.contains(&slot)
            || f.receivers.get(&slot).is_some_and(|calls| {
                calls.len() > 32
                    || !calls
                        .iter()
                        .all(|c| f.traversals.contains(c) || shallow && f.observers.contains(c))
            })
        {
            return Ok(false);
        }
        Ok(!d.rows.escaped.contains(&slot)
            || f.single_inputs.contains(&slot)
            || f.forwarded.contains(&slot)
            || shallow && self.shared_sequence(path, slot, depth)?)
    }
}

impl Bindings {
    fn loans(
        sem: &Semantic<'_>,
        id: &super::BindingIdentifier<'_>,
        allow_capture: bool,
    ) -> Option<Vec<Borrow>> {
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let mut uses = vec![];
        for (count, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if count >= 64 {
                return None;
            }
            let span = nodes.kind(r.node_id()).span();
            let member = match nodes.parent_kind(r.node_id()) {
                AstKind::StaticMemberExpression(m) if m.object.span() == span => m.node_id.get(),
                AstKind::ComputedMemberExpression(m) if m.object.span() == span => m.node_id.get(),
                AstKind::CallExpression(c)
                    if !c.optional
                        && c.arguments.len() <= 16
                        && c.arguments.iter().all(|a| a.as_expression().is_some()) =>
                {
                    let index = c.arguments.iter().position(|a| a.span() == span)?;
                    uses.push(Borrow {
                        span: bytes(c.span),
                        callee: read(scope, &c.callee)?,
                        index,
                    });
                    continue;
                }
                AstKind::VariableDeclarator(v)
                    if v.init.as_ref()?.span() == span
                        && matches!(v.id, BindingPattern::ObjectPattern(_)) =>
                {
                    continue;
                }
                AstKind::ObjectProperty(p)
                    if allow_capture
                        && p.value.span() == span
                        && super::persistent::capture(sem, p) =>
                {
                    continue;
                }
                AstKind::IfStatement(f) if f.test.span() == span => continue,
                AstKind::UnaryExpression(u) if u.operator.as_str() == "!" => continue,
                _ => return None,
            };
            let member = super::heap::access(sem, member);
            let parent = nodes.parent_kind(member);
            let access = nodes.kind(member).span();
            if !super::heap::read_only(parent, access)
                && !matches!(
                    parent,
                    AstKind::StaticMemberExpression(_) | AstKind::ComputedMemberExpression(_)
                )
                && !matches!(parent,AstKind::SwitchStatement(f) if f.discriminant.span()==access)
                && !matches!(parent,AstKind::ForOfStatement(f) if f.right.span()==access)
            {
                return None;
            }
        }
        Some(uses)
    }
}

impl Evaluation<'_> {
    pub(super) fn read_only_loan(
        &mut self,
        path: &str,
        slot: u32,
        depth: u8,
    ) -> Result<bool, String> {
        if self.remaining == 0 || depth >= 24 {
            return Ok(false);
        }
        self.remaining -= 1;
        let module = &self.sites.modules[path];
        if !module
            .profile
            .is_some_and(|p| p.standard_globals && p.policy.immutable_data)
        {
            return Ok(false);
        }
        let Some(loans) = module.defs.flow.loans.get(&slot) else {
            return Ok(false);
        };
        for b in loans {
            let target = if let Some((component, key)) = module.defs.props.get(&b.callee) {
                if module.defs.prop_defaults.contains_key(&b.callee) {
                    return Ok(false);
                }
                let Some(([(caller, site)], rule)) = module.prop_inputs(*component) else {
                    return Ok(false);
                };
                let Some((span, super::Term::Reference(slot))) = self.sites.modules[caller]
                    .defs
                    .configs
                    .get(site)
                    .and_then(|c| c.get(key))
                else {
                    return Ok(false);
                };
                if self.index[caller]
                    .barriers
                    .contains("noncanonical_jsx_runtime")
                    || !self.record(caller, *span, rule)?
                {
                    return Ok(false);
                }
                self.callee(caller, *slot, depth)?
            } else {
                self.callee(path, b.callee, depth)?
            };
            let Some((owner, id)) = target else {
                return Ok(false);
            };
            let m = &self.sites.modules[owner];
            let span = m.functions[&id].0;
            let Some(param) = m
                .defs
                .functions
                .get(&id)
                .map(|s| &s.params)
                .or_else(|| m.defs.points.params.get(&id))
                .and_then(|params| params.get(b.index))
                .copied()
                .flatten()
            else {
                return Ok(false);
            };
            if m.defs.defaults.contains_key(&param)
                || m.effects.arguments.range(span[0]..span[1]).next().is_some()
                || !self.record(path, b.span, "argument")?
                || !self.record(owner, span, "argument")?
                || !self.read_only_loan(owner, param, depth + 1)?
            {
                return Ok(false);
            }
        }
        Ok(true)
    }
}

fn delivered_once(
    sem: &Semantic<'_>,
    id: &super::BindingIdentifier<'_>,
    node: oxc_semantic::NodeId,
) -> bool {
    let nodes = sem.nodes();
    let Some(symbol) = id.symbol_id.get() else {
        return false;
    };
    let origin = sem.symbol_declaration(symbol);
    let scope = match origin.kind() {
        AstKind::VariableDeclarator(d) if matches!(d.id, BindingPattern::BindingIdentifier(_)) => {
            nodes.parent_id(nodes.parent_id(d.node_id.get()))
        }
        AstKind::FormalParameter(p)
            if p.initializer.is_none()
                && matches!(p.pattern, BindingPattern::BindingIdentifier(_)) =>
        {
            nodes.parent_id(nodes.parent_id(p.node_id.get()))
        }
        _ => return false,
    };
    for parent in nodes.ancestors(node).take(32) {
        if parent.id() == scope {
            return matches!(
                parent.kind(),
                AstKind::FunctionBody(_)
                    | AstKind::BlockStatement(_)
                    | AstKind::Function(_)
                    | AstKind::ArrowFunctionExpression(_)
            );
        }
        if !matches!(
            parent.kind(),
            AstKind::CallExpression(_)
                | AstKind::UnaryExpression(_)
                | AstKind::ExpressionStatement(_)
                | AstKind::IfStatement(_)
                | AstKind::BlockStatement(_)
                | AstKind::FunctionBody(_)
                | AstKind::ReturnStatement(_)
        ) {
            return false;
        }
    }
    false
}
