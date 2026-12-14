use oxc_ast::{
    AstKind,
    ast::{
        ArrowFunctionBody, BindingPattern, Expression, FormalParameters, VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

pub const ENTRY_GUARD: &str = "__parityBodyEntry";

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GuardKind {
    Await,
    ForAwait,
    ImportCall,
    Date,
    Crypto,
    Performance,
    Random,
    ToString,
}

#[derive(Serialize)]
pub struct GuardSite {
    pub offset: u32,
    pub kind: GuardKind,
}

#[derive(Serialize)]
pub struct GuardedBody {
    pub body: [u32; 2],
    pub expression: bool,
    pub asynchronous: bool,
    pub sites: Vec<GuardSite>,
}

pub struct RenderModule {
    pub requests: BTreeSet<String>,
    pub entries: Vec<GuardedBody>,
}

fn simple(parameters: &FormalParameters<'_>) -> bool {
    parameters.rest.is_none()
        && parameters.items.iter().all(|p| {
            p.initializer.is_none() && matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
}

fn boundary(kind: AstKind<'_>) -> Option<(Span, bool, bool)> {
    match kind {
        AstKind::Function(f) if !f.generator && simple(&f.params) => {
            Some((f.body.as_ref()?.span, false, f.r#async))
        }
        AstKind::ArrowFunctionExpression(f) if simple(&f.params) => Some((
            f.body.span(),
            !matches!(f.body, ArrowFunctionBody::FunctionBody(_)),
            f.r#async,
        )),
        _ => None,
    }
}

pub(super) fn entries(sem: &Semantic<'_>) -> Option<Vec<GuardedBody>> {
    let nodes = sem.nodes();
    let mut bodies = BTreeMap::new();
    let mut reserved = false;
    for node in nodes.iter() {
        let (site, kind) = match node.kind() {
            AstKind::ImportMeta(_) => return None,
            AstKind::ImportExpression(import) => {
                if import.phase.is_some()
                    || import.options.is_some()
                    || !matches!(import.source, Expression::StringLiteral(_))
                {
                    return None;
                }
                (import.span, GuardKind::ImportCall)
            }
            AstKind::IdentifierReference(id) => match id.name.as_str() {
                "Date" => (id.span, GuardKind::Date),
                "crypto" => (id.span, GuardKind::Crypto),
                "performance" => (id.span, GuardKind::Performance),
                "globalThis" | "WeakRef" | "FinalizationRegistry" | "Function" | "eval" => {
                    return None;
                }
                name => {
                    reserved |= name == ENTRY_GUARD;
                    continue;
                }
            },
            AstKind::StaticMemberExpression(m) => match m.property.name.as_str() {
                "toString" => (m.property.span, GuardKind::ToString),
                "random" => (m.property.span, GuardKind::Random),
                "stack" | "constructor" => return None,
                _ => continue,
            },
            AstKind::BindingIdentifier(id) => {
                reserved |= id.name == ENTRY_GUARD;
                continue;
            }
            AstKind::VariableDeclaration(d) if d.kind == VariableDeclarationKind::AwaitUsing => {
                return None;
            }
            AstKind::AwaitExpression(a) => (a.span, GuardKind::Await),
            AstKind::ForOfStatement(f) if f.r#await => (f.span, GuardKind::ForAwait),
            _ => continue,
        };
        let owner = nodes.ancestor_kinds(node.id()).find(|kind| {
            matches!(
                kind,
                AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
            )
        })?;
        let (body, expression, asynchronous) = boundary(owner)?;
        if !body.contains_inclusive(site)
            || (!asynchronous && matches!(kind, GuardKind::Await | GuardKind::ForAwait))
        {
            return None;
        }
        let entry = bodies.entry(body.start).or_insert_with(|| GuardedBody {
            body: [body.start, body.end],
            expression,
            asynchronous,
            sites: Vec::new(),
        });
        entry.sites.push(GuardSite {
            offset: site.start,
            kind,
        });
        if bodies.len() > 64 {
            return None;
        }
    }
    if reserved && !bodies.is_empty() {
        return None;
    }
    for e in bodies.values_mut() {
        e.sites.sort_unstable_by_key(|s| s.offset);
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
            assert!(text[site.offset as usize..].starts_with(prefix));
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
            "const f=async(__parityBodyEntry)=>await 0",
            r"async function f(){const \u005f_parityBodyEntry=()=>0;await 0}",
            "async function f(){await __parityBodyEntry}",
            "async function f(){await import(x)}",
            "async function f(){await eval('0')}",
        ] {
            assert!(render_module(source).is_none(), "{source}");
        }
        assert!(render_module(&"void(async()=>await 1);".repeat(65)).is_none());
    }
}

#[cfg(test)]
mod deferred_tests {
    use crate::{GuardKind, render_module, render_requests};

    #[test]
    fn guard_each_operation_and_keep_dynamic_requests_out_of_the_static_graph() {
        let src = "import 'static'; const π=0;function run(){Date.toString();Math.random();crypto;performance;return import('dynamic')}";
        let module = render_module(src).unwrap();
        assert!(render_requests(src).is_none());
        assert_eq!(module.requests.into_iter().collect::<Vec<_>>(), ["static"]);
        let [entry] = module.entries.as_slice() else {
            panic!()
        };
        assert!(!entry.asynchronous && !entry.expression);
        let expected = [
            ("Date", GuardKind::Date),
            ("toString", GuardKind::ToString),
            ("random", GuardKind::Random),
            ("crypto", GuardKind::Crypto),
            ("performance", GuardKind::Performance),
            ("import", GuardKind::ImportCall),
        ];
        assert_eq!(entry.sites.len(), expected.len());
        for (site, (prefix, kind)) in entry.sites.iter().zip(expected) {
            assert_eq!(site.kind, kind);
            assert!(src[site.offset as usize..].starts_with(prefix));
        }
    }

    #[test]
    fn nested_calls_belong_to_their_own_functions() {
        let src = "async function run(){await import('./x');return ()=>Date.now()}";
        let module = render_module(src).unwrap();
        let [outer, inner] = module.entries.as_slice() else {
            panic!()
        };
        assert!(outer.asynchronous && !outer.expression);
        assert!(!inner.asynchronous && inner.expression);
        assert_eq!(outer.sites.len(), 2);
        assert_eq!(outer.sites[0].kind, GuardKind::Await);
        assert_eq!(outer.sites[1].kind, GuardKind::ImportCall);
        assert_eq!(inner.sites[0].kind, GuardKind::Date);
        for src in [
            "export function run(){class C{[Date.now()](){}}}",
            "const f=()=>{return ()=>import('x')}",
            "const o={f(){return Date.now()}}",
            "class C{static async f(){await import('x')}}",
        ] {
            assert_eq!(render_module(src).unwrap().entries.len(), 1);
        }
    }

    #[test]
    fn no_entry_guarantee_for_outside_sites_or_parameter_evaluation() {
        for src in [
            "class C{[Date.now()](){}}",
            "class C extends (import('m')){}",
            "const o={[Math.random()](){}}",
            "const v=class{f=import('x')}",
            "function f(x=Date.now()){}",
            "const g=({x})=>crypto",
            "const g=(...xs)=>performance",
            "function* g(){yield Math.random()}",
            "function g(){return import(name)}",
            "const g=()=>import('x',{})",
            "const g=()=>import.meta",
            "const g=()=>import(`x`)",
            "const g=()=>globalThis",
            "const g=()=>Function('')",
            "const g=()=>o.constructor",
            "const g=()=>o.stack",
            "const g=()=>FinalizationRegistry",
            "const g=()=>WeakRef",
            "const g=()=>eval('x')",
            "const g=()=>{const __parityBodyEntry=0;return Date.now()}",
            "false && import('m')",
            "if(false)Date.now()",
        ] {
            assert!(render_module(src).is_none(), "{src}");
        }
    }
}
