use serde_json::{Value, json};
use std::{fs, process::Command};

fn check(args: &[&str], files: &[(&str, &str)], code: i32) -> Value {
    let dir = tempfile::tempdir().unwrap();
    for (file, text) in files {
        fs::write(dir.path().join(file), text).unwrap();
    }
    let out = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(dir.path())
        .args(args)
        .output()
        .unwrap();
    let result: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(out.status.code(), Some(code), "{result}");
    assert_eq!(
        result["schema_version"],
        if args[0] == "compare" {
            "parity.module.v1"
        } else {
            "parity.correctness.v1"
        }
    );
    result
}

fn contract(source: &str, spec: &str, code: i32) -> Value {
    check(
        &["verify", "f.ts", "--spec", "spec.ts"],
        &[("f.ts", source), ("spec.ts", spec)],
        code,
    )
}

#[test]
fn proves_a_postcondition_under_a_witnessed_precondition() {
    let r = contract(
        "export const absolute = (x:number) => x<0 ? -x:x;",
        "export const requires_absolute = x => typeof x === 'number' && x === x;
        export const ensures_absolute = (result,x) => result >= 0 && (result===x || result===-x);",
        0,
    );
    let jobs = &r["entries"][0]["obligations"];
    assert_eq!(jobs[1]["status"], "WITNESSED");
    assert_eq!(jobs[2]["evidence_kind"], "z3-unsat");
    assert_eq!(r["status"], "SOLVER_VERIFIED");
}

#[test]
fn annotations_do_not_hide_undefined_or_nan() {
    let r = contract(
        "export const f=(x:number)=>x;",
        "export const ensures_f=r=>r===r && typeof r==='number';",
        1,
    );
    let examples = r["entries"][0]["obligations"][0]["counterexamples"]
        .as_array()
        .unwrap();
    assert!(
        examples
            .iter()
            .any(|v| v["inputs"][0]["kind"] == "undefined")
    );
    assert!(
        examples
            .iter()
            .any(|v| v["inputs"][0]["payload"] == "7ff8000000000000")
    );
}

#[test]
fn z3_finds_a_throw_outside_the_edge_corpus() {
    let r = check(
        &["verify", "f.js"],
        &[(
            "f.js",
            "export function f(x) { if(x===919) throw 42; return 42; }",
        )],
        1,
    );
    let witness = &r["entries"][0]["obligations"][0]["counterexamples"][0];
    assert_eq!(witness["origin"], "solver-model");
    assert_eq!(witness["implementation"]["kind"], "throw");
    assert_eq!(r["status"], "VIOLATED");
}

#[test]
fn unreachable_throws_and_guarded_throws_are_distinct() {
    let source = "export function f(x) { if (x===0) throw 1; return 2; }";
    contract(
        source,
        "export const requires_f=x=>x!==0;export const ensures_f=r=>r===2;",
        0,
    );
    let r = check(
        &["verify", "f.js"],
        &[(
            "f.js",
            "export function f(x){if(x===0){if(x!==0) throw 0; return 1;} return 0;}",
        )],
        0,
    );
    assert_eq!(r["status"], "SOLVER_VERIFIED");
    let r = check(&["compare", "a.js", "a.js"], &[("a.js", source)], 2);
    assert_eq!(r["status"], "UNSUPPORTED");
}

#[test]
fn coverage_includes_unsupported_exports_and_missing_specs() {
    let r = contract(
        "export const a=x=>x; export const b=async x=>x;export const c=x=>x;",
        "export const ensures_a=r=>true; export const ensures_b=r=>true;",
        2,
    );
    assert_eq!(
        r["coverage"],
        json!({"verified":1,"violated":0,"total":3,"unresolved":2})
    );
}

#[test]
fn vacuity_malformed_specs_and_wrong_arity_never_pass() {
    for spec in [
        "export const requires_f=x=>x!==x && x===x; export const ensures_f=r=>true;",
        "export const ensures_typo=r=>true;",
        "export const ensures_f=()=>true;",
        "export const ensures_f=r=>{throw 1;};",
        "export const ensures_f=r=>r.foo;",
        "export const ensures_f=(a,b,c)=>true;",
        "export const ensures_f=",
    ] {
        let r = contract("export const f=x=>x;", spec, 2);
        assert!(matches!(
            r["status"].as_str(),
            Some("INCONCLUSIVE" | "UNSUPPORTED")
        ));
    }
    contract("export const f=x=>x;", "export const ensures_f=r=>1;", 1);
}

#[test]
fn numeric_policy_is_explicit() {
    let f = [("f.ts", "export const reciprocal=(x:number)=>1/x;")];
    check(&["verify", "f.ts"], &f, 0);
    let r = check(&["verify", "f.ts", "--finite", "--domain", "number"], &f, 1);
    assert_eq!(
        r["entries"][0]["obligations"][0]["counterexamples"][1]["implementation"]["value"]["payload"],
        "fff0000000000000"
    );
}

