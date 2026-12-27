use super::{
    BindingPattern, Bindings, Evaluation, Expression, GetSpan, Kind, Range, Semantic, Term, bytes,
    read, stable,
};
use crate::frontend::emitted_jsx::fields;
use oxc_ast::{AstKind, ast::VariableDeclarationKind};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub(super) struct Rows {
    arrays: BTreeMap<u32, (Range, BTreeMap<String, Kind>)>,
    selected: BTreeMap<u32, (Range, u32)>,
    tuples: BTreeSet<u32>,
    pub(super) keys: BTreeMap<u32, BTreeSet<String>>,
    elements: BTreeMap<u32, (Range, Kind)>,
    pub(super) written: BTreeSet<u32>,
    pub(super) escaped: BTreeSet<u32>,
}

fn row(sem: &Semantic<'_>, e: &Expression<'_>) -> Option<BTreeMap<String, Kind>> {
    let mut result = BTreeMap::new();
    let mut add = |key: String, value: &Expression<'_>| {
        if let Some(kind) = super::state::known_kind(sem, value) {
            result.insert(key, kind);
        }
    };
    match e.without_parentheses() {
        Expression::ObjectExpression(obj) if obj.properties.len() <= 64 => {
            let map = fields(obj)?;
            if map.len() != obj.properties.len() {
                return None;
            }
            for (key, value) in map {
                add(key.to_owned(), value);
            }
        }
        Expression::ArrayExpression(a) if a.elements.len() <= 64 => {
            for (i, item) in a.elements.iter().enumerate() {
                add(i.to_string(), item.as_expression()?);
            }
        }
        _ => return None,
    }
    Some(result)
}

fn literal_kind(e: &Expression<'_>) -> Option<Kind> {
    match e.without_parentheses() {
        Expression::ArrayExpression(_) => Some("array"),
        Expression::ObjectExpression(_) => Some("record"),
        _ => None,
    }
}

impl Rows {
    fn collect(&mut self, sem: &Semantic<'_>, slot: u32, e: &Expression<'_>) -> Option<()> {
        match e.without_parentheses() {
            Expression::ArrayExpression(a) if (1..=128).contains(&a.elements.len()) => {
                if a.elements.len() <= 64
                    && let Some(keys) = a
                        .elements
                        .iter()
                        .map(|v| {
                            let Expression::StringLiteral(l) =
                                v.as_expression()?.without_parentheses()
                            else {
                                return None;
                            };
                            Some(l.value.as_str().filter(|s| s.len() <= 128)?.to_owned())
                        })
                        .collect::<Option<_>>()
                {
                    self.keys.insert(slot, keys);
                }
                if let Some(kind) = super::super::dispatch::closed::literal_element(sem, e) {
                    self.elements.insert(slot, (bytes(a.span), kind));
                }
                if let Some(kind) = a.elements.first()?.as_expression().and_then(literal_kind)
                    && a.elements
                        .iter()
                        .all(|item| item.as_expression().and_then(literal_kind) == Some(kind))
                {
                    self.elements.insert(slot, (bytes(a.span), kind));
                }
                let mut items = a.elements.iter();
                let mut common = row(sem, items.next()?.as_expression()?)?;
                for item in items {
                    let next = row(sem, item.as_expression()?)?;
                    common.retain(|k, t| next.get(k) == Some(t));
                    if common.is_empty() {
                        return None;
                    }
                }
                if a.elements.iter().all(|el| {
                    el.as_expression().is_some_and(|e| {
                        matches!(e.without_parentheses(), Expression::ArrayExpression(_))
                    })
                }) {
                    self.tuples.insert(slot);
                }
                self.arrays.insert(slot, (bytes(a.span), common));
            }
            Expression::CallExpression(c) if !c.optional => {
                let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
                    return None;
                };
                if !m.optional
                    && super::operations::unbound(sem, &m.object) == Some("Object")
                    && matches!(
                        m.property.name.as_str(),
                        "keys" | "entries" | "getOwnPropertyNames"
                    )
                    && let [arg] = c.arguments.as_slice()
                    && arg.as_expression().is_some()
                {
                    self.elements.insert(
                        slot,
                        (
                            bytes(c.span),
                            if m.property.name == "entries" {
                                "array"
                            } else {
                                "string"
                            },
                        ),
                    );
                    return Some(());
                }
                if m.optional || !matches!(m.property.name.as_str(), "find" | "findLast" | "at") {
                    return None;
                }
                self.selected
                    .insert(slot, (bytes(c.span), read(sem.scoping(), &m.object)?));
            }
            _ => return None,
        }
        Some(())
    }

    fn write(
        &mut self,
        sem: &Semantic<'_>,
        node: oxc_semantic::NodeId,
        object: &Expression<'_>,
        member: Option<&str>,
        traversals: &BTreeSet<Range>,
    ) {
        let node = super::heap::access(sem, node);
        let span = sem.nodes().kind(node).span();
        let mutated = match sem.nodes().parent_kind(node) {
            AstKind::AssignmentExpression(a) => a.left.span() == span,
            AstKind::ForOfStatement(f) => f.left.span() == span,
            AstKind::ForInStatement(f) => f.left.span() == span,
            AstKind::AssignmentTargetWithDefault(_)
            | AstKind::AssignmentTargetRest(_)
            | AstKind::UpdateExpression(_)
            | AstKind::ArrayAssignmentTarget(_)
            | AstKind::AssignmentTargetPropertyProperty(_)
            | AstKind::TaggedTemplateExpression(_)
            | AstKind::ParenthesizedExpression(_) => true,
            AstKind::UnaryExpression(u) => u.operator.as_str() == "delete",
            AstKind::CallExpression(c) => {
                c.callee.span() == span
                    && !member.is_some_and(|name| {
                        traversals.contains(&bytes(span))
                            || matches!(
                                name,
                                "at" | "entries" | "slice" | "includes" | "join" | "indexOf"
                            )
                    })
            }
            _ => false,
        };
        if !mutated {
            return;
        }
        let mut root = object.without_parentheses();
        loop {
            root = match root {
                Expression::StaticMemberExpression(m) => m.object.without_parentheses(),
                Expression::ComputedMemberExpression(m) => m.object.without_parentheses(),
                _ => break,
            };
        }
        if let Some(slot) = read(sem.scoping(), root) {
            self.written.insert(slot);
        }
    }
}

