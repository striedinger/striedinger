use parity_core::{ProjectFile, host_changes, sha256};
use serde_json::{Value, json};
use std::collections::BTreeMap;

fn source(side: usize, setup: &str, map: &str) -> String {
    let (tag, role) = [("div", "role:'group',"), ("fieldset", "")][side];
    format!(
        "import {{jsx as h}} from 'react/jsx-runtime';{setup}export function View(){{return h('{tag}',{{{role}children:{map}}})}}"
    )
}

fn compare(a: (&str, &str), b: (&str, &str)) -> Value {
    let inputs = [source(0, a.0, a.1), source(1, b.0, b.1)];
    let rows = host_changes(inputs.each_ref().map(String::as_str)).unwrap();
    let list = rows[0].list_check().unwrap();
    let files = [BTreeMap::new(), BTreeMap::new()];
    json!(list.visit_check("view.js", &files).unwrap())
}

const MAP: &str = "xs.map(x=>h('button',{children:x}))";
const GOOD: &str = "const xs = [1,,3];";

#[test]
fn compares_present_slots_instead_of_assuming_a_shared_length() {
    let a = (GOOD, MAP);
    let b = ("", "[1,undefined,3].map(x=>h('button',{children:x}))");
    let check = compare(a, b);
    assert_eq!(check["origins"][0]["kind"], "private");
    assert_eq!(check["origins"][1]["kind"], "literal");
    assert_eq!(check["origins"][0]["initializer"]["holes"], json!([1]));
    assert_eq!(
        check["observation"],
        json!({
            "visits":[2,3],"equal":false,"counts":[
                {"role":"button","matches":[2,3]},
                {"role":"group","matches":[1,1]}
            ]
        })
    );
    let equal = compare(a, ("const xs=[1,2];", MAP));
    assert_eq!(equal["observation"]["equal"], true);
    let empty = compare(("const xs=[,,,];", MAP), ("const xs=[];", MAP));
    assert_eq!(empty["observation"]["visits"], json!([0, 0]));
}

#[test]
fn checks_every_use_and_resolves_the_actual_binding() {
    let code =
        "const xs = [1,,2]; function other(xs){xs.pop()} xs.map(function row(x,i){return x+i});";
    let check = compare((code, MAP), (GOOD, MAP));
    let uses = check["origins"][0]["uses"].as_array().unwrap();
    assert_eq!(uses.len(), 2);
    assert_eq!(uses[0]["parameters"], 2);
    assert_eq!(uses[1]["parameters"], 1);
    let check = compare(
        ("const xs=[1,2];", "xs.map(x=>h('button',{}))"),
        (GOOD, MAP),
    );
    assert_eq!(check["observation"]["equal"], true);
}

#[test]
fn refuses_escape_mutation_and_hidden_receiver_access() {
    for extra in [
        "xs.length=0;",
        "xs[1]=0;",
        "delete xs[0];",
        "xs.push(2);",
        "xs.sort();",
        "const alias=xs;",
        "globalThis.a={xs};",
        "export {xs as list};",
        "export default xs;",
        "function other(){return xs;}",
        "function other(){return ()=>xs;}",
        "xs.map((x,i,owner)=>owner.pop());",
        "xs.map((...args)=>args[2]);",
        "xs.map(function f(){return arguments[2]});",
        "xs.map(function f(){return ()=>arguments[2]});",
        "xs.map(function f(){return argum\\u0065nts[2]});",
        "xs.map(cb);",
        "xs.map(x=>x, null);",
        "xs.map.call(xs, cb);",
        "Reflect.set(xs,'length',0);",
        "for (const x of xs){}",
        "function edit(){[xs[0]]=[2]}",
    ] {
        let check = compare((GOOD, MAP), (&format!("{GOOD}{extra}"), MAP));
        assert_eq!(check["origins"][1]["kind"], "unresolved", "{extra}");
        assert!(check["observation"].is_null(), "{extra}");
    }
    for init in [
        "let xs=[1];",
        "const xs=[...items];",
        "export const xs=[1];",
        "const {xs}={xs:[0]};",
        "const xs=other;",
    ] {
        assert!(
            compare((init, MAP), (GOOD, MAP))["observation"].is_null(),
            "{init}"
        );
    }
    for map in [
        "xs.map(function(x){const a=arguments[2];return h('button',{})})",
        "xs.map((x,i,a)=>h('button',{}))",
        "xs.map((x=0)=>h('button',{}))",
    ] {
        assert!(
            compare((GOOD, map), (GOOD, MAP))["observation"].is_null(),
            "{map}"
        );
    }
}

#[test]
fn respects_the_length_and_reference_budgets() {
    let array = |n| format!("const xs=[{}];", ",".repeat(n));
    let uses = |n| format!("{GOOD}{}", "xs.map(x=>x);".repeat(n));
    for (init, ok) in [
        (array(256), true),
        (array(257), false),
        (uses(15), true),
        (uses(16), false),
    ] {
        assert_eq!(
            compare((&init, MAP), (GOOD, MAP))["observation"].is_object(),
            ok
        );
    }
}

#[test]
fn diagnostics_for_direct_imports_never_certify_an_exported_array() {
    let inputs = [0, 1].map(|i| source(i, "import {items as xs} from './provider';", MAP));
    let rows = host_changes(inputs.each_ref().map(String::as_str)).unwrap();
    let list = rows[0].list_check().unwrap();
    let provider = "export const items=[1,,3]; items.length=0;";
    let mut files = inputs.each_ref().map(|code| {
        BTreeMap::from([
            (
                "view.js".to_owned(),
                ProjectFile {
                    path: "view.tsx",
                    text: Some(code.as_str()),
                },
            ),
            (
                "provider.js".to_owned(),
                ProjectFile {
                    path: "provider.ts",
                    text: Some(provider),
                },
            ),
        ])
    });
    let check = json!(list.visit_check("view.js", &files).unwrap());
    assert_eq!(
        check["providers"][0]["emitted_sha256"],
        sha256(provider.as_bytes())
    );
    assert_eq!(check["providers"][1]["initializer"]["holes"], json!([1]));
    assert!(check["observation"].is_null());
    files[0].insert(
        "provider/index.js".to_owned(),
        ProjectFile {
            path: "provider/index.ts",
            text: Some(provider),
        },
    );
    files[1].get_mut("view.js").unwrap().text = Some("export {};");
    let stale = json!(list.visit_check("view.js", &files).unwrap());
    assert_eq!(stale["providers"], json!([null, null]));
    assert!(stale["observation"].is_null());
}
