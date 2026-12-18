use super::{
    BTreeMap, Index,
    consumption::{Site, handler_alignment, then},
    range, reactions,
};
use crate::frontend::bindings;
use oxc_ast::{
    AstKind,
    ast::{CallExpression, ImportDeclarationSpecifier, Program, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, Span};
use serde::Serialize;

type Parsed<'a> = (&'a Program<'a>, &'a Semantic<'a>);

#[derive(Serialize)]
pub(super) struct Plan {
    pub(super) helper: String,
    imported: [u32; 2],
    registrations: Vec<Registration>,
}

#[derive(Serialize)]
struct Registration {
    producer: String,
    expressions: [[u32; 2]; 2],
    caught: bool,
}

fn dependency<'a>(path: &str, trees: &'a [Index; 2], helper: &str) -> Option<&'a str> {
    let [a, b] = trees.each_ref().map(|tree| &tree[path]);
    if trees[0].contains_key(helper)
        || !trees[1][helper].requests.is_empty()
        || !a.barriers.is_empty()
        || !b.barriers.is_empty()
    {
        return None;
    }
    let extra = b
        .requests
        .iter()
        .position(|r| r.target.as_deref() == Some(helper))?;
    let edge = &b.requests[extra];
    (edge.kind == "import"
        && a.requests
            .iter()
            .eq(b.requests[..extra].iter().chain(&b.requests[extra + 1..])))
    .then_some(&edge.specifier)
}

fn fresh_import(
    [(_, before), (program, after)]: [Parsed<'_>; 2],
    from: &str,
    uses: usize,
) -> Option<Span> {
    let decl = program.body.iter().find_map(|s| match s {
        Statement::ImportDeclaration(d) if d.source.value.as_str() == Some(from) => Some(d),
        _ => None,
    })?;
    let [ImportDeclarationSpecifier::ImportSpecifier(spec)] = decl.specifiers.as_ref()?.as_slice()
    else {
        return None;
    };
    let local = &spec.local;
    if before
        .nodes()
        .iter()
        .any(|node| matches!(node.kind(),AstKind::IdentifierReference(id) if id.name==local.name))
        || after
            .scoping()
            .get_resolved_references(local.symbol_id.get()?)
            .count()
            != uses
    {
        return None;
    }
    Some(decl.span)
}

fn call<'a>(sem: &'a Semantic<'a>, at: [u32; 2]) -> Option<&'a CallExpression<'a>> {
    sem.nodes().iter().find_map(|node| match node.kind() {
        AstKind::CallExpression(c) if range(c.span) == at => Some(c),
        _ => None,
    })
}

fn standalone(sem: &Semantic<'_>, c: &CallExpression<'_>) -> Option<()> {
    let nodes = sem.nodes();
    let mut parent = nodes.parent_kind(c.node_id.get());
    if let AstKind::UnaryExpression(u) = parent
        && u.operator.as_str() == "void"
    {
        parent = nodes.parent_kind(u.node_id.get());
    }
    let AstKind::ExpressionStatement(stmt) = parent else {
        return None;
    };
    if !matches!(
        nodes.parent_kind(stmt.node_id.get()),
        AstKind::FunctionBody(_) | AstKind::BlockStatement(_) | AstKind::Program(_)
    ) {
        return None;
    }
    stmt.span
        .source_text(sem.source_text())
        .ends_with(';')
        .then_some(())
}

fn registration<'a>([a, b]: [&'a Semantic<'a>; 2], site: &Site) -> Option<Registration> {
    let producer = site.reactions.as_ref()?.provider()?;
    let old = call(a, site.original?)?;
    let new = call(b, site.call)?;
    let pending = then(old)?;
    let input = new.arguments.first()?.as_expression()?;
    if !pending.content_eq(input)
        || pending.span().source_text(a.source_text()) != input.span().source_text(b.source_text())
        || handler_alignment(&old.arguments, &new.arguments[1..], [a, b]) == "unresolved"
    {
        return None;
    }
    let (left, right, caught) = match (reactions::chain(a, old), reactions::chain(b, new)) {
        (Some(x), Some(y))
            if handler_alignment(&x.arguments, &y.arguments, [a, b]) != "unresolved" =>
        {
            (x, y, true)
        }
        (None, None) => (old, new, false),
        _ => return None,
    };
    standalone(a, left)?;
    standalone(b, right)?;
    Some(Registration {
        producer: producer.into(),
        expressions: [range(left.span), range(right.span)],
        caught,
    })
}

#[derive(PartialEq)]
struct Context {
    bytes: String,
    reactions: Vec<(usize, usize)>,
    statements: Vec<usize>,
}

fn context(
    (program, sem): Parsed<'_>,
    omit: Option<Span>,
    slots: &[Registration],
    side: usize,
) -> Option<Context> {
    let text = sem.source_text();
    let mut edits = BTreeMap::new();
    for (i, slot) in slots.iter().enumerate() {
        let [start, end] = slot.expressions[side];
        if edits.insert(start, (end, Some(i))).is_some() {
            return None;
        }
    }
    for offset in bindings::offsets(text, sem) {
        if edits
            .range(..=offset)
            .next_back()
            .is_none_or(|(_, (end, _))| *end <= offset)
        {
            edits.insert(offset, (offset + 1, None));
        }
    }
    let mut result = Context {
        bytes: String::with_capacity(text.len()),
        reactions: Vec::with_capacity(slots.len()),
        statements: Vec::with_capacity(program.body.len()),
    };
    let mut edits = edits.into_iter().peekable();
    for statement in &program.body {
        let span = statement.span();
        if Some(span) == omit {
            continue;
        }
        let mut start = span.start;
        while let Some((at, (end, index))) = edits.next_if(|(at, _)| *at < span.end) {
            result
                .bytes
                .push_str(text.get(start as usize..at as usize)?);
            if let Some(i) = index {
                result.reactions.push((result.bytes.len(), i));
            }
            start = end;
        }
        result
            .bytes
            .push_str(text.get(start as usize..span.end as usize)?);
        result.statements.push(result.bytes.len());
    }
    edits.next().is_none().then_some(result)
}

pub(super) fn check(
    path: &str,
    trees: &[Index; 2],
    parsed: [Parsed<'_>; 2],
    sites: &[Site],
) -> Option<Plan> {
    let helper = &sites.first()?.helper;
    let from = dependency(path, trees, helper)?;
    let imported = fresh_import(parsed, from, sites.len())?;
    let [(a, before), (b, after)] = parsed;
    if sites.iter().any(|s| s.helper != *helper)
        || a.hashbang.is_some()
        || b.hashbang.is_some()
        || !a.directives.content_eq(&b.directives)
        || !a.directives.iter().zip(&b.directives).all(|(x, y)| {
            x.span.source_text(before.source_text()) == y.span.source_text(after.source_text())
        })
    {
        return None;
    }
    let registrations = sites
        .iter()
        .map(|s| registration([before, after], s))
        .collect::<Option<Vec<_>>>()?;
    if context(parsed[0], None, &registrations, 0)?
        != context(parsed[1], Some(imported), &registrations, 1)?
    {
        return None;
    }
    Some(Plan {
        helper: helper.clone(),
        imported: range(imported),
        registrations,
    })
}
