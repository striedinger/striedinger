use parity_core::{Initialization, initialization};
use serde_json::json;
use std::{collections::BTreeMap, fmt::Write};

fn compare(a: &str, b: &str, leaf: &str) -> Result<Initialization, String> {
    let mut files = BTreeMap::new();
    files.insert("entry.js".into(), [a, b]);
    files.insert("leaf.js".into(), [leaf; 2]);
    initialization(&files)
}

#[test]
fn live_reexports_follow_the_original_cell_across_a_diamond() {
    let state = "export let x=1; export function set(n){ x=n; }";
    let left = "export {x as value} from './state.js'; log(1);";
    let right = "export {set} from './state.js'; log(2);";
    let a = "import {value} from './left.js'; import {set} from './right.js'; set(3); log(value);";
    let b = "import './left.js'; import './right.js'; import {x as value,set} from './state.js'; set(3); log(value);";
    for pair in [[a, b], [b, a]] {
        let result = initialization(&BTreeMap::from([
            ("entry.js".into(), pair),
            ("left.js".into(), [left; 2]),
            ("right.js".into(), [right; 2]),
            ("state.js".into(), [state; 2]),
        ]))
        .unwrap();
        let entry = &serde_json::to_value(result).unwrap()["modules"][0];
        assert_eq!(entry["evaluation"], json!([3, 1, 2, 0]));
        for record in entry["records"].as_array().unwrap() {
            assert_eq!(
                record["imports"]["value"],
                json!({"module":3,"binding":"x"})
            );
        }
    }
}

#[test]
fn unobserved_import_still_needs_valid_linkage_and_inert_dependencies() {
    let before = "log(1);";
    let after = "import {x} from './leaf.js'; log(1);";
    assert!(compare(before, after, "export function x() { throw new Error(); }").is_ok());
    for provider in [
        "export function y(){}",
        "export let x=effect();",
        "export function x(){} throw Error();",
        "export function x(){} while(true){}",
        "import './entry.js'; export function x(){}",
        "import './missing.js'; export function x(){}",
        "export {x} from './leaf.js';",
        "export {x} from './missing.js';",
    ] {
        assert!(compare(before, after, provider).is_err(), "{provider}");
    }
}

#[test]
fn never_erase_free_reads_writes_eval_or_early_errors() {
    for body in [
        "log(x);",
        "log(typeof x);",
        "function f(){return {x};}",
        "export function f(a=x){ return a; }",
        "class C { [x](){} }",
        "x=7;",
        "++x;",
        "({x}=o);",
        "for (x of xs) {}",
        "eval('x');",
        "function f(){return (e\\u0076al)('x');}",
        "const x=2;",
        "var x;",
        "function x(){}",
    ] {
        let after = format!("import {{x}} from './leaf.js'; {body}");
        assert!(
            compare(body, &after, "export function x(){}").is_err(),
            "{body}"
        );
    }
}

#[test]
fn reject_changed_api_target_order_and_hidden_async_boundaries() {
    let leaf = "export function x(){} export function y(){}";
    assert!(
        compare(
            "export {x as z} from './leaf.js';",
            "export {y as z} from './leaf.js';",
            leaf
        )
        .is_err()
    );
    for source in [
        "import 'package';",
        "import '../leaf.js';",
        "import './leaf';",
        "import './leaf.js?worker';",
        "import './leaf.js' with {type:'json'};",
        "export * from './leaf.js';",
        "log(1); import './leaf.js';",
        "await 0;",
        "for await (const x of xs){}",
        "await using x=resource();",
        "import('./leaf.js');",
        "log(import.meta);",
        "import './entry.js';",
    ] {
        assert!(compare(source, source, leaf).is_err(), "{source}");
    }
    assert!(compare("throw 1;", "throw 2;", leaf).is_err());
}

