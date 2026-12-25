use super::{
    AstKind, BTreeMap, BindingIdentifier, BindingPattern, Definitions, Evaluation, Expression,
    Frame, GetSpan, Kind, Range, Semantic, Term, UNKNOWN, VariableDeclarationKind, bytes, read,
    stable,
};
use crate::frontend::emitted_jsx::{fields, name};
use oxc_ast::ast::VariableDeclarator;
use oxc_span::Span;
use std::collections::BTreeSet;

pub(super) struct Allocation {
    span: Range,
    frozen: bool,
    data: BTreeMap<String, (Range, Term)>,
}

pub(super) fn key(e: &Expression<'_>) -> Option<String> {
    match e.without_parentheses() {
        Expression::StringLiteral(s) => s
            .value
            .as_str()
            .filter(|k| k.len() <= 256)
            .map(str::to_owned),
        Expression::NumericLiteral(n)
            if (0.0..64.0).contains(&n.value) && n.value.fract() == 0.0 =>
        {
            Some(n.value.to_string())
        }
        _ => None,
    }
}

fn read_only(parent: AstKind<'_>, span: Span) -> bool {
    match parent {
        AstKind::ArrowFunctionExpression(_)
        | AstKind::ReturnStatement(_)
        | AstKind::TemplateLiteral(_)
        | AstKind::ConditionalExpression(_)
        | AstKind::LogicalExpression(_)
        | AstKind::BinaryExpression(_)
        | AstKind::VariableDeclarator(_)
        | AstKind::IfStatement(_) => true,
        AstKind::CallExpression(c) => c.callee.span() != span,
        AstKind::StaticMemberExpression(m) => {
            m.object.span() == span && m.property.name == "length"
        }
        AstKind::AssignmentExpression(a) => a.right.span() == span,
        AstKind::ObjectProperty(p) => p.value.span() == span,
        AstKind::UnaryExpression(u) => u.operator.as_str() != "delete",
        _ => false,
    }
}

fn aliases<'a>(
    sem: &Semantic<'a>,
    id: &'a BindingIdentifier<'a>,
    exports: &BTreeSet<u32>,
    shape: &Allocation,
) -> Option<Vec<u32>> {
    let mut todo = vec![id];
    let mut slots = vec![];
    let mut remaining = 64usize;
    let nodes = sem.nodes();
    while let Some(binding) = todo.pop() {
        if exports.contains(&binding.span.start) {
            return None;
        }
        slots.push(stable(sem.scoping(), binding)?);
        for r in sem
            .scoping()
            .get_resolved_references(binding.symbol_id.get()?)
        {
            remaining = remaining.checked_sub(1)?;
            let span = nodes.kind(r.node_id()).span();
            match nodes.parent_kind(r.node_id()) {
                AstKind::IfStatement(i) if i.test.span() == span => {}
                AstKind::UnaryExpression(u) if u.operator.as_str() == "!" => {}
                AstKind::StaticMemberExpression(m)
                    if m.object.span() == span
                        && shape.data.contains_key(m.property.name.as_str())
                        && read_only(nodes.parent_kind(m.node_id.get()), m.span) => {}
                AstKind::ComputedMemberExpression(m)
                    if m.object.span() == span
                        && shape.data.contains_key(&key(&m.expression)?)
                        && read_only(nodes.parent_kind(m.node_id.get()), m.span) => {}
                AstKind::VariableDeclarator(v)
                    if v.init.as_ref()?.span() == span
                        && matches!(nodes.parent_kind(v.node_id.get()),AstKind::VariableDeclaration(d) if d.kind==VariableDeclarationKind::Const) =>
                {
                    match &v.id {
                        BindingPattern::BindingIdentifier(next) => todo.push(next),
                        BindingPattern::ObjectPattern(o)
                            if o.rest.is_none()
                                && o.properties.iter().all(|p| {
                                    name(&p.key).is_some_and(|k| shape.data.contains_key(k))
                                        && matches!(p.value, BindingPattern::BindingIdentifier(_))
                                }) => {}
                        _ => return None,
                    }
                }
                _ => return None,
            }
        }
    }
    Some(slots)
}

fn frozen<'a>(sem: &Semantic<'_>, e: &'a Expression<'a>) -> Option<&'a Expression<'a>> {
    let Expression::CallExpression(c) = e.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
        return None;
    };
    let Expression::Identifier(id) = m.object.without_parentheses() else {
        return None;
    };
    if c.optional
        || m.optional
        || m.property.name != "freeze"
        || id.name != "Object"
        || c.arguments.len() != 1
        || sem
            .scoping()
            .get_reference(id.reference_id.get()?)
            .symbol_id()
            .is_some()
    {
        return None;
    }
    c.arguments[0].as_expression()
}

impl Allocation {
    fn match_result(expr: &Expression<'_>) -> Option<Self> {
        let Expression::CallExpression(c) = expr.without_parentheses() else {
            return None;
        };
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        if c.optional
            || m.optional
            || m.property.name != "exec"
            || !matches!(m.object.without_parentheses(), Expression::RegExpLiteral(_))
        {
            return None;
        }
        let span = bytes(c.span);
        let data = [
            ("0", "string"),
            ("index", "number"),
            ("input", "string"),
            ("length", "number"),
        ]
        .into_iter()
        .map(|(key, kind)| (key.to_owned(), (span, Term::Value(kind))))
        .collect();
        Some(Self {
            span,
            frozen: false,
            data,
        })
    }

