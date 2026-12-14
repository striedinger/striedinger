use serde_json::{Value, json};
use std::{fmt::Write, fs, path::Path, process::Command};
use tempfile::tempdir;

fn check(root: &Path, code: i32) -> Value {
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args(["emission", "before", "after", "--format", "json"])
        .current_dir(root)
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(output.status.code(), Some(code), "{report}");
    assert_eq!(report["schema_version"], "parity.emission.v1");
    report
}

fn trees() -> tempfile::TempDir {
    let dir = tempdir().unwrap();
    for side in ["before", "after"] {
        let folder = dir.path().join(side);
        fs::create_dir(&folder).unwrap();
        fs::write(
            folder.join("app.tsx"),
            "export function App(){return <b>hello</b>}",
        )
        .unwrap();
    }
    dir
}

#[test]
fn automatic_jsx_emission_preserves_type_erasure_but_observes_runtime_imports() {
    let dir = trees();
    let target = dir.path().join("after/app.tsx");
    let typed = r#"import type * as React from "react"; export function App(): React.JSX.Element { return <b>hello</b> }"#;
    fs::write(&target, typed).unwrap();
    let report = check(dir.path(), 0);
    assert_eq!(report["status"], "PROVEN_EQUIVALENT");
    assert_eq!(report["evidence_kind"], "emitted_byte_identity");
    assert_eq!(report["coverage"]["identical_emission"], 1);
    assert_eq!(
        report["emitted_snapshot_sha256"][0],
        report["emitted_snapshot_sha256"][1]
    );
    assert_ne!(report["snapshot_sha256"][0], report["snapshot_sha256"][1]);
    assert!(report.get("selector_evidence").is_none());
    fs::write(
        &target,
        r#"import "side-effect"; export function App(){return <b>hello</b>}"#,
    )
    .unwrap();
    let report = check(dir.path(), 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    assert_eq!(report["coverage"]["unresolved"], 1);
    assert_ne!(
        report["emitted_snapshot_sha256"][0],
        report["emitted_snapshot_sha256"][1]
    );
    fs::write(target, typed.replace("hello", "changed")).unwrap();
    let report = check(dir.path(), 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    assert_eq!(report["coverage"]["identical_emission"], 0);
}

#[test]
fn mixed_emission_keeps_solver_witness_and_blocks_credit_for_other_edits() {
    let dir = trees();
    let root = dir.path();
    fs::write(
        root.join("before/route.mts"),
        "export function route(x: unknown){return x === 'H' ? 'S' : x}",
    )
    .unwrap();
    fs::write(
        root.join("after/route.mts"),
        "export function route(x: string){return x}",
    )
    .unwrap();
    fs::write(
        root.join("after/app.tsx"),
        "export function App(): unknown {return <b>hello</b>}",
    )
    .unwrap();
    fs::write(root.join("after/extra.json"), "{}").unwrap();
    let r = check(root, 2);
    assert_eq!(r["status"], "UNSUPPORTED");
    assert_eq!(r["coverage"]["different"], 1);
    assert_eq!(r["coverage"]["identical_emission"], 1);
    assert_eq!(r["coverage"]["unresolved"], 1);
    let difference = &r["selector_evidence"]["changes"][0];
    assert_eq!(difference["paths"], json!(["route.mjs", "route.mjs"]));
    let witness = &difference["obligations"][0]["counterexamples"][0];
    assert_eq!(witness["inputs"][0]["payload"], "H");
    assert_eq!(witness["original"]["payload"], "S");
    assert_eq!(witness["candidate"]["payload"], "H");
}

#[test]
fn compiler_errors_and_invalid_emitted_bindings_fail_closed() {
    let dir = trees();
    for source in [
        "export const invalid = ;",
        "const repeated = 1; const repeated = 2;",
    ] {
        fs::write(dir.path().join("after/app.tsx"), source).unwrap();
        let r = check(dir.path(), 2);
        assert_eq!(r["status"], "INCONCLUSIVE");
        assert!(r["diagnostic"].as_str().unwrap().contains("candidate"));
        assert!(r.get("coverage").is_none());
    }
}

#[test]
fn refuses_unpinned_compiler_and_colliding_runtime_paths() {
    let dir = trees();
    let root = dir.path();
    fs::write(root.join("tsc"), "#!/bin/sh\nexit 0\n").unwrap();
    let result = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args(["emission", "before", "after"])
        .env("PARITY_TYPESCRIPT_LIB", root)
        .current_dir(root)
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&result.stdout).unwrap();
    assert_eq!(result.status.code(), Some(2));
    assert_eq!(report["status"], "INCONCLUSIVE");
    assert!(
        report["diagnostic"]
            .as_str()
            .unwrap()
            .contains("unrecognized TypeScript executable")
    );
    fs::write(root.join("after/app.ts"), "export const value=1").unwrap();
    let r = check(root, 2);
    assert_eq!(r["status"], "UNSUPPORTED");
    assert!(
        r["diagnostic"]
            .as_str()
            .unwrap()
            .contains("ambiguous runtime module path")
    );
}

fn runtime(root: &Path, code: i32) -> Value {
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args([
            "emission",
            "--runtime",
            "before",
            "after",
            "--format",
            "json",
        ])
        .current_dir(root)
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(output.status.code(), Some(code), "{report}");
    assert_eq!(report["schema_version"], "parity.runtime.v1");
    report
}

#[test]
fn runtime_punctuation_requires_opt_in_and_preserves_real_artifact_hashes() {
    let dir = trees();
    let root = dir.path();
    let original = "export function App({x = read()}) {return <b>{x}</b>}";
    fs::write(root.join("before/app.tsx"), original).unwrap();
    let path = root.join("after/app.tsx");
    let candidate = original.replace("read()", "read(),");
    fs::write(&path, &candidate).unwrap();
    let strict = check(root, 2);
    let result = runtime(root, 0);
    assert_eq!(result["status"], "PROVEN_EQUIVALENT");
    assert_eq!(result["evidence_kind"], "runtime_binding_identity");
    assert_eq!(result["coverage"]["identical_emission"], 0);
    assert_eq!(result["coverage"]["binding_identity"], 1);
    assert_eq!(
        strict["emitted_snapshot_sha256"],
        result["emitted_snapshot_sha256"]
    );
    let row = &result["changes"][0];
    assert_eq!(row["method"], "binding_identity");
    assert_eq!(
        row["emitted_sha256"],
        strict["changes"][0]["emitted_sha256"]
    );
    assert_ne!(row["emitted_sha256"][0], row["emitted_sha256"][1]);
    assert_eq!(row["canonical_sha256"], row["emitted_sha256"][0]);
    assert_eq!(
        result["comparison_snapshot_sha256"][0],
        result["comparison_snapshot_sha256"][1]
    );
    assert_eq!(row["comma_bytes"][0], json!([]));
    assert_eq!(row["comma_bytes"][1].as_array().unwrap().len(), 1);
    fs::write(&path, candidate.replace("read()", "other()")).unwrap();
    let result = runtime(root, 2);
    assert_eq!(result["coverage"]["binding_identity"], 0);
    assert_eq!(result["coverage"]["unresolved"], 1);
    fs::rename(path, root.join("after/app.jsx")).unwrap();
    fs::write(root.join("after/app.jsx"), candidate).unwrap();
    let renamed = runtime(root, 2);
    assert_eq!(renamed["coverage"]["binding_identity"], 0);
    assert_eq!(renamed["changes"][0]["method"], "unhandled");
    assert_eq!(
        renamed["changes"][0]["emitted_sha256"],
        row["emitted_sha256"]
    );
}

#[test]
fn standalone_comment_lines_preserve_compiler_evidence_and_do_not_hide_changes() {
    let dir = trees();
    let root = dir.path();
    let text = "export function App(){return <b>old</b>}";
    fs::write(root.join("before/app.tsx"), format!("// β\n{text}")).unwrap();
    let target = root.join("after/app.tsx");
    fs::write(&target, text).unwrap();
    let strict = check(root, 2);
    let result = runtime(root, 0);
    assert_eq!(result["semantic_model"], "isolated-esm-runtime-v3");
    assert_eq!(result["coverage"]["comment_identity"], 1);
    assert_eq!(result["coverage"]["binding_identity"], 0);
    assert_eq!(result["evidence_kind"], "runtime_syntax_identity");
    assert_eq!(
        result["emitted_snapshot_sha256"],
        strict["emitted_snapshot_sha256"]
    );
    let row = &result["changes"][0];
    assert_eq!(row["method"], "comment_identity");
    assert_eq!(row["removed_lines"][0].as_array().unwrap().len(), 1);
    assert_eq!(row["removed_lines"][1], json!([]));
    assert_eq!(row["canonical_sha256"], row["emitted_sha256"][1]);
    fs::write(target, text.replace("old", "new")).unwrap();
    let failed = runtime(root, 1);
    assert_eq!(failed["coverage"]["comment_identity"], 0);
    assert_eq!(failed["coverage"]["unresolved"], 0);
    assert_eq!(failed["changes"][0]["method"], "static_render_replay");
    assert_eq!(
        failed["changes"][0]["replay"]["html"],
        json!(["<b>old</b>", "<b>new</b>"])
    );
}

#[test]
fn jsx_satisfies_groups_keep_the_emitted_factory_call_in_place() {
    let dir = trees();
    let root = dir.path();
    let original = "export function view(){return render(<Button value={read()} />)}";
    let candidate = original.replace(
        "<Button value={read()} />",
        "(<Button value={read()} />) satisfies React.JSX.Element",
    );
    fs::write(root.join("before/app.tsx"), original).unwrap();
    let path = root.join("after/app.tsx");
    fs::write(&path, &candidate).unwrap();
    assert_eq!(check(root, 2)["status"], "UNSUPPORTED");
    let report = runtime(root, 0);
    assert_eq!(report["semantic_model"], "isolated-esm-runtime-v3");
    assert_eq!(report["coverage"]["call_group_identity"], 1);
    assert_eq!(report["coverage"]["binding_identity"], 0);
    assert_eq!(report["evidence_kind"], "runtime_syntax_identity");
    let row = &report["changes"][0];
    assert_eq!(row["method"], "call_group_identity");
    assert_eq!(row["canonical_sha256"], row["emitted_sha256"][0]);
    assert_eq!(row["group_bytes"][0], json!([]));
    assert_eq!(row["group_bytes"][1].as_array().unwrap().len(), 1);
    fs::write(path, candidate.replace("read()", "other()")).unwrap();
    assert_eq!(runtime(root, 2)["coverage"]["call_group_identity"], 0);
}

#[test]
fn regexp_verification_needs_an_explicit_runtime_policy() {
    let dir = trees();
    let root = dir.path();
    let source = r"export function match(x:unknown){return /(\d+):([a-z]+)/.exec(x)}";
    fs::write(root.join("before/app.tsx"), source).unwrap();
    let path = root.join("after/app.tsx");
    fs::write(&path, source.replace("/.exec", "/u.exec")).unwrap();
    let strict = runtime(root, 1);
    assert_eq!(strict["status"], "NOT_EQUIVALENT");
    assert_eq!(strict["changes"][0]["replay"]["mode"], "exec_override");
    assert!(strict.get("assume_regexp_intrinsics").is_none());
    let invoke = |options: &[&str], code| {
        let out = Command::new(env!("CARGO_BIN_EXE_parity"))
            .arg("emission")
            .args(options)
            .args(["before", "after"])
            .current_dir(root)
            .output()
            .unwrap();
        let report: Value = serde_json::from_slice(&out.stdout).unwrap();
        assert_eq!(out.status.code(), Some(code), "{report}");
        report
    };
    let opt_in = ["--runtime", "--assume-regexp-intrinsics"];
    assert_eq!(invoke(&opt_in[1..], 2)["status"], "UNSUPPORTED");
    let pass = invoke(&opt_in, 0);
    assert_eq!(pass["assume_regexp_intrinsics"], true);
    assert_eq!(pass["semantic_model"], "isolated-esm-regexp-v1");
    assert_eq!(pass["evidence_kind"], "runtime_regexp_equivalence");
    assert_eq!(pass["coverage"]["regexp_equivalence"], 1);
    assert_eq!(pass["coverage"]["binding_identity"], 0);
    assert_eq!(pass["changes"][0]["regexp_sites"][0]["method"], "exec");
    assert_eq!(
        pass["emitted_snapshot_sha256"],
        strict["emitted_snapshot_sha256"]
    );
    fs::write(path, source.replace("/.exec", "/iu.exec")).unwrap();
    let different = invoke(&opt_in, 1);
    let witness = &different["changes"][0]["replay"];
    assert_eq!(different["evidence_kind"], "runtime_capture_replay");
    assert_eq!(witness["input"], json!([48, 58, 383]));
    assert_eq!(witness["original"]["kind"], "null");
    assert_eq!(witness["candidate"]["values"][2]["units"], json!([383]));
    fs::write(
        root.join("after/app.tsx"),
        source.replace("[a-z]", "[a-za]"),
    )
    .unwrap();
    let blocked = invoke(&opt_in, 2);
    assert_eq!(blocked["capture_replay"]["status"], "INCONCLUSIVE");
    assert_eq!(blocked["coverage"]["regexp_equivalence"], 0);
    assert_eq!(blocked["coverage"]["unresolved"], 1);
}

#[test]
fn async_diagnostics_require_unambiguous_registration_and_linkage() {
    let dir = trees();
    let root = dir.path();
    let helper = "export async function settle(p, ok, bad) {
        let result;
        try {result=await p}
        catch(err){if(!bad)throw err; bad(err); return}
        await ok(result)
    }";
    for side in ["before", "after"] {
        let path = root.join(side);
        fs::write(path.join("helper.ts"), helper).unwrap();
        fs::write(
            path.join("wrong.ts"),
            helper.replace("await ok(result)", "await ok(p)"),
        )
        .unwrap();
        fs::write(
            path.join("shadow.ts"),
            helper
                .replace("catch(err)", "catch(bad)")
                .replace("throw err; bad(err)", "throw bad; bad(bad)"),
        )
        .unwrap();
        fs::write(
            path.join("reassigned.ts"),
            format!("{helper}; settle=other;"),
        )
        .unwrap();
        fs::create_dir(path.join("both")).unwrap();
        for name in ["both.ts", "both/index.ts"] {
            fs::write(path.join(name), helper).unwrap();
        }
    }
    let mut before = String::new();
    let mut after = String::from("import {settle as wait} from './helper';");
    for (i, (left, right)) in [
        ("p.then(function A(){})", "wait(q,function A(){})"),
        (
            "p.then(function B(){})",
            "wait(p,function B(){},function(){})",
        ),
        ("p.then(function C(){})", "wait?.(p,function C(){})"),
        ("p.then(function D(){})", "wait(p,async function D(){})"),
        (
            "p.then(function E(){})",
            "wait(p,function E(){}); wait(p,function E(){})",
        ),
        (
            "p.then(function F(){})",
            "function shadow(wait){wait(p,function F(){})}",
        ),
        ("p.then(function G(){})", "wait(p,function G(){},...other)"),
        ("p?.then(function H(){})", "wait(p,function H(){})"),
        (
            "p.then(function I(){}).catch(log)",
            "void wait(p,function I(){})",
        ),
    ]
    .iter()
    .enumerate()
    {
        write!(before, "export function before{i}(p){{{left}}}").unwrap();
        write!(after, "export function after{i}(p){{{right}}}").unwrap();
    }
    for (i, provider) in ["wrong", "shadow", "reassigned", "both"].iter().enumerate() {
        write!(before, "p.then(function X{i}(){{}});").unwrap();
        write!(
            after,
            "import {{settle as s{i}}} from './{provider}';s{i}(p,function X{i}(){{}});"
        )
        .unwrap();
    }
    fs::write(root.join("before/app.tsx"), before).unwrap();
    fs::write(root.join("after/app.tsx"), after).unwrap();
    let report = runtime(root, 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    let probe = &report["async_probes"];
    assert_eq!(probe["status"], "INCONCLUSIVE");
    assert_eq!(probe["files"][0]["sites"].as_array().unwrap().len(), 1);
    assert_eq!(probe["files"][0]["sites"][0]["callback"], "I");
    assert_eq!(
        probe["files"][0]["sites"][0]["result_use"],
        json!(["catch_property", "void"])
    );
    let traces = probe["profiles"]["unknown_1"].as_array().unwrap();
    assert_eq!(traces.len(), 7);
    let observed = traces
        .iter()
        .find(|t| t["scenario"] == "observed_fulfillment")
        .unwrap();
    assert_eq!(observed["different"], true);
    assert_eq!(observed["original"][3], "observer");
    assert_eq!(observed["candidate"][4], "observer");
}

#[test]
fn callback_completion_checks_binding_and_direct_statement_position() {
    let dir = trees();
    let root = dir.path();
    let helper = "export async function settle(p, ok, bad) {
        let result;
        try {result=await p}
        catch(err){if(!bad)throw err; bad(err); return}
        await ok(result)
    }";
    let cases = [
        ("x", "log(x);return undefined;", "log(x);", true),
        (
            "x",
            "if(x)return 0;log(x);return;",
            "if(x)return 0;log(x);",
            true,
        ),
        ("x", "throw x;", "throw x;return undefined;", true),
        ("", "return undefined;", "", true),
        ("x", "return;", "return undefined;", true),
        (
            "x",
            "try{throw x}finally{observe()} return undefined;",
            "try{throw x}finally{observe()}",
            true,
        ),
        ("x", "return x;", "return x;", true),
        ("undefined", "return undefined;", "", false),
        (
            "x",
            "const undefined=x;return undefined;",
            "const undefined=x;",
            false,
        ),
        ("x", "return (log(x),undefined);", "", false),
        ("x", "log(x);return undefined;", "log(!x);", false),
        (
            "x",
            "try{return x}finally{return undefined}",
            "try{return x}finally{}",
            false,
        ),
        ("x", "if(x)return undefined;log(x);", "log(x);", false),
        ("x", "return -0;", "return;", false),
        (
            "x",
            "using handle = x; return undefined;",
            "using handle = x;",
            false,
        ),
        ("x", "return undefined;log(x);", "log(x);", false),
        (
            "x",
            "const log=()=>{return undefined;};log();",
            "const log=()=>{};log();",
            false,
        ),
    ];
    for (side, original) in [("before", true), ("after", false)] {
        let folder = root.join(side);
        fs::write(folder.join("helper.ts"), helper).unwrap();
        let mut code = String::from("import {settle} from './helper';");
        let call = if original { "p.then(" } else { "settle(p," };
        for (i, (param, old, new, _)) in cases.iter().enumerate() {
            let body = if original { old } else { new };
            write!(code, "{call}function f{i}({param}){{{body}}});").unwrap();
        }
        let tail = if original { "return undefined;" } else { "" };
        write!(
            code,
            "export function outer(undefined){{{call}function nested(){{{tail}}});}}"
        )
        .unwrap();
        fs::write(folder.join("app.tsx"), code).unwrap();
    }
    let report = runtime(root, 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    assert_eq!(report["async_probes"]["status"], "INCONCLUSIVE");
    assert_eq!(report["coverage"]["unresolved"], 1);
    let checks = report["callback_checks"]["files"][0]["sites"]
        .as_array()
        .unwrap();
    assert_eq!(checks.len(), cases.len() + 1);
    for (site, case) in checks.iter().zip(&cases) {
        let row = &site["checks"][0];
        assert_eq!(
            row["status"],
            if case.3 {
                "PROVEN_EQUIVALENT"
            } else {
                "UNSUPPORTED"
            },
            "{case:?} {site}"
        );
    }
    assert_eq!(checks.last().unwrap()["checks"][0]["status"], "UNSUPPORTED");
}

#[test]
fn recognizes_awaited_groups_without_confusing_shadowed_or_escaping_arrays() {
    let dir = trees();
    for (side, template) in [
        ("before", "p.then(function NAME(){})"),
        ("after", "wait(p,function NAME(){})"),
    ] {
        let path = dir.path().join(side);
        let helper = "export async function settle(p, ok, bad) {
            let v;
            try {v = await p}
            catch(e) {if (!bad) throw e; bad(e); return}
            await ok(v)
        }";
        fs::write(path.join("helper.ts"), helper).unwrap();
        let mut text = String::from("import {settle as wait} from './helper';");
        for (name, params, body) in [
            ("inline", "p", "await Promise.all([SITE])"),
            ("conditional", "p", "await Promise.all([p ? SITE : 1])"),
            (
                "push",
                "p",
                "const a=[]; a.push(SITE); await Promise.all(a)",
            ),
            (
                "escape",
                "p",
                "const a=[]; a.push(SITE); other(a); await Promise.all(a)",
            ),
            ("shadow", "p,Promise", "await Promise.all([SITE])"),
            ("predicate", "p", "await Promise.all([SITE ? 1 : 2])"),
            ("unawaited", "p", "Promise.all([SITE])"),
            ("race", "p", "await Promise.race([SITE])"),
        ] {
            let expression = body.replace("SITE", &template.replace("NAME", name));
            write!(
                text,
                "export async function run_{name}({params}){{{expression}}}"
            )
            .unwrap();
        }
        fs::write(path.join("app.tsx"), text).unwrap();
    }
    let result = runtime(dir.path(), 2);
    let probe = &result["async_probes"];
    let sites = probe["files"][0]["sites"].as_array().unwrap();
    assert_eq!(sites.len(), 8);
    for site in sites {
        let joined = matches!(
            site["callback"].as_str(),
            Some("inline" | "conditional" | "push")
        );
        for span in site["await_all"].as_array().unwrap() {
            assert_eq!(span.is_array(), joined, "{site}");
        }
    }
    assert_eq!(
        probe["profiles"]["unknown_1"][4]["scenario"],
        "observed_all"
    );
    assert_eq!(probe["profiles"]["unknown_1"][4]["different"], true);
}
