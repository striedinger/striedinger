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

#[test]
fn imported_constants_are_observed_as_values_and_in_unchanged_callers() {
    let dir = tempdir().unwrap();
    for root in ["a", "b"] {
        let app = dir.path().join(root);
        write(
            &app,
            "quote.ts",
            "import {rate} from './rate.js'; export const total=x=>x*rate;",
        );
        write(&app, "rate.ts", "const base=10;export const rate=base/100;");
    }
    let args = ["app", "a", "b"];
    assert_eq!(run(dir.path(), &args, 0)["coverage"]["verified"], 2);
    write(dir.path(), "b/rate.ts", "export const rate=0.2;");
    let report = run(dir.path(), &args, 1);
    assert_eq!(report["coverage"]["different"], 2);
    assert_eq!(report["changed_files"], 1);
    let value = &report["files"][1]["module"]["entries"][0];
    assert_eq!(value["shape"]["kind"], "constant");
    assert_eq!(
        value["observations"][0]["counterexamples"][0]["inputs"],
        json!([])
    );
    write(dir.path(), "a/rate.ts", "export const rate=0;");
    write(dir.path(), "b/rate.ts", "export const rate=-0;");
    assert_eq!(run(dir.path(), &args, 1)["coverage"]["different"], 2);
}

fn config(path: &Path, target: &str) {
    write(
        path,
        "tsconfig.json",
        &json!({"compilerOptions":{"moduleResolution":"bundler","paths":{"@/*":[target]}}})
            .to_string(),
    );
}

#[test]
fn project_config_retargeting_invalidates_unchanged_callers() {
    let dir = tempdir().unwrap();
    for root in ["a", "b"] {
        let path = dir.path().join(root);
        config(&path, "./left/*");
        write(&path, "left/rules/index.ts", "export const age=18;");
        write(&path, "right/rules/index.ts", "export const age=21;");
        write(
            &path,
            "pricing.ts",
            "import {age} from '@/rules';export const allowed=x=>x>=age;",
        );
        write(
            &path,
            "entry.ts",
            "import {allowed as check} from './pricing'; export const run=x=>check(x);",
        );
    }
    let args = ["project", "a", "b"];
    let r = run(dir.path(), &args, 0);
    assert_eq!(r["coverage"]["verified"], 4);
    assert_eq!(r["project"]["graphs"][0]["resolved"], 2);
    assert_eq!(r["project"]["affected"], json!([]));
    config(&dir.path().join("b"), "./right/*");
    let r = run(dir.path(), &args, 1);
    assert_eq!(r["changed_files"], 1);
    assert_eq!(r["coverage"]["different"], 2);
    assert_eq!(r["project"]["affected"].as_array().unwrap().len(), 5);
    assert_eq!(r["files"][0]["status"], "NOT_EQUIVALENT");
    assert_ne!(
        r["project"]["config_sha256"][0],
        r["project"]["config_sha256"][1]
    );
    run(dir.path(), &["app", "a", "b"], 2);
}

#[test]
fn graph_indexes_jsx_reexports_and_dynamic_literals_without_verifying_them() {
    let dir = tempdir().unwrap();
    for root in ["a", "b"] {
        let path = dir.path().join(root);
        config(&path, "./*");
        write(
            &path,
            "app/page.tsx",
            "import type {T} from './type';import {x} from '@/lib';import React from 'react';export default function Page(){return <p>{x}</p>}",
        );
        write(
            &path,
            "lib.ts",
            "export {x} from './const';export const load=()=>import('./lazy');export const unknown=n=>import(n);",
        );
        write(&path, "const.ts", "export const x=1;");
        write(&path, "lazy.ts", "export const one=()=>1;");
        write(
            &path,
            "unit.test.ts",
            "import {x} from './const';export const read=()=>x;",
        );
    }
    write(dir.path(), "b/const.ts", "export const x=2;");
    let r = run(dir.path(), &["project", "a", "b"], 2);
    let graph = &r["project"]["graphs"][0];
    assert_eq!(
        graph["reachable"],
        json!(["app/page.js", "const.js", "lazy.js", "lib.js"])
    );
    assert_eq!(graph["test_files"], 1);
    assert_eq!(graph["resolved"], 4);
    assert_eq!(graph["unresolved"], 2);
    assert_eq!(
        r["project"]["affected"],
        json!(["app/page.js", "const.js", "lib.js", "unit.test.js"])
    );
    assert_eq!(r["coverage"]["different"], 2);
    assert_eq!(r["project"]["affected_routes"], json!(["app/page.js"]));
    assert_eq!(
        r["project"]["differences"][0],
        json!({"path":"const.js","scope":"module","name":"x"})
    );
    assert_eq!(r["files"][0]["status"], "UNSUPPORTED");
}

#[test]
fn project_rejects_ambiguous_or_unvalidated_resolution() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("a");
    let args = ["project", "a", "a"];
    write(&path, "api.ts", "export const x=1;");
    write(
        &path,
        "main.ts",
        "import {x} from './api'; export const get=()=>x;",
    );
    run(dir.path(), &args, 2);
    for target in ["../*", "./../*", "./sub/../../*", "https://external/*"] {
        config(&path, target);
        run(dir.path(), &args, 2);
    }
    write(
        &path,
        "tsconfig.json",
        r#"{"extends":"../base.json","compilerOptions":{"moduleResolution":"bundler"}}"#,
    );
    let inherited = run(dir.path(), &args, 2);
    assert_eq!(inherited["coverage"]["unresolved"], 1);
    config(&path, "./*");
    write(&path, "api/index.ts", "export const x=2;");
    let r = run(dir.path(), &args, 2);
    assert_eq!(
        r["project"]["graphs"][0]["modules"]["main.js"]["requests"][0]["diagnostic"],
        "ambiguous file and index"
    );
}

#[test]
fn git_project_mode_tracks_transitive_dependencies_even_in_unmodified_pages() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-q"]);
    config(root, "./*");
    write(root, "math.ts", "export const rate=1;");
    write(
        root,
        "price.ts",
        "import {rate} from './math';export const cost=x=>x*rate;",
    );
    write(
        root,
        "app/page.tsx",
        "import {cost} from '@/price';export default function Page(){return <span>{cost(1)}</span>}",
    );
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "initial"]);
    write(root, "math.ts", "export const rate=2;");
    let r = run(root, &["project", "--against", "HEAD"], 2);
    assert_eq!(r["changed_files"], 1);
    assert_eq!(
        r["project"]["affected"],
        json!(["app/page.js", "math.js", "price.js"])
    );
    assert_eq!(r["coverage"]["different"], 2);
}

#[test]
fn a_new_ambiguous_resolution_marks_unchanged_importers_and_their_callers() {
    let dir = tempdir().unwrap();
    for name in ["a", "b"] {
        let path = dir.path().join(name);
        config(&path, "./*");
        write(&path, "rules/index.ts", "export const rate=1;");
        write(
            &path,
            "quote.ts",
            "import {rate} from './rules';export const cost=x=>x*rate;",
        );
        write(
            &path,
            "app/page.tsx",
            "import {cost} from '@/quote';export default function Page(){return <p>{cost(1)}</p>}",
        );
    }
    write(dir.path(), "b/rules.ts", "export const rate=2;");
    for (a, b) in [("a", "b"), ("b", "a")] {
        let r = run(dir.path(), &["project", a, b], 2);
        assert_eq!(
            r["project"]["affected"],
            json!(["app/page.js", "quote.js", "rules.js"])
        );
        assert_eq!(r["changed_files"], 1);
    }
}

