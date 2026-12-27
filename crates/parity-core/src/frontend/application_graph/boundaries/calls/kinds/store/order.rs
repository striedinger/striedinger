use super::{
    Allocation, AstKind, BTreeMap, BTreeSet, GetSpan, NodeId, Semantic, VariableDeclarator, heap,
};

#[derive(Default)]
struct History {
    reads: Vec<u32>,
    writes: BTreeMap<u32, u32>,
}

fn history(
    sem: &Semantic<'_>,
    block: NodeId,
    members: &[NodeId],
) -> Option<BTreeMap<String, History>> {
    let nodes = sem.nodes();
    let mut fields = BTreeMap::<String, History>::new();
    for &node in members {
        let key = match nodes.kind(node) {
            AstKind::StaticMemberExpression(m) => m.property.name.to_string(),
            AstKind::ComputedMemberExpression(m) => heap::key(&m.expression)?,
            _ => return None,
        };
        let field = fields.entry(key).or_default();
        let span = nodes.kind(node).span();
        if let AstKind::AssignmentExpression(a) = nodes.parent_kind(node)
            && a.left.span() == span
        {
            let AstKind::ExpressionStatement(s) = nodes.parent_kind(a.node_id.get()) else {
                return None;
            };
            if nodes.parent_id(s.node_id.get()) != block || a.operator.as_str() != "=" {
                return None;
            }
            field.writes.insert(a.span.end, span.start);
        } else {
            if !heap::read_only(nodes.parent_kind(node), span) {
                return None;
            }
            let owner = nodes.ancestors(node).find(|p| {
                matches!(
                    p.kind(),
                    AstKind::FunctionBody(_)
                        | AstKind::Program(_)
                        | AstKind::BlockStatement(_)
                        | AstKind::Class(_)
                        | AstKind::Function(_)
                        | AstKind::ArrowFunctionExpression(_)
                )
            })?;
            if owner.id() != block {
                return None;
            }
            field.reads.push(span.start);
        }
    }
    Some(fields)
}

impl Allocation {
    pub(super) fn reaching(
        &mut self,
        sem: &Semantic<'_>,
        d: &VariableDeclarator<'_>,
        members: &[NodeId],
    ) -> Option<()> {
        let nodes = sem.nodes();
        let block = nodes.parent_id(nodes.parent_id(d.node_id.get()));
        if !matches!(
            nodes.kind(block),
            AstKind::Program(_) | AstKind::FunctionBody(_) | AstKind::BlockStatement(_)
        ) {
            return None;
        }
        for (key, field) in history(sem, block, members)? {
            let updates = self.cells.get_mut(&key)?;
            if field.writes.len() + 1 != updates.len() || field.reads.is_empty() {
                continue;
            }
            let initial = updates.first()?.span[0];
            let mut live = BTreeSet::new();
            for read in field.reads {
                let source = field.writes.range(..=read).next_back();
                live.insert(source.map_or(initial, |(_, &start)| start));
            }
            updates.retain(|update| live.contains(&update.span[0]));
        }
        Some(())
    }
}
