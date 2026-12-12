//! Regressions for source grammar, resource bounds, CLI policy and tool protocols.
use serde_json::{Value, json};
use std::{fs, path::Path, process::Command};
use tempfile::tempdir;

fn invoke(root: &Path, args: &[&str], exit: i32) -> Value {
    let search = std::env::join_paths(
        std::iter::once(root.to_owned())
            .chain(std::env::split_paths(&std::env::var_os("PATH").unwrap())),
    )
    .unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args(args)
        .current_dir(root)
        .env("PATH", search)
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(exit), "{args:?} {out:?}");
    let r: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(r["schema_version"], "parity.result.v2");
    r
}

#[test]
fn javascript_comparison_is_never_erased_as_a_generic_call() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let original = "const f=x=>Math.max < x > (1,2);";
    let candidate = "const g=x=>Math.max(1,2);";
    let oracle = root.join("oracle.mjs");
    fs::write(
        &oracle,
        format!("{original}{candidate}console.log(JSON.stringify([f(0),g(0)]));"),
    )
    .unwrap();
    for tool in ["node", "bun"] {
        let out = Command::new("timeout")
            .args(["5", tool])
            .arg(&oracle)
            .output()
            .unwrap();
        assert!(out.status.success());
        assert_eq!(
            serde_json::from_slice::<Value>(&out.stdout).unwrap(),
            json!([false, 2])
        );
    }
    for name in ["a.js", "a.mjs", "a.ts", "a.mts"] {
        fs::write(root.join(name), original).unwrap();
        for other in [candidate, "const g=x=>false;"] {
            fs::write(root.join("b.mjs"), other).unwrap();
            let r = invoke(
                root,
                &[
                    "compare",
                    name,
                    "b.mjs",
                    "--domain",
                    "number",
                    "--assume-math-max",
                ],
                2,
            );
            assert_eq!(r["status"], "UNSUPPORTED", "{r}");
            assert_eq!(r["counterexamples"], json!([]));
        }
    }
}

#[test]
fn certificate_binds_each_grammar_even_for_identical_source_bytes() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let js = "const f=(a,b)=>(a&b)|(a^b);";
    fs::write(root.join("a.mjs"), js).unwrap();
    fs::write(root.join("a.ts"), js).unwrap();
    fs::write(root.join("b.ts"), "const g=(a:number,b:number)=>a|b;").unwrap();
    let create = [
        "compare",
        "a.mjs",
        "b.ts",
        "--domain",
        "number,number",
        "--proof",
        "cert.json",
    ];
    let result = invoke(root, &create, 0);
    assert_eq!(
        result["source_languages"],
        json!(["javascript", "typescript"])
    );
    assert_eq!(
        result["proof_artifacts"][0]["format"],
        "parity.certificate.v4"
    );
    let verify = [
        "verify-proof",
        "cert.json",
        "--original",
        "a.ts",
        "--candidate",
        "b.ts",
    ];
    assert_eq!(invoke(root, &verify, 2)["status"], "INCONCLUSIVE");
    let path = root.join("cert.json");
    let mut cert: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    cert["original"]["language"] = json!("typescript");
    fs::write(&path, serde_json::to_vec(&cert).unwrap()).unwrap();
    assert_eq!(
        invoke(root, &["verify-proof", "cert.json"], 2)["status"],
        "INCONCLUSIVE"
    );
    cert["original"]["language"] = json!("javascript");
    cert["format"] = json!("parity.certificate.v3");
    fs::write(&path, serde_json::to_vec(&cert).unwrap()).unwrap();
    assert_eq!(
        invoke(root, &["verify-proof", "cert.json"], 2)["status"],
        "INCONCLUSIVE"
    );
    fs::copy(root.join("b.ts"), root.join("b.mjs")).unwrap();
    let invalid = invoke(
        root,
        &[
            "compare",
            "a.mjs",
            "b.mjs",
            "--domain",
            "number,number",
            "--proof",
            "bad.json",
        ],
        2,
    );
    assert_eq!(invalid["status"], "UNSUPPORTED");
    assert!(!root.join("bad.json").exists());
}

