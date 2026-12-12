//! Batch membership, current-file binding and exact Lean transcript regressions.
mod support;

use parity_core::{Certificate, Domain, Language, sha256};
use serde_json::Value;
use std::{fs, path::Path, process::Command};
use tempfile::tempdir;

fn invoke(root: &Path, args: &[&str], code: i32) -> Value {
    let mut command = Command::new(env!("CARGO_BIN_EXE_parity"));
    if root.join("lean").exists() {
        let paths = std::env::join_paths(
            std::iter::once(root.to_owned())
                .chain(std::env::split_paths(&std::env::var_os("PATH").unwrap())),
        )
        .unwrap();
        command.env("PATH", paths);
    }
    let output = command
        .current_dir(root)
        .arg("verify-batch")
        .args(args)
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(output.status.code(), Some(code), "{report}");
    assert_eq!(report["schema_version"], "parity.batch.v1");
    if code != 0 {
        assert_eq!(report["entries"].as_array().unwrap().len(), 0);
        assert!(report.get("obligation_sha256").is_none());
        assert!(report.get("lean_path").is_none());
    }
    report
}

fn fixture(
    root: &Path,
    name: &str,
    original: &str,
    candidate: &str,
    domain: Domain,
) -> Certificate {
    let cert =
        Certificate::build(original, candidate, [Language::JavaScript; 2], &[domain; 2]).unwrap();
    fs::write(root.join(name), serde_json::to_vec(&cert).unwrap()).unwrap();
    fs::write(root.join(format!("a{name}.js")), original).unwrap();
    fs::write(root.join(format!("b{name}.js")), candidate).unwrap();
    cert
}

#[test]
fn mixed_batch_checks_both_files_and_exports_one_standalone_script() {
    let _slot = support::lean_slot();
    let dir = tempdir().unwrap();
    let root = dir.path();
    let boolean = fixture(
        root,
        "bool",
        "const f=(x,y)=>x?y:false;",
        "const g=(a,b)=>a&&b;",
        Domain::Boolean,
    );
    let number = fixture(
        root,
        "num",
        "const f=(x,y)=>~(x|y);",
        "const g=(a,b)=>~a&~b;",
        Domain::Number,
    );
    let args = [
        "--bind-sources",
        "--emit-lean",
        "Combined.lean",
        "bool",
        "abool.js",
        "bbool.js",
        "num",
        "anum.js",
        "bnum.js",
    ];
    let report = invoke(root, &args, 0);
    assert_eq!(report["current_sources_checked"], true);
    assert_eq!(report["entries"].as_array().unwrap().len(), 2);
    let script = fs::read_to_string(root.join("Combined.lean")).unwrap();
    assert_eq!(report["obligation_sha256"], sha256(script.as_bytes()));
    assert_eq!(
        script,
        Certificate::lean_batch(&[boolean.clone(), number.clone()]).unwrap()
    );
    for (index, cert) in [boolean, number].iter().enumerate() {
        let entry = &report["entries"][index];
        let artifact = &entry["proof_artifacts"][0];
        assert_eq!(artifact["certificate_sha256"], cert.identity().unwrap());
        assert_eq!(artifact["obligation_sha256"], report["obligation_sha256"]);
        let theorem = if cert.is_boolean() {
            "checked"
        } else {
            "checkedOutput"
        };
        assert_eq!(
            artifact["theorem"],
            format!("Parity.Certificate{index}.{theorem}")
        );
        assert_eq!(entry.get("output_encoding").is_none(), cert.is_boolean());
    }
    let output = Command::new("timeout")
        .args(["20", "lean", "-M2048", "-T200000", "Combined.lean"])
        .current_dir(root)
        .env_remove("LEAN_PATH")
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stdout)
    );
    fs::write(root.join("bnum.js"), "const g=(a,b)=>a^b;").unwrap();
    let failed = invoke(root, &args, 2);
    assert!(
        failed["diagnostic"]
            .as_str()
            .unwrap()
            .contains("certificate 1")
    );
    assert_eq!(
        fs::read_to_string(root.join("Combined.lean")).unwrap(),
        script
    );
}

