use parity_core::{ProjectFile, linked_returns};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const CONSUMER: &str =
    "import { paint as draw } from './api'; export function render(x){ draw(x,x); }";
const PROVIDER: &str = "export function paint(x,y){ change(x,y); }";
const GET: &str = "export function get(x){const ctx=x.context('2d',{cache:true}); if(!ctx) throw Error(); return ctx;}";
const PAINT: &str =
    "export function paint(x,y){ if(x.width!==y.width) x.width=y.width; get(x).put(y,0,0); }";

fn pair<'a>(provider: &'a str, caller: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("api.js", provider), ("render.js", caller)]
        .into_iter()
        .map(|(path, text)| {
            (
                path.into(),
                ProjectFile {
                    path,
                    text: Some(text),
                },
            )
        })
        .collect()
}
fn changed(source: &str) -> String {
    format!("{}\n return x; }}", source.strip_suffix(" }").unwrap())
}
fn report(module: &str, caller: &str) -> Value {
    serde_json::to_value(linked_returns([
        &pair(module, caller),
        &pair(&changed(module), caller),
    ]))
    .unwrap()
}

#[test]
fn compare_calls_without_identifying_whole_consumers() {
    let b = changed(PROVIDER);
    let prefix = format!("const str='🔥'; {CONSUMER}");
    for (i, trees) in [
        [pair(&b, &prefix), pair(PROVIDER, CONSUMER)],
        [pair(PROVIDER, CONSUMER), pair(&b, &prefix)],
    ]
    .iter()
    .enumerate()
    {
        let r = serde_json::to_value(linked_returns(trees.each_ref())).unwrap();
        let p = &r["providers"][0];
        assert_eq!(p["change"]["return_side"], i);
        assert!(p["change"]["helpers"][0].get("api_witness").is_none());
        let link = &p["links"][0];
        assert_eq!(link["status"], "PROVEN_EQUIVALENT");
        for (j, tree) in trees.iter().enumerate() {
            let side = &link["sides"][j];
            assert_eq!(side["local"], "draw");
            let [start, end]: [usize; 2] =
                serde_json::from_value(side["calls"][0].clone()).unwrap();
            assert_eq!(&tree["render.js"].text.unwrap()[start..end], "draw(x,x)");
        }
    }
}

#[test]
fn no_claim_for_unresolved_or_consumed_calls() {
    let after = changed(PROVIDER);
    let a = pair(PROVIDER, CONSUMER);
    for c in [
        "export {draw};",
        "publish(draw);",
        "draw.call(null,1);",
        "new draw();",
        "const b=draw(1);",
        "draw?.(1);",
        "draw(1) || fail();",
        "const r={draw};",
        "function leak(){return draw(1)}",
        "const t=()=>draw(1);",
        "eval('draw');",
        "draw=other;",
        "draw(draw);",
        "const p=import('./api').then(m=>m.paint); export {draw as x};",
    ] {
        let caller = format!("{CONSUMER} {c}");
        assert!(report(PROVIDER, &caller).is_null(), "{c}");
        assert!(
            linked_returns([&a, &pair(&after, &caller)]).is_none(),
            "{c}"
        );
    }
    for b in [
        CONSUMER.replace("./api", "./unknown"),
        CONSUMER.replace("draw(x,x)", "draw(y,x)"),
        CONSUMER.replace("render(x)", "render(x,draw)"),
        CONSUMER.replace("paint as", "other as"),
        CONSUMER.replace("{ paint as draw }", "* as draw"),
    ] {
        assert!(linked_returns([&a, &pair(&after, &b)]).is_none(), "{b}");
    }
    let mut both = pair(&after, CONSUMER);
    both.insert(
        "api/index.js".into(),
        ProjectFile {
            path: "api/index.js",
            text: Some(&after),
        },
    );
    assert!(linked_returns([&a, &both]).is_none());
}

#[test]
fn api_normal_path_uses_shared_identity_and_inert_methods() {
    let module = format!("{GET} {PAINT}");
    let api = report(&module, "");
    let p = &api["providers"][0];
    assert_eq!(p["links"], json!([]));
    assert_eq!(
        p["change"]["helpers"][0]["api_witness"],
        json!({"status":"NOT_EQUIVALENT","arguments":2,"false_guards":["width"],"calls":["context","put"]})
    );
    let both = report(&module, CONSUMER);
    assert_eq!(
        both["providers"][0]["links"][0]["status"],
        "PROVEN_EQUIVALENT"
    );
    assert_eq!(both["providers"][0]["change"], p["change"]);
}

#[test]
fn unsupported_normal_paths_never_create_api_witnesses() {
    let base = format!("{GET} {PAINT}");
    for (before, after) in [
        ("y.width", "y.height"),
        ("!==", "==="),
        ("!ctx", "ctx"),
        ("if(!ctx)", "if(!ctx.value)"),
        ("throw Error();", "throw Error(); else throw 1;"),
        ("return ctx;", "return ctx.then;"),
        ("get(x).put", "get(y.val).put"),
        ("get(x).put", "get(x)[key]"),
        ("get(x).put", "get(x)?.put"),
        ("put(y,", "put(...y,"),
        ("put(y,", "put(z,"),
        ("cache:true", "[side()]:true"),
        ("cache:true", "cache:read()"),
        ("cache:true", "...extra"),
        ("function get", "async function get"),
        ("function get", "function* get"),
        ("function get(x)", "function get(x=load())"),
        ("get(x).put", "throw Error(); get(x).put"),
        ("get(x).put", "return x; get(x).put"),
        ("get(x).put", "y.put.call"),
        ("get(x).put", "const get=fail; get(x).put"),
        ("get(x).put", "if(false) get(x).put"),
    ] {
        let module = base.replace(before, after);
        assert_ne!(module, base);
        assert!(report(&module, "").is_null(), "{module}");
    }
}

#[test]
fn altered_prefix_or_unsafe_export_is_ineligible() {
    for provider in [
        "export async function paint(x,y){change(x,y); }",
        "export function* paint(x,y){change(x,y); }",
        "export function paint(x,y=1){change(x,y); }",
        "export function paint(x,y){x=y; }",
        "export function paint(x,y){eval('x'); }",
        "export function paint(x,y){change(x,y); paint(x,y); }",
        "const leak=()=>paint; export function paint(x,y){change(x,y); }",
    ] {
        assert!(report(provider, CONSUMER).is_null(), "{provider}");
    }
    let a = pair(PROVIDER, CONSUMER);
    for provider in [
        changed(PROVIDER).replace("change(x", "change(y"),
        changed(PROVIDER).replace("return x;", "return x.y;"),
        changed(PROVIDER).replace("return x;", "return (x);"),
    ] {
        assert!(linked_returns([&a, &pair(&provider, CONSUMER)]).is_none());
    }
}

#[test]
fn early_exits_never_extend_public_api_witnesses() {
    let a = "export function paint(x,y){ if(x.width!==y.width) return; x.put(y); }";
    let b = changed(&a.replace("return;", "return x;"));
    assert!(linked_returns([&pair(a, CONSUMER), &pair(&b, CONSUMER)]).is_none());
}
