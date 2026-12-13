use super::{
    dynamic, parse_bounded,
    producer::parameter,
    project::{self, ProjectFile},
    range,
};
use crate::frontend::emitted_jsx::{call, exported, imported, read, stable};
use oxc_ast::ast::{
    BindingPattern, CallExpression, Expression, ForOfStatement, ForStatementInit, ForStatementLeft,
    Function, Statement, VariableDeclaration, VariableDeclarationKind,
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{GetSpan, SourceType};
use serde::Serialize;
use std::collections::BTreeMap;

mod effects;
pub use effects::{BatchEffect, batch_effects};

pub const BATCH_PROVIDER: &str = include_str!("batch.js.fixture");

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Sequence {
    Items,
    Pages,
    Indexes,
}

#[derive(PartialEq, Eq, Serialize)]
struct Input {
    arity: usize,
    sequence: Sequence,
    source_parameter: usize,
    signal_parameter: Option<usize>,
    callback_parameter: Option<usize>,
}

#[derive(Serialize)]
struct Prefix {
    #[serde(skip)]
    page_request: Option<[u32; 2]>,
    declaration: [u32; 2],
    loop_header: [u32; 2],
    abort_check: Option<[u32; 2]>,
    operation: [u32; 2],
}

#[derive(Serialize)]
pub struct BatchEntry {
    #[serde(skip)]
    path: String,
    #[serde(skip)]
    hashes: [String; 2],
    export: String,
    provider: String,
    input: Input,
    prefixes: [Prefix; 2],
}

fn number(e: &Expression<'_>, n: u32) -> bool {
    matches!(e,Expression::NumericLiteral(lit) if lit.value.to_bits()==f64::from(n).to_bits())
}

fn plus_one<'a>(e: &'a Expression<'a>) -> Option<&'a Expression<'a>> {
    let Expression::BinaryExpression(b) = e else {
        return None;
    };
    (b.operator.as_str() == "+" && number(&b.right, 1)).then_some(&b.left)
}

fn counter(d: &VariableDeclaration<'_>) -> Option<u32> {
    let [decl] = d.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    Some(id.span.start)
}

fn item(stmt: &ForOfStatement<'_>) -> Option<u32> {
    let ForStatementLeft::VariableDeclaration(d) = &stmt.left else {
        return None;
    };
    (d.kind == VariableDeclarationKind::Const).then_some(())?;
    counter(d)
}

struct Iteration<'a> {
    sequence: Sequence,
    source: usize,
    variable: u32,
    body: &'a Statement<'a>,
}

fn pages(f: &Function<'_>, scope: &Scoping, expr: &Expression<'_>) -> Option<usize> {
    let Expression::StaticMemberExpression(m) = expr else {
        return None;
    };
    if m.optional || m.property.name != "numPages" {
        return None;
    }
    parameter(f, scope, &m.object)
}

fn original<'a>(
    f: &Function<'_>,
    scope: &Scoping,
    stmt: &'a Statement<'a>,
) -> Option<Iteration<'a>> {
    match stmt {
        Statement::ForOfStatement(s) if !s.r#await => Some(Iteration {
            sequence: Sequence::Items,
            source: parameter(f, scope, &s.right)?,
            variable: item(s)?,
            body: &s.body,
        }),
        Statement::ForStatement(s) => {
            let ForStatementInit::VariableDeclaration(d) = s.init.as_ref()? else {
                return None;
            };
            let Expression::BinaryExpression(test) = s.test.as_ref()? else {
                return None;
            };
            let variable = counter(d)?;
            if d.kind != VariableDeclarationKind::Let || read(scope, &test.left)? != variable {
                return None;
            }
            let init = d.declarations[0].init.as_ref()?;
            let sequence = match test.operator.as_str() {
                "<=" if number(init, 1) => Sequence::Pages,
                "<" if number(init, 0) => Sequence::Indexes,
                _ => return None,
            };
            Some(Iteration {
                sequence,
                source: pages(f, scope, &test.right)?,
                variable,
                body: &s.body,
            })
        }
        _ => None,
    }
}

fn candidate<'a>(
    f: &Function<'_>,
    sem: &'a Semantic<'a>,
    stmt: &'a Statement<'a>,
) -> Option<(Iteration<'a>, &'a str)> {
    let Statement::ForOfStatement(s) = stmt else {
        return None;
    };
    let Expression::CallExpression(c) = &s.right else {
        return None;
    };
    let (request, "processBatch") = imported(sem, &c.callee)? else {
        return None;
    };
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    if !s.r#await || c.optional {
        return None;
    }
    let scope = sem.scoping();
    let (sequence, source) = match arg.as_expression()? {
        Expression::CallExpression(r) => {
            if r.optional || imported(sem, &r.callee)? != (request, "range") {
                return None;
            }
            let [lo, hi] = r.arguments.as_slice() else {
                return None;
            };
            let start = lo.as_expression()?;
            let end = hi.as_expression()?;
            if number(start, 1) {
                (Sequence::Pages, pages(f, scope, plus_one(end)?)?)
            } else if number(start, 0) {
                (Sequence::Indexes, pages(f, scope, end)?)
            } else {
                return None;
            }
        }
        expr => (Sequence::Items, parameter(f, scope, expr)?),
    };
    Some((
        Iteration {
            sequence,
            source,
            variable: item(s)?,
            body: &s.body,
        },
        request,
    ))
}

