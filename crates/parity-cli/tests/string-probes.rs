use serde_json::{Value, json};
use std::{fs, process::Command};
use tempfile::tempdir;

fn compare(cases: &[(&str, &str, &str)]) -> Value {
    let dir = tempdir().unwrap();
    for (i, folder) in ["a", "b"].iter().enumerate() {
        let path = dir.path().join(folder);
        fs::create_dir(&path).unwrap();
        for &(file, original, candidate) in cases {
            fs::write(path.join(file), [original, candidate][i]).unwrap();
        }
    }
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args(["emission", "--runtime", "a", "b"])
        .current_dir(dir.path())
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(output.status.code(), Some(2), "{report}");
    report
}

fn entry<'a>(report: &'a Value, name: &str) -> &'a Value {
    report["string_probes"]["files"]
        .as_array()
        .expect("files")
        .iter()
        .flat_map(|f| f["entries"].as_array().expect("entries"))
        .find(|e| e["name"] == name)
        .unwrap_or_else(|| panic!("missing {name}: {report}"))
}

#[test]
fn unicode_case_folding_is_observed_through_guards_and_helpers() {
    let before = r#"
        const numberPattern = /^\d+$/;
        function kind(text) { return /^false$/i.test(text.trim()) ? false : text; }
        export function infer(text:string) {
            if (numberPattern.test(text)) return unknown(text);
            return kind(text);
        }
        export function classify(text:string) {
            const trimmed = text.trim();
            if (trimmed === "" || numberPattern.test(trimmed)) return null;
            if (/^(?:true|false)$/i.test(trimmed)) return "boolean";
            return "string";
        }
        export function key(x:string) { return /^key$/i.test(x); }
        export function point(x:string) { return /^.$/.test(x); }
    "#;
    let after = before
        .replace("/i.test", "/iu.test")
        .replace("/^.$/", "/^.$/u");
    let r = compare(&[("cell.ts", before, &after)]);
    assert_eq!(r["status"], "UNSUPPORTED");
    assert_eq!(r["coverage"]["unresolved"], 1);
    assert_eq!(r["string_probes"]["different_exports"], 4, "{r}");
    let infer = entry(&r, "infer");
    assert!(infer["skipped"].as_u64().unwrap() > 0);
    let witness = &infer["counterexamples"][0];
    assert_eq!(
        witness["inputs"][0],
        json!({"kind":"string","payload":"fal\u{017f}e"})
    );
    assert_eq!(witness["original"], witness["inputs"][0]);
    assert_eq!(
        witness["candidate"],
        json!({"kind":"boolean","payload":false})
    );
    assert_eq!(
        entry(&r, "classify")["counterexamples"][0]["candidate"]["payload"],
        "boolean"
    );
    assert_eq!(
        entry(&r, "key")["counterexamples"][0]["inputs"][0]["payload"],
        "\u{212a}ey"
    );
    assert_eq!(
        entry(&r, "point")["counterexamples"][0]["inputs"][0]["payload"],
        "😀"
    );
}

#[test]
fn unsupported_paths_and_shadowed_calls_never_manufacture_witnesses() {
    let before = r#"
        const pattern = /^s$/i;
        function helper(s) {return pattern.test(s)}
        export function hidden(s) {const helper = s; return helper(s)}
        export function unreachable(s) {return false && pattern.test(s)}
        export function recursive(s) {return recursive(s)}
        export function guard(s) {if (s === "ſ") throw s; return pattern.test(s)}
        export function shadow(s) {const pattern = s;return pattern.test(s)}
        export function number(s) {const Number = s; return Number.isNaN(s) || pattern.test(s)}
        export function effect(s) {if (s === "ſ") external(); return pattern.test(s)}
        export function global(s) {return /^s$/ig.test(s)}
        export function temporal(s) {return unbound || pattern.test(s);const unbound = false}
    "#;
    let after = before.replace("/i;", "/iu;").replace("/ig.", "/igu.");
    let r = compare(&[("guards.js", before, &after)]);
    assert_eq!(r["string_probes"]["different_exports"], 0, "{r}");
    for name in [
        "hidden",
        "recursive",
        "shadow",
        "number",
        "global",
        "temporal",
    ] {
        assert_eq!(entry(&r, name)["status"], "UNSUPPORTED", "{name}");
    }
    for name in ["unreachable", "guard", "effect"] {
        assert_eq!(entry(&r, name)["status"], "TESTED_ONLY", "{name}");
        assert_eq!(entry(&r, name)["counterexamples"], json!([]));
    }
}

#[test]
fn rejects_unmodeled_initialization_and_reports_malformed_regexes() {
    let before = "export function f(s){return /^s$/i.test(s)}";
    let after = before.replace("/i.", "/iu.");
    let loaded = format!("import 'unknown'; {after}");
    let throwing = format!("throw 0; {after}");
    let result = compare(&[("a.js", before, &loaded), ("b.js", before, &throwing)]);
    assert_eq!(result["string_probes"]["files"], json!([]));
    let invalid = compare(&[(
        "invalid.js",
        before,
        "export function f(s){return /(/.test(s)}",
    )]);
    assert_eq!(invalid["status"], "INCONCLUSIVE", "{invalid}");
    assert!(invalid.get("coverage").is_none());
}

#[test]
fn fallthrough_and_empty_returns_preserve_undefined_and_null() {
    let old = r"
        export function empty(s){if(/^s$/i.test(s)) return; return null}
        export function fall(s){if(/^s$/i.test(s)) return Number.NaN}
        export function direct(s){return /^s$/i.test(s) ? undefined : false}
        export function shadow(s){const undefined = false;return /^s$/i.test(s) ? undefined : false}
    ";
    let new = old.replace("/i.test", "/iu.test");
    let r = compare(&[("nullable.js", old, &new)]);
    assert_eq!(r["string_probes"]["different_exports"], 3);
    let empty = &entry(&r, "empty")["counterexamples"][0];
    assert_eq!(empty["original"], json!({"kind":"null"}));
    assert_eq!(empty["candidate"], json!({"kind":"undefined"}));
    let fall = &entry(&r, "fall")["counterexamples"][0];
    assert_eq!(fall["original"], json!({"kind":"undefined"}));
    assert_eq!(
        fall["candidate"],
        json!({"kind":"number","payload":"7ff8000000000000"})
    );
    assert_eq!(entry(&r, "shadow")["status"], "TESTED_ONLY");
}
