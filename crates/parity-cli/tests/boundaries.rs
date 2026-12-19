use serde_json::Value;
use std::{fs, path::Path, process::Command};
use tempfile::{TempDir, tempdir};

fn tree(files: &[(&str, &str)]) -> TempDir {
    let dir = tempdir().unwrap();
    assert!(
        Command::new("git")
            .args(["init", "-q"])
            .current_dir(dir.path())
            .status()
            .unwrap()
            .success()
    );
    for (p, text) in files {
        let path = dir.path().join(p);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    dir
}

fn run(root: &Path, args: &[&str], code: i32) -> Value {
    let out = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(root)
        .args(["verify", "--root", "app"])
        .args(args)
        .output()
        .unwrap();
    let r: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(out.status.code(), Some(code), "{r}");
    assert_eq!(
        r["schema_version"],
        if args[0] == "--compiler" {
            "parity.correctness.v1"
        } else {
            "parity.boundaries.v1"
        }
    );
    r
}

fn check(body: &str, code: i32) -> Value {
    let dir = tree(&[("app/entry.tsx", body)]);
    run(dir.path(), &["--boundaries"], code)
}

fn reason(r: &Value, reason: &str) {
    assert!(
        r["inventory"]["blockers"][reason].as_u64().unwrap_or(0) > 0,
        "{r}"
    );
}

const CONFIG: &str = r#"{"compilerOptions":{"moduleResolution":"bundler","paths":{"@/*":["./*"]},"allowImportingTsExtensions":true,"noEmit":true}}"#;

#[test]
fn emitted_solver_checks_follow_aliases_and_erased_types() {
    let dir = tree(&[
        ("app/tsconfig.json", CONFIG),
        ("app/lib/index.ts", "export const flip=(x:boolean)=>!x;"),
        (
            "app/main.tsx",
            "import type {Foo} from 'erased'; import {flip} from '@/lib'; export function flag(x:Foo){return flip(x as boolean);}",
        ),
        (
            "contract.ts",
            "export const ensures_flip=(r,x)=>r===!x; export const ensures_flag=(r,x)=>r===!x;",
        ),
    ]);
    let args = ["--compiler", "--spec", "contract.ts"];
    let before = run(dir.path(), &args, 0);
    assert_eq!(before["status"], "SOLVER_VERIFIED");
    assert_eq!(before["coverage"]["verified"], 2);
    assert_eq!(before["files"][1]["imports"][0]["module"], "lib/index.js");
    fs::write(
        dir.path().join("app/lib/index.ts"),
        "export const flip=(x:boolean)=>!!x;",
    )
    .unwrap();
    let after = run(dir.path(), &args, 1);
    assert_eq!(after["coverage"]["violated"], 2);
    assert_ne!(
        after["emitted_snapshot"]["sha256"],
        before["emitted_snapshot"]["sha256"]
    );
    run(dir.path(), &["--boundaries", "--spec", "contract.ts"], 2);
}

#[test]
fn follows_reexports_through_index_and_default_to_parameter_pattern() {
    let dir = tree(&[
        ("app/tsconfig.json", CONFIG),
        (
            "app/widgets/index.ts",
            "export {default as Tile} from './tile.tsx';",
        ),
        (
            "app/widgets/tile.tsx",
            "export default function Card({item:{title}}){return <b>{title}</b>}",
        ),
        (
            "app/entry.tsx",
            "import {Tile as View} from '@/widgets'; export const page=()=> <View item={{title:'a'}}/>;",
        ),
    ]);
    let args = ["--boundaries"];
    let before = run(dir.path(), &args, 0);
    assert_eq!(before["inventory"]["jsx_factories"], 2);
    let site = &before["project"]["modules"]["entry.js"]["checks"][0];
    assert_eq!(site["provider"][0], "widgets/tile.js");
    fs::write(
        dir.path().join("app/entry.tsx"),
        "import {Tile} from '@/widgets'; export const page=()=> <Tile/>;",
    )
    .unwrap();
    let bad = run(dir.path(), &args, 1);
    reason(&bad, "nullish_destructuring");
    fs::write(
        dir.path().join("app/widgets.ts"),
        "export const Tile=()=>null;",
    )
    .unwrap();
    reason(&run(dir.path(), &args, 2), "unresolved_or_external");
}

#[test]
fn host_policies_handle_nullish_children_and_reject_raw_html_conflicts() {
    let r = check(
        "export const a=<><input children={null}/><div dangerouslySetInnerHTML={{__html:'ok'}}/><span>hello</span></>;",
        0,
    );
    assert_eq!(r["coverage"]["by_kind"]["jsx_host"]["verified"], 3);
    assert_eq!(r["coverage"]["by_kind"]["jsx_fragment"]["verified"], 1);
    let failed = check(
        "export const a=<><br>{false}</br><div dangerouslySetInnerHTML={{__html:'x'}}>text</div><b dangerouslySetInnerHTML={{}}/></>;",
        1,
    );
    for error in [
        "void_element_content",
        "html_with_children",
        "malformed_raw_html",
    ] {
        reason(&failed, error);
    }
    reason(
        &check("export const a=(props)=><input {...props}/>;", 2),
        "unknown_host_content",
    );
}

#[test]
fn explicit_pattern_contract_matches_ecmascript_on_closed_inputs() {
    for (arg, passes) in [
        ("{}", true),
        ("{a:null}", false),
        ("{a:{x:1}}", true),
        ("null", false),
        ("undefined", true),
        ("void 0", true),
    ] {
        let code = format!("function f({{a:{{x}}={{}}}}={{}}){{return x;}} f({arg});");
        let node = Command::new("node")
            .args(["--input-type=module", "-e", &code])
            .output()
            .unwrap();
        assert_eq!(node.status.success(), passes);
        let report = check(&code, i32::from(!passes));
        assert_eq!(
            report["coverage"]["by_kind"]["call_pattern"]["verified"],
            u64::from(passes)
        );
        if !passes {
            reason(&report, "nullish_destructuring");
        }
    }
    reason(&check("function f([x]){} f({});", 1), "non_iterable_record");
    check("function f([x]){} f([0]);", 0);
    reason(
        &check(
            "function f({x}){} export function run(x: {x:string}){f(x)}",
            2,
        ),
        "unestablished_input_shape",
    );
}

#[test]
fn escaped_factories_and_unknown_components_block_approval() {
    for body in [
        "import * as R from 'react/jsx-runtime'; R.jsx('img',{children:1});",
        "import {jsx as make} from 'react/jsx-runtime'; const h=make; h('img',{children:1});",
        "export const A=(p)=><p.View/>;",
        "export const A=()=> <Unknown/>;",
        "export function A({item:{x}}){} export const B=(p)=><A {...p}/>;",
        "export function A({item:{x}}){} export function B(A){return <A/>}",
        "export const X=()=>42;",
    ] {
        check(body, 2);
    }
}

#[test]
fn workspace_targets_are_bound_to_dependency_and_export_maps() {
    let dir = tree(&[
        (
            "app/package.json",
            r#"{"name":"client","dependencies":{"@demo/ui":"workspace:*"}}"#,
        ),
        (
            "app/main.tsx",
            "import {Badge} from '@demo/ui/widgets/badge'; export const view=()=> <Badge metadata={{}}/>;",
        ),
        (
            "lib/ui/package.json",
            r#"{"name":"@demo/ui","exports":{"./widgets/*":"./src/*.tsx"}}"#,
        ),
        (
            "lib/ui/src/badge.tsx",
            "export const Badge=({metadata:{id}})=><b>{id}</b>;",
        ),
    ]);
    let args = ["--boundaries", "--packages", "lib"];
    run(dir.path(), &["--boundaries"], 2);
    let r = run(dir.path(), &args, 0);
    assert_eq!(r["coverage"]["by_kind"]["jsx_component"]["verified"], 1);
    assert_eq!(
        r["project"]["modules"]["main.js"]["checks"][0]["provider"][0],
        "__packages__/ui/src/badge.js"
    );
    fs::write(dir.path().join("app/package.json"), r#"{"name":"client"}"#).unwrap();
    reason(&run(dir.path(), &args, 2), "unresolved_or_external");
    fs::write(
        dir.path().join("lib/ui/package.json"),
        r#"{"name":"@demo/ui","exports":{"./*":"./../src/*.tsx"}}"#,
    )
    .unwrap();
    let bad = run(dir.path(), &args, 2);
    assert!(
        bad["diagnostic"]
            .as_str()
            .unwrap()
            .contains("export pattern")
    );
}

#[test]
fn missing_bindings_and_dynamic_requests_are_not_verified() {
    let dir = tree(&[
        ("app/entry.ts", "import {missing} from './lib'; missing();"),
        ("app/lib.ts", "export const a=0;"),
    ]);
    reason(
        &run(dir.path(), &["--boundaries"], 2),
        "missing_or_ambiguous_binding",
    );
    reason(
        &check("export const load=p=>import(p);", 2),
        "unknown_request_or_attributes",
    );
    check("export const a = <div>", 2);
}

#[test]
fn guards_use_symbols_and_protect_only_the_executed_branch() {
    let test = |body: &str, code| {
        let source = format!("function read({{x}}){{return x}} export function run(v){{{body}}}");
        check(&source, code)
    };
    for body in [
        "if(v==null)return 0; return read(v);",
        "return v && read(v);",
        "return v!=null ? read(v):0;",
        "if(!v){throw 1;} return read(v);",
    ] {
        let report = test(body, 0);
        let site = &report["project"]["modules"]["entry.js"]["checks"][0];
        assert_eq!(site["reason"], "guarded_destructuring");
        assert_eq!(site["guards"].as_array().unwrap().len(), 1);
    }
    for body in [
        "if(v===null)return; return read(v);",
        "if(v){v=null; return read(v);}",
        "return v || read(v);",
        "return !v && read(v);",
        "if(v){const v=undefined;return read(v);}",
        "if(v){return ()=>read(v)}",
        "return v!=null ? 0 :read(v);",
    ] {
        test(body, 2);
    }
    check(
        "function read({meta:{x}}){} export function run(v){if(v) read(v);}",
        2,
    );
}

#[test]
fn star_exports_must_resolve_to_one_binding_and_cycles_cannot_create_one() {
    let root = tree(&[
        ("app/a.js", "export const Badge=({x})=>x;"),
        ("app/b.js", "export const Badge=({y})=>y;"),
        ("app/widgets.js", "export * from './a';export * from './b';"),
        (
            "app/view.tsx",
            "import {Badge} from './widgets'; export const v=<Badge/>;",
        ),
    ]);
    let scan = |code| run(root.path(), &["--boundaries"], code);
    reason(&scan(2), "missing_or_ambiguous_binding");
    fs::write(root.path().join("app/b.js"), "export * from './a';").unwrap();
    scan(0);
    fs::write(root.path().join("app/a.js"), "export * from './b';").unwrap();
    reason(&scan(2), "missing_or_ambiguous_binding");
}

#[test]
fn reports_are_deterministic_and_no_user_module_runs() {
    let dir = tree(&[(
        "app/main.tsx",
        "throw new Error('unreachable'); export function Page(){return <input children={1}/>;}",
    )]);
    let a = run(dir.path(), &["--boundaries"], 1);
    let b = run(dir.path(), &["--boundaries"], 1);
    for field in [
        "project",
        "coverage",
        "inventory",
        "snapshot",
        "emitted_snapshot",
    ] {
        assert_eq!(a[field], b[field]);
    }
    assert_eq!(a["inventory"]["jsx_factories"], 1);
    assert_eq!(a["coverage"]["violated"], 1);
}
