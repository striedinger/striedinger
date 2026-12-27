use super::{
    AstKind, BindingPattern, Bindings, Evaluation, Expression, Frame, GetSpan, Kind, Range,
    Semantic, Term, UNKNOWN, VariableDeclarationKind, bytes, callbacks::actuals, stable,
};
use oxc_ast::ast::CallExpression;
use std::collections::BTreeMap;

pub(super) struct Use {
    key: String,
    site: Range,
    via: Option<Range>,
    args: Vec<Term>,
}

#[derive(Default)]
pub(super) struct Consumers {
    uses: BTreeMap<Range, Vec<Use>>,
    pub(super) params: BTreeMap<u32, (u32, Range, String, usize)>,
}

impl Bindings {
    pub(super) fn consumer(
        &mut self,
        sem: &Semantic<'_>,
        factory: &CallExpression<'_>,
    ) -> Option<()> {
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let AstKind::VariableDeclarator(d) = nodes.parent_kind(factory.node_id.get()) else {
            return None;
        };
        if d.init.as_ref()?.span() != factory.span
            || !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let mut pending = vec![(id.as_ref(), None)];
        let mut uses = Vec::new();
        let mut budget = 32usize;
        while let Some((binding, via)) = pending.pop() {
            if self.effects.exports.contains(&stable(scope, binding)?) {
                return None;
            }
            for reference in scope.get_resolved_references(binding.symbol_id.get()?) {
                budget = budget.checked_sub(1)?;
                let span = nodes.kind(reference.node_id()).span();
                match nodes.parent_kind(reference.node_id()) {
                    AstKind::StaticMemberExpression(m)
                        if !m.optional
                            && m.object.span() == span
                            && m.property.name.len() <= 32 =>
                    {
                        let AstKind::CallExpression(c) = nodes.parent_kind(m.node_id.get()) else {
                            return None;
                        };
                        if c.callee.span() != m.span {
                            return None;
                        }
                        uses.push(Use {
                            key: m.property.name.to_string(),
                            site: bytes(c.span),
                            via,
                            args: actuals(sem, c)?,
                        });
                    }
                    AstKind::CallExpression(c)
                        if via.is_none()
                            && !c.optional
                            && c.arguments.len() <= 16
                            && c.arguments.iter().all(|a| a.as_expression().is_some()) =>
                    {
                        let index = c.arguments.iter().position(|a| a.span() == span)?;
                        let Expression::Identifier(target) = c.callee.without_parentheses() else {
                            return None;
                        };
                        let symbol = scope
                            .get_reference(target.reference_id.get()?)
                            .symbol_id()?;
                        let AstKind::Function(f) = sem.symbol_declaration(symbol).kind() else {
                            return None;
                        };
                        if !f.is_declaration()
                            || stable(scope, f.id.as_ref()?)? != scope.symbol_span(symbol).start
                            || self
                                .effects
                                .arguments
                                .range(f.span.start..f.span.end)
                                .next()
                                .is_some()
                        {
                            return None;
                        }
                        let param = f.params.items.get(index)?;
                        let BindingPattern::BindingIdentifier(p) = &param.pattern else {
                            return None;
                        };
                        if param.initializer.is_some() {
                            return None;
                        }
                        pending.push((p.as_ref(), Some(bytes(c.span))));
                    }
                    _ => return None,
                }
            }
        }
        self.defs.consumers.uses.insert(bytes(factory.span), uses);
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn method_input(
        &mut self,
        path: &str,
        slot: u32,
        depth: u8,
    ) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        let Some((owner, object, key, i)) = m.defs.consumers.params.get(&slot) else {
            return Ok(UNKNOWN);
        };
        let Some(sources) = m.defs.application.incoming.get(owner) else {
            return Ok(UNKNOWN);
        };
        if depth >= 24
            || self.remaining == 0
            || !self.record(path, m.functions[owner].0, "application_argument")?
            || !self.record(path, *object, "allocation")?
        {
            return Ok(UNKNOWN);
        }
        self.remaining -= 1;
        let mut prior = None;
        let mut seen = std::collections::BTreeSet::new();
        for (caller, id) in sources {
            let d = &self.sites.modules[caller].defs;
            for (site, _) in &d.application.uses[id] {
                let Some(uses) = d.consumers.uses.get(site) else {
                    return Ok(UNKNOWN);
                };
                if !self.record(caller, *site, "application_argument")? {
                    return Ok(UNKNOWN);
                }
                for u in uses {
                    if !m.defs.methods.owns(*object, &u.key) {
                        return Ok(UNKNOWN);
                    }
                    if &u.key != key {
                        continue;
                    }
                    if let Some(via) = u.via
                        && !self.record(caller, via, "argument")?
                    {
                        return Ok(UNKNOWN);
                    }
                    if !seen.insert((caller, u.site)) {
                        continue;
                    }
                    if !self.record(caller, u.site, "argument")? {
                        return Ok(UNKNOWN);
                    }
                    let Some(arg) = u.args.get(*i) else {
                        return Ok(UNKNOWN);
                    };
                    let k = self.eval(caller, arg, &Frame::default(), depth + 1)?;
                    if k == UNKNOWN || prior.is_some_and(|p| p != k) {
                        return Ok(UNKNOWN);
                    }
                    prior = Some(k);
                }
            }
        }
        Ok(prior.unwrap_or(UNKNOWN))
    }
}