#[test]
fn private_tsx_predicate_tracks_closed_constants_without_claiming_ui_parity() {
    let dir = tempdir().unwrap();
    for (side, limit) in [("a", "9 * 2"), ("b", "19")] {
        let path = dir.path().join(side);
        config(&path, "./*");
        write(
            &path,
            "page.tsx",
            &format!(
                r#"
            "use client";
            import {{ useMemo }} from "react";
            const start = 9 as const;
            const end = {limit};
            const beforeEnd = (hour: number) => hour < end;
            function open(hour: number) {{ return hour >= start && beforeEnd(hour); }}
            export default function Page() {{ return <p>{{useMemo(() => open(18), [])}}</p>; }}
        "#
            ),
        );
    }
    let report = run(dir.path(), &["project", "a", "b"], 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    assert_eq!(report["coverage"]["observations"], 0);
    assert_eq!(report["project"]["locals"]["different"], 2);
    assert_eq!(
        report["project"]["differences"][1],
        json!({"path":"page.js","scope":"locals","name":"open"})
    );
    let file = &report["files"][0];
    assert_eq!(file["status"], "UNSUPPORTED");
    assert!(file.get("module").is_none());
    assert_eq!(file["locals"]["selection"], "locals");
    let entries = &file["locals"]["entries"];
    assert_eq!(entries[0]["name"], "Page");
    assert_eq!(entries[0]["status"], "UNSUPPORTED");
    let observation = &entries[2]["observations"][0];
    assert_eq!(observation["function"], "open");
    assert!(observation["declarations"][0]["helpers"]["beforeEnd"].is_array());
    let witness = &observation["counterexamples"][0];
    assert_eq!(witness["original"]["payload"], false);
    assert_eq!(witness["candidate"]["payload"], true);
    let plain = run(dir.path(), &["app", "a", "b"], 2);
    assert!(plain["files"][0].get("locals").is_none());
}

#[test]
fn local_checks_do_not_trust_effects_annotations_or_ambiguous_bindings() {
    let dir = tempdir().unwrap();
    for side in ["a", "b"] {
        let path = dir.path().join(side);
        config(&path, "./*");
        write(
            &path,
            "view.jsx",
            r#"
            import {rate} from "services";
            let threshold = 4;
            const saved = rate();
            function changed(x) {return x;}
            changed = rate;
            const direct = x => rate(x);
            const effect = x => x + saved;
            const mutable = x => x < threshold;
            const shadow = x => { const threshold = x; return threshold; };
            const wrapped = x => changed(x);
            export default function Page() { return <div/>; }
        "#,
        );
        write(&path, "bad.tsx", "const broken = x => <");
        let mut many = String::new();
        for i in 0..33 {
            use std::fmt::Write;
            write!(many, "const f{i}=x=>x;").unwrap();
        }
        write(&path, "many.tsx", &many);
        write(
            &path,
            "other.tsx",
            if side == "a" {
                "function f(x:number){return x || 1;}"
            } else {
                "const f = (x:number) => x ?? 1; const g = () => 0;"
            },
        );
    }
    let report = run(dir.path(), &["project", "a", "b"], 2);
    let summary = &report["project"]["locals"];
    assert_eq!(summary["skipped_files"], 2);
    assert_eq!(summary["verified"], 1);
    assert_eq!(summary["different"], 1);
    assert_eq!(
        report["files"][2]["locals"]["entries"][1]["diagnostic"],
        "candidate-only local function"
    );
    for entry in report["files"][3]["locals"]["entries"].as_array().unwrap() {
        let expected = if entry["name"] == "shadow" {
            "SOLVER_VERIFIED"
        } else {
            "UNSUPPORTED"
        };
        assert_eq!(entry["status"], expected, "{entry}");
    }
}

#[test]
fn local_records_are_opt_in_and_export_aliases_are_not_double_counted() {
    let dir = tempdir().unwrap();
    for side in ["a", "b"] {
        let path = dir.path().join(side);
        config(&path, "./*");
        write(
            &path,
            "data.ts",
            r"
            boot();
            function value(x: number) { return x; }
            export { value as read };
            const select = state => state.count;
        ",
        );
    }
    let report = run(dir.path(), &["project", "a", "b"], 2);
    assert_eq!(report["observation_coverage"]["isolated"], 1);
    assert_eq!(report["project"]["locals"]["observations"], 0);
    let report = run(
        dir.path(),
        &["project", "a", "b", "--assume-immutable-records"],
        2,
    );
    let locals = &report["files"][0]["locals"];
    assert_eq!(locals["coverage"]["total"], 1);
    assert_eq!(locals["coverage"]["verified"], 1);
    assert_eq!(locals["entries"][0]["name"], "select");
    assert_eq!(
        locals["entries"][0]["observations"][0]["semantic_model"],
        "immutable-records-v1"
    );
}

#[test]
fn jsx_witness_is_indexed_without_verifying_the_page() {
    let dir = tempdir().unwrap();
    for (side, child) in [("a", "x"), ("b", "!x")] {
        let root = dir.path().join(side);
        config(&root, "./*");
        write(
            &root,
            "app/page.tsx",
            &format!("export default function Page({{x}}){{return <main>{{{child}}}</main>}}"),
        );
    }
    let report = run(dir.path(), &["project", "a", "b"], 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    assert_eq!(report["coverage"]["verified"], 0);
    assert_eq!(report["project"]["jsx"]["different"], 1);
    assert_eq!(
        report["project"]["differences"],
        json!([{"scope":"jsx","path":"app/page.js","name":"Page"}])
    );
    assert_eq!(report["project"]["affected_routes"], json!(["app/page.js"]));
    assert_eq!(
        report["files"][0]["jsx"]["entries"][0]["status"],
        "NOT_EQUIVALENT"
    );
}

#[test]
fn explicit_typescript_imports_require_the_exact_source_in_no_emit_projects() {
    let dir = tempdir().unwrap();
    let config = r#"{"compilerOptions":{"moduleResolution":"bundler","allowImportingTsExtensions":true,"noEmit":true}}"#;
    for side in ["a", "b"] {
        let root = dir.path().join(side);
        write(&root, "tsconfig.json", config);
        write(
            &root,
            "app.mts",
            "import {fee} from './fee.mts';export function total(x){return x+fee;}",
        );
        write(&root, "fee.mts", "export const fee=2;");
    }
    let args = ["project", "a", "b"];
    assert_eq!(run(dir.path(), &args, 0)["coverage"]["verified"], 2);
    fs::rename(dir.path().join("b/fee.mts"), dir.path().join("b/fee.mjs")).unwrap();
    assert_eq!(
        run(dir.path(), &args, 2)["project"]["graphs"][1]["unresolved"],
        1
    );
    write(
        dir.path(),
        "b/tsconfig.json",
        &config.replace("\"noEmit\":true", "\"noEmit\":false"),
    );
    assert!(
        run(dir.path(), &args, 2)["diagnostic"]
            .as_str()
            .unwrap()
            .contains("requires noEmit")
    );
}

fn view_config(root: &Path) {
    write(
        root,
        "tsconfig.json",
        r#"{"compilerOptions":{"moduleResolution":"bundler","jsx":"react-jsx","paths":{"@/*":["./*"]}}}"#,
    );
}

#[test]
fn linked_components_preserve_instances_and_replay_an_unchanged_parent() {
    let dir = tempdir().unwrap();
    let panel = r#"import {useState, useMemo} from "react";
        export function Panel({title}) {
            const [open, setOpen] = useState(false);
            const display = useMemo(() => open ? title : "hidden",[open,title]);
            return <button onClick={() => setOpen(v => !v)}>{display}</button>
        }"#;
    for side in ["a", "b"] {
        let root = dir.path().join(side);
        view_config(&root);
        write(
            &root,
            "app/page.tsx",
            r#"import {Panel as Item} from "@/panel";
          import {useState as state} from "react";
          export default function Page({x}) {
            const [visible,toggle] = state(true);
            const heading = visible ? x : "gone";
            return <><Item title="one"/><button onClick={()=>toggle(!visible)}/><Item title={heading}/></>
          }"#,
        );
        write(
            &root,
            "panel.tsx",
            &if side == "a" {
                panel.to_owned()
            } else {
                panel.replace("v => !v", "!open")
            },
        );
    }
    let r = run(dir.path(), &["project", "a", "b"], 0);
    assert_eq!(r["status"], "SOLVER_VERIFIED");
    assert_eq!(r["coverage"]["verified"], 2);
    assert_eq!(r["observation_coverage"]["verified"], 2);
    assert_eq!(r["project"]["jsx"]["verified"], 0);
    let page = &r["files"][0]["linked_jsx"]["entries"][0];
    assert_eq!(page["name"], "default");
    assert_eq!(page["ir"]["reachable_pairs"], 8);
    let original = &page["ir"]["declarations"][0];
    assert_eq!(original["events"][0][0]["slot"], 1);
    assert_eq!(original["events"][1][0]["slot"], 0);
    assert_eq!(original["events"][2][0]["slot"], 2);
    write(
        &dir.path().join("b"),
        "panel.tsx",
        &panel.replace("v => !v", "true"),
    );
    let r = run(dir.path(), &["project", "a", "b"], 1);
    assert_eq!(r["coverage"]["different"], 2);
    assert_eq!(r["changed_files"], 1);
    assert_eq!(r["project"]["affected_routes"], json!(["app/page.js"]));
    assert_eq!(r["project"]["differences"][0]["scope"], "linked_jsx");
    let clicks = &r["files"][0]["linked_jsx"]["entries"][0]["counterexamples"][0]["clicks"];
    assert!(clicks.as_array().unwrap().len() >= 2);
}

#[test]
fn linked_views_compare_export_names_and_substitute_missing_and_child_props() {
    let dir = tempdir().unwrap();
    for (side, name) in [("a", "A"), ("b", "B")] {
        let root = dir.path().join(side);
        view_config(&root);
        write(
            &root,
            "title.tsx",
            r"export function Title({children,sub}){return <h1 title={sub}>{children}</h1>}",
        );
        write(
            &root,
            "app/page.tsx",
            &format!(
                r#"import {{Title}} from "../title";
            export default function {name}(p){{return <Title>{{p.label}}</Title>}}"#
            ),
        );
    }
    let r = run(dir.path(), &["project", "a", "b"], 0);
    assert_eq!(r["coverage"]["verified"], 2);
    let root = dir.path().join("b");
    write(
        &root,
        "app/page.tsx",
        r#"import {Title} from "../title";
        export default function B(p){return <Title sub={null}>{p.label}</Title>}"#,
    );
    let r = run(dir.path(), &["project", "a", "b"], 1);
    let witness = &r["files"][0]["linked_jsx"]["entries"][0]["counterexamples"][0];
    assert_eq!(witness["original"]["attributes"][0][1]["kind"], "undefined");
    assert_eq!(witness["candidate"]["attributes"][0][1]["kind"], "null");
    write(&root, "title.tsx", "export function Other(){return <h1/>}");
    let r = run(dir.path(), &["project", "a", "b"], 2);
    assert_eq!(r["coverage"]["verified"], 0);
}

#[test]
fn linked_view_never_ignores_module_or_component_effects() {
    for source in [
        "throw Error(); export function View(){return <p/>}",
        "export function View(){return <p/>} export const counter=0;",
        "export function View(){return <p/>} function helper(){}",
        "import './effect';export function View(){return <p/>}",
        "import {Missing} from 'missing';export function View(){return <p/>}",
        "import {useEffect} from 'react';export function View(){return <p/>}",
        "import {View as Self} from './view';export function View(){return <Self/>}",
        "export function View(p){return <p>{p.constructor}</p>}",
        "export function View(){return <p/>} export default 1;",
        "export function View(){return <p/>} export * from './other';",
        "export default () => <p/>",
        "export function View(){return <span>{window.x}</span>}",
        "'use server';export function View(){return <p/>}",
        "export function View(){return <span>@jsxImportSource</span>}",
    ] {
        let dir = tempdir().unwrap();
        let root = dir.path().join("a");
        view_config(&root);
        write(&root, "view.tsx", source);
        let r = run(dir.path(), &["project", "a", "a"], 2);
        assert_eq!(r["coverage"]["verified"], 0, "{source}");
        assert!(r["files"][0].get("linked_jsx").is_none());
    }
}

#[test]
fn conditional_stateful_descendants_and_ambiguous_jsx_resolution_fail_closed() {
    let dir = tempdir().unwrap();
    let root = dir.path().join("a");
    view_config(&root);
    write(
        &root,
        "app/page.tsx",
        "import {Item} from '../item';export default function Page({x}){return x ? <Item/> : null}",
    );
    write(
        &root,
        "item.tsx",
        "import {useState} from 'react';export function Item(){const [x,set]=useState(true);return <p>{x}</p>}",
    );
    let r = run(dir.path(), &["project", "a", "a"], 2);
    assert_eq!(r["coverage"]["verified"], 1);
    assert!(
        r["files"][0]["diagnostic"]
            .as_str()
            .unwrap()
            .contains("conditional stateful")
    );
    write(&root, "item.tsx", "export function Item(){return <p/>}");
    run(dir.path(), &["project", "a", "a"], 0);
    write(
        &root,
        "item/index.tsx",
        "export function Item(){return <p/>}",
    );
    let r = run(dir.path(), &["project", "a", "a"], 2);
    assert!(
        r["files"][0]["diagnostic"]
            .as_str()
            .unwrap()
            .contains("ambiguous")
    );
}

#[test]
fn linked_views_resolve_the_same_specifier_in_each_snapshot() {
    let dir = tempdir().unwrap();
    for (side, target) in [("a", "light"), ("b", "dark")] {
        let root = dir.path().join(side);
        let options = json!({"moduleResolution":"bundler","jsx":"react-jsx","paths":{"@/*":[format!("./{target}/*")]}});
        write(
            &root,
            "tsconfig.json",
            &json!({"compilerOptions":options}).to_string(),
        );
        write(
            &root,
            "app/page.tsx",
            "import Theme from '@/theme';export default function Page(){return <Theme/>}",
        );
        for name in ["light", "dark"] {
            write(
                &root,
                &format!("{name}/theme.tsx"),
                &format!("export default function Theme(){{return <b>{name}</b>}}"),
            );
        }
    }
    let r = run(dir.path(), &["project", "a", "b"], 1);
    assert_eq!(r["changed_files"], 1);
    assert_eq!(r["coverage"]["verified"], 2);
    assert_eq!(r["coverage"]["different"], 1);
    let page = &r["files"][0];
    assert_eq!(page["snapshots"][0], page["snapshots"][1]);
    let w = &page["linked_jsx"]["entries"][0]["counterexamples"][0];
    assert_eq!(w["original"]["children"][0]["payload"], "light");
    assert_eq!(w["candidate"]["children"][0]["payload"], "dark");
}

#[test]
fn linked_view_limits_apply_to_the_expanded_export() {
    let dir = tempdir().unwrap();
    let root = dir.path().join("a");
    view_config(&root);
    write(
        &root,
        "child.tsx",
        "import {useState} from 'react';export function Child(){const [x,set]=useState(false);return <button onClick={()=>set(!x)}>{x}</button>}",
    );
    for (instances, code) in [(4, 0), (5, 2)] {
        let children = "<Child/>".repeat(instances);
        write(
            &root,
            "app/page.tsx",
            &format!(
                "import {{Child}} from '../child';export default function Page(){{return <div>{children}</div>}}"
            ),
        );
        let r = run(dir.path(), &["project", "a", "a"], code);
        let page = &r["files"][0];
        if code == 0 {
            assert_eq!(
                page["linked_jsx"]["entries"][0]["ir"]["reachable_pairs"],
                16
            );
        } else {
            assert!(page.get("linked_jsx").is_none());
            assert!(
                page["diagnostic"]
                    .as_str()
                    .unwrap()
                    .contains("expanded component budget")
            );
            assert_eq!(page["jsx"]["status"], "SOLVER_VERIFIED");
            assert_eq!(page["status"], "UNSUPPORTED");
        }
    }
}

#[test]
fn redirected_jsx_runtime_cannot_receive_linked_credit() {
    let dir = tempdir().unwrap();
    for side in ["a", "b"] {
        let root = dir.path().join(side);
        view_config(&root);
        write(
            &root,
            "view.tsx",
            "export default function View(){return <b>ok</b>}",
        );
    }
    for setting in [
        json!({"paths":{"react/*":["./shim/*"]}}),
        json!({"jsxImportSource":"custom"}),
        json!({"jsx":"preserve"}),
        json!({"plugins":[{"name":"custom"}]}),
    ] {
        let mut options = json!({"moduleResolution":"bundler","jsx":"react-jsx"});
        options
            .as_object_mut()
            .unwrap()
            .extend(setting.as_object().unwrap().clone());
        write(
            dir.path(),
            "b/tsconfig.json",
            &json!({"compilerOptions":options}).to_string(),
        );
        let report = run(dir.path(), &["project", "a", "b"], 2);
        assert_eq!(report["files"][0]["jsx"]["status"], "SOLVER_VERIFIED");
        assert_eq!(report["coverage"]["verified"], 0);
        assert!(report["files"][0].get("linked_jsx").is_none());
    }
}

#[test]
fn changed_selectors_are_checked_inside_fixed_effectful_context() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let args = [
        "changes",
        "--against",
        "HEAD",
        "--root",
        "ui",
        "--format",
        "json",
    ];
    git(root, &["init", "-q"]);
    let source = r#"import {boot} from 'opaque'; boot();
function has(value: unknown){return typeof value === "string" && value.length > 0}
export default function route(r:string){return r==="H" || r==="GS" ? "S" : r}
export function App(){return <div>{route(boot())}</div>}"#;
    let rewritten = source
        .replace("value.length > 0", r#"value !== """#)
        .replace(
            r#"return r==="H" || r==="GS""#,
            r#"const hit=r==="H"; if(r==="GS") return "S"; return hit"#,
        );
    write(root, "ui/file.tsx", source);
    write(root, "ui/picture.svg", "<svg/>");
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "initial"]);
    assert_eq!(run(root, &args, 2)["status"], "INCONCLUSIVE");
    write(root, "ui/file.tsx", &rewritten);
    let pass = run(root, &args, 0);
    assert_eq!(
        pass["coverage"],
        json!({"files":2,"unchanged":1,"changed":1,"verified":1,"different":0,"unresolved":0})
    );
    assert_eq!(
        pass["changes"][0]["obligations"].as_array().unwrap().len(),
        2
    );
    write(root, "ui/file.tsx", &rewritten.replace('H', "X"));
    let failure = run(root, &args, 1);
    assert_eq!(
        failure["changes"][0]["obligations"][1]["status"],
        "NOT_EQUIVALENT"
    );
    write(root, "ui/extra.css", "");
    assert_eq!(run(root, &args, 2)["coverage"]["unresolved"], 1);
    write(root, "ui/picture.svg", "changed");
    assert_eq!(run(root, &args, 2)["coverage"]["unresolved"], 2);
}