    fn lower(sem: &Semantic<'_>, expr: &Expression<'_>, frozen: bool) -> Option<Self> {
        let mut data = BTreeMap::new();
        let mut add = |key: String, e: &Expression<'_>| {
            data.insert(key, (bytes(e.span()), Term::lower(sem, e)));
        };
        match expr.without_parentheses() {
            Expression::ObjectExpression(o) if o.properties.len() <= 64 => {
                let members = fields(o)?;
                if members.len() != o.properties.len() {
                    return None;
                }
                for (k, v) in members {
                    add(k.to_owned(), v);
                }
            }
            Expression::ArrayExpression(a) if a.elements.len() <= 64 => {
                for (i, v) in a.elements.iter().enumerate() {
                    add(i.to_string(), v.as_expression()?);
                }
            }
            _ => return None,
        }
        Some(Self {
            span: bytes(expr.span()),
            frozen,
            data,
        })
    }
}

impl Definitions {
    pub(super) fn object_inputs<'a>(
        &mut self,
        sem: &Semantic<'a>,
        binding: &'a BindingIdentifier<'a>,
        calls: &[&'a oxc_ast::ast::CallExpression<'a>],
        position: usize,
    ) -> Option<()> {
        let slot = stable(sem.scoping(), binding)?;
        let mut shapes = vec![];
        for call in calls {
            let value = call.arguments.get(position)?.as_expression()?;
            let shape = Allocation::lower(sem, value, false)?;
            let slots = aliases(sem, binding, &BTreeSet::new(), &shape)?;
            if slots.len() != 1 {
                return None;
            }
            shapes.push(shape);
        }
        self.arguments.insert(slot, shapes);
        Some(())
    }

    pub(super) fn allocation<'a>(
        &mut self,
        sem: &Semantic<'a>,
        d: &'a VariableDeclarator<'a>,
        exports: &BTreeSet<u32>,
        globals: bool,
    ) -> Option<()> {
        let init = d.init.as_ref()?;
        let AstKind::VariableDeclaration(decl) = sem.nodes().parent_kind(d.node_id.get()) else {
            return None;
        };
        if decl.kind != VariableDeclarationKind::Const {
            return None;
        }
        if let BindingPattern::ObjectPattern(pattern) = &d.id {
            let slot = read(sem.scoping(), init)?;
            if pattern.properties.len() > 64 {
                return None;
            }
            for field in &pattern.properties {
                if let BindingPattern::BindingIdentifier(id) = &field.value
                    && let Some(key) = name(&field.key)
                    && let Some(dest) = stable(sem.scoping(), id)
                {
                    self.constants
                        .insert(dest, (bytes(field.span), Term::Read(slot, key.to_owned())));
                }
            }
            return Some(());
        }
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        let frozen = if globals { frozen(sem, init) } else { None };
        let expr = frozen.unwrap_or(init);
        let shape = Allocation::lower(sem, expr, frozen.is_some()).or_else(|| {
            if frozen.is_some() {
                return None;
            }
            Allocation::match_result(expr)
        })?;
        let slots = if frozen.is_some() {
            vec![stable(sem.scoping(), id)?]
        } else {
            aliases(sem, id, exports, &shape)?
        };
        for slot in slots {
            self.aliases.insert(slot, id.span.start);
        }
        self.allocations.insert(id.span.start, shape);
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn project(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let (owner, id) = if self.sites.modules[path].imports.contains_key(&slot) {
            let Some(pair) = self.sites.locate(path, slot, self.index, self.budget)? else {
                return Ok(UNKNOWN);
            };
            pair
        } else {
            (path, slot)
        };
        let defs = &self.sites.modules[owner].defs;
        if !key.is_empty()
            && key != "[]"
            && !key.contains('.')
            && defs.parameters.contains_key(&id)
            && frame.previous.is_none_or(|(s, _)| s != id)
        {
            let ty = self.parameter(owner, id, key)?;
            if ty != UNKNOWN {
                return Ok(ty);
            }
        }
        if self.sites.modules[owner]
            .profile
            .is_some_and(|p| p.policy.immutable_data)
        {
            let start = self.trace.len();
            if let Some(kind) = self.row_field(owner, id, key)? {
                return Ok(kind);
            }
            if self.dictionary(owner, id, key, depth)? {
                return Ok("string");
            }
            self.trace.truncate(start);
        }
        if let Some((provider, span, field)) =
            self.sites
                .record_field(owner, id, key, self.index, self.budget)?
            && let Some(kind) = field.primitive()
            && self.record(provider, span, "record_return")?
            && self.record(provider, field.span, "field")?
        {
            return Ok(kind);
        }
        if let Some(shapes) = defs.arguments.get(&id) {
            let mut joined = None;
            for shape in shapes {
                if !self.record(owner, shape.span, "argument")? {
                    return Ok(UNKNOWN);
                }
                let ty = self.field(owner, shape, key, &Frame::default(), depth)?;
                if ty == UNKNOWN || joined.is_some_and(|previous| previous != ty) {
                    return Ok(UNKNOWN);
                }
                joined = Some(ty);
            }
            return Ok(joined.unwrap_or(UNKNOWN));
        }
        let Some(shape) = defs.aliases.get(&id).and_then(|s| defs.allocations.get(s)) else {
            return Ok(UNKNOWN);
        };
        let empty = Frame::default();
        self.field(
            owner,
            shape,
            key,
            if owner == path { frame } else { &empty },
            depth,
        )
    }

    fn field(
        &mut self,
        owner: &str,
        shape: &Allocation,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let Some((span, term)) = shape.data.get(key) else {
            return Ok(UNKNOWN);
        };
        if shape.frozen && !self.record(owner, shape.span, "global")?
            || !self.record(owner, shape.span, "allocation")?
            || !self.record(owner, *span, "field")?
        {
            return Ok(UNKNOWN);
        }
        self.eval(owner, term, frame, depth + 1)
    }
}
