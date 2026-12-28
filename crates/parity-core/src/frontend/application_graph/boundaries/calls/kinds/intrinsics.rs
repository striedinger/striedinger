use super::{
    AstKind, BindingPattern, Bindings, Expression, GetSpan, Kind, Range, Semantic, Term,
    VariableDeclarationKind, bytes, operations, stable,
};
use oxc_ast::ast::{ConditionalExpression, VariableDeclarator};

fn intl(sem: &Semantic<'_>, e: &Expression<'_>) -> Option<Kind> {
    let Expression::StaticMemberExpression(m) = e.without_parentheses() else {
        return None;
    };
    if m.optional || operations::unbound(sem, &m.object) != Some("Intl") {
        return None;
    }
    match m.property.name.as_str() {
        "Segmenter" => Some("intl_segmenter"),
        "DateTimeFormat" => Some("intl_date_time_format"),
        "ListFormat" => Some("intl_list_format"),
        _ => None,
    }
}

pub(super) fn feature(sem: &Semantic<'_>, c: &ConditionalExpression<'_>) -> Option<Term> {
    let Expression::BinaryExpression(b) = c.test.without_parentheses() else {
        return None;
    };
    let Expression::UnaryExpression(u) = b.left.without_parentheses() else {
        return None;
    };
    if u.operator.as_str() != "typeof"
        || !matches!(b.right.without_parentheses(),Expression::StringLiteral(s) if s.value=="function")
    {
        return None;
    }
    let outcome = match b.operator.as_str() {
        "===" => &c.consequent,
        "!==" => &c.alternate,
        _ => return None,
    };
    let Expression::NewExpression(n) = outcome.without_parentheses() else {
        return None;
    };
    let kind = intl(sem, &u.argument)?;
    (intl(sem, &n.callee)? == kind).then(|| Term::Global(bytes(c.span), kind))
}

#[derive(Default)]
pub(super) struct Patterns {
    pub(super) matches: std::collections::BTreeMap<u32, (Range, Term)>,
    pub(super) exec: std::collections::BTreeSet<Range>,
    pub(super) indices: std::collections::BTreeSet<Range>,
}

impl Bindings {
    pub(super) fn pattern(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<()> {
        if !self.profile.is_some_and(|p| p.policy.immutable_data) {
            return None;
        }
        let source = d.init.as_ref()?.without_parentheses();
        match source {
            Expression::RegExpLiteral(_) => (),
            Expression::NewExpression(n)
                if operations::unbound(sem, &n.callee) == Some("RegExp") => {}
            _ => return None,
        }
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let nodes = sem.nodes();
        let slot = stable(sem.scoping(), id)?;
        if self.effects.exports.contains(&slot)
            || !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let mut calls = vec![];
        let mut indices = vec![];
        let mut assigned = false;
        for (i, r) in sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 64 {
                return None;
            }
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if m.optional || m.object.span() != nodes.kind(r.node_id()).span() {
                return None;
            }
            let usage = nodes.parent_kind(m.node_id.get());
            match m.property.name.as_str() {
                "exec"
                    if let AstKind::CallExpression(c) = usage
                        && c.callee.span() == m.span
                        && !c.optional =>
                {
                    calls.push(bytes(c.span));
                }
                "global" | "unicode" | "sticky" | "flags" | "source" => (),
                "lastIndex" => {
                    if matches!(usage,AstKind::AssignmentExpression(a) if a.left.span()==m.span) {
                        assigned = true;
                    } else if matches!(usage,AstKind::AssignmentExpression(a) if a.right.span()==m.span)
                    {
                        indices.push(bytes(m.span));
                    } else if matches!(usage, AstKind::CallExpression(c) if c.callee.span()!=m.span)
                    {
                        assigned = true;
                    } else {
                        return None;
                    }
                }
                _ => return None,
            }
        }
        self.defs.patterns.exec.extend(calls);
        if !assigned {
            self.defs.patterns.indices.extend(indices);
        }
        Some(())
    }
}

impl Bindings {
    pub(super) fn chain(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<()> {
        if !self.profile.is_some_and(|p| p.standard_globals) {
            return None;
        }
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let nodes = sem.nodes();
        if !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Let)
        {
            return None;
        }
        let Expression::CallExpression(seed) = d.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let Expression::StaticMemberExpression(factory) = seed.callee.without_parentheses() else {
            return None;
        };
        let symbol = id.symbol_id.get()?;
        if seed.optional
            || factory.optional
            || !seed.arguments.is_empty()
            || factory.property.name != "resolve"
            || operations::unbound(sem, &factory.object) != Some("Promise")
            || self.effects.exports.contains(&id.span.start)
            || !sem.scoping().symbol_redeclarations(symbol).is_empty()
        {
            return None;
        }
        let mut links = vec![];
        for (i, r) in sem.scoping().get_resolved_references(symbol).enumerate() {
            if i >= 128 {
                return None;
            }
            let span = nodes.kind(r.node_id()).span();
            if r.is_write() {
                let AstKind::AssignmentExpression(a) = nodes.parent_kind(r.node_id()) else {
                    return None;
                };
                let Expression::CallExpression(c) = a.right.without_parentheses() else {
                    return None;
                };
                let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
                    return None;
                };
                if a.left.span() != span
                    || a.operator.as_str() != "="
                    || !matches!(
                        nodes.parent_kind(a.node_id.get()),
                        AstKind::ExpressionStatement(_)
                    )
                    || super::read(sem.scoping(), &m.object) != Some(id.span.start)
                {
                    return None;
                }
            } else {
                let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                    return None;
                };
                let AstKind::CallExpression(call) = nodes.parent_kind(m.node_id.get()) else {
                    return None;
                };
                if call.optional
                    || m.optional
                    || call.callee.span() != m.span
                    || m.object.span() != span
                    || !matches!(m.property.name.as_str(), "then" | "catch" | "finally")
                {
                    return None;
                }
                links.push(bytes(call.span));
            }
        }
        self.defs.chains.extend(links);
        Some(())
    }
}

