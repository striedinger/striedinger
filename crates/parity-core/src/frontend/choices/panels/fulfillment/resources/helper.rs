use super::{Bytes, Loop, range};
use crate::frontend::emitted_jsx::{call, exported, inspect, read, stable};
use oxc_ast::ast::{
    BindingPattern, ChainElement, Expression, ForOfStatement, ForStatementLeft, Statement,
    VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Helper {
    declaration: Bytes,
    streams: Option<Bytes>,
    tracks: Option<Bytes>,
    stops: Vec<Bytes>,
    pub mode: Loop,
}

fn binding(s: &Semantic<'_>, stmt: &ForOfStatement<'_>) -> Option<u32> {
    let ForStatementLeft::VariableDeclaration(d) = &stmt.left else {
        return None;
    };
    let [item] = d.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &item.id else {
        return None;
    };
    if stmt.r#await || d.kind != VariableDeclarationKind::Const || item.init.is_some() {
        return None;
    }
    stable(s.scoping(), id)
}

fn items<'a>(body: &'a Statement<'a>) -> &'a [Statement<'a>] {
    match body {
        Statement::BlockStatement(block) => &block.body,
        _ => std::slice::from_ref(body),
    }
}

fn traversal(s: &Semantic<'_>, e: &Expression<'_>, key: u32) -> Option<Bytes> {
    let Expression::LogicalExpression(coalesce) = e.without_parentheses() else {
        return None;
    };
    let Expression::ArrayExpression(fallback) = coalesce.right.without_parentheses() else {
        return None;
    };
    let Expression::ChainExpression(chain) = coalesce.left.without_parentheses() else {
        return None;
    };
    let ChainElement::CallExpression(c) = &chain.expression else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = &c.callee else {
        return None;
    };
    (coalesce.operator.as_str() == "??"
        && fallback.elements.is_empty()
        && !c.optional
        && c.arguments.is_empty()
        && m.optional
        && m.property.name == "getTracks"
        && read(s.scoping(), &m.object)? == key)
        .then_some(range(c.span))
}

fn stop<'a>(s: &Semantic<'_>, stmt: &'a Statement<'a>, key: u32) -> Option<Bytes> {
    let c = call(stmt)?;
    let Expression::StaticMemberExpression(m) = &c.callee else {
        return None;
    };
    (!m.optional
        && c.arguments.is_empty()
        && m.property.name == "stop"
        && read(s.scoping(), &m.object)? == key)
        .then_some(range(c.span))
}

pub(super) fn extract(text: &str, name: &str) -> Option<Helper> {
    inspect(text, |p, s| {
        let f = exported(p).find(|f| f.id.as_ref().is_some_and(|id| id.name == name))?;
        stable(s.scoping(), f.id.as_ref()?)?;
        let [param] = f.params.items.as_slice() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(id) = &param.pattern else {
            return None;
        };
        if f.r#async || f.params.rest.is_some() || param.initializer.is_some() {
            return None;
        }
        let input = stable(s.scoping(), id)?;
        let body = f.body.as_ref()?.statements.as_slice();
        let declaration = range(f.span);
        if body.is_empty() {
            return Some(Helper {
                declaration,
                streams: None,
                tracks: None,
                stops: vec![],
                mode: Loop::None,
            });
        }
        let [Statement::ForOfStatement(outer)] = body else {
            return None;
        };
        if read(s.scoping(), &outer.right)? != input {
            return None;
        }
        let stream = binding(s, outer)?;
        let [Statement::ForOfStatement(inner)] = items(&outer.body) else {
            return None;
        };
        let track = binding(s, inner)?;
        let tracks = traversal(s, &inner.right, stream)?;
        let (first, rest) = items(&inner.body).split_first()?;
        let mut stops = vec![stop(s, first, track)?];
        let mode = match rest {
            [] => Loop::All,
            [Statement::BreakStatement(b)] if b.label.is_none() => Loop::First,
            [second] => {
                stops.push(stop(s, second, track)?);
                Loop::Twice
            }
            _ => return None,
        };
        Some(Helper {
            declaration,
            streams: Some(range(outer.span)),
            tracks: Some(tracks),
            stops,
            mode,
        })
    })
    .ok()?
}