#[test]
fn evaluate_every_root_and_preserve_effect_order() {
    let a = "import './b.js'; import './c.js';";
    let b = "import './c.js'; import './b.js';";
    let mut files = BTreeMap::from([
        ("a.js".into(), [a, b]),
        ("b.js".into(), ["trace(1);"; 2]),
        ("c.js".into(), ["trace(2);"; 2]),
        ("main.js".into(), ["import './b.js'; import './a.js';"; 2]),
    ]);
    assert!(initialization(&files).is_err());
    files.insert("a.js".into(), [a, a]);
    assert!(initialization(&files).is_ok());
}

#[test]
fn bounded_graphs_do_not_silently_truncate() {
    let mut modules = BTreeMap::new();
    for i in 0..256 {
        modules.insert(format!("{i}.js"), ["export function f(){}"; 2]);
    }
    assert!(initialization(&modules).is_ok());
    modules.insert("large.js".into(), [""; 2]);
    assert!(initialization(&modules).is_err());
    let mut many = BTreeMap::new();
    let mut exports = String::new();
    for i in 0..100 {
        write!(exports, "export let x{i}=1;").unwrap();
    }
    for i in 0..21 {
        many.insert(format!("{i}.js"), [exports.as_str(); 2]);
    }
    assert!(initialization(&many).is_err());
}

fn consume() -> [&'static str; 2] {
    [
        "import {make as f} from './leaf.js'; function view({ x }){return x;} export function run(v){return view(f(v));}",
        "import {make as f} from './leaf.js'; function view(obj){const { x } = obj; return x;} export function run(v){return view(f(v));}",
    ]
}

#[test]
fn cross_module_record_summary_follows_live_bindings() {
    let [a, b] = consume();
    let leaf = "export function build(v){return v ? {x:v} : {x:null}}";
    for pair in [[a, b], [b, a]] {
        let result = initialization(&BTreeMap::from([
            ("entry.js".to_owned(), pair),
            (
                "leaf.js".to_owned(),
                ["export {build as make} from './provider.js';"; 2],
            ),
            ("provider.js".to_owned(), [leaf; 2]),
        ]))
        .unwrap();
        assert_eq!(result.relocations(), 1);
        let proof = &json!(result)["modules"][0]["relocation"]["closed"]["sites"][0][0];
        assert_eq!(proof["keys"], json!(["x"]));
        assert_eq!(proof["producer"]["name"], "build");
        assert_eq!(proof["producer"]["import"], json!({"local":"f","module":2}));
    }
}

#[test]
fn closed_graph_rejects_missing_guarantees_and_drift() {
    let [a, b] = consume();
    let leaf = "export function make(v){return {x:v}}";
    for invalid in [
        "export function make(v){return v ? {x:v} : null}",
        "export function make(v){return {x:v}} make = other;",
        "export function make(v){return {x:v}} export function reset(){({make}=o)}",
        "export function make(v){return {x:v}} export function reset(){eval('make=other')}",
        "export function make(v){return {get x(){return v}}}",
        "export async function make(v){return {x:v}}",
        "export function make(v){return {x:v}} import './entry.js';",
    ] {
        assert!(compare(a, b, invalid).is_err(), "{invalid}");
    }
    for replacement in ["function run(v, f)", "function run(v=f(null), f)"] {
        assert!(
            compare(
                &a.replace("function run(v)", replacement),
                &b.replace("function run(v)", replacement),
                leaf
            )
            .is_err()
        );
    }
    assert!(
        initialization(&BTreeMap::from([
            ("entry.js".into(), [a, b]),
            (
                "leaf.js".into(),
                [leaf, "export function make(v){return {x:0}}"]
            ),
        ]))
        .is_err()
    );
}

#[test]
fn relocation_budget_fails_closed_instead_of_skipping_modules() {
    let mut files =
        BTreeMap::from([("leaf.js".into(), ["export function make(x){return {x}}"; 2])]);
    for i in 0..16 {
        files.insert(format!("entry{i}.js"), consume());
    }
    assert_eq!(initialization(&files).unwrap().relocations(), 16);
    files.insert("overflow.js".into(), consume());
    assert!(initialization(&files).is_err());
}