#[test]
fn refinement_accepts_a_repair_and_rejects_unrelated_changes() {
    let spec =
        "export const requires_f=x=>typeof x==='number' && x===x; export const ensures_f=r=>r>=0;";
    for (candidate, code) in [
        ("x<0 && typeof x==='number' ? 0:x", 0),
        ("0", 1),
        ("x", 1),
        ("typeof x==='number' ? (x<0?0:x) : 0", 1),
    ] {
        let source = format!("export const f=x=>{candidate};");
        check(
            &["refine", "old.ts", "new.ts", "--spec", "spec.ts"],
            &[
                ("old.ts", "export const f=x=>x;"),
                ("new.ts", &source),
                ("spec.ts", spec),
            ],
            code,
        );
    }
}

fn model(step: &str, requirements: &str, code: i32) -> Value {
    let source = format!("export const step=(s,event)=>{step};");
    let spec = format!("export const initial_step=()=>0; {requirements}");
    check(
        &[
            "model",
            "reducer.ts",
            "--spec",
            "spec.ts",
            "--boolean-actions",
        ],
        &[("reducer.ts", &source), ("spec.ts", &spec)],
        code,
    )
}

#[test]
fn finds_a_shortest_invariant_trace() {
    let r = model("event?s+1:s", "export const invariant_step=s=>s<3;", 1);
    let graph = &r["entries"][0]["graph"];
    assert_eq!(graph["violation"]["events"], json!([1, 1, 1]));
    assert_eq!(graph["violation"]["states"], json!([0, 1, 2, 3]));
}

#[test]
fn temporal_checks_quantify_over_all_infinite_event_streams() {
    let spec = "export const invariant_step=s=>s<=2; export const eventually_step=s=>s===2;";
    let good = model("s===2?0:s+1", spec, 0);
    assert_eq!(good["status"], "MODEL_CHECKED");
    let bad = model("s===0?1:event?2:1", spec, 1);
    let entry = &bad["entries"][0];
    assert_eq!(entry["obligations"][0]["status"], "MODEL_CHECKED");
    assert_eq!(entry["graph"]["violation"]["repeat_from"], 1);
    assert_eq!(entry["graph"]["violation"]["states"], json!([0, 1, 1]));
}

#[test]
fn model_limits_are_never_accepted_as_closure() {
    let r = model("s+1", "export const invariant_step=s=>s>=0;", 2);
    assert_eq!(r["status"], "INCONCLUSIVE");
    assert_eq!(r["entries"][0]["graph"]["closed"], false);
    model("s", "export const invariant_step=s=>s;", 2);
}

#[test]
fn model_distinguishes_signed_zero_and_merges_nan() {
    let r = model("event?-s:NaN", "export const invariant_step=s=>true;", 0);
    assert_eq!(
        r["entries"][0]["graph"]["states"].as_array().unwrap().len(),
        3
    );
}

#[test]
fn accidental_non_boolean_guards_cannot_silently_drop_zero() {
    let result = contract(
        "export const f=x=>x;",
        "export const requires_f=x=>x && x>0;export const ensures_f=r=>r>0;",
        2,
    );
    assert_eq!(
        result["entries"][0]["obligations"][0]["status"],
        "UNSUPPORTED"
    );
}

#[test]
fn refinement_preserves_signed_zero_and_completion_outside_precondition() {
    let spec = "export const requires_f=x=>x===0; export const ensures_f=r=>r===0;";
    for replacement in ["return 0;", "return x;", "if(x===0)return 0; throw x;"] {
        let source = format!("export function f(x){{{replacement}}}");
        check(
            &["refine", "old.js", "new.js", "--spec", "spec.js"],
            &[
                ("old.js", "export function f(x){if(x===0)return x;throw x;}"),
                ("new.js", &source),
                ("spec.js", spec),
            ],
            1,
        );
    }
}

#[test]
fn worktree_counts_untracked_modules_and_exposes_partial_coverage() {
    let dir = tempfile::tempdir().unwrap();
    assert!(
        Command::new("git")
            .args(["init", "-q"])
            .current_dir(dir.path())
            .status()
            .unwrap()
            .success()
    );
    for (name, source) in [
        ("a.js", "export const f=x=>x;"),
        (
            "b.ts",
            "export function g(x:number){if(x===1)throw 1; return 1;}",
        ),
        ("c.tsx", "export const C=()=> <div/>;"),
    ] {
        fs::write(dir.path().join(name), source).unwrap();
    }
    let report = check(&["verify", "--root", dir.path().to_str().unwrap()], &[], 1);
    assert_eq!(
        report["coverage"],
        json!({"unit":"files","verified":1,"violated":1,"unresolved":1,"total":3})
    );
}