#[test]
fn universal_selector_counterexamples_preserve_runtime_distinctions() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    for (a, b) in [
        ("x", "x===0 ? 0 : x"),
        ("x", "x===y?x:y"),
        ("x ?? false", "x || false"),
        ("typeof x==='string' && x.length>0", "!!x"),
        ("typeof x==='string'?false:!!x", "false"),
        ("x && y", "y && x"),
        ("x==='parity-1'?true:x", "x==='parity-1'?true:y"),
        ("x===false ? true : x", "x"),
        ("x === null", "!x"),
        ("__proto__", "'test'"),
        ("x==='😀'", "x==='😁'"),
    ] {
        for (path, value) in [("a/file.ts", a), ("b/file.ts", b)] {
            write(
                root,
                path,
                &format!("function f(x:string,y:string,__proto__:string){{return {value}}}"),
            );
        }
        let result = run(root, &["changes", "a", "b"], 1);
        let witness = &result["changes"][0]["obligations"][0]["counterexamples"][0];
        assert_ne!(witness["original"], witness["candidate"]);
        assert_eq!(witness["inputs"].as_array().unwrap().len(), 3);
        if b == "x===0 ? 0 : x" {
            assert_eq!(witness["inputs"][0]["payload"], "8000000000000000");
        }
    }
}

#[test]
fn unpaired_or_effectful_changes_never_verify() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let args = ["changes", "a", "b"];
    let original = "export function f(x,y){return x}";
    write(root, "a/file.js", original);
    for bad in [
        "export function f(y,x){return x}",
        "export function f(x,y){return x} run()",
        "export function g(x,y){return x}",
        "export function f(x,y){return",
        "export function f(x,y){return typeof x==='string' && y.length>0}",
        "export function f(x,y){return x.length>0 && typeof x==='string'}",
        "export function f(x,y){const z=z;return x}",
        "export function f(x,y){return false && y() || x}",
        "export function f(x,y){return globalThis.x}",
        "export function f(x,y){return x==null?null:x}",
        "export function f(x,y){'use server';return x}",
        "export function f(x,y){return x/*directive*/}",
        "export function f(x,y){return x===y.value?x:y}",
        "export function f(x,y){return this}",
        "export function f(x,y){return arguments[0]}",
        "export function f(x,y){return x ?? null} ",
    ] {
        write(root, "b/file.js", bad);
        assert_eq!(run(root, &args, 2)["status"], "UNSUPPORTED", "{bad}");
    }
    fs::rename(root.join("b/file.js"), root.join("b/file.ts")).unwrap();
    write(root, "b/file.ts", original);
    assert_eq!(run(root, &args, 2)["status"], "UNSUPPORTED");
}

#[test]
fn jsx_decision_keeps_opaque_effects_branches_and_binding_identity_fixed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let args = ["changes", "a", "b"];
    let source = r#"import {start} from "external";
start();
export function Card({active:a,playing:b}: Props){
  const label=start();
  return <button disabled={a && !b} onClick={()=>start(label)}>
    {a && b ? <Pause /> : <Play />}
  </button>
}"#;
    write(root, "a/view.tsx", source);
    let rewrite = source
        .replace("a && b", "b && a")
        .replace("a && !b", "a && (!b)");
    write(root, "b/view.tsx", &rewrite);
    let pass = run(root, &args, 0);
    assert_eq!(pass["semantic_model"], "selector-jsx-v4");
    let entries = &pass["changes"][0]["obligations"];
    assert_eq!(entries[0]["kind"], "jsx_value");
    assert_eq!(entries[1]["kind"], "jsx_condition");
    assert_eq!(entries[1]["parameters"], json!(["a", "b"]));
    for (bad, kind) in [
        (source.replace("a && b", "a || b"), "jsx_condition"),
        (source.replace("a && !b", "!!a && !b"), "jsx_value"),
    ] {
        write(root, "b/view.tsx", &bad);
        let report = run(root, &args, 1);
        let entry = &report["changes"][0]["obligations"][0];
        assert_eq!(entry["kind"], kind);
        if kind == "jsx_condition" {
            let values = entry["counterexamples"][0]["inputs"].as_array().unwrap();
            assert!(values.iter().all(|value| value["kind"] == "boolean"));
            assert_ne!(values[0], values[1]);
        }
        assert_ne!(
            entry["counterexamples"][0]["original"],
            entry["counterexamples"][0]["candidate"]
        );
    }
    for bad in [
        rewrite.replace("Pause", "Other"),
        rewrite.replace("start(label)", "start()"),
        rewrite.replace("b && a", "b && a.value"),
        rewrite.replace("b && a", "b && label.value"),
        rewrite.replace("b && a", "b && global"),
        rewrite.replace("b && a", "b && start()"),
        rewrite.replace("b && a", "b && /*x*/ a"),
        rewrite.replace("active:a", "active:c"),
        rewrite.replace("b && a", "b && a ? <Other/> : b"),
    ] {
        write(root, "b/view.tsx", &bad);
        assert_eq!(run(root, &args, 2)["status"], "UNSUPPORTED");
    }
}

