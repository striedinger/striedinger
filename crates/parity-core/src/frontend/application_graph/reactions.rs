use super::{Index, imported, range};
use crate::frontend::{
    continuations::{dynamic, result_use},
    emitted_jsx::stable,
};
use oxc_ast::{
    AstKind,
    ast::{
        Argument, AssignmentTarget, BindingPattern, CallExpression, Expression, Function,
        IdentifierReference, Statement, VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Pair {
    observations: [Observation; 2],
    aligned_void_handlers: bool,
    conditional_rule: Option<&'static str>,
}

#[derive(Serialize)]
struct Observation {
    result_use: &'static str,
    producer: Option<Producer>,
    callbacks: Vec<Handler>,
}

#[derive(Serialize)]
struct Producer {
    path: String,
    declaration: [u32; 2],
    sha256: String,
}

#[derive(Serialize)]
struct Handler {
    phase: &'static str,
    function: [u32; 2],
    normal_undefined: bool,
    cancellation: Option<Cancellation>,
}

#[derive(Serialize)]
struct Cancellation {
    initial: [u32; 2],
    guard: [u32; 2],
    cleanup: [u32; 2],
}

fn producer(
    tree: &Index,
    path: &str,
    sem: &Semantic<'_>,
    pending: &Expression<'_>,
) -> Option<Producer> {
    let Expression::CallExpression(call) = pending else {
        return None;
    };
    let Expression::Identifier(id) = &call.callee else {
        return None;
    };
    if call.optional {
        return None;
    }
    let (key, span) = if let Some((specifier, name)) = imported(sem, &call.callee) {
        let provider = tree[path]
            .requests
            .iter()
            .find(|e| e.kind == "import" && e.specifier == specifier)?
            .target
            .as_deref()?;
        (provider, *tree[provider].async_exports.get(name)?)
    } else {
        let symbol = sem
            .scoping()
            .get_reference(id.reference_id.get()?)
            .symbol_id()?;
        let AstKind::Function(f) = sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        let binding = f.id.as_ref()?;
        if !f.r#async || f.generator || binding.symbol_id.get() != Some(symbol) {
            return None;
        }
        stable(sem.scoping(), binding)?;
        (path, range(f.span))
    };
    Some(Producer {
        path: key.into(),
        declaration: span,
        sha256: tree[key].sha256.clone(),
    })
}

fn simple(f: &Function<'_>) -> bool {
    !f.r#async
        && !f.generator
        && f.params.rest.is_none()
        && f.params.items.iter().all(|p| {
            p.initializer.is_none() && matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
}

fn empty_return(sem: &Semantic<'_>, ret: &oxc_ast::ast::ReturnStatement<'_>) -> bool {
    ret.argument.as_ref().is_none_or(|e| matches!(e,Expression::Identifier(id) if id.name=="undefined" && id.reference_id.get().is_some_and(|r|sem.scoping().get_reference(r).symbol_id().is_none())))
}

fn flag<'a>(sem: &Semantic<'_>, f: &'a Function<'a>) -> Option<&'a IdentifierReference<'a>> {
    let (first, rest) = f.body.as_ref()?.statements.split_first()?;
    let Statement::IfStatement(check) = first else {
        return None;
    };
    if check.alternate.is_some() {
        return None;
    }
    let mut expr = &check.test;
    if let Expression::UnaryExpression(op) = expr {
        if op.operator.as_str() != "!"
            || !matches!(&check.consequent,Statement::ReturnStatement(r) if empty_return(sem,r))
        {
            return None;
        }
        expr = &op.argument;
    } else {
        if !matches!(rest, [] | [Statement::ReturnStatement(_)])
            || matches!(rest,[Statement::ReturnStatement(r)] if !empty_return(sem,r))
        {
            return None;
        }
        while let Expression::LogicalExpression(op) = expr {
            if op.operator.as_str() != "&&" {
                return None;
            }
            expr = &op.left;
        }
    }
    let Expression::Identifier(id) = expr else {
        return None;
    };
    Some(id)
}

fn cancellation(sem: &Semantic<'_>, f: &Function<'_>, site: Span) -> Option<Cancellation> {
    if !simple(f) {
        return None;
    }
    let id = flag(sem, f)?;
    let scope = sem.scoping();
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    let AstKind::VariableDeclarator(decl) = sem.symbol_declaration(symbol).kind() else {
        return None;
    };
    if !matches!(decl.id, BindingPattern::BindingIdentifier(_))
        || !matches!(&decl.init,Some(Expression::BooleanLiteral(v)) if v.value)
        || !scope.symbol_redeclarations(symbol).is_empty()
        || decl.span.end > site.start
    {
        return None;
    }
    let AstKind::VariableDeclaration(vars) = sem.nodes().parent_kind(decl.node_id.get()) else {
        return None;
    };
    if vars.kind != VariableDeclarationKind::Let {
        return None;
    }
    let AstKind::FunctionBody(body) = sem.nodes().parent_kind(vars.node_id.get()) else {
        return None;
    };
    let Statement::ReturnStatement(ret) = body.statements.last()? else {
        return None;
    };
    let Expression::FunctionExpression(cleanup) = ret.argument.as_ref()? else {
        return None;
    };
    if !simple(cleanup)
        || !cleanup.params.items.is_empty()
        || !body.span.contains_inclusive(site)
        || site.end > ret.span.start
    {
        return None;
    }
    let [Statement::ExpressionStatement(stmt)] = cleanup.body.as_ref()?.statements.as_slice()
    else {
        return None;
    };
    let Expression::AssignmentExpression(assign) = &stmt.expression else {
        return None;
    };
    let AssignmentTarget::AssignmentTargetIdentifier(target) = &assign.left else {
        return None;
    };
    if assign.operator.as_str() != "="
        || !matches!(&assign.right,Expression::BooleanLiteral(v) if !v.value)
        || scope.get_reference(target.reference_id.get()?).symbol_id() != Some(symbol)
        || scope
            .get_resolved_references(symbol)
            .filter(|r| r.is_write())
            .count()
            != 1
    {
        return None;
    }
    Some(Cancellation {
        initial: range(decl.span),
        guard: range(id.span),
        cleanup: range(cleanup.span),
    })
}

fn normal<'a>(sem: &'a Semantic<'a>, f: &Function<'_>) -> Option<Vec<&'a str>> {
    if !simple(f) {
        return None;
    }
    let body = f.body.as_ref()?;
    if !body.directives.is_empty() {
        return None;
    }
    let end = body
        .statements
        .last()
        .map_or(body.span.start + 1, |s| s.span().end);
    let mut cursor = f.span.start;
    let mut segments = vec![];
    let text = sem.source_text();
    for node in sem.nodes().iter() {
        let AstKind::ReturnStatement(r) = node.kind() else {
            continue;
        };
        if !body.span.contains_inclusive(r.span) {
            continue;
        }
        if !empty_return(sem, r)
            || !matches!(r.span.source_text(text), "return;" | "return undefined;")
        {
            return None;
        }
        let prefix = text.get(cursor as usize..r.span.start as usize)?;
        if matches!(body.statements.last(),Some(Statement::ReturnStatement(last)) if last.span==r.span)
        {
            segments.push(prefix.trim_end());
            return Some(segments);
        }
        segments.push(prefix);
        cursor = r.span.end;
    }
    segments.push(text.get(cursor as usize..end as usize)?.trim_end());
    Some(segments)
}

