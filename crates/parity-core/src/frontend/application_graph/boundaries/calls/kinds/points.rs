use super::{
    AstKind, BTreeMap, BindingIdentifier, BindingPattern, Evaluation, Frame, GetSpan, Kind, Range,
    Semantic, Term, UNKNOWN, VariableDeclarationKind, bytes, callbacks::actuals, heap,
    origins::Caller, read, stable,
};
use oxc_ast::ast::FormalParameters;

#[derive(Default)]
pub(super) struct Points {
    arguments: BTreeMap<Range, Vec<Term>>,
    edges: BTreeMap<u32, Vec<Edge>>,
    pub(super) params: BTreeMap<u32, Vec<Option<u32>>>,
}

enum Edge {
    Alias(Range, u32),
    Send(Range, u32, usize),
    Write(Range, String, Term),
}

impl Points {
    pub(super) fn signature(&mut self, sem: &Semantic<'_>, id: u32, p: &FormalParameters<'_>) {
        if p.rest.is_some() || p.items.is_empty() {
            return;
        }
        let mut slots = Vec::with_capacity(p.items.len());
        for param in &p.items {
            let BindingPattern::BindingIdentifier(binding) = &param.pattern else {
                return;
            };
            let Some(slot) = stable(sem.scoping(), binding) else {
                return;
            };
            if param.initializer.is_some() {
                return;
            }
            slots.push(Some(slot));
        }
        self.params.insert(id, slots);
    }

    pub(super) fn collect(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        slot: u32,
    ) -> Option<()> {
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let mut edges = vec![];
        for (i, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 32 || r.is_write() {
                return None;
            }
            let at = nodes.kind(r.node_id()).span();
            match nodes.parent_kind(r.node_id()) {
                AstKind::VariableDeclarator(d)
                    if d.init.as_ref()?.span() == at
                        && matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) =>
                {
                    let BindingPattern::BindingIdentifier(alias) = &d.id else {
                        return None;
                    };
                    edges.push(Edge::Alias(bytes(d.span), stable(scope, alias)?));
                }
                AstKind::CallExpression(c) => {
                    let index = c.arguments.iter().position(|a| a.span() == at)?;
                    let target = read(scope, &c.callee)?;
                    let span = bytes(c.span);
                    if let std::collections::btree_map::Entry::Vacant(entry) =
                        self.arguments.entry(span)
                    {
                        entry.insert(actuals(sem, c)?);
                    }
                    edges.push(Edge::Send(span, target, index));
                }
                AstKind::StaticMemberExpression(m) if !m.optional && m.object.span() == at => {
                    let parent = nodes.parent_kind(m.node_id.get());
                    if let AstKind::AssignmentExpression(a) = parent
                        && a.left.span() == m.span
                        && a.operator.as_str() == "="
                    {
                        edges.push(Edge::Write(
                            bytes(a.span),
                            m.property.name.to_string(),
                            Term::lower(sem, &a.right),
                        ));
                    } else if !heap::read_only(parent, m.span) {
                        return None;
                    }
                }
                _ => return None,
            }
        }
        self.edges.insert(slot, edges);
        Some(())
    }
}

struct Cell<'a> {
    fields: &'a super::props::Config,
    key: &'a str,
    expected: Kind,
}

impl Evaluation<'_> {
    pub(super) fn shared_field(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        depth: u8,
    ) -> Result<Kind, String> {
        let module = &self.sites.modules[path];
        let d = &module.defs;
        if depth >= 12
            || !module.profile.is_some_and(|p| {
                p.policy.closed_calls && p.policy.immutable_data && p.standard_globals
            })
            || !super::props::ordinary(key)
        {
            return Ok(UNKNOWN);
        }
        let mut root = slot;
        for _ in 0..8 {
            let Some(&(at, next)) = d.flow.aliases.get(&root) else {
                break;
            };
            if !self.record(path, at, "binding")? {
                return Ok(UNKNOWN);
            }
            root = next;
        }
        let Some((at, Term::FreshRecord(alloc, fields))) = d.constants.get(&root) else {
            return Ok(UNKNOWN);
        };
        let Some((prop, value)) = fields.get(key) else {
            return Ok(UNKNOWN);
        };
        if !d.points.edges.contains_key(&root)
            || !self.record(path, *at, "binding")?
            || !self.record(path, *alloc, "allocation")?
            || !self.record(path, *prop, "field")?
        {
            return Ok(UNKNOWN);
        }
        let frame = Frame::default();
        let expected = self.eval(path, value, &frame, depth + 1)?;
        let cell = Cell {
            fields,
            key,
            expected,
        };
        if expected == UNKNOWN || !self.preserves_cell(path, root, &cell, &frame, depth + 1)? {
            return Ok(UNKNOWN);
        }
        Ok(expected)
    }

    fn preserves_cell(
        &mut self,
        path: &str,
        slot: u32,
        cell: &Cell<'_>,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<bool, String> {
        if self.remaining == 0 || depth >= 16 {
            return Ok(false);
        }
        self.remaining -= 1;
        let m = &self.sites.modules[path];
        let Some(edges) = m.defs.points.edges.get(&slot) else {
            return Ok(false);
        };
        for edge in edges {
            *self.budget = self
                .budget
                .checked_sub(1)
                .ok_or("field transfer budget exceeded")?;
            match edge {
                Edge::Write(at, key, t) => {
                    if !super::props::ordinary(key)
                        || !cell.fields.contains_key(key)
                        || !self.record(path, *at, "field")?
                    {
                        return Ok(false);
                    }
                    if cell.key == key && self.eval(path, t, frame, depth + 1)? != cell.expected {
                        return Ok(false);
                    }
                }
                Edge::Alias(at, id) => {
                    if !self.record(path, *at, "binding")?
                        || !self.preserves_cell(path, *id, cell, frame, depth + 1)?
                    {
                        return Ok(false);
                    }
                }
                Edge::Send(at, target, index) => {
                    let args = &m.defs.points.arguments[at];
                    let Some((owner, function)) = self.callee(path, *target, depth)? else {
                        return Ok(false);
                    };
                    let provider = &self.sites.modules[owner];
                    let Some(params) = provider.defs.points.params.get(&function) else {
                        return Ok(false);
                    };
                    let Some(Some(id)) = params.get(*index) else {
                        return Ok(false);
                    };
                    let span = provider.functions[&function].0;
                    if provider
                        .effects
                        .arguments
                        .range(span[0]..span[1])
                        .next()
                        .is_some()
                        || !self.record(path, *at, "argument")?
                        || !self.record(owner, span, "argument")?
                    {
                        return Ok(false);
                    }
                    let child = Frame {
                        params,
                        caller: Some(Caller {
                            path,
                            function,
                            args,
                            parent: frame,
                        }),
                        ..Frame::default()
                    };
                    if !self.preserves_cell(owner, *id, cell, &child, depth + 1)? {
                        return Ok(false);
                    }
                }
            }
        }
        Ok(true)
    }
}