#[test]
fn jsx_sites_cannot_read_shadowed_or_uninitialized_bindings() {
    let dir = tempdir().unwrap();
    for source in [
        "function F(a){return function g(a){return <b>{a}</b>}}",
        "function F(a){ {return <b>{a}</b>;let a} }",
        "function F(){return <b>{a}</b>}",
        "function F(a){return <b>{a.length}</b>}",
        "function F(a){return <b>{a?.length}</b>}",
        "function F(a){return <b>{a()}</b>}",
    ] {
        write(dir.path(), "a/file.jsx", source);
        write(dir.path(), "b/file.jsx", &source.replace("{a", "{!!a"));
        assert_eq!(
            run(dir.path(), &["changes", "a", "b"], 2)["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn jsx_bindings_track_completed_declarations_and_current_values() {
    let dir = tempdir().unwrap();
    let original = r"export function Card({state:{active=true}},...args){
const [ready] = useState();
let {value: label} = read(args);
label = refresh(label);
return <button title={label ?? 'none'}>{active && ready ? label : fallback()}</button>
}";
    let rewrite = original
        .replace("active && ready", "ready && active")
        .replace("label ?? 'none'", "(label ?? 'none')");
    let root = dir.path();
    write(root, "before/Card.tsx", original);
    write(root, "after/Card.tsx", &rewrite);
    let args = ["changes", "before", "after"];
    let report = run(root, &args, 0);
    let entries = report["changes"][0]["obligations"].as_array().unwrap();
    assert_eq!(entries.len(), 2);
    for (i, text) in [original, &rewrite].iter().enumerate() {
        let binding = &entries[0]["site_bindings"][i]["label"];
        assert_eq!(binding["kind"], "let");
        let start = usize::try_from(binding["start_byte"].as_u64().unwrap()).unwrap();
        let end = usize::try_from(binding["end_byte"].as_u64().unwrap()).unwrap();
        assert_eq!(&text[start..end], "label");
        assert_eq!(
            binding["initialized_by_byte"],
            text.find("\nlabel =").unwrap()
        );
        let guard = &entries[1]["site_bindings"][i];
        assert_eq!(guard["ready"]["kind"], "const");
        assert_eq!(guard["active"]["kind"], "parameter");
    }
    write(
        root,
        "after/Card.tsx",
        &rewrite.replace("ready && active", "ready || active"),
    );
    let different = run(root, &args, 1);
    assert_eq!(
        different["changes"][0]["obligations"][1]["parameters"],
        json!(["active", "ready"])
    );
}

#[test]
fn jsx_locals_must_dominate_the_site_even_under_hoisting_and_reentry() {
    let dir = tempdir().unwrap();
    for source in [
        "function F(){const x=<b>{x}</b>; return x}",
        "function F(){const render=()=> <b>{x}</b>;return render();const x=1}",
        "function F(){const v=render();const x=1;function render(){return <b>{x}</b>}return v}",
        "function F(){const v=render();const x=1;function render(){return ()=> <b>{x}</b>}return v}",
        "function F(){const [x=read(<b>{x}</b>)] = init();return x}",
        "function F(){const x=1; {return <b>{x}</b>; const x=2}}",
        "function F(){let x;return <b>{x}</b>}",
        "function F(){const x=1;return <b>{x.get()}</b>}",
        "function F(){const x=1;return <b>{x.name}</b>}",
    ] {
        write(dir.path(), "a/file.jsx", source);
        write(
            dir.path(),
            "b/file.jsx",
            &source.replace("<b>{x", "<b>{(x").replace("}</b>", ")}</b>"),
        );
        assert_eq!(
            run(dir.path(), &["changes", "a", "b"], 2)["status"],
            "UNSUPPORTED",
            "{source}"
        );
    }
}

#[test]
fn repeated_queries_share_only_unsat_answers_in_one_run() {
    let dir = tempdir().unwrap();
    for (name, old, new) in [("a", "x", "x"), ("b", "y", "y"), ("c", "z", "z")] {
        let input = format!("function F({old}){{return <b>{{{old}?1:2}}</b>}}");
        write(dir.path(), &format!("before/{name}.jsx"), &input);
        write(
            dir.path(),
            &format!("after/{name}.jsx"),
            &input.replace(&format!("{old}?"), &format!("!!{new}?")),
        );
    }
    let args = ["changes", "before", "after"];
    let run1 = run(dir.path(), &args, 0);
    assert_eq!(run1["resource_usage"]["solver_invocations"], 1);
    assert_eq!(run1["resource_usage"]["queries_reused"], 2);
    for (index, name) in ["y", "z"].iter().enumerate() {
        let file = if index == 0 { "b" } else { "c" };
        write(
            dir.path(),
            &format!("after/{file}.jsx"),
            &format!("function F({name}){{return <b>{{!{name}?1:2}}</b>}}"),
        );
    }
    let run2 = run(dir.path(), &args, 1);
    assert_eq!(run2["resource_usage"]["solver_invocations"], 3);
    assert_eq!(run2["resource_usage"]["queries_reused"], 0);
    assert_eq!(run2["coverage"]["different"], 2);
}

#[test]
fn opaque_conditions_retain_the_exact_operand_and_every_surrounding_byte() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let original = r#"import {next} from "external";
export const Card=()=> <b>{next().active ? <i>{user?.ok ? "yes":"no"}</i> : load()}</b>"#;
    let rewrite = original
        .replace("next().active", "!!(next().active)")
        .replace("user?.ok", "!!user?.ok");
    write(root, "a/file.tsx", original);
    write(root, "b/file.tsx", &rewrite);
    for (args, negations) in [
        (["changes", "a", "b"], json!([0, 2])),
        (["changes", "b", "a"], json!([2, 0])),
    ] {
        let report = run(root, &args, 0);
        let entries = report["changes"][0]["obligations"].as_array().unwrap();
        assert_eq!(entries.len(), 2);
        assert_eq!(report["resource_usage"]["solver_invocations"], 1);
        for entry in entries {
            assert_eq!(entry["kind"], "jsx_guard");
            assert_eq!(entry["preserved_test"]["negations"], negations);
            assert!(entry["site_bindings"].is_null());
        }
    }
    for bad in [
        rewrite.replace("next().active", "next().other"),
        rewrite.replace("next().active", "next().active && next().active"),
        rewrite.replace("!!(", "!("),
        rewrite.replace("!!(", "!!(/*x*/"),
        rewrite.replace("load()", "skip()"),
        rewrite.replace("user?.ok", "user.ok"),
        rewrite.replace("!!user", "!user"),
        rewrite.replace("from \"external\"", "from \"another\""),
    ] {
        write(root, "b/file.tsx", &bad);
        assert_eq!(
            run(root, &["changes", "a", "b"], 2)["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn preserving_truthiness_does_not_preserve_a_jsx_value() {
    let dir = tempdir().unwrap();
    for source in [
        "const View=()=> <a data-v={read()}/>",
        "const View=()=> <a>{read()}</a>",
        "const View=()=> <a>{read() && render()}</a>",
    ] {
        write(dir.path(), "a/file.jsx", source);
        write(
            dir.path(),
            "b/file.jsx",
            &source.replace("read()", "!!(read())"),
        );
        assert_eq!(
            run(dir.path(), &["changes", "a", "b"], 2)["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn strict_equality_preserves_aliases_but_not_nan_or_the_sign_of_zero() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let compare = |a: &str, b: &str, exit| {
        for (path, value) in [("a/file.js", a), ("b/file.js", b)] {
            write(
                root,
                path,
                &format!("function choose(x,y){{return {value}}}"),
            );
        }
        run(root, &["changes", "a", "b"], exit)
    };
    for (a, b) in [
        ("x===y", "!(y!==x)"),
        ("x===x", "!(x!==x)"),
        ("(x??y)===y", "y===(x??y)"),
        ("x===0 && y===0 && x===y", "x===0 && y===0"),
        ("(x||y)!==(y??x)", "!((y??x)===(x||y))"),
    ] {
        assert_eq!(compare(a, b, 0)["semantic_model"], "selector-js-v2");
    }
    let nan = compare("x===x", "true", 1);
    assert_eq!(
        nan["changes"][0]["obligations"][0]["counterexamples"][0]["inputs"][0]["payload"],
        "7ff8000000000000"
    );
    let zeros = compare("x===y ? x : y", "y", 1);
    let inputs = zeros["changes"][0]["obligations"][0]["counterexamples"][0]["inputs"]
        .as_array()
        .unwrap();
    let mut bits: Vec<_> = inputs
        .iter()
        .map(|v| v["payload"].as_str().unwrap())
        .collect();
    bits.sort_unstable();
    assert_eq!(bits, ["0000000000000000", "8000000000000000"]);
}

#[test]
fn nested_jsx_sites_are_disjoint_and_keep_the_entire_wrapper_fixed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let original = r#"export function List({current, active, ready}){
  const target = read();
  return <section>{active && ready ?
    <ul>{rows.map(row => <li data-id={current ?? target}>
      {current === target ? <On /> : <Off />}
    </li>)}</ul> : <i>{current && ready ? "ok" : "wait"}</i>}
  </section>
}"#;
    let rewrite = original
        .replace("active && ready", "ready && active")
        .replace("current ?? target", "(current ?? target)")
        .replace("current === target", "target === current")
        .replace("current && ready", "ready && current");
    write(root, "a/view.tsx", original);
    let compare = |candidate: &str, code| {
        write(root, "b/view.tsx", candidate);
        run(root, &["changes", "a", "b"], code)
    };
    let report = compare(&rewrite, 0);
    let sites = report["changes"][0]["obligations"].as_array().unwrap();
    assert_eq!(sites.len(), 4);
    for (i, source) in [original, rewrite.as_str()].iter().enumerate() {
        let mut end = 0;
        for site in sites {
            let span = &site["ir"]["declarations"][i];
            let start = usize::try_from(span["start_byte"].as_u64().unwrap()).unwrap();
            assert!(start >= end);
            end = usize::try_from(span["end_byte"].as_u64().unwrap()).unwrap();
            assert!(start < end && end <= source.len());
        }
    }
    let mutation = compare(
        &rewrite.replace("target === current", "target !== current"),
        1,
    );
    assert_eq!(
        mutation["changes"][0]["obligations"][2]["status"],
        "NOT_EQUIVALENT"
    );
    for bad in [
        rewrite.replace("rows.map", "items.map"),
        rewrite.replace("rows.map", "rows.filter"),
        rewrite.replace("row =>", "current =>"),
        rewrite.replace("target === current", "row.id === target"),
        rewrite.replace("target === current", "target === current.id"),
        rewrite.replace("target === current", "target === current()"),
        rewrite.replace("<On />", "<Off />"),
        rewrite.replace("read()", "skip()"),
        rewrite.replace("<li ", "<li extra={active} "),
    ] {
        assert_eq!(compare(&bad, 2)["status"], "UNSUPPORTED", "{bad}");
    }
}

#[test]
fn callbacks_require_initialized_bindings_from_each_enclosing_invocation() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let args = ["changes", "a", "b"];
    let original = r#"function Menu({selected}) {
  return <ul>{rows.map(function render({id}, i) {
    const link = getLink(id);
    return <li>{actions.map(action => <a current={link === selected ? "page" : undefined}>
      {action === i ? <Tick/> : null}
    </a>)}</li>
  })}</ul>
}"#;
    let rewrite = original
        .replace("link === selected", "selected === link")
        .replace("action === i", "i === action");
    write(root, "a/view.tsx", original);
    write(root, "b/view.tsx", &rewrite);
    let report = run(root, &args, 0);
    let sites = report["changes"][0]["obligations"].as_array().unwrap();
    assert_eq!(sites.len(), 2);
    assert_eq!(sites[0]["site_bindings"][0]["link"]["kind"], "const");
    assert_eq!(sites[0]["parameters"], json!(["link", "selected"]));
    assert_eq!(sites[1]["parameters"], json!(["action", "i"]));
    for source in [
        "function F(){return <a>{xs.map((x=<b>{x}</b>)=>x)}</a>}",
        "function F(){return <a>{xs.map(function g(x=<b>{x}</b>){return x})}</a>}",
        "function F(){return <a>{xs.map(()=>{const x=<b>{x}</b>;return x})}</a>}",
        "function F(){return <a>{xs.map(()=>{const y=f();const x=1;function f(){return <b>{x}</b>}return y})}</a>}",
        "function F(){return <a>{xs.map(x=>x)}{xs.map(y=><b>{x}</b>)}</a>}",
        "function F(x){return <a>{xs.map(x=><b>{x}</b>)}</a>}",
        "function F(){return <a>{xs.map(y=>{return <b>{x}</b>;let x=1;})}</a>}",
    ] {
        write(root, "a/view.tsx", source);
        write(root, "b/view.tsx", &source.replace("<b>{x}", "<b>{(x)}"));
        assert_eq!(run(root, &args, 2)["status"], "UNSUPPORTED", "{source}");
    }
}

#[test]
fn global_undefined_must_be_distinguished_from_bound_reads_and_tdz() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    for (source, replacement, code) in [
        (
            "function F(x){return <b>{x === undefined ? 1 : 0}</b>}",
            "undefined === x",
            0,
        ),
        (
            "function F(x){return <b>{x === undefined ? 1 : 0}</b>}",
            "x === null",
            1,
        ),
        (
            "function F(undefined){return <b>{undefined === undefined ? 1 : 0}</b>}",
            "true",
            1,
        ),
        (
            "function F(){return <b>{undefined === undefined ? 1 : 0}</b>;const undefined=1}",
            "true",
            2,
        ),
        ("function F(){return undefined === undefined}", "true", 0),
        (
            "function F(undefined){return undefined === undefined}",
            "true",
            1,
        ),
        (
            "import {undefined} from 'x';function F(){return undefined === undefined}",
            "true",
            2,
        ),
    ] {
        write(root, "a/view.jsx", source);
        let test = if source.contains("x === undefined") {
            "x === undefined"
        } else {
            "undefined === undefined"
        };
        write(root, "b/view.jsx", &source.replace(test, replacement));
        run(root, &["changes", "a", "b"], code);
    }
}

fn compare_condition(before: &str, after: &str, code: i32) -> Value {
    let dir = tempdir().unwrap();
    for (path, source) in [("a/view.tsx", before), ("b/view.tsx", after)] {
        write(
            dir.path(),
            path,
            &format!(
                "function View(user,enabled,read,$completion){{return <p>{{{source} ? <Yes/> : <No/>}}</p>}}"
            ),
        );
    }
    run(dir.path(), &["changes", "a", "b"], code)
}

#[test]
fn unchanged_effects_can_feed_equivalent_closed_decisions() {
    for (a, b) in [
        ("user.role === 'admin'", "'admin' === user.role"),
        ("user?.profile?.active", "user?.profile?.active ?? false"),
        ("user.get() !== null", "!(user.get() === null)"),
        ("request(user.id)", "request(user.id) || false"),
        ("load().items[select()]", "load().items[select()] && true"),
        ("$completion.ready", "($completion.ready ? true : false)"),
        ("user[read()] === undefined", "undefined === user[read()]"),
    ] {
        let report = compare_condition(a, b, 0);
        let entry = &report["changes"][0]["obligations"][0];
        assert_eq!(entry["kind"], "jsx_effect_condition");
        assert_eq!(entry["parameters"], json!(["$completion"]));
        let proof = &entry["preserved_operation"];
        assert_eq!(proof["operand_ranges"].as_array().unwrap().len(), 2);
        assert_eq!(entry["status"], "SOLVER_VERIFIED");
    }
}

#[test]
fn receiver_witness_replays_a_single_getter_or_call_including_optional_paths() {
    for (test, path, invoke) in [
        ("user.role === 'admin'", json!(["role"]), false),
        ("user?.profile?.active", json!(["profile", "active"]), false),
        (
            "user.__proto__.constructor",
            json!(["__proto__", "constructor"]),
            false,
        ),
        ("read()", json!([]), true),
        ("user.api.load?.()", json!(["api", "load"]), true),
    ] {
        let report = compare_condition(test, &format!("!({test})"), 1);
        let entry = &report["changes"][0]["obligations"][0];
        let receiver = &entry["preserved_operation"]["receiver"];
        assert_eq!(receiver["path"], path);
        assert_eq!(receiver["invoke"], invoke);
        assert_eq!(
            entry["site_bindings"][0][receiver["binding"].as_str().unwrap()]["kind"],
            "parameter"
        );
        let model = &entry["counterexamples"][0];
        assert_ne!(model["original"], model["candidate"]);
        assert!(
            model["replay"]
                .as_str()
                .unwrap()
                .contains("synthetic receiver")
        );
    }
    let report = compare_condition("user.value === 0", "false || user.value === 0", 2);
    assert_eq!(report["status"], "UNSUPPORTED");
    let report = compare_condition("user.value === 0", "user.value === 1", 1);
    let model = &report["changes"][0]["obligations"][0]["counterexamples"][0];
    assert_eq!(model["inputs"][0]["kind"], "number");
}

#[test]
fn arbitrary_call_results_are_insufficient_evidence_of_a_difference() {
    for test in [
        "hasText(user)",
        "Math.random()",
        "read(enabled)",
        "user[read()]",
        "global.value",
        "(()=>true)()",
    ] {
        let report = compare_condition(test, &format!("!({test})"), 2);
        let entry = &report["changes"][0]["obligations"][0];
        assert_eq!(entry["status"], "INCONCLUSIVE");
        assert_eq!(entry["counterexamples"], json!([]));
        assert!(entry["preserved_operation"]["receiver"].is_null());
        let hint = &entry["continuation_difference"];
        assert_ne!(hint["original"], hint["candidate"]);
    }
}

#[test]
fn short_circuit_rewrites_preserve_order_and_decisions() {
    for (a, b) in [
        ("enabled && user.ok", "(enabled ? user.ok : false)"),
        ("user?.ok && read()", "!(!user?.ok || !read())"),
        (
            "user.a && user.b || read()",
            "(user.a && user.b ? true : read())",
        ),
        ("enabled || foo(user)", "!(!enabled && !foo(user))"),
        (
            "!enabled || user.count > 4",
            "(enabled ? user.count > 4 : true)",
        ),
    ] {
        let report = compare_condition(a, b, 0);
        assert_eq!(report["semantic_model"], "selector-jsx-v7");
        let entry = &report["changes"][0]["obligations"][0];
        assert_eq!(entry["kind"], "jsx_path_condition");
        assert_eq!(entry["status"], "SOLVER_VERIFIED");
        assert_eq!(entry["counterexamples"], json!([]));
    }
}

#[test]
fn short_circuit_replay_distinguishes_decisions_and_effects() {
    for (a, b) in [
        ("enabled && user.ok", "enabled && !user.ok"),
        ("user && user.ok", "user && !user.ok"),
        ("enabled && foo(user)", "!(enabled && foo(user))"),
        ("enabled && user?.load?.()", "enabled && !user?.load?.()"),
        (
            "user.role === 'admin' && enabled",
            "!(user.role === 'admin' && enabled)",
        ),
    ] {
        let report = compare_condition(a, b, 1);
        let model = &report["changes"][0]["obligations"][0]["counterexamples"][0];
        assert_ne!(model["original"], model["candidate"]);
        assert_eq!(model["effects"][0], model["effects"][1]);
    }
    for operand in ["user.ok", "read()", "user.api.load()"] {
        let report = compare_condition(
            &format!("enabled && {operand} && false"),
            &format!("(enabled || {operand}) && false"),
            1,
        );
        let model = &report["changes"][0]["obligations"][0]["counterexamples"][0];
        assert_eq!(model["original"], model["candidate"]);
        assert_ne!(model["effects"][0], model["effects"][1]);
        assert_ne!(model["visited"][0], model["visited"][1]);
    }
}

#[test]
fn abstract_paths_do_not_invent_concrete_behavior() {
    for (a, b) in [
        ("enabled && foo(user)", "enabled && !foo(user)"),
        ("enabled && user[read()]", "enabled && !user[read()]"),
        ("user.a && user.b", "user.a && !user.b"),
        ("user.ok && user.ok", "user.ok && (user.ok || true)"),
        (
            "user.ok && enabled && false",
            "(user.ok || enabled) && false",
        ),
    ] {
        let report = compare_condition(a, b, 2);
        let entry = &report["changes"][0]["obligations"][0];
        assert_eq!(entry["status"], "INCONCLUSIVE");
        assert!(entry["path_difference"].is_object());
        assert_eq!(entry["counterexamples"], json!([]));
    }
}

#[test]
fn guard_operations_cannot_be_skipped_repeated_or_substituted() {
    for (a, b) in [
        ("user.ok", "user?.ok"),
        ("user.ok", "user.ok && user.ok"),
        ("user.ok", "enabled && user.ok"),
        ("user.ok", "user.ok || enabled"),
        ("user.ok", "user.ok === $completion"),
        ("user.ok", "false && user.ok"),
        ("user.ok", "user[read()]"),
        ("user.ok", "user.other"),
        ("user.ok", "true"),
        ("read()", "read() && read()"),
        ("read()", "read.call(null)"),
        ("read()", "read(1)"),
        ("read()", "user.read()"),
        ("read()", "enabled ? read() : read()"),
        ("user.ok === enabled", "enabled === user.ok"),
        ("user.ok === read()", "read() === user.ok"),
        ("enabled && user.ok", "enabled && user?.ok"),
        (
            "enabled && user.ok",
            "enabled && (/* instrument */ user.ok)",
        ),
        ("enabled && user.ok", "enabled && user.ok && read()"),
        (
            "read() && read() && read() && read() && read() && read() && read() && read() && read()",
            "!(read() && read() && read() && read() && read() && read() && read() && read() && read())",
        ),
        ("read() && user.ok", "user.ok && read()"),
        ("read()", "/* special */ (read() || false)"),
    ] {
        assert_eq!(
            compare_condition(a, b, 2)["status"],
            "UNSUPPORTED",
            "{a} vs {b}"
        );
    }
}

fn predicate_case(root: &Path, provider: &str, caller: &str, tests: [&str; 2]) {
    for (side, test) in ["a", "b"].into_iter().zip(tests) {
        write(&root.join(side), "lib/p.ts", provider);
        write(&root.join(side), "view.tsx", &caller.replace("TEST", test));
    }
}

const VIEW: &str =
    "import {ok as check} from './lib/p';export function View(value){return <b>{TEST ? 1 : 2}</b>}";
const PREDICATE: &str = "export function ok(x: unknown){const s=typeof x==='string'; if(!s)return false; return x!=='';}";

#[test]
fn links_imports_by_binding_and_snapshot() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    predicate_case(
        root,
        PREDICATE,
        VIEW,
        ["check(value)", "typeof value === 'string' && value!==''"],
    );
    let args = &["changes", "a", "b"];
    let r = run(root, args, 0);
    let entry = &r["changes"][0]["obligations"][0];
    assert_eq!(r["semantic_model"], "selector-jsx-v5");
    assert_eq!(entry["parameters"], json!(["value"]));
    assert_eq!(entry["linked_helpers"][0]["provider"], "lib/p.ts");
    assert_eq!(entry["linked_helpers"][0]["export"], "ok");
    assert!(entry["linked_helpers"][1].is_null());
    predicate_case(
        root,
        PREDICATE,
        VIEW,
        ["check(value)", "check(value) === true"],
    );
    let pass = run(root, args, 0);
    write(root, "b/lib/p.ts", &PREDICATE.replace("x!==''", "true"));
    let r = run(root, args, 1);
    let changed = &r["changes"][1]["obligations"][0];
    assert_eq!(changed["status"], "NOT_EQUIVALENT");
    assert_eq!(
        changed["counterexamples"][0]["inputs"],
        json!([{"kind":"string","payload":""}])
    );
    assert_ne!(
        changed["query_sha256"],
        pass["changes"][0]["obligations"][0]["query_sha256"]
    );
    let helpers = changed["linked_helpers"].as_array().unwrap();
    assert_ne!(helpers[0]["provider_sha256"], helpers[1]["provider_sha256"]);
}

