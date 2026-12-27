use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Evaluation, Expression, Frame, GetSpan, Kind,
    Range, Semantic, Term, UNKNOWN, VariableDeclarationKind, bytes, heap, operations, stable,
    values::Values,
};
use oxc_ast::ast::{BindingIdentifier, CallExpression, VariableDeclarator};
use oxc_semantic::NodeId;
use oxc_span::Span;
use std::collections::BTreeSet;

mod order;

#[derive(Default)]
pub(super) struct Stores {
    roots: BTreeMap<u32, u32>,
    allocations: BTreeMap<u32, Allocation>,
}

struct Allocation {
    span: Range,
    kind: Kind,
    aliases: Vec<(u32, Range)>,
    cells: BTreeMap<String, Vec<Update>>,
    sparse: bool,
}

struct Update {
    span: Range,
    op: Kind,
    value: Term,
    index: Option<Term>,
}

impl Allocation {
    fn new(sem: &Semantic<'_>, init: &Expression<'_>) -> Option<Self> {
        let mut a = Self {
            span: bytes(init.span()),
            kind: "record",
            aliases: vec![],
            cells: BTreeMap::new(),
            sparse: false,
        };
        match init.without_parentheses() {
            Expression::ObjectExpression(o) if o.properties.len() <= 32 => {
                let map = crate::frontend::emitted_jsx::fields(o)?;
                if map.len() != o.properties.len() {
                    return None;
                }
                for (name, e) in map {
                    a.put(name, e.span(), "=", Term::lower(sem, e), None);
                }
            }
            Expression::ArrayExpression(items) if items.elements.len() <= 32 => {
                a.kind = "array";
                for elem in &items.elements {
                    let e = elem.as_expression()?;
                    a.put("value", e.span(), "=", Term::lower(sem, e), None);
                }
            }
            Expression::NewExpression(n) if n.arguments.is_empty() => {
                a.kind = match operations::unbound(sem, &n.callee)? {
                    "Map" => "map",
                    "Set" => "set",
                    _ => return None,
                };
            }
            _ => return None,
        }
        Some(a)
    }

    fn put(&mut self, key: &str, span: Span, op: Kind, value: Term, index: Option<Term>) {
        self.cells.entry(key.to_owned()).or_default().push(Update {
            span: bytes(span),
            op,
            value,
            index,
        });
    }

    fn call(
        &mut self,
        sem: &Semantic<'_>,
        call: &CallExpression<'_>,
        name: &str,
        traversal: bool,
    ) -> Option<()> {
        let args = call.arguments.as_slice();
        if call.optional || args.len() > 32 {
            return None;
        }
        match (self.kind, name) {
            ("map", "set") | ("set", "add") => {
                if !matches!(
                    sem.nodes().parent_kind(call.node_id.get()),
                    AstKind::ExpressionStatement(_)
                ) {
                    return None;
                }
                let keys: &[&str] = if self.kind == "set" {
                    &["value"]
                } else {
                    &["key", "value"]
                };
                if args.len() != keys.len() {
                    return None;
                }
                for (arg, &k) in args.iter().zip(keys) {
                    self.put(
                        k,
                        call.span,
                        "=",
                        Term::lower(sem, arg.as_expression()?),
                        None,
                    );
                }
            }
            ("array", "push" | "unshift") => {
                for arg in args {
                    self.put(
                        "value",
                        call.span,
                        "=",
                        Term::lower(sem, arg.as_expression()?),
                        None,
                    );
                }
            }
            ("map", "get")
            | ("map" | "set", "has" | "delete" | "clear")
            | (
                "array",
                "at" | "pop" | "shift" | "includes" | "indexOf" | "join" | "slice" | "toSorted"
                | "toReversed",
            )
            | ("array" | "map" | "set", "keys" | "values" | "entries") => {}
            ("array", _) | ("map" | "set", "forEach") if traversal => {}
            _ => return None,
        }
        Some(())
    }

