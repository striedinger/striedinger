use super::super::super::{framework, imported};
use super::super::{bytes, operations::unbound, read, stable};
use super::{Plans, Projection, Rule};
use oxc_ast::{
    AstKind,
    ast::{
        ArrayExpressionElement, BindingPattern, CallExpression, Expression, ForStatementLeft,
        FormalParameters, Function, ObjectPropertyKind, PropertyKey, Statement,
        VariableDeclaration, VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use std::collections::BTreeSet;

struct Lower<'s, 'a>(&'s Semantic<'a>);

fn call<'a>(e: &'a Expression<'a>) -> Option<&'a CallExpression<'a>> {
    let Expression::CallExpression(c) = e.without_parentheses() else {
        return None;
    };
    (!c.optional).then_some(c)
}

fn only<'a>(c: &'a CallExpression<'a>) -> Option<&'a Expression<'a>> {
    let [a] = c.arguments.as_slice() else {
        return None;
    };
    Some(a.as_expression()?.without_parentheses())
}

fn variable<'a>(
    v: &'a VariableDeclaration<'a>,
) -> Option<(&'a BindingPattern<'a>, &'a Expression<'a>)> {
    let [d] = v.declarations.as_slice() else {
        return None;
    };
    (v.kind == VariableDeclarationKind::Const)
        .then_some((&d.id, d.init.as_ref()?.without_parentheses()))
}

fn record(sem: &Semantic<'_>, e: &Expression<'_>, identity: Option<u32>) -> Option<Rule> {
    let Expression::ObjectExpression(o) = e else {
        return None;
    };
    if o.properties.len() > 4096 {
        return None;
    }
    let mut keys = BTreeSet::new();
    let mut spreads = vec![];
    for prop in &o.properties {
        let p = match prop {
            ObjectPropertyKind::ObjectProperty(p) => p,
            ObjectPropertyKind::SpreadProperty(s) if spreads.len() < 64 => {
                spreads.push(read(sem.scoping(), &s.argument)?);
                continue;
            }
            _ => return None,
        };
        let key = match &p.key {
            PropertyKey::StaticStringLiteral(s) => s.value.as_str()?,
            PropertyKey::StaticIdentifier(i) => i.name.as_str(),
            _ => return None,
        };
        if key == "__proto__"
            || key.len() > 4096
            || !matches!(p.value, Expression::StringLiteral(_))
            || !keys.insert(key.to_owned())
        {
            return None;
        }
    }
    Some(Rule::Record(keys, identity, spreads))
}