#[test]
fn linked_call_preserves_a_single_argument_evaluation() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let args = &["changes", "a", "b"];
    let before = "check(value?.title)";
    predicate_case(
        root,
        PREDICATE,
        VIEW,
        [before, "check(value?.title) === true"],
    );
    let r = run(root, args, 0);
    let entry = &r["changes"][0]["obligations"][0];
    assert_eq!(entry["kind"], "jsx_effect_condition");
    assert_eq!(
        entry["preserved_operation"]["receiver"]["path"],
        json!(["title"])
    );
    for after in [
        "check(value.title)",
        "check(value?.title) && check(value?.title)",
        "typeof value?.title==='string' && value?.title!==''",
    ] {
        predicate_case(root, PREDICATE, VIEW, [before, after]);
        run(root, args, 2);
    }
    predicate_case(root, PREDICATE, VIEW, [before, "!check(value?.title)"]);
    let r = run(root, args, 1);
    assert_eq!(
        r["changes"][0]["obligations"][0]["parameters"],
        json!(["$completion"])
    );
}

#[test]
fn rejects_unresolved_or_unstable_predicates() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let args = &["changes", "a", "b"];
    let tests = ["check(value)", "typeof value === 'string' && value!==''"];
    for caller in [
        VIEW.replace("View(value)", "View(value,check)"),
        VIEW.replace("import {", "import type {"),
        VIEW.replace("./lib/p", "external"),
        VIEW.replace("./lib/p", "./lib/p/."),
        VIEW.replace("{ok as", "{type ok as"),
    ] {
        predicate_case(root, PREDICATE, &caller, tests);
        run(root, args, 2);
    }
    for other in [
        "function rewrite(){ok=x=>true}",
        "function change(){eval('ok=()=>false')}",
        "sideEffect()",
        "export {other} from './other'",
    ] {
        predicate_case(root, &format!("{PREDICATE}\n{other}"), VIEW, tests);
        run(root, args, 2);
    }
    for source in [
        "export async function ok(x){return true}",
        "export function ok(x=1){return true}",
        "export function ok(x,y){return true}",
        "export function ok(x){return x.title}",
        "export function ok(x){return unknown(x)}",
    ] {
        predicate_case(root, source, VIEW, tests);
        run(root, args, 2);
    }
    predicate_case(root, PREDICATE, VIEW, ["check(value,1)", tests[1]]);
    run(root, args, 2);
    for file in [
        "p/index.ts",
        "p/index.mts",
        "p.json",
        "p",
        "p.mjs",
        "p/package.json",
    ] {
        let sub = tempdir().unwrap();
        predicate_case(sub.path(), PREDICATE, VIEW, tests);
        for side in ["a", "b"] {
            write(&sub.path().join(side).join("lib"), file, "{}");
        }
        run(sub.path(), args, 2);
    }
}

