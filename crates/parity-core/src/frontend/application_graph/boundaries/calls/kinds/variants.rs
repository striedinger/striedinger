use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Evaluation, Expression, Frame, GetSpan, Kind,
    Range, Semantic, Term, UNKNOWN, VariableDeclarationKind, stable,
};
use oxc_ast::ast::VariableDeclarator;
use std::collections::BTreeSet;

#[derive(Default)]
pub(super) struct Variants {
    pub(super) flags: BTreeMap<Range, bool>,
    roots: BTreeSet<u32>,
}

#[derive(Clone)]
pub(super) struct Tag {
    pub(super) slot: u32,
    pub(super) span: Range,
    key: String,
    truth: bool,
}

impl Tag {
    pub(super) fn guard(sem: &Semantic<'_>, e: &Expression<'_>) -> Option<Self> {
        let Expression::Identifier(id) = e.without_parentheses() else {
            return None;
        };
        let slot = super::read(sem.scoping(), e)?;
        let ((key, truth), span) = super::super::super::guards::tag(sem, id)?;
        Some(Self {
            slot,
            span,
            key,
            truth,
        })
    }
}

impl Bindings {
    pub(super) fn variant(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<()> {
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let nodes = sem.nodes();
        if !matches!(
            d.init.as_ref()?.without_parentheses(),
            Expression::CallExpression(_)
        ) || !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let slot = stable(sem.scoping(), id)?;
        if self.effects.exports.contains(&slot) {
            return None;
        }
        for (i, r) in sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 64 {
                return None;
            }
            match nodes.parent_kind(r.node_id()) {
                AstKind::ReturnStatement(_) => (),
                AstKind::StaticMemberExpression(m)
                    if !m.optional && m.object.span() == nodes.kind(r.node_id()).span() =>
                {
                    let parent = nodes.parent_kind(m.node_id.get());
                    if !super::heap::read_only(parent, m.span)
                        && !matches!(
                            parent,
                            AstKind::StaticMemberExpression(_)
                                | AstKind::ComputedMemberExpression(_)
                        )
                    {
                        return None;
                    }
                }
                _ => return None,
            }
        }
        self.defs.variants.roots.insert(slot);
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn selected(
        &mut self,
        path: &str,
        tag: &Tag,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let start = self.trace.len();
        let kind = self.selection(path, tag, key, frame, depth)?;
        if kind != UNKNOWN {
            return Ok(kind);
        }
        self.trace.truncate(start);
        self.read_field(path, &Term::Read(tag.slot, key.to_owned()), frame, depth)
    }

    fn selection(
        &mut self,
        path: &str,
        tag: &Tag,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        if depth >= 24
            || self.remaining == 0
            || !m.profile.is_some_and(|p| p.policy.immutable_data)
            || !m.defs.variants.roots.contains(&tag.slot)
        {
            return Ok(UNKNOWN);
        }
        let Some((at, call @ Term::Call(id, _))) = m.defs.constants.get(&tag.slot) else {
            return Ok(UNKNOWN);
        };
        let Some((owner, slot)) = self.callee(path, *id, depth)? else {
            return Ok(UNKNOWN);
        };
        let provider = &self.sites.modules[owner];
        let Some(summary) = provider.defs.functions.get(&slot) else {
            return Ok(UNKNOWN);
        };
        if summary.asynchronous
            || !self.record(path, tag.span, "guard")?
            || !self.record(path, *at, "binding")?
            || !self.record(owner, provider.functions[&slot].0, "return")?
        {
            return Ok(UNKNOWN);
        }
        let child = Self::call_frame(path, summary, call, frame);
        let mut result = None;
        for t in &summary.exits {
            self.remaining = self.remaining.saturating_sub(1);
            if self.remaining == 0 {
                return Ok(UNKNOWN);
            }
            if let Term::Tagged(other) = t
                && tag.key == other.key
                && tag.truth != other.truth
                && provider.defs.variants.roots.contains(&other.slot)
                && self.selection(owner, other, &tag.key, &child, depth + 1)? == "boolean"
                && self.record(owner, other.span, "guard")?
                && self.record(owner, other.span, "immutable_data")?
            {
                continue;
            }
            let Term::FreshRecord(allocation, fields) = t else {
                return Ok(UNKNOWN);
            };
            let Some((flag, _)) = fields.get(&tag.key) else {
                return Ok(UNKNOWN);
            };
            let Some(&truth) = provider.defs.variants.flags.get(flag) else {
                return Ok(UNKNOWN);
            };
            if !self.record(owner, *allocation, "immutable_data")?
                || !self.record(owner, *flag, "field")?
            {
                return Ok(UNKNOWN);
            }
            if tag.truth != truth {
                continue;
            }
            let Some((at, value)) = fields.get(key) else {
                return Ok(UNKNOWN);
            };
            if !self.record(owner, *at, "field")? {
                return Ok(UNKNOWN);
            }
            let kind = self.eval(owner, value, &child, depth + 1)?;
            if kind == UNKNOWN || result.is_some_and(|prior| prior != kind) {
                return Ok(UNKNOWN);
            }
            result = Some(kind);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}
