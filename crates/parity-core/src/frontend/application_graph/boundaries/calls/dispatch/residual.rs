use super::{
    BTreeMap, BTreeSet, Effects, Input, Range, Use, bytes, fields, host, name, references, stable,
};
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, BindingPattern, Expression, ObjectExpression, ObjectPropertyKind,
        VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};

fn single_read(sem: &Semantic<'_>, id: &BindingIdentifier<'_>) -> Option<oxc_syntax::node::NodeId> {
    stable(sem.scoping(), id)?;
    let mut refs = sem.scoping().get_resolved_references(id.symbol_id.get()?);
    let node = refs.next()?.node_id();
    refs.next().is_none().then_some(node)
}

impl Effects {
    pub(super) fn destructured(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        span: Span,
        slots: &mut BTreeMap<Input, Vec<Range>>,
    ) -> Option<()> {
        let node = single_read(sem, id)?;
        let nodes = sem.nodes();
        let AstKind::VariableDeclarator(decl) = nodes.parent_kind(node) else {
            return None;
        };
        if decl.init.as_ref()?.span() != nodes.kind(node).span()
            || !matches!(nodes.parent_kind(decl.node_id.get()),AstKind::VariableDeclaration(d) if d.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let BindingPattern::ObjectPattern(pattern) = &decl.id else {
            return None;
        };
        if pattern.properties.len() > 64 {
            return None;
        }
        let mut keys = BTreeSet::new();
        let mut entries = vec![];
        for p in &pattern.properties {
            let key = name(&p.key)?;
            if !keys.insert(key) {
                return None;
            }
            let BindingPattern::BindingIdentifier(b) = &p.value else {
                return None;
            };
            if let Some(uses) = references(sem, b) {
                entries.push((Input::Prop(key.to_owned()), b.span.start, uses));
            }
        }
        if let Some(rest) = &pattern.rest {
            let BindingPattern::BindingIdentifier(b) = &rest.argument else {
                return None;
            };
            let reference = single_read(sem, b)?;
            self.rest
                .insert(bytes(nodes.kind(reference).span()), bytes(span));
        }
        for (input, start, uses) in entries {
            self.formals.insert(start, (bytes(span), input.clone()));
            slots.insert(input, uses);
        }
        Some(())
    }

    pub(super) fn spread_handler(
        &mut self,
        sem: &Semantic<'_>,
        tag: &str,
        obj: &ObjectExpression<'_>,
    ) -> Option<()> {
        let mut spread = None;
        let mut keys = BTreeSet::new();
        let mut handlers = vec![];
        for p in &obj.properties {
            match p {
                ObjectPropertyKind::SpreadProperty(s) if spread.is_none() => {
                    spread = Some(*self.rest.get(&bytes(s.argument.span()))?);
                }
                ObjectPropertyKind::ObjectProperty(p) => {
                    let key = name(&p.key)?;
                    if key == "is" || !keys.insert(key) {
                        return None;
                    }
                    if let Some(pair) = host::handler(sem, tag, key, &p.value) {
                        handlers.push(pair);
                    }
                }
                _ => return None,
            }
        }
        let declaration = spread?;
        for (r, event) in handlers {
            self.uses.insert(r, Use::Rest(declaration, event));
        }
        Some(())
    }
}

pub(in super::super) fn explicit<'a>(
    obj: &'a ObjectExpression<'a>,
    host: bool,
) -> Option<BTreeMap<&'a str, &'a Expression<'a>>> {
    if obj.properties.len() > 64 {
        return None;
    }
    let mut keys = BTreeSet::new();
    let mut props = BTreeMap::new();
    for p in &obj.properties {
        match p {
            ObjectPropertyKind::ObjectProperty(p) => {
                let k = name(&p.key)?;
                if !keys.insert(k) {
                    return None;
                }
                props.insert(k, &p.value);
            }
            ObjectPropertyKind::SpreadProperty(s) => {
                let Expression::ConditionalExpression(c) = s.argument.without_parentheses() else {
                    return None;
                };
                let mut variants = BTreeSet::new();
                for branch in [&c.consequent, &c.alternate] {
                    let Expression::ObjectExpression(o) = branch.without_parentheses() else {
                        return None;
                    };
                    if o.properties.len() > 16 {
                        return None;
                    }
                    let map = fields(o)?;
                    if map.len() != o.properties.len() {
                        return None;
                    }
                    variants.extend(map.into_keys());
                }
                if host && variants.contains("is")
                    || !variants.into_iter().all(|key| keys.insert(key))
                {
                    return None;
                }
            }
            ObjectPropertyKind::MethodProperty(_) => return None,
        }
    }
    Some(props)
}
