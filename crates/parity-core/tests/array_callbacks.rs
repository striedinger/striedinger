use parity_core::{ProjectFile, array_callbacks};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const WRAP: &str = "function wrap(value){ return transform(value); }";
const DECL: &str = "function transform(x){ return {x}; }";
const IMPORT: &str = "import {run as transform} from './worker';";
const PROVIDER: &str = "export function run(v){ return v * 2; }";

fn tree<'a>(caller: &'a str, provider: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("file.js", caller), ("worker.js", provider)]
        .into_iter()
        .map(|(path, s)| {
            (
                path.into(),
                ProjectFile {
                    path,
                    text: Some(s),
                },
            )
        })
        .collect()
}

fn check(calls: [&str; 2], providers: [&str; 2]) -> Value {
    let trees = [0, 1].map(|i| tree(calls[i], providers[i]));
    json!(array_callbacks("file.js", trees.each_ref()).unwrap_or_default())
}

fn pair(prefix: &str, method: &str) -> [String; 2] {
    ["transform", WRAP]
        .map(|arg| format!("{prefix} export function view(xs){{ return xs.{method}({arg}); }}"))
}

#[test]
fn nested_strict_declarations_match_on_both_sides() {
    for method in [
        "map",
        "filter",
        "some",
        "every",
        "flatMap",
        "find",
        "findIndex",
        "findLast",
        "findLastIndex",
    ] {
        let [a,b]=["transform",WRAP].map(|arg|format!("export function view(xs){{ const k='📕';return xs.{method}({arg}); function transform(x){{return [k,x]}} }}"));
        for (i, order) in [[b.as_str(), a.as_str()], [&a, &b]].into_iter().enumerate() {
            let result = check(order, [""; 2]);
            let row = &result[0];
            assert_eq!(row["wrapped_side"], i);
            assert_eq!(row["method"], method);
            assert_eq!(row["target"], "transform");
            assert_eq!(row["provider"], Value::Null);
            for (key, text) in [
                ("arguments", WRAP),
                ("references", "transform"),
                ("declarations", "function transform(x){return [k,x]}"),
            ] {
                let [start, end] = [0, 1]
                    .map(|j: usize| usize::try_from(row[key][i][j].as_u64().unwrap()).unwrap());
                assert_eq!(&order[i][start..end], text);
            }
        }
    }
}

#[test]
fn resolves_named_imports_and_rejects_ambiguous_or_changed_targets() {
    let callers = pair(IMPORT, "filter");
    let sources = callers.each_ref().map(String::as_str);
    let row = &check(sources, [PROVIDER; 2])[0];
    assert_eq!(row["provider"]["path"], "worker.js");
    assert_eq!(row["provider"]["export"], "run");
    for mutation in [
        "export function run(v,i){return i;}",
        "export function run(v){return arguments.length;}",
        "export function run(v){return ()=>arguments[2];}",
        "export function run(v){return eval('arguments')}",
        "export const run = x => x;",
        "export function run(v){return v;} run = other;",
        "export function other(v){return v;}",
        "export {run} from './alias';",
    ] {
        for providers in [[PROVIDER, mutation], [mutation, PROVIDER]] {
            assert_eq!(check(sources, providers), Value::Null, "{mutation}");
        }
    }
    let left = tree(sources[0], PROVIDER);
    let mut right = tree(sources[1], PROVIDER);
    let path = "worker/index.js";
    right.insert(
        path.into(),
        ProjectFile {
            path,
            text: Some(PROVIDER),
        },
    );
    assert!(
        array_callbacks("file.js", [&left, &right])
            .unwrap()
            .is_none()
    );
}

#[test]
fn callable_identity_arity_and_argument_observation_must_be_stable() {
    for prefix in [
        "function transform(x){return arguments[1]}",
        r"function transform(x){return ()=>argu\u006dents.length}",
        "function transform(x,y){return y;}",
        "function transform(...rest){return rest;}",
        "function transform(x,...rest){return rest;}",
        "function transform(x=side()){return x;}",
        "function transform(x){return x} function g(){transform=other;}",
        "function transform(x){return x} eval('transform = f')",
        "function transform(x){return x} [transform]=list;",
        "const transform = proxy;",
        "import {transform} from 'external';",
        "function* transform(x){yield x;}",
        "",
    ] {
        let calls = pair(prefix, "map");
        assert_eq!(
            check(calls.each_ref().map(String::as_str), [""; 2]),
            Value::Null,
            "{prefix}"
        );
    }
}

#[test]
fn only_exact_forwarding_is_accepted() {
    let [a, b] = pair(DECL, "map");
    for mutation in [
        "function transform(value){return transform(value)}",
        "function wrap(transform){return transform(transform)}",
        "function wrap(value){return transform(other)}",
        "function wrap(value){return other(value)}",
        "function wrap(value){return transform(value,1)}",
        "function wrap(value){transform(value)}",
        "function wrap(value){return transform?.(value)}",
        "async function wrap(value){return transform(value)}",
        "function wrap(value=0){return transform(value)}",
        "function wrap(value){side();return transform(value)}",
        "function wrap(value){return transform(...value)}",
        "function wrap(value){return helpers.transform(value)}",
    ] {
        assert_eq!(
            check([&a, &b.replace(WRAP, mutation)], [""; 2]),
            Value::Null,
            "{mutation}"
        );
    }
    for suffix in [";run();", ";export const extra = 1;"] {
        assert_eq!(check([&a, &format!("{b}{suffix}")], [""; 2]), Value::Null);
    }
    for method in ["forEach", "sort", "reduce", "replace", "map?.", "custom"] {
        assert_eq!(
            check(pair(DECL, method).each_ref().map(String::as_str), [""; 2]),
            Value::Null
        );
    }
    let receivers = ["transform", WRAP].map(|arg| format!("{DECL} xs.map({arg}, self);"));
    assert_eq!(
        check(receivers.each_ref().map(String::as_str), [""; 2]),
        Value::Null
    );
}

#[test]
fn chained_sites_keep_distinct_ranges_and_refuse_partial_credit() {
    let [a, b] = ["transform", WRAP].map(|x| format!("{DECL} const out=xs.map({x}).filter({x});"));
    let results = check([&a, &b], [""; 2]);
    assert_eq!(results.as_array().unwrap().len(), 2);
    assert_eq!(
        check(
            [
                &a,
                &b.replacen("return transform(value)", "return transform(other)", 1)
            ],
            [""; 2]
        ),
        Value::Null
    );
    for (count, accepted) in [(32, true), (33, false)] {
        let trees = ["transform", WRAP]
            .map(|x| format!("{DECL} {}", format!("xs.map({x});").repeat(count)));
        assert_eq!(
            check(trees.each_ref().map(String::as_str), [""; 2]).is_array(),
            accepted
        );
    }
}