#[test]
fn malformed_options_never_change_policy_or_write_files() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::write(root.join("a.js"), "const f=x=>x;").unwrap();
    fs::write(root.join("b.js"), "const g=x=>!!x;").unwrap();
    for arguments in [
        "--domain number --domain boolean",
        "--domain ,number,",
        "--domain number,",
        "--domain number,,boolean",
        "--domain number --emit-smt --proof",
        "--domain number --proof --emit-smt",
        "--domain number --proof first --proof second",
        "--domain number --emit-smt first --emit-smt second",
        "--domain number --assume-math-max --assume-math-max",
        "--domain number --format json --format json",
    ] {
        let mut args = vec!["compare", "a.js", "b.js"];
        args.extend(arguments.split_whitespace());
        assert_eq!(invoke(root, &args, 2)["status"], "INCONCLUSIVE");
        assert_eq!(fs::read_dir(root).unwrap().count(), 2);
    }
}

#[test]
fn budgets_precede_parsing_and_certificate_reparsing() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let nested = format!("const f=x=>{}x{};", "(".repeat(25000), ")".repeat(25000));
    for source in [
        nested.clone(),
        format!(
            "const f=(x:{}number{})=>x;",
            "T<".repeat(8000),
            ">".repeat(8000)
        ),
        format!("const f=x=>{}x;", "x?x:".repeat(8000)),
        format!("const f=x=>{}x{};", "(".repeat(1000), ")".repeat(1000)),
    ] {
        fs::write(root.join("a.ts"), source).unwrap();
        let r = invoke(root, &["compare", "a.ts", "a.ts", "--domain", "number"], 2);
        assert_eq!(r["status"], "UNSUPPORTED");
    }
    let mut cert = parity_core::Certificate::build(
        "const f=(a,b)=>(a&b)|(a^b);",
        "const g=(a,b)=>a|b;",
        [parity_core::Language::TypeScript; 2],
        &[parity_core::Domain::Number; 2],
    )
    .unwrap();
    cert.original.text = nested;
    fs::write(root.join("deep.json"), serde_json::to_vec(&cert).unwrap()).unwrap();
    let r = invoke(root, &["verify-proof", "deep.json"], 2);
    assert!(r["diagnostic"].as_str().unwrap().contains("pre-parser"));
}

#[cfg(unix)]
#[test]
fn inconsistent_tool_output_cannot_establish_success() {
    use std::os::unix::fs::PermissionsExt;
    let dir = tempdir().unwrap();
    let root = dir.path();
    let inject = |tool: &str, body: &str| {
        let path = root.join(tool);
        fs::write(&path,format!("#!/bin/sh\nif [ \"$1\" = --version ]; then echo 'Lean (version 4.36.0, test)';exit 0;fi\ncat >/dev/null\n{body}\n")).unwrap();
        fs::set_permissions(path, fs::Permissions::from_mode(0o700)).unwrap();
    };
    fs::write(root.join("a.js"), "const f=()=>true;").unwrap();
    fs::write(root.join("b.js"), "const g=()=>false;").unwrap();
    let same = ["compare", "a.js", "a.js", "--domain", ""];
    assert_eq!(invoke(root, &same, 0)["status"], "SOLVER_VERIFIED");
    inject("z3", r#"printf 'unsat\n(:reason-unknown "")\n';exit 1"#);
    assert_eq!(invoke(root, &same, 2)["status"], "INCONCLUSIVE");
    fs::write(root.join("find.js"), "const f=x=>x===42;").unwrap();
    fs::write(root.join("never.js"), "const g=x=>false;").unwrap();
    inject(
        "z3",
        r#"printf 'sat\n(:reason-unknown "")\n((r1 #x4045000000000000) (test0 #b0))\n'"#,
    );
    let malformed = invoke(root, &["compare", "find.js", "never.js"], 2);
    assert_eq!(malformed["status"], "INCONCLUSIVE");
    assert_eq!(malformed["counterexamples"], json!([]));
    assert_eq!(malformed["tool_versions"]["node"], "not_used");
    inject("node", "exit 124");
    let r = invoke(root, &["compare", "a.js", "b.js", "--domain", ""], 2);
    assert_eq!(r["status"], "TIMEOUT");
    assert!(r["replay_ms"].is_number());
    let legacy = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../parity-core/proofs/Bitwise.lean"
    );
    for extra in [
        "echo sorryAx >&2",
        "echo unexpected",
        "echo \"'Parity.bitwise_equivalence' depends on axioms: [propext, Quot.sound]\"",
    ] {
        inject(
            "lean",
            &format!(
                "echo \"'Parity.bitwise_equivalence' depends on axioms: [propext, Quot.sound]\"; {extra}"
            ),
        );
        assert_eq!(
            invoke(root, &["verify-proof", legacy], 2)["status"],
            "INCONCLUSIVE"
        );
    }
}

