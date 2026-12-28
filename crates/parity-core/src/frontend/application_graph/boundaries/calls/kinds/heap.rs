mod project;
use super::{
    AstKind, BTreeMap, BindingIdentifier, BindingPattern, Definitions, Expression, GetSpan, Range,
    Semantic, Term, VariableDeclarationKind, bytes, read, stable,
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

pub(super) fn access(sem: &Semantic<'_>, id: oxc_semantic::NodeId) -> oxc_semantic::NodeId {
    let nodes = sem.nodes();
    if let AstKind::ChainExpression(chain) = nodes.parent_kind(id) {
        chain.node_id.get()
    } else {
        id
    }
}

pub(super) fn read_only(parent: AstKind<'_>, span: Span) -> bool {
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
    own: &mut impl FnMut(&str) -> bool,
    flow: &Flow<'a>,
) -> Option<Vec<u32>> {
    let mut todo = vec![(id, true)];
    let mut slots = vec![];
    let mut remaining = 64usize;
    let nodes = sem.nodes();
    while let Some((binding, local)) = todo.pop() {
        if exports.contains(&binding.span.start) {
            return None;
        }
        let slot = stable(sem.scoping(), binding)?;
        if local {
            slots.push(slot);
        }
        for r in sem
            .scoping()
            .get_resolved_references(binding.symbol_id.get()?)
        {
            remaining = remaining.checked_sub(1)?;
            let span = nodes.kind(r.node_id()).span();
            match nodes.parent_kind(r.node_id()) {
                AstKind::CallExpression(_) => match flow.targets.get(&bytes(span))? {
                    BindingPattern::BindingIdentifier(next) => todo.push((next, false)),
                    other if flat(other, own) => {}
                    _ => return None,
                },
                AstKind::ConditionalExpression(i) if i.test.span() == span => {}
                AstKind::IfStatement(i) if i.test.span() == span => {}
                AstKind::UnaryExpression(u) if u.operator.as_str() == "!" => {}
                AstKind::StaticMemberExpression(m)
                    if m.object.span() == span
                        && m.property.name.len() <= 256
                        && own(m.property.name.as_str())
                        && read_only(nodes.parent_kind(m.node_id.get()), m.span) => {}
                AstKind::ComputedMemberExpression(m)
                    if m.object.span() == span && own(&key(&m.expression)?) && {
                        let id = access(sem, m.node_id.get());
                        read_only(nodes.parent_kind(id), nodes.kind(id).span())
                    } => {}
                AstKind::VariableDeclarator(v)
                    if v.init.as_ref()?.span() == span
                        && matches!(nodes.parent_kind(v.node_id.get()),AstKind::VariableDeclaration(d) if d.kind==VariableDeclarationKind::Const) =>
                {
                    match &v.id {
                        BindingPattern::BindingIdentifier(next) => todo.push((next, local)),
                        other if flat(other, own) => {}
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
    fn match_result(expr: &Expression<'_>, audited: &BTreeSet<Range>) -> Option<Self> {
        let Expression::CallExpression(c) = expr.without_parentheses() else {
            return None;
        };
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        if c.optional
            || m.optional
            || m.property.name != "exec"
            || (!matches!(m.object.without_parentheses(), Expression::RegExpLiteral(_))
                && !audited.contains(&bytes(c.span)))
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

fn flat(pattern: &BindingPattern<'_>, own: &mut impl FnMut(&str) -> bool) -> bool {
    let BindingPattern::ObjectPattern(o) = pattern else {
        return false;
    };
    o.rest.is_none()
        && o.properties.len() <= 64
        && o.properties.iter().all(|p| {
            matches!(p.value, BindingPattern::BindingIdentifier(_))
                && name(&p.key).is_some_and(&mut *own)
        })
}

pub(super) fn required(pattern: &BindingPattern<'_>) -> Option<BTreeSet<String>> {
    let mut keys = BTreeSet::new();
    flat(pattern, &mut |key| {
        keys.insert(key.to_owned());
        true
    })
    .then_some(keys)
}

pub(super) enum Input {
    Literal(Allocation),
    Source(Range, u32),
    Result(Range, Term, BTreeSet<String>),
}

#[derive(Default)]
pub(super) struct Flow<'a> {
    pub(super) transfers: BTreeMap<Range, &'a BindingIdentifier<'a>>,
    targets: BTreeMap<Range, &'a BindingPattern<'a>>,
    inputs: Vec<(&'a BindingPattern<'a>, Vec<&'a Expression<'a>>)>,
}

impl<'a> Flow<'a> {
    pub(super) fn parameter(
        &mut self,
        sem: &Semantic<'_>,
        pattern: &'a BindingPattern<'a>,
        calls: &[&'a oxc_ast::ast::CallExpression<'a>],
        i: usize,
    ) -> Option<()> {
        let args = calls
            .iter()
            .map(|c| c.arguments.get(i)?.as_expression())
            .collect::<Option<Vec<_>>>()?;
        if let BindingPattern::BindingIdentifier(id) = pattern {
            self.connect(sem, id, &args);
        }
        for arg in &args {
            self.targets.insert(bytes(arg.span()), pattern);
        }
        self.inputs.push((pattern, args));
        Some(())
    }

    pub(super) fn connect(
        &mut self,
        sem: &Semantic<'_>,
        id: &'a BindingIdentifier<'a>,
        args: &[&Expression<'_>],
    ) {
        if let Some(first) = args.first()
            && let Some(source) = read(sem.scoping(), first)
            && args
                .iter()
                .all(|arg| read(sem.scoping(), arg) == Some(source))
        {
            for arg in args {
                self.transfers.insert(bytes(arg.span()), id);
            }
        }
    }

    pub(super) fn finish(
        &self,
        defs: &mut Definitions,
        sem: &Semantic<'a>,
        exports: &BTreeSet<u32>,
        globals: bool,
    ) {
        for node in sem.nodes().iter() {
            if let AstKind::VariableDeclarator(d) = node.kind() {
                defs.allocation(sem, d, exports, globals, self);
            } else if let AstKind::BindingIdentifier(id) = node.kind()
                && (defs.props.contains_key(&id.span.start)
                    || defs.prop_objects.contains_key(&id.span.start))
                && let Some(keys) = self.reads(sem, id, exports)
            {
                defs.borrowed.insert(id.span.start, keys);
            }
        }
        for (pattern, args) in &self.inputs {
            self.bind(defs, sem, exports, pattern, args);
        }
    }

    fn reads(
        &self,
        sem: &Semantic<'a>,
        id: &'a BindingIdentifier<'a>,
        exports: &BTreeSet<u32>,
    ) -> Option<BTreeSet<String>> {
        let mut keys = BTreeSet::new();
        aliases(
            sem,
            id,
            exports,
            &mut |k| {
                keys.insert(k.to_owned());
                true
            },
            self,
        )?;
        (!keys.is_empty()).then_some(keys)
    }

    fn bind(
        &self,
        defs: &mut Definitions,
        sem: &Semantic<'a>,
        exports: &BTreeSet<u32>,
        pattern: &'a BindingPattern<'a>,
        args: &[&'a Expression<'a>],
    ) -> Option<()> {
        let slot = match pattern {
            BindingPattern::BindingIdentifier(id) => stable(sem.scoping(), id)?,
            BindingPattern::ObjectPattern(o) if o.rest.is_none() && o.properties.len() <= 64 => {
                o.span.start
            }
            _ => return None,
        };
        let mut origins = vec![];
        for &value in args {
            if let Some(src) = read(sem.scoping(), value) {
                origins.push(Input::Source(bytes(value.span()), src));
            } else if matches!(value.without_parentheses(), Expression::CallExpression(_)) {
                let term = Term::lower(sem, value);
                let keys = match pattern {
                    BindingPattern::BindingIdentifier(id) => self.reads(sem, id, exports)?,
                    _ => required(pattern)?,
                };
                origins.push(Input::Result(bytes(value.span()), term, keys));
            } else {
                let shape = Allocation::lower(sem, value, false)?;
                match pattern {
                    BindingPattern::BindingIdentifier(id) => {
                        aliases(sem, id, exports, &mut |k| shape.data.contains_key(k), self)?;
                    }
                    _ if flat(pattern, &mut |k| shape.data.contains_key(k)) => {}
                    _ => return None,
                }
                origins.push(Input::Literal(shape));
            }
        }
        if let BindingPattern::ObjectPattern(o) = pattern {
            for p in &o.properties {
                let BindingPattern::BindingIdentifier(id) = &p.value else {
                    return None;
                };
                let key = name(&p.key)?;
                let dest = stable(sem.scoping(), id)?;
                defs.constants
                    .insert(dest, (bytes(p.span), Term::Read(slot, key.to_owned())));
            }
        }
        defs.arguments.insert(slot, origins);
        Some(())
    }
}

impl Definitions {
    pub(super) fn rest(&mut self, sem: &Semantic<'_>, pattern: &BindingPattern<'_>) {
        let (Some(rest), kind) = (match pattern {
            BindingPattern::ObjectPattern(p) => (p.rest.as_deref(), "record"),
            BindingPattern::ArrayPattern(p) => (p.rest.as_deref(), "array"),
            _ => return,
        }) else {
            return;
        };
        if let BindingPattern::BindingIdentifier(id) = &rest.argument
            && let Some(slot) = stable(sem.scoping(), id)
        {
            self.constants
                .insert(slot, (bytes(rest.span), Term::Value(kind)));
        }
    }

    fn allocation<'a>(
        &mut self,
        sem: &Semantic<'a>,
        d: &'a VariableDeclarator<'a>,
        exports: &BTreeSet<u32>,
        globals: bool,
        flow: &Flow<'a>,
    ) -> Option<()> {
        let init = d.init.as_ref()?;
        let AstKind::VariableDeclaration(decl) = sem.nodes().parent_kind(d.node_id.get()) else {
            return None;
        };
        if decl.kind != VariableDeclarationKind::Const {
            return None;
        }
        self.rest(sem, &d.id);
        if let BindingPattern::ObjectPattern(pattern) = &d.id {
            let slot = if let Some(src) = read(sem.scoping(), init) {
                src
            } else if matches!(
                init.without_parentheses(),
                Expression::CallExpression(_) | Expression::ObjectExpression(_)
            ) {
                let keys = required(&d.id)?;
                let slot = pattern.span.start;
                self.constants
                    .insert(slot, (bytes(init.span()), Term::lower(sem, init)));
                self.borrowed.insert(slot, keys);
                slot
            } else {
                return None;
            };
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
        if let Some(src) = read(sem.scoping(), init)
            && let Some(dest) = stable(sem.scoping(), id)
        {
            self.copies.insert(dest, src);
            return Some(());
        }
        if matches!(init.without_parentheses(), Expression::CallExpression(_))
            && matches!(
                self.constants.get(&id.span.start),
                Some((_, Term::Call(..)))
            )
            && let Some(keys) = flow.reads(sem, id, exports)
        {
            self.borrowed.insert(id.span.start, keys);
        }
        let frozen = if globals { frozen(sem, init) } else { None };
        let expr = frozen.unwrap_or(init);
        let shape = Allocation::lower(sem, expr, frozen.is_some()).or_else(|| {
            if frozen.is_some() {
                return None;
            }
            Allocation::match_result(expr, &self.patterns.exec)
        })?;
        let slots = if frozen.is_some() {
            vec![stable(sem.scoping(), id)?]
        } else {
            let matched =
                globals && matches!(expr.without_parentheses(), Expression::CallExpression(_));
            aliases(
                sem,
                id,
                exports,
                &mut |k| {
                    shape.data.contains_key(k)
                        || matched && k.parse::<u8>().is_ok_and(|n| n.to_string() == k)
                },
                flow,
            )?
        };
        for slot in slots {
            self.aliases.insert(slot, id.span.start);
        }
        self.allocations.insert(id.span.start, shape);
        Some(())
    }
}
