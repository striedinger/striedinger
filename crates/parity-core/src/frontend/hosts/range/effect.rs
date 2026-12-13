pub(super) mod replay;
use super::{Bytes, Expr, range};
use crate::frontend::emitted_jsx::{imported, stable};
use oxc_ast::ast::{
    BindingIdentifier, BindingPattern, CallExpression, ChainElement, Expression, Function,
    Statement, VariableDeclarationKind,
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Link {
    allocation: Bytes,
    setup: Bytes,
    capture: Bytes,
    frame: Option<Bytes>,
    write: Bytes,
    argument: Bytes,
}

impl Link {
    pub(super) fn matches(&self, other: &Self, sources: [&str; 2]) -> bool {
        let [[a, b], [c, d]] = [self.setup, other.setup];
        self.frame.is_some() == other.frame.is_some()
            && self.capture[0] - a == other.capture[0] - c
            && self.write[0] - a == other.write[0] - c
            && sources[0][a as usize..b as usize] == sources[1][c as usize..d as usize]
    }
}

fn read(scope: &Scoping, e: Expr<'_>) -> Option<u32> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let binding = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    Some(scope.symbol_span(binding).start)
}

fn constant<'a>(stmt: &'a Statement<'a>) -> Option<(&'a BindingIdentifier<'a>, Expr<'a>)> {
    let Statement::VariableDeclaration(d) = stmt else {
        return None;
    };
    let [decl] = d.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    (d.kind == VariableDeclarationKind::Const)
        .then_some((id, decl.init.as_ref()?.without_parentheses()))
}

fn write<'a>(
    scope: &Scoping,
    alias: u32,
    stmt: &'a Statement<'a>,
) -> Option<&'a CallExpression<'a>> {
    let Statement::ExpressionStatement(expr) = stmt else {
        return None;
    };
    let call = match expr.expression.without_parentheses() {
        Expression::CallExpression(c) => c,
        Expression::ChainExpression(chain) => {
            let ChainElement::CallExpression(c) = &chain.expression else {
                return None;
            };
            c
        }
        _ => return None,
    };
    let Expression::StaticMemberExpression(method) = &call.callee else {
        return None;
    };
    let Expression::StaticMemberExpression(parent) = method.object.without_parentheses() else {
        return None;
    };
    let [name, value] = call.arguments.as_slice() else {
        return None;
    };
    let Expression::StringLiteral(attr) = name.as_expression()?.without_parentheses() else {
        return None;
    };
    value.as_expression()?;
    (!call.optional
        && method.property.name == "setAttribute"
        && parent.property.name == "parentElement"
        && read(scope, &parent.object)? == alias
        && attr.value == "aria-valuenow")
        .then_some(call)
}

fn scheduled(scope: &Scoping, callback: u32, stmt: &Statement<'_>) -> Option<Bytes> {
    let Statement::ExpressionStatement(expr) = stmt else {
        return None;
    };
    let e = match expr.expression.without_parentheses() {
        Expression::AssignmentExpression(a) if a.operator.as_str() == "=" => &a.right,
        other => other,
    };
    let Expression::CallExpression(call) = e.without_parentheses() else {
        return None;
    };
    let Expression::Identifier(id) = &call.callee else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    (!call.optional
        && id.name == "requestAnimationFrame"
        && scope
            .get_reference(id.reference_id.get()?)
            .symbol_id()
            .is_none()
        && read(scope, arg.as_expression()?)? == callback)
        .then_some(range(call.span))
}

fn inspect<'a>(
    scope: &Scoping,
    setup: &'a Function<'a>,
    slot: u32,
    allocation: Bytes,
) -> Option<Link> {
    let body = &setup.body.as_ref()?.statements;
    let mut candidate = None;
    for (idx, stmt) in body.iter().enumerate() {
        let Some((id, Expression::StaticMemberExpression(m))) = constant(stmt) else {
            continue;
        };
        if m.optional || m.property.name != "current" || read(scope, &m.object) != Some(slot) {
            continue;
        }
        let alias = stable(scope, id)?;
        let rest = &body[idx + 1..];
        for step in rest {
            let (frame, call) = if let Statement::FunctionDeclaration(f) = step {
                if f.r#async || f.generator {
                    continue;
                }
                let Some(callback) = f.id.as_ref().and_then(|id| stable(scope, id)) else {
                    continue;
                };
                let mut writes = f
                    .body
                    .as_ref()?
                    .statements
                    .iter()
                    .filter_map(|s| write(scope, alias, s));
                let Some(call) = writes.next() else { continue };
                if writes.next().is_some() {
                    return None;
                }
                let frame = rest.iter().find_map(|s| scheduled(scope, callback, s))?;
                (Some(frame), call)
            } else if let Some(c) = write(scope, alias, step) {
                (None, c)
            } else {
                continue;
            };
            let link = Link {
                allocation,
                setup: range(setup.span),
                capture: range(stmt.span()),
                frame,
                write: range(call.span),
                argument: range(call.arguments[1].span()),
            };
            if candidate.replace(link).is_some() {
                return None;
            }
        }
    }
    candidate
}

pub(super) fn link<'a>(
    semantic: &'a Semantic<'a>,
    f: &'a Function<'a>,
    reference: Expr<'a>,
) -> Option<Link> {
    let scope = semantic.scoping();
    let slot = read(scope, reference)?;
    let mut allocation = None;
    for stmt in &f.body.as_ref()?.statements {
        if let Some((id, Expression::CallExpression(c))) = constant(stmt)
            && stable(scope, id) == Some(slot)
            && imported(semantic, &c.callee) == Some(("react", "useRef"))
            && scope.get_resolved_references(id.symbol_id.get()?).count() == 2
        {
            allocation = Some(range(c.span));
        }
        if let Statement::ExpressionStatement(expr) = stmt
            && let Expression::CallExpression(c) = expr.expression.without_parentheses()
            && imported(semantic, &c.callee) == Some(("react", "useEffect"))
            && let Expression::FunctionExpression(setup) =
                c.arguments.first()?.as_expression()?.without_parentheses()
            && let Some(allocated) = allocation
            && let Some(link) = inspect(scope, setup, slot, allocated)
        {
            return Some(link);
        }
    }
    None
}