pub(super) fn chain<'a>(
    sem: &'a Semantic<'a>,
    call: &CallExpression<'_>,
) -> Option<&'a CallExpression<'a>> {
    let nodes = sem.nodes();
    let AstKind::StaticMemberExpression(m) = nodes.parent_kind(call.node_id.get()) else {
        return None;
    };
    let AstKind::CallExpression(parent) = nodes.parent_kind(m.node_id.get()) else {
        return None;
    };
    (!m.optional
        && !parent.optional
        && m.property.name == "catch"
        && parent.callee.span() == m.span
        && parent.arguments.len() == 1)
        .then_some(parent)
}

fn observe<'a>(
    tree: &Index,
    path: &str,
    sem: &'a Semantic<'a>,
    call: &'a CallExpression<'a>,
    pending: &Expression<'_>,
    offset: usize,
) -> (Observation, Option<Vec<Vec<&'a str>>>) {
    let mut callbacks = Vec::new();
    let mut forms = Vec::new();
    let catch = chain(sem, call);
    let use_kind = if let Some(c) = catch {
        if matches!(result_use(sem, c), "void" | "statement") {
            "catch_discarded"
        } else {
            "catch_observed"
        }
    } else {
        result_use(sem, call)
    };
    let mut valid = !dynamic(sem);
    for (phase, arg) in ["fulfill", "reject"]
        .into_iter()
        .zip(&call.arguments[offset..])
        .chain(catch.map(|c| ("catch", &c.arguments[0])))
    {
        let Argument::FunctionExpression(f) = arg else {
            valid = false;
            continue;
        };
        let shape = normal(sem, f);
        callbacks.push(Handler {
            phase,
            function: range(f.span),
            normal_undefined: shape.is_some(),
            cancellation: cancellation(sem, f, call.span),
        });
        if let Some(form) = shape {
            forms.push(form);
        } else {
            valid = false;
        }
    }
    (
        Observation {
            producer: producer(tree, path, sem, pending),
            result_use: use_kind,
            callbacks,
        },
        valid.then_some(forms),
    )
}

pub(super) fn pair<'a>(
    path: &str,
    trees: &[Index; 2],
    sem: [&'a Semantic<'a>; 2],
    calls: [&'a CallExpression<'a>; 2],
    pending: [&Expression<'_>; 2],
) -> Pair {
    let [(a, left), (b, right)] =
        [0, 1].map(|i| observe(&trees[i], path, sem[i], calls[i], pending[i], i));
    let aligned_void_handlers = left.is_some()
        && left == right
        && a.callbacks
            .iter()
            .map(|x| x.phase)
            .eq(b.callbacks.iter().map(|x| x.phase));
    let conditional_rule = if aligned_void_handlers
        && a.result_use == b.result_use
        && a.producer.is_some()
        && b.producer.is_some()
    {
        match a.result_use {
            "void" | "statement" => Some("discard"),
            "catch_discarded" => Some("discard_after_catch"),
            _ => None,
        }
    } else {
        None
    };
    Pair {
        observations: [a, b],
        aligned_void_handlers,
        conditional_rule,
    }
}

impl Pair {
    pub(super) fn provider(&self) -> Option<&str> {
        self.conditional_rule?;
        let [a, b] = self.observations.each_ref().map(|o| o.producer.as_ref());
        let path = a?.path.as_str();
        (path == b?.path).then_some(path)
    }
}
