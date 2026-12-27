use super::{
    AstKind, BindingPattern, Bindings, Evaluation, GetSpan, Range, Semantic,
    VariableDeclarationKind, bytes, origins::Part, read, stable,
};

pub(super) struct Borrow {
    span: Range,
    callee: u32,
    index: usize,
}

impl Bindings {
    pub(super) fn borrows(&mut self, sem: &Semantic<'_>) {
        for node in sem.nodes().iter() {
            if let AstKind::VariableDeclarator(d) = node.kind()
                && matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
                && let BindingPattern::BindingIdentifier(id) = &d.id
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
        for (count, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if count >= 64 {
                return None;
            }
            let span = nodes.kind(r.node_id()).span();
            match nodes.parent_kind(r.node_id()) {
                AstKind::ForOfStatement(f) if f.right.span() == span => {}
                AstKind::StaticMemberExpression(m) if m.object.span() == span => {}
                AstKind::ComputedMemberExpression(m) if m.object.span() == span => {}
                AstKind::CallExpression(c)
                    if !c.optional && c.arguments.iter().all(|a| a.as_expression().is_some()) =>
                {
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
        (!uses.is_empty()).then_some(uses)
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
