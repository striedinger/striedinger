mod linked;
pub use linked::{CallbackPlan, CallbackProbe, ExecTarget, callback_plan, exec_targets};
mod accessor;
pub use accessor::{AccessObservation, AccessSite, RegExpKey, regexp_access};
mod observer;
use super::emitted_jsx::{exported, inspect, name, read, stable};
pub use observer::{RegExpObservation, regexp_observation};
use oxc_ast::ast::{
    ArrayExpressionElement, BindingPattern, ChainElement, Declaration, Expression, Function,
    ObjectPropertyKind, Program, PropertyKey, RegExpLiteral, Statement, VariableDeclaration,
    VariableDeclarationKind,
};
use oxc_semantic::{Scoping, Semantic};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DispatchMode {
    OwnMethods,
    ExecOverride,
}

#[derive(Serialize)]
pub struct DispatchWitness {
    pub mode: DispatchMode,
    pub export: String,
    pub methods: Vec<String>,
    pub sites: [DispatchSite; 2],
}

#[derive(Serialize)]
pub struct DispatchSite {
    call: [u32; 2],
    pattern: [u32; 2],
    pub unicode: bool,
}

fn passive(e: &Expression<'_>, scope: &Scoping, depth: u8) -> bool {
    if depth >= 16 {
        return false;
    }
    let nested = |item| passive(item, scope, depth + 1);
    match e.without_parentheses() {
        Expression::BooleanLiteral(_)
        | Expression::NullLiteral(_)
        | Expression::NumericLiteral(_)
        | Expression::StringLiteral(_)
        | Expression::RegExpLiteral(_)
        | Expression::FunctionExpression(_)
        | Expression::ArrowFunctionExpression(_) => true,
        Expression::Identifier(_) => read(scope, e).is_some(),
        Expression::ArrayExpression(a) => a.elements.iter().all(|item| {
            matches!(item, ArrayExpressionElement::Elision(_))
                || item.as_expression().is_some_and(nested)
        }),
        Expression::ObjectExpression(o) => o.properties.iter().all(|p| match p {
            ObjectPropertyKind::ObjectProperty(p) => {
                (name(&p.key).is_some() || matches!(p.key, PropertyKey::StaticNumericLiteral(_)))
                    && nested(&p.value)
            }
            _ => false,
        }),
        Expression::BinaryExpression(b) => {
            matches!(b.left, Expression::NumericLiteral(_))
                && matches!(b.right, Expression::NumericLiteral(_))
                && matches!(b.operator.as_str(), "+" | "-" | "*" | "/" | "**")
        }
        Expression::UnaryExpression(u) => {
            u.operator.as_str() == "-" && matches!(u.argument, Expression::NumericLiteral(_))
        }
        _ => false,
    }
}

fn declarations(vars: &VariableDeclaration<'_>, scope: &Scoping) -> bool {
    matches!(
        vars.kind,
        VariableDeclarationKind::Const | VariableDeclarationKind::Let
    ) && vars.declarations.iter().all(|d| {
        matches!(d.id, BindingPattern::BindingIdentifier(_))
            && d.init.as_ref().is_none_or(|e| passive(e, scope, 0))
    })
}

fn prefix<'a>(f: &'a Function<'a>, scope: &Scoping) -> Option<(u32, &'a Expression<'a>)> {
    if f.r#async
        || f.generator
        || f.params.rest.is_some()
        || f.params.items.iter().any(|p| {
            p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
    {
        return None;
    }
    let BindingPattern::BindingIdentifier(first) = &f.params.items.first()?.pattern else {
        return None;
    };
    let slot = stable(scope, first)?;
    for stmt in &f.body.as_ref()?.statements {
        let e = match stmt {
            Statement::ReturnStatement(r) => r.argument.as_ref()?,
            Statement::ExpressionStatement(s) => &s.expression,
            Statement::IfStatement(s) => &s.test,
            Statement::ForOfStatement(s) if !s.r#await => &s.right,
            Statement::VariableDeclaration(d) if declarations(d, scope) => continue,
            Statement::VariableDeclaration(d)
                if matches!(
                    d.kind,
                    VariableDeclarationKind::Const | VariableDeclarationKind::Let
                ) =>
            {
                d.declarations.first()?.init.as_ref()?
            }
            _ => return None,
        };
        return Some((slot, e));
    }
    None
}

pub(super) fn pattern<'a>(
    e: &'a Expression<'a>,
    sem: &'a Semantic<'a>,
) -> Option<&'a RegExpLiteral<'a>> {
    let value = match e.without_parentheses() {
        Expression::Identifier(id) => {
            let symbol = sem
                .scoping()
                .get_reference(id.reference_id.get()?)
                .symbol_id()?;
            let oxc_ast::AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind()
            else {
                return None;
            };
            let BindingPattern::BindingIdentifier(b) = &d.id else {
                return None;
            };
            stable(sem.scoping(), b)?;
            d.init.as_ref()?.without_parentheses()
        }
        value => value,
    };
    if let Expression::RegExpLiteral(re) = value {
        Some(re)
    } else {
        None
    }
}

pub(super) fn key(value: &str) -> Option<String> {
    (!value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'$')))
    .then(|| value.to_owned())
}

struct Trace {
    mode: DispatchMode,
    methods: Vec<String>,
    site: DispatchSite,
}

