use super::{
    AstFunction, BindingPattern, Expression, Statement,
    continuations::{dynamic, range},
    emitted_jsx::{read, stable},
    modules, parse_bounded,
};
use oxc_ast::{AstKind, ast::Program};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;

#[derive(Serialize)]
pub struct DiscardedReturns {
    pub return_side: usize,
    helpers: Vec<Helper>,
}

#[derive(Serialize)]
struct Helper {
    name: String,
    parameter: String,
    erased: [u32; 2],
    sides: [Sites; 2],
}

#[derive(Serialize)]
struct Sites {
    binding: [u32; 2],
    parameter: [u32; 2],
    calls: Vec<[u32; 2]>,
}

fn sites(
    program: &Program<'_>,
    sem: &Semantic<'_>,
    f: &AstFunction<'_>,
    index: usize,
) -> Option<Sites> {
    let id = f.id.as_ref()?;
    let scope = sem.scoping();
    let nodes = sem.nodes();
    let symbol = id.symbol_id.get()?;
    stable(scope, id)?;
    for statement in &program.body {
        if let Statement::ExportNamedDeclaration(export) = statement {
            for spec in &export.specifiers {
                if modules::identifier(&spec.local).ok()? == id.name.as_str() {
                    return None;
                }
            }
        }
    }
    let mut calls = Vec::new();
    for r in scope.get_resolved_references(symbol) {
        let AstKind::CallExpression(call) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        let AstKind::ExpressionStatement(stmt) = nodes.parent_kind(call.node_id.get()) else {
            return None;
        };
        if calls.len() >= 64
            || call.optional
            || call.callee.span() != nodes.kind(r.node_id()).span()
            || stmt.expression.span() != call.span
        {
            return None;
        }
        calls.push(range(call.span));
    }
    if calls.is_empty() || f.generator || f.r#async || f.params.rest.is_some() {
        return None;
    }
    calls.sort_unstable();
    for p in &f.params.items {
        if p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_)) {
            return None;
        }
    }
    let BindingPattern::BindingIdentifier(param) = &f.params.items.get(index)?.pattern else {
        return None;
    };
    stable(scope, param)?;
    Some(Sites {
        binding: range(id.span),
        parameter: range(param.span),
        calls,
    })
}

fn helper(
    source: &str,
    modules: [(&Program<'_>, &Semantic<'_>); 2],
    functions: [&AstFunction<'_>; 2],
) -> Option<Helper> {
    let [short, long] = functions;
    let a = short.body.as_ref()?;
    let b = long.body.as_ref()?;
    let (Statement::ReturnStatement(ret), prefix) = b.statements.split_last()? else {
        return None;
    };
    let Some(expr @ Expression::Identifier(value)) = ret.argument.as_ref() else {
        return None;
    };
    let start = prefix.last()?.span().end;
    if a.statements.len() != prefix.len()
        || !a
            .statements
            .iter()
            .zip(prefix)
            .all(|(a, b)| a.content_eq(b))
        || !short.params.content_eq(&long.params)
        || short.id.as_ref()?.name != long.id.as_ref()?.name
    {
        return None;
    }
    let space = source.get(start as usize..ret.span.start as usize)?;
    if !space.starts_with('\n')
        || !space.bytes().all(|b| matches!(b, b' ' | b'\t' | b'\n'))
        || ret
            .span
            .source_text(source)
            .strip_prefix("return ")?
            .strip_suffix(';')?
            != value.span.source_text(source)
    {
        return None;
    }
    let binding = read(modules[1].1.scoping(), expr)?;
    let index = long
        .params
        .items
        .iter()
        .position(|p| p.pattern.span().start == binding)?;
    let sides = [
        sites(modules[0].0, modules[0].1, short, index)?,
        sites(modules[1].0, modules[1].1, long, index)?,
    ];
    if sides[0].calls.len() != sides[1].calls.len() {
        return None;
    }
    Some(Helper {
        name: long.id.as_ref()?.name.to_string(),
        parameter: value.name.to_string(),
        erased: [start, ret.span.end],
        sides,
    })
}

#[doc = "# Errors\nRejects invalid or oversized strict modules while checking private direct-call results."]
pub fn discarded_returns(sources: [&str; 2]) -> Result<Option<DiscardedReturns>, String> {
    let return_side = usize::from(sources[1].len() > sources[0].len());
    let [short, long] = [sources[1 - return_side], sources[return_side]];
    if short.len() == long.len() {
        return Ok(None);
    }
    let common = short
        .bytes()
        .zip(long.bytes())
        .take_while(|(a, b)| a == b)
        .count();
    if !long.as_bytes()[common..]
        .trim_ascii_start()
        .starts_with(b"return ")
    {
        return Ok(None);
    }
    parse_bounded(
        [short, long],
        SourceType::mjs(),
        false,
        8192,
        true,
        |modules| {
            let [(a, sa), (b, sb)] = modules;
            if a.body.len() != b.body.len() || dynamic(sa) || dynamic(sb) {
                return Ok(None);
            }
            let mut helpers = Vec::new();
            let mut cursor = 0;
            let mut remaining = short;
            for (left, right) in a.body.iter().zip(&b.body) {
                if left.content_eq(right) {
                    continue;
                }
                let (Statement::FunctionDeclaration(f), Statement::FunctionDeclaration(g)) =
                    (left, right)
                else {
                    return Ok(None);
                };
                if helpers.len() >= 16 {
                    return Ok(None);
                }
                let Some(mut proof) = helper(long, modules, [f, g]) else {
                    return Ok(None);
                };
                if return_side == 0 {
                    proof.sides.reverse();
                }
                let [start, end] = proof.erased;
                let Some(rest) = long
                    .get(cursor..start as usize)
                    .and_then(|p| remaining.strip_prefix(p))
                else {
                    return Ok(None);
                };
                remaining = rest;
                cursor = end as usize;
                helpers.push(proof);
            }
            Ok(
                (!helpers.is_empty() && long.get(cursor..) == Some(remaining)).then_some(
                    DiscardedReturns {
                        return_side,
                        helpers,
                    },
                ),
            )
        },
    )
}