#[cfg(unix)]
#[test]
fn replay_rejects_each_wrong_output_even_if_the_pair_still_differs() {
    use std::os::unix::fs::PermissionsExt;
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::write(root.join("a.js"), "const f=()=>true;").unwrap();
    fs::write(root.join("b.js"), "const g=()=>false;").unwrap();
    let node = root.join("node");
    for (from, to) in [("true,false", "null,false"), ("true,false", "true,null")] {
        fs::write(
            &node,
            format!(
                r#"#!/bin/sh
PATH=${{PATH#*:}}
if [ "$1" = --version ]; then exec node --version; fi
sed 's/{from}/{to}/' | node "$@"
"#
            ),
        )
        .unwrap();
        fs::set_permissions(&node, fs::Permissions::from_mode(0o700)).unwrap();
        let result = invoke(root, &["compare", "a.js", "b.js", "--domain", ""], 2);
        assert_eq!(result["status"], "INCONCLUSIVE");
        assert_eq!(result["counterexamples"], json!([]));
    }
}

#[test]
fn omitted_domains_cannot_be_narrowed_by_proof_requests_or_missing_values() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::write(
        root.join("a.ts"),
        "const f=(a:boolean,b:boolean)=>a?b:false;",
    )
    .unwrap();
    fs::write(root.join("b.js"), "const g=(a,b)=>a&&b;").unwrap();
    let ordinary = invoke(root, &["compare", "a.ts", "b.js", "--format", "json"], 1);
    assert_eq!(ordinary["status"], "NOT_EQUIVALENT");
    let proof = invoke(
        root,
        &["compare", "a.ts", "b.js", "--proof", "check.json"],
        2,
    );
    assert_eq!(proof["status"], "UNSUPPORTED");
    assert_eq!(proof["input_domain"], ordinary["input_domain"]);
    assert!(!root.join("check.json").exists());
    let missing = invoke(root, &["compare", "a.ts", "b.js", "--domain"], 2);
    assert_eq!(missing["status"], "INCONCLUSIVE");
    assert_eq!(missing["diagnostic"], "missing domain");
}

#[test]
fn named_comparisons_keep_selection_and_proof_scope_separate() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::write(
        root.join("a.ts"),
        "throw Error(); export function score(x:number){if(x) return 'yes';return 'no';}",
    )
    .unwrap();
    fs::write(root.join("b.js"), "export const score=x=>x?'yes':'no';").unwrap();
    let args = ["compare", "a.ts", "b.js", "--function", "score"];
    let report = invoke(root, &args, 0);
    assert_eq!(report["status"], "SOLVER_VERIFIED");
    assert_eq!(report["function"], "score");
    assert_eq!(report["semantic_model"], "primitive-js-v2");
    assert_eq!(report["domain_source"], "default");
    assert_eq!(report["structural_identity"], true);
    assert_eq!(report["proof_artifacts"], json!([]));
    for extra in [
        ["--proof", "bad.json"],
        ["--function", "other"],
        ["--assume-numeric-intrinsics", "--assume-math-max"],
    ] {
        let invocation = [args.as_slice(), &extra].concat();
        let report = invoke(root, &invocation, 2);
        assert_eq!(report["proof_artifacts"], json!([]));
    }
    assert!(!root.join("bad.json").exists());
    fs::write(root.join("b.js"), "export const other=x=>x?'yes':'no';").unwrap();
    assert_eq!(invoke(root, &args, 2)["status"], "UNSUPPORTED");
}

#[test]
fn replay_encodes_label_data_and_keeps_tags_distinct() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::write(root.join("a.js"), r#"const f=x=>x?"\\\"'":"null";"#).unwrap();
    fs::write(root.join("b.js"), "const f=x=>x?0:null;").unwrap();
    let r = invoke(root, &["compare", "a.js", "b.js", "--domain", "boolean"], 1);
    assert_eq!(
        r["counterexamples"][0]["original"],
        json!({"kind":"string","payload":"null"})
    );
    assert_eq!(r["counterexamples"][0]["candidate"], json!({"kind":"null"}));
    assert_eq!(r["counterexamples"][1]["original"]["payload"], "\\\"'");
}
