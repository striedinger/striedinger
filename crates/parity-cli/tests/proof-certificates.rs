//! Real Lean proof generation, source binding and fail-closed artifact handling.
mod support;

use serde_json::{Value, json};
use std::{
    fs,
    path::PathBuf,
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
};
static NEXT: AtomicUsize = AtomicUsize::new(0);
struct Fixture {
    _lean_slot: std::sync::MutexGuard<'static, ()>,
    dir: PathBuf,
    original: PathBuf,
    candidate: PathBuf,
    artifact: PathBuf,
}
impl Fixture {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!(
            "parity-proof-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        let original = dir.join("original.ts");
        let candidate = dir.join("candidate.ts");
        let artifact = dir.join("certificate.json");
        fs::write(
            &original,
            "const original=(a:number,b:number)=>(a&b)|(a^b);",
        )
        .unwrap();
        fs::write(&candidate, "const candidate=(a:number,b:number)=>a|b;").unwrap();
        Self {
            _lean_slot: support::lean_slot(),
            dir,
            original,
            candidate,
            artifact,
        }
    }
    fn create(&self, path_missing: bool) -> Value {
        let artifact = if path_missing {
            self.dir.join("missing/certificate.json")
        } else {
            self.artifact.clone()
        };
        let output = Command::new(env!("CARGO_BIN_EXE_parity"))
            .arg("compare")
            .arg(&self.original)
            .arg(&self.candidate)
            .args(["--domain", "number,number", "--proof"])
            .arg(artifact)
            .output()
            .unwrap();
        serde_json::from_slice(&output.stdout).unwrap()
    }
    fn verify(&self, bind: bool) -> Value {
        let mut command = Command::new(env!("CARGO_BIN_EXE_parity"));
        command.arg("verify-proof").arg(&self.artifact);
        if bind {
            command
                .arg("--original")
                .arg(&self.original)
                .arg("--candidate")
                .arg(&self.candidate);
        }
        let output = command.output().unwrap();
        serde_json::from_slice(&output.stdout).unwrap()
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.dir).unwrap();
    }
}
#[test]
fn generate_and_independently_recheck_source_bound_proof() {
    let fixture = Fixture::new();
    let result = fixture.create(false);
    assert_eq!(result["status"], "PROVEN_EQUIVALENT", "{result}");
    assert_eq!(result["semantic_model"], "binary64-bitwise-number-v2");
    assert_eq!(
        result["proof_artifacts"][0]["axioms"],
        json!(["propext", "Classical.choice", "Quot.sound"])
    );
    let verified = fixture.verify(true);
    assert_eq!(verified["status"], "PROVEN_EQUIVALENT", "{verified}");
    assert_eq!(verified["current_sources_checked"], true);
    assert_eq!(
        verified["proof_artifacts"][0]["certificate_sha256"],
        result["proof_artifacts"][0]["certificate_sha256"]
    );
    fs::remove_file(&fixture.original).unwrap();
    fs::remove_file(&fixture.candidate).unwrap();
    assert_eq!(fixture.verify(false)["status"], "PROVEN_EQUIVALENT");
}
#[test]
fn source_change_prevents_stale_proof_reuse() {
    let fixture = Fixture::new();
    assert_eq!(fixture.create(false)["status"], "PROVEN_EQUIVALENT");
    fs::write(&fixture.candidate, "const candidate=(a,b)=>a&b;").unwrap();
    let result = fixture.verify(true);
    assert_eq!(result["status"], "INCONCLUSIVE", "{result}");
    assert!(
        result["diagnostic"]
            .as_str()
            .unwrap()
            .contains("does not match current source")
    );
}
#[test]
fn mutated_certificate_and_unknown_policy_fields_are_rejected() {
    let fixture = Fixture::new();
    assert_eq!(fixture.create(false)["status"], "PROVEN_EQUIVALENT");
    let original: Value =
        serde_json::from_str(&fs::read_to_string(&fixture.artifact).unwrap()).unwrap();
    for (key, value) in [
        ("model", json!("stale")),
        ("model_sha256", json!("00")),
        ("rule", json!("accept-anything")),
        ("assume_equivalent", json!(true)),
    ] {
        let mut changed = original.clone();
        changed[key] = value;
        fs::write(&fixture.artifact, serde_json::to_vec(&changed).unwrap()).unwrap();
        assert_eq!(fixture.verify(false)["status"], "INCONCLUSIVE");
    }
}
#[test]
fn explicit_proof_request_never_falls_back_or_reports_a_failed_write_as_success() {
    let fixture = Fixture::new();
    let failed_write = fixture.create(true);
    assert_eq!(failed_write["status"], "INCONCLUSIVE", "{failed_write}");
    fs::write(&fixture.original, "const original=(a,b)=>a|b;").unwrap();
    let unmatched = fixture.create(false);
    assert_eq!(unmatched["status"], "UNSUPPORTED", "{unmatched}");
    assert!(!fixture.artifact.exists());
}
#[test]
fn unavailable_lean_is_inconclusive_without_artifact_or_solver_fallback() {
    let fixture = Fixture::new();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .arg("compare")
        .arg(&fixture.original)
        .arg(&fixture.candidate)
        .args(["--domain", "number,number", "--proof"])
        .arg(&fixture.artifact)
        .env("PATH", "/nonexistent")
        .output()
        .unwrap();
    let result: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(result["status"], "INCONCLUSIVE", "{result}");
    assert!(!fixture.artifact.exists());
}

