use super::super::{
    BTreeSet, Effects, Range, bytes, callback, collection, fields, mapped, read, stable,
};
use oxc_ast::{
    AstKind,
    ast::{
        ArrayExpressionElement, BindingIdentifier, BindingPattern, CallExpression, Expression,
        Function, Statement, VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

pub(super) type Keys = BTreeSet<String>;

pub(super) enum Receiver {
    Produced(u32, Range),
    Local(u32, Range),
    Field(u32, String, Range),
    Fresh(Range),
}

pub(super) struct Rows {
    pub span: Range,
    pub common: Keys,
    pub receivers: Vec<Receiver>,
    pub can_guard: bool,
    pub rule: &'static str,
}

impl Rows {
    fn add(&mut self, e: &Expression<'_>) -> Option<()> {
        let Expression::ObjectExpression(o) = e.without_parentheses() else {
            return None;
        };
        if o.properties.len() > 16 {
            return None;
        }
        let props = fields(o)?;
        if props.len() != o.properties.len() {
            return None;
        }
        if self.common.is_empty() {
            self.common.extend(props.keys().map(|k| (*k).to_owned()));
        } else {
            self.common.retain(|k| props.contains_key(k.as_str()));
        }
        (!self.common.is_empty()).then_some(())
    }

    fn map(&mut self, sem: &Semantic<'_>, e: &Expression<'_>, effects: &Effects) -> Option<()> {
        let Expression::CallExpression(map) = e.without_parentheses() else {
            return None;
        };
        let receiver = mapped::callee(sem, map, "map")?;
        let receiver = if let Expression::CallExpression(filter) = receiver
            && matches!(
                filter.callee.without_parentheses(),
                Expression::StaticMemberExpression(_)
            ) {
            let array = mapped::callee(sem, filter, "filter")?;
            mapped::params(filter.arguments[0].as_expression()?, effects)?;
            array
        } else {
            receiver
        };
        let f = map.arguments[0].as_expression()?;
        mapped::params(f, effects)?;
        self.add(mapped::result(f)?)?;
        let span = bytes(receiver.span());
        let scope = sem.nodes().get_node(map.node_id.get()).scope_id();
        self.can_guard &= sem.scoping().find_binding(scope, "Array".into()).is_none();
        self.receivers.push(match receiver {
            Expression::ArrayExpression(a)
                if !a
                    .elements
                    .iter()
                    .any(|v| matches!(v, ArrayExpressionElement::Elision(_))) =>
            {
                Receiver::Fresh(span)
            }
            Expression::StaticMemberExpression(m)
                if !m.optional && m.property.name.len() <= 256 =>
            {
                Receiver::Field(
                    read(sem.scoping(), &m.object)?,
                    m.property.name.to_string(),
                    span,
                )
            }
            Expression::CallExpression(call) if !call.optional => {
                self.can_guard = false;
                Receiver::Produced(read(sem.scoping(), &call.callee)?, span)
            }
            _ => Receiver::Local(read(sem.scoping(), receiver)?, span),
        });
        Some(())
    }

    pub fn lower(sem: &Semantic<'_>, e: &Expression<'_>, effects: &Effects) -> Option<Self> {
        let mut rows = Self {
            span: bytes(e.span()),
            common: Keys::new(),
            receivers: vec![],
            can_guard: true,
            rule: "literal",
        };
        match e.without_parentheses() {
            Expression::ArrayExpression(a) if (1..=64).contains(&a.elements.len()) => {
                for el in &a.elements {
                    if let ArrayExpressionElement::SpreadElement(spread) = el {
                        if rows.receivers.len() >= 8 {
                            return None;
                        }
                        rows.map(sem, &spread.argument, effects)?;
                        rows.rule = "spread";
                    } else {
                        rows.add(el.as_expression()?)?;
                    }
                }
            }
            Expression::CallExpression(_) => {
                rows.map(sem, e, effects)?;
                rows.rule = "map";
            }
            _ => return None,
        }
        Some(rows)
    }
}

fn reads(sem: &Semantic<'_>, call: &CallExpression<'_>, effects: &Effects) -> Option<Keys> {
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    callback::callback_params(sem, arg.as_expression()?)?;
    let params = mapped::params(arg.as_expression()?, effects)?;
    let [p] = params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    let mut keys = Keys::new();
    collection::element_reads(sem, id, &mut keys)?;
    Some(keys)
}

pub(super) enum Origin {
    Local(u32),
    Extended(u32, Keys),
    Field(u32, String),
    Fresh(Rows),
    Builder(u32, Keys),
}

impl Origin {
    pub fn lower(sem: &Semantic<'_>, e: &Expression<'_>, effects: &Effects) -> Option<Self> {
        if let Some(slot) = read(sem.scoping(), e) {
            return Some(Self::Local(slot));
        }
        if let Expression::StaticMemberExpression(m) = e.without_parentheses()
            && !m.optional
            && m.property.name.len() <= 256
        {
            return Some(Self::Field(
                read(sem.scoping(), &m.object)?,
                m.property.name.to_string(),
            ));
        }
        if let Expression::CallExpression(c) = e.without_parentheses()
            && let Some(Expression::CallExpression(b)) = mapped::callee(sem, c, "filter")
            && !b.optional
        {
            return Some(Self::Builder(
                read(sem.scoping(), &b.callee)?,
                reads(sem, c, effects)?,
            ));
        }
        if let Expression::CallExpression(c) = e.without_parentheses()
            && !c.optional
            && let Some(slot) = read(sem.scoping(), &c.callee)
        {
            return Some(Self::Builder(slot, Keys::new()));
        }
        if let Expression::ArrayExpression(a) = e.without_parentheses()
            && (2..=64).contains(&a.elements.len())
            && let Some((ArrayExpressionElement::SpreadElement(spread), prefix)) =
                a.elements.split_last()
            && let Some(slot) = read(sem.scoping(), &spread.argument)
        {
            let mut literals = Rows {
                span: bytes(a.span),
                common: Keys::new(),
                receivers: vec![],
                can_guard: true,
                rule: "literal",
            };
            for item in prefix {
                literals.add(item.as_expression()?)?;
            }
            return Some(Self::Extended(slot, literals.common));
        }
        Rows::lower(sem, e, effects).map(Self::Fresh)
    }
}

pub(super) struct Shared {
    pub origin: Origin,
    pub uses: Vec<Range>,
    pub reads: Keys,
}

pub(super) fn shared(
    sem: &Semantic<'_>,
    id: &BindingIdentifier<'_>,
    origin: Origin,
    effects: &Effects,
) -> Option<Shared> {
    let mut uses = vec![];
    let mut keys = Keys::new();
    let nodes = sem.nodes();
    for (i, r) in sem
        .scoping()
        .get_resolved_references(id.symbol_id.get()?)
        .enumerate()
    {
        if i >= 16 {
            return None;
        }
        let span = nodes.kind(r.node_id()).span();
        match nodes.parent_kind(r.node_id()) {
            AstKind::StaticMemberExpression(m) if m.property.name == "some" => {
                let AstKind::CallExpression(c) = nodes.parent_kind(m.node_id.get()) else {
                    return None;
                };
                if mapped::callee(sem, c, "some")?.span() != span {
                    return None;
                }
                keys.extend(reads(sem, c, effects)?);
            }
            AstKind::SpreadElement(spread) => {
                let AstKind::ArrayExpression(a) = nodes.parent_kind(spread.node_id.get()) else {
                    return None;
                };
                uses.push(bytes(a.span));
            }
            _ => uses.push(bytes(span)),
        }
    }
    (!uses.is_empty()).then_some(Shared {
        origin,
        uses,
        reads: keys,
    })
}

fn falls_through(s: &Statement<'_>, depth: usize) -> bool {
    if depth >= 8 {
        return false;
    }
    match s {
        Statement::BlockStatement(b) => b.body.iter().all(|s| falls_through(s, depth + 1)),
        Statement::IfStatement(i) => {
            falls_through(&i.consequent, depth + 1)
                && i.alternate
                    .as_ref()
                    .is_none_or(|a| falls_through(a, depth + 1))
        }
        Statement::ExpressionStatement(_) => true,
        _ => false,
    }
}

pub(super) fn appended(
    sem: &Semantic<'_>,
    function: &Function<'_>,
    effects: &Effects,
) -> Option<Rows> {
    let body = function.body.as_ref()?;
    let (last, prior) = body.statements.split_last()?;
    let Statement::ReturnStatement(exit) = last else {
        return None;
    };
    let returned = exit.argument.as_ref()?;
    let slot = read(sem.scoping(), returned)?;
    let [
        Statement::VariableDeclaration(statement),
        Statement::ForOfStatement(loop_),
    ] = prior
    else {
        return None;
    };
    if statement.kind != VariableDeclarationKind::Const || loop_.r#await {
        return None;
    }
    let [declaration] = statement.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &declaration.id else {
        return None;
    };
    if stable(sem.scoping(), id)? != slot {
        return None;
    }
    let mut rows = Rows::lower(sem, declaration.init.as_ref()?, effects)?;
    if rows.rule != "literal" {
        return None;
    }
    let nodes = sem.nodes();
    if !falls_through(&loop_.body, 0) {
        return None;
    }
    for (i, r) in sem
        .scoping()
        .get_resolved_references(id.symbol_id.get()?)
        .enumerate()
    {
        let span = nodes.kind(r.node_id()).span();
        if span == returned.span() {
            continue;
        }
        if i >= 64 || !loop_.body.span().contains_inclusive(span) {
            return None;
        }
        let AstKind::StaticMemberExpression(member) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        let AstKind::CallExpression(call) = nodes.parent_kind(member.node_id.get()) else {
            return None;
        };
        if mapped::callee(sem, call, "push")?.span() != span {
            return None;
        }
        rows.add(call.arguments[0].as_expression()?)?;
    }
    rows.span = bytes(function.span);
    rows.rule = "push";
    Some(rows)
}
