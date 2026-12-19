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

#[test]
fn nested_throws_follow_short_circuit_and_argument_order() {
    let check_call = |body: &str, code| {
        let source = format!(
            "function first(){{throw 1;}} function last(){{throw 2;}} const outer=(a,b)=>b; export function f(x){{{body}}}"
        );
        check(&["verify", "f.ts"], &[("f.ts", &source)], code)
    };
    for body in [
        "return false && first();",
        "return true || first();",
        "return 0 ?? first();",
        "if (x) return x; return x ? first() : 0;",
    ] {
        check_call(body, 0);
    }
    for body in [
        "const ignored=first(); return 0;",
        "return outer(first(),last());",
        "return null ?? first();",
        "return first() ? last() : 0;",
    ] {
        let result = check_call(body, 1);
        let case = &result["entries"][0]["obligations"][0]["counterexamples"][0];
        assert_eq!(case["implementation"]["kind"], "throw");
        assert_eq!(
            case["implementation"]["value"]["payload"],
            "3ff0000000000000"
        );
    }
}

#[test]
fn nullable_checks_include_implicit_throws_and_reconstruct_inputs() {
    let run = |body: &str, code| {
        check(
            &["verify", "f.ts", "--nullable-field", "count"],
            &[(
                "f.ts",
                &format!("export const f=(x:{{count:number}})=>{body};"),
            )],
            code,
        )
    };
    let failed = run("x.count", 1);
    let cases = failed["entries"][0]["obligations"][0]["counterexamples"]
        .as_array()
        .unwrap();
    for kind in ["null", "undefined"] {
        assert!(cases.iter().any(|c| c["inputs"] == json!([{"kind":kind}])
            && c["implementation"]["error"] == "TypeError"));
    }
    for body in [
        "x?.count ?? 0",
        "!x ? 0 : x.count",
        "x === null || x === undefined ? 0 : x.count",
        "false && x.count",
        "1 ?? x.count",
    ] {
        run(body, 0);
    }
    run("x === null ? 0 : x.count", 1);
    for body in [
        "x",
        "x.other",
        "x.count.bad",
        "x?.count.bad",
        "x[0]",
        "x === false",
        "{throw 0;}",
    ] {
        run(body, 2);
    }
    let result = check(
        &["verify", "f.ts", "--nullable-field", "count", "--finite"],
        &[("f.ts", "export const f=x=>x?.count ?? 0;")],
        1,
    );
    assert_eq!(
        result["entries"][0]["obligations"][0]["counterexamples"][0]["inputs"][0]["kind"],
        "record"
    );
}

#[test]
fn worktree_contracts_follow_imports_and_recheck_changed_dependencies() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().to_str().unwrap();
    assert!(
        Command::new("git")
            .args(["init", "-q", root])
            .status()
            .unwrap()
            .success()
    );
    let set = |file: &str, content: &str| fs::write(dir.path().join(file), content).unwrap();
    set("lib.ts", "export const flip=(x:boolean)=>!x;");
    set(
        "index.ts",
        "import {flip as negate} from './lib.js'; export const f=(x:boolean)=>negate(x);",
    );
    let spec = "const ok=(r,x)=>r===!x; export const ensures_flip=(r,x)=>ok(r,x); export const ensures_f=(r,x)=>ok(r,x);";
    let verify = |s: &str, code| {
        check(
            &["verify", "--root", root, "--spec", "contract.ts"],
            &[("contract.ts", s)],
            code,
        )
    };
    let before = verify(spec, 0);
    assert_eq!(before["coverage"]["verified"], 2);
    verify(&format!("{spec} export const ensures_extra=()=>true;"), 2);
    verify("export const ensures_flip=r=>true;", 2);
    set("lib.ts", "export const flip=x=>!!x;");
    let after = verify(spec, 1);
    assert_ne!(before["snapshot"]["sha256"], after["snapshot"]["sha256"]);
    assert_eq!(after["coverage"]["violated"], 2);
    set(
        "lib.ts",
        "import {f} from './index.js'; export const flip=x=>f(x);",
    );
    verify(spec, 2);
}

fn machine(step: &str, spec: &str, flags: &[&str], code: i32) -> Value {
    let mut args = vec!["model", "step.ts", "--spec", "spec.ts", "--boolean-actions"];
    args.extend_from_slice(flags);
    check(&args, &[("step.ts", step), ("spec.ts", spec)], code)
}

#[test]
fn inference_requires_complete_reachability_and_preserves_same_value() {
    let spec = "export const initial_step=()=>[0,undefined];";
    let r = machine(
        "export const step=(s,event)=>[-s[0],event?NaN:null];",
        spec,
        &["--infer"],
        0,
    );
    let sets = &r["entries"][0]["inferred"]["values_by_slot"];
    assert_eq!(sets[0].as_array().unwrap().len(), 2);
    assert_eq!(sets[1].as_array().unwrap().len(), 3);
    let r = machine("export const step=s=>[s[0]+1,s[1]];", spec, &["--infer"], 2);
    assert_eq!(r["status"], "INCONCLUSIVE");
    assert!(r["entries"][0].get("inferred").is_none());
}

