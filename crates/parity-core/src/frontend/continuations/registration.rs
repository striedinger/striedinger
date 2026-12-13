use super::{AsyncDeclaration, Bindings, CallbackCheck, Site, project, range};
use crate::{
    frontend::emitted_jsx::{exported, imported, inspect, stable},
    sha256,
};
use oxc_ast::{
    AstKind,
    ast::{Expression, Function, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan};
use serde::Serialize;
use std::collections::BTreeMap;

type Bytes = [u32; 2];

#[derive(Serialize)]
pub struct Registration {
    owner: String,
    helper: AsyncDeclaration,
    sides: [Side; 2],
}

#[derive(Serialize)]
struct Side {
    function: Bytes,
    statement: Bytes,
    prefix_sha256: String,
    pending_sha256: String,
    producer: AsyncDeclaration,
    dynamic_target: Option<String>,
    tails: [Tail; 2],
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Tail {
    Fallthrough,
    BareReturn,
    ReturnUndefined,
}

fn tail(sem: &Semantic<'_>, f: &Function<'_>) -> Option<Tail> {
    let mut end = Tail::Fallthrough;
    for node in sem.nodes().iter() {
        let AstKind::ReturnStatement(ret) = node.kind() else {
            continue;
        };
        if !f.span.contains_inclusive(ret.span) {
            continue;
        }
        if ret.span != f.body.as_ref()?.statements.last()?.span() {
            return None;
        }
        end = match &ret.argument {
            None => Tail::BareReturn,
            Some(Expression::Identifier(id))
                if id.name == "undefined"
                    && sem
                        .scoping()
                        .get_reference(id.reference_id.get()?)
                        .symbol_id()
                        .is_none() =>
            {
                Tail::ReturnUndefined
            }
            _ => return None,
        };
    }
    Some(end)
}

fn owner<'a>(sem: &Semantic<'a>, site: &Site<'_>) -> Option<(&'a Function<'a>, Bytes)> {
    let nodes = sem.nodes();
    let mut parents = nodes.ancestor_kinds(site.call.node_id.get());
    let parent = match parents.next()? {
        AstKind::UnaryExpression(e) if e.operator.as_str() == "void" => parents.next()?,
        other => other,
    };
    let AstKind::ExpressionStatement(statement) = parent else {
        return None;
    };
    let AstKind::FunctionBody(body) = parents.next()? else {
        return None;
    };
    let AstKind::Function(f) = parents.next()? else {
        return None;
    };
    if f.r#async || f.generator || body.statements.last()?.span() != statement.span {
        return None;
    }
    Some((f, range(statement.span)))
}

pub(in crate::frontend) fn exported_request(text: &str, name: &str) -> Option<(Bytes, String)> {
    inspect(text, |program, sem| {
        let f = exported(program).next()?;
        let id = f.id.as_ref()?;
        let body = f.body.as_ref()?;
        if program.body.len() != 1
            || !program.directives.is_empty()
            || id.name != name
            || f.r#async
            || !f.params.items.is_empty()
            || f.params.rest.is_some()
            || !body.directives.is_empty()
        {
            return None;
        }
        stable(sem.scoping(), id)?;
        let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
            return None;
        };
        let Expression::ImportExpression(import) = ret.argument.as_ref()? else {
            return None;
        };
        let Expression::StringLiteral(literal) = &import.source else {
            return None;
        };
        if import.phase.is_some() || import.options.is_some() {
            return None;
        }
        Some((range(f.span), literal.value.as_str()?.to_owned()))
    })
    .ok()?
}

fn loader(env: &Bindings<'_, '_, '_>, site: &Site<'_>) -> Option<(AsyncDeclaration, String)> {
    let Expression::CallExpression(call) = site.pending else {
        return None;
    };
    if call.optional || !call.arguments.is_empty() {
        return None;
    }
    let (spec, name) = imported(env.semantic, &call.callee)?;
    let files = &env.library.files;
    let path = project::resolve(files, &BTreeMap::new(), env.path, spec, false).ok()?;
    if path == env.path {
        return None;
    }
    let text = files.get(&path)?.text?;
    let (declaration, request) = exported_request(text, name)?;
    let target = project::resolve(files, &BTreeMap::new(), &path, &request, false).ok()?;
    let declaration_sha256 = sha256(
        text.get(declaration[0] as usize..declaration[1] as usize)?
            .as_bytes(),
    );
    Some((
        AsyncDeclaration {
            path,
            sha256: sha256(text.as_bytes()),
            name: name.to_owned(),
            declaration,
            declaration_sha256,
            wrapper: false,
        },
        target,
    ))
}

fn side(
    env: &Bindings<'_, '_, '_>,
    site: &Site<'_>,
    f: &Function<'_>,
    statement: Bytes,
    producer: Option<&AsyncDeclaration>,
) -> Option<Side> {
    let (producer, dynamic_target) = if let Some(declaration) = producer {
        (declaration.clone(), None)
    } else {
        let (declaration, target) = loader(env, site)?;
        (declaration, Some(target))
    };
    let [ok, err] = site.callbacks.as_slice() else {
        return None;
    };
    Some(Side {
        function: range(f.span),
        statement,
        prefix_sha256: sha256(
            env.text
                .get(f.span.start as usize..statement[0] as usize)?
                .as_bytes(),
        ),
        pending_sha256: sha256(site.pending.span().source_text(env.text).as_bytes()),
        producer,
        dynamic_target,
        tails: [tail(env.semantic, ok)?, tail(env.semantic, err)?],
    })
}

pub(super) fn pair(
    [original, candidate]: [&Bindings<'_, '_, '_>; 2],
    [direct, wrapped]: [&Site<'_>; 2],
    producers: &[Option<AsyncDeclaration>; 2],
    checks: &[CallbackCheck],
) -> Option<Registration> {
    if checks.len() != 2
        || checks
            .iter()
            .any(|c| matches!(c, CallbackCheck::Unsupported { .. }))
    {
        return None;
    }
    let (first, left) = owner(original.semantic, direct)?;
    let (second, right) = owner(candidate.semantic, wrapped)?;
    let name = first.id.as_ref()?.name.as_str();
    if name.len() > 256
        || name != second.id.as_ref()?.name.as_str()
        || !first.params.content_eq(&second.params)
        || original
            .text
            .get(first.span.start as usize..left[0] as usize)?
            != candidate
                .text
                .get(second.span.start as usize..right[0] as usize)?
        || direct.pending.span().source_text(original.text)
            != wrapped.pending.span().source_text(candidate.text)
    {
        return None;
    }
    let before = side(original, direct, first, left, producers[0].as_ref())?;
    let after = side(candidate, wrapped, second, right, producers[1].as_ref())?;
    let original = &before.producer;
    let candidate = &after.producer;
    if original.path != candidate.path
        || original.name != candidate.name
        || original.declaration_sha256 != candidate.declaration_sha256
        || before.dynamic_target != after.dynamic_target
    {
        return None;
    }
    Some(Registration {
        owner: name.to_owned(),
        helper: wrapped.helper.clone()?,
        sides: [before, after],
    })
}