    fn member(
        &mut self,
        sem: &Semantic<'_>,
        node: oxc_semantic::NodeId,
        name: &str,
        index: Option<&Expression<'_>>,
        traversals: &BTreeSet<Range>,
    ) -> Option<()> {
        let nodes = sem.nodes();
        let span = nodes.kind(node).span();
        let parent = nodes.parent_kind(node);
        if let AstKind::CallExpression(call) = parent
            && call.callee.span() == span
        {
            return self.call(sem, call, name, traversals.contains(&bytes(span)));
        }
        if self.kind == "array"
            && name == "length"
            && index.is_none()
            && matches!(parent,AstKind::AssignmentExpression(a) if a.left.span()==span && a.operator.as_str()=="=" && matches!(a.right.without_parentheses(),Expression::NumericLiteral(n) if n.value==0.0))
        {
            return Some(());
        }
        if self.kind == "record"
            && let AstKind::StaticMemberExpression(m) = parent
            && m.object.span() == span
            && !m.optional
            && matches!(m.property.name.as_str(), "push" | "unshift" | "join")
            && let AstKind::CallExpression(c) = nodes.parent_kind(m.node_id.get())
            && c.callee.span() == m.span
            && !c.optional
            && let Some(first) = self.cells.get(name)?.first()
            && matches!(first.value, Term::FreshArray(..))
        {
            return Some(());
        }
        if heap::read_only(parent, span) {
            return match (self.kind, name) {
                ("record", k) if self.cells.contains_key(k) => Some(()),
                ("array", "length" | "value") | ("map" | "set", "size") => Some(()),
                _ => None,
            };
        }
        if !((self.kind == "record" && self.cells.contains_key(name))
            || (self.kind == "array" && index.is_some()))
        {
            return None;
        }
        let (op, value) = match parent {
            AstKind::AssignmentExpression(a) if a.left.span() == span => {
                (a.operator.as_str(), Term::lower(sem, &a.right))
            }
            AstKind::UpdateExpression(u) if u.argument.span() == span => {
                ("numeric", Term::Value("number"))
            }
            _ => return None,
        };
        if self.kind == "array" {
            self.sparse = true;
            if op != "=" {
                return None;
            }
        }
        self.put(name, span, op, value, index.map(|e| Term::lower(sem, e)));
        Some(())
    }

    fn local<'a>(
        sem: &Semantic<'a>,
        d: &'a VariableDeclarator<'a>,
    ) -> Option<(&'a BindingIdentifier<'a>, Range)> {
        let AstKind::VariableDeclaration(v) = sem.nodes().parent_kind(d.node_id.get()) else {
            return None;
        };
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        (v.kind == VariableDeclarationKind::Const).then(|| (id.as_ref(), bytes(d.span)))
    }

    fn audit<'a>(
        &mut self,
        sem: &Semantic<'a>,
        d: &'a VariableDeclarator<'a>,
        flow: &heap::Flow<'a>,
        exports: &BTreeSet<u32>,
        traversals: &BTreeSet<Range>,
    ) -> Option<()> {
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let mut pending = vec![Self::local(sem, d)?];
        let mut budget = 64usize;
        let mut visited = BTreeSet::new();
        let mut members: Vec<NodeId> = vec![];
        while let Some((id, at)) = pending.pop() {
            let slot = stable(scope, id)?;
            if !visited.insert(slot) {
                continue;
            }
            if exports.contains(&slot) {
                return None;
            }
            self.aliases.push((slot, at));
            for r in scope.get_resolved_references(id.symbol_id.get()?) {
                budget = budget.checked_sub(1)?;
                let span = nodes.kind(r.node_id()).span();
                match nodes.parent_kind(r.node_id()) {
                    AstKind::SpreadElement(e)
                        if self.kind == "array"
                            && matches!(
                                nodes.parent_kind(e.node_id.get()),
                                AstKind::ArrayExpression(_)
                            ) => {}
                    AstKind::VariableDeclarator(alias) if alias.init.as_ref()?.span() == span => {
                        pending.push(Self::local(sem, alias)?);
                    }
                    AstKind::CallExpression(c) => {
                        let target = flow.transfers.get(&bytes(span))?;
                        pending.push((*target, bytes(c.span)));
                    }
                    AstKind::ForOfStatement(f)
                        if f.right.span() == span && self.kind != "record" => {}
                    AstKind::StaticMemberExpression(m)
                        if !m.optional && m.object.span() == span =>
                    {
                        members.push(m.node_id.get());
                        self.member(
                            sem,
                            m.node_id.get(),
                            m.property.name.as_str(),
                            None,
                            traversals,
                        )?;
                    }
                    AstKind::ComputedMemberExpression(m)
                        if !m.optional && m.object.span() == span =>
                    {
                        let (key, index) = if self.kind == "array" {
                            ("value".to_owned(), Some(&m.expression))
                        } else {
                            (heap::key(&m.expression)?, None)
                        };
                        members.push(m.node_id.get());
                        self.member(sem, m.node_id.get(), &key, index, traversals)?;
                    }
                    _ => return None,
                }
            }
        }
        if self.kind == "record" && self.cells.values().any(|updates| updates.len() > 1) {
            self.reaching(sem, d, &members);
        }
        Some(())
    }
}