#[test]
fn numeric_order_preserves_a_single_conversion_across_operand_swaps() {
    for (a, b) in [
        ("user.length > 0", "0 < user.length"),
        ("user?.size <= 1", "1 >= user?.size"),
        ("read() >= 4294967295", "4294967295 <= read()"),
        ("user[read()] < 1", "1 > user[read()]"),
        ("!(user > 12)", "(12 < user) === false"),
        ("$completion >= 0", "($completion >= 0) || false"),
        ("query(user) > 0", "(0 < query(user)) ?? false"),
    ] {
        let r = compare_condition(a, b, 0);
        let entry = &r["changes"][0]["obligations"][0];
        assert_eq!(r["semantic_model"], "selector-jsx-v6");
        assert_eq!(entry["kind"], "jsx_order_condition");
        assert_eq!(entry["ir"]["numeric_order"].as_array().unwrap().len(), 2);
        assert_eq!(entry["status"], "SOLVER_VERIFIED");
    }
}

#[test]
fn numeric_order_replays_unordered_fractional_and_boundary_inputs() {
    for (a, b, value) in [
        ("user.length > 0", "!(user.length <= 0)", f64::NAN),
        ("user.length > 1", "0 < user.length", 1.0),
        ("user > 0", "user >= 1", 0.5),
        ("user?.size <= 1", "user?.size < 1", 1.0),
        ("0 <= read()", "read() > 0", 0.0),
        ("4294967295 > user", "user <= 4294967295", 4_294_967_295.0),
        ("4294967294 < user", "user >= 4294967295", 4_294_967_294.5),
        ("!(user < 3)", "user >= 3", f64::NAN),
        ("user >= 2", "user > 1", 1.5),
    ] {
        let r = compare_condition(a, b, 1);
        let entry = &r["changes"][0]["obligations"][0];
        let witness = &entry["counterexamples"][0];
        assert_eq!(
            witness["inputs"],
            json!([{"kind":"number","payload":format!("{:016x}",value.to_bits())}])
        );
        assert_ne!(witness["original"], witness["candidate"]);
    }
    let r = compare_condition("query(user) > 0", "query(user) >= 0", 2);
    let entry = &r["changes"][0]["obligations"][0];
    assert_eq!(entry["status"], "INCONCLUSIVE");
    assert_eq!(entry["counterexamples"], json!([]));
    assert_eq!(
        entry["continuation_difference"]["completion"]["payload"],
        "0000000000000000"
    );
}

#[test]
fn numeric_order_rejects_conditional_repeated_or_different_conversions() {
    for (a, b) in [
        ("user.length > 0", "user.length"),
        ("user.length > 0", "user.length !== 0"),
        ("user.length > 0", "user?.length > 0"),
        ("user.length > 0", "user.length > 0 && user.length > 0"),
        ("user.length > 0", "enabled && user.length > 0"),
        ("user > 0", "user > 0 || enabled"),
        ("user > 0", "enabled > 0"),
        ("user > 0", "user > '0'"),
        ("user > 0", "user > 0n"),
        ("user > 0", "user > 0.5"),
        ("user > 0", "user > 4294967296"),
        ("user > 0", "user > -0"),
        ("user > enabled", "enabled < user"),
        ("user > read()", "read() < user"),
        ("read() > 0", "read.call(null) > 0"),
        ("user > 0", "user === 0"),
        ("user > 0", "true"),
    ] {
        let r = compare_condition(a, b, 2);
        assert_eq!(r["status"], "UNSUPPORTED", "{a} vs {b}");
    }
}

fn module_threshold(source: &str, tests: [&str; 2], code: i32) -> Value {
    let dir = tempdir().unwrap();
    for (path, test) in ["a/view.tsx", "b/view.tsx"].into_iter().zip(tests) {
        write(dir.path(), path, &source.replace("TEST", test));
    }
    run(dir.path(), &["changes", "a", "b"], code)
}