fn loop_statement<'a>(f: &'a Function<'a>) -> Option<&'a Statement<'a>> {
    let body = f.body.as_ref()?;
    if !f.r#async
        || f.params.rest.is_some()
        || f.params.items.len() > 8
        || !body.directives.is_empty()
        || f.params.items.iter().any(|p| {
            p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
    {
        return None;
    }
    let mut statements = body.statements.as_slice();
    while let [Statement::VariableDeclaration(d), rest @ ..] = statements {
        let [v] = d.declarations.as_slice() else {
            return None;
        };
        if d.kind != VariableDeclarationKind::Const
            || !matches!(v.id, BindingPattern::BindingIdentifier(_))
            || !matches!(v.init.as_ref()?,Expression::ArrayExpression(a) if a.elements.is_empty())
        {
            return None;
        }
        statements = rest;
    }
    statements.first()
}

fn awaited<'a>(stmt: &'a Statement<'a>) -> Option<&'a CallExpression<'a>> {
    let Statement::VariableDeclaration(d) = stmt else {
        return None;
    };
    if d.kind != VariableDeclarationKind::Const {
        return None;
    }
    let Expression::AwaitExpression(wait) = d.declarations.first()?.init.as_ref()? else {
        return None;
    };
    let Expression::CallExpression(c) = &wait.argument else {
        return None;
    };
    (!c.optional).then_some(c)
}

fn page_request(
    f: &Function<'_>,
    scope: &Scoping,
    it: &Iteration<'_>,
    statements: &[Statement<'_>],
    progress: bool,
) -> Option<[u32; 2]> {
    if it.sequence != Sequence::Pages || (progress && call(statements.first()?).is_none()) {
        return None;
    }
    let c = awaited(statements.get(usize::from(progress))?)?;
    let Expression::StaticMemberExpression(m) = &c.callee else {
        return None;
    };
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    (!m.optional
        && m.property.name == "getPage"
        && parameter(f, scope, &m.object)? == it.source
        && read(scope, arg.as_expression()?)? == it.variable)
        .then_some(range(c.span))
}

fn lower(
    f: &Function<'_>,
    scope: &Scoping,
    stmt: &Statement<'_>,
    it: &Iteration<'_>,
) -> Option<(Input, Prefix)> {
    let Statement::BlockStatement(block) = it.body else {
        return None;
    };
    let mut statements = block.body.as_slice();
    let mut signal = None;
    let mut abort_check = None;
    if let Some(c) = call(statements.first()?)
        && let Expression::StaticMemberExpression(m) = &c.callee
        && !m.optional
        && m.property.name == "throwIfAborted"
        && c.arguments.is_empty()
    {
        signal = Some(parameter(f, scope, &m.object)?);
        abort_check = Some(range(c.span));
        statements = &statements[1..];
    }
    let first = statements.first()?;
    let c = call(first).or_else(|| awaited(first))?;
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    let value = arg.as_expression()?;
    let index = if it.sequence == Sequence::Indexes {
        plus_one(value)?
    } else {
        value
    };
    if read(scope, index)? != it.variable || signal == Some(it.source) {
        return None;
    }
    let callback = match &c.callee {
        Expression::StaticMemberExpression(m)
            if it.sequence != Sequence::Items
                && !m.optional
                && m.property.name == "getPage"
                && parameter(f, scope, &m.object)? == it.source =>
        {
            None
        }
        expr => {
            let p = parameter(f, scope, expr)?;
            if p == it.source || signal == Some(p) {
                return None;
            }
            Some(p)
        }
    };
    Some((
        Input {
            arity: f.params.items.len(),
            sequence: it.sequence,
            source_parameter: it.source,
            signal_parameter: signal,
            callback_parameter: callback,
        },
        Prefix {
            page_request: page_request(f, scope, it, statements, callback.is_some()),
            declaration: range(f.span),
            loop_header: [stmt.span().start, block.span.start],
            abort_check,
            operation: range(c.span),
        },
    ))
}

#[doc = "# Errors\nRejects invalid or over-budget module pairs."]
pub fn batch_entries(
    path: &str,
    sources: [&str; 2],
    files: &BTreeMap<String, ProjectFile<'_>>,
) -> Result<Vec<BatchEntry>, String> {
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(before, sa), (after, sb)]| {
            if dynamic(sa) || dynamic(sb) {
                return Ok(vec![]);
            }
            let targets: BTreeMap<_, _> = exported(after)
                .filter_map(|f| Some((f.id.as_ref()?.name.as_str(), f)))
                .collect();
            let hashes = sources.map(|text| crate::sha256(text.as_bytes()));
            let pair = |a: &Function<'_>| {
                let id = a.id.as_ref()?;
                let name = id.name.as_str();
                if name.len() > 256 {
                    return None;
                }
                let b = *targets.get(name)?;
                stable(sa.scoping(), id)?;
                stable(sb.scoping(), b.id.as_ref()?)?;
                let first = loop_statement(a)?;
                let second = loop_statement(b)?;
                let left = original(a, sa.scoping(), first)?;
                let (right, request) = candidate(b, sb, second)?;
                let (input, x) = lower(a, sa.scoping(), first, &left)?;
                let (other, y) = lower(b, sb.scoping(), second, &right)?;
                if input != other {
                    return None;
                }
                let provider =
                    project::resolve(files, &BTreeMap::new(), path, request, false).ok()?;
                if provider == path || files.get(&provider)?.text? != BATCH_PROVIDER {
                    return None;
                }
                Some(BatchEntry {
                    path: path.to_owned(),
                    hashes: hashes.clone(),
                    export: name.to_owned(),
                    provider,
                    input,
                    prefixes: [x, y],
                })
            };
            Ok(exported(before).filter_map(pair).collect())
        },
    )
}
