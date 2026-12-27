use super::{
    AstKind, BindingPattern, Bindings, Expression, GetSpan, Kind, Range, Semantic, Term,
    VariableDeclarationKind, bytes, operations, stable,
};
use crate::frontend::emitted_jsx::imported;
use oxc_ast::ast::VariableDeclarator;
use oxc_semantic::NodeId;
use std::collections::BTreeMap;

#[derive(Default)]
struct Container {
    source: Option<Range>,
    reads: Vec<(Range, Kind)>,
}

fn allocation(sem: &Semantic<'_>, e: &Expression<'_>) -> Option<Range> {
    let Expression::NewExpression(n) = e else {
        return None;
    };
    if !n.arguments.is_empty() {
        return None;
    }
    let Term::Global(span, "map" | "set") = operations::constructor(sem, n)? else {
        return None;
    };
    Some(span)
}

impl Container {
    fn access(&mut self, sem: &Semantic<'_>, id: NodeId) -> Option<()> {
        let nodes = sem.nodes();
        let AstKind::StaticMemberExpression(m) = nodes.parent_kind(id) else {
            return None;
        };
        if m.optional || self.reads.len() >= 64 {
            return None;
        }
        let usage = nodes.parent_kind(m.node_id.get());
        if m.property.name == "size" && super::heap::read_only(usage, m.span) {
            self.reads.push((bytes(m.span), "number"));
            return Some(());
        }
        let AstKind::CallExpression(c) = usage else {
            return None;
        };
        if c.optional || c.callee.span() != m.span {
            return None;
        }
        match m.property.name.as_str() {
            "has" | "delete" => self.reads.push((bytes(c.span), "boolean")),
            "clear" | "get" | "values" | "keys" | "entries" => (),
            "set" | "add"
                if matches!(
                    nodes.parent_kind(c.node_id.get()),
                    AstKind::ExpressionStatement(_)
                ) => {}
            _ => return None,
        }
        Some(())
    }

    fn reference(sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<Self> {
        let Expression::CallExpression(c) = d.init.as_ref()? else {
            return None;
        };
        if c.optional
            || c.arguments.len() != 1
            || imported(sem, &c.callee) != Some(("react", "useRef"))
        {
            return None;
        }
        let mut result = Self {
            source: Some(allocation(sem, c.arguments[0].as_expression()?)?),
            reads: Vec::new(),
        };
        let scope = sem.scoping();
        let nodes = sem.nodes();
        let BindingPattern::BindingIdentifier(binding) = &d.id else {
            return None;
        };
        let AstKind::VariableDeclaration(v) = nodes.parent_kind(d.node_id.get()) else {
            return None;
        };
        if v.kind != VariableDeclarationKind::Const
            || !matches!(nodes.parent_kind(v.node_id.get()), AstKind::FunctionBody(_))
        {
            return None;
        }
        stable(scope, binding)?;
        let mut left = 64usize;
        for r in scope.get_resolved_references(binding.symbol_id.get()?) {
            left = left.checked_sub(1)?;
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if m.optional || m.property.name != "current" {
                return None;
            }
            if let AstKind::VariableDeclarator(alias) = nodes.parent_kind(m.node_id.get()) {
                let BindingPattern::BindingIdentifier(next) = &alias.id else {
                    return None;
                };
                if !matches!(nodes.parent_kind(alias.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
                {
                    return None;
                }
                stable(scope, next)?;
                for a in scope.get_resolved_references(next.symbol_id.get()?) {
                    left = left.checked_sub(1)?;
                    result.access(sem, a.node_id())?;
                }
            } else {
                result.access(sem, m.node_id.get())?;
            }
        }
        Some(result)
    }
    fn private(&mut self, sem: &Semantic<'_>, id: NodeId) -> Option<()> {
        match sem.nodes().parent_kind(id) {
            AstKind::PropertyDefinition(p) if self.source.is_none() && p.decorators.is_empty() => {
                self.source = Some(allocation(sem, p.value.as_ref()?)?);
                Some(())
            }
            AstKind::PrivateFieldExpression(m) if !m.optional => self.access(sem, m.node_id.get()),
            _ => None,
        }
    }
    fn publish(self, bindings: &mut Bindings) {
        if let Some(span) = self.source {
            bindings
                .defs
                .container_reads
                .extend(self.reads.into_iter().map(|(at, kind)| (at, (span, kind))));
        }
    }
}
impl Bindings {
    pub(super) fn containers(&mut self, sem: &Semantic<'_>, react: bool) {
        let mut private = BTreeMap::new();
        for n in sem.nodes().iter() {
            match n.kind() {
                AstKind::VariableDeclarator(d) if react => {
                    if let Some(c) = Container::reference(sem, d) {
                        c.publish(self);
                    }
                }
                AstKind::PrivateIdentifier(id) => {
                    let entry = private
                        .entry(id.name.as_str())
                        .or_insert_with(|| Some(Container::default()));
                    if let Some(c) = entry
                        && c.private(sem, n.id()).is_none()
                    {
                        *entry = None;
                    }
                }
                _ => (),
            }
        }
        for c in private.into_values().flatten() {
            c.publish(self);
        }
    }
}
impl super::Evaluation<'_> {
    pub(super) fn container_read(
        &mut self,
        path: &str,
        span: Range,
    ) -> Result<Option<Kind>, String> {
        let Some(&(source, k)) = self.sites.modules[path].defs.container_reads.get(&span) else {
            return Ok(None);
        };
        Ok(
            (self.record(path, source, "global")? && self.record(path, span, "collection")?)
                .then_some(k),
        )
    }
}
