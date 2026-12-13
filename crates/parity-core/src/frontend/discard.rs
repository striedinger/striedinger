mod linked;
mod witness;
pub use linked::{LinkedReturns, linked_returns};

use super::{
    AstFunction, BindingPattern, Declaration, Expression, Statement,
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
    #[serde(skip_serializing_if = "Vec::is_empty")]
    early_erased: Vec<[u32; 2]>,
    sides: [Sites; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    api_witness: Option<witness::Witness>,
}

#[derive(Serialize)]
struct Sites {
    binding: [u32; 2],
    parameter: [u32; 2],
    calls: Vec<[u32; 2]>,
}

fn calls(
    program: &Program<'_>,
    sem: &Semantic<'_>,
    id: &oxc_ast::ast::BindingIdentifier<'_>,
) -> Option<Vec<[u32; 2]>> {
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
    calls.sort_unstable();
    Some(calls)
}

fn sites(
    program: &Program<'_>,
    sem: &Semantic<'_>,
    f: &AstFunction<'_>,
    index: usize,
) -> Option<Sites> {
    let id = f.id.as_ref()?;
    let calls = calls(program, sem, id)?;
    if f.generator || f.r#async || f.params.rest.is_some() {
        return None;
    }
    for p in &f.params.items {
        if p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_)) {
            return None;
        }
    }
    let BindingPattern::BindingIdentifier(param) = &f.params.items.get(index)?.pattern else {
        return None;
    };
    stable(sem.scoping(), param)?;
    Some(Sites {
        binding: range(id.span),
        parameter: range(param.span),
        calls,
    })
}

struct EarlyExits<'a> {
    source: &'a str,
    scope: &'a oxc_semantic::Scoping,
    parameter: u32,
    erased: Vec<[u32; 2]>,
}

impl EarlyExits<'_> {
    fn block(&mut self, a: &[Statement<'_>], b: &[Statement<'_>], depth: usize) -> Option<()> {
        if a.len() != b.len() {
            return None;
        }
        for (left, right) in a.iter().zip(b) {
            self.statement(left, right, depth)?;
        }
        Some(())
    }

    fn statement(&mut self, a: &Statement<'_>, b: &Statement<'_>, depth: usize) -> Option<()> {
        if a.content_eq(b) {
            return Some(());
        }
        let next = depth.checked_sub(1)?;
        match (a, b) {
            (Statement::BlockStatement(x), Statement::BlockStatement(y)) => {
                self.block(&x.body, &y.body, next)
            }
            (Statement::IfStatement(x), Statement::IfStatement(y))
                if x.test.content_eq(&y.test) =>
            {
                self.statement(&x.consequent, &y.consequent, next)?;
                match (&x.alternate, &y.alternate) {
                    (Some(left), Some(right)) => self.statement(left, right, next),
                    (None, None) => Some(()),
                    _ => None,
                }
            }
            (Statement::ForStatement(x), Statement::ForStatement(y))
                if x.init.content_eq(&y.init)
                    && x.test.content_eq(&y.test)
                    && x.update.content_eq(&y.update) =>
            {
                self.statement(&x.body, &y.body, next)
            }
            (Statement::ReturnStatement(x), Statement::ReturnStatement(y))
                if x.argument.is_none() =>
            {
                let Some(expr @ Expression::Identifier(value)) = y.argument.as_ref() else {
                    return None;
                };
                if self.erased.len() >= 16
                    || read(self.scope, expr)? != self.parameter
                    || y.span
                        .source_text(self.source)
                        .strip_prefix("return ")?
                        .strip_suffix(';')?
                        != value.span.source_text(self.source)
                {
                    return None;
                }
                self.erased.push([value.span.start - 1, value.span.end]);
                Some(())
            }
            _ => None,
        }
    }
}

fn helper(
    source: &str,
    modules: [(&Program<'_>, &Semantic<'_>); 2],
    functions: [&AstFunction<'_>; 2],
    visibility: Visibility,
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
    if !short.params.content_eq(&long.params) || short.id.as_ref()?.name != long.id.as_ref()?.name {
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
    let mut early = EarlyExits {
        source,
        scope: modules[1].1.scoping(),
        parameter: binding,
        erased: Vec::new(),
    };
    let depth = match visibility {
        Visibility::Private => 16,
        Visibility::Exported => 0,
    };
    early.block(&a.statements, prefix, depth)?;
    let sides = [
        sites(modules[0].0, modules[0].1, short, index)?,
        sites(modules[1].0, modules[1].1, long, index)?,
    ];
    if sides[0].calls.len() != sides[1].calls.len()
        || sides[0].calls.is_empty() != matches!(visibility, Visibility::Exported)
    {
        return None;
    }
    Some(Helper {
        name: long.id.as_ref()?.name.to_string(),
        parameter: value.name.to_string(),
        erased: [start, ret.span.end],
        early_erased: early.erased,
        api_witness: match visibility {
            Visibility::Private => None,
            Visibility::Exported => witness::check(modules, functions),
        },
        sides,
    })
}

#[doc = "# Errors\nRejects invalid or oversized strict modules while checking private direct-call results."]
pub fn discarded_returns(sources: [&str; 2]) -> Result<Option<DiscardedReturns>, String> {
    compare(sources, Visibility::Private)
}

#[derive(Clone, Copy)]
enum Visibility {
    Private,
    Exported,
}

impl Visibility {
    fn function<'a>(self, stmt: &'a Statement<'a>) -> Option<&'a AstFunction<'a>> {
        match (self, stmt) {
            (Self::Private, Statement::FunctionDeclaration(f)) => Some(f),
            (Self::Exported, Statement::ExportDeclaration(d)) => match &d.declaration {
                Declaration::FunctionDeclaration(f) => Some(f),
                _ => None,
            },
            _ => None,
        }
    }
}

fn compare(sources: [&str; 2], visibility: Visibility) -> Result<Option<DiscardedReturns>, String> {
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
    let early = matches!(visibility, Visibility::Private)
        && short.as_bytes()[common..].starts_with(b";")
        && long.as_bytes()[..common].ends_with(b"return")
        && long.as_bytes()[common..].starts_with(b" ");
    if !early
        && !long.as_bytes()[common..]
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
                let (Some(f), Some(g)) = (visibility.function(left), visibility.function(right))
                else {
                    return Ok(None);
                };
                if helpers.len() >= 16 {
                    return Ok(None);
                }
                let Some(mut proof) = helper(long, modules, [f, g], visibility) else {
                    return Ok(None);
                };
                if return_side == 0 {
                    proof.sides.reverse();
                }
                for &[start, end] in proof.early_erased.iter().chain([&proof.erased]) {
                    let Some(rest) = long
                        .get(cursor..start as usize)
                        .and_then(|p| remaining.strip_prefix(p))
                    else {
                        return Ok(None);
                    };
                    remaining = rest;
                    cursor = end as usize;
                }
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