impl Bindings {
    pub(super) fn stores<'a>(&mut self, sem: &Semantic<'a>, flow: &heap::Flow<'a>) {
        for node in sem.nodes().iter() {
            if let AstKind::VariableDeclarator(d) = node.kind()
                && let Some(init) = &d.init
                && let Some(mut a) = Allocation::new(sem, init)
                && a.audit(
                    sem,
                    d,
                    flow,
                    &self.effects.exports,
                    &self.defs.flow.traversals,
                )
                .is_some()
            {
                let root = a.aliases[0].0;
                for &(id, _) in &a.aliases {
                    self.defs.stores.roots.insert(id, root);
                }
                self.defs.stores.allocations.insert(root, a);
            }
        }
    }
}

pub(super) struct Hypothesis {
    path: String,
    root: u32,
    key: String,
    values: Values,
}

impl Evaluation<'_> {
    pub(super) fn stored(
        &mut self,
        path: &str,
        slot: u32,
        kind: Kind,
        key: &str,
        depth: u8,
    ) -> Result<Option<Values>, String> {
        let stores = &self.sites.modules[path].defs.stores;
        let Some(&root) = stores.roots.get(&slot) else {
            return Ok(None);
        };
        let a = &stores.allocations[&root];
        if (a.kind != kind && !(a.kind == "array" && kind == "dense" && !a.sparse))
            || depth >= 24
            || self.remaining == 0
        {
            return Ok(None);
        }
        if let Some(h) = self
            .heap
            .iter()
            .find(|h| h.root == root && h.path == path && h.key == key)
        {
            return Ok(Some(h.values));
        }
        let Some(updates) = a.cells.get(key) else {
            return Ok(None);
        };
        self.remaining -= 1;
        if !self.record(path, a.span, "allocation")?
            || kind != "record" && !self.record(path, a.span, "collection")?
            || matches!(kind, "map" | "set") && !self.record(path, a.span, "global")?
        {
            return Ok(Some(Values::Top));
        }
        for &(_, at) in &a.aliases {
            if !self.record(path, at, "binding")? {
                return Ok(Some(Values::Top));
            }
        }
        self.heap.push(Hypothesis {
            path: path.to_owned(),
            root,
            key: key.to_owned(),
            values: Values::BOTTOM,
        });
        let result = self.fix_store(path, updates, depth + 1);
        self.heap.pop();
        result.map(Some)
    }

    fn fix_store(&mut self, path: &str, updates: &[Update], depth: u8) -> Result<Values, String> {
        let mut prior = Values::BOTTOM;
        for _ in 0..7 {
            let mut next = prior;
            for update in updates {
                if !self.record(path, update.span, "field")? {
                    return Ok(Values::Top);
                }
                if let Some(index) = &update.index
                    && self.eval(path, index, &Frame::default(), depth)? != "number"
                {
                    return Ok(Values::Top);
                }
                let rhs = self.values(path, &update.value, &Frame::default(), depth)?;
                let value = match update.op {
                    "=" | "??=" | "&&=" | "||=" => rhs,
                    "numeric" => prior.apply("numeric", rhs),
                    op => prior.apply(op.trim_end_matches('='), rhs),
                };
                next = next.join(value);
                if next == Values::Top {
                    return Ok(next);
                }
            }
            if next == prior {
                return Ok(next);
            }
            prior = next;
            let Some(h) = self.heap.last_mut() else {
                return Ok(Values::Top);
            };
            h.values = prior;
        }
        Ok(Values::Top)
    }

    pub(super) fn stored_kind(
        &mut self,
        path: &str,
        slot: u32,
        kind: Kind,
        key: &str,
        depth: u8,
    ) -> Result<Kind, String> {
        Ok(self
            .stored(path, slot, kind, key, depth)?
            .and_then(|v| v.domain().only())
            .unwrap_or(UNKNOWN))
    }
}
