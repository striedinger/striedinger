use super::{
    AsyncLibrary, Bytes, Output, binding, constant, exported, imported, project, range, read,
    record_slot, stable, view,
};
use crate::frontend::continuations::{Continuation, producer::parameter};
use crate::frontend::emitted_jsx::element;
use oxc_ast::ast::{
    Argument, BindingPattern, CallExpression, Expression, Function, Program, Statement,
};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize, PartialEq)]
pub(super) struct Target {
    pub path: String,
    pub export: String,
    pub prop: String,
}

#[derive(Serialize)]
pub(super) struct Owner {
    pub name: String,
    path: String,
    sha256: String,
    declaration: Bytes,
    effect: Bytes,
    registration: Bytes,
    handler: Bytes,
    early_exits: Vec<Bytes>,
    update: Bytes,
    state: Bytes,
    read: Bytes,
    element: Bytes,
    prop_value: Bytes,
    pub target: Target,
}

fn direct<'a>(stmt: &'a Statement<'a>) -> Option<&'a CallExpression<'a>> {
    let Statement::ExpressionStatement(s) = stmt else {
        return None;
    };
    let Expression::CallExpression(call) = s.expression.without_parentheses() else {
        return None;
    };
    (!call.optional).then_some(call)
}

struct Dispatch {
    effect: Bytes,
    setter: u32,
    update: Bytes,
    early_exits: Vec<Bytes>,
}

fn setter(f: &Function<'_>, semantic: &Semantic<'_>, effect: Bytes) -> Option<Dispatch> {
    let mut early_exits = vec![];
    let scope = semantic.scoping();
    let BindingPattern::BindingIdentifier(value) = &f.params.items.first()?.pattern else {
        return None;
    };
    record_slot(semantic, value)?;
    for stmt in &f.body.as_ref()?.statements {
        if let Statement::IfStatement(guard) = stmt
            && guard.alternate.is_none()
        {
            let exit = match &guard.consequent {
                Statement::BlockStatement(b) => b.body.last()?,
                s => s,
            };
            if !matches!(exit, Statement::ReturnStatement(_)) || early_exits.len() >= 8 {
                return None;
            }
            early_exits.push(range(guard.span));
            continue;
        }
        let call = direct(stmt)?;
        let [arg] = call.arguments.as_slice() else {
            return None;
        };
        if parameter(f, scope, arg.as_expression()?) != Some(0) {
            return None;
        }
        return Some(Dispatch {
            effect,
            setter: read(scope, &call.callee)?,
            update: range(call.span),
            early_exits,
        });
    }
    None
}

fn registration<'a>(
    call: &'a CallExpression<'a>,
    expected: Bytes,
) -> Option<&'a CallExpression<'a>> {
    if range(call.span) == expected {
        return Some(call);
    }
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return None;
    };
    let Expression::CallExpression(inner) = &m.object else {
        return None;
    };
    (!m.optional && m.property.name == "catch" && range(inner.span) == expected).then_some(inner)
}

fn effect(
    body: &[Statement<'_>],
    semantic: &Semantic<'_>,
    site: &Continuation,
    index: usize,
) -> Option<Dispatch> {
    for stmt in body {
        let Some(call) = direct(stmt) else { continue };
        if imported(semantic, &call.callee) != Some(("react", "useEffect")) {
            continue;
        }
        let Some(Argument::FunctionExpression(run)) = call.arguments.first() else {
            continue;
        };
        if run.r#async || run.generator {
            continue;
        }
        for s in &run.body.as_ref()?.statements {
            let Some(reg) = direct(s).and_then(|c| registration(c, site.calls[index])) else {
                continue;
            };
            let Argument::FunctionExpression(f) = reg.arguments.get(index)? else {
                return None;
            };
            if range(f.span) != *site.callbacks[index].first()? || f.r#async || f.generator {
                return None;
            }
            return setter(f, semantic, range(call.span));
        }
    }
    None
}

fn state(
    body: &[Statement<'_>],
    semantic: &Semantic<'_>,
    update: &Dispatch,
) -> Option<(Bytes, u32)> {
    let scope = semantic.scoping();
    for stmt in body {
        let Some(decl) = constant(stmt) else { continue };
        let (BindingPattern::ArrayPattern(pair), Some(Expression::CallExpression(init))) =
            (&decl.id, &decl.init)
        else {
            continue;
        };
        let [
            Some(BindingPattern::BindingIdentifier(value)),
            Some(BindingPattern::BindingIdentifier(set)),
        ] = pair.elements.as_slice()
        else {
            continue;
        };
        if stable(scope, set) != Some(update.setter) {
            continue;
        }
        if pair.rest.is_some()
            || init.optional
            || decl.span.start >= update.effect[0]
            || imported(semantic, &init.callee) != Some(("react", "useState"))
        {
            return None;
        }
        if scope.get_resolved_references(set.symbol_id.get()?).count() != 1 {
            return None;
        }
        return Some((range(decl.span), record_slot(semantic, value)?));
    }
    None
}

fn project_state(
    body: &[Statement<'_>],
    semantic: &Semantic<'_>,
    slot: u32,
    record: &str,
) -> Option<(Bytes, u32)> {
    let mut found = None;
    for s in body {
        let Some(decl) = constant(s) else { continue };
        if decl.init.as_ref().and_then(|e| read(semantic.scoping(), e)) != Some(slot) {
            continue;
        }
        let Some(id) = binding(&decl.id, record) else {
            continue;
        };
        if found
            .replace((range(decl.span), record_slot(semantic, id)?))
            .is_some()
        {
            return None;
        }
    }
    found
}

pub(super) fn link(
    program: &Program<'_>,
    semantic: &Semantic<'_>,
    site: &Continuation,
    index: usize,
    output: &Output,
    lib: &AsyncLibrary<'_>,
    text: &str,
) -> Option<Owner> {
    let scope = semantic.scoping();
    for f in exported(program) {
        if f.r#async {
            continue;
        }
        let body = &f.body.as_ref()?.statements;
        let Some(update) = effect(body, semantic, site, index) else {
            continue;
        };
        let id = f.id.as_ref()?;
        stable(scope, id)?;
        let (state, slot) = state(body, semantic, &update)?;
        let (read_span, prop) = project_state(body, semantic, slot, &output.record)?;
        let mut targets = vec![];
        view::children(f, semantic, |expr| {
            let Some((tag, props)) = element(semantic, expr) else {
                return;
            };
            let Some((request, export)) = imported(semantic, tag) else {
                return;
            };
            let Ok(path) =
                project::resolve(&lib.files, &BTreeMap::new(), &site.caller, request, false)
            else {
                return;
            };
            for (key, value) in props {
                if read(scope, value) == Some(prop) && !matches!(key, "key" | "ref" | "children") {
                    targets.push((
                        Target {
                            path: path.clone(),
                            export: export.to_string(),
                            prop: key.into(),
                        },
                        view::span(expr),
                        view::span(value),
                    ));
                }
            }
        })?;
        let [(target, element, prop_value)] = targets.try_into().ok()?;
        return Some(Owner {
            path: site.caller.clone(),
            sha256: crate::sha256(text.as_bytes()),
            name: id.name.to_string(),
            declaration: range(f.span),
            registration: site.calls[index],
            handler: *site.callbacks[index].first()?,
            effect: update.effect,
            early_exits: update.early_exits,
            update: update.update,
            state,
            read: read_span,
            element,
            prop_value,
            target,
        });
    }
    None
}