#[test]
fn artifact_paths_cannot_overwrite_sources_or_existing_certificates() {
    let fixture = Fixture::new();
    let source = fs::read(&fixture.original).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .arg("compare")
        .arg(&fixture.original)
        .arg(&fixture.candidate)
        .args(["--domain", "number,number", "--proof"])
        .arg(&fixture.original)
        .output()
        .unwrap();
    let result: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(result["status"], "INCONCLUSIVE", "{result}");
    assert_eq!(fs::read(&fixture.original).unwrap(), source);
    assert_eq!(fixture.create(false)["status"], "PROVEN_EQUIVALENT");
    let certificate = fs::read(&fixture.artifact).unwrap();
    assert_eq!(fixture.create(false)["status"], "INCONCLUSIVE");
    assert_eq!(fs::read(&fixture.artifact).unwrap(), certificate);
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .arg("compare")
        .arg(&fixture.original)
        .arg(&fixture.candidate)
        .args(["--domain", "number,number", "--emit-smt"])
        .arg(&fixture.original)
        .output()
        .unwrap();
    let result: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(result["status"], "INCONCLUSIVE");
    assert_eq!(fs::read(&fixture.original).unwrap(), source);
}

#[cfg(unix)]
#[test]
fn proof_creation_preserves_timeout_instead_of_downgrading_to_inconclusive() {
    use std::os::unix::fs::PermissionsExt;
    let fixture = Fixture::new();
    let tool = fixture.dir.join("lean");
    fs::write(&tool,"#!/bin/sh\nif [ \"$1\" = --version ]; then printf 'Lean (version 4.36.0, test)\\n'; exit 0; fi\ncat >/dev/null\nexit 124\n").unwrap();
    fs::set_permissions(&tool, fs::Permissions::from_mode(0o700)).unwrap();
    let search = std::env::join_paths(
        std::iter::once(fixture.dir.clone())
            .chain(std::env::split_paths(&std::env::var_os("PATH").unwrap())),
    )
    .unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .arg("compare")
        .arg(&fixture.original)
        .arg(&fixture.candidate)
        .args(["--domain", "number,number", "--proof"])
        .arg(&fixture.artifact)
        .env("PATH", search)
        .output()
        .unwrap();
    let result: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(result["status"], "TIMEOUT", "{result}");
    assert!(!fixture.artifact.exists());
}

#[test]
fn standalone_lean_checks_exact_bytes_precedence_and_ordered_locals() {
    let fixture = Fixture::new();
    let candidate = fixture.dir.join("candidate.js");
    let original = "function f(x:number,y:number,z:number):number{const t:number=x|y^z&~x;const u=t^y^z;return(u&x)|(u^x);}";
    fs::write(&fixture.original, original).unwrap();
    fs::write(&candidate, "const g=(a,b,c)=>(((a|(b^(c&~a)))^b)^c)|a;").unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .arg("compare")
        .arg(&fixture.original)
        .arg(&candidate)
        .args(["--domain", "number,number,number", "--proof"])
        .arg(&fixture.artifact)
        .output()
        .unwrap();
    let result: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(result["status"], "PROVEN_EQUIVALENT", "{result}");
    assert_eq!(result["evidence_kind"], "lean-bitwise-source");
    assert_eq!(
        result["translation_validation"]["model"],
        "bitwise-source-v1"
    );
    assert_eq!(
        result["proof_artifacts"][0]["theorem"],
        "Parity.Certificate.checkedOutput"
    );
    assert_eq!(
        result["output_encoding"]["sha256"],
        parity_core::sha256(parity_core::output_model().as_bytes())
    );
    let path = fixture.dir.join("Checked.lean");
    let mut command = Command::new(env!("CARGO_BIN_EXE_parity"));
    command
        .arg("verify-proof")
        .arg(&fixture.artifact)
        .arg("--emit-lean")
        .arg(&path);
    let output = command.output().unwrap();
    let verified: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(verified["status"], "PROVEN_EQUIVALENT", "{verified}");
    assert_eq!(verified["output_encoding"], result["output_encoding"]);
    let script = fs::read_to_string(&path).unwrap();
    assert!(script.contains(parity_core::output_model()));
    assert_eq!(
        result["proof_artifacts"][0]["obligation_sha256"],
        parity_core::sha256(script.as_bytes())
    );
    assert!(script.contains(&format!(
        "def originalBytes : Bytes := {:?}",
        original.as_bytes()
    )));
    assert!(!script.contains(original));
    let standalone = Command::new("timeout")
        .args(["20", "lean", "-M2048", "-T200000"])
        .arg(&path)
        .env_remove("LEAN_PATH")
        .output()
        .unwrap();
    assert!(
        standalone.status.success(),
        "{}",
        String::from_utf8_lossy(&standalone.stdout)
    );
    let output = command.output().unwrap();
    let rejected: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(rejected["status"], "INCONCLUSIVE");
    assert_eq!(fs::read_to_string(path).unwrap(), script);
}

#[test]
fn valid_oxc_syntax_outside_lean_grammar_fails_without_fallback() {
    let fixture = Fixture::new();
    fs::write(&fixture.original, "const f=(a:any,b:number)=>(a&b)|(a^b);").unwrap();
    let result = fixture.create(false);
    assert_eq!(result["status"], "UNSUPPORTED", "{result}");
    assert!(
        result["diagnostic"]
            .as_str()
            .unwrap()
            .contains("original outside the Lean bitwise source grammar"),
        "{result}"
    );
    assert!(!fixture.artifact.exists());
    assert!(result.get("translation_validation").is_none());
}
