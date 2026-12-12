//! End-to-end solver, reconstructed witness and policy tests.
use serde_json::{Value, json};
use std::{fs, process::Command};
use tempfile::tempdir;

fn compare(a: &str, b: &str, options: &[&str], code: i32) -> Value {
    let dir = tempdir().unwrap();
    fs::write(dir.path().join("a.ts"), a).unwrap();
    fs::write(dir.path().join("b.js"), b).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(dir.path())
        .args(["compare", "a.ts", "b.js", "--function", "f"])
        .args(options)
        .output()
        .unwrap();
    let r: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(output.status.code(), Some(code), "{r}");
    assert!(!dir.path().join("x.json").exists());
    r
}

const RECORDS: &[&str] = &["--assume-immutable-records"];

#[test]
fn solver_model_replays_as_nested_records_with_special_keys() {
    let r = compare(
        "const f=r=>r.__proto__?.constructor===42.25;",
        "const f=r=>false;",
        RECORDS,
        1,
    );
    let witness = &r["counterexamples"][0];
    assert_eq!(r["semantic_model"], "immutable-records-v1");
    assert_eq!(r["input_domain"], json!(["record"]));
    assert_eq!(witness["origin"], "solver-model");
    assert_eq!(
        witness["inputs"][0]["fields"]["__proto__"]["fields"]["constructor"]["payload"],
        "4045200000000000"
    );
    assert_eq!(witness["original"]["payload"], true);
    assert_eq!(witness["candidate"]["payload"], false);
}

#[test]
fn absent_fields_are_reconstructed_as_missing_keys() {
    let r = compare("const f=r=>r.a?.b;", "const f=r=>r.a?.b??0;", RECORDS, 1);
    let witness = &r["counterexamples"][0];
    assert_eq!(witness["inputs"], json!([{"kind":"record","fields":{}}]));
    assert_eq!(witness["original"], json!({"kind":"undefined"}));
    assert_eq!(witness["candidate"]["payload"], "0000000000000000");
}

#[test]
fn optional_root_is_distinct_from_present_empty_record() {
    let r = compare(
        "const f=r=>r===undefined?false:r.n===undefined;",
        "const f=r=>r?.n===undefined;",
        RECORDS,
        1,
    );
    assert_eq!(r["input_domain"], json!(["record-undefined"]));
    assert_eq!(
        r["counterexamples"][0]["inputs"],
        json!([{"kind":"undefined"}])
    );
}

#[test]
fn helper_composition_preserves_mixed_parameter_order_and_binding_metadata() {
    let r = compare(
        "function g(n){return n>0?n:0;} export function f(r,x){return g(r.a.x-x);}",
        "const f=(a,b)=>{const delta=a.a.x-b;if(delta>0)return delta;return 0;};",
        RECORDS,
        0,
    );
    assert_eq!(r["status"], "SOLVER_VERIFIED");
    assert_eq!(
        r["input_domain"],
        json!(["record", "number-boolean-null-undefined"])
    );
    assert!(r["declarations"][0]["helpers"]["g"].is_array());
    assert_eq!(r["declarations"][1]["helpers"], json!({}));
    assert_eq!(r["domain_source"], "default");
    assert!(r["assumptions"].as_array().unwrap().len() >= 2);
}

#[test]
fn record_mode_never_overrides_or_infers_policy() {
    let source = "const f=r=>r.x;";
    for args in [
        &[][..],
        &["--assume-immutable-records", "--domain", "number"],
        &["--assume-immutable-records", "--proof", "x.json"],
    ] {
        let report = compare(source, source, args, 2);
        assert_eq!(report["status"], "UNSUPPORTED");
        assert_eq!(report["proof_artifacts"], json!([]));
    }
    let report = compare("const f=r=>r?.x;", source, RECORDS, 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    assert_eq!(report["tool_versions"]["z3"], "not_used");
}

#[test]
fn helper_body_change_cannot_reuse_a_previous_result() {
    let baseline = "function h(x){return x>4;} function f(x){return h(x);}";
    let changed = baseline.replace(">4", ">5");
    let r = compare(baseline, &changed, &[], 1);
    assert_eq!(r["status"], "NOT_EQUIVALENT");
    assert_ne!(
        r["declarations"][0]["sha256"],
        r["declarations"][1]["sha256"]
    );
    assert_eq!(r["counterexamples"][0]["origin"], "solver-model");
}