impl Bindings {
    pub(super) fn rows(&mut self, sem: &Semantic<'_>) {
        let rows = &mut self.defs.rows;
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::VariableDeclarator(d) if matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) => {
                    if let BindingPattern::BindingIdentifier(id) = &d.id
                        && let Some(slot) = stable(sem.scoping(), id)
                        && let Some(init) = &d.init
                    {
                        rows.collect(sem, slot, init);
                    }
                }
                AstKind::IdentifierReference(id) => {
                    let direct = match sem.nodes().parent_kind(node.id()) {
                        AstKind::StaticMemberExpression(m) => m.object.span() == id.span,
                        AstKind::ComputedMemberExpression(m) => m.object.span() == id.span,
                        AstKind::ForOfStatement(s) => s.right.span() == id.span,
                        _ => false,
                    };
                    if direct
                        && let Some(sym) = id
                            .reference_id
                            .get()
                            .and_then(|r| sem.scoping().get_reference(r).symbol_id())
                    {
                        let member = sem.nodes().parent_node(node.id());
                        if matches!(sem.nodes().parent_kind(member.id()),AstKind::CallExpression(c) if c.callee.span()==member.kind().span())
                            || matches!(
                                sem.nodes().parent_kind(member.id()),
                                AstKind::TaggedTemplateExpression(_)
                                    | AstKind::ParenthesizedExpression(_)
                            )
                        {
                            self.defs
                                .flow
                                .receivers
                                .entry(sem.scoping().symbol_span(sym).start)
                                .or_default()
                                .insert(bytes(member.kind().span()));
                        }
                    }
                    if !direct
                        && let Some(sym) = id
                            .reference_id
                            .get()
                            .and_then(|r| sem.scoping().get_reference(r).symbol_id())
                    {
                        rows.escaped.insert(sem.scoping().symbol_span(sym).start);
                    }
                }
                AstKind::StaticMemberExpression(m) => {
                    rows.write(
                        sem,
                        node.id(),
                        &m.object,
                        Some(m.property.name.as_str()),
                        &self.defs.flow.traversals,
                    );
                }
                AstKind::ComputedMemberExpression(m) => {
                    rows.write(sem, node.id(), &m.object, None, &self.defs.flow.traversals);
                }
                _ => (),
            }
        }
        self.defs.propagate_writes();
    }
}