#[test]
fn shape_errors_block_model_success() {
    for body in [
        "[s[2],0]",
        "[0]",
        "[0,,]",
        "[s,0]",
        "[s[0].x,0]",
        "[s[0],s[1]++]",
        "({x:0})",
        "[s[0],s[1]+s]",
    ] {
        machine(
            &format!("export const step=s=>{body};"),
            "export const initial_step=()=>[0,0];",
            &["--infer"],
            2,
        );
    }
    machine(
        "export const step=s=>({x:s.y});",
        "export const initial_step=()=>({x:0});",
        &["--infer"],
        2,
    );
    machine(
        "export const step=s=>({y:s.y,x:s.x});",
        "export const initial_step=()=>({x:0,y:0});",
        &["--infer"],
        2,
    );
}

#[test]
fn interleaving_reveals_stale_snapshot_and_unfair_schedules() {
    let steps = "export const start_a=s=>[s[0],s[0],s[2]];
        export const resume_a=s=>[s[1]+1,s[1],s[2]+1];
        export const start_b=s=>[s[0]+1,s[1],s[2]+1];
        export const resume_b=s=>[s[0],s[1],s[2]];";
    let r = machine(
        steps,
        "export const initial_shared=()=>[0,0,0]; export const invariant_shared=s=>s[0]===s[2];",
        &["--tasks"],
        1,
    );
    assert_eq!(
        r["entries"][0]["schedule"],
        json!([
            {"task":"a","phase":"start","inputs":[]},{"task":"b","phase":"start","inputs":[]},{"task":"a","phase":"resume","inputs":[]}
        ])
    );
    let steps = "export const start_a=s=>s; export const resume_a=s=>true; export const start_b=s=>s; export const resume_b=s=>s;";
    let r = machine(
        steps,
        "export const initial_shared=()=>false; export const eventually_shared=s=>s;",
        &["--tasks"],
        1,
    );
    assert!(r["entries"][0]["graph"]["violation"]["repeat_from"].is_number());
    for invalid in [
        "export const start_a=s=>s;",
        "export const start_a=s=>s; export const resume_a=(s,x)=>s;",
        "export const start_a=async s=>s; export const resume_a=s=>s;",
    ] {
        machine(
            invalid,
            "export const initial_shared=()=>false;",
            &["--tasks", "--infer"],
            2,
        );
    }
}

#[test]
fn lean_proofs_bind_state_graph_source_and_policy() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("state.lean");
    let name = path.to_str().unwrap();
    let step = "export const step=(s,e)=>({active:!s.active,n:e?1:0});";
    let spec = "export const initial_step=()=>({active:false,n:0}); export const invariant_step=s=>s.n>=0; export const eventually_step=s=>s.active;";
    let r = machine(step, spec, &["--infer", "--emit-lean", name], 0);
    assert_eq!(r["proof_artifacts"][0]["axioms"], json!([]));
    assert_eq!(r["proof_artifacts"][0]["theorems"], 2);
    let flags = ["--infer", "--check-lean", name];
    machine(step, spec, &flags, 0);
    machine(&format!(" {step}"), spec, &flags, 2);
    machine(step, spec, &["--check-lean", name], 2);
    machine(step, spec, &["--infer", "--emit-lean", name], 2);
    fs::write(&path, "axiom unsafeProof : False").unwrap();
    assert_eq!(machine(step, spec, &flags, 2)["status"], "INCONCLUSIVE");
}

#[test]
fn worktree_requires_linking_even_if_the_export_ignores_an_import() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().to_str().unwrap();
    assert!(
        Command::new("git")
            .args(["init", "-q", root])
            .status()
            .unwrap()
            .success()
    );
    for source in [
        "import 'side-effects'; export const f=x=>x;",
        "import {g} from './missing.js'; export const f=x=>x;",
        "import {g} from 'alias'; export const f=x=>x;",
    ] {
        fs::write(dir.path().join("main.ts"), source).unwrap();
        assert_eq!(
            check(&["verify", "--root", root], &[], 2)["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn lean_checks_pending_tasks_and_progress_with_post_goal_cycles() {
    let step = "export const start_load=(s,e)=>[s[0]===0?1:2,e];
              export const resume_load=(s,e)=>[2,e];";
    let spec = "export const initial_shared=()=>[0,false];
              export const invariant_shared=s=>s[0]<=2;
              export const eventually_shared=s=>s[0]===1;";
    let r = machine(
        step,
        spec,
        &["--tasks", "--infer", "--emit-lean", "tasks.lean"],
        0,
    );
    let graph = &r["entries"][0]["graph"];
    assert_eq!(graph["events"].as_array().unwrap().len(), 2);
    assert_eq!(graph["states"][1]["pending"], 1);
    assert_eq!(r["proof_artifacts"][0]["theorems"], 2);
}
