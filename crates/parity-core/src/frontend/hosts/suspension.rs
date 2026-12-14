use oxc_ast::{
    AstKind,
    ast::{
        ArrowFunctionBody, BindingPattern, Expression, FormalParameters, VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, btree_map::Entry};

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

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ParameterKind {
    Null,
    Boolean,
    Number,
    BigInt,
    String,
    EmptyArray,
    EmptyObject,
    Rest,
}

#[derive(Serialize)]
pub struct ParameterSite {
    pub offset: u32,
    pub kind: ParameterKind,
}

#[derive(Serialize)]
pub struct GuardedBody {
    pub body: [u32; 2],
    pub expression: bool,
    pub asynchronous: bool,
    pub parameter_sites: Vec<ParameterSite>,
    pub sites: Vec<GuardSite>,
}

pub struct RenderModule {
    pub requests: BTreeSet<String>,
    pub entries: Vec<GuardedBody>,
}

fn parameter_sites(parameters: &FormalParameters<'_>) -> Option<Vec<ParameterSite>> {
    let mut sites = Vec::new();
    for p in &parameters.items {
        if !matches!(p.pattern, BindingPattern::BindingIdentifier(_)) {
            return None;
        }
        if let Some(value) = p.initializer.as_deref() {
            let kind = match value {
                Expression::NullLiteral(_) => ParameterKind::Null,
                Expression::BooleanLiteral(_) => ParameterKind::Boolean,
                Expression::NumericLiteral(_) => ParameterKind::Number,
                Expression::BigIntLiteral(_) => ParameterKind::BigInt,
                Expression::StringLiteral(_) => ParameterKind::String,
                Expression::ArrayExpression(a) if a.elements.is_empty() => {
                    ParameterKind::EmptyArray
                }
                Expression::ObjectExpression(o) if o.properties.is_empty() => {
                    ParameterKind::EmptyObject
                }
                _ => return None,
            };
            sites.push(ParameterSite {
                offset: value.span().start,
                kind,
            });
        }
    }
    if let Some(p) = &parameters.rest {
        if !matches!(p.rest.argument, BindingPattern::BindingIdentifier(_)) {
            return None;
        }
        sites.push(ParameterSite {
            offset: p.rest.span.start,
            kind: ParameterKind::Rest,
        });
    }
    Some(sites)
}

struct Boundary<'a> {
    body: Span,
    expression: bool,
    asynchronous: bool,
    parameters: &'a FormalParameters<'a>,
}

fn boundary(kind: AstKind<'_>) -> Option<Boundary<'_>> {
    match kind {
        AstKind::Function(f) if !f.generator => Some(Boundary {
            body: f.body.as_ref()?.span,
            expression: false,
            asynchronous: f.r#async,
            parameters: &f.params,
        }),
        AstKind::ArrowFunctionExpression(f) => Some(Boundary {
            body: f.body.span(),
            expression: !matches!(f.body, ArrowFunctionBody::FunctionBody(_)),
            asynchronous: f.r#async,
            parameters: &f.params,
        }),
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
        let Boundary {
            body,
            expression,
            asynchronous,
            parameters,
        } = boundary(owner)?;
        if !body.contains_inclusive(site)
            || (!asynchronous && matches!(kind, GuardKind::Await | GuardKind::ForAwait))
        {
            return None;
        }
        let entry = match bodies.entry(body.start) {
            Entry::Occupied(e) => e.into_mut(),
            Entry::Vacant(e) => e.insert(GuardedBody {
                body: [body.start, body.end],
                expression,
                asynchronous,
                parameter_sites: parameter_sites(parameters)?,
                sites: Vec::new(),
            }),
        };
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
            "async function f(...[x]){await x}",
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
            "const g=(...{length})=>performance",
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

#[cfg(test)]
mod parameter_tests {
    use crate::{ParameterKind, render_module, render_requests};

    #[test]
    fn default_and_rest_offsets_follow_the_formal_list_once_per_body() {
        let source = r#"const π=1;export async function f(a,b=null,c=false,d=1e40,e=7n,g="λ",h=[],i={},...rest){await import('x');return Date.now()}"#;
        let module = render_module(source).unwrap();
        let [body] = module.entries.as_slice() else {
            panic!()
        };
        let expected = [
            (ParameterKind::Null, "null"),
            (ParameterKind::Boolean, "false"),
            (ParameterKind::Number, "1e40"),
            (ParameterKind::BigInt, "7n"),
            (ParameterKind::String, r#""λ""#),
            (ParameterKind::EmptyArray, "[]"),
            (ParameterKind::EmptyObject, "{}"),
            (ParameterKind::Rest, "...rest"),
        ];
        assert_eq!(body.sites.len(), 3);
        assert_eq!(body.parameter_sites.len(), expected.len());
        for (site, (kind, prefix)) in body.parameter_sites.iter().zip(expected) {
            assert_eq!(site.kind, kind);
            assert!(source[site.offset as usize..].starts_with(prefix));
            assert!(site.offset < body.body[0]);
        }
        assert!(render_requests(source).is_none());
    }

    #[test]
    fn only_parameter_initialization_without_user_code_is_admitted() {
        for source in [
            "function f(x=undefined){return Date.now()}",
            "function f(x=y,y=1){return Date.now()}",
            "function f(x=()=>1){return Date.now()}",
            "function f(x=fetchData()){return Date.now()}",
            "function f(x=import('x')){return 1}",
            "function f(x=Date.now()){return 1}",
            "function f(x={...z}){return crypto}",
            "function f(x={[key()]:1}){return crypto}",
            "function f(x={key:0}){return crypto}",
            "function f(x={__proto__:null}){return crypto}",
            "const f=(x=[,])=>crypto",
            "const f=(x=[...xs])=>crypto",
            "const f=(x=[0])=>crypto",
            "const f=(x=/./)=>performance",
            "const f=({x}=null)=>performance",
            "const f=([x])=>performance",
            "const f=(...[x])=>performance",
            "const f=(...{length})=>performance",
            "function f(...__parityBodyEntry){return Math.random()}",
            "function f(__parityBodyEntry=0){return Math.random()}",
            "function* f(x=0){yield Math.random()}",
            "class C { [Date.now()](x=0){return Math.random()} }",
        ] {
            assert!(render_module(source).is_none(), "{source}");
        }
    }

    #[test]
    fn guard_ordinary_methods_arrows_and_async_bodies_with_literal_parameters() {
        for source in [
            "const f=(x=true)=>Math.random()",
            "const f=(x={},y=[])=>Math.random()",
            "async function f(x=[],y={},...rest){await import('x')}",
            "export const f=async(...xs)=>await xs",
            "async function f(x=0,...xs){await import('x')}",
            "const object={f(x=1){return Date.now()}}",
            "class C {static f(x=''){return performance}}",
            "function f(x=0){return ()=>crypto}",
            "const f=async(a=null)=>(await a)",
        ] {
            assert_eq!(render_module(source).unwrap().entries.len(), 1, "{source}");
            assert!(render_requests(source).is_none());
        }
    }
}