fn alternatives(s: &[Statement<'_>]) -> Option<Rule> {
    let [Statement::SwitchStatement(s)] = s else {
        return None;
    };
    if s.cases.len() > 32 || !s.cases.iter().any(|c| c.test.is_none()) {
        return None;
    }
    let mut targets = vec![];
    for c in &s.cases {
        let r = match c.consequent.as_slice() {
            [Statement::ReturnStatement(r)] => r,
            [Statement::ThrowStatement(_)] => continue,
            _ => return None,
        };
        let Expression::StaticMemberExpression(m) = r.argument.as_ref()?.without_parentheses()
        else {
            return None;
        };
        let Expression::AwaitExpression(a) = m.object.without_parentheses() else {
            return None;
        };
        if m.optional {
            return None;
        }
        targets.push((
            framework::request(&a.argument)?,
            m.property.name.to_string(),
        ));
    }
    (!targets.is_empty()).then_some(Rule::Alternatives(targets))
}

impl Lower<'_, '_> {
    fn id(&self, p: &BindingPattern<'_>) -> Option<u32> {
        let BindingPattern::BindingIdentifier(i) = p else {
            return None;
        };
        stable(self.0.scoping(), i)
    }
    fn slot(&self, e: &Expression<'_>) -> Option<u32> {
        read(self.0.scoping(), e)
    }
    fn params(&self, p: &FormalParameters<'_>) -> Option<Vec<u32>> {
        if p.rest.is_some() || p.items.len() > 16 {
            return None;
        }
        p.items
            .iter()
            .map(|a| a.initializer.is_none().then(|| self.id(&a.pattern))?)
            .collect()
    }
    fn global(&self, c: &CallExpression<'_>, object: &str, name: &str) -> Option<()> {
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        (!m.optional && m.property.name == name && unbound(self.0, &m.object)? == object)
            .then_some(())
    }
    fn merge(&self, function: &Function<'_>, body: &[Statement<'_>]) -> Option<Rule> {
        let [
            Statement::VariableDeclaration(decl),
            Statement::ForOfStatement(loop_),
            Statement::ReturnStatement(ret),
        ] = body
        else {
            return None;
        };
        let (obj, init) = variable(decl)?;
        let dest = self.id(obj)?;
        if !matches!(init,Expression::ObjectExpression(obj_init) if obj_init.properties.is_empty())
            || loop_.r#await
            || self.slot(ret.argument.as_ref()?)? != dest
            || !function.params.items.is_empty()
            || self.id(&function.params.rest.as_ref()?.rest.argument)? != self.slot(&loop_.right)?
        {
            return None;
        }
        let ForStatementLeft::VariableDeclaration(item) = &loop_.left else {
            return None;
        };
        let [binding] = item.declarations.as_slice() else {
            return None;
        };
        if item.kind != VariableDeclarationKind::Const || binding.init.is_some() {
            return None;
        }
        let body = match &loop_.body {
            Statement::BlockStatement(source) if source.body.len() == 1 => &source.body[0],
            other => other,
        };
        let Statement::ExpressionStatement(stmt) = body else {
            return None;
        };
        let assign = call(&stmt.expression)?;
        self.global(assign, "Object", "assign")?;
        let [target, source] = assign.arguments.as_slice() else {
            return None;
        };
        (self.slot(target.as_expression()?)? == dest
            && self.slot(source.as_expression()?)? == self.id(&binding.id)?)
        .then_some(Rule::Merge)
    }
    fn compose(&self, body: &[Statement<'_>]) -> Option<Rule> {
        let [
            Statement::VariableDeclaration(decl),
            Statement::ReturnStatement(ret),
        ] = body
        else {
            return None;
        };
        let (BindingPattern::ArrayPattern(items), Expression::AwaitExpression(awaited)) =
            variable(decl)?
        else {
            return None;
        };
        let all = call(&awaited.argument)?;
        self.global(all, "Promise", "all")?;
        let Expression::ArrayExpression(values) = only(all)? else {
            return None;
        };
        let lookup = call(ret.argument.as_ref()?)?;
        let merge = call(only(lookup)?)?;
        let count = items.elements.len();
        if items.rest.is_some()
            || !(1..=16).contains(&count)
            || values.elements.len() != count
            || merge.arguments.len() != count
        {
            return None;
        }
        let mut loaders = Vec::with_capacity(count);
        for ((binding, item), arg) in items
            .elements
            .iter()
            .zip(&values.elements)
            .zip(&merge.arguments)
        {
            if self.id(binding.as_ref()?)? != self.slot(arg.as_expression()?)? {
                return None;
            }
            loaders.push(self.slot(&call(item.as_expression()?)?.callee)?);
        }
        Some(Rule::Compose {
            lookup: self.slot(&lookup.callee)?,
            merge: self.slot(&merge.callee)?,
            loaders,
        })
    }
    fn project(&self, outer: &CallExpression<'_>, params: &[u32]) -> Option<Rule> {
        let [keys, value] = params else { return None };
        self.global(outer, "Object", "fromEntries")?;
        let map = call(only(outer)?)?;
        let Expression::StaticMemberExpression(method) = map.callee.without_parentheses() else {
            return None;
        };
        if method.optional || method.property.name != "map" || self.slot(&method.object)? != *keys {
            return None;
        }
        let Expression::FunctionExpression(callback) = only(map)? else {
            return None;
        };
        if callback.r#async || callback.generator {
            return None;
        }
        let [key] = self.params(&callback.params)?[..] else {
            return None;
        };
        let Expression::ArrayExpression(entry) =
            framework::returned(callback.body.as_deref()?)?.without_parentheses()
        else {
            return None;
        };
        let [first, val] = entry.elements.as_slice() else {
            return None;
        };
        let get = call(val.as_expression()?)?;
        (self.slot(first.as_expression()?)? == key
            && self.slot(&get.callee)? == *value
            && self.slot(only(get)?)? == key)
            .then_some(Rule::Project)
    }
    fn function(&self, f: &Function<'_>) -> Option<Rule> {
        let body = f.body.as_deref()?;
        if f.r#async {
            return alternatives(&body.statements).or_else(|| self.compose(&body.statements));
        }
        if f.params.rest.is_some() {
            return self.merge(f, &body.statements);
        }
        let params = self.params(&f.params)?;
        let e = framework::returned(body)?.without_parentheses();
        if let Expression::FunctionExpression(inner) = e {
            if inner.r#async || inner.generator {
                return None;
            }
            let Expression::ComputedMemberExpression(m) =
                framework::returned(inner.body.as_deref()?)?.without_parentheses()
            else {
                return None;
            };
            return (!m.optional
                && params == [self.slot(&m.object)?]
                && self.params(&inner.params)? == [self.slot(&m.expression)?])
            .then_some(Rule::Lookup);
        }
        if let Some(slot) = self.slot(e) {
            return (params == [slot]).then_some(Rule::Identity);
        }
        let c = call(e)?;
        if let Some(target) = self.slot(&c.callee) {
            if c.arguments.len() != params.len() || params.len() > 2 {
                return None;
            }
            let args = c
                .arguments
                .iter()
                .map(|a| {
                    let arg = self.slot(a.as_expression()?)?;
                    params.iter().position(|p| *p == arg)
                })
                .collect::<Option<Vec<_>>>()?;
            return Some(Rule::Forward(target, args));
        }
        self.project(c, &params)
    }
    fn projection(&self, e: &Expression<'_>) -> Option<Projection> {
        let c = call(e)?;
        let [a, b] = c.arguments.as_slice() else {
            return None;
        };
        Some(Projection {
            function: self.slot(&c.callee)?,
            arguments: [
                self.slot(a.as_expression()?)?,
                self.slot(b.as_expression()?)?,
            ],
        })
    }

    fn constant(&self, e: &Expression<'_>, react: bool) -> Option<Rule> {
        match e.without_parentheses() {
            Expression::ArrayExpression(a) if a.elements.len() <= 4096 => {
                let mut keys = BTreeSet::new();
                let mut spreads = vec![];
                for item in &a.elements {
                    match item {
                        ArrayExpressionElement::StringLiteral(s) => {
                            keys.insert(s.value.as_str()?.to_owned());
                        }
                        ArrayExpressionElement::SpreadElement(s) if spreads.len() < 64 => {
                            spreads.push(self.slot(&s.argument)?);
                        }
                        _ => return None,
                    }
                }
                Some(Rule::Keys(keys, spreads))
            }
            Expression::AwaitExpression(a) => {
                Some(Rule::Await(self.slot(&call(&a.argument)?.callee)?))
            }
            Expression::CallExpression(c) if !c.optional => {
                if react && imported(self.0, &c.callee) == Some(("react", "cache")) {
                    return Some(Rule::Cache(self.slot(only(c)?)?));
                }
                if let Some(p) = self.projection(e) {
                    return Some(Rule::Apply(p));
                }
                record(self.0, only(c)?, Some(self.slot(&c.callee)?))
            }
            other => record(self.0, other, None),
        }
    }
}
impl Plans {
    pub(in super::super) fn prop(&mut self, sem: &Semantic<'_>, e: &Expression<'_>) {
        if let Expression::Identifier(id) = e.without_parentheses() {
            self.deliveries.insert(bytes(id.span));
        }
        if let Some(projection) = Lower(sem).projection(e) {
            self.props.insert(bytes(e.span()), projection);
        }
    }