#[test]
fn malformed_or_over_budget_batches_never_export_partial_results() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let mut bad = fixture(
        root,
        "valid",
        "const f=(x,y)=>!x||!y;",
        "const g=(a,b)=>!(a&&b);",
        Domain::Boolean,
    );
    bad.domains[0] = Domain::Number;
    fs::write(root.join("stale"), serde_json::to_vec(&bad).unwrap()).unwrap();
    for args in [
        vec![],
        vec!["valid"; 9],
        vec!["--bind-sources", "valid"],
        vec!["--bind-sources", "--bind-sources", "valid"],
        vec!["--emit-lean", "--bad"],
        vec!["--emit-lean", "out", "--emit-lean", "other", "valid"],
        vec!["--emit-lean", "out", "valid", "stale"],
        vec!["valid", "--bind-sources"],
    ] {
        assert_eq!(invoke(root, &args, 2)["status"], "INCONCLUSIVE");
    }
    assert!(!root.join("out").exists());
    assert!(!root.join("other").exists());
}

#[test]
fn parser_rejection_inside_lean_blocks_the_whole_batch() {
    let _slot = support::lean_slot();
    let dir = tempdir().unwrap();
    let root = dir.path();
    fixture(
        root,
        "valid",
        "const f=(x,y)=>x?y:false;",
        "const g=(a,b)=>a&&b;",
        Domain::Boolean,
    );
    fixture(
        root,
        "asi",
        "function f(x,y){const z=x&&y\nreturn z;}",
        "const g=(a,b)=>a&&b;",
        Domain::Boolean,
    );
    let report = invoke(root, &["--emit-lean", "out", "valid", "asi"], 2);
    assert_eq!(report["status"], "UNSUPPORTED", "{report}");
    assert!(
        report["diagnostic"]
            .as_str()
            .unwrap()
            .contains("certificate 1: original")
    );
    assert!(!root.join("out").exists());
}

#[cfg(unix)]
#[test]
fn no_success_on_timeout_or_repeated_or_missing_audit_entries() {
    use std::os::unix::fs::PermissionsExt;
    let _slot = support::lean_slot();
    let dir = tempdir().unwrap();
    let root = dir.path();
    let cert = fixture(
        root,
        "a",
        "const f=(x,y)=>x||y;",
        "const g=(a,b)=>b||a;",
        Domain::Boolean,
    );
    let script = Certificate::lean_batch(std::slice::from_ref(&cert)).unwrap();
    fs::write(root.join("One.lean"), script).unwrap();
    let output = Command::new("timeout")
        .args(["20", "lean", "-M2048", "-T200000", "One.lean"])
        .current_dir(root)
        .env_remove("LEAN_PATH")
        .output()
        .unwrap();
    assert!(output.status.success(), "{output:?}");
    let audit = String::from_utf8(output.stdout).unwrap();
    let (_, entry) = audit
        .split_once("'Parity.Certificate0.originalTranslation'")
        .unwrap();
    let repeated = format!("{audit}'Parity.Certificate0.originalTranslation'{entry}");
    for (code, stdout, expected) in [
        (124, "", "TIMEOUT"),
        (0, audit.as_str(), "INCONCLUSIVE"),
        (0, repeated.as_str(), "INCONCLUSIVE"),
    ] {
        let path = root.join("lean");
        fs::write(&path,format!("#!/bin/sh\nif [ \"$1\" = --version ]; then echo 'Lean (version 4.36.0, test)'; exit 0; fi\ncat >/dev/null\ncat <<'END'\n{stdout}\nEND\nexit {code}\n")).unwrap();
        fs::set_permissions(path, fs::Permissions::from_mode(0o700)).unwrap();
        let result = invoke(root, &["--emit-lean", "out", "a", "a"], 2);
        assert_eq!(result["status"], expected);
        assert!(!root.join("out").exists());
    }
}
