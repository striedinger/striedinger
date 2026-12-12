//! Adversarial semantic and end-to-end regression checks.
use serde_json::Value;
use std::{
    fs,
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
};
static NEXT: AtomicUsize = AtomicUsize::new(0);
fn compare(left: &str, right: &str, domain: Option<&str>, math: bool) -> Value {
    let dir = std::env::temp_dir().join(format!(
        "parity-test-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).unwrap();
    let a = dir.join("original.ts");
    let b = dir.join("candidate.ts");
    fs::write(&a, left).unwrap();
    fs::write(&b, right).unwrap();
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_parity"));
    cmd.arg("compare").arg(a).arg(b);
    if let Some(d) = domain {
        cmd.args(["--domain", d]);
    }
    if math {
        cmd.arg("--assume-math-max");
    }
    let output = cmd.output().unwrap();
    fs::remove_dir_all(dir).unwrap();
    serde_json::from_slice(&output.stdout).unwrap()
}
#[test]
fn real_z3_bitwise_equivalence() {
    let result = compare(
        "const f=(a:number,b:number)=>(a&b)|(a^b);",
        "const f=(a:number,b:number)=>a|b;",
        Some("number,number"),
        false,
    );
    assert_eq!(result["status"], "SOLVER_VERIFIED", "{result}");
}
#[test]
fn real_z3_boolean_branching() {
    let result = compare(
        "const f=(a:boolean,b:boolean)=>a?b:false;",
        "const f=(a:boolean,b:boolean)=>a&&b;",
        Some("boolean,boolean"),
        false,
    );
    assert_eq!(result["status"], "SOLVER_VERIFIED", "{result}");
}
#[test]
fn replay_mandatory_negative_examples() {
    for (left, right, domain, math) in [
        (
            "const f=(x?:number)=>x||100;",
            "const f=(x?:number)=>x??100;",
            "number-undefined",
            false,
        ),
        (
            "const f=(x:number,y:number)=>x>y?x:y;",
            "const f=(x:number,y:number)=>Math.max(x,y);",
            "number,number",
            true,
        ),
        (
            "const f=(x:number)=>(x+1)-1;",
            "const f=(x:number)=>x;",
            "number",
            false,
        ),
    ] {
        let result = compare(left, right, Some(domain), math);
        assert_eq!(result["status"], "NOT_EQUIVALENT", "{result}");
        assert_ne!(
            result["counterexamples"].as_array().unwrap().as_slice(),
            &[] as &[Value]
        );
    }
}
#[test]
fn effects_and_missing_runtime_domain_are_unsupported() {
    let calls = "const f=(a:boolean,f:()=>boolean)=>a&&f();";
    assert_eq!(
        compare(calls, calls, Some("boolean,boolean"), false)["status"],
        "UNSUPPORTED"
    );
    let typed = "const f=(x:number)=>x;";
    assert_eq!(compare(typed, typed, None, false)["status"], "UNSUPPORTED");
}
#[test]
fn independently_check_audited_lean_proof() {
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args([
            "verify-proof",
            concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/../parity-core/proofs/Bitwise.lean"
            ),
        ])
        .output()
        .unwrap();
    let result: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(result["status"], "PROVEN_EQUIVALENT", "{result}");
    assert_eq!(result["evidence_kind"], "lean-bitvector");
    assert_eq!(result["semantic_model"], "bitvector32-v1");
    assert_eq!(
        result["input_domain"],
        serde_json::json!(["bitvector32", "bitvector32"])
    );
    assert!(result.get("source_mode").is_none());
    assert!(
        result["tool_versions"]["lean"]
            .as_str()
            .unwrap()
            .contains("4.36.0")
    );
    assert!(
        result["trusted_computing_base"]
            .to_string()
            .contains("Lean")
    );
}

#[test]
fn solver_discovers_witness_outside_edge_corpus() {
    let result = compare(
        "const f=(x:number)=>x===42?1:0;",
        "const f=(x:number)=>0;",
        Some("number"),
        false,
    );
    assert_eq!(result["status"], "NOT_EQUIVALENT", "{result}");
    assert_eq!(result["counterexamples"][0]["origin"], "solver-model");
}

#[test]
fn forged_lean_artifact_is_rejected_before_execution() {
    let path = std::env::temp_dir().join(format!("parity-forged-{}.lean", std::process::id()));
    fs::write(&path, "axiom forged : False\n").unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .arg("verify-proof")
        .arg(&path)
        .output()
        .unwrap();
    fs::remove_file(path).unwrap();
    let result: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(result["status"], "INCONCLUSIVE");
}

#[test]
fn invalid_strict_module_source_never_receives_equivalence() {
    let result = compare(
        "const f=(eval)=>eval;",
        "const f=(x)=>x;",
        Some("number"),
        false,
    );
    assert_eq!(result["status"], "UNSUPPORTED", "{result}");
    assert_eq!(result["source_mode"], "strict module");
}
#[test]
fn positive_solver_result_does_not_start_unused_javascript_runtime() {
    let result = compare("const f=(x)=>x;", "const f=(y)=>y;", Some("number"), false);
    assert_eq!(result["status"], "SOLVER_VERIFIED", "{result}");
    assert_eq!(result["tool_versions"]["node"], "not_used");
    assert!(
        result["tool_versions"]["z3"]
            .as_str()
            .unwrap()
            .starts_with("Z3 version")
    );
}
