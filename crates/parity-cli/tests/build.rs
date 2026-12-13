//! Matching emitted modules, incomplete inventories and fail-closed scope.
use serde_json::{Value, json};
use std::{fs, process::Command};
use tempfile::{TempDir, tempdir};

fn check(left: &[(&str, &str)], right: &[(&str, &str)], options: &[&str], code: i32) -> Value {
    let dir = tempdir().unwrap();
    for (root, items) in [("src", left), ("dist", right)] {
        let folder = dir.path().join(root);
        fs::create_dir_all(folder.join("nested")).unwrap();
        for (name, source) in items {
            fs::write(folder.join(name), source).unwrap();
        }
    }
    run(&dir, options, code)
}

fn run(dir: &TempDir, options: &[&str], code: i32) -> Value {
    let out = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(dir.path())
        .args(["check", "src", "dist"])
        .args(options)
        .output()
        .unwrap();
    let r: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(out.status.code(), Some(code), "{r}");
    assert!(!dir.path().join("artifact").exists());
    r
}

const F: &str = "export function f(x){return x;}";
#[test]
fn recursively_matches_only_corresponding_modules() {
    let a = [
        ("x.ts", F),
        ("nested/a.mts", "export const f=(x:number)=>x+1;"),
        ("a.d.ts", "declare var x: number;"),
    ];
    let b = [
        ("nested/a.mjs", "export const f=x=>x+1;"),
        ("x.js", F),
        ("x.js.map", "{}"),
    ];
    let r = check(&a, &b, &[], 0);
    assert_eq!(r["schema_version"], "parity.build.v1");
    assert_eq!(r["files"][0]["path"], "nested/a.mjs");
    assert_eq!(
        r["coverage"],
        json!({"total":2,"verified":2,"different":0,"unresolved":0})
    );
    let broken = check(&a, &[("nested/a.mjs", F), ("unrelated.js", F)], &[], 1);
    assert_eq!(
        broken["coverage"],
        json!({"total":3,"verified":0,"different":1,"unresolved":2})
    );
    assert_eq!(
        broken["files"][1]["diagnostic"],
        "unexpected emitted module"
    );
    assert_eq!(broken["files"][2]["diagnostic"], "missing emitted module");
}

#[test]
fn malformed_or_incomplete_builds_cannot_pass() {
    let a = [("f.ts", F)];
    for b in [
        vec![],
        vec![("f.js", "function f(x){return x;}")],
        vec![("f.js", "export ?")],
        vec![("f.js", F), ("f.cjs", F)],
    ] {
        assert_eq!(check(&a, &b, &[], 2)["status"], "UNSUPPORTED");
    }
    let b = [("f.js", F)];
    for options in [
        ["--function", "f"],
        ["--domain", "number"],
        ["--proof", "artifact"],
        ["--emit-smt", "artifact"],
    ] {
        check(&a, &b, &options, 2);
    }
    check(&[], &[], &[], 2);
    check(&[("f.ts", F), ("f.js", F)], &b, &[], 2);
    check(
        &[("f.ts", "const f=x=>x;")],
        &[("f.js", "const f=x=>x;")],
        &[],
        2,
    );
}

#[cfg(unix)]
#[test]
fn never_traverse_linked_modules() {
    let dir = tempdir().unwrap();
    fs::create_dir(dir.path().join("src")).unwrap();
    fs::create_dir(dir.path().join("dist")).unwrap();
    fs::write(dir.path().join("src/f.js"), F).unwrap();
    std::os::unix::fs::symlink("../src/f.js", dir.path().join("dist/f.js")).unwrap();
    assert_eq!(run(&dir, &[], 2)["status"], "UNSUPPORTED");
}
