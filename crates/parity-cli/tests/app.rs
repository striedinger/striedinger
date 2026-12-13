//! End-to-end application checks across source trees and immutable Git baselines.
use serde_json::{Value, json};
use std::{fs, path::Path, process::Command};
use tempfile::tempdir;

fn write(root: &Path, path: &str, source: &str) {
    let path = root.join(path);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, source).unwrap();
}

fn run(root: &Path, args: &[&str], code: i32) -> Value {
    let out = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(root)
        .args(args)
        .output()
        .unwrap();
    let r: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(out.status.code(), Some(code), "{r}");
    r
}

fn git(root: &Path, args: &[&str]) {
    assert!(
        Command::new("git")
            .current_dir(root)
            .args([
                "-c",
                "user.name=Fixture",
                "-c",
                "user.email=test@example.invalid"
            ])
            .args(args)
            .output()
            .unwrap()
            .status
            .success()
    );
}

#[test]
fn unchanged_caller_observes_changed_transitive_dependency() {
    let dir = tempdir().unwrap();
    for root in ["before", "after"] {
        let app = dir.path().join(root);
        write(
            &app,
            "checkout.js",
            "import get from './rules/price.js';export function quote(x){return {fee:get(x),eligible:x>0};}",
        );
        write(
            &app,
            "rules/price.js",
            "import {free as eligible} from '../threshold.js';export default x=>eligible(x)?0:5;",
        );
    }
    write(
        dir.path(),
        "before/threshold.ts",
        "export function free(x:number){return x>=50;}",
    );
    write(
        dir.path(),
        "after/threshold.js",
        "export const free=n=>n>=50;",
    );
    let args = ["app", "before", "after"];
    let r = run(dir.path(), &args, 0);
    assert_eq!(r["status"], "SOLVER_VERIFIED");
    assert_eq!(
        r["coverage"],
        json!({"total":3,"verified":3,"different":0,"unresolved":0,"observations":4})
    );
    assert_eq!(r["files"][1]["imports"][0][0]["module"], "threshold.js");
    write(
        dir.path(),
        "after/threshold.js",
        "export const free=n=>n>50;",
    );
    let changed = run(dir.path(), &args, 1);
    assert_eq!(changed["coverage"]["different"], 3);
    let caller = &changed["files"][0];
    assert_eq!(caller["snapshots"][0], caller["snapshots"][1]);
    let observation = &caller["module"]["entries"][0]["observations"][0];
    assert_eq!(observation["observation_path"], json!(["fee"]));
    let witness = &observation["counterexamples"][0];
    assert_eq!(witness["inputs"][0]["payload"], "4049000000000000");
    assert_eq!(witness["original"]["payload"], "0000000000000000");
    assert_eq!(witness["candidate"]["payload"], "4014000000000000");
    assert_ne!(r["snapshot_sha256"][1], changed["snapshot_sha256"][1]);
}

#[test]
fn top_level_effects_and_ui_are_never_covered_by_isolated_success() {
    let dir = tempdir().unwrap();
    for root in ["a", "b"] {
        let path = dir.path().join(root);
        write(&path, "effect.ts", "throw Error();export const f=x=>x;");
        write(
            &path,
            "page.tsx",
            "export default function Page(){return <main/>}",
        );
        write(&path, "package.json", "{}");
    }
    let r = run(dir.path(), &["app", "a", "b"], 2);
    assert_eq!(r["status"], "UNSUPPORTED");
    assert_eq!(r["coverage"]["unresolved"], 3);
    assert_eq!(r["files"][0]["isolated"]["status"], "SOLVER_VERIFIED");
    assert_eq!(r["files"][0]["status"], "UNSUPPORTED");
    assert!(r["files"][0]["module"].is_null());
    assert_eq!(r["snapshot_sha256"][0], r["snapshot_sha256"][1]);
}

