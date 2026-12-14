use super::{
    AstFunction, BindingPattern, CallExpression, Expression, Statement,
    continuations::{dynamic, range},
    emitted_jsx::{read, record_slot, stable},
    modules, parse_bounded,
};
use oxc_ast::{
    AstKind,
    ast::{BindingIdentifier, Program},
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;
use std::collections::BTreeSet;

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Primitive {
    String,
    Number,
    BigInt,
    Boolean,
    Symbol,
}

#[derive(Serialize)]
pub struct GuardedCalls {
    pub guarded_side: usize,
    primitive: Primitive,
    test: [u32; 2],
    selected: [[u32; 2]; 2],
    sides: [Evidence; 2],
}

#[derive(Serialize)]
struct Evidence {
    helper: [u32; 2],
    parameter: [u32; 2],
    calls: Vec<Invocation>,
}

#[derive(Serialize)]
struct Invocation {
    callee: [u32; 2],
    call: [u32; 2],
    index: usize,
    argument: [u32; 2],
    origin: Origin,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Origin {
    Literal,
    Guard {
        test: [u32; 2],
        parameter: [u32; 2],
    },
    Forward {
        helper: [u32; 2],
        parameter: [u32; 2],
        index: usize,
    },
}

fn test(e: &Expression<'_>, scope: &Scoping) -> Option<(u32, Primitive, bool)> {
    let Expression::BinaryExpression(b) = e.without_parentheses() else {
        return None;
    };
    let positive = match b.operator.as_str() {
        "===" => true,
        "!==" => false,
        _ => return None,
    };
    let ((Expression::UnaryExpression(value), Expression::StringLiteral(kind))
    | (Expression::StringLiteral(kind), Expression::UnaryExpression(value))) =
        (b.left.without_parentheses(), b.right.without_parentheses())
    else {
        return None;
    };
    if value.operator.as_str() != "typeof" {
        return None;
    }
    let primitive = match kind.value.as_str()? {
        "string" => Primitive::String,
        "number" => Primitive::Number,
        "bigint" => Primitive::BigInt,
        "boolean" => Primitive::Boolean,
        "symbol" => Primitive::Symbol,
        _ => return None,
    };
    Some((read(scope, &value.argument)?, primitive, positive))
}

fn literal(e: &Expression<'_>) -> Option<Primitive> {
    match e.without_parentheses() {
        Expression::StringLiteral(_) | Expression::TemplateLiteral(_) => Some(Primitive::String),
        Expression::BooleanLiteral(_) => Some(Primitive::Boolean),
        Expression::NumericLiteral(_) => Some(Primitive::Number),
        Expression::BigIntLiteral(_) => Some(Primitive::BigInt),
        _ => None,
    }
}

fn parameter<'a>(
    f: &'a AstFunction<'a>,
    sem: &Semantic<'_>,
    slot: u32,
) -> Option<(usize, &'a BindingIdentifier<'a>)> {
    if f.generator
        || f.r#async
        || f.params.rest.is_some()
        || f.params.items.len() > 32
        || f.params.items.iter().any(|p| {
            p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
    {
        return None;
    }
    f.params.items.iter().enumerate().find_map(|(i, p)| {
        let BindingPattern::BindingIdentifier(b) = &p.pattern else {
            return None;
        };
        (b.span.start == slot && record_slot(sem, b) == Some(slot)).then_some((i, b.as_ref()))
    })
}

fn exits(stmt: &Statement<'_>) -> bool {
    let s = if let Statement::BlockStatement(block) = stmt {
        let [s] = block.body.as_slice() else {
            return false;
        };
        s
    } else {
        stmt
    };
    matches!(
        s,
        Statement::ReturnStatement(_) | Statement::ThrowStatement(_)
    )
}

struct Analysis<'a> {
    sem: &'a Semantic<'a>,
    program: &'a Program<'a>,
    primitive: Primitive,
    seen: BTreeSet<(u32, usize)>,
    calls: Vec<Invocation>,
}

impl<'a> Analysis<'a> {
    fn guard(
        &self,
        call: &CallExpression<'_>,
        owner: &'a AstFunction<'a>,
    ) -> Option<(&'a Expression<'a>, bool)> {
        let parent = self.sem.nodes().parent_kind(call.node_id.get());
        match parent {
            AstKind::ConditionalExpression(c) if c.consequent.span() == call.span => {
                Some((&c.test, true))
            }
            AstKind::ConditionalExpression(c) if c.alternate.span() == call.span => {
                Some((&c.test, false))
            }
            AstKind::LogicalExpression(c)
                if c.right.span() == call.span && matches!(c.operator.as_str(), "&&" | "||") =>
            {
                Some((&c.left, c.operator.as_str() == "&&"))
            }
            AstKind::ReturnStatement(r) => {
                let [
                    Statement::IfStatement(branch),
                    Statement::ReturnStatement(ret),
                ] = owner.body.as_ref()?.statements.as_slice()
                else {
                    return None;
                };
                if r.span != ret.span || branch.alternate.is_some() || !exits(&branch.consequent) {
                    return None;
                }
                Some((&branch.test, false))
            }
            _ => None,
        }
    }

    fn origin(
        &mut self,
        call: &'a CallExpression<'a>,
        e: &Expression<'_>,
        depth: usize,
    ) -> Option<Origin> {
        if literal(e) == Some(self.primitive) {
            return Some(Origin::Literal);
        }
        let scope = self.sem.scoping();
        let slot = read(scope, e)?;
        let AstKind::Function(owner) =
            self.sem
                .nodes()
                .ancestor_kinds(call.node_id.get())
                .find(|n| {
                    matches!(
                        n,
                        AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
                    )
                })?
        else {
            return None;
        };
        let (index, b) = parameter(owner, self.sem, slot)?;
        let parameter = range(b.span);
        if let Some((guard, positive)) = self.guard(call, owner)
            && test(guard, scope) == Some((slot, self.primitive, positive))
        {
            return Some(Origin::Guard {
                test: range(guard.span()),
                parameter,
            });
        }
        let helper = self.prove(owner, index, depth + 1)?;
        Some(Origin::Forward {
            helper,
            parameter,
            index,
        })
    }

    fn prove(&mut self, f: &'a AstFunction<'a>, index: usize, depth: usize) -> Option<[u32; 2]> {
        let id = f.id.as_ref()?;
        let scope = self.sem.scoping();
        let slot = stable(scope, id)?;
        if depth > 8
            || !self.seen.insert((slot, index))
            || !self
                .program
                .body
                .iter()
                .any(|s| matches!(s,Statement::FunctionDeclaration(decl) if decl.span==f.span))
        {
            return None;
        }
        for stmt in &self.program.body {
            if let Statement::ExportNamedDeclaration(export) = stmt {
                for spec in &export.specifiers {
                    if modules::identifier(&spec.local).ok()? == id.name.as_str() {
                        return None;
                    }
                }
            }
        }
        let mut used = false;
        let callee = range(id.span);
        for r in scope.get_resolved_references(id.symbol_id.get()?) {
            let nodes = self.sem.nodes();
            let AstKind::CallExpression(call) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if call.optional
                || call.callee.span() != nodes.kind(r.node_id()).span()
                || call.arguments.len() > 32
                || call.arguments.iter().any(|a| a.as_expression().is_none())
            {
                return None;
            }
            let argument = call.arguments.get(index)?.as_expression()?;
            let origin = self.origin(call, argument, depth)?;
            if self.calls.len() >= 64 {
                return None;
            }
            self.calls.push(Invocation {
                callee,
                call: range(call.span),
                index,
                argument: range(argument.span()),
                origin,
            });
            used = true;
        }
        used.then_some(callee)
    }
}

fn evidence<'a>(
    (program, sem): (&'a Program<'a>, &'a Semantic<'a>),
    f: &'a AstFunction<'a>,
    index: usize,
    primitive: Primitive,
) -> Option<Evidence> {
    let BindingPattern::BindingIdentifier(p) = &f.params.items.get(index)?.pattern else {
        return None;
    };
    parameter(f, sem, p.span.start)?;
    let mut analysis = Analysis {
        sem,
        program,
        primitive,
        seen: BTreeSet::new(),
        calls: vec![],
    };
    let helper = analysis.prove(f, index, 0)?;
    if analysis
        .calls
        .iter()
        .any(|c| f.span.start <= c.call[0] && c.call[1] <= f.span.end)
    {
        return None;
    }
    analysis.calls.sort_unstable_by_key(|v| v.call);
    Some(Evidence {
        helper,
        parameter: range(p.span),
        calls: analysis.calls,
    })
}

fn returned<'a>(f: &'a AstFunction<'a>) -> Option<&'a Expression<'a>> {
    let body = f.body.as_ref()?;
    let [Statement::ReturnStatement(r)] = body.statements.as_slice() else {
        return None;
    };
    r.argument.as_ref()
}