#[test]
fn module_thresholds_keep_the_exact_binding_and_read_position() {
    for (declaration, test) in [
        ("const limit = 500;", "obj.length > limit"),
        ("export const limit: number = 0;", "limit <= obj?.count"),
        ("const x=1, limit=4294967295;", "obj() < limit"),
        ("const limit = 7;", "limit >= obj"),
    ] {
        let source =
            format!("export function View(obj){{return <b>{{TEST ? 1 : 2}}</b>}}{declaration}");
        let next = format!("({test}) === true");
        let report = module_threshold(&source, [test, &next], 0);
        let entry = &report["changes"][0]["obligations"][0];
        assert_eq!(report["semantic_model"], "selector-jsx-v8");
        assert_eq!(entry["kind"], "jsx_module_order_condition");
        for (i, expression) in [test, next.as_str()].into_iter().enumerate() {
            let text = source.replace("TEST", expression);
            let order = &entry["ir"]["numeric_order"][i];
            let read = &order["module_read"];
            assert_eq!(read["name"], "limit");
            for key in ["declaration", "reference", "initializer"] {
                let start = read[key][0].as_u64().unwrap();
                let end = read[key][1].as_u64().unwrap();
                let actual = &text[usize::try_from(start).unwrap()..usize::try_from(end).unwrap()];
                if key == "initializer" {
                    assert_eq!(actual, order["threshold"].to_string());
                } else {
                    assert_eq!(actual, "limit");
                }
            }
        }
    }
}

#[test]
fn module_thresholds_reject_reordered_removed_or_ambiguous_reads() {
    let view = "const limit=1, other=1; export function View(obj){return <b>{TEST ? 1 : 2}</b>}";
    for next in [
        "limit < obj.length",
        "obj.length > other",
        "obj.length > 1",
        "obj.size > limit",
        "obj.length > limit && obj.length > limit",
        "false && obj.length > limit",
    ] {
        let report = module_threshold(view, ["obj.length > limit", next], 2);
        assert_eq!(report["status"], "UNSUPPORTED", "{next}");
    }
    for prefix in [
        "let limit=1;",
        "var limit=1;",
        "const limit=1.5;",
        "const limit=1n;",
        "const limit=-1;",
        "const limit=4294967296;",
        "const limit=init();",
        "const {limit} = config;",
        "declare const limit: number;",
        "import {limit} from './config';",
    ] {
        let source = format!("{prefix} function View(obj){{return <p>{{TEST ? 1 : 2}}</p>}}");
        assert_eq!(
            module_threshold(&source, ["obj.length > limit", "!(obj.length > limit)"], 2)["status"],
            "UNSUPPORTED",
            "{prefix}"
        );
    }
    for local in [
        "const limit=1; function View(obj){return <p>{TEST ? 1 : 2}</p>;const limit=2;}",
        "const limit=1; function View(obj,limit){return <p>{TEST ? 1 : 2}</p>}",
    ] {
        assert_eq!(
            module_threshold(local, ["obj.length > limit", "obj.length >= limit"], 2)["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn initialized_module_threshold_replay_does_not_assume_caller_reachability() {
    let view = "const limit=500; function View(obj){return <b>{TEST ? 1 : 2}</b>}";
    for (candidate, input) in [
        ("obj.length >= limit", 500.0_f64),
        ("!(obj.length <= limit)", f64::NAN),
    ] {
        let report = module_threshold(view, ["obj.length > limit", candidate], 1);
        let witness = &report["changes"][0]["obligations"][0]["counterexamples"][0];
        assert_eq!(
            witness["inputs"][0]["payload"],
            format!("{:016x}", input.to_bits())
        );
        assert_ne!(witness["original"], witness["candidate"]);
    }
    let hint = module_threshold(view, ["lookup(obj) > limit", "lookup(obj) >= limit"], 2);
    let entry = &hint["changes"][0]["obligations"][0];
    assert_eq!(entry["status"], "INCONCLUSIVE");
    assert_eq!(entry["counterexamples"], json!([]));
    assert!(entry["continuation_difference"].is_object());
}

#[test]
fn imported_branch_decisions_preserve_an_opaque_context() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let caller = "import {ok as check} from './lib/p';export async function sign(request){const value = await read(request); if(TEST) record(value); return request;}";
    let args = &["changes", "a", "b"];
    predicate_case(
        root,
        PREDICATE,
        caller,
        ["check(value)", "typeof value === 'string' && value !== ''"],
    );
    let pass = run(root, args, 0);
    let entry = &pass["changes"][0]["obligations"][0];
    assert_eq!(entry["kind"], "branch_condition");
    assert_eq!(entry["site_bindings"][0]["value"]["kind"], "const");
    assert_eq!(entry["linked_helpers"][0]["export"], "ok");
    assert_eq!(entry["parameters"], json!(["value"]));
    for change in ["record(value)", "read(request)", "return request"] {
        write(
            root,
            "b/view.tsx",
            &caller
                .replace("TEST", "check(value) === true")
                .replace(change, "other(request)"),
        );
        assert_eq!(run(root, args, 2)["status"], "UNSUPPORTED");
    }
    let unreachable = "import {ok as check} from './lib/p';function badge(){const value='fixed';return TEST ? content() : content()}";
    predicate_case(
        root,
        PREDICATE,
        unreachable,
        ["check(value)", "typeof value === 'string'"],
    );
    let fail = run(root, args, 2);
    let entry = &fail["changes"][0]["obligations"][0];
    assert_eq!(entry["status"], "INCONCLUSIVE");
    assert_eq!(entry["counterexamples"], json!([]));
    let difference = &entry["branch_difference"];
    assert_eq!(
        difference["inputs"],
        json!([{"kind":"string","payload":""}])
    );
    assert_eq!(difference["original"]["payload"], false);
    assert_eq!(difference["candidate"]["payload"], true);
}

#[test]
fn imported_branches_reject_unverified_calls_and_uninitialized_reads() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let caller = "import {ok as check} from './lib/p';function f(value){if(TEST) return send(value);const later=value;}";
    for (source, test) in [
        (caller.to_owned(), "check(later)"),
        (caller.to_owned(), "check(value.key)"),
        (caller.to_owned(), "check(read())"),
        (caller.to_owned(), "check(value) && check(value)"),
        (caller.to_owned(), "check(/* special */value)"),
        (caller.to_owned(), "check?.(value)"),
        (caller.replace("f(value)", "f(value,check)"), "check(value)"),
        (
            caller.replace("if(TEST)", "let check=value; if(TEST)"),
            "check(value)",
        ),
        (
            caller.replace("if(TEST)", "if(value) if(TEST)"),
            "check(value)",
        ),
    ] {
        predicate_case(root, PREDICATE, &source, [test, &format!("!!({test})")]);
        assert_eq!(
            run(root, &["changes", "a", "b"], 2)["status"],
            "UNSUPPORTED",
            "{source} {test}"
        );
    }
    for provider in [
        format!("init();{PREDICATE}"),
        PREDICATE.replace("const s", "trace();const s"),
        PREDICATE.replace("function ok", "async function ok"),
    ] {
        predicate_case(root, &provider, caller, ["check(value)", "!!check(value)"]);
        assert_eq!(
            run(root, &["changes", "a", "b"], 2)["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn object_parameters_preserve_binding_and_replay_one_argument() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let compare = |params: &str, a: &str, b: &str, exit| {
        for (file, value) in [("a/f.ts", a), ("b/f.ts", b)] {
            write(
                root,
                file,
                &format!("export function f({params}){{return {value}}}"),
            );
        }
        run(root, &["changes", "a", "b"], exit)
    };
    let params = "{value: x, fallback: y}: {value: number, fallback: number}";
    let report = compare(params, "x ? x : y", "x || y", 0);
    assert_eq!(report["semantic_model"], "selector-bindings-v1");
    let different = compare(params, "x === y ? x : y", "y", 1);
    let entry = &different["changes"][0]["obligations"][0];
    assert_eq!(entry["parameters"], json!(["x", "y"]));
    let args = entry["counterexamples"][0]["inputs"].as_array().unwrap();
    assert_eq!(args.len(), 1);
    let values = &args[0]["fields"];
    assert_eq!(values[0]["key"], "value");
    assert_eq!(values[1]["key"], "fallback");
    let mut bits = [0, 1].map(|i: usize| values[i]["value"]["payload"].as_str().unwrap());
    bits.sort_unstable();
    assert_eq!(bits, ["0000000000000000", "8000000000000000"]);
    compare("{value: undefined}", "undefined", "false", 1);
    compare("{value: x}", "x===x", "true", 1);
    compare("{value: x}", "x", "x.p", 2);
    for rejected in [
        "{x = side()}",
        "{x} = init()",
        "{x, ...rest}",
        "{x}, y",
        "{[name]:x}",
        "{['k']:x}",
        "{x, x:y}",
        "{x:{x}}",
        "{__proto__:x}",
        "{x,a,b,c,d,e,f,g,h}",
        "[x]",
    ] {
        assert_eq!(
            compare(rejected, "x", "x||x", 2)["status"],
            "UNSUPPORTED",
            "{rejected}"
        );
    }
    write(root, "a/f.ts", "function f({x,y}){return x || y}");
    write(root, "b/f.ts", "function f({y,x}){return x ? x : y}");
    assert_eq!(
        run(root, &["changes", "a", "b"], 2)["status"],
        "UNSUPPORTED"
    );
}

#[test]
fn strict_swaps_require_both_operands_arm_and_context() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let source = "export function View({a,b}) { return [first(), a.x !== b() ? (render(a)) : null, last()]; }";
    let good = source.replace(
        "!== b() ? (render(a)) : null",
        "=== b() ? null : (render(a))",
    );
    let compare = |a: &str, b: &str, exit| {
        write(root, "a/view.js", a);
        write(root, "b/view.js", b);
        run(root, &["changes", "a", "b"], exit)
    };
    for (a, b) in [(source, good.as_str()), (good.as_str(), source)] {
        let result = compare(a, b, 0);
        let edit = &result["changes"][0]["obligations"][0];
        assert_eq!(edit["kind"], "strict_branch_swap");
        let swap = &edit["strict_swap"];
        for (i, s) in [a, b].iter().enumerate() {
            let range = &swap["arm_ranges"][i];
            let [lo, hi] =
                [0, 1].map(|k: usize| usize::try_from(range[k].as_u64().unwrap()).unwrap());
            assert_eq!(&s[lo..hi], "(render(a))");
        }
    }
    for changed in [
        good.replace("===", "=="),
        good.replace("===", "!=="),
        good.replace("a.x", "a.y"),
        good.replace("b()", "c()"),
        good.replace("render(a)", "render(b)"),
        good.replace("null", "void 0"),
        good.replace("last", "lost"),
        good.replace("first", "frost"),
        source.replace("!==", "==="),
        good.replace("a.x === b()", "b() === a.x"),
    ] {
        assert_eq!(
            compare(source, &changed, 2)["status"],
            "UNSUPPORTED",
            "{changed}"
        );
    }
}

#[test]
fn committed_snapshots_ignore_index_worktree_and_replacement_refs() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-q"]);
    write(root, "my app/checkout.ts", "export const f=x=>x??0;");
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "original"]);
    git(root, &["tag", "-am", "original", "original"]);
    write(root, "my app/checkout.ts", "export const f=x=>x||0;");
    git(root, &["commit", "-qam", "candidate"]);
    git(root, &["rm", "-q", "my app/checkout.ts"]);
    git(root, &["replace", "HEAD", "HEAD~1"]);
    write(root, "my app/untracked.ts", "throw Error()");
    let args = [
        "check",
        "--against",
        "original",
        "--root",
        "my app",
        "--candidate",
        "HEAD",
    ];
    let result = run(root, &args, 1);
    assert_eq!(result["coverage"]["different"], 1);
    assert_eq!(result["coverage"]["total"], 1);
    let origin = &result["origin"];
    let base = origin["commit"].as_str().unwrap();
    let candidate = origin["candidate"].as_str().unwrap();
    assert_ne!(base, candidate);
    let reverse = run(
        root,
        &[
            "check",
            "--against",
            candidate,
            "--candidate",
            base,
            "--root",
            "my app",
        ],
        1,
    );
    assert_eq!(reverse["origin"]["commit"], candidate);
    assert_eq!(reverse["origin"]["candidate"], base);
    assert_eq!(reverse["snapshot_sha256"][1], result["snapshot_sha256"][0]);
    assert_eq!(reverse["snapshot_sha256"][0], result["snapshot_sha256"][1]);
    for extra in [
        &["--candidate", "HEAD"][..],
        &["--root", "."],
        &["--candidate"],
    ] {
        run(root, &[args.as_slice(), extra].concat(), 2);
    }
    for rev in ["--help", "missing", "HEAD^{tree}", ""] {
        run(
            root,
            &["changes", "--against", "original", "--candidate", rev],
            2,
        );
    }
}

