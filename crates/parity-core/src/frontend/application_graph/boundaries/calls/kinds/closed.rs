use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, GetSpan, Range, Semantic, Term,
    VariableDeclarationKind, bytes, lower, stable,
};
use crate::frontend::emitted_jsx::name;
use oxc_ast::ast::{CallExpression, Class, ClassElement, MethodDefinitionKind, VariableDeclarator};
use oxc_semantic::NodeId;

#[derive(Default)]
pub(super) struct Closed {
    pub(super) targets: BTreeMap<Range, u32>,
    pub(super) parameters: std::collections::BTreeSet<u32>,
    pub(super) results: BTreeMap<u32, (Range, Vec<Term>)>,
    pub(super) locals: BTreeMap<u32, Vec<(Range, Term)>>,
}

fn invocation<'a>(sem: &Semantic<'a>, member: NodeId) -> Option<&'a CallExpression<'a>> {
    let nodes = sem.nodes();
    let AstKind::CallExpression(call) = nodes.parent_kind(member) else {
        return None;
    };
    (!call.optional && call.callee.span() == nodes.kind(member).span()).then_some(call)
}

impl Bindings {
    pub(super) fn closed_receivers(&mut self, sem: &Semantic<'_>) {
        if self.defs.classes.is_empty() {
            return;
        }
        let mut receivers = BTreeMap::new();
        let mut classes = vec![];
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::Class(c) => classes.push(c),
                AstKind::ThisExpression(_) | AstKind::Super(_) | AstKind::NewTarget(_) => {
                    receivers.insert(node.kind().span().start, node.id());
                }
                _ => (),
            }
        }
        for class in classes.into_iter().take(16) {
            self.closed_receiver(sem, class, &receivers);
        }
    }

    fn closed_receiver<'a>(
        &mut self,
        sem: &Semantic<'a>,
        class: &'a Class<'a>,
        receivers: &BTreeMap<u32, NodeId>,
    ) -> Option<()> {
        let nodes = sem.nodes();
        let id = class.id.as_ref()?;
        let slot = stable(sem.scoping(), id)?;
        if !self.defs.classes.contains_key(&slot)
            || self.effects.exports.contains(&slot)
            || class.body.body.len() > 64
            || !matches!(
                nodes.parent_kind(class.node_id.get()),
                AstKind::Program(_) | AstKind::FunctionBody(_) | AstKind::BlockStatement(_)
            )
        {
            return None;
        }
        let mut members = BTreeMap::new();
        for item in &class.body.body {
            let (key, method) = match item {
                ClassElement::MethodDefinition(m) if !m.r#static && m.decorators.is_empty() => {
                    match m.kind {
                        MethodDefinitionKind::Constructor => continue,
                        MethodDefinitionKind::Method => (name(&m.key)?, Some(m.as_ref())),
                        _ => return None,
                    }
                }
                ClassElement::PropertyDefinition(p) if !p.r#static && p.decorators.is_empty() => {
                    (name(&p.key)?, None)
                }
                _ => return None,
            };
            if members.insert(key, method).is_some() {
                return None;
            }
        }
        let mut calls = vec![];
        for r in sem.scoping().get_resolved_references(id.symbol_id.get()?) {
            let AstKind::NewExpression(n) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(n.node_id.get()) else {
                return None;
            };
            if n.callee.span() != nodes.kind(r.node_id()).span()
                || m.object.span() != n.span
                || m.optional
                || calls.len() >= 128
            {
                return None;
            }
            let method = members.get(m.property.name.as_str())?.as_ref()?;
            calls.push((*method, invocation(sem, m.node_id.get())?));
        }
        if calls.is_empty() {
            return None;
        }
        for (i, (_, &node)) in receivers
            .range(class.span.start..class.span.end)
            .enumerate()
        {
            if i >= 512 || !matches!(nodes.kind(node), AstKind::ThisExpression(_)) {
                return None;
            }
            let mut parents = nodes.ancestor_kinds(node).take(48);
            let AstKind::StaticMemberExpression(m) = parents.next()? else {
                return None;
            };
            if m.optional || m.object.span() != nodes.kind(node).span() {
                return None;
            }
            let AstKind::Function(_) = parents.find(|p| {
                matches!(
                    p,
                    AstKind::Function(_) | AstKind::Class(_) | AstKind::ArrowFunctionExpression(_)
                )
            })?
            else {
                return None;
            };
            if !matches!(parents.next()?, AstKind::MethodDefinition(_))
                || !matches!(parents.next()?,AstKind::ClassBody(body) if body.span==class.body.span)
            {
                return None;
            }
            let parent = nodes.parent_kind(m.node_id.get());
            if let Some(method) = members.get(m.property.name.as_str())? {
                calls.push((*method, invocation(sem, m.node_id.get())?));
            } else if !super::heap::read_only(parent, m.span)
                && !matches!(parent,AstKind::NewExpression(n) if n.callee.span()!=m.span)
                && !matches!(
                    parent,
                    AstKind::StaticMemberExpression(_)
                        | AstKind::ComputedMemberExpression(_)
                        | AstKind::UpdateExpression(_)
                )
                && !matches!(parent,AstKind::AssignmentExpression(a) if a.left.span()==m.span)
            {
                return None;
            }
        }
        self.method_facts(sem, members.into_values().flatten(), &calls)
    }

    fn method_facts<'a>(
        &mut self,
        sem: &Semantic<'a>,
        members: impl Iterator<Item = &'a oxc_ast::ast::MethodDefinition<'a>>,
        calls: &[(&oxc_ast::ast::MethodDefinition<'_>, &CallExpression<'_>)],
    ) -> Option<()> {
        for (method, call) in calls {
            self.defs
                .closed
                .targets
                .insert(bytes(call.span), method.span.start);
        }
        for method in members {
            let f = &method.value;
            if !f.generator && !f.r#async {
                let mut exits = vec![];
                if lower::block(sem, &f.body.as_ref()?.statements, &mut exits, 0, &mut 128)
                    == Some(true)
                    && !exits.is_empty()
                {
                    self.defs
                        .closed
                        .results
                        .insert(method.span.start, (bytes(method.span), exits));
                }
            }
            let sites = calls
                .iter()
                .filter(|(m, _)| m.span == method.span)
                .map(|(_, c)| *c)
                .collect::<Vec<_>>();
            if sites.is_empty()
                || sites.len() > 16
                || sites
                    .iter()
                    .any(|c| c.arguments.iter().any(|a| a.as_expression().is_none()))
            {
                continue;
            }
            for (i, p) in f.params.items.iter().take(16).enumerate() {
                if let BindingPattern::BindingIdentifier(id) = &p.pattern
                    && p.initializer.is_none()
                    && let Some(slot) = stable(sem.scoping(), id)
                {
                    self.defs.closed.parameters.insert(slot);
                    self.defs.inputs.insert(
                        slot,
                        sites
                            .iter()
                            .map(|c| {
                                (
                                    bytes(c.span),
                                    c.arguments
                                        .get(i)
                                        .and_then(|a| a.as_expression())
                                        .map_or(Term::Value("undefined"), |e| Term::lower(sem, e)),
                                )
                            })
                            .collect(),
                    );
                }
            }
        }
        Some(())
    }
}

impl Closed {
    pub(super) fn local(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<()> {
        let nodes = sem.nodes();
        let AstKind::VariableDeclaration(v) = nodes.parent_kind(d.node_id.get()) else {
            return None;
        };
        if v.kind != VariableDeclarationKind::Let
            || !matches!(
                nodes.parent_kind(v.node_id.get()),
                AstKind::FunctionBody(_) | AstKind::BlockStatement(_) | AstKind::Program(_)
            )
        {
            return None;
        }
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let symbol = id.symbol_id.get()?;
        if !sem.scoping().symbol_redeclarations(symbol).is_empty() {
            return None;
        }
        let mut writes = vec![];
        for r in sem
            .scoping()
            .get_resolved_references(symbol)
            .filter(|r| r.is_write())
        {
            let AstKind::AssignmentExpression(a) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if writes.len() >= 16
                || a.operator.as_str() != "="
                || a.left.span() != nodes.kind(r.node_id()).span()
            {
                return None;
            }
            writes.push((bytes(a.span), Term::lower(sem, &a.right)));
        }
        if !writes.is_empty() {
            writes.push((bytes(d.span), Term::lower(sem, d.init.as_ref()?)));
            self.locals.insert(id.span.start, writes);
        }
        Some(())
    }
}