impl Evaluation<'_> {
    pub(super) fn row_element(&mut self, path: &str, array: u32) -> Result<Option<Kind>, String> {
        let module = &self.sites.modules[path];
        if !module.profile.is_some_and(|p| {
            p.policy.immutable_data && p.standard_globals && p.standard_collections
        }) || module.defs.rows.written.contains(&array)
            || module.defs.rows.escaped.contains(&array)
        {
            return Ok(None);
        }
        let (owner, slot) = if module.imports.contains_key(&array) {
            let Some(pair) = self.sites.locate(path, array, self.index, self.budget)? else {
                return Ok(None);
            };
            pair
        } else {
            (path, array)
        };
        let rows = &self.sites.modules[owner].defs.rows;
        if !rows.written.contains(&slot)
            && !rows.escaped.contains(&slot)
            && let Some(&(span, kind)) = rows.elements.get(&slot)
            && self.record(owner, span, "immutable_data")?
            && self.record(owner, span, "global")?
        {
            return Ok(Some(kind));
        }
        Ok(None)
    }

    pub(super) fn row_field(
        &mut self,
        path: &str,
        id: u32,
        key: &str,
    ) -> Result<Option<Kind>, String> {
        let module = &self.sites.modules[path];
        let defs = &module.defs;
        if defs.rows.written.contains(&id) {
            return Ok(None);
        }
        let source = defs.rows.selected.get(&id).copied().or_else(|| {
            let (_, Term::Iterated(iteration)) = defs.constants.get(&id)? else {
                return None;
            };
            iteration.row()
        });
        let Some((span, array)) = source else {
            return Ok(None);
        };
        self.row_column(path, span, array, key, false)
    }

    pub(super) fn row_column(
        &mut self,
        path: &str,
        span: Range,
        array: u32,
        key: &str,
        tuple: bool,
    ) -> Result<Option<Kind>, String> {
        let module = &self.sites.modules[path];
        if !module
            .profile
            .is_some_and(|p| p.standard_collections && p.policy.immutable_data)
            || module.defs.rows.written.contains(&array)
        {
            return Ok(None);
        }
        let (owner, slot) = if module.imports.contains_key(&array) {
            let Some(found) = self.sites.locate(path, array, self.index, self.budget)? else {
                return Ok(None);
            };
            found
        } else {
            (path, array)
        };
        let rows = &self.sites.modules[owner].defs.rows;
        if (!tuple || rows.tuples.contains(&slot))
            && !rows.written.contains(&slot)
            && let Some((literal, fields)) = rows.arrays.get(&slot)
            && let Some(kind) = fields.get(key)
            && self.record(path, span, "collection")?
            && self.record(owner, *literal, "immutable_data")?
        {
            return Ok(Some(*kind));
        }
        Ok(None)
    }
}

impl Evaluation<'_> {
    pub(super) fn index_element(
        &mut self,
        path: &str,
        slot: u32,
        frame: &super::Frame<'_>,
        depth: u8,
    ) -> Result<Option<Kind>, String> {
        if let Some(kind) = self.row_element(path, slot)? {
            return Ok(Some(kind));
        }
        let m = &self.sites.modules[path];
        if !m
            .profile
            .is_some_and(|p| p.standard_collections && p.standard_globals)
        {
            return Ok(None);
        }
        if let Some((span, element)) = m.defs.flow.typed.get(&slot)
            && self.record(path, *span, "global")?
        {
            return Ok(Some(*element));
        }
        let element =
            self.follow_binding(path, slot, &[super::origins::Part::Each], frame, depth + 1)?;
        if element == super::UNKNOWN && m.profile.is_some_and(|p| p.policy.immutable_data) {
            let k = self.follow_binding(
                path,
                slot,
                &[super::origins::Part::Numeric],
                frame,
                depth + 1,
            )?;
            return Ok((k != super::UNKNOWN).then_some(k));
        }
        Ok((element != super::UNKNOWN).then_some(element))
    }
}

fn owner(t: &Term) -> Option<u32> {
    match t {
        Term::Reference(slot)
        | Term::Local(slot, _)
        | Term::MemberOf(_, slot, _)
        | Term::Read(slot, _)
        | Term::Index(_, slot, _) => Some(*slot),
        Term::Selected(tag, _) | Term::Tagged(tag) => Some(tag.slot),
        Term::Projection(v, _) | Term::Metadata(_, v, _) => owner(v),
        Term::Iterated(it) => it.row().map(|(_, s)| s),
        Term::Column(_, slot, ..) => *slot,
        Term::Method(m)
            if matches!(
                m.name.as_str(),
                "find" | "findLast" | "at" | "filter" | "slice" | "toReversed" | "toSorted"
            ) =>
        {
            owner(&m.receiver)
        }
        _ => None,
    }
}

impl super::Definitions {
    fn propagate_writes(&mut self) {
        let mut pending: Vec<_> = self.rows.written.iter().copied().collect();
        while let Some(id) = pending.pop() {
            let source = self.constants.get(&id).map(|(_, term)| term).or_else(|| {
                self.flow
                    .destructured
                    .get(&id)
                    .and_then(|(_, src, _)| self.flow.initializers.get(src))
            });
            if let Some(root) = source.and_then(owner)
                && self.rows.written.insert(root)
            {
                pending.push(root);
            }
        }
    }
}
