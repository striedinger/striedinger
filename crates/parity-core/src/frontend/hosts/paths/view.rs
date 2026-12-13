use super::{
    Bytes, Context, Expr, Request, children, constant, element, handler, imported, range, read,
    stable, state,
};
use crate::frontend::emitted_jsx::record_slot;
use oxc_ast::ast::{BindingPattern, ConditionalExpression, Expression, Function, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Gate {
    stream_state: Bytes,
    hook_call: Bytes,
    active: Bytes,
    conditional: Bytes,
    child: Bytes,
    forwarded: Bytes,
    trigger_conditional: Bytes,
    trigger: Bytes,
}

pub(super) struct Edge {
    pub export: String,
    pub declaration: Bytes,
    pub gate: Gate,
    pub handler: handler::Action,
    pub trigger: Request,
    pub hook: Request,
    pub field: String,
    pub idle: String,
    pub method: String,
}

struct Guard {
    active: u32,
    stream: u32,
    conditional: Bytes,
    child: Bytes,
    forwarded: Bytes,
}

struct Flag {
    key: u32,
    field: String,
    idle: String,
    site: Bytes,
}

fn flag(s: &Semantic<'_>, stmt: &Statement<'_>, active: u32) -> Option<Flag> {
    let decl = constant(stmt)?;
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    if stable(s.scoping(), id)? != active {
        return None;
    }
    let Expression::BinaryExpression(b) = decl.init.as_ref()?.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = b.left.without_parentheses() else {
        return None;
    };
    let Expression::StringLiteral(init) = b.right.without_parentheses() else {
        return None;
    };
    let idle = init.value.as_str()?;
    if m.optional || m.property.name.len() > 256 || idle.len() > 256 || b.operator.as_str() != "!=="
    {
        return None;
    }
    Some(Flag {
        key: read(s.scoping(), &m.object)?,
        field: m.property.name.to_string(),
        idle: idle.into(),
        site: range(b.span),
    })
}

fn guard<'a>(
    ctx: &Context<'_, '_>,
    s: &'a Semantic<'a>,
    branch: &'a ConditionalExpression<'a>,
) -> Option<Guard> {
    let Expression::LogicalExpression(test) = branch.test.without_parentheses() else {
        return None;
    };
    if test.operator.as_str() != "&&"
        || !matches!(
            branch.alternate.without_parentheses(),
            Expression::NullLiteral(_)
        )
    {
        return None;
    }
    let stream = read(s.scoping(), &test.right)?;
    let active = read(s.scoping(), &test.left)?;
    let yes = branch.consequent.without_parentheses();
    let (tag, props) = element(s, yes)?;
    let child = if imported(s, tag) == Some(("react/jsx-runtime", "Fragment")) {
        let Expression::ArrayExpression(items) = props.get("children")?.without_parentheses()
        else {
            return None;
        };
        items
            .elements
            .first()?
            .as_expression()?
            .without_parentheses()
    } else {
        yes
    };
    let (tag, props) = element(s, child)?;
    let target = ctx.target(s, tag)?;
    let forwarded = props.get(ctx.prop)?;
    if target.path != ctx.child
        || target.export != ctx.export
        || read(s.scoping(), forwarded)? != stream
    {
        return None;
    }
    Some(Guard {
        active,
        stream,
        conditional: range(branch.span),
        child: range(child.span()),
        forwarded: range(forwarded.span()),
    })
}

fn trigger<'a>(
    ctx: &Context<'_, '_>,
    s: &'a Semantic<'a>,
    branch: &'a ConditionalExpression<'a>,
    active: u32,
) -> Option<(Request, Bytes, Expr<'a>)> {
    if read(s.scoping(), &branch.test)? != active
        || !matches!(
            branch.consequent.without_parentheses(),
            Expression::NullLiteral(_)
        )
    {
        return None;
    }
    let node = branch.alternate.without_parentheses();
    let (tag, props) = element(s, node)?;
    Some((
        ctx.target(s, tag)?,
        range(node.span()),
        *props.get("onClick")?,
    ))
}

pub(super) fn edge<'a>(
    ctx: &Context<'_, '_>,
    s: &'a Semantic<'a>,
    f: &'a Function<'a>,
) -> Option<Edge> {
    let id = f.id.as_ref()?;
    stable(s.scoping(), id)?;
    if f.r#async || id.name.len() > 256 {
        return None;
    }
    let body = &f.body.as_ref()?.statements;
    let mut branches = vec![];
    children(f, s, |e| {
        if let Expression::ConditionalExpression(branch) = e {
            branches.push(branch.as_ref());
        }
    })?;
    let mut guards = branches.iter().filter_map(|b| guard(ctx, s, b));
    let selected = guards.next()?;
    if guards.next().is_some() {
        return None;
    }
    let mut triggers = branches
        .iter()
        .filter_map(|b| Some((range(b.span), trigger(ctx, s, b, selected.active)?)));
    let (trigger_conditional, (trigger, site, listener)) = triggers.next()?;
    if triggers.next().is_some() {
        return None;
    }
    let stream = body
        .iter()
        .filter_map(|stmt| state(s, stmt))
        .find(|cell| cell.key == selected.stream)?;
    if !matches!(stream.initial, Expression::NullLiteral(_)) {
        return None;
    }
    let flag = body
        .iter()
        .find_map(|stmt| flag(s, stmt, selected.active))?;
    let hook = body.iter().filter_map(constant).find_map(|decl| {
        let BindingPattern::BindingIdentifier(id) = &decl.id else {
            return None;
        };
        let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses() else {
            return None;
        };
        if c.optional || record_slot(s, id)? != flag.key {
            return None;
        }
        Some((ctx.target(s, &c.callee)?, range(c.span)))
    })?;
    let (handler, method) = handler::action(s, body, listener, stream.setter, flag.key)?;
    Some(Edge {
        export: id.name.to_string(),
        declaration: range(f.span),
        gate: Gate {
            stream_state: stream.site,
            hook_call: hook.1,
            active: flag.site,
            conditional: selected.conditional,
            child: selected.child,
            forwarded: selected.forwarded,
            trigger_conditional,
            trigger: site,
        },
        handler,
        trigger,
        hook: hook.0,
        field: flag.field,
        idle: flag.idle,
        method,
    })
}