impl Bindings {
    pub(super) fn base_class(
        &mut self,
        sem: &Semantic<'_>,
        class: &oxc_ast::ast::Class<'_>,
    ) -> Option<()> {
        use oxc_ast::ast::{ClassElement, ClassType, MethodDefinitionKind, Statement};
        if class.r#type != ClassType::ClassDeclaration
            || class.heritage.is_some()
            || !class.decorators.is_empty()
        {
            return None;
        }
        let slot = stable(sem.scoping(), class.id.as_ref()?)?;
        for element in &class.body.body {
            if let ClassElement::MethodDefinition(method) = element
                && method.kind == MethodDefinitionKind::Constructor
                && !method.value.body.as_ref()?.statements.iter().all(|s| {
                    matches!(
                        s,
                        Statement::ExpressionStatement(_)
                            | Statement::VariableDeclaration(_)
                            | Statement::ThrowStatement(_)
                    )
                })
            {
                return None;
            }
        }
        self.defs.classes.insert(slot, bytes(class.span));
        Some(())
    }
}
impl super::Evaluation<'_> {
    pub(super) fn instance(&mut self, path: &str, slot: u32, span: Range) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        let (owner, id) = if m.imports.contains_key(&slot) {
            let Some(pair) = self.sites.locate(path, slot, self.index, self.budget)? else {
                return Ok(super::UNKNOWN);
            };
            pair
        } else {
            (path, slot)
        };
        if let Some(&origin) = self.sites.modules[owner].defs.classes.get(&id)
            && self.record(path, span, "binding")?
            && self.record(owner, origin, "binding")?
        {
            return Ok("class_instance");
        }
        Ok(super::UNKNOWN)
    }
}

pub(super) fn plain_search(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<()> {
    let Expression::Identifier(pattern) = expr.without_parentheses() else {
        return matches!(
            expr.without_parentheses(),
            Expression::RegExpLiteral(_) | Expression::StringLiteral(_)
        )
        .then_some(());
    };
    let nodes = sem.nodes();
    let scope = sem.scoping();
    let symbol = scope
        .get_reference(pattern.reference_id.get()?)
        .symbol_id()?;
    let AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &d.id else {
        return None;
    };
    if id.symbol_id.get() != Some(symbol)
        || !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        || matches!(
            nodes.parent_kind(nodes.parent_id(d.node_id.get())),
            AstKind::ExportNamedDeclaration(_)
        )
        || scope.get_resolved_references(symbol).take(2).count() != 1
    {
        return None;
    }
    matches!(
        d.init.as_ref()?.without_parentheses(),
        Expression::RegExpLiteral(_) | Expression::StringLiteral(_)
    )
    .then_some(())
}

impl Patterns {
    pub(super) fn match_iteration(
        &mut self,
        sem: &Semantic<'_>,
        id: &oxc_ast::ast::BindingIdentifier<'_>,
        expr: &Expression<'_>,
    ) -> Option<()> {
        let Expression::CallExpression(c) = expr.without_parentheses() else {
            return None;
        };
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        if m.property.name != "matchAll" || m.optional || c.optional {
            return None;
        }
        let scope = sem.scoping();
        let nodes = sem.nodes();
        plain_search(sem, arg.as_expression()?)?;
        for (i, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 64 || r.is_write() {
                return None;
            }
            let at = nodes.kind(r.node_id()).span();
            let member = match nodes.parent_kind(r.node_id()) {
                AstKind::StaticMemberExpression(m)
                    if m.object.span() == at
                        && matches!(m.property.name.as_str(), "input" | "index" | "length") =>
                {
                    m.node_id.get()
                }
                AstKind::ComputedMemberExpression(m)
                    if m.object.span() == at
                        && super::heap::key(&m.expression)?.parse::<u8>().is_ok() =>
                {
                    m.node_id.get()
                }
                AstKind::VariableDeclarator(d)
                    if d.init.as_ref()?.span() == at
                        && matches!(&d.id, BindingPattern::ArrayPattern(_)) =>
                {
                    continue;
                }
                _ => return None,
            };
            let access = super::heap::access(sem, member);
            let outer = nodes.parent_kind(access);
            let span = nodes.kind(access).span();
            if !super::heap::read_only(outer, span) {
                return None;
            }
        }
        self.matches.insert(
            stable(scope, id)?,
            (bytes(c.span), Term::lower(sem, &m.object)),
        );
        Some(())
    }
}

impl super::Evaluation<'_> {
    pub(super) fn match_field(
        &mut self,
        path: &str,
        id: u32,
        key: &str,
        frame: &super::Frame<'_>,
        depth: u8,
    ) -> Result<Option<Kind>, String> {
        let module = &self.sites.modules[path];
        let Some((span, receiver)) = module.defs.patterns.matches.get(&id) else {
            return Ok(None);
        };
        let kind = match key {
            "0" | "input" => "string",
            "index" | "length" => "number",
            _ => return Ok(None),
        };
        if !module.profile.is_some_and(|p| {
            p.standard_globals && p.standard_collections && p.policy.immutable_data
        }) || !self.record(path, *span, "global")?
            || !self.record(path, *span, "collection")?
            || self.eval(path, receiver, &super::Frame::default(), depth + 1)? != "string"
            || self.eval(path, receiver, frame, depth + 1)? != "string"
        {
            return Ok(None);
        }
        Ok(Some(kind))
    }
}
