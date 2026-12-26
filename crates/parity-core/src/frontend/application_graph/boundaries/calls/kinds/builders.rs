use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Evaluation, Expression, Frame, GetSpan, Kind,
    Range, Semantic, Term, UNKNOWN, VariableDeclarationKind, bytes, origins::Part, stable,
};
use oxc_ast::ast::VariableDeclarator;

pub(super) struct Builder {
    span: Range,
    result: Kind,
    writes: Writes,
}

fn scope(node: AstKind<'_>) -> Option<Range> {
    match node {
        AstKind::Function(f) => Some(bytes(f.span)),
        AstKind::ArrowFunctionExpression(f) => Some(bytes(f.span)),
        _ => None,
    }
}

type Writes = BTreeMap<String, Vec<(Range, Term)>>;

fn initial(sem: &Semantic<'_>, start: &Expression<'_>) -> Option<(Kind, Writes)> {
    let mut writes = BTreeMap::new();
    let result = match start {
        Expression::ObjectExpression(o) if o.properties.len() <= 32 => {
            let fields = crate::frontend::emitted_jsx::fields(o)?;
            if fields.len() != o.properties.len() || fields.contains_key("then") {
                return None;
            }
            for (name, e) in fields {
                writes.insert(
                    name.to_owned(),
                    vec![(bytes(e.span()), Term::lower(sem, e))],
                );
            }
            "record"
        }
        Expression::ArrayExpression(a) if a.elements.len() <= 32 => {
            let mut group = vec![];
            for item in &a.elements {
                group.push((bytes(item.span()), Term::lower(sem, item.as_expression()?)));
            }
            writes.insert(String::new(), group);
            "array"
        }
        Expression::NewExpression(n)
            if super::operations::unbound(sem, &n.callee)
                .is_some_and(super::operations::typed_array) =>
        {
            "typed_array"
        }
        _ => return None,
    };
    Some((result, writes))
}

fn builder(sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<(u32, Builder)> {
    let nodes = sem.nodes();
    if !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
    {
        return None;
    }
    let BindingPattern::BindingIdentifier(id) = &d.id else {
        return None;
    };
    let start = d.init.as_ref()?.without_parentheses();
    let slot = stable(sem.scoping(), id)?;
    let (result, mut writes) = initial(sem, start)?;
    let owner = nodes
        .ancestor_kinds(d.node_id.get())
        .take(32)
        .find_map(scope)?;
    let mut returned = false;
    let mut changed = false;
    for (i, r) in sem
        .scoping()
        .get_resolved_references(id.symbol_id.get()?)
        .enumerate()
    {
        if i >= 64 || nodes.ancestor_kinds(r.node_id()).take(32).find_map(scope)? != owner {
            return None;
        }
        let pos = nodes.kind(r.node_id()).span();
        match nodes.parent_kind(r.node_id()) {
            AstKind::ReturnStatement(ret) if ret.argument.as_ref()?.span() == pos => {
                returned = true;
            }
            AstKind::ComputedMemberExpression(m)
                if result == "array"
                    && m.object.span() == pos
                    && matches!(
                        nodes.parent_kind(m.node_id.get()),
                        AstKind::LogicalExpression(_)
                            | AstKind::BinaryExpression(_)
                            | AstKind::VariableDeclarator(_)
                            | AstKind::ReturnStatement(_)
                    ) => {}
            AstKind::ForOfStatement(f) if result == "array" && f.right.span() == pos => (),
            AstKind::StaticMemberExpression(m) if !m.optional && m.object.span() == pos => {
                let key = m.property.name.as_str();
                let usage = nodes.parent_kind(m.node_id.get());
                if result == "typed_array"
                    && key == "set"
                    && matches!(usage,AstKind::CallExpression(c) if !c.optional && c.callee.span()==m.span)
                {
                    changed = true;
                } else if result == "array" && key == "push" {
                    let AstKind::CallExpression(c) = usage else {
                        return None;
                    };
                    if c.optional || c.callee.span() != m.span || c.arguments.len() > 16 {
                        return None;
                    }
                    changed = true;
                    for arg in &c.arguments {
                        writes
                            .get_mut("")?
                            .push((bytes(arg.span()), Term::lower(sem, arg.as_expression()?)));
                    }
                } else if result == "record"
                    && let AstKind::AssignmentExpression(a) = usage
                    && a.left.span() == m.span
                    && a.operator.as_str() == "="
                {
                    changed = true;
                    writes
                        .get_mut(key)?
                        .push((bytes(a.span), Term::lower(sem, &a.right)));
                } else if !(key == "length" && result == "array" || writes.contains_key(key))
                    || !matches!(
                        usage,
                        AstKind::BinaryExpression(_)
                            | AstKind::IfStatement(_)
                            | AstKind::VariableDeclarator(_)
                            | AstKind::ReturnStatement(_)
                    )
                {
                    return None;
                }
            }
            _ => return None,
        }
    }
    (changed || returned).then_some((
        slot,
        Builder {
            span: bytes(d.span),
            result,
            writes,
        },
    ))
}

impl Bindings {
    pub(super) fn builder(&mut self, sem: &Semantic<'_>, d: &VariableDeclarator<'_>) {
        if self
            .profile
            .is_some_and(|p| p.standard_globals && p.standard_collections)
            && let Some((slot, summary)) = builder(sem, d)
        {
            self.defs.builders.insert(slot, summary);
        }
    }
}

impl Evaluation<'_> {
    pub(super) fn built(
        &mut self,
        path: &str,
        slot: u32,
        frame: &Frame<'_>,
        depth: u8,
        parts: &[Part],
    ) -> Result<Kind, String> {
        let Some(b) = self.sites.modules[path].defs.builders.get(&slot) else {
            return Ok(UNKNOWN);
        };
        if !self.record(path, b.span, "allocation")? || !self.record(path, b.span, "global")? {
            return Ok(UNKNOWN);
        }
        if matches!(b.result, "array" | "typed_array")
            && !self.record(path, b.span, "collection")?
        {
            return Ok(UNKNOWN);
        }
        let Some((step, tail)) = parts.split_first() else {
            return Ok(b.result);
        };
        let key = match step {
            Part::Field(name) if b.result == "record" => name.as_str(),
            Part::Each if b.result == "array" => "",
            _ => return Ok(UNKNOWN),
        };
        let Some(items) = b.writes.get(key) else {
            return Ok(UNKNOWN);
        };
        let mut result = None;
        for (span, value) in items {
            if !self.record(path, *span, "field")? {
                return Ok(UNKNOWN);
            }
            let k = self.trace_value(path, value, tail, frame, depth + 1)?;
            if k == UNKNOWN || result.is_some_and(|r| r != k) {
                return Ok(UNKNOWN);
            }
            result = Some(k);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}
