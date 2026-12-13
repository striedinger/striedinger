//! Source and emitted module comparisons, coverage gaps and proof boundaries.
use serde_json::{Value, json};
use std::{fs, process::Command};
use tempfile::tempdir;

fn invoke(left: &str, right: &str, extra: &[&str], code: i32) -> Value {
    let dir = tempdir().unwrap();
    fs::write(dir.path().join("source.ts"), left).unwrap();
    fs::write(dir.path().join("emitted.js"), right).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(dir.path())
        .args(["compare", "source.ts", "emitted.js"])
        .args(extra)
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(output.status.code(), Some(code), "{report}");
    assert!(!dir.path().join("artifact").exists());
    report
}
const RECORDS: &[&str] = &["--assume-immutable-records"];

#[test]
fn public_names_match_across_aliases_private_helpers_and_default_exports() {
    let a = "export type Id = number;function add(n:Id){return n+1;} const run=(x:Id)=>add(x); export {run as score};export default function twice(x:Id){return x*2;}";
    let b = "export const score=x=>x+1;export default n=>n*2;";
    let r = invoke(a, b, &[], 0);
    assert_eq!(r["schema_version"], "parity.module.v1");
    assert_eq!(
        r["coverage"],
        json!({"total":2,"verified":2,"different":0,"unresolved":0})
    );
    assert_eq!(r["entries"][0]["name"], "default");
    let score = &r["entries"][1];
    assert_eq!(score["name"], "score");
    let result = &score["observations"][0];
    assert_eq!(
        result["input_domain"],
        json!(["number-boolean-null-undefined"])
    );
    assert!(result["declarations"][0]["helpers"]["add"].is_array());
    assert_eq!(result["observation_path"], json!([]));
    assert_eq!(result["evidence_kind"], "z3-unsat");
}

#[test]
fn union_of_exports_never_silently_drops_a_gap() {
    let a = "export const kept=x=>x;export const removed=x=>x;export const data=0;";
    let b = "export const kept=x=>x;export const added=x=>x;export const data=0;";
    let r = invoke(a, b, &[], 2);
    assert_eq!(r["status"], "UNSUPPORTED");
    assert_eq!(
        r["coverage"],
        json!({"total":4,"verified":1,"different":0,"unresolved":3})
    );
    assert_eq!(r["entries"][0]["diagnostic"], "candidate-only export");
    assert_eq!(r["entries"][3]["diagnostic"], "missing candidate export");
    let changed = invoke(a, &b.replace("kept=x=>x", "kept=x=>!x"), &[], 1);
    assert_eq!(changed["status"], "NOT_EQUIVALENT");
    assert_eq!(changed["coverage"]["unresolved"], 3);
}

#[test]
fn translated_reducer_identifies_the_changed_field() {
    let a = "export function reduce(s,a){if(a.reset)return {count:0,active:false};return {count:s.count+1,active:true};}";
    let b =
        "export const reduce=(s,a)=>a.reset?{count:0,active:false}:{count:s.count+1,active:false};";
    let r = invoke(a, b, RECORDS, 1);
    let entry = &r["entries"][0];
    assert_eq!(
        entry["shape"],
        json!({"kind":"record","keys":["count","active"]})
    );
    assert_eq!(entry["observations"][0]["status"], "SOLVER_VERIFIED");
    let changed = &entry["observations"][1];
    assert_eq!(changed["observation_path"], json!(["active"]));
    assert_eq!(changed["counterexamples"][0]["original"]["payload"], true);
    assert_eq!(changed["counterexamples"][0]["candidate"]["payload"], false);
    assert_eq!(changed["evidence_kind"], "node-witness");
}

#[test]
fn indexed_reads_and_array_returns_replay_missing_and_present_elements() {
    let a = "export const select=s=>[s.items?.[1]??5,s.items?.[0]];";
    let b = "export const select=s=>[s.items?.[1]||5,s.items?.[0]];";
    let r = invoke(a, b, RECORDS, 1);
    let entry = &r["entries"][0];
    assert_eq!(entry["shape"], json!({"kind":"array","length":2}));
    let change = &entry["observations"][0];
    assert_eq!(change["observation_path"], json!([0]));
    let items = &change["counterexamples"][0]["inputs"][0]["fields"]["items"];
    assert_eq!(items["kind"], "array");
    assert!(!items["fields"]["1"].is_null());
    assert_eq!(entry["observations"][1]["status"], "SOLVER_VERIFIED");
    let absent = invoke(
        "const f=x=>x[8];",
        "const f=x=>x[8]===undefined?0:x[8];",
        RECORDS,
        1,
    );
    assert_eq!(absent["input_domain"], json!(["array"]));
    assert_eq!(
        absent["counterexamples"][0]["inputs"],
        json!([{"kind":"array","fields":{}}])
    );
}

#[test]
fn invalid_export_surfaces_and_artifact_requests_cannot_pass() {
    for source in [
        "export {};",
        "export * from './a.js';",
        "export {f} from './a.js';",
        "export let f=x=>x;",
        "export function f(x){return x;} f=x=>0;",
        "export default function f(x){return x;} f=x=>0;",
        "export const f=x=>x;export default class C {}",
        "export const bad=x=>x;export const bad=x=>0;",
        "export default function(){return window;}",
        "export const f=x=>x;export const g=x=>g(x);",
    ] {
        assert_eq!(
            invoke(source, source, &[], 2)["status"],
            "UNSUPPORTED",
            "{source}"
        );
    }
    let source = "export const f=x=>x;export const g=x=>x;";
    for args in [
        ["--domain", "number"],
        ["--proof", "artifact"],
        ["--emit-smt", "artifact"],
    ] {
        assert_eq!(invoke(source, source, &args, 2)["status"], "UNSUPPORTED");
    }
    assert_eq!(
        invoke(source, "const f=x=>x;", &[], 2)["status"],
        "UNSUPPORTED"
    );
}

#[test]
fn explicit_selection_and_isolated_products_still_work() {
    let a = "const local=x=>({x});export const other=()=>sideEffect();";
    let b = "function local(x){return {x:x};}";
    let r = invoke(a, b, &["--function", "local"], 0);
    assert_eq!(r["selection"], "single");
    assert_eq!(r["entries"][0]["name"], "local");
    let r = invoke("const f=x=>[x];", "const g=y=>[y];", &[], 0);
    assert_eq!(r["entries"][0]["name"], Value::Null);
    let r = invoke(
        "export const f=x=>x;",
        "export const f=x=>x;",
        &["--domain", "number"],
        0,
    );
    assert_eq!(
        r["entries"][0]["observations"][0]["domain_source"],
        "explicit"
    );
}