fn site(call: &oxc_ast::ast::CallExpression<'_>, re: &RegExpLiteral<'_>) -> Option<DispatchSite> {
    Some(DispatchSite {
        call: [call.span.start, call.span.end],
        pattern: [re.span.start, re.span.end],
        unicode: re.raw?.rsplit_once('/')?.1.contains('u'),
    })
}

fn trace<'a>(
    f: &'a Function<'a>,
    sem: &'a Semantic<'a>,
    functions: &BTreeMap<u32, &'a Function<'a>>,
) -> Option<Trace> {
    let scope = sem.scoping();
    let (mut slot, mut e) = prefix(f, scope)?;
    for _ in 0..24 {
        e = match e.without_parentheses() {
            Expression::StaticMemberExpression(m) => &m.object,
            Expression::ChainExpression(c) => {
                let ChainElement::StaticMemberExpression(m) = &c.expression else {
                    return None;
                };
                &m.object
            }
            Expression::LogicalExpression(l) => &l.left,
            Expression::BinaryExpression(b) => &b.left,
            Expression::UnaryExpression(u) => &u.argument,
            Expression::ConditionalExpression(c) => &c.test,
            Expression::ComputedMemberExpression(m) => &m.object,
            Expression::CallExpression(c) if !c.optional => {
                if let Some(id) = read(scope, &c.callee) {
                    let [arg] = c.arguments.as_slice() else {
                        return None;
                    };
                    if read(scope, arg.as_expression()?)? != slot {
                        return None;
                    }
                    (slot, e) = prefix(functions.get(&id)?, scope)?;
                    continue;
                }
                let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
                    return None;
                };
                let method = m.property.name.as_str();
                if matches!(method, "test" | "exec")
                    && let Some(re) = pattern(&m.object, sem)
                    && let [argument] = c.arguments.as_slice()
                    && read(scope, argument.as_expression()?) == Some(slot)
                {
                    return Some(Trace {
                        mode: DispatchMode::ExecOverride,
                        methods: vec![method.to_owned()],
                        site: site(c, re)?,
                    });
                }
                let mut receiver = &m.object;
                let mut methods = Vec::new();
                while let Expression::CallExpression(inner) = receiver.without_parentheses() {
                    if !inner.arguments.is_empty() || inner.optional || methods.len() >= 8 {
                        break;
                    }
                    let Expression::StaticMemberExpression(prop) =
                        inner.callee.without_parentheses()
                    else {
                        break;
                    };
                    methods.push(key(prop.property.name.as_str())?);
                    receiver = &prop.object;
                }
                if read(scope, receiver) == Some(slot) {
                    methods.reverse();
                    methods.push(key(m.property.name.as_str())?);
                    let (first, rest) = c.arguments.split_first()?;
                    let re = pattern(first.as_expression()?, sem)?;
                    if rest
                        .iter()
                        .any(|arg| !arg.as_expression().is_some_and(|v| passive(v, scope, 0)))
                    {
                        return None;
                    }
                    return Some(Trace {
                        mode: DispatchMode::OwnMethods,
                        methods,
                        site: site(c, re)?,
                    });
                }
                &m.object
            }
            _ => return None,
        };
    }
    None
}

type Sites = BTreeMap<String, Trace>;

pub(super) fn functions<'a>(
    program: &'a Program<'a>,
    sem: &'a Semantic<'a>,
) -> Option<BTreeMap<u32, &'a Function<'a>>> {
    let mut functions = BTreeMap::new();
    let scope = sem.scoping();
    for stmt in &program.body {
        let f = match stmt {
            Statement::FunctionDeclaration(f) => f,
            Statement::VariableDeclaration(d) if declarations(d, scope) => continue,
            Statement::ExportDeclaration(d) => match &d.declaration {
                Declaration::FunctionDeclaration(f) => f,
                Declaration::VariableDeclaration(d) if declarations(d, scope) => continue,
                _ => return None,
            },
            _ => return None,
        };
        if let Some(id) = stable(scope, f.id.as_ref()?) {
            functions.insert(id, f.as_ref());
        }
    }
    Some(functions)
}

fn sites<'a>(program: &'a Program<'a>, sem: &'a Semantic<'a>) -> Option<Sites> {
    let functions = functions(program, sem)?;
    Some(
        exported(program)
            .take(64)
            .filter_map(|f| {
                let id = key(f.id.as_ref()?.name.as_str())?;
                Some((id, trace(f, sem, &functions)?))
            })
            .collect(),
    )
}

#[must_use]
pub fn regexp_dispatch(sources: [&str; 2]) -> Option<DispatchWitness> {
    let [a, b] = sources;
    if !(a.contains('/') && b.contains('/')) {
        return None;
    }
    let first = inspect(a, sites).ok()??;
    if first.is_empty() {
        return None;
    }
    let mut second = inspect(b, sites).ok()??;
    first
        .into_iter()
        .filter_map(|(export, left)| {
            let right = second.remove(&export)?;
            (left.site.unicode != right.site.unicode
                && left.mode == right.mode
                && left.methods == right.methods)
                .then_some(DispatchWitness {
                    export,
                    mode: left.mode,
                    methods: left.methods,
                    sites: [left.site, right.site],
                })
        })
        .min_by_key(|w| w.mode == DispatchMode::ExecOverride)
}
