use super::{
    AstKind, BindingPattern, Bindings, Evaluation, GetSpan, Index, Kind, Semantic, Sites, Term,
    VariableDeclarationKind, bytes, stable,
};
use std::collections::BTreeMap;

#[derive(Default)]
pub(super) struct Tables {
    readers: BTreeMap<u32, Vec<u32>>,
    pub(super) consumers: BTreeMap<u32, Vec<(String, u32)>>,
}

impl Bindings {
    pub(super) fn table_uses(&mut self, sem: &Semantic<'_>) {
        let scope = sem.scoping();
        for symbol in scope.symbol_ids() {
            let id = scope.symbol_span(symbol).start;
            if (self.imports.contains_key(&id)
                || matches!(
                    self.defs.constants.get(&id),
                    Some((_, Term::FreshArray(..)))
                ))
                && let Some(readers) = self.table_readers(sem, symbol)
            {
                self.defs.tables.readers.insert(id, readers);
            }
        }
    }

    fn table_readers(
        &self,
        sem: &Semantic<'_>,
        symbol: oxc_syntax::symbol::SymbolId,
    ) -> Option<Vec<u32>> {
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let mut uses = vec![];
        for (count, r) in scope.get_resolved_references(symbol).enumerate() {
            if count >= 32 || r.is_write() {
                return None;
            }
            let at = nodes.kind(r.node_id()).span();
            let binding = match nodes.parent_kind(r.node_id()) {
                AstKind::ComputedMemberExpression(m)
                    if !m.optional
                        && m.object.span() == at
                        && super::heap::key(&m.expression)?.parse::<u8>().is_ok() =>
                {
                    let AstKind::VariableDeclarator(d) = nodes.parent_kind(m.node_id.get()) else {
                        return None;
                    };
                    if d.init.as_ref()?.span() != m.span
                        || !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
                    {
                        return None;
                    }
                    &d.id
                }
                AstKind::StaticMemberExpression(m)
                    if m.object.span() == at
                        && m.property.name == "map"
                        && self.defs.flow.traversals.contains(&bytes(m.span)) =>
                {
                    let AstKind::CallExpression(c) = nodes.parent_kind(m.node_id.get()) else {
                        return None;
                    };
                    let [arg] = c.arguments.as_slice() else {
                        return None;
                    };
                    let params = super::super::dispatch::callback::callback_params(
                        sem,
                        arg.as_expression()?,
                    )?;
                    let first = params.items.first()?;
                    if first.initializer.is_some() {
                        return None;
                    }
                    &first.pattern
                }
                _ => return None,
            };
            let BindingPattern::BindingIdentifier(alias) = binding else {
                return None;
            };
            let slot = stable(scope, alias)?;
            if !self.defs.flow.loans.contains_key(&slot) {
                return None;
            }
            uses.push(slot);
        }
        Some(uses)
    }
}

impl Sites {
    pub(super) fn link_tables(&mut self, index: &Index, budget: &mut usize) -> Result<(), String> {
        let mut groups = BTreeMap::new();
        for (path, module) in &self.modules {
            for &slot in &module.defs.flow.linked {
                if module.defs.lookups.tables.contains_key(&slot) {
                    groups.insert((path.as_str(), slot), Vec::new());
                    continue;
                }
                if let Some(readers) = module.defs.tables.readers.get(&slot) {
                    groups.insert(
                        (path.as_str(), slot),
                        readers
                            .iter()
                            .map(|id| (path.clone(), *id))
                            .collect::<Vec<_>>(),
                    );
                }
            }
        }
        if groups.is_empty() {
            return Ok(());
        }
        for (path, module) in &self.modules {
            for &id in module.imports.keys() {
                if let Some(target) = self.locate(path, id, index, budget)?
                    && let Some(group) = groups.get_mut(&target)
                {
                    if let Some(readers) = module.defs.tables.readers.get(&id)
                        && group.len() + readers.len() <= 32
                    {
                        group.extend(readers.iter().map(|s| (path.clone(), *s)));
                    } else {
                        groups.remove(&target);
                    }
                }
            }
        }
        let approved = groups
            .into_iter()
            .map(|((p, id), v)| (p.to_owned(), id, v))
            .collect::<Vec<_>>();
        for (path, id, uses) in approved {
            self.modules
                .get_mut(&path)
                .ok_or("missing table owner")?
                .defs
                .tables
                .consumers
                .insert(id, uses);
        }
        Ok(())
    }
}

impl Evaluation<'_> {
    pub(super) fn table_field(
        &mut self,
        path: &str,
        id: u32,
        key: &str,
        depth: u8,
    ) -> Result<Option<Kind>, String> {
        let module = &self.sites.modules[path];
        if depth >= 20 || !super::props::ordinary(key) {
            return Ok(None);
        }
        let Some((at, source)) = module.defs.constants.get(&id) else {
            return Ok(None);
        };
        let (array, offset) = match source {
            Term::Read(slot, index)
                if index.parse::<u8>().is_ok_and(|n| n.to_string() == *index) =>
            {
                (*slot, index.parse::<usize>().ok())
            }
            Term::Iterated(it) => {
                let Some((_, array)) = it.row() else {
                    return Ok(None);
                };
                (array, None)
            }
            _ => return Ok(None),
        };
        let Some((owner, slot)) = self.sites.locate(path, array, self.index, self.budget)? else {
            return Ok(None);
        };
        let data = &self.sites.modules[owner].defs;
        if data.lookups.tables.contains_key(&slot) {
            return Ok(None);
        }
        let Some(consumers) = data.tables.consumers.get(&slot) else {
            return Ok(None);
        };
        if !consumers.iter().any(|(p, s)| p == path && *s == id) {
            return Ok(None);
        }
        let Some((_, Term::FreshArray(literal, items))) = data.constants.get(&slot) else {
            return Ok(None);
        };
        if items.is_empty() || offset.is_some_and(|i| i >= items.len()) {
            return Ok(None);
        }
        for (reader, s) in consumers {
            if !self.read_only_loan(reader, *s, depth + 1)? {
                return Ok(None);
            }
        }
        if !self.record(owner, *literal, "immutable_data")?
            || !self.record(path, *at, "collection")?
        {
            return Ok(None);
        }
        let mut result = None;
        for item in items {
            let Term::FreshRecord(_, fields) = item else {
                return Ok(None);
            };
            let Some((_, field)) = fields.get(key) else {
                return Ok(None);
            };
            let k = match field {
                Term::Text(_) => "string",
                Term::Value(k @ ("string" | "number" | "boolean" | "bigint")) => *k,
                Term::Global(span, "string")
                    if self.sites.modules[owner]
                        .profile
                        .is_some_and(|p| p.standard_globals)
                        && self.record(owner, *span, "global")? =>
                {
                    "string"
                }
                _ => return Ok(None),
            };
            if result.is_some_and(|prior| prior != k) {
                return Ok(None);
            }
            result = Some(k);
        }
        Ok(result)
    }
}
