use parity_core::{ProjectFile, array_forward, sha256};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const PROVIDER: &str = "export function check(v){return Array.isArray(v)}";
const IMPORT: &str = "import {check as test} from './guard';\n";
const CALL: &str = "export function f(x){return Array.isArray(x)}";

fn files<'a>(source: &'a str, helper: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("entry.js", source), ("guard.js", helper)]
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
fn wrap(source: &str) -> String {
    format!("{IMPORT}{}", source.replace("Array.isArray", "test"))
}
fn check(a: &str, b: &str, provider: &str) -> Option<Value> {
    let input = [files(a, provider), files(b, provider)];
    array_forward("entry.js", input.each_ref())
        .ok()
        .flatten()
        .map(|r| json!(r))
}

#[test]
fn keeps_dependency_hash_and_positions_in_both_directions() {
    let prefix = "\"use client\";\nimport { icon } from './icon';\n";
    let body = "export function f({value:x}){function g(y){return Array.isArray(y)}return Array.isArray(x)||g(icon)}";
    let a = format!("{prefix}{body}");
    let b = format!("{prefix}{}", wrap(body));
    for (i, left, right) in [(1, &a, &b), (0, &b, &a)] {
        let result = check(left, right, PROVIDER).unwrap();
        assert_eq!(result["helper_side"], i);
        assert_eq!(result["provider"], "guard.js");
        assert_eq!(result["provider_sha256"], sha256(PROVIDER.as_bytes()));
        assert_eq!(result["export"], "check");
        assert_eq!(result["local"], "test");
        let sites = result["sites"].as_array().unwrap();
        assert_eq!(sites.len(), 2);
        for (item, arg) in sites.iter().zip(["y", "x"]) {
            assert_eq!(item["argument"], arg);
            for (source, key, expected) in [
                (&a, "direct_call", format!("Array.isArray({arg})")),
                (&b, "helper_call", format!("test({arg})")),
            ] {
                let [start, end]: [usize; 2] = serde_json::from_value(item[key].clone()).unwrap();
                assert_eq!(&source[start..end], expected);
            }
        }
    }
}

#[test]
fn refuses_shadowing_writes_uninitialized_reads_and_alias_capture() {
    for source in [
        "function f(Array,x){return Array.isArray(x)}",
        "function f(test,x){return Array.isArray(x)}",
        "function f(x){let Array;return Array.isArray(x)}",
        "function f(x){let y=x;return Array.isArray(y)}",
        "function f(x){x=2;return Array.isArray(x)}",
        "function f(x){globalThis.write=()=>x++;return Array.isArray(x)}",
        "function f(x){globalThis.write=y=>{[x]=y};return Array.isArray(x)}",
        "function f(x){globalThis.write=y=>{for(x of y){}};return Array.isArray(x)}",
        "function f(x){globalThis.write=y=>{({x}=y)};return Array.isArray(x)}",
        "function f(x){eval('x=2');return Array.isArray(x)}",
        "function f(x){return typeof test || Array.isArray(x)}",
        "function f(x){return Array.isArray(x.y)}",
        "function f(x){return Array.isArray(x())}",
        "function f(x){return Array.isArray(...x)}",
        "function f(x){return Array.isArray(x,x)}",
        "function f(x){return Array.isArray?.(x)}",
        "function f(x){return function g(){return Array.isArray(x)}}",
        "function f(x=Array.isArray(y),y){return x}",
    ] {
        assert!(check(source, &wrap(source), PROVIDER).is_none(), "{source}");
    }
}

#[test]
fn requires_an_exact_synchronous_leaf_and_no_other_edits() {
    for provider in [
        "export async function check(x){return Array.isArray(x)}",
        "export function check(x){return Array.isArray(!x)}",
        "export function check(x){return Array.isArray(x,1)}",
        "export function check(Array){return Array.isArray(Array)}",
        "export function check(x=1){return Array.isArray(x)}",
        "export function check(x){return Array.isArray.call(Array,x)}",
        "export function check(x){return Array.isArray(x)};effect()",
        "import './side.js';export function check(x){return Array.isArray(x)}",
        "export function* check(x){return Array.isArray(x)}",
        "export function wrong(x){return Array.isArray(x)}",
        "export {check} from './other';",
        "export {};",
    ] {
        assert!(check(CALL, &wrap(CALL), provider).is_none(), "{provider}");
    }
    let wrapped = wrap(CALL);
    for b in [
        wrapped.replace("return ", "return !"),
        wrapped.replace("test(x)", "test(1)"),
        wrapped.replace("test(x)", "new test(x)"),
        wrapped.clone() + "export {test};",
        wrapped.replace("./guard", "guard"),
        wrapped.replace("./guard", "../guard"),
    ] {
        assert!(check(CALL, &b, PROVIDER).is_none(), "{b}");
    }
}

#[test]
fn rejects_ambiguous_resolution_and_excessive_pairs() {
    let wrapped = wrap(CALL);
    let mut input = [files(CALL, PROVIDER), files(&wrapped, PROVIDER)];
    input[1].insert(
        "guard/index.js".into(),
        ProjectFile {
            path: "guard/index.js",
            text: Some(PROVIDER),
        },
    );
    assert!(
        array_forward("entry.js", input.each_ref())
            .unwrap()
            .is_none()
    );
    for n in [32, 33] {
        let text = format!("function f(x){{{}}}", "Array.isArray(x);".repeat(n));
        assert_eq!(check(&text, &wrap(&text), PROVIDER).is_some(), n == 32);
    }
}
