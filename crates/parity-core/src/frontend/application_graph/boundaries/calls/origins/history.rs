use super::{
    AstKind, BTreeSet, BindingIdentifier, BindingPattern, Bindings, Expression, Names, Range,
    Semantic, VariableDeclarationKind, bytes, fields, mapped, read, stable,
};
use oxc_ast::ast::{ArrayExpressionElement, VariableDeclarator};
use oxc_span::GetSpan;

pub(in super::super) struct History {
    pub fields: Names,
    pub span: Range,
    pub writes: Vec<Range>,
    uses: BTreeSet<Range>,
}

fn array_fields(e: &Expression<'_>) -> Option<Names> {
    let Expression::ObjectExpression(obj) = e.without_parentheses() else {
        return None;
    };
    if obj.properties.len() > 32 {
        return None;
    }
    let properties = fields(obj)?;
    if properties.len() != obj.properties.len() {
        return None;
    }
    let keys: Names = properties
        .into_iter()
        .filter(|(_, v)| matches!(v.without_parentheses(), Expression::ArrayExpression(_)))
        .map(|(k, _)| k.to_owned())
        .collect();
    (!keys.is_empty()).then_some(keys)
}

fn only_uses(sem: &Semantic<'_>, id: &BindingIdentifier<'_>, uses: &BTreeSet<Range>) -> Option<()> {
    for (i, r) in sem
        .scoping()
        .get_resolved_references(id.symbol_id.get()?)
        .enumerate()
    {
        if i >= 64 || !uses.contains(&bytes(sem.nodes().kind(r.node_id()).span())) {
            return None;
        }
    }
    Some(())
}

impl History {
    fn update(
        &mut self,
        sem: &Semantic<'_>,
        expr: &Expression<'_>,
        mut previous: Option<u32>,
    ) -> Option<()> {
        let mut value = expr.without_parentheses();
        let updater = if let Expression::ArrowFunctionExpression(f) = value {
            let [param] = f.params.items.as_slice() else {
                return None;
            };
            let BindingPattern::BindingIdentifier(id) = &param.pattern else {
                return None;
            };
            if previous.is_none()
                || f.r#async
                || f.params.rest.is_some()
                || param.initializer.is_some()
            {
                return None;
            }
            value = f.get_expression()?.without_parentheses();
            previous = Some(stable(sem.scoping(), id)?);
            Some(id)
        } else {
            None
        };
        if let Expression::CallExpression(call) = value {
            let Expression::StaticMemberExpression(m) = call.callee.without_parentheses() else {
                return None;
            };
            if call.optional || m.optional || m.property.name != "slice" || call.arguments.len() > 2
            {
                return None;
            }
            value = m.object.without_parentheses();
        }
        if let Expression::ArrayExpression(a) = value {
            if a.elements.len() > 64 {
                return None;
            }
            for entry in &a.elements {
                if let ArrayExpressionElement::SpreadElement(s) = entry {
                    if read(sem.scoping(), &s.argument)? != previous? {
                        return None;
                    }
                    self.uses
                        .insert(bytes(s.argument.without_parentheses().span()));
                } else {
                    let keys = array_fields(entry.as_expression()?)?;
                    self.fields.retain(|k| keys.contains(k));
                    if self.fields.is_empty() {
                        return None;
                    }
                }
            }
        } else if read(sem.scoping(), value)? == previous? {
            self.uses.insert(bytes(value.span()));
        } else {
            return None;
        }
        if let Some(id) = updater {
            only_uses(sem, id, &self.uses)?;
        }
        self.writes.push(bytes(expr.span()));
        Some(())
    }

    fn seed(
        &mut self,
        module: &Bindings,
        sem: &Semantic<'_>,
        decl: &VariableDeclarator<'_>,
        slot: u32,
    ) -> Option<()> {
        let seed = decl.init.as_ref()?;
        let BindingPattern::ArrayPattern(pattern) = &decl.id else {
            let BindingPattern::BindingIdentifier(id) = &decl.id else {
                return None;
            };
            self.update(sem, seed, None)?;
            return only_uses(sem, id, &self.uses);
        };
        let [
            Some(BindingPattern::BindingIdentifier(id)),
            Some(BindingPattern::BindingIdentifier(set)),
        ] = pattern.elements.as_slice()
        else {
            return None;
        };
        if !module.extra.iter().any(|check| {
            check.kind == "hook_state" && check.state.as_ref().and_then(|s| s.symbol) == Some(slot)
        }) {
            return None;
        }
        let Expression::CallExpression(init) = seed else {
            return None;
        };
        self.update(sem, init.arguments.first()?.as_expression()?, None)?;
        for (i, r) in sem
            .scoping()
            .get_resolved_references(set.symbol_id.get()?)
            .enumerate()
        {
            let AstKind::CallExpression(c) = sem.nodes().parent_kind(r.node_id()) else {
                return None;
            };
            if i >= 16
                || c.optional
                || c.callee.span() != sem.nodes().kind(r.node_id()).span()
                || c.arguments.len() != 1
            {
                return None;
            }
            self.update(sem, c.arguments[0].as_expression()?, Some(slot))?;
        }
        only_uses(sem, id, &self.uses)
    }

    pub fn lower(
        module: &Bindings,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        value: &Expression<'_>,
    ) -> Option<Self> {
        let Expression::LogicalExpression(join) = value else {
            return None;
        };
        if join.operator.as_str() != "??" {
            return None;
        }
        let Expression::CallExpression(at) = join.left.without_parentheses() else {
            return None;
        };
        let source = mapped::callee(sem, at, "at")?;
        let Expression::Identifier(name) = source else {
            return None;
        };
        let scope = sem.scoping();
        let sym = scope.get_reference(name.reference_id.get()?).symbol_id()?;
        let slot = scope.symbol_span(sym).start;
        let node = sem.symbol_declaration(sym);
        let AstKind::VariableDeclarator(decl) = node.kind() else {
            return None;
        };
        if module.effects.exports.contains(&slot)
            || !matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let mut history = Self {
            span: bytes(join.span),
            fields: array_fields(&join.right)?,
            uses: BTreeSet::from([bytes(name.span)]),
            writes: vec![],
        };
        history.seed(module, sem, decl, slot)?;
        for (i, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            let AstKind::StaticMemberExpression(m) = sem.nodes().parent_kind(r.node_id()) else {
                return None;
            };
            if i >= 64 || m.optional || !history.fields.contains(m.property.name.as_str()) {
                return None;
            }
            let AstKind::StaticMemberExpression(method) = sem.nodes().parent_kind(m.node_id.get())
            else {
                return None;
            };
            let AstKind::CallExpression(call) = sem.nodes().parent_kind(method.node_id.get())
            else {
                return None;
            };
            if mapped::callee(sem, call, "map")?.span() != m.span {
                return None;
            }
            mapped::params(call.arguments[0].as_expression()?, &module.effects)?;
        }
        Some(history)
    }
}
