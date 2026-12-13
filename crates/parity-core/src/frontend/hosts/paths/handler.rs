use super::{
    Bytes, Expr, Hook, Module, call, constant, fields, range, read, stable, state, view::Edge,
};
use crate::frontend::emitted_jsx::imported;
use oxc_ast::ast::{AssignmentTarget, BindingPattern, Expression, Function, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Action {
    listener: Bytes,
    invocation: Bytes,
    declaration: Bytes,
    request: Bytes,
    fulfilled: Bytes,
    early_exits: Vec<Bytes>,
    retained: Option<Bytes>,
    stream_commit: Bytes,
    method_call: Bytes,
}

fn local<'a>(s: &Semantic<'_>, body: &'a [Statement<'a>], key: u32) -> Option<&'a Function<'a>> {
    body.iter().find_map(|stmt| {
        let Statement::FunctionDeclaration(f) = stmt else {
            return None;
        };
        (!f.generator && stable(s.scoping(), f.id.as_ref()?)? == key).then_some(f.as_ref())
    })
}

fn media<'a>(s: &Semantic<'_>, stmt: &'a Statement<'a>) -> Option<(u32, Bytes, Bytes)> {
    let decl = constant(stmt)?;
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    let Expression::AwaitExpression(a) = decl.init.as_ref()?.without_parentheses() else {
        return None;
    };
    let Expression::CallExpression(c) = a.argument.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(method) = &c.callee else {
        return None;
    };
    let Expression::StaticMemberExpression(devices) = &method.object else {
        return None;
    };
    let Expression::Identifier(global) = &devices.object else {
        return None;
    };
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    arg.as_expression()?;
    if c.optional
        || method.optional
        || devices.optional
        || method.property.name != "getUserMedia"
        || devices.property.name != "mediaDevices"
        || global.name != "navigator"
        || s.scoping()
            .get_reference(global.reference_id.get()?)
            .symbol_id()
            .is_some()
    {
        return None;
    }
    Some((stable(s.scoping(), id)?, range(c.span), range(id.span)))
}

fn prerequisite(stmt: &Statement<'_>, guards: &mut Vec<Bytes>) -> Option<()> {
    match stmt {
        Statement::ExpressionStatement(_) => Some(()),
        Statement::VariableDeclaration(_) if constant(stmt).is_some() => Some(()),
        Statement::IfStatement(i) if i.alternate.is_none() && guards.len() < 8 => {
            let exits = match &i.consequent {
                Statement::ReturnStatement(_) => true,
                Statement::BlockStatement(b) => {
                    matches!(b.body.last(), Some(Statement::ReturnStatement(_)))
                }
                _ => false,
            };
            if !exits {
                return None;
            }
            guards.push(range(i.test.span()));
            Some(())
        }
        _ => None,
    }
}

fn listener_call(listener: Expr<'_>) -> Option<Expr<'_>> {
    let Expression::FunctionExpression(f) = listener.without_parentheses() else {
        return None;
    };
    let [Statement::ExpressionStatement(stmt)] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    if f.generator || f.r#async || !f.params.items.is_empty() || f.params.rest.is_some() {
        return None;
    }
    Some(match stmt.expression.without_parentheses() {
        Expression::UnaryExpression(u) if u.operator.as_str() == "void" => {
            u.argument.without_parentheses()
        }
        e => e,
    })
}

fn retain<'a>(
    s: &Semantic<'_>,
    body: &'a [Statement<'a>],
    stmt: &'a Statement<'a>,
    value: u32,
) -> Option<Bytes> {
    let Statement::ExpressionStatement(statement) = stmt else {
        return None;
    };
    let Expression::AssignmentExpression(a) = statement.expression.without_parentheses() else {
        return None;
    };
    let AssignmentTarget::StaticMemberExpression(m) = &a.left else {
        return None;
    };
    let scope = s.scoping();
    if a.operator.as_str() != "=" || m.property.name != "current" || read(scope, &a.right)? != value
    {
        return None;
    }
    let key = read(scope, &m.object)?;
    body.iter().filter_map(constant).find_map(|decl| {
        let BindingPattern::BindingIdentifier(id) = &decl.id else {
            return None;
        };
        let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        (stable(scope, id)? == key
            && !c.optional
            && imported(s, &c.callee)? == ("react", "useRef")
            && matches!(arg.as_expression()?, Expression::NullLiteral(_)))
        .then_some(range(a.span))
    })
}

