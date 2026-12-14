use oxc_ast::{
    AstKind,
    ast::{ArrowFunctionBody, BindingPattern, FormalParameters, VariableDeclarationKind},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

pub const ENTRY_GUARD: &str = "__parityAsyncEntry";

#[derive(Serialize)]
pub struct AsyncEntry {
    pub body: [u32; 2],
    pub expression: bool,
    pub sites: Vec<u32>,
}

pub struct RenderModule {
    pub requests: BTreeSet<String>,
    pub entries: Vec<AsyncEntry>,
}

fn simple(parameters: &FormalParameters<'_>) -> bool {
    parameters.rest.is_none()
        && parameters.items.iter().all(|p| {
            p.initializer.is_none() && matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
}

fn boundary(kind: AstKind<'_>) -> Option<(Span, bool)> {
    match kind {
        AstKind::Function(f) if f.r#async && !f.generator && simple(&f.params) => {
            Some((f.body.as_ref()?.span, false))
        }
        AstKind::ArrowFunctionExpression(f) if f.r#async && simple(&f.params) => Some((
            f.body.span(),
            !matches!(f.body, ArrowFunctionBody::FunctionBody(_)),
        )),
        _ => None,
    }
}

pub(super) fn entries(sem: &Semantic<'_>) -> Option<Vec<AsyncEntry>> {
    let nodes = sem.nodes();
    let mut bodies = BTreeMap::new();
    let mut reserved = false;
    for node in nodes.iter() {
        match node.kind() {
            AstKind::IdentifierReference(id) => reserved |= id.name == ENTRY_GUARD,
            AstKind::BindingIdentifier(id) => reserved |= id.name == ENTRY_GUARD,
            AstKind::VariableDeclaration(d) if d.kind == VariableDeclarationKind::AwaitUsing => {
                return None;
            }
            AstKind::AwaitExpression(_) | AstKind::ForOfStatement(_) => {
                if matches!(node.kind(), AstKind::ForOfStatement(f) if !f.r#await) {
                    continue;
                }
                let site = node.kind().span();
                let owner = nodes.ancestor_kinds(node.id()).find(|kind| {
                    matches!(
                        kind,
                        AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
                    )
                })?;
                let (body, expression) = boundary(owner)?;
                if !body.contains_inclusive(site) {
                    return None;
                }
                let entry = bodies.entry(body.start).or_insert_with(|| AsyncEntry {
                    body: [body.start, body.end],
                    expression,
                    sites: Vec::new(),
                });
                entry.sites.push(site.start);
                if bodies.len() > 64 {
                    return None;
                }
            }
            _ => {}
        }
    }
    if reserved && !bodies.is_empty() {
        return None;
    }
    for e in bodies.values_mut() {
        e.sites.sort_unstable();
    }
    Some(bodies.into_values().collect())
}

#[cfg(test)]
mod tests {
    use crate::{render_module, render_requests};

    #[test]
    fn module_suspension_includes_computed_keys_and_heritage() {
        for source in [
            "await 0",
            "if(false)await 0",
            "class C extends (await x) {}",
            "class C { [await k] = 1 }",
            "class C{static [await k](){}}",
            "const o={async [await k](){await q}}",
            "for await(const x of []){}",
            "await using x=null",
            "export default (await import('m'))",
            "try{if(false)await 0}catch{}",
        ] {
            assert!(render_module(source).is_none(), "{source}");
        }
        for source in [
            "const o={await:'await'}",
            "import {await as x} from 'dep'",
            "class C{static x=()=>1}",
        ] {
            assert!(render_requests(source).is_some(), "{source}");
        }
    }

    #[test]
    fn async_body_entries_own_only_their_local_sites() {
        let text = "const π=1; async function run(){await a;const f=async x=>await x;for await(const k of xs){} class C{[await b](){}}}";
        let module = render_module(text).unwrap();
        let [outer, inner] = module.entries.as_slice() else {
            panic!()
        };
        assert!(!outer.expression && inner.expression);
        assert_eq!(outer.sites.len(), 3);
        assert_eq!(inner.sites.len(), 1);
        assert_eq!(
            &text[inner.body[0] as usize..inner.body[1] as usize],
            "await x"
        );
        for (site, prefix) in outer.sites.iter().zip(["await a", "for await", "await b"]) {
            assert!(text[*site as usize..].starts_with(prefix));
        }
        for source in [
            "class C{async f(){await 0}}",
            "const o={async await(){await 0}}",
            "void (async()=>await x)()",
            "function f(){return async()=>await 0}",
            "class C{static x=async()=>await 0}",
            "export default async()=>await fn()",
        ] {
            assert_eq!(render_module(source).unwrap().entries.len(), 1);
            assert!(render_requests(source).is_none());
        }
    }

    #[test]
    fn fail_closed_before_body_entry_and_on_guard_shadowing() {
        for source in [
            "async function* g(){yield await x}",
            "async function f({x}){await x}",
            "const f=async(x=g())=>await x",
            "async function f(...xs){await xs}",
            "async function f(){await using x=null}",
            "const f=async(__parityAsyncEntry)=>await 0",
            r"async function f(){const \u005f_parityAsyncEntry=()=>0;await 0}",
            "async function f(){await __parityAsyncEntry}",
            "async function f(){await import('x')}",
            "async function f(){await eval('0')}",
        ] {
            assert!(render_module(source).is_none(), "{source}");
        }
        assert!(render_module(&"void(async()=>await 1);".repeat(65)).is_none());
    }
}