fn compare<'a>(
    sources: [&str; 2],
    modules: [(&'a Program<'a>, &'a Semantic<'a>); 2],
    side: usize,
) -> Option<GuardedCalls> {
    let [(a, sa), (b, sb)] = modules;
    if a.body.len() != b.body.len() || dynamic(sa) || dynamic(sb) {
        return None;
    }
    let mut edits = a.body.iter().zip(&b.body).filter(|(l, r)| !l.content_eq(r));
    let (Statement::FunctionDeclaration(f), Statement::FunctionDeclaration(g)) = edits.next()?
    else {
        return None;
    };
    if edits.next().is_some() {
        return None;
    }
    let functions = [f.as_ref(), g.as_ref()];
    let long = returned(functions[side])?;
    let short = returned(functions[1 - side])?;
    let Expression::ConditionalExpression(choice) = long.without_parentheses() else {
        return None;
    };
    let scope = modules[side].1.scoping();
    let (slot, primitive, positive) = test(&choice.test, scope)?;
    let (index, _) = parameter(functions[side], modules[side].1, slot)?;
    let selected = if positive {
        &choice.consequent
    } else {
        &choice.alternate
    };
    let span = long.span();
    let other = short.span();
    let [before, after] = [sources[side], sources[1 - side]];
    if !selected.content_eq(short)
        || selected.span().source_text(before) != other.source_text(after)
        || before.get(..span.start as usize)? != after.get(..other.start as usize)?
        || before.get(span.end as usize..)? != after.get(other.end as usize..)?
    {
        return None;
    }
    let mut ranges = [range(selected.span()), range(other)];
    if side == 1 {
        ranges.reverse();
    }
    Some(GuardedCalls {
        guarded_side: side,
        primitive,
        test: range(choice.test.span()),
        selected: ranges,
        sides: [
            evidence(modules[0], f, index, primitive)?,
            evidence(modules[1], g, index, primitive)?,
        ],
    })
}

#[doc = "# Errors\nRejects invalid or oversized strict modules before analyzing private helper calls."]
pub fn guarded_calls(sources: [&str; 2]) -> Result<Option<GuardedCalls>, String> {
    if sources[0].len() == sources[1].len() {
        return Ok(None);
    }
    let side = usize::from(sources[1].len() > sources[0].len());
    if !sources[side].contains("typeof") || !sources[side].contains('?') {
        return Ok(None);
    }
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        Ok(compare(sources, modules, side))
    })
}