#[test]
fn git_checks_worktree_additions_deletions_and_a_pinned_commit() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-q"]);
    write(root, "outside.js", "unrelated()");
    write(root, "my app/checkout.ts", "export const f=x=>x??0;");
    write(root, "my app/util.ts", "export const one=()=>1;");
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "original"]);
    let args = ["check", "--against", "HEAD", "--root", "my app"];
    let clean = run(root, &args, 0);
    assert_eq!(clean["coverage"]["total"], 2);
    assert_eq!(clean["changed_files"], 0);
    assert_eq!(clean["snapshot_sha256"][0], clean["snapshot_sha256"][1]);
    write(root, "my app/checkout.ts", "export const f=x=>x||0;");
    let broken = run(root, &args, 1);
    assert_eq!(clean["origin"]["commit"], broken["origin"]["commit"]);
    assert_ne!(broken["snapshot_sha256"][0], broken["snapshot_sha256"][1]);
    fs::remove_file(root.join("my app/util.ts")).unwrap();
    write(root, "my app/new.ts", "export const one=()=>1;");
    let incomplete = run(root, &args, 2);
    assert_eq!(incomplete["changed_files"], 3);
    assert_eq!(incomplete["coverage"]["different"], 1);
    assert_eq!(incomplete["coverage"]["unresolved"], 2);
    assert_eq!(incomplete["files"][1]["diagnostic"], "candidate-only file");
    assert_eq!(
        incomplete["files"][2]["diagnostic"],
        "missing candidate file"
    );
    run(root, &["check", "--against", "--help"], 2);
    run(root, &["check", "--against", "HEAD", "--function", "f"], 2);
}

#[test]
fn full_tree_is_checked_beyond_small_build_limits() {
    let dir = tempdir().unwrap();
    for i in 0..40 {
        for root in ["a", "b"] {
            write(
                dir.path(),
                &format!("{root}/module{i:02}.ts"),
                "export const id=x=>x;",
            );
        }
    }
    write(dir.path(), "b/module39.ts", "export const id=x=>!x;");
    let r = run(dir.path(), &["app", "a", "b"], 1);
    assert_eq!(r["coverage"]["verified"], 39);
    assert_eq!(r["files"][39]["status"], "NOT_EQUIVALENT");
}

#[test]
fn replay_materializes_the_actual_discriminator_string() {
    let dir = tempdir().unwrap();
    write(dir.path(), "a/main.ts", "export const f=x=>x==='up';");
    write(dir.path(), "b/main.js", "export const f=x=>false;");
    let r = run(dir.path(), &["app", "a", "b"], 1);
    let result = &r["files"][0]["module"]["entries"][0]["observations"][0];
    assert_eq!(result["string_predicates"], json!({"0":"up"}));
    assert_eq!(
        result["counterexamples"][0]["inputs"],
        json!([{"kind":"string","payload":"up"}])
    );
    assert_eq!(result["evidence_kind"], "node-witness");
}

#[test]
fn ambiguous_runtime_paths_never_select_a_winner() {
    let dir = tempdir().unwrap();
    let source = "export const f=x=>x;";
    write(dir.path(), "a/index.js", source);
    write(dir.path(), "b/index.js", source);
    write(dir.path(), "b/index.ts", "export const f=x=>0;");
    let r = run(dir.path(), &["app", "a", "b"], 2);
    assert!(
        r["diagnostic"]
            .as_str()
            .unwrap()
            .contains("ambiguous runtime")
    );
}

#[test]
#[cfg(unix)]
fn symlinks_cannot_import_files_outside_a_snapshot() {
    let dir = tempdir().unwrap();
    let source = "export const f=x=>x;";
    write(dir.path(), "a/index.js", source);
    write(dir.path(), "b/index.js", source);
    std::os::unix::fs::symlink("../a/index.js", dir.path().join("b/other.js")).unwrap();
    let r = run(dir.path(), &["app", "a", "b"], 2);
    assert!(r["diagnostic"].as_str().unwrap().contains("symlink"));
}