#[test]
fn missing_subtrees_and_gitlinks_block_commit_comparison() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-q"]);
    write(root, "outside.ts", "export const x=1");
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "original"]);
    write(root, "web/module.ts", "export const f=x=>x;");
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "web"]);
    let args = [
        "changes",
        "--against",
        "HEAD~1",
        "--candidate",
        "HEAD",
        "--root",
        "web",
    ];
    run(root, &args, 2);
    let head = Command::new("git")
        .current_dir(root)
        .args(["rev-parse", "HEAD"])
        .output()
        .unwrap();
    git(
        root,
        &[
            "update-index",
            "--add",
            "--cacheinfo",
            "160000",
            std::str::from_utf8(&head.stdout).unwrap().trim(),
            "web/nested",
        ],
    );
    git(root, &["commit", "-qm", "nested"]);
    run(root, &args, 2);
}

#[test]
fn async_export_replay_is_required_and_never_erases_an_unresolved_edit() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(
        root,
        "a/request.mjs",
        "export async function load(x){return x.client.get()}",
    );
    write(
        root,
        "b/request.mjs",
        "export function load(x){return x.client.get()}",
    );
    let args = ["changes", "a", "b"];
    let missing = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(root)
        .env("PATH", root)
        .args(args)
        .output()
        .unwrap();
    assert_eq!(missing.status.code(), Some(2));
    let failed: Value = serde_json::from_slice(&missing.stdout).unwrap();
    assert_eq!(failed["status"], "INCONCLUSIVE");
    assert_eq!(failed["coverage"]["different"], 0);
    assert_eq!(failed["coverage"]["unresolved"], 1);

    write(root, "a/opaque.js", "throw Error('a')");
    write(root, "b/opaque.js", "throw Error('b')");
    let mixed = run(root, &args, 2);
    assert_eq!(mixed["coverage"]["different"], 1);
    assert_eq!(mixed["coverage"]["unresolved"], 1);
    let item = &mixed["changes"][1]["obligations"][0];
    assert_eq!(
        item["export"]["null_read"],
        json!({"receiver":"x","property":"client","parameter":0})
    );
    assert_eq!(
        item["counterexamples"][0]["inputs"],
        json!([{"kind":"null"}])
    );
    assert!(item.get("z3").is_none());
}

#[test]
fn async_exits_preserve_resolution_requests_and_suspension_count() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    for (a, b) in [
        ("return await (x || y)", "return await (x ? x : y)"),
        (
            "throw await await (x ?? y)",
            "throw await (await (x === null || x === undefined ? y : x))",
        ),
        ("if (x) return x; return y", "return x || y"),
        ("return", ""),
        ("const z = x ?? y; return await z", "return await (x ?? y)"),
    ] {
        for (path, body) in [("a", a), ("b", b)] {
            write(
                root,
                &format!("{path}/f.js"),
                &format!("async function f(x,y){{{body}}}"),
            );
        }
        let r = run(root, &["changes", "a", "b"], 0);
        assert_eq!(r["semantic_model"], "selector-async-v1");
        assert_eq!(r["status"], "SOLVER_VERIFIED");
        let ir = &r["changes"][0]["obligations"][0]["ir"];
        assert_eq!(ir["async_exits"][0], ir["async_exits"][1]);
    }
    for (a, b) in [
        ("return await x", "return x"),
        ("throw await await x", "throw await x"),
        ("throw x", "return x"),
        ("return await (x || y)", "return await (x ?? y)"),
    ] {
        for (path, body) in [("a", a), ("b", b)] {
            write(
                root,
                &format!("{path}/f.js"),
                &format!("async function f(x,y){{{body}}}"),
            );
        }
        let r = run(root, &["changes", "a", "b"], 1);
        let entry = &r["changes"][0]["obligations"][0];
        let witness = &entry["counterexamples"][0];
        assert_ne!(witness["original"], witness["candidate"]);
        for (i, side) in ["original", "candidate"].into_iter().enumerate() {
            assert_eq!(
                witness[side]["checkpoints"],
                entry["ir"]["async_exits"][i]["awaits"]
            );
        }
    }
}

#[test]
fn async_checks_do_not_erase_effects_or_infer_synchronous_helpers() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    for (signature, body) in [
        ("f(x)", "return await x()"),
        ("f(x)", "return await x.field"),
        ("f(x)", "await x; return x"),
        ("f(x)", "try {return await x} finally {x()}"),
        ("f(x)", "return x ? await x : x"),
        (
            "f(x)",
            "return await await await await await await await await await x",
        ),
        ("f(x)", "const a=undefined; const undefined=x; return a"),
        ("f(x=run())", "return await (x || x)"),
        ("f({x})", "return await (x || x)"),
        ("*f(x)", "return await (x || x)"),
    ] {
        for (path, expr) in [("a", body), ("b", "return await x")] {
            write(
                root,
                &format!("{path}/f.js"),
                &format!("export async function {signature}{{{expr}}}"),
            );
        }
        let result = run(root, &["changes", "a", "b"], 2);
        assert_eq!(result["status"], "UNSUPPORTED");
    }
    for (path, test) in [("a", "ok(x)"), ("b", "!!x")] {
        write(
            root,
            &format!("{path}/helper.js"),
            "export async function ok(x){return !!x}",
        );
        write(
            root,
            &format!("{path}/f.js"),
            &format!("import {{ok}} from './helper'; export function f(x){{if({test}) act();}}"),
        );
    }
    assert_eq!(
        run(root, &["changes", "a", "b"], 2)["status"],
        "UNSUPPORTED"
    );
}

#[test]
fn promise_plans_require_the_same_calls_or_a_replayed_witness() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    for (before, after) in [
        (
            "(x || y).then(a,b).catch(a)",
            "(x ? x : y).then(a,b).catch(a)",
        ),
        (
            "await a(await (x && y).then(b))",
            "await a(await (x ? y : x).then(b))",
        ),
        (
            "(x ?? y).then()",
            "(x === undefined || x === null ? y : x).then()",
        ),
    ] {
        for (side, term) in [("a", before), ("b", after)] {
            write(
                root,
                &format!("{side}/f.js"),
                &format!("export async function f(x,y,a,b){{return {term}}}"),
            );
        }
        let r = run(root, &["changes", "a", "b"], 0);
        assert_eq!(r["semantic_model"], "selector-promise-v1");
        assert_eq!(r["status"], "SOLVER_VERIFIED");
    }
    for (before, after, source) in [
        ("p.then(a)", "a(await p)", "fulfilled"),
        ("await p.then(a)", "await a(await p)", "throwing_then"),
        ("p.then(a,b)", "p.then(a)", "rejected"),
        ("p.then(a).then(b)", "p.then(b).then(a)", "fulfilled"),
        ("p.catch(b)", "p.then()", "rejected"),
    ] {
        for (side, term) in [("a", before), ("b", after)] {
            write(
                root,
                &format!("{side}/f.js"),
                &format!("export async function f(a,p,b){{return {term}}}"),
            );
        }
        let r = run(root, &["changes", "a", "b"], 1);
        let entry = &r["changes"][0]["obligations"][0];
        let w = &entry["counterexamples"][0];
        assert_eq!(w["inputs"][1]["source"], source);
        assert_ne!(w["original"], w["candidate"]);
        assert!(entry.get("query_sha256").is_none());
        assert_eq!(r["resource_usage"]["solver_invocations"], 0);
    }
}

#[test]
fn unobserved_or_unsupported_promise_edits_cannot_pass() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    for (before, after) in [
        ("p.then(a)", "q.then(a)"),
        ("p.then(p)", "p.then(a)"),
        ("p.then(a)", "p.then(a, undefined)"),
        ("p.then(a)", "p.then(...a)"),
        ("p.then(a)", "p.then(a())"),
        ("p.then(a)", "p.then(a => a)"),
        ("p.then(a)", "p?.then(a)"),
        ("p.then(a)", "p.then?.(a)"),
        ("p.then(a)", "p.then(a).finally(b)"),
        ("p.then(a)", "(0,p.then)(a)"),
        (
            "p.then(a)",
            "p.then(a).then().then().then().then().then().then().then().then()",
        ),
        (
            "p.then(a)",
            "await await await await await await await await a(await p)",
        ),
        ("p.then(a)", "a(p)"),
        ("q.then(a)", "p.catch(b)"),
        ("p.then(a)", "a(await q)"),
        ("p.then(a)", "p.then(unknown)"),
    ] {
        for (side, term) in [("a", before), ("b", after)] {
            write(
                root,
                &format!("{side}/f.js"),
                &format!("export async function f(p,q,a,b){{return {term}}}"),
            );
        }
        let r = run(root, &["changes", "a", "b"], 2);
        assert_eq!(r["coverage"]["unresolved"], 1);
        assert_eq!(r["coverage"]["different"], 0);
    }
}