    fn member(&mut self, sem: &Semantic<'_>, id: oxc_semantic::NodeId, object: &Expression<'_>) {
        let nodes = sem.nodes();
        let span = nodes.kind(id).span();
        let exposed = match nodes.parent_kind(id) {
            AstKind::AssignmentExpression(a) => a.left.span() == span,
            AstKind::UnaryExpression(u) => u.operator.as_str() == "delete",
            AstKind::CallExpression(c) => c.callee.span() == span,
            AstKind::UpdateExpression(_)
            | AstKind::ArrayAssignmentTarget(_)
            | AstKind::AssignmentTargetPropertyProperty(_) => true,
            _ => false,
        };
        if exposed && let Some(slot) = read(sem.scoping(), object) {
            self.exposed.insert(slot);
        }
    }

    pub(in super::super) fn collect(&mut self, sem: &Semantic<'_>, react: bool) {
        let lower = Lower(sem);
        for n in sem.nodes().iter() {
            let (id, rule) = match n.kind() {
                AstKind::StaticMemberExpression(m) => {
                    self.member(sem, n.id(), &m.object);
                    continue;
                }
                AstKind::ComputedMemberExpression(m) => {
                    self.member(sem, n.id(), &m.object);
                    continue;
                }
                AstKind::Function(f) if f.is_declaration() && !f.generator => (
                    f.id.as_ref().and_then(|i| stable(sem.scoping(), i)),
                    lower.function(f),
                ),
                AstKind::VariableDeclarator(d) if matches!(sem.nodes().parent_kind(n.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) => {
                    (
                        lower.id(&d.id),
                        d.init.as_ref().and_then(|e| lower.constant(e, react)),
                    )
                }
                _ => continue,
            };
            if let (Some(id), Some(rule)) = (id, rule) {
                self.rules.insert(id, (bytes(n.span()), rule));
            }
        }
    }
}

impl Plans {
    pub(in super::super) fn delivered(
        &mut self,
        sem: &Semantic<'_>,
        id: &oxc_ast::ast::BindingIdentifier<'_>,
        slot: u32,
    ) -> Option<()> {
        let mut found = false;
        for (i, r) in sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 64 {
                return None;
            }
            let span = sem.nodes().kind(r.node_id()).span();
            if self.deliveries.contains(&bytes(span)) {
                found = true;
                continue;
            }
            let AstKind::StaticMemberExpression(m) = sem.nodes().parent_kind(r.node_id()) else {
                return None;
            };
            if m.object.span() != span
                || !(super::super::heap::read_only(
                    sem.nodes().parent_kind(m.node_id.get()),
                    m.span,
                ) || matches!(
                    sem.nodes().parent_kind(m.node_id.get()),
                    AstKind::ArrayExpression(_)
                ))
            {
                return None;
            }
        }
        if found {
            self.records.insert(slot);
        }
        Some(())
    }
}