pub(super) fn action<'a>(
    s: &Semantic<'_>,
    body: &'a [Statement<'a>],
    listener: Expr<'a>,
    setter: u32,
    hook: u32,
) -> Option<(Action, String)> {
    let scope = s.scoping();
    let Expression::CallExpression(invoke) = listener_call(listener)? else {
        return None;
    };
    let f = local(s, body, read(scope, &invoke.callee)?)?;
    if invoke.optional
        || !invoke.arguments.is_empty()
        || !f.r#async
        || !f.params.items.is_empty()
        || f.params.rest.is_some()
    {
        return None;
    }
    let mut early_exits = vec![];
    let mut steps = f.body.as_ref()?.statements.as_slice();
    if let Some((Statement::TryStatement(t), prefix)) = steps.split_last() {
        if t.finalizer.is_some() {
            return None;
        }
        for stmt in prefix {
            prerequisite(stmt, &mut early_exits)?;
        }
        steps = &t.block.body;
    }
    let (first, mut rest) = steps.split_first()?;
    let (value, request, fulfilled) = media(s, first)?;
    while let [stmt @ Statement::IfStatement(_), tail @ ..] = rest {
        prerequisite(stmt, &mut early_exits)?;
        rest = tail;
    }
    let retained = retain(s, body, rest.first()?, value);
    if retained.is_some() {
        rest = &rest[1..];
    }
    let [set, next, ..] = rest else { return None };
    let commit = call(set)?;
    let start = call(next)?;
    let Expression::StaticMemberExpression(method) = &start.callee else {
        return None;
    };
    for c in [commit, start] {
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        if read(scope, arg.as_expression()?)? != value {
            return None;
        }
    }
    if read(scope, &commit.callee)? != setter
        || read(scope, &method.object)? != hook
        || method.optional
        || method.property.name.len() > 256
    {
        return None;
    }
    Some((
        Action {
            listener: range(listener.span()),
            invocation: range(invoke.span),
            declaration: range(f.span),
            request,
            fulfilled,
            early_exits,
            retained,
            stream_commit: range(commit.span),
            method_call: range(start.span),
        },
        method.property.name.to_string(),
    ))
}

fn literal(e: Expr<'_>) -> Option<String> {
    let Expression::StringLiteral(value) = e.without_parentheses() else {
        return None;
    };
    let text = value.value.as_str()?;
    (text.len() <= 256).then(|| text.into())
}

pub(super) fn hook<'a>(
    module: Module,
    s: &'a Semantic<'a>,
    f: &'a Function<'a>,
    edge: &Edge,
) -> Option<Hook> {
    let (Statement::ReturnStatement(ret), body) = f.body.as_ref()?.statements.split_last()? else {
        return None;
    };
    let Expression::ObjectExpression(obj) = ret.argument.as_ref()?.without_parentheses() else {
        return None;
    };
    let props = fields(obj)?;
    let scope = s.scoping();
    let field = read(scope, props.get(edge.field.as_str())?)?;
    let cell = body
        .iter()
        .filter_map(|stmt| state(s, stmt))
        .find(|c| c.key == field)?;
    let initial = literal(cell.initial)?;
    let method = local(s, body, read(scope, props.get(edge.method.as_str())?)?)?;
    let [param] = method.params.items.as_slice() else {
        return None;
    };
    if method.r#async
        || param.initializer.is_some()
        || method.params.rest.is_some()
        || !matches!(param.pattern, BindingPattern::BindingIdentifier(_))
        || initial != edge.idle
    {
        return None;
    }
    let (last, prefix) = method.body.as_ref()?.statements.split_last()?;
    if prefix.iter().any(|stmt| {
        !matches!(
            stmt,
            Statement::ExpressionStatement(_) | Statement::VariableDeclaration(_)
        )
    }) {
        return None;
    }
    let commit = call(last)?;
    let [arg] = commit.arguments.as_slice() else {
        return None;
    };
    let next = literal(arg.as_expression()?)?;
    if read(scope, &commit.callee)? != cell.setter || next == initial {
        return None;
    }
    Some(Hook {
        module,
        state: cell.site,
        field: edge.field.clone(),
        initial,
        method: edge.method.clone(),
        action: range(method.span),
        commit: range(commit.span),
        next,
        returned: range(obj.span),
    })
}
