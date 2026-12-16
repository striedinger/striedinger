use super::{Bytes, Named, constant, exported, range, stable};
use crate::{
    evaluation::Expr,
    frontend::{emitted_jsx::inspect, evaluation, project, prop_links::Files},
};
use oxc_ast::ast::{BindingPattern, Declaration, Expression, Statement, VariableDeclarationKind};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
enum Body {
    Result(Expr),
    Raise(Expr),
    GuardError { value: Expr, message: String },
}

#[derive(Serialize, PartialEq)]
pub(super) struct Target {
    module: String,
    emitted_sha256: String,
    function: Bytes,
    body: Body,
}

#[derive(Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub(super) enum Link {
    Linked(Box<Target>),
    Unresolved(&'static str),
}

fn reference(sem: &Semantic<'_>, e: &Expression<'_>, slot: u32) -> Option<()> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let sc = sem.scoping();
    let sym = sc.get_reference(id.reference_id.get()?).symbol_id()?;
    (sc.symbol_span(sym).start == slot).then_some(())
}

fn global(sem: &Semantic<'_>, e: &Expression<'_>, name: &str) -> Option<()> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    (id.name == name
        && sem
            .scoping()
            .get_reference(id.reference_id.get()?)
            .symbol_id()
            .is_none())
    .then_some(())
}

fn guarded(sem: &Semantic<'_>, statements: &[Statement<'_>]) -> Option<Body> {
    let [
        first,
        Statement::IfStatement(branch),
        Statement::ReturnStatement(ret),
    ] = statements
    else {
        return None;
    };
    let d = constant(first)?;
    let BindingPattern::BindingIdentifier(b) = &d.id else {
        return None;
    };
    let slot = stable(sem.scoping(), b)?;
    reference(sem, ret.argument.as_ref()?, slot)?;
    let Expression::UnaryExpression(test) = branch.test.without_parentheses() else {
        return None;
    };
    if test.operator.as_str() != "!" || branch.alternate.is_some() {
        return None;
    }
    reference(sem, &test.argument, slot)?;
    let Statement::ThrowStatement(throw) = &branch.consequent else {
        return None;
    };
    let Expression::NewExpression(new) = throw.argument.without_parentheses() else {
        return None;
    };
    global(sem, &new.callee, "Error")?;
    let [arg] = new.arguments.as_slice() else {
        return None;
    };
    let Expression::StringLiteral(message) = arg.as_expression()?.without_parentheses() else {
        return None;
    };
    if message.span.size() > 256 {
        return None;
    }
    let token = message.span.source_text(sem.source_text()).to_owned();
    Some(Body::GuardError {
        value: evaluation::module(sem, d.init.as_ref()?)?,
        message: token,
    })
}

fn lower(sem: &Semantic<'_>, statements: &[Statement<'_>], changed: bool) -> Option<Body> {
    let value = if changed {
        evaluation::closed
    } else {
        evaluation::module
    };
    match statements {
        [Statement::ThrowStatement(t)] => value(sem, &t.argument).map(Body::Raise),
        [Statement::ReturnStatement(r)] => value(sem, r.argument.as_ref()?).map(Body::Result),
        _ if !changed => guarded(sem, statements),
        _ => None,
    }
}

fn external(request: &str) -> bool {
    request
        .as_bytes()
        .first()
        .is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'@')
        && project::safe(request)
        && !request
            .split('/')
            .any(|part| matches!(part, "" | "." | ".."))
}

fn surface(sem: &Semantic<'_>) -> Option<()> {
    for stmt in &sem.nodes().program().body {
        let vars = match stmt {
            Statement::ImportDeclaration(d)
                if d.phase.is_none()
                    && d.with_clause.is_none()
                    && external(d.source.value.as_str()?) =>
            {
                continue;
            }
            Statement::FunctionDeclaration(_) | Statement::EmptyStatement(_) => continue,
            Statement::VariableDeclaration(v) => v,
            Statement::ExportDeclaration(d) => match &d.declaration {
                Declaration::FunctionDeclaration(_) => continue,
                Declaration::VariableDeclaration(v) => v,
                _ => return None,
            },
            _ => return None,
        };
        if vars.kind != VariableDeclarationKind::Const {
            return None;
        }
        for decl in &vars.declarations {
            let BindingPattern::BindingIdentifier(id) = &decl.id else {
                return None;
            };
            stable(sem.scoping(), id)?;
            let expr = decl.init.as_ref()?.without_parentheses();
            if let Expression::CallExpression(call) = expr {
                if call.arguments.len() > 1 {
                    return None;
                }
                evaluation::direct(sem, call)?;
                if let Some(arg) = call.arguments.first() {
                    evaluation::closed(sem, arg.as_expression()?)?;
                }
            } else {
                evaluation::closed(sem, expr)?;
            }
        }
    }
    Some(())
}

fn target(module: &str, source: &str, name: &str, changed: bool) -> Option<Box<Target>> {
    inspect(source, |program, sem| {
        surface(sem)?;
        let f = exported(program).find(|f| f.id.as_ref().is_some_and(|id| id.name == name))?;
        stable(sem.scoping(), f.id.as_ref()?)?;
        if f.r#async || !f.params.items.is_empty() || f.params.rest.is_some() {
            return None;
        }
        let body = lower(sem, &f.body.as_ref()?.statements, changed)?;
        if changed && (program.body.len() != 1 || !program.directives.is_empty()) {
            return None;
        }
        Some(Box::new(Target {
            module: module.to_owned(),
            emitted_sha256: crate::sha256(source.as_bytes()),
            function: range(f.span),
            body,
        }))
    })
    .ok()
    .flatten()
}

pub(super) fn resolve(
    files: [&Files<'_>; 2],
    caller: &str,
    name: &Named,
    budget: &mut usize,
) -> [Link; 2] {
    let reject = |reason| [Link::Unresolved(reason), Link::Unresolved(reason)];
    let [Ok(a), Ok(b)] =
        files.map(|fs| project::resolve(fs, &BTreeMap::new(), caller, &name.specifier, false))
    else {
        return reject("resolution");
    };
    if a != b || a == caller || !project::safe(&a) {
        return reject("target");
    }
    let [Some(x), Some(y)] = files.map(|fs| fs.get(&a)?.text) else {
        return reject("missing_source");
    };
    if *budget == 0 {
        return reject("budget");
    }
    *budget -= 1;
    let [Some(left), Some(right)] = [x, y].map(|s| target(&a, s, &name.export, x != y)) else {
        return reject("unsupported_provider");
    };
    if left.body != right.body {
        return reject("different_body");
    }
    [Link::Linked(left), Link::Linked(right)]
}
