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
        if args[0] == "--application" {
            "parity.application-contracts.v1"
        } else if args[0] == "--compiler" {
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

const PINS: &str = r#"{"name":"test","dependencies":{"react":"19.3.1","next":"16.5.0"}}"#;

fn application(body: &str, code: i32) -> Value {
    let dir = tree(&[("app/package.json", PINS), ("app/entry.tsx", body)]);
    run(dir.path(), &["--application"], code)
}

fn checks<'a>(r: &'a Value, kind: &str) -> Vec<&'a Value> {
    r["project"]["modules"]
        .as_object()
        .unwrap()
        .values()
        .flat_map(|m| m["checks"].as_array().unwrap())
        .filter(|c| c["kind"] == kind)
        .collect()
}

#[test]
fn application_checks_progress_and_normal_return_on_one_snapshot() {
    let dir = tree(&[
        (
            "app/toggle.ts",
            "export function step(s,event){return event ? !s : s;}",
        ),
        (
            "goal.ts",
            "export const initial_step=()=>false; export const eventually_step=s=>s;",
        ),
    ]);
    let args = ["--application", "--boolean-reducer", "toggle.ts", "goal.ts"];
    let bad = run(dir.path(), &args, 1);
    assert_eq!(bad["phases"]["exports"], "SOLVER_VERIFIED");
    assert_eq!(bad["phases"]["reducers"], "VIOLATED");
    assert!(bad["reducers"][0]["entries"][0]["graph"]["violation"].is_object());
    fs::write(
        dir.path().join("app/toggle.ts"),
        "export function step(s,event){return !s;}",
    )
    .unwrap();
    let good = run(dir.path(), &args, 0);
    assert_eq!(good["reducers"][0]["emitted"], good["files"][0]["emitted"]);
    assert_eq!(good["phases"]["sites"], "NOT_APPLICABLE");
    assert_eq!(good["status"], "MODEL_CHECKED");
    assert_ne!(bad["emitted_snapshot"], good["emitted_snapshot"]);
    fs::write(
        dir.path().join("goal.ts"),
        "export const initial_step=()=>false; export const invariant_step=s=>!s;",
    )
    .unwrap();
    let invariant = run(dir.path(), &args, 1);
    assert_eq!(invariant["phases"]["reducers"], "VIOLATED");
    assert_eq!(invariant["emitted_snapshot"], good["emitted_snapshot"]);
    run(
        dir.path(),
        &[
            "--application",
            "--boolean-reducer",
            "missing.ts",
            "goal.ts",
        ],
        2,
    );
}

#[test]
fn loader_connects_named_export_and_forwards_jsx_properties() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/view.tsx",
            "export function View({user:{name}}){return <b>{name}</b>}",
        ),
        (
            "app/wrapper.ts",
            "import create from 'next/dynamic'; export const Lazy=create(async function(){const m=await import('./view'); return m.View;});",
        ),
        (
            "app/entry.tsx",
            "import {Lazy as Card} from './wrapper';export const render=()=> <Card user={null}/>;",
        ),
    ]);
    let bad = run(dir.path(), &["--application"], 1);
    assert_eq!(checks(&bad, "loader")[0]["provider"][0], "view.js");
    assert_eq!(
        checks(&bad, "jsx_component")[0]["reason"],
        "nullish_destructuring"
    );
    fs::write(
        dir.path().join("app/entry.tsx"),
        "import {Lazy} from './wrapper';export const render=()=> <Lazy user={{name:'A'}}/>;",
    )
    .unwrap();
    let good = run(dir.path(), &["--application"], 2);
    assert_eq!(good["phases"]["sites"], "MODEL_CHECKED");
    assert_eq!(good["phases"]["exports"], "UNSUPPORTED");
    fs::write(
        dir.path().join("app/view.tsx"),
        "export const Other=()=>null;",
    )
    .unwrap();
    reason(
        &run(dir.path(), &["--application"], 2),
        "unknown_loader_export",
    );
    fs::write(
        dir.path().join("app/package.json"),
        PINS.replace("16.5.0", "^16.5.0"),
    )
    .unwrap();
    let drift = run(dir.path(), &["--application"], 2);
    reason(&drift, "unresolved_or_external");
    assert_eq!(checks(&drift, "loader").len(), 0);
}

#[test]
fn react_lazy_requires_default_and_rejects_noncanonical_loaders() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/page.tsx",
            "export default function Page(){return <i/>}",
        ),
        (
            "app/entry.tsx",
            "import {lazy as load,Suspense} from 'react'; const L=load(()=>import('./page'));export const app=()=> <Suspense><L/></Suspense>;",
        ),
    ]);
    let ok = run(dir.path(), &["--application"], 2);
    assert_eq!(checks(&ok, "jsx_builtin")[0]["status"], "MODEL_CHECKED");
    assert_eq!(checks(&ok, "loader")[0]["status"], "MODEL_CHECKED");
    fs::write(
        dir.path().join("app/page.tsx"),
        "export function Page(){return null}",
    )
    .unwrap();
    reason(
        &run(dir.path(), &["--application"], 2),
        "unknown_loader_export",
    );
    let bad = application(
        "import {lazy} from 'react'; export const L=lazy(async()=>({default:()=>null}));",
        2,
    );
    reason(&bad, "unsupported_loader");
    let unknown = application("import {Fake} from 'react';export const x=Fake();", 2);
    reason(&unknown, "unresolved_or_external");
}

#[test]
fn return_summaries_cross_exports_and_preserve_missing_arguments() {
    let dir = tree(&[
        (
            "app/helpers.ts",
            "export function build(){return {item:{id:1}}} export const id=x=>x;",
        ),
        (
            "app/entry.ts",
            "import {build,id} from './helpers';function read({item:{id}}){return id} const pass=x=>id(x);export function f(){return read(pass(build()))}",
        ),
    ]);
    let good = run(dir.path(), &["--application"], 2);
    let check = checks(&good, "call_pattern")[0];
    assert_eq!(check["returns"].as_array().unwrap().len(), 3);
    assert_eq!(check["status"], "MODEL_CHECKED");
    fs::write(
        dir.path().join("app/helpers.ts"),
        "export function build(){return {item:null}} export const id=x=>x;",
    )
    .unwrap();
    reason(
        &run(dir.path(), &["--application"], 1),
        "nullish_destructuring",
    );
    let missing = application(
        "const id=x=>x;const pass=()=>id();function read({x}){return x} export const f=()=>read(pass(1));",
        1,
    );
    reason(&missing, "nullish_destructuring");
}

#[test]
fn recursive_async_and_default_helpers_cannot_supply_unchecked_data() {
    let r = application(
        "function read({x:{y}}){return y} function loop(a){return loop(a)} async function promise(){return {x:{}}} const id=(a={x:{}})=>a; export const run=()=>[read(loop(1)),read(promise()),read(id())];",
        2,
    );
    let sites = checks(&r, "call_pattern");
    assert_eq!(sites.len(), 3);
    assert!(sites.iter().all(|s| s["status"] == "UNSUPPORTED"));
}

#[test]
fn hook_state_tracks_symbol_identity_and_all_setter_uses() {
    let r = application(
        "import {useState as init} from 'react'; export function UI(){const [on,set]=init(false);function toggle(){set(p=>!p)} function shadow(set){set(null)}return <button onClick={toggle}>{on}</button>}",
        2,
    );
    let hook = checks(&r, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED");
    assert_eq!(
        hook["state"]["transitions"][0]["boolean_successors"],
        serde_json::json!([true, false])
    );
    assert_eq!(hook["state"]["transitions"].as_array().unwrap().len(), 1);
    let bad = application(
        "import {useState} from 'react';export function UI(){const [,set]=useState(0);set(x=>x+'1');}",
        1,
    );
    reason(&bad, "primitive_kind_change");
    let escaped = application(
        "import {useState} from 'react'; export function UI(){const [,set]=useState('');return set;}",
        2,
    );
    reason(&escaped, "unresolved_transition");
    let unknown = application(
        "import {useState} from 'react';export const hook=useState;",
        2,
    );
    reason(&unknown, "indirect_framework_reference");
}

#[test]
fn mutable_bindings_require_closed_transition_rules() {
    let ok = application(
        "export function f(){let n=0; n++; n+=1; n*=2; let s='';s+=n; return s}",
        2,
    );
    let states = checks(&ok, "binding_state");
    assert_eq!(states.len(), 2);
    assert!(states.iter().all(|s| s["status"] == "MODEL_CHECKED"));
    let changed = application(
        "export function f(){let n=0; function write(){n='unsafe'}return write}",
        1,
    );
    reason(&changed, "primitive_kind_change");
    let unknown = application("export function f(x:number){let n=0;n+=x;return n}", 2);
    reason(&unknown, "unresolved_transition");
}

#[test]
fn scalar_failure_dominates_successful_sites_and_bad_state_spec() {
    let dir = tree(&[
        ("app/lib.ts", "export const fail=x=>x;"),
        (
            "app/f.ts",
            "import {fail} from './lib';export function run(x){return fail(x)}",
        ),
    ]);
    let report = run(
        dir.path(),
        &[
            "--application",
            "--boolean-reducer",
            "lib.ts",
            "missing.ts",
            "--finite",
        ],
        1,
    );
    assert_eq!(report["phases"]["exports"], "VIOLATED");
    assert_eq!(report["phases"]["sites"], "MODEL_CHECKED");
    assert_eq!(report["phases"]["reducers"], "UNSUPPORTED");
}

#[test]
fn thenable_namespaces_and_exported_setters_receive_no_credit() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/entry.tsx",
            "import {useState,lazy} from 'react'; export const [,set]=useState(false); export const Card=lazy(()=>import('./card'));",
        ),
        (
            "app/card.tsx",
            "export function then(resolve){resolve({default:null})} export default function Card(){return <div/>}",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 2);
    reason(&r, "unknown_loader_export");
    reason(&r, "unmodeled_state_or_binding");
}

#[test]
fn runtime_key_is_removed_even_after_config_substitution() {
    let r = application(
        "import {jsx} from 'react/jsx-runtime';function props(){return {key:{x:1}}}function Card({key:{x}}){return x}export function view(){return jsx(Card,props())}",
        1,
    );
    reason(&r, "nullish_destructuring");
}

const EVENTS: &[&str] = &["--application", "--react-events"];

fn events(body: &str, code: i32) -> Value {
    let dir = tree(&[("app/package.json", PINS), ("app/entry.tsx", body)]);
    run(dir.path(), EVENTS, code)
}

#[test]
fn positional_callbacks_require_all_uses_to_preserve_the_invariant() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/entry.ts",
            "import {useState} from 'react';import {send} from './barrel';export function Page(){const [,set]=useState(false);send('unused',set)}",
        ),
        ("app/barrel.ts", "export {emit as send} from './io';"),
        (
            "app/io.ts",
            "export function emit(label,cb){cb(true);return ()=>cb(false)}",
        ),
    ]);
    let good = run(dir.path(), &["--application"], 2);
    let hook = checks(&good, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED");
    let writes = &hook["state"]["transitions"][0]["dispatch"];
    assert_eq!(writes.as_array().unwrap().len(), 2);
    assert_eq!(writes[0]["via"][0]["input"]["argument"], 1);
    assert_eq!(writes[1]["via"][0]["provider"], "io.js");
    fs::write(
        dir.path().join("app/io.ts"),
        "export function emit(label,cb){cb(true);return ()=>cb(1)}",
    )
    .unwrap();
    let bad = run(dir.path(), &["--application"], 1);
    reason(&bad, "primitive_kind_change");
    assert_eq!(
        checks(&bad, "hook_state")[0]["state"]["transitions"][0]["output"],
        "number"
    );
}

#[test]
fn follows_component_callbacks_across_modules_only_with_the_event_contract() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/entry.tsx",
            "import {useState} from 'react';import {Middle} from './pass';export function Form(){const [,send]=useState(0);return <Middle handle={send}/>;}",
        ),
        (
            "app/pass.tsx",
            "import {Field} from './field';export function Middle({handle: emit}){return <Field update={emit}/>;}",
        ),
        (
            "app/field.tsx",
            "export function Field({update}){return <input onChange={function change(e){update(e.currentTarget.valueAsNumber)}}/>;}",
        ),
    ]);
    let plain = run(dir.path(), &["--application"], 2);
    let linked = run(dir.path(), EVENTS, 2);
    assert_eq!(plain["policy"]["react_events"], false);
    assert_eq!(linked["policy"]["react_events"], true);
    assert_eq!(plain["snapshot"], linked["snapshot"]);
    assert_eq!(
        plain["coverage"]["sites"]["total"],
        linked["coverage"]["sites"]["total"]
    );
    assert_eq!(checks(&plain, "hook_state")[0]["status"], "UNSUPPORTED");
    let hook = checks(&linked, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED");
    let write = &hook["state"]["transitions"][0]["dispatch"][0];
    assert_eq!(write["via"][0]["input"]["prop"], "handle");
    assert_eq!(write["via"][1]["provider"], "field.js");
    assert_eq!(write["event"]["field"], "valueAsNumber");
    fs::write(dir.path().join("app/field.tsx"),"export function Field({update}){return <input onChange={e=>update(e.currentTarget.value)}/>;}").unwrap();
    reason(&run(dir.path(), EVENTS, 1), "primitive_kind_change");
}

#[test]
fn escaped_callbacks_and_recursive_flows_block_approval() {
    let r = events(
        r"
    import {useState} from 'react';
    function first(cb){cb(true);return cb}
    function second(cb){cb(true);leak(arguments)}
    function cycle(cb){cb(true);cycle(cb)}
    function third(cb){cb(true);external(cb)}
    function fourth(cb){cb(true);cb=ignored}
    function fifth(cb){cb(true);const other=cb;other(1)}
    function Wrong({send}){return <input onChange={event=>send(event.target.checked)}/>}
    function Form(){
        const [,a]=useState(false);first(a);
        const [,b]=useState(false);second(b);
        const [,c]=useState(false);cycle(c);
        const [,d]=useState(false);third(d);
        const [,e]=useState(false);fourth(e);
        const [,f]=useState(false);fifth(f);
        const [,g]=useState(false);return <Wrong send={g}/>;
    }",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 7);
    for (i, hook) in hooks.iter().enumerate() {
        if i == 5 {
            assert_eq!(hook["status"], "VIOLATED");
            assert_eq!(hook["reason"], "primitive_kind_change");
            let writes = &hook["state"]["transitions"][0]["dispatch"];
            assert_eq!(writes[0]["output"], "boolean");
            assert_eq!(writes[1]["output"], "number");
        } else {
            assert_eq!(hook["status"], "UNSUPPORTED");
        }
    }
}

#[test]
fn host_evidence_requires_direct_handlers_on_matching_elements() {
    let r = events(
        r#"
    import {useState} from 'react';
    function Form(){
        const [,a]=useState(false);
        const [,b]=useState("");
        const [,c]=useState("");
        const [,d]=useState(0);
        const [,e]=useState(false);
        const [,f]=useState("");
        const [,g]=useState("");
        const [,h]=useState("");
        return <>
          <input onChange={ev=>a(ev.currentTarget.checked)}/>
          <select onChange={ev=>b(ev.currentTarget.value)}/>
          <textarea onInput={ev=>c(ev.currentTarget.value)}/>
          <select onChange={ev=>d(ev.currentTarget.valueAsNumber)}/>
          <input onChange={ev=>{ev=foreign;e(ev.currentTarget.checked)}}/>
          <input is="custom" onInput={ev=>f(ev.currentTarget.value)}/>
          <Custom onChange={ev=>g(ev.currentTarget.value)}/>
          <input onChange={ev=>h(foreign.currentTarget.value)}/>
        </>;
    }"#,
        2,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 8);
    assert_eq!(
        hooks
            .iter()
            .filter(|h| h["status"] == "MODEL_CHECKED")
            .count(),
        3
    );
    assert_eq!(
        hooks
            .iter()
            .filter(|h| h["status"] == "UNSUPPORTED")
            .count(),
        5
    );
}

#[test]
fn prop_aliases_cannot_hide_other_uses_or_duplicate_bindings() {
    let r = events(
        r"
    import {useState} from 'react';
    function Field({changed: emit}){return <button onClick={()=>emit(!anything)}/>}
    function Dupe({changed,changed:alias}){changed(true); alias(0)}
    function Escape({changed}){changed(false);return <Unknown send={changed}/>}
    function Rest({changed,...rest}){changed(false);return rest}
    function Form(){
        const [,a]=useState(false);
        const [,b]=useState(false);
        const [,c]=useState(false);
        const [,d]=useState(false);
        return <><Field changed={a}/><Dupe changed={b}/><Escape changed={c}/><Rest changed={d}/></>;
    }",
        2,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 4);
    assert_eq!(
        hooks
            .iter()
            .filter(|c| c["status"] == "MODEL_CHECKED")
            .count(),
        1
    );
}

#[test]
fn literal_aliases_follow_immutable_symbols_and_signed_numbers_only() {
    let r = application(
        "const initial=-1; const copy=initial;export function f(x:number){let n=copy;n++;let s='';const t='ok';s=t;let m=x;m++;let a=initial;a=x;}",
        2,
    );
    let states = checks(&r, "binding_state");
    assert_eq!(states.len(), 4);
    assert_eq!(
        states
            .iter()
            .filter(|c| c["status"] == "MODEL_CHECKED")
            .count(),
        2
    );
    let bad = application("const a='bad'; export function f(){let n=-1;n=a;}", 1);
    reason(&bad, "primitive_kind_change");
}

#[test]
fn events_require_pinned_client_dependencies_and_do_not_change_other_policies() {
    let dir = tree(&[("app/entry.ts", "export const flip=x=>!x;")]);
    let r = run(dir.path(), EVENTS, 2);
    assert!(r["diagnostic"].as_str().unwrap().contains("19.3.1"));
    run(dir.path(), &["--boundaries", "--react-events"], 2);
    run(dir.path(), &["--compiler", "--react-events"], 2);
}

#[test]
fn callbacks_use_actual_values_from_the_correct_call_frame() {
    let r = events(
        r"
        import {useState as state} from 'react';
        function assign(cb, value){cb(value)}
        function relay(cb){assign(cb, 'ready')}
        function Field({onCommit, preset: v}){return <button onClick={()=>onCommit(v)}/>}
        export function Form(x:number){
            const [,a]=state(0);assign(a,1);
            const [,b]=state(false);assign(b,1);
            const [,c]=state(0);assign(c,x);
            const [,d]=state('');relay(d);
            const [,e]=state(false);return <Field onCommit={e} preset={true}/>;
        }
    ",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 5);
    for (hook, status) in hooks.iter().zip([
        "MODEL_CHECKED",
        "VIOLATED",
        "UNSUPPORTED",
        "MODEL_CHECKED",
        "MODEL_CHECKED",
    ]) {
        assert_eq!(hook["status"], status);
    }
    let write = &hooks[3]["state"]["transitions"][0]["dispatch"][0];
    assert_eq!(write["argument"]["input"]["argument"], 1);
    assert_eq!(write["via"].as_array().unwrap().len(), 2);
    assert_eq!(
        hooks[4]["state"]["transitions"][0]["dispatch"][0]["argument"]["input"]["prop"],
        "preset"
    );
}

#[test]
fn callback_capture_does_not_borrow_a_nested_parameter_or_default() {
    let r = application(
        r"
        import {useState} from 'react';
        function outer(cb,value){function inner(x){cb(x)}inner(null)}
        function escapes(cb){function nested(x){cb(x)}leak(nested);nested(1)}
        function omitted(cb,value=external()){cb(value)}
        function written(cb,value){value=external();cb(value)}
        function run(){
            const [,a]=useState(0);outer(a,1);
            const [,b]=useState(0);omitted(b,void 0);
            const [,c]=useState(0);written(c,1);
            const [,d]=useState(0);escapes(d);
        }
    ",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 4);
    assert_eq!(hooks[0]["status"], "VIOLATED");
    assert_eq!(
        hooks[0]["state"]["transitions"][0]["dispatch"][0]["output"],
        "null"
    );
    assert_eq!(hooks[0]["state"]["sources"][0]["rule"], "argument");
    assert!(hooks[1..].iter().all(|h| h["status"] == "UNSUPPORTED"));
}

#[test]
fn dynamic_code_blocks_individual_state_claims() {
    let r = application(
        r#"
        import {useState} from 'react';
        function run(){
            const [,send]=useState(0);
            send(1);
            let counter=0;
            counter++;
            eval("send('bad'); counter = 'bad'");
        }
    "#,
        2,
    );
    for kind in ["hook_state", "binding_state"] {
        let entries = checks(&r, kind);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0]["status"], "UNSUPPORTED");
        assert_eq!(entries[0]["reason"], "dynamic_state_access");
        assert!(entries[0].get("state").is_none());
    }
}

#[test]
fn exhausted_callback_traversals_cannot_approve_a_partial_list_of_writes() {
    let calls = "cb(1);".repeat(63);
    let r = application(
        &format!(
            "import {{useState}} from 'react';
             function many(cb){{{calls}cb('bad')}}
             function run(){{const [,send]=useState(0);many(send)}}"
        ),
        2,
    );
    assert_eq!(checks(&r, "hook_state")[0]["status"], "UNSUPPORTED");
}

#[test]
fn optional_state_retains_its_own_empty_value_and_exactly_one_payload_kind() {
    let r = application(
        r"
        import {useState} from 'react';
        function assign(cb, x){cb(x)}
        function run(x){
            const [,a]=useState();a({id:x});a(undefined);
            const [,b]=useState(null);b([x]);b(null);
            const [,c]=useState(null);assign(c,1);c(null);
            const [,d]=useState(null);d('message');d(false);
            const [,e]=useState();e(0);e(null);
            const [,f]=useState(null);f(null);
            const [,g]=useState(null);g(x);g(null);
            const [,h]=useState(0);h(null);
            const [,j]=useState(null);j(1);j(prev=>prev+1);
            const [,k]=useState();k(undefined);k(opaque());
            const [,l]=useState(null);l(1);l(prev=>prev && 'wrong');
        }
        ",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 11);
    for (i, (empty, kind)) in [
        ("undefined", "record"),
        ("null", "array"),
        ("null", "number"),
    ]
    .iter()
    .enumerate()
    {
        assert_eq!(hooks[i]["status"], "MODEL_CHECKED");
        assert_eq!(hooks[i]["state"]["initial_empty"], *empty);
        assert_eq!(hooks[i]["state"]["invariant"], *kind);
    }
    for i in [3, 4, 7] {
        assert_eq!(hooks[i]["status"], "VIOLATED");
    }
    assert_eq!(hooks[8]["status"], "MODEL_CHECKED");
    assert_eq!(hooks[8]["state"]["initial_empty"], "null");
    assert_eq!(hooks[8]["state"]["invariant"], "number");
    assert_eq!(hooks[8]["state"]["transitions"][1]["output"], "number");
    for i in [5, 6, 9, 10] {
        assert_eq!(hooks[i]["status"], "UNSUPPORTED");
    }
}

#[test]
fn empty_locals_do_not_establish_types_from_annotations_or_loop_bindings() {
    let r = application(
        r"
        function run(xs,x:number,undefined,NaN){
            let a;a=1;a=void 0;
            let b=null;b={a};b=null;
            let c;c=x;
            let d=null;d=[];
            let e;e=null;e=opaque();
            let f=undefined;f=1;
            let g=NaN;g=1;
            for(let item of xs){item=1}
            for(let name in xs){name=1}
        }
    ",
        1,
    );
    let states = checks(&r, "binding_state");
    assert!(states.len() >= 7);
    assert_eq!(
        states
            .iter()
            .filter(|c| c["status"] == "MODEL_CHECKED")
            .count(),
        3
    );
    assert_eq!(states[2]["status"], "UNSUPPORTED");
    assert_eq!(states[4]["status"], "VIOLATED");
    assert_eq!(
        states[4]["state"]["transitions"][0]["reason"],
        "incompatible_kind"
    );
    for c in states.iter().skip(5) {
        assert_eq!(c["status"], "UNSUPPORTED");
    }
}

#[test]
fn outer_kind_is_inductive_without_inferring_mutable_fields_or_coercion_targets() {
    let r = application(
        r"
        import {useState} from 'react';
        function view(x) {
            const [,a]=useState([]);a(old=>[...old,x]);
            const [,b]=useState({x});b(old=>({...old,x}));
            const [,c]=useState([]);c({});
            const [,d]=useState({});d(x);
            const [,e]=useState(0);e(-{valueOf(){return 1n}});
            const rows=[x];const n=rows.length;
            const [,f]=useState(n);f(x>>>0);
            const [,g]=useState('');g(x&&'text');
            const [,h]=useState('');h(null??'text');
            const [,j]=useState(0);j(x.length);
        }
    ",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 9);
    assert_eq!(hooks[2]["reason"], "state_kind_change");
    for i in [0, 1, 5, 7] {
        assert_eq!(hooks[i]["status"], "MODEL_CHECKED");
    }
    for i in [3, 4, 6, 8] {
        assert_eq!(hooks[i]["status"], "UNSUPPORTED");
    }
}

#[test]
fn selection_follows_all_rows_of_the_correct_call_and_records_its_origin() {
    let r = application(
        r"
        import {useState} from 'react';
        function render(send,rows){return rows.map(row=>()=>send(row.code))}
        function choose(send,rows){const hit=rows.find(r=>r.on); if(hit)send(hit.code)}
        function run(x){
            const [,a]=useState(0);render(a,[{code:1},{code:2}]);
            const [,b]=useState(0);render(b,[{code:'1'},{code:'2'}]);
            const [,c]=useState(0);render(c,[{code:1},{code:'2'}]);
            const [,d]=useState(0);choose(d,[{code:1,on:x},{code:2,on:false}]);
            const [,e]=useState(0);choose(e,[{code:1,on:x},{code:2}]);
            const [,f]=useState(0);render(f,[{code:1},,{code:2}]);
            const [,g]=useState(0);render(g,[{get code(){return 1}}]);
            const [,h]=useState(0);render(h,[{code:1},...x]);
            const [,j]=useState(0);render(j,x);
        }
    ",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 9);
    for (i, op) in [(0, "map"), (3, "find")] {
        assert_eq!(hooks[i]["status"], "MODEL_CHECKED");
        let evidence = &hooks[i]["state"]["transitions"][0]["dispatch"][0]["selection"];
        assert_eq!(evidence["operation"], op);
        assert_eq!(evidence["input"]["argument"], 1);
        assert_eq!(evidence["length"], 2);
        assert_eq!(evidence["field"], "code");
    }
    assert_eq!(hooks[1]["status"], "VIOLATED");
    for i in [2, 4, 5, 6, 7, 8] {
        assert_eq!(hooks[i]["status"], "UNSUPPORTED");
    }
}

#[test]
fn collection_credit_requires_fresh_inputs_and_non_escaping_reads() {
    let r = application(
        r"
        import {useState} from 'react';
        function mutate(send,rows){rows.map(r=>{r.x='bad';send(r.x)})}
        function leak(send,rows){rows.map(r=>{external(r);send(r.x)})}
        function replace(send,rows){rows.push({x:'bad'});rows.map(r=>send(r.x))}
        function alias(send,rows){const a=rows;rows.map(r=>send(r.x));return a}
        function indirect(send,rows){rows.map(function f(r){external(f);send(r.x)})}
        function receiver(send,rows){rows.map(r=>{r.method();send(r.x)})}
        function selected(send,rows){const r=rows.find(x=>true); if(r){external(r);send(r.x)}}
        function extra(send,rows){rows.map((r,i,a)=>{external(a);send(r.x)})}
        function escape(send,rows){rows.map(function(r){external(arguments);send(r.x)})}
        function missing(send,rows){const r=rows.find(x=>false);send(r?.x)}
        function view(){
            const [,a]=useState(0);mutate(a,[{x:1}]);
            const [,b]=useState(0);leak(b,[{x:1}]);
            const [,c]=useState(0);replace(c,[{x:1}]);
            const [,d]=useState(0);alias(d,[{x:1}]);
            const [,e]=useState(0);indirect(e,[{x:1}]);
            const [,f]=useState(0);receiver(f,[{x:1,method:function(){this.x='bad'}}]);
            const [,g]=useState(0);selected(g,[{x:1}]);
            const [,h]=useState(0);extra(h,[{x:1}]);
            const [,j]=useState(0);escape(j,[{x:1}]);
            const [,k]=useState(0);missing(k,[{x:1}]);
        }
    ",
        2,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 10);
    assert!(hooks.iter().all(|h| h["status"] == "UNSUPPORTED"));
}

#[test]
fn component_collections_require_the_event_policy_and_guarded_binding_links() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/row.tsx",
            r"export function Picker({onSelect:send,items:rows}){
            return rows.map(function render(row){return <button onClick={()=>send(row.key)}>{row.label}</button>})
        }",
        ),
        (
            "app/entry.tsx",
            r"import {useState} from 'react'; import {Picker} from './row';
        export function App(x){const [,send]=useState('');return <Picker items={[{key:'a',label:x},{key:'b',label:x}]} onSelect={send}/>}",
        ),
    ]);
    let plain = run(dir.path(), &["--application"], 2);
    assert_eq!(checks(&plain, "hook_state")[0]["status"], "UNSUPPORTED");
    let r = run(dir.path(), EVENTS, 2);
    let hook = checks(&r, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED");
    let write = &hook["state"]["transitions"][0]["dispatch"][0];
    assert_eq!(write["selection"]["input"]["prop"], "items");
    assert_eq!(write["via"][0]["provider"], "row.js");
}

#[test]
fn collection_and_expression_limits_never_credit_a_prefix() {
    let rows = "{n:1},".repeat(64);
    let mut aliases = String::new();
    for n in 1..=48 {
        use std::fmt::Write;
        write!(aliases, "const v{n}=v{};", n - 1).unwrap();
    }
    let r = application(
        &format!(
            "import {{useState}} from 'react';
        function choose(cb,rows){{rows.map(item=>cb(item.n))}}
        function run(){{
            const v0=1;{aliases}
            const [,a]=useState(0);choose(a,[{rows}]);
            const [,b]=useState(0);choose(b,[{rows}{{n:'wrong'}}]);
            const [,c]=useState(0);c(v48);
        }}"
        ),
        2,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 3);
    assert_eq!(hooks[0]["status"], "MODEL_CHECKED");
    assert_eq!(hooks[1]["status"], "UNSUPPORTED");
    assert_eq!(hooks[2]["status"], "UNSUPPORTED");
}

#[test]
fn state_values_follow_linked_bindings_and_all_normal_exits() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/lib.ts",
            "export const seed='start'; export const identity=x=>x;",
        ),
        ("app/api.ts", "export {seed,identity as read} from './lib';"),
        (
            "app/entry.ts",
            "import {useState} from 'react';import {seed,read} from './api';
        function choose(x,flag){if(flag) return read(x); if(!x) throw 0; const y=read(x); return y}
        export function App(flag){const [,send]=useState(seed);send(prev=>choose(prev,flag))}",
        ),
    ]);
    let report = run(dir.path(), &["--application"], 2);
    let site = checks(&report, "hook_state")[0];
    assert_eq!(site["status"], "MODEL_CHECKED");
    let sources = site["state"]["sources"].as_array().unwrap();
    for (file, rule) in [
        ("lib.js", "binding"),
        ("lib.js", "return"),
        ("entry.js", "return"),
    ] {
        assert!(
            sources
                .iter()
                .any(|s| s["module"] == file && s["rule"] == rule)
        );
    }
    fs::write(
        dir.path().join("app/lib.ts"),
        "export const seed='start'; export const identity=x=>42;",
    )
    .unwrap();
    let changed = run(dir.path(), &["--application"], 1);
    let check = checks(&changed, "hook_state")[0];
    assert_eq!(check["state"]["transitions"][0]["output"], "number");
    assert_eq!(check["status"], "VIOLATED");
}

#[test]
fn unsupported_results_never_become_state_facts() {
    let report = application(
        "import {useState} from 'react';
        function mixed(x){if(x)return 0;return false}
        function missing(x){if(x)return 0}
        function cleanup(){try{return 0}finally{return 'bad'}}
        function recurse(x){return recurse(x)}
        function changed(x){x=opaque();return x}
        function withDefault(x=opaque()){return x}
        async function* promise(){yield 0}
        function replace(){return 1} replace=opaque;
        export function run(x:number){
            const [,a]=useState(0);a(mixed(x));
            const [,b]=useState(0);b(missing(x));
            const [,c]=useState(0);c(cleanup());
            const [,d]=useState(0);d(recurse(x));
            const [,e]=useState(0);e(changed(1));
            const [,f]=useState(0);f(withDefault());
            const [,g]=useState(0);g(promise());
            const [,h]=useState(0);h(replace());
            const [,i]=useState(0);i(x);
            const [,j]=useState(0);j(mixed(...[1]));
        }",
        2,
    );
    let hooks = checks(&report, "hook_state");
    assert_eq!(hooks.len(), 10);
    assert!(
        hooks.iter().all(|c| c["status"] == "UNSUPPORTED"),
        "{hooks:?}"
    );
}

#[test]
fn closed_inputs_require_unanimous_calls_and_no_escape() {
    let report = application(
        "import {useState} from 'react';
        function a(x){const [,set]=useState(0);set(x)}a(1);a(2);
        function b(x){const [,set]=useState(0);set(x)}b(1);b(false);
        function c(x){const [,set]=useState(0);set(x)}c(1);leak(c);
        export function d(x:number){const [,set]=useState(0);set(x)}d(1);
        function e(x){const [,set]=useState(0);set(x)}e(1);export {e};
        function f(x){const [,set]=useState(0);set(x)}f(1);f();
        function g(x){const [,set]=useState(0);set(x)}g(1);export default g;",
        2,
    );
    let hooks = checks(&report, "hook_state");
    assert_eq!(hooks.len(), 7);
    assert_eq!(hooks[0]["status"], "MODEL_CHECKED");
    assert_eq!(hooks[0]["state"]["sources"][1]["rule"], "argument");
    assert!(
        hooks[1..].iter().all(|c| c["status"] == "UNSUPPORTED"),
        "{hooks:?}"
    );
}

#[test]
fn seeded_invariants_support_chains_and_simultaneous_induction() {
    let report = application(
        "import {useState} from 'react';
        function zero(){return 0}
        export function run(){
            const [count,send]=useState(zero);send(prev=>prev+1);
            let second=0;second=count;
            let third=0;third=second;
            let fourth=0;fourth=third;
            let x=0,y=0;x=y;y=x;
            const [maybe,put]=useState(null);put(0);
            let other=0;other=maybe;
        }",
        2,
    );
    let slots = checks(&report, "binding_state");
    assert_eq!(slots.len(), 6);
    for s in &slots[..5] {
        assert_eq!(s["status"], "MODEL_CHECKED", "{s}");
        assert_eq!(s["state"]["sources"][0]["rule"], "state");
    }
    assert_eq!(slots[5]["status"], "UNSUPPORTED");
}

#[test]
fn global_results_need_explicit_standard_bindings() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/entry.ts",
            "import {useState} from 'react';
        export function run(x) {
            const [,send]=useState(Number.MAX_SAFE_INTEGER);send(Math.min(x,Date.now()));
            const [,ok]=useState(true);ok(Array.isArray(x));
            const [,text]=useState('');text(String(x).trim());
            const [,rows]=useState([]);rows(Object.entries(x));
            const [,big]=useState(0n);big(BigInt(x));
        }
        function shadow(Math){const [,set]=useState(0);set(Math.min())}
        function fake(x){const [,set]=useState('');set(x.trim())}
        function custom(x){const [,set]=useState('');set('x'.replace(x,'y'))}",
        ),
    ]);
    let off = run(dir.path(), &["--application"], 2);
    assert_eq!(off["policy"]["standard_globals"], false);
    assert!(
        checks(&off, "hook_state")
            .iter()
            .all(|s| s["status"] == "UNSUPPORTED")
    );
    let on = run(dir.path(), &["--application", "--standard-globals"], 2);
    assert_eq!(on["policy"]["standard_globals"], true);
    let hooks = checks(&on, "hook_state");
    assert_eq!(hooks.len(), 8);
    for s in &hooks[..5] {
        assert_eq!(s["status"], "MODEL_CHECKED", "{s}");
        assert_eq!(s["state"]["sources"][0]["rule"], "global");
    }
    assert!(hooks[5..].iter().all(|s| s["status"] == "UNSUPPORTED"));
    run(dir.path(), &["--boundaries", "--standard-globals"], 2);
}

#[test]
fn bigints_and_lazy_initializers_are_distinct_from_numbers() {
    let report = application(
        "import {useState} from 'react';
        export function run(){
            const [,set]=useState(()=>-1n);set(n=>~(n+1n));set(()=>2n);
            let bits=0n;bits++;bits^=7n;
            const [,change]=useState(function init(){return 1n});change(1);
        }",
        1,
    );
    let hooks = checks(&report, "hook_state");
    assert_eq!(hooks[0]["status"], "MODEL_CHECKED");
    assert_eq!(hooks[0]["state"]["invariant"], "bigint");
    assert_eq!(hooks[1]["status"], "VIOLATED");
    assert_eq!(
        checks(&report, "binding_state")[0]["status"],
        "MODEL_CHECKED"
    );
}

#[test]
fn linked_lazy_selection_tracks_provider_and_rejects_thenables() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/lib/load.ts", "export const load=()=>import('./view');"),
        (
            "app/lib/view.ts",
            "export function Panel({data:{id}}){return id}",
        ),
        ("app/index.ts", "export {load as open} from './lib/load';"),
        (
            "app/entry.tsx",
            "import {lazy} from 'react';import {open} from './index';
        const View=lazy(async()=>{const ns=await open();return {default:ns.Panel}});
        export function App(){return <View data={null}/>;}",
        ),
    ]);
    let bad = run(dir.path(), &["--application"], 1);
    assert_eq!(checks(&bad, "loader")[0]["provider"][0], "lib/view.js");
    reason(&bad, "nullish_destructuring");
    fs::write(
        dir.path().join("app/lib/view.ts"),
        "export function then(f){f({})} export function Panel(){return 1}",
    )
    .unwrap();
    let opaque = run(dir.path(), &["--application"], 2);
    reason(&opaque, "unknown_loader_export");
    reason(&opaque, "unknown_component");
}

#[test]
fn outer_shape_cannot_authorize_nested_reads_or_host_spreads() {
    let report = application(
        "function Flat({a,b=0}){return b}
        function Deep({a:{b}}){return b}
        function consume([first]){return first}
        export function render(props){
            const opts={a:null};
            Flat(opts);Deep(opts);const list=[1];consume(list);
            return <><Flat {...props}/><Deep {...props}/><input {...props}/></>
        }",
        2,
    );
    for kind in ["jsx_component", "call_pattern"] {
        let checks = checks(&report, kind);
        assert_eq!(checks[0]["status"], "MODEL_CHECKED");
        assert!(checks[1..].iter().all(|c| c["status"] == "UNSUPPORTED"));
    }
    assert_eq!(checks(&report, "jsx_host")[0]["status"], "UNSUPPORTED");
}

#[test]
fn client_imports_require_exact_versions_and_the_entire_requested_interface() {
    let source =
        "import {createPortal} from 'react-dom';import {useRouter,notFound} from 'next/navigation';
        import Form from 'next/form';import {unknown,useEffect} from 'react';
        export function run(){return [createPortal,useRouter,notFound,Form,unknown,useEffect]}";
    let dir = tree(&[
        (
            "app/package.json",
            r#"{"dependencies":{"react":"19.3.1","react-dom":"19.3.1","next":"16.5.0"}}"#,
        ),
        ("app/entry.ts", source),
    ]);
    let report = run(dir.path(), &["--application"], 2);
    for rule in [
        "next_component_export",
        "react_dom_client_exports",
        "next_navigation_exports",
        "unresolved_or_external",
    ] {
        assert!(
            checks(&report, "module")
                .iter()
                .any(|c| c["reason"] == rule)
        );
    }
    fs::write(
        dir.path().join("app/package.json"),
        r#"{"dependencies":{"react":"19.3.1","react-dom":"^19.3.1","next":"16.5.1"}}"#,
    )
    .unwrap();
    let drift = run(dir.path(), &["--application"], 2);
    assert!(
        checks(&drift, "module")
            .iter()
            .all(|s| s["status"] == "UNSUPPORTED")
    );
}

#[test]
fn evaluation_can_replace_a_remote_loader_or_return_provider() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/view.ts", "export function Panel(){return 1}"),
        (
            "app/helper.ts",
            "export function load(){return import('./view')} export function value(){return 1} eval('load=other;value=bad');",
        ),
        (
            "app/entry.tsx",
            "import {load,value} from './helper';import {lazy,useState} from 'react';
          const Panel=lazy(async()=>{const m=await load();return {default:m.Panel}});
          export function App(){const [,set]=useState(0);set(value());return <Panel/>}",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 2);
    for kind in ["loader", "hook_state", "jsx_component"] {
        assert_eq!(checks(&r, kind)[0]["status"], "UNSUPPORTED");
    }
}

#[test]
fn startup_checks_static_index_names_and_each_property_value() {
    let dir = tree(&[
        (
            "app/good.ts",
            "export const x={0:'a',1e2:{0xff:0},4294967294: true}",
        ),
        ("app/user.ts", "import {x} from './good'; export const y=x;"),
        ("app/collision.ts", "export const x={0x10:true,'16':false}"),
        ("app/key.ts", "export const x={[1]:false}"),
        ("app/value.ts", "export const x={1:explode()}"),
        ("app/getter.ts", "export const x={get 1(){ throw 0 }}"),
        ("app/fraction.ts", "export const x={0.1:false}"),
        ("app/large.ts", "export const x={4294967295:false}"),
        ("app/proto.ts", "export const x={1:2,__proto__:null}"),
    ]);
    let r = run(
        dir.path(),
        &["--application", "--require-initialization"],
        2,
    );
    let row = |p: &str| &r["project"]["modules"][format!("{p}.js")]["initialization"];
    assert_eq!(row("good")["properties"], 4);
    assert_eq!(row("user")["closure"], "MODEL_CHECKED");
    for p in [
        "collision",
        "key",
        "value",
        "getter",
        "fraction",
        "large",
        "proto",
    ] {
        assert_eq!(row(p)["local"], "UNSUPPORTED", "{p}");
    }
}

#[test]
fn startup_checks_order_identity_and_transitive_dependencies() {
    let dir = tree(&[
        ("app/helper.ts", "export function id(x){return x}"),
        ("app/barrel.ts", "export {id as alias} from './helper'"),
        (
            "app/start.ts",
            "import {alias} from './barrel'; export const data=alias([{x:1}]);",
        ),
        ("app/a.ts", "import './b'; export const a=0;"),
        ("app/b.ts", "import './a'; export const b=1;"),
        (
            "app/missing.ts",
            "import {absent} from './helper'; export default absent;",
        ),
        ("app/external.ts", "import 'unknown';"),
        ("app/tdz.ts", "const a=b; const b=0;"),
        (
            "app/deferred.ts",
            "export function lazy(){return import('./tdz')}",
        ),
        ("app/throw.ts", "throw 4;"),
        ("app/eager.ts", "await 0;"),
        ("app/blocked.ts", "import './throw';"),
        ("app/self.ts", "const a=a;"),
        ("app/intrinsic.ts", "export const keys=new Set(['k']);"),
        (
            "app/shadow.ts",
            "function Set(x){ throw x } export const keys=new Set([]);",
        ),
        (
            "app/async.ts",
            "async function id(x){return x} export const y=id(1);",
        ),
    ]);
    let base = run(dir.path(), &["--application"], 2);
    assert!(base["phases"].get("initialization").is_none());
    assert_eq!(
        base["project"]["modules"]["intrinsic.js"]["initialization"]["local"],
        "UNSUPPORTED"
    );
    let args = [
        "--application",
        "--standard-globals",
        "--require-initialization",
    ];
    let result = run(dir.path(), &args, 2);
    assert_eq!(result["phases"]["initialization"], "UNSUPPORTED");
    let modules = &result["project"]["modules"];
    let row = |p: &str| &modules[format!("{p}.js")]["initialization"];
    for key in ["start", "helper", "barrel", "deferred", "intrinsic"] {
        assert_eq!(row(key)["closure"], "MODEL_CHECKED", "{key} {}", row(key));
    }
    assert_eq!(row("start")["identities"][0][1], "helper.js");
    assert!(row("start")["order"].as_u64() > row("barrel")["order"].as_u64());
    assert_eq!(row("start")["allocations"], 2);
    for key in ["a", "b", "missing", "external", "blocked"] {
        assert_eq!(row(key)["local"], "MODEL_CHECKED", "{key}");
        assert_eq!(row(key)["closure"], "UNSUPPORTED", "{key}");
        assert!(row(key).get("order").is_none());
    }
    for key in ["throw", "eager", "tdz", "self", "shadow", "async"] {
        assert_eq!(row(key)["local"], "UNSUPPORTED", "{key}");
        assert!(row(key)["span"].is_array());
    }
    fs::write(
        dir.path().join("app/helper.ts"),
        "export function id(x){log(x);return x}",
    )
    .unwrap();
    let after = run(dir.path(), &args, 2);
    assert_eq!(
        after["project"]["modules"]["start.js"]["initialization"]["reason"],
        "unverified_initializer_call"
    );
}

#[test]
fn heap_reads_require_stable_own_data_through_every_alias() {
    let r = application(
        r"
        import {useState} from 'react';
        const obj={x:1}; const alias=obj; const {x:n}=alias; const list=[1];
        export function F(){
            const [,a]=useState(0); a(n);
            const [,b]=useState(0); b(list[0]);
            const [,d]=useState(0); d(alias['x']);
            const [,c]=useState(''); c(obj.x);
        }",
        1,
    );
    let rows = checks(&r, "hook_state");
    assert_eq!(rows.len(), 4);
    for row in &rows[..3] {
        assert_eq!(row["status"], "MODEL_CHECKED", "{row}");
        assert!(
            row["state"]["sources"]
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s["rule"] == "field")
        );
    }
    assert_eq!(rows[3]["status"], "VIOLATED");
    let mut src = String::from("import {useState} from 'react';");
    for (i, body) in [
        "const o={x:1};const copy=o;copy.x='';",
        "const o={x:1};delete o.x;",
        "const o={x:1};escape(o);",
        "const o={x:1};const a=o;leak(a);",
        "const o={x:1};const z=o.missing;",
        "const o={x:1};const {missing}=o;",
        "const o={x:1,m(){this.x=false}};o.m();",
        "const o={get x(){return 1}};",
        "const o={x:1,x:2};",
        "const o={x:1,__proto__:null};",
    ]
    .iter()
    .enumerate()
    {
        use std::fmt::Write;
        let _ = write!(
            src,
            "function f{i}(){{{body} const [,set]=useState(0);set(o.x)}}"
        );
    }
    src.push_str(
        "export const external={x:1};function last(){const [,set]=useState(0);set(external.x)}",
    );
    let r = application(&src, 2);
    let rows = checks(&r, "hook_state");
    assert_eq!(rows.len(), 11);
    for row in rows {
        assert_eq!(row["status"], "UNSUPPORTED", "{row}");
    }
}

#[test]
fn heap_and_platform_rules_are_independently_gated() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/lib.ts", "export const data=Object.freeze({value:1});"),
        (
            "app/entry.tsx",
            r"
    import {useState} from 'react'; import {data} from './lib';
    export function F(){
        const [,a]=useState(0);a(data.value);
        const [list,b]=useState([]);b(list.map(x=>x));b(p=>p.slice(1));
        const [,c]=useState(0);c(window.setTimeout(handler));
        const [,d]=useState(new Map());d(new Map());
    }
    function G(window, Object, Map){
        const v=Object.freeze({x:1});
        const [,a]=useState(0);a(v.x);
        const [,b]=useState(0);b(window.setTimeout(handler));
        const [,c]=useState(new Map());c(new Map());
    }",
        ),
    ]);
    let args = [
        "--application",
        "--standard-globals",
        "--standard-collections",
        "--browser-globals",
    ];
    for n in 1..=4 {
        let report = run(dir.path(), &args[..n], 2);
        let rows = checks(&report, "hook_state");
        assert_eq!(rows.len(), 7);
        for (r, threshold) in rows.iter().zip([2, 3, 4, 2, 5, 5, 5]) {
            assert_eq!(
                r["status"],
                if n >= threshold {
                    "MODEL_CHECKED"
                } else {
                    "UNSUPPORTED"
                },
                "{n} {r}"
            );
        }
    }
    let bad = tree(&[
        ("app/package.json", PINS),
        (
            "app/bad.ts",
            "import {useState} from 'react'; function f(){ const [xs,set]=useState([]); set(xs.join()); const [,map]=useState(new Map());map(new Set()) }",
        ),
    ]);
    let r = run(bad.path(), &args, 1);
    assert_eq!(r["coverage"]["sites"]["violated"], 2);
}

#[test]
fn jsx_forwarding_requires_known_consumers_and_no_escape() {
    let component = "export function Box(props){return <div {...props}/>}";
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/box.tsx", component),
        (
            "app/main.tsx",
            "import {Box} from './box'; export const view=<Box/>;export const second=<Box title='a'/>;",
        ),
    ]);
    let args = ["--application", "--closed-jsx"];
    let before = run(dir.path(), &args[..1], 2);
    assert_eq!(checks(&before, "jsx_host")[0]["status"], "UNSUPPORTED");
    let r = run(dir.path(), &args, 2);
    let host = checks(&r, "jsx_host")[0];
    assert_eq!(host["reason"], "forwarded_host_content");
    assert_eq!(host["callers"].as_array().unwrap().len(), 2);
    for other in [
        "<Box {...props}/>",
        "<Box dangerouslySetInnerHTML={html}/>",
        "<Box is='x'/>",
        "send(Box)",
        "import('./box')",
        "import * as ns from './box'; send(ns)",
    ] {
        fs::write(
            dir.path().join("app/main.tsx"),
            format!("import {{Box}} from './box'; const first=<Box/>;{other};"),
        )
        .unwrap();
        let r = run(dir.path(), &args, 2);
        assert_eq!(
            checks(&r, "jsx_host")[0]["status"],
            "UNSUPPORTED",
            "{other}"
        );
    }
    fs::write(
        dir.path().join("app/main.tsx"),
        "import {Box} from './box'; const first=<Box/>;",
    )
    .unwrap();
    for source in [
        "arguments[0].dangerouslySetInnerHTML=html;return <div {...props}/>",
        "return <input {...props} children={bad}/>",
        "escape(props);return <div {...props}/>",
    ] {
        fs::write(
            dir.path().join("app/box.tsx"),
            format!("export function Box(props){{{source}}}"),
        )
        .unwrap();
        let r = run(dir.path(), &args, 2);
        assert_ne!(
            checks(&r, "jsx_host")[0]["reason"],
            "forwarded_host_content",
            "{source}"
        );
    }
}

#[test]
fn application_proof_is_bound_to_policy_and_source_without_upgrading_status() {
    let dir = tree(&[
        ("app/id.ts", "export function id(x){return x}"),
        (
            "app/main.ts",
            "import {id} from './id'; export const data=id(1); let x=1; function step(){x=2}",
        ),
    ]);
    let args = [
        "--application",
        "--require-initialization",
        "--check-lean",
        "proof.lean",
    ];
    let r = run(
        dir.path(),
        &[
            "--application",
            "--require-initialization",
            "--emit-lean",
            "proof.lean",
        ],
        2,
    );
    assert_eq!(r["status"], "UNSUPPORTED", "{r}");
    let proof = &r["proof_artifacts"][0];
    assert_eq!(proof["edges"], 1);
    assert_eq!(proof["state_sites"], 1);
    assert_eq!(proof["theorems"], 3);
    assert_eq!(proof["axioms"], serde_json::json!([]));
    let replay = run(dir.path(), &args, 2);
    assert_eq!(r["proof_artifacts"], replay["proof_artifacts"]);
    let drift = run(
        dir.path(),
        &["--application", "--check-lean", "proof.lean"],
        2,
    );
    assert_eq!(drift["status"], "INCONCLUSIVE");
    let path = dir.path().join("proof.lean");
    let original = fs::read_to_string(&path).unwrap();
    fs::write(&path, format!("{original}\n#eval IO.println 0")).unwrap();
    let changed = run(dir.path(), &args, 2);
    assert!(
        changed["diagnostic"]
            .as_str()
            .unwrap()
            .contains("regenerated")
    );
    fs::write(&path, original).unwrap();
    fs::write(
        dir.path().join("app/id.ts"),
        "export function id(y){return y}",
    )
    .unwrap();
    assert_eq!(run(dir.path(), &args, 2)["status"], "INCONCLUSIVE");
}

#[test]
fn direct_object_spreads_establish_only_the_outer_binding() {
    let r = application(
        r"
        function direct({x}){return x}
        function nested({x:{y}}){return y}
        function run(input){
            direct({...input});
            nested({...input});
            direct({get x(){throw 1}});
            direct({__proto__:input});
            direct({[input]:1});
        }",
        2,
    );
    let rows = checks(&r, "call_pattern");
    assert_eq!(rows.len(), 5);
    assert_eq!(rows[0]["status"], "MODEL_CHECKED");
    for row in &rows[1..] {
        assert_eq!(row["status"], "UNSUPPORTED", "{row}");
    }
}

#[test]
fn requested_application_proof_gates_success_and_rejects_empty_tables() {
    let dir = tree(&[("app/id.ts", "export function id(x){return x}")]);
    let args = [
        "--application",
        "--require-initialization",
        "--emit-lean",
        "proof.lean",
    ];
    assert_eq!(run(dir.path(), &args[..2], 0)["status"], "MODEL_CHECKED");
    assert_eq!(run(dir.path(), &args, 2)["status"], "INCONCLUSIVE");
    assert!(!dir.path().join("proof.lean").exists());
    fs::write(
        dir.path().join("app/use.ts"),
        "import {id} from './id';export function copy(x){return id(x)}",
    )
    .unwrap();
    let r = run(dir.path(), &args, 0);
    assert_eq!(r["proof_artifacts"][0]["theorems"], 1);
    assert_eq!(r["phases"]["initialization"], "MODEL_CHECKED");
    assert_eq!(run(dir.path(), &args, 2)["status"], "INCONCLUSIVE");
}

#[test]
fn framework_startup_distinguishes_registered_and_invoked_loaders() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/panel.tsx", "export function Panel(){return <p>ok</p>}"),
        (
            "app/register.ts",
            "import dynamic from 'next/dynamic';export const Panel=dynamic(async()=>{const m=await import('./panel');return m.Panel});",
        ),
        ("app/consumer.ts", "export {Panel} from './register';"),
        (
            "app/unknown.ts",
            "import {extra} from 'react';export const use=extra",
        ),
        (
            "app/missing.ts",
            "import dynamic from 'next/dynamic';export const X=dynamic(()=>import('./absent'))",
        ),
        (
            "app/shadow.ts",
            "function dynamic(f){f()} export const X=dynamic(()=>import('./panel'));",
        ),
        (
            "app/eager.ts",
            "import {useId} from 'react';export const id=useId()",
        ),
        ("app/side.ts", "import 'react';"),
    ]);
    let base = run(
        dir.path(),
        &["--application", "--require-initialization"],
        2,
    );
    let pre = run(
        dir.path(),
        &[
            "--application",
            "--framework-startup",
            "--require-initialization",
        ],
        2,
    );
    let args = [
        "--application",
        "--framework-startup",
        "--deferred-loaders",
        "--require-initialization",
        "--emit-lean",
        "host.lean",
    ];
    let post = run(dir.path(), &args, 2);
    let project = &post["project"]["modules"];
    assert_eq!(
        base["project"]["modules"]["panel.js"]["initialization"]["closure"],
        "UNSUPPORTED"
    );
    assert_eq!(
        pre["project"]["modules"]["panel.js"]["initialization"]["closure"],
        "MODEL_CHECKED"
    );
    assert_eq!(
        pre["project"]["modules"]["register.js"]["initialization"]["local"],
        "UNSUPPORTED"
    );
    assert_eq!(
        project["register.js"]["initialization"]["host_requests"],
        serde_json::json!([0])
    );
    assert_eq!(
        project["register.js"]["initialization"]["deferred"][0][1],
        "panel.js"
    );
    assert_eq!(
        project["consumer.js"]["initialization"]["closure"],
        "MODEL_CHECKED"
    );
    for key in ["unknown", "missing", "shadow", "eager", "side"] {
        assert_eq!(
            project[format!("{key}.js")]["initialization"]["closure"],
            "UNSUPPORTED",
            "{key}"
        );
    }
    assert_eq!(post["proof_artifacts"][0]["host_edges"], 2, "{post}");
    assert_eq!(post["proof_artifacts"][0]["edges"], 3);
    let drift = run(
        dir.path(),
        &[
            "--application",
            "--framework-startup",
            "--require-initialization",
            "--check-lean",
            "host.lean",
        ],
        2,
    );
    assert_eq!(drift["status"], "INCONCLUSIVE");
}

#[test]
fn additional_profiles_require_their_prerequisites() {
    let dir = tree(&[("app/entry.ts", "export function id(x){return x}")]);
    let unpinned = run(dir.path(), &["--application", "--framework-startup"], 2);
    assert!(unpinned.get("project").is_none());
    assert!(
        unpinned["diagnostic"]
            .as_str()
            .unwrap()
            .contains("requires react")
    );
    let incomplete = run(dir.path(), &["--application", "--closed-collections"], 2);
    assert!(incomplete.get("project").is_none());
    assert!(
        incomplete["diagnostic"]
            .as_str()
            .unwrap()
            .contains("require standard collections")
    );
    let invalid = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(dir.path())
        .args([
            "verify",
            "--root",
            "app",
            "--application",
            "--deferred-loaders",
        ])
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&invalid.stdout).unwrap();
    assert_eq!(invalid.status.code(), Some(2));
    assert_eq!(report["status"], "UNSUPPORTED");
    assert!(
        report["diagnostic"]
            .as_str()
            .unwrap()
            .contains("--deferred-loaders")
    );
}

#[test]
fn statement_summaries_merge_exits_and_block_unknown_completions() {
    let r = application(
        r"
      import {useState} from 'react';
      function search(rows){for(const row of rows){if(row)return 42}return 0}
      function loop(n){while(n--){if(n===0)return 'x'}return 0}
      function recover(raw){try{throw raw}catch(e){if(typeof e==='string')return '';return 'error'}}
      function mixed(){try{call();return 's'}catch(e){return false}}
      function choose(x){switch(x){case 1:return 4;case 2:break}return 0}
      function badSwitch(x){switch(x){case 1:return true;case 2:break}return 0}
      function cleanup(){try{return 1}finally{return false}}
      function text(x){if(typeof x !== 'string')throw 1;return x.trim()}
      function changed(x){if(typeof x==='string'){x=maybe();return x}return ''}
      export function F(x){
        const [,a]=useState(0);a(search(x));
        const [,b]=useState(0);b(loop(x));
        const [,c]=useState('');c(recover(x));
        const [,d]=useState('');d(mixed());
        const [,e]=useState(0);e(choose(x));
        const [,f]=useState(0);f(badSwitch(x));
        const [,g]=useState(0);g(cleanup());
        const [,h]=useState('');h(text(x));
        const [,i]=useState('');i(changed(x));
        const [,j]=useState(false);j(search(x));
      }",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 10);
    for (i, row) in hooks.iter().enumerate() {
        let status = match i {
            0 | 2 | 4 | 7 => "MODEL_CHECKED",
            9 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(row["status"], status, "{i}: {row}");
    }
    assert!(
        hooks[7]["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["rule"] == "guard")
    );
}

#[test]
fn await_requires_all_exits_to_produce_the_same_primitive() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/read.ts",
            r"
        export async function read(x){if(typeof x==='string')return x;return 'ok'}
        export async function other(x){if(x)return 1;return false}
        export async function wrapped(){return {then(resolve){resolve(2)}}}
        export async function missing(x){if(x)return 'ok'}
        export function sync(x){return true}",
        ),
        (
            "app/page.ts",
            r"
        import {useState} from 'react';
        import {read,other,wrapped,missing,sync} from './read';
        export function F(x){
          const [,a]=useState('');const [,b]=useState(0);const [,c]=useState({});
          const [,d]=useState('');const [,e]=useState('');const [,f]=useState(false);
          const [,g]=useState(0);
          async function update(){
            a(await read(x));b(await other(x));c(await wrapped());d(read(x));
            e(await missing(x));f(await sync(x));g(await read(x));
          }
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 1);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 7);
    for (i, row) in hooks.iter().enumerate() {
        let status = match i {
            0 | 5 => "MODEL_CHECKED",
            3 | 6 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(row["status"], status, "{i}: {row}");
    }
    assert!(
        hooks[0]["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["rule"] == "async_return" && s["module"] == "read.js")
    );
}

#[test]
fn dispatched_writes_consult_the_actual_provider_and_revoke_mixed_results() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/use.ts",
            "import {useState} from 'react';import {wrap} from './wrap';function F(){const [,set]=useState('');wrap(set)}",
        ),
        (
            "app/wrap.ts",
            "import {format} from './format';export function wrap(send){send(format(data()))}",
        ),
        ("app/format.ts", "export function format(x){return `${x}`}"),
    ]);
    for (output, status, code) in [
        ("`${x}`", "MODEL_CHECKED", 2),
        ("false", "VIOLATED", 1),
        ("x?false:''", "UNSUPPORTED", 2),
    ] {
        fs::write(
            dir.path().join("app/format.ts"),
            format!("export function format(x){{return {output}}}"),
        )
        .unwrap();
        let r = run(dir.path(), &["--application"], code);
        let row = checks(&r, "hook_state")[0];
        assert_eq!(row["status"], status, "{row}");
        if status != "UNSUPPORTED" {
            assert_eq!(row["state"]["sources"][0]["module"], "format.js");
            assert_eq!(
                row["state"]["transitions"][0]["dispatch"][0]["via"][0]["provider"],
                "wrap.js"
            );
        }
    }
}

#[test]
fn mapping_preserves_dense_element_and_index_kinds_with_audited_sources() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/keys.ts",
            "export function keys(o){return Object.keys(o).filter(k=>o[k])}",
        ),
        (
            "app/use.ts",
            r"
        import {useState} from 'react';import {keys} from './keys';
        function select(send,rows){const found=rows.find(row=>row.id);if(found)send(found.id)}
        function F(x){
            const [,a]=useState('');select(a,['x','y'].map(v=>({id:v})));
            const [,b]=useState(0);select(b,[false,true].map((v,i)=>({id:i})));
            const [,c]=useState('');select(c,keys(x).map(v=>({id:v})));
            const [,d]=useState('');select(d,Object.keys(x).map(v=>({id:v})));
            const [,e]=useState('');select(e,['x',1].map(v=>({id:v})));
            const [,f]=useState('');select(f,['x',,'y'].map(v=>({id:v})));
            const [,g]=useState('');select(g,['x'].map((v,i,arr)=>({id:v})));
            const [,h]=useState('');select(h,['x'].map(function(v){leak(arguments);return {id:v}}));
            const [,i]=useState(false);select(i,['x'].map(v=>({id:v})));
        }",
        ),
    ]);
    let base = run(dir.path(), &["--application"], 2);
    assert!(
        checks(&base, "hook_state")
            .iter()
            .all(|r| r["status"] == "UNSUPPORTED")
    );
    let partial = run(dir.path(), &["--application", "--standard-collections"], 1);
    assert_eq!(checks(&partial, "hook_state")[2]["status"], "UNSUPPORTED");
    let r = run(
        dir.path(),
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
        ],
        1,
    );
    let rows = checks(&r, "hook_state");
    assert_eq!(rows.len(), 9);
    for (i, row) in rows.iter().enumerate() {
        let status = match i {
            0..=3 => "MODEL_CHECKED",
            8 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(row["status"], status, "{i}: {row}");
    }
    let selection = &rows[2]["state"]["transitions"][0]["dispatch"][0]["selection"];
    assert_eq!(selection["mapping"]["provider"][0], "keys.js");
    assert!(selection.get("length").is_none());
    fs::write(
        dir.path().join("app/keys.ts"),
        "export function keys(o){return Object.keys(o).filter((v,i,a)=>{a[1]=42;return true})}",
    )
    .unwrap();
    let r = run(
        dir.path(),
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
        ],
        1,
    );
    assert_eq!(checks(&r, "hook_state")[2]["status"], "UNSUPPORTED");
}

#[test]
fn closed_collections_inspect_other_modules_before_discharging_a_write() {
    let dir = tree(&[
        ("app/data.ts", "export const list=['a','b'];"),
        ("app/package.json", PINS),
        ("app/barrel.ts", "export {list as items} from './data'"),
        (
            "app/entry.tsx",
            r"
        import {useState} from 'react';
        import {items} from './barrel';
        function Menu({values,onChange}){values.map(item=>onChange(item.value))}
        export function App(){const [,set]=useState('');return <Menu values={items.map(v=>({value:v}))} onChange={set}/>;}",
        ),
    ]);
    let args = [
        "--application",
        "--react-events",
        "--standard-collections",
        "--closed-collections",
    ];
    let base = run(dir.path(), &args[..3], 2);
    assert_eq!(checks(&base, "hook_state")[0]["status"], "UNSUPPORTED");
    let before = run(dir.path(), &args, 2);
    let hook = checks(&before, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED", "{hook}");
    let selection = &hook["state"]["transitions"][0]["dispatch"][0]["selection"];
    assert_eq!(selection["length"], 2);
    assert_eq!(selection["mapping"]["provider"][0], "data.js");
    for source in [
        "import {list} from './data';list[0]=0;",
        "import {items} from './barrel';escape(items);",
        "import {items} from './barrel';items.map(function(v){arguments[2][1]=1});",
        "import {items} from './barrel';const alias=items;alias.push(false);",
        "import * as ns from './barrel';ns.items.pop();",
        "export * as bag from './data';",
        "import('./barrel').then(m=>m.items.push(0));",
        "import(specifier).then(m=>m.items.push(0));",
        "import {list} from './data';eval('list[0]=false');",
    ] {
        fs::write(dir.path().join("app/other.ts"), source).unwrap();
        let after = run(dir.path(), &args, 2);
        let row = checks(&after, "hook_state")[0];
        assert_eq!(row["status"], "UNSUPPORTED", "{source} {row}");
    }
}

#[test]
fn dependency_startup_binds_manifests_factories_and_consumers() {
    let manifest = r#"{"name":"lib","version":"1.0.0","type":"module","exports":"./index.js"}"#;
    let source = "export const build=arg=>{const f=()=>arg();f.run=()=>arg;return f};";
    let dir = tree(&[
        (
            "app/package.json",
            r#"{"name":"site","dependencies":{"lib":"1.0.0"}}"#,
        ),
        ("lib/package.json", manifest),
        ("lib/index.js", source),
        (
            "app/init.ts",
            "import {build as make} from 'lib';export const result=make(()=>bad());",
        ),
        ("app/use.ts", "import './init';export const x=42;"),
    ]);
    let mut args = [
        "--application",
        "--dependency",
        "lib",
        "--standard-globals",
        "--standard-collections",
        "--require-initialization",
        "--emit-lean",
        "checked.lean",
    ];
    let base = run(
        dir.path(),
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
            "--require-initialization",
        ],
        2,
    );
    assert_eq!(base["coverage"]["initialization"]["closure"]["verified"], 0);
    let r = run(dir.path(), &args, 2);
    assert_eq!(r["phases"]["initialization"], "MODEL_CHECKED", "{r}");
    assert_eq!(r["proof_artifacts"][0]["dependency_edges"], 1);
    assert_eq!(r["proof_artifacts"][0]["host_edges"], 0);
    assert_eq!(r["proof_artifacts"][0]["edges"], 2);
    let init = &r["project"]["modules"]["init.js"]["initialization"];
    assert_eq!(init["factory_calls"][0][2], "build");
    assert_eq!(init["dependency_requests"][0], 0);
    args[6] = "--check-lean";
    assert_eq!(
        run(dir.path(), &args, 2)["proof_artifacts"],
        r["proof_artifacts"]
    );
    let file = dir.path().join("lib/index.js");
    fs::write(&file, format!("{source}\n")).unwrap();
    assert_eq!(run(dir.path(), &args, 2)["status"], "INCONCLUSIVE");
    fs::write(&file, source).unwrap();
    fs::write(dir.path().join("lib/package.json"), format!("{manifest}\n")).unwrap();
    assert_eq!(run(dir.path(), &args, 2)["status"], "INCONCLUSIVE");
    for broken in [
        "export const build=x=>{x();return ()=>x}",
        "export const miss=x=>()=>x",
        "throw 1; export const build=x=>()=>x",
    ] {
        fs::write(&file, broken).unwrap();
        let r = run(dir.path(), &args[..6], 2);
        assert_eq!(r["coverage"]["initialization"]["closure"]["verified"], 0);
        assert_eq!(r["phases"]["initialization"], "UNSUPPORTED");
    }
}

#[test]
fn large_startup_certificates_preserve_every_static_request() {
    let dir = tree(&[
        ("app/leaf.ts", "export const a=1"),
        ("app/entry.ts", &"import './leaf';\n".repeat(1025)),
    ]);
    let args = [
        "--application",
        "--require-initialization",
        "--emit-lean",
        "chunks.lean",
    ];
    let result = run(dir.path(), &args, 2);
    let proof = &result["proof_artifacts"][0];
    assert_eq!(proof["edges"], 1025, "{}", result["diagnostic"]);
    assert_eq!(proof["axioms"], serde_json::json!([]));
    for file in ["b", "c", "d", "e", "f", "g", "h"] {
        fs::write(
            dir.path().join(format!("app/{file}.ts")),
            "import './leaf';\n".repeat(1024),
        )
        .unwrap();
    }
    let mut oversized = args;
    oversized[3] = "huge.lean";
    let blocked = run(dir.path(), &oversized, 2);
    assert_eq!(blocked["status"], "INCONCLUSIVE");
    assert!(!dir.path().join("huge.lean").exists());
}

#[test]
fn startup_tracks_primitive_kinds_and_deferred_class_bodies() {
    use std::fmt::Write;
    let mut expansion = String::from("const s0='a';");
    for i in 0..17 {
        write!(expansion, "const s{}=s{i}+s{i};", i + 1).unwrap();
    }
    let dir = tree(&[
        (
            "app/paths.ts",
            "const base='/a';export const path=`${base}/${2**4}`+'end'",
        ),
        (
            "app/object.ts",
            "const obj={toString(){throw 1}};export const n=`${obj}`",
        ),
        (
            "app/add.ts",
            "const obj={valueOf(){throw 1}};export const n=''+obj",
        ),
        ("app/overflow.ts", &expansion),
        ("app/math.ts", "const k=2**5;export const n=(k*3-5)/0>>>1;"),
        (
            "app/literals.ts",
            "export const x={matches(){bad()},pattern:/foo+/gu};class C { x=bad(); run(){bad()} } export const ctor=C;",
        ),
        (
            "app/stdlib.ts",
            "export class E extends Error { constructor(){super(bad())} } export const x=new Map([[BigInt(42),1],[{},2]]);",
        ),
        (
            "app/web.ts",
            "const s='a'; export const x=[new TextEncoder().encode(s),new TextDecoder()];",
        ),
        ("app/big.ts", "export const n=1n+1;"),
        (
            "app/mixed.ts",
            "const x={valueOf(){throw 1}}; export const n=x*1;",
        ),
        ("app/tdz.ts", "export const n=k+1;const k=2;"),
        ("app/static.ts", "export class C {static x=bad()}"),
        ("app/block.ts", "export class C {static {bad()}}"),
        ("app/key.ts", "export class C {[bad()](){}}"),
        ("app/key2.ts", "export const x = {[bad()](){}}"),
        ("app/base.ts", "export class C extends (bad()) {}"),
        (
            "app/error.ts",
            "const Error=()=>0;export class C extends Error {}",
        ),
        ("app/sparse.ts", "export const m=new Map([[1,,]]);"),
        ("app/pair.ts", "export const m=new Map([1]);"),
        (
            "app/override.ts",
            "class Map {constructor(){bad()}}export const m=new Map([[1,2]]);",
        ),
        ("app/fraction.ts", "export const n=BigInt(1.5);"),
        ("app/huge.ts", "export const n=BigInt(1e400);"),
        ("app/label.ts", "export const x=new TextDecoder('bad');"),
        (
            "app/unknown.ts",
            "export const x=new TextEncoder().encode({toString(){throw 1}});",
        ),
    ]);
    for flags in [
        vec![],
        vec!["--browser-globals"],
        vec!["--standard-globals"],
        vec!["--standard-globals", "--browser-globals"],
    ] {
        let mut args = vec!["--application"];
        args.extend(&flags);
        args.push("--require-initialization");
        let result = run(dir.path(), &args, 2);
        let modules = result["project"]["modules"].as_object().unwrap();
        assert_eq!(modules.len(), 24);
        for (name, m) in modules {
            let safe = match name.as_str() {
                "paths.js" | "math.js" | "literals.js" => true,
                "stdlib.js" => flags.contains(&"--standard-globals"),
                "web.js" => flags.len() == 2,
                _ => false,
            };
            assert_eq!(
                m["initialization"]["closure"] == "MODEL_CHECKED",
                safe,
                "{name} {flags:?} {}",
                m["initialization"]
            );
        }
    }
}

#[test]
fn transitions_cover_updater_exits_arguments_and_guards() {
    let r = application(
        r"
        import {useState} from 'react';
        function plusOne(n){return n+1}
        function forward(set){set(function next(n){if(n)return n+2;return 1})}
        function bad(n){try{return n+1}finally{return false}}
        export function F(raw:number,flag){
            const [,a]=useState(0);a(plusOne);
            const [,b]=useState(function init(){if(flag)return 1;return 0});forward(b);
            const [,c]=useState(0);c(n=>{if(flag)return n;return 'bad'});
            const [,d]=useState(0);d(bad);
            const [,e]=useState('');if(raw==='a'||raw==='b')e(raw);
            const [,f]=useState('');if(raw==='a'||flag)f(raw);
            const [,g]=useState(0);g(n=>{if(n)return 0;});
            const [,h]=useState(0);h(n=>{n=raw;return n});
            const [,i]=useState(0);i(raw);
            const [,j]=useState(0);j(n=>{if(flag)return n+1;return 0;});
            const [,k]=useState(0);k(n=>{if(flag)return 'x';return 'y';});
            const [,l]=useState(0);l(async n=>n);
            const [,m]=useState(0);m(n=>{if(n)return 0;return unknown()});
        }
        const closed=x=>{const [,put]=useState(0);put(x)};closed(3);closed(4);
        const escaped=x=>{const [,put]=useState(0);put(x)};escaped(1);opaque(escaped);
        ",
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 15);
    for (i, c) in hooks.iter().enumerate() {
        let expected = match i {
            0 | 1 | 4 | 9 | 13 => "MODEL_CHECKED",
            10 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(c["status"], expected, "{i} {c}");
    }
}

#[test]
fn transitions_require_every_jsx_caller_and_stable_props() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/card.tsx",
            "import {useState} from 'react';export function Card({v:x}){const [,send]=useState(0);send(x);return null}",
        ),
        (
            "app/entry.tsx",
            "import {Card} from './card';export const first=<Card v={1}/>;export const second=<Card v={2}/>;",
        ),
    ]);
    let flags = ["--application", "--closed-jsx"];
    let plain = run(dir.path(), &["--application"], 2);
    assert_eq!(checks(&plain, "hook_state")[0]["status"], "UNSUPPORTED");
    let ok = run(dir.path(), &flags, 2);
    let hook = checks(&ok, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED", "{hook}");
    assert_eq!(hook["state"]["sources"][0]["rule"], "prop");
    for extra in [
        "<Card v='bad'/>",
        "<Card/>",
        "<Card {...data}/>",
        "leak(Card)",
        "Card({v:'bad'})",
        "<Card v={unknown()}/>",
    ] {
        fs::write(
            dir.path().join("app/entry.tsx"),
            format!("import {{Card}} from './card'; export const first=<Card v={{1}}/>;{extra};"),
        )
        .unwrap();
        let r = run(dir.path(), &flags, 2);
        assert_eq!(
            checks(&r, "hook_state")[0]["status"],
            "UNSUPPORTED",
            "{extra}"
        );
    }
}

#[test]
fn transitions_distinguish_numeric_completion_and_untrusted_coercion() {
    let dir = tree(&[(
        "app/entry.ts",
        r"
        export function run(a,b,flag){
            let total=0;total+=a*b;
            let maybe=0;maybe+=a;
            let bad=0;bad+=a+b;
            let count=0;if(Number.isFinite(a))count+=a;
            let items=0;items+=new Set().size;
            let bytes=0;bytes+=new Uint8Array(2).byteLength;
            let line='';for(const ch of 'abc')line=ch;
            let text='';for(const ch of a)text=ch;
            let unknown=0;if(flag||Number.isFinite(b))unknown+=b;
            let size=0;size+=a.size;
            let shadow=0;{const Number={isInteger:()=>true};if(Number.isInteger(a))shadow+=a}
        }",
    )]);
    for args in [
        vec!["--application"],
        vec![
            "--application",
            "--standard-globals",
            "--standard-collections",
        ],
    ] {
        let r = run(dir.path(), &args, 2);
        let bindings = checks(&r, "binding_state");
        assert_eq!(bindings.len(), 11);
        for (i, c) in bindings.iter().enumerate() {
            let safe = i == 0 || (args.len() > 1 && matches!(i, 3..=6));
            assert_eq!(c["status"] == "MODEL_CHECKED", safe, "{i} {c}");
        }
    }
}

#[test]
fn transitions_keep_protocol_gaps_unknown_initializers_and_conflicts_separate() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/page.tsx",
            r"
        import {useState,useOptimistic} from 'react';
        export function F(input){
            const [reading]=useState(0);
            const [,send]=useState(input);send(1);send(input);
            const [,optimistic]=useOptimistic(input);optimistic(input);
            const [,invalid]=useState('');invalid(null);
            let current=0;current=1;current=input;
            let blob;try{blob=input()}catch{blob=null}
            const [,clear]=useState(null);clear(undefined);
        }",
        ),
    ]);
    let r = run(
        dir.path(),
        &["--application", "--emit-lean", "states.lean"],
        1,
    );
    let coverage = &r["coverage"]["transitions"];
    assert_eq!(coverage["unmapped_sites"], 0);
    assert_eq!(coverage["sites"], 7);
    assert_eq!(coverage["total"], 10);
    assert_eq!(coverage["preserves"], 1);
    assert_eq!(coverage["violated"], 3);
    assert_eq!(coverage["unresolved"], 6);
    let cert = &r["proof_artifacts"][0];
    assert_eq!(cert["state_sites"], 1, "{}", r["diagnostic"]);
    assert_eq!(cert["conditional_sites"], 3);
    assert_eq!(cert["incompatible_sites"], 3);
    let proof = std::fs::read_to_string(dir.path().join("states.lean")).unwrap();
    assert!(proof.contains("∀ s ∈ rejectedSlots, s.noCompletion"));
    assert_eq!(cert["axioms"], serde_json::json!([]));
    let mut hooks = checks(&r, "hook_state");
    hooks.sort_by_key(|c| c["span"][0].as_u64());
    assert_eq!(
        hooks[1]["state"]["transitions"][0]["reason"],
        "unknown_initializer"
    );
    assert_eq!(hooks[2]["state"]["transitions"][0]["operation"], "rebase");
    assert_eq!(hooks[2]["status"], "UNSUPPORTED");
}

#[test]
fn incoming_callbacks_follow_callers_without_treating_plain_values_as_updaters() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/producer.ts",
            r"
        export function invoke(cb,value){cb(value)}
        export function pass(cb){invoke(cb,3)}
        export function many(cb){cb(1);cb(2)}
        export function mixed(cb){cb(1);cb('mixed')}
        export function escaped(cb){cb(2);leak(cb)}
        export function functional(cb){cb(()=>1)}
        export function implicit(cb){cb(1); leak(arguments)}
        ",
        ),
        ("app/barrel.ts", "export * from './producer'"),
        (
            "app/page.ts",
            r"
        import {useState} from 'react';
        import {invoke,pass,many,mixed,escaped,functional,implicit} from './barrel';
        export function run(){
            const [,a]=useState(0);pass(x=>a(x));
            const [,b]=useState(0);function save(x){b(x)} many(save); save(1);
            const [,c]=useState(0);invoke(x=>c(x),'bad');
            const [,d]=useState(0);mixed(x=>d(x));
            const [,e]=useState(0);escaped(x=>e(x));
            const [,f]=useState(0);functional(x=>f(x));
            const [,g]=useState(0);implicit(x=>g(x));
            const [,h]=useState(0);many(function self(x){h(x);self(false)});
            const [,i]=useState(0);const bad=x=>i(x);many(bad);bad(false);
            const [,j]=useState(0);many(x=>{x=false;j(x)});
            const [,k]=useState(0);const other=x=>k(x);many(other);leak(other);
            const [,l]=useState(0);functional(l);
            const [,m]=useState(0);invoke((x=0)=>m(x),false);
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 1);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 13);
    for (i, h) in hooks.iter().enumerate() {
        let expected = match i {
            0 | 1 | 11 => "MODEL_CHECKED",
            2 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(h["status"], expected, "{i} {h}");
    }
    assert!(
        hooks[0]["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["module"] == "producer.js" && s["rule"] == "callback")
    );
}

#[test]
fn incoming_handlers_and_returned_closures_require_an_intact_delivery_path() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/field.tsx",
            r"export function Field({receive}){return <input onChange={event=>receive(event.currentTarget.valueAsNumber)}/>}",
        ),
        (
            "app/form.tsx",
            r"
        import {Field} from './field';
        import {useState} from 'react';
        function wrap(send){return function changed(value){send(value);reset()}}
        function transformed(send){return value=>send(opaque(value))}
        function leaked(send){return function inner(x){send(x);leak(inner)}}
        function replaced(send){return value=>{value=bad();send(value)}}
        function expose(send){return x=>{leak(send);send(x)}}
        export function Form(){
            const [,a]=useState(0); const [,b]=useState(0);const [,c]=useState('');
            const [,d]=useState(0);const [,e]=useState(0);const [,f]=useState(0);
            const [,g]=useState(0);const [,h]=useState(0);const [,i]=useState(0);
            function capture(v){h(v)}
            function escape(v){i(v)} leak(escape);
            return <><Field receive={v=>a(v)}/><Field receive={wrap(b)}/><Field receive={wrap(c)}/>
              <Field receive={transformed(d)}/><Field receive={leaked(e)}/><Field receive={replaced(f)}/>
              <Field receive={expose(g)}/><Field receive={capture}/><Field receive={escape}/></>
        }",
        ),
    ]);
    let without = run(dir.path(), &["--application"], 2);
    assert!(
        checks(&without, "hook_state")
            .iter()
            .all(|h| h["status"] == "UNSUPPORTED")
    );
    let r = run(dir.path(), &["--application", "--react-events"], 1);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 9);
    for (i, h) in hooks.iter().enumerate() {
        let expected = match i {
            0 | 1 | 7 => "MODEL_CHECKED",
            2 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(h["status"], expected, "{i} {h}");
    }
    let write = &hooks[1]["state"]["transitions"][0]["dispatch"][0];
    assert_eq!(write["via"].as_array().unwrap().len(), 2);
    assert_eq!(write["event"]["field"], "valueAsNumber");
}

#[test]
fn incoming_iteration_distinguishes_indices_from_elements_and_checks_all_imports() {
    let dir = tree(&[
        ("app/values.ts", "export const values=[1,2];"),
        ("app/ref.ts", "export {values as numbers} from './values'"),
        (
            "app/page.ts",
            r"
        import {numbers} from './ref';
        export function run(data){
            let a=0;[1,2].forEach(v=>{a+=v});
            let b=0;[1,'bad'].map(v=>{b=v});
            let c=0;[1,'bad'].map((v,index)=>{c=index});
            let d=0;data.map((v,index)=>{d=index});
            let e=0;[1,2].forEach(function again(v){e=v;again('bad')});
            let f=0;[1,2].map((x,i,arr)=>{arr[1]='bad';f=x});
            let g=0;[1,2].forEach(function(x){arguments[2][1]='bad';g=x});
            let h=0;for(const n of numbers)h+=n;
            let i=0;numbers.filter(n=>{i=n;return true});
            let j=0;for(const n of [1,2])j=n;
            let k=0;[1,,2].find(x=>{k=x;return false});
        }",
        ),
    ]);
    let args = [
        "--application",
        "--standard-collections",
        "--closed-collections",
    ];
    for n in 1..=3 {
        let r = run(dir.path(), &args[..n], 2);
        let rows = checks(&r, "binding_state");
        assert_eq!(rows.len(), 11);
        for (i, row) in rows.iter().enumerate() {
            let valid = (n >= 2 && matches!(i, 0 | 2 | 9)) || n == 3 && matches!(i, 7 | 8);
            assert_eq!(row["status"] == "MODEL_CHECKED", valid, "{n} {i}: {row}");
        }
    }
    fs::write(
        dir.path().join("app/escape.ts"),
        "import {numbers} from './ref';numbers.push('bad')",
    )
    .unwrap();
    let invalid = run(dir.path(), &args, 2);
    for i in [7, 8] {
        assert_eq!(
            checks(&invalid, "binding_state")[i]["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn incoming_rows_are_bound_to_the_producer_and_filters_cannot_assert_a_length() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/build.ts",
            r"
        const items=['a','b'];
        export function choices(flag){return items.filter(x=>flag||x!=='a').map(x=>({id:x}))}
        export const bad=()=>[{id:0}];
        export const mixed=()=>[{id:'hello'},{id:0}];
        export const unsafe=()=>['a','b'].filter((x,i,a)=>{a[1]=0;return true}).map(x=>({id:x}));
        export async function later(){return [{id:'ok'}]}
        ",
        ),
        (
            "app/entry.ts",
            r"
        import {useState} from 'react';import {choices,bad,mixed,unsafe,later} from './build';
        function pick(send,rows){rows.map(r=>send(r.id))}
        function run(flag){
            const [,a]=useState('');pick(a,choices(flag));
            const [,b]=useState('');pick(b,bad());
            const [,c]=useState('');pick(c,mixed());
            const [,d]=useState('');pick(d,unsafe());
            const [,e]=useState('');pick(e,later());
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application", "--standard-collections"], 1);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 5);
    assert_eq!(hooks[0]["status"], "MODEL_CHECKED");
    let selection = &hooks[0]["state"]["transitions"][0]["dispatch"][0]["selection"];
    assert_eq!(selection["producer"][0], "build.js");
    assert!(selection["mapping"]["filter"].is_array());
    assert!(selection.get("length").is_none());
    assert_eq!(hooks[1]["status"], "VIOLATED");
    assert!(hooks[2..].iter().all(|h| h["status"] == "UNSUPPORTED"));
}

#[test]
fn incoming_numeric_results_cross_bindings_and_only_synchronous_exits() {
    let dir = tree(&[
        (
            "app/helper.ts",
            r"
        export function product(a,b,flag){if(flag)return a*b;return 1}
        export function mixed(a,b,flag){if(flag)return a*b;return 'bad'}
        export async function deferred(a,b){return a*b}
        export function recursive(a,b){return recursive(a,b)}
        ",
        ),
        (
            "app/input.ts",
            r"
        import {product,mixed,deferred,recursive} from './helper';
        export function run(a,b,flag) {
            const weight=a*b;
            let x=0;x+=weight;
            let y=0;y+=product(a,b,flag);
            let z=1n;z+=flag?a/b:~a;
            let s=0;s+=mixed(a,b,flag);
            let t=0;t+=deferred(a,b);
            let u=0;u+=recursive(a,b);
            let v=0;v+=flag?weight:a+b;
            let w=0;w+=flag?a*b:1n;
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 2);
    let rows = checks(&r, "binding_state");
    assert_eq!(rows.len(), 8);
    for (i, row) in rows.iter().enumerate() {
        assert_eq!(
            row["status"] == "MODEL_CHECKED",
            matches!(i, 0..=2 | 7),
            "{i}: {row}"
        );
    }
}

#[test]
fn provenance_checks_all_private_record_inputs_and_revokes_escaped_fields() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/state.ts",
            r"
        import {useState} from 'react';
        export function draw(unknown){
            const [,a]=useState(0);function first(p){a(p.value)} first({value:1});first({value:2});
            const [,b]=useState(0);function clash(p){b(p.value)} clash({value:1});clash({value:'s'});
            const [,c]=useState(0);function replace(p){p.value='s';c(p.value)} replace({value:1});
            const [,d]=useState(0);function escape(p){leak(arguments);d(p.value)} escape({value:1});
            const [,e]=useState(0);function getter(p){e(p.value)} getter({get value(){return 1}});
            const [,f]=useState(0);function alias(p){mutate(p);f(p.value)} alias({value:1});
            const [,g]=useState(0);function computed(p){g(p['value'])} computed({value:1});computed(unknown);
            const [,h]=useState('');function wrong(p){h(p['value'])} wrong({value:1});
            const [,i]=useState(0);function hidden(p){i(p.value)} hidden({value:1});leak(hidden);
        }
    ",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 1);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 9);
    for (i, h) in hooks.iter().enumerate() {
        let expected = match i {
            0 => "MODEL_CHECKED",
            7 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(h["status"], expected, "{h}");
    }
    assert_eq!(
        hooks[0]["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|s| s["rule"] == "field")
            .count(),
        2
    );
}

#[test]
fn provenance_requires_fresh_matching_and_standard_typed_array_origins() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/state.ts",
            r"
        import {useState} from 'react';
        export function draw(x,other){
            const [,a]=useState(0);a(crypto.getRandomValues(new Uint32Array(1))[0]);
            const [,b]=useState(0);b(new Int8Array(0)[0]);
            const [,c]=useState(0);c(new Uint32Array(x)[0]);
            const [,d]=useState(0);d(new BigInt64Array(1)[0]);
            const [,e]=useState(0);e(crypto.getRandomValues(new Uint8Array(1))[1]);
            const [,f]=useState(0);f(new Float32Array(2)[1]);
            const [,g]=useState(0);const m=/abc/.exec(x);if(m)g(m.index+m[0].length);
            const [,h]=useState(0);const n=/abc/.exec(x);if(n){n.index=x;h(n.index)}
            const [,i]=useState('');const q=/(a)?/.exec(x);if(q)i(q[1]);
            const [,j]=useState('');j('x'.replace(other,''));
            const [,k]=useState('');k('x'.replace(/x/,''));
            const [,l]=useState('');const t=other.exec(x);l(t[0]);
            const [,u]=useState(0);function shadow(crypto){u(crypto.getRandomValues(new Uint8Array(1))[0])} shadow(other);
        }
    ",
        ),
    ]);
    let r = run(
        dir.path(),
        &["--application", "--standard-globals", "--browser-globals"],
        1,
    );
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 13);
    for (i, h) in hooks.iter().enumerate() {
        let expected = match i {
            0 | 5 | 6 | 10 => "MODEL_CHECKED",
            3 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(h["status"], expected, "{i} {h}");
    }
    for flags in [
        ["--application", "--browser-globals"],
        ["--application", "--standard-globals"],
    ] {
        let report = run(
            dir.path(),
            &flags,
            if flags[1] == "--standard-globals" {
                1
            } else {
                2
            },
        );
        assert_eq!(checks(&report, "hook_state")[0]["status"], "UNSUPPORTED");
    }
}

#[test]
fn provenance_guard_plans_keep_baselines_and_check_every_write() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/state.ts",
            r"
        import {useState} from 'react';
        export function draw(x){
            const unicode='🌐';
            let count=0; count+=x.value; count=x.value;
            const [,set]=useState('');set(x.text);
            const [,keep]=useState(0);keep(1);
            const [,escape]=useState(0);leak(escape);
            const [,reject]=useState(0);reject('oops');
            const [,maybe]=useState(null);maybe(1);maybe(x);
            const [,write]=useState(true);write(x===1 ? x.a : x.b);
            const [,up]=useState('');up(p=>x(p));
        }",
        ),
    ]);
    let baseline = run(dir.path(), &["--application"], 1);
    let r = run(dir.path(), &["--application", "--plan-state-guards"], 1);
    for field in [
        "status",
        "coverage",
        "project",
        "state_binding",
        "snapshot",
        "emitted_snapshot",
    ] {
        assert_eq!(baseline[field], r[field]);
    }
    let plan = &r["state_guards"];
    assert_eq!(plan["sites"], 6);
    assert_eq!(plan["writes"], 7);
    let m = &plan["modules"]["state.js"];
    assert_ne!(m["original_sha256"], m["candidate_sha256"]);
    assert_eq!(
        m["original_sha256"],
        r["project"]["modules"]["state.js"]["sha256"]
    );
    for change in m["sites"].as_array().unwrap() {
        assert_eq!(change["candidate"]["status"], "MODEL_CHECKED");
    }
    assert_eq!(
        plan,
        &run(dir.path(), &["--application", "--plan-state-guards"], 1)["state_guards"]
    );
}

#[test]
fn provenance_inline_assertions_require_an_unavoidable_throw_and_stable_binding() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/state.ts",
            r"
        import {useState} from 'react';
        export function draw(x){
            const [,a]=useState(0);a((v=>{if(typeof v!=='number')throw 0;return v})(x));
            const [,b]=useState(0);b((v=>{if(typeof v!=='number')warn();return v})(x));
            const [,c]=useState(0);c((v=>{if(typeof v!=='number')throw 0;return x})(x));
            const [,d]=useState(0);d((v=>{if(typeof v!=='number')throw 0;v=x;return v})(x));
            const [,e]=useState(0);e((async v=>{if(typeof v!=='number')throw 0;return v})(x));
            const [,f]=useState(0);f((v=>{if(typeof v!=='string')throw 0;return v})(x));
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 1);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks[0]["status"], "MODEL_CHECKED");
    assert!(hooks[1..4].iter().all(|h| h["status"] == "UNSUPPORTED"));
    assert_eq!(hooks[4]["status"], "VIOLATED");
    assert_eq!(hooks[4]["state"]["transitions"][0]["output"], "promise");
    assert_eq!(hooks[5]["status"], "VIOLATED");
}

#[test]
fn residual_props_must_exclude_overrides_and_custom_elements() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/app.tsx",
            r"
        import {useState} from 'react';
        function Field(input){
            const {send,...rest}=input;
            return <input onChange={e=>{const v=e.currentTarget.value;send(v)}} {...rest}/>;
        }
        function Leaky(input){
            const {send,...rest}=input;
            mutate(rest);
            return <input onChange={e=>send(e.currentTarget.value)} {...rest}/>;
        }
        function Other({send}){return <input onChange={e=>send(e.currentTarget.valueAsNumber)}/>}
        export function Form(test,x){
            const [,a]=useState(''),[,b]=useState(''),[,c]=useState(''),[,d]=useState('');
            const [,e]=useState(0),[,f]=useState(0),[,g]=useState(0),[,h]=useState(0);
            return <><Field send={a}/><Field is='custom-input' send={b}/><Field onChange={x} send={c}/>
                <Leaky send={d}/><Other {...(test?{min:1}:{})} send={e}/>
                <Other send={f} {...(test?{send:x}:{})}/><Other send={g} {...x}/><Field send={h}/></>
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application", "--react-events"], 1);
    for (i, h) in checks(&r, "hook_state").iter().enumerate() {
        let expected = match i {
            0 | 4 => "MODEL_CHECKED",
            7 => "VIOLATED",
            _ => "UNSUPPORTED",
        };
        assert_eq!(h["status"], expected, "{i} {h}");
    }
    assert_eq!(checks(&r, "hook_state").len(), 8);
}

#[test]
fn private_result_paths_follow_each_reference_and_preserve_the_factory_identity() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/app.tsx",
            r"
        import {useState} from 'react';
        function build(){
            const [,a]=useState(''),[,b]=useState(0),[,c]=useState(''),[,d]=useState('');
            function adapt(cb){return x=>cb(x)}
            return {first:a,b,c,d,adapt}
        }
        function Entry({send}){return <input onChange={e=>send(e.currentTarget.value)}/>}
        export function Page(flag){
            const {first:x,b,c,d,adapt:forward}=build();
            b(2);b('bad');c('ok');escape(c);
            return <Entry send={forward(flag?x:d)}/>
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application", "--react-events"], 1);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 4);
    for (h, status) in
        hooks
            .iter()
            .zip(["MODEL_CHECKED", "VIOLATED", "UNSUPPORTED", "MODEL_CHECKED"])
    {
        assert_eq!(h["status"], status, "{h}");
    }
    let hops = &hooks[0]["state"]["transitions"][0]["dispatch"][0]["via"];
    assert_eq!(hops[0]["input"]["result"], "first");
    assert_eq!(hops[1]["input"]["argument"], 0);
    assert_eq!(hops[2]["input"]["prop"], "send");
}

#[test]
fn private_projection_rejects_escapes_rebinding_and_ambiguous_consumers() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/app.ts",
            r"
        import {useState} from 'react';
        function make(){const [,send]=useState(0);return {send}}
        function other(){const [,send]=useState(0);return {send}}
        export function shared(){const [,send]=useState(0);return {send}}
        function ambiguous(flag){
            const [,send]=useState(0);
            function use(cb){cb(2)}
            if(flag)return {send,use:untrusted};
            return {send,use}
        }
        export function run(flag){
            const {send:a}=make();a(1);escape(make());
            const {send:b,...rest}=other();b(2);
            const {send:c}=shared();c(3);
            const {send:d,use}=ambiguous(flag);use(d)
        }",
        ),
    ]);
    let r = run(dir.path(), &["--application", "--react-events"], 2);
    let hooks = checks(&r, "hook_state");
    assert_eq!(hooks.len(), 4);
    for h in hooks {
        assert_eq!(h["status"], "UNSUPPORTED", "{h}");
    }
}

#[test]
fn selective_dynamic_imports_only_retain_closed_arrays_for_function_exports() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/data.ts",
            "export function work(){} export const data=['a','b'];",
        ),
        (
            "app/app.tsx",
            r"
        import {useState} from 'react';
        import {data} from './data';
        function Menu({options,send}){options.map(row=>send(row.value))}
        export function Page(){const [,send]=useState('');
            return <Menu options={data.map(v=>{const label=v;return {value:v,label}})} send={send}/>}
        export async function load(){return (await import('./data')).work}
        export function run(){return import('./data').then(function({work}){work()})}
        ",
        ),
    ]);
    let args = [
        "--application",
        "--react-events",
        "--standard-collections",
        "--closed-collections",
    ];
    let r = run(dir.path(), &args, 2);
    assert_eq!(checks(&r, "hook_state")[0]["status"], "MODEL_CHECKED");
    for source in [
        "async function load(){return (await import('./data')).data}",
        "import('./data').then(function({work}){arguments[0].data.push(1)})",
        "import('./data').then(({work,...other})=>other.data.push(false))",
        "import('./data').then(({work})=>work());import('./data').then(x=>leak(x))",
        "async function load(){return (await import('./data')).work()}",
    ] {
        fs::write(dir.path().join("app/other.ts"), source).unwrap();
        let r = run(dir.path(), &args, 2);
        assert_eq!(
            checks(&r, "hook_state")[0]["status"],
            "UNSUPPORTED",
            "{source}"
        );
    }
}

const SEARCH_POLICY: [&str; 4] = [
    "--application",
    "--react-events",
    "--standard-collections",
    "--closed-collections",
];

const SELECTOR: &str = r"
    import {useState} from 'react';
    import {entries} from './data';
    function Pick({rows, send}){
        return <select onChange={event=>{
            const found=rows.find(row=>row.id===event.currentTarget.value);
            if(found)send(found.id);
        }}>{rows.map(row=><option value={row.id}/>)}</select>;
    }
    export function Page(){
        const [,set]=useState('');
        const options=entries.map(item=>({id:item.key}));
        return <Pick rows={options} send={set}/>;
    }";

#[test]
fn matched_row_requires_a_stable_field_and_the_same_genuine_event() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/data.ts", "export const entries=[{key:1},{key:'a'}]"),
        ("app/page.tsx", SELECTOR),
    ]);
    let before = run(dir.path(), &SEARCH_POLICY[..3], 2);
    assert_eq!(checks(&before, "hook_state")[0]["status"], "UNSUPPORTED");
    let report = run(dir.path(), &SEARCH_POLICY, 2);
    let hook = checks(&report, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED", "{hook}");
    let write = &hook["state"]["transitions"][0]["dispatch"][0];
    assert_eq!(write["output"], "string");
    assert_eq!(write["matched_row"]["predicate"]["field"], "id");
    assert_eq!(write["matched_row"]["sources"][2][0], "data.js");
    for (old, new) in [
        ("===", "=="),
        ("row.id===", "row.label==="),
        ("found.id", "found.label"),
        ("row=>row.id", "async row=>row.id"),
        ("event.currentTarget", "event.target"),
        (
            "event.currentTarget.value",
            "event.currentTarget.selectedIndex",
        ),
        ("event=>", "async event=>"),
        ("<select ", "<select is='custom-select' "),
        ("if(found)", "if(!found)"),
        ("if(found)", "if(found){found.id=1}if(found)"),
        (
            "row=>row.id===event.currentTarget.value",
            "row=>{escape(row);return row.id===event.currentTarget.value}",
        ),
        (
            "item=>({id:item.key})",
            "item=>({get id(){return item.key}})",
        ),
        ("item=>({id:item.key})", "item=>new Proxy({id:item.key},{})"),
        ("item=>({id:item.key})", "(item,i,all)=>({id:item.key})"),
        ("entries.map", "unknown.map"),
        ("return <Pick", "escape(options);return <Pick"),
        ("return <Pick", "const alias=options;return <Pick"),
        ("return <Pick", "options.some(r=>escape(r));return <Pick"),
        (
            "return <Pick",
            "options.some(function(r){return arguments[2].pop()});return <Pick",
        ),
        (
            "return <Pick",
            "const other=<Other rows={options}/>;return <Pick",
        ),
        (
            "return <Pick",
            "const other=<Pick extra={options}/>;return <Pick",
        ),
        ("return <Pick", "eval('options[0]=null');return <Pick"),
    ] {
        let mutated = SELECTOR.replace(old, new);
        fs::write(dir.path().join("app/page.tsx"), mutated).unwrap();
        let result = run(dir.path(), &SEARCH_POLICY, 2);
        let state = checks(&result, "hook_state")[0];
        assert_eq!(state["status"], "UNSUPPORTED", "{new} {state}");
    }
}

#[test]
fn matched_row_follows_the_receiver_across_calls_and_revokes_escaped_arrays() {
    let page = SELECTOR
        .replace(
            "export function Page(){",
            r"
        function Forward({values,commit}){
            return <Pick rows={values.map(item=>({id:item.key}))} send={commit}/>
        }
        export function Page(){",
        )
        .replace("const options=entries.map(item=>({id:item.key}));", "")
        .replace(
            "<Pick rows={options} send={set}",
            "<Forward values={entries} commit={set}",
        );
    let dir = tree(&[
        ("app/page.tsx", &page),
        ("app/package.json", PINS),
        ("app/data.ts", "export {entries} from './list'"),
        ("app/list.ts", "export const entries=[{key:null},{key:'a'}]"),
        ("app/loader.ts", "export const page=()=>import('./page');"),
    ]);
    let report = run(dir.path(), &SEARCH_POLICY, 2);
    let hook = checks(&report, "hook_state")[0];
    assert_eq!(hook["status"], "MODEL_CHECKED", "{hook}");
    let sources = &hook["state"]["transitions"][0]["dispatch"][0]["matched_row"]["sources"];
    assert_eq!(sources[1][2], "forward");
    assert_eq!(sources[2][0], "list.js");
    for source in [
        "import {entries as x} from './data';x.map=other;",
        "import {entries} from './list';unknown(entries);",
        "import {entries} from './data';function pass(input){escape(input)}pass(entries)",
        "import {entries} from './data';entries.filter(function(x){return escape(arguments[2])});",
        "import * as data from './data';escape(data.entries);",
        "import('./data').then(m=>escape(m.entries));",
    ] {
        fs::write(dir.path().join("app/other.ts"), source).unwrap();
        let after = run(dir.path(), &SEARCH_POLICY, 2);
        let row = checks(&after, "hook_state")[0];
        assert_eq!(row["status"], "UNSUPPORTED", "{source} {row}");
    }
}

#[test]
fn matched_row_checks_every_builder_exit_and_append() {
    let dir = tree(&[("app/package.json", PINS)]);
    let page = SELECTOR.replace(
        "entries.map(item=>({id:item.key}))",
        "entries().filter(r=>r.id!==null)",
    );
    fs::write(dir.path().join("app/page.tsx"), page).unwrap();
    for (body, status) in [
        ("if(x)rows.push({id:x})", "MODEL_CHECKED"),
        ("if(x)return arbitrary", "UNSUPPORTED"),
        ("rows.push(x)", "UNSUPPORTED"),
        ("rows.push({id:x},{id:other})", "UNSUPPORTED"),
        ("rows.push({get id(){return x}})", "UNSUPPORTED"),
        ("rows[0]=x", "UNSUPPORTED"),
        ("escape(rows)", "UNSUPPORTED"),
    ] {
        let source = format!(
            "export function entries(){{const rows=[{{id:unknown}}];for(const x of inputs){{{body}}}return rows}}"
        );
        fs::write(dir.path().join("app/data.ts"), source).unwrap();
        let report = run(dir.path(), &SEARCH_POLICY, 2);
        let row = checks(&report, "hook_state")[0];
        assert_eq!(row["status"], status, "{body} {row}");
    }
}

const ORIGIN_POLICY: [&str; 6] = [
    "--application",
    "--react-events",
    "--standard-globals",
    "--standard-collections",
    "--browser-globals",
    "--closed-collections",
];

fn origin_report(input: &str, policy: &[&str]) -> Value {
    let dir = tree(&[("app/package.json", PINS), ("app/page.tsx", input)]);
    run(dir.path(), policy, 2)
}

const MENU: &str = r"
    import {useState} from 'react';
    function Menu({items,send}){
        return <select onChange={event=>{
            const selected=items.find(row=>row.code===event.currentTarget.value);
            if(selected)send(selected.code);
        }}/>;
    }";

#[test]
fn array_origins_follow_closed_history_and_require_all_updates() {
    let page = format!(
        "{MENU}{}",
        r"
        export function Page({item}){
            const [history,setHistory]=useState([]);
            const [,save]=useState('');
            function append(){setHistory(prev=>[...prev,{items:[item]}].slice(-4))}
            function undo(){setHistory(history.slice(0,-1))}
            const current=history.at(-1)??{items:[]};
            return <Menu items={current.items.map(x=>({code:x.key}))} send={save}/>;
        }"
    );
    let report = origin_report(&page, &ORIGIN_POLICY);
    let row = checks(&report, "hook_state")[1];
    assert_eq!(row["status"], "MODEL_CHECKED", "{row}");
    let evidence = &row["state"]["transitions"][0]["dispatch"][0]["matched_row"];
    assert_eq!(evidence["sources"][1][2], "history");
    for (old, new) in [
        ("{items:[item]}", "item"),
        ("{items:[item]}", "{get items(){return [item]}}"),
        ("history.slice(0,-1)", "arbitrary"),
        ("...prev", "...previous"),
        ("...prev", "...escape(prev)"),
        ("const current", "leak(history);const current"),
        ("return <Menu", "leak(current);return <Menu"),
        ("{items:[]}", "{items:other}"),
    ] {
        let result = origin_report(&page.replace(old, new), &ORIGIN_POLICY);
        let row = checks(&result, "hook_state")[1];
        assert_eq!(row["status"], "UNSUPPORTED", "{new} {row}");
    }
}

#[test]
fn array_origins_check_the_media_api_await_and_returned_record() {
    let page = format!(
        "{MENU}{}",
        r"
        async function read(){
            if(!enabled)return [];
            const devices=await navigator.mediaDevices.enumerateDevices();
            return devices.filter(x=>x.id);
        }
        function useList(){
            const [items,set]=useState([]);
            async function update(){set(await read())}
            return {items,update};
        }
        function Forward({items,send}){
            return <Menu items={items.map(x=>({code:x.id}))} send={send}/>;
        }
        export function Page(){
            const [,save]=useState('');
            const data=useList();
            data.update();
            return <Forward items={data.items} send={save}/>;
        }"
    );
    let report = origin_report(&page, &ORIGIN_POLICY);
    let hooks = checks(&report, "hook_state");
    assert!(
        hooks.iter().all(|c| c["status"] == "MODEL_CHECKED"),
        "{hooks:?}"
    );
    assert!(
        hooks[0]["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["rule"] == "media_sequence")
    );
    let mut policy = ORIGIN_POLICY.to_vec();
    policy.remove(4);
    let disabled = origin_report(&page, &policy);
    assert!(
        checks(&disabled, "hook_state")
            .iter()
            .all(|c| c["status"] == "UNSUPPORTED")
    );
    for (old, new) in [
        ("read(){", "read(navigator){"),
        ("devices=await", "devices="),
        ("enumerateDevices", "getUserMedia"),
        ("return [];", "return arbitrary;"),
        ("return [];", "{const a=[];a.then=unsafe;return a}"),
        (
            "return {items,update}",
            "return {get items(){return other},update}",
        ),
        ("data.update();", "leak(data);"),
        ("return {items,update}", "leak(items);return {items,update}"),
        ("update(){", "update(){this.items=opaque;"),
        ("data.update();", "data.items=opaque;"),
    ] {
        let result = origin_report(&page.replace(old, new), &ORIGIN_POLICY);
        let hook = checks(&result, "hook_state")[1];
        assert_eq!(hook["status"], "UNSUPPORTED", "{new} {hook}");
    }
}

#[test]
fn array_origins_need_literal_key_closure_and_successful_search() {
    let page = format!(
        "{MENU}{}",
        r"
        const groups={a:['x'],b:['y']};
        async function load(){
            const key=enabled?'a':'b';
            const code=groups[key].find(x=>ok(x))??'x';
            return {key,code}
        }
        export function Page(){
            const [key,change]=useState('a');
            const [,save]=useState('');
            async function start(){
                const result=await load();
                change(result.key);save(result.code)
            }
            const options=groups[key].filter(x=>ok(x));
            return <><Menu items={['a','b'].map(x=>({code:x}))} send={k=>{
                change(k);
                const first=groups[k].find(x=>ok(x));
                if(first)save(first)
            }}/>
            <Menu items={options.map(x=>({code:x}))} send={save}/></>;
        }"
    );
    let report = origin_report(&page, &ORIGIN_POLICY);
    let hooks = checks(&report, "hook_state");
    assert!(
        hooks.iter().all(|c| c["status"] == "MODEL_CHECKED"),
        "{hooks:?}"
    );
    for (old, new) in [
        ("b:['y']", "b:[1]"),
        ("b:['y']", "b:[,'y']"),
        ("useState('a')", "useState('z')"),
        ("change(k);", "change('missing');"),
        ("if(first)", "if(!first)"),
        ("['a','b']", "['a','toString']"),
        ("code:x}))} send={k", "code:unknown}))} send={k"),
        ("return {key,code}", "return {key,code,then:untrusted}"),
        ("return {key,code}", "if(bad)return other;return {key,code}"),
        ("const options=", "escape(groups);const options="),
        ("const options=", "groups.b[0]=null;const options="),
        ("groups[k].find(x=>", "groups[k].find((x,i,all)=>"),
        ("groups[key].filter", "groups[untyped].filter"),
    ] {
        let result = origin_report(&page.replace(old, new), &ORIGIN_POLICY);
        let row = checks(&result, "hook_state")[1];
        assert_eq!(row["status"], "UNSUPPORTED", "{new} {row}");
    }
}

#[test]
fn array_origins_share_one_guard_without_crediting_the_original() {
    let page = format!(
        "{MENU}{}",
        r"
        export function Page({data}){
            const [,a]=useState('');
            const [,b]=useState('');
            const choices=data.items.map(x=>({code:x.id}));
            return <><Menu items={choices} send={a}/><Menu items={[{code:'all'},...choices]} send={b}/></>;
        }"
    );
    let mut policy = ORIGIN_POLICY.to_vec();
    policy.push("--plan-state-guards");
    let report = origin_report(&page, &policy);
    let plan = &report["state_guards"];
    assert_eq!(plan["sites"], 2);
    assert_eq!(plan["writes"], 1);
    let edit = &plan["modules"]["page.js"]["edits"][0];
    assert_eq!(edit["mode"], "receiver");
    assert_eq!(edit["shared"].as_array().unwrap().len(), 1);
    for hook in checks(&report, "hook_state") {
        assert_eq!(hook["status"], "UNSUPPORTED");
        assert_eq!(
            hook["state"]["transitions"][0]["dispatch"][0]["array_input"],
            edit["input"]
        );
    }
}

const INTERFACE_POLICY: [&str; 4] = ["--application", "--esm-interface", "library", "menu"];
const INTERFACE_ENTRY: &str = r#"{"name":"library","version":"1.2.3","exports":{"./menu":{"import":{"types":"./index.d.mts","default":"./index.mjs"}}}}"#;
const INTERFACE_OWNER: &str = r#"{"dependencies":{"library":"^1.2.3","react":"19.3.1"}}"#;

#[test]
fn application_links_resolve_immutable_namespace_members_and_wrappers() {
    let root = tree(&[
        ("app/package.json", INTERFACE_OWNER),
        ("library/package.json", INTERFACE_ENTRY),
        ("library/index.mjs", "export * as Menu from './items.mjs'"),
        (
            "library/items.mjs",
            "export {Widget as Title,Root} from './parts/index.mjs'",
        ),
        (
            "library/parts/index.mjs",
            r"
            import * as R from 'react';
            export const Widget=R.memo(R.forwardRef(function render(props,ref){}));
            export function Root(props){}
            throw Error('package startup must remain open')
        ",
        ),
        (
            "app/alias.ts",
            "import {Menu as M} from 'library/menu';export const Title=M.Title;",
        ),
        (
            "app/page.tsx",
            r"
            import {Menu as M} from 'library/menu';
            import {Title} from './alias';
            export function Page(props){return <M.Root {...props}><Title/><M.Title/></M.Root>}
        ",
        ),
    ]);
    let closed = run(root.path(), &["--application"], 2);
    reason(&closed, "dynamic_tag");
    let report = run(root.path(), &INTERFACE_POLICY, 2);
    let tags = checks(&report, "jsx_component");
    assert_eq!(tags.len(), 3);
    assert!(
        tags.iter().all(|c| c["reason"] == "esm_namespace_component"
            && c["provider"][0] == "library/parts/index.mjs"),
        "{tags:?}"
    );
    let namespace =
        &report["project"]["interfaces"]["modules"]["library/menu"]["namespaces"]["Menu"];
    assert_eq!(namespace["Title"]["kind"], "memo_forward_ref");
    assert_eq!(namespace["Root"]["kind"], "function");
    assert_eq!(
        report["project"]["modules"]["alias.js"]["initialization"]["closure"],
        "UNSUPPORTED"
    );
    let changed = "export function Root(props){};export function Widget({nested:{value}}){}";
    fs::write(root.path().join("library/parts/index.mjs"), changed).unwrap();
    let drift = run(root.path(), &INTERFACE_POLICY, 2);
    assert_ne!(report["state_binding"], drift["state_binding"]);
    assert_eq!(
        checks(&drift, "jsx_component")
            .iter()
            .filter(|c| c["status"] == "UNSUPPORTED")
            .count(),
        2
    );
}

#[test]
fn application_links_reject_ambiguous_or_untrusted_namespace_sources() {
    let root = tree(&[
        ("app/package.json", INTERFACE_OWNER),
        ("library/package.json", INTERFACE_ENTRY),
        ("library/index.mjs", "export * as Menu from './items.mjs'"),
        (
            "library/items.mjs",
            r"
            import * as R from 'other';
            export function Known(props){}
            export const Fake=R.forwardRef(function render(props,ref){});
            export let Changing=()=>{};
            export function Bad(x=fail()){}
            export function* Generator(){}
            export async function Async(){}
            export {Outside} from '../escape.mjs';
            export {Cycle} from './items.mjs'
        ",
        ),
        (
            "app/page.tsx",
            r"
            import {Menu} from 'library/menu';
            export function Page(){return <><Menu.Known/><Menu.Fake/><Menu.Bad/><Menu.Missing/><Menu.Changing/><Menu.Generator/><Menu.Async/><Menu.Outside/><Menu.Cycle/></>}
            export function Shadow(Menu){return <Menu.Known/>}
        ",
        ),
    ]);
    let report = run(root.path(), &INTERFACE_POLICY, 2);
    let checks = checks(&report, "jsx_component");
    assert_eq!(checks.len(), 10);
    assert_eq!(
        checks
            .iter()
            .filter(|c| c["status"] == "MODEL_CHECKED")
            .count(),
        1
    );
    for manifest in [
        INTERFACE_ENTRY.replace("1.2.3", "1.2.4"),
        INTERFACE_ENTRY.replace("\"./menu\":", "\"default\":\"./other.mjs\",\"./menu\":"),
        INTERFACE_ENTRY.replace("./index.mjs", "../outside.mjs"),
        INTERFACE_ENTRY.replace("1.2.3", "1.2.3-beta"),
        INTERFACE_ENTRY.replace("\"import\":", "\"browser\":\"./web.mjs\",\"import\":"),
    ] {
        fs::write(root.path().join("library/package.json"), manifest).unwrap();
        let out = Command::new(env!("CARGO_BIN_EXE_parity"))
            .current_dir(root.path())
            .args(["verify", "--root", "app"])
            .args(INTERFACE_POLICY)
            .output()
            .unwrap();
        let rejected: Value = serde_json::from_slice(&out.stdout).unwrap();
        assert_eq!(out.status.code(), Some(2));
        assert_eq!(rejected["status"], "UNSUPPORTED");
        assert!(rejected.get("project").is_none());
    }
}

#[test]
fn application_links_require_exact_url_source_and_builtin_name() {
    let root = tree(&[
        ("app/target.ts", "export const n=1"),
        (
            "app/a.ts",
            "import {join} from 'node:path';export const worker=()=>new URL('./target.ts',import.meta.url)",
        ),
        (
            "app/b.ts",
            "import {unknown} from 'node:path';export const worker=()=>new URL('./target.js',import.meta.url)",
        ),
        (
            "app/c.ts",
            "export const worker=(URL)=>new URL('./target.ts',import.meta.url)",
        ),
        (
            "app/d.ts",
            "export const worker=()=>new URL('package/binary.js',import.meta.url)",
        ),
    ]);
    let baseline = run(root.path(), &["--application"], 2);
    reason(&baseline, "module_url");
    let report = run(
        root.path(),
        &[
            "--application",
            "--browser-globals",
            "--bundler-urls",
            "--node-builtins",
        ],
        2,
    );
    let modules = &report["project"]["modules"];
    let accepted = checks(&report, "module")
        .into_iter()
        .filter(|c| c["status"] == "MODEL_CHECKED")
        .collect::<Vec<_>>();
    assert_eq!(accepted.len(), 2, "{accepted:?}");
    assert!(
        modules["a.js"]["checks"]
            .as_array()
            .unwrap()
            .iter()
            .all(|c| c["status"] == "MODEL_CHECKED")
    );
    reason(&report, "unresolved_or_external");
    reason(&report, "module_url");
    reason(&report, "import_meta");
}

#[test]
fn application_links_unpack_dense_fresh_arrays_under_standard_iteration() {
    let root = tree(&[(
        "app/pair.ts",
        r"
        export function pair(a,b){let x=Math.abs(a),y=Math.abs(b);[x,y]=[y,x%y]}
        export function change(){let s='';[s]=[42]}
        export function open(input){let s='';[s]=input}
        export function spread(input){let n=1;[n]=[...input]}
        export function defaults(){let n=1;[n=0]=[undefined]}
    ",
    )]);
    let baseline = run(root.path(), &["--application", "--standard-globals"], 2);
    assert!(
        checks(&baseline, "binding_state")
            .iter()
            .all(|s| s["status"] == "UNSUPPORTED")
    );
    let report = run(
        root.path(),
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
        ],
        1,
    );
    let slots = checks(&report, "binding_state");
    assert_eq!(
        slots
            .iter()
            .map(|s| s["status"].as_str().unwrap())
            .collect::<Vec<_>>(),
        [
            "MODEL_CHECKED",
            "MODEL_CHECKED",
            "VIOLATED",
            "UNSUPPORTED",
            "UNSUPPORTED",
            "UNSUPPORTED"
        ],
        "{slots:?}"
    );
}

#[test]
fn application_links_guard_structured_and_nullable_writes_without_shadowing() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/state.js",
            r"
    import {useState} from 'react';
    export function change(x){
        let list=[];list=x;
        let label;label='';label=x;
        const [,put]=useState(null);put(1);put(x);
        const [,set]=useState('');set(p=>x(p));
    }
    export function shadow(x,Array){let items=[];items=x;}
    export function other(x,Set){let value={};value=x;}
    ",
        ),
    ]);
    let r = run(
        dir.path(),
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
            "--plan-state-guards",
        ],
        2,
    );
    let plan = &r["state_guards"];
    assert_eq!(plan["sites"], 4, "{plan}");
    let changes = &plan["modules"]["state.js"];
    let modes = changes["edits"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["mode"].as_str().unwrap())
        .collect::<Vec<_>>();
    assert_eq!(modes, ["assignment", "assignment", "setter", "setter"]);
    assert!(
        changes["sites"]
            .as_array()
            .unwrap()
            .iter()
            .all(|s| s["candidate"]["status"] == "MODEL_CHECKED")
    );
    assert_eq!(
        r["coverage"]["sites"]["by_kind"]["binding_state"]["unresolved"],
        4
    );
}

#[test]
fn application_links_recheck_joint_writes_and_both_numeric_states() {
    let dir = tree(&[
        (
            "app/pair.js",
            "export function read(x){let a='',b; b=''; [a,b]=x; let n; n=0;n+=x}",
        ),
        (
            "app/mixed.js",
            "export function read(x){let a='',b=1;[a,b]=x}",
        ),
        ("app/repeat.js", "export function read(x){let a='';[a,a]=x}"),
    ]);
    let r = run(
        dir.path(),
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
            "--plan-state-guards",
        ],
        2,
    );
    let plan = &r["state_guards"];
    assert_eq!(plan["sites"], 3, "{plan}");
    assert_eq!(plan["writes"], 2);
    let edits = &plan["modules"]["pair.js"]["edits"];
    assert_eq!(edits[0]["mode"], "pair");
    assert_eq!(edits[0]["shared"].as_array().unwrap().len(), 1);
    assert_eq!(edits[1]["mode"], "assignment");
    assert_eq!(
        r["coverage"]["sites"]["by_kind"]["binding_state"]["verified"],
        0
    );
}

#[test]
fn application_links_require_unshadowed_receiver_checks_and_the_same_returned_binding() {
    let dir = tree(&[(
        "app/test.js",
        r"
        export function f(x){
            let a=new Uint8Array();a=((v)=>{Uint8Array.prototype.values.call(v);return v})(x);
            let b=new Uint8Array();b=((v)=>{Uint8Array.prototype.values.call(v);return x})(x);
            let c=new Uint8Array();c=((v)=>{Uint8Array.prototype.values.call(v,v=1);return v})(x);
            let d=new Uint8Array();d=((v)=>{Uint8Array.prototype.values.call?.(v);return v})(x);
            let e=new Uint8Array();e=((v)=>{Uint8Array.prototype.values.call(x);return v})(x);
            let g=Promise.resolve();g=((v)=>{Promise.prototype.then.call(v);return v})(x);
            let h=new Blob();h=((v)=>{Blob.prototype.slice.call(v,0,0);return v})(x);
            let i=new Blob();i=((v)=>{Blob.prototype.slice.call(v,0,0);return v=0})(x);
            let j=new Uint8Array();{const Uint8Array=x;j=((v)=>{Uint8Array.prototype.values.call(v);return v})(x)}
        }
    ",
    )]);
    let r = run(
        dir.path(),
        &["--application", "--standard-globals", "--browser-globals"],
        2,
    );
    let slots = checks(&r, "binding_state");
    let accepted: Vec<_> = slots
        .iter()
        .enumerate()
        .filter_map(|(i, s)| (s["status"] == "MODEL_CHECKED").then_some(i))
        .collect();
    assert_eq!(accepted, [0, 5, 6], "{slots:?}");
}

const SNAPSHOT: [&str; 3] = ["--application", "--package-snapshot", "host"];

fn snapshot_case(entry: &str, manifest: &str, body: &str) -> TempDir {
    tree(&[
        ("app/package.json", r#"{"dependencies":{"lib":"^1.2.3"}}"#),
        ("app/entry.js", entry),
        ("app/opaque.js", "export const missing=unknown();"),
        ("host/lib/package.json", manifest),
        ("host/lib/index.js", body),
        ("host/lib/a.js", "export const a=1;export default 4;"),
        ("host/lib/b.js", "export const a=2;"),
    ])
}

const LIB: &str = r#"{"name":"lib","version":"1.3.1","type":"module"}"#;

#[test]
fn snapshot_tracks_actual_bindings_and_preserves_startup() {
    let dir = snapshot_case(
        "import {a,b,c} from 'lib';import('lib');",
        LIB,
        "export * from './a.js';export {default as b} from './a.js'; export * as c from './b.js';",
    );
    let baseline = run(dir.path(), &["--application"], 2);
    let r = run(dir.path(), &SNAPSHOT, 2);
    assert_eq!(r["semantic_model"], "compiled-application-contracts-v62");
    let found = checks(&r, "module");
    assert_eq!(found.len(), 2);
    assert_eq!(
        found[0]["link"]["bindings"],
        serde_json::json!({"a":"lib/a.js","b":"lib/a.js","c":"lib/b.js"})
    );
    assert_eq!(found[1]["link"]["rule"], "dynamic_entry");
    assert_eq!(
        baseline["project"]["modules"]["entry.js"]["initialization"],
        r["project"]["modules"]["entry.js"]["initialization"]
    );
    let files = &r["project"]["package_files"];
    assert_eq!(files["hashes"].as_object().unwrap().len(), 4);
    fs::write(
        dir.path().join("host/lib/a.js"),
        "export const a=3; export default 4;",
    )
    .unwrap();
    let changed = run(dir.path(), &SNAPSHOT, 2);
    assert_ne!(&changed["project"]["package_files"], files);
    assert_eq!(changed["project"]["modules"], r["project"]["modules"]);
}

#[test]
fn snapshot_rejects_unsatisfied_and_ambiguous_exports() {
    for source in [
        "export * from './a.js';export * from './b.js';",
        "export {a} from './absent.js';",
        "export {a} from '../other.js';",
        "export {a} from './index.js';",
        "export {a};",
        "export const a=;",
        "exports.a=1;",
        "export * from './absent.js';export * from './a.js';",
        "export * from './a.js';export {no as a} from './b.js';",
    ] {
        let dir = snapshot_case("import {a} from 'lib';import 'lib';", LIB, source);
        let r = run(dir.path(), &SNAPSHOT, 2);
        assert!(
            checks(&r, "module")
                .iter()
                .all(|c| c["status"] == "UNSUPPORTED" && c.get("link").is_none()),
            "{source}"
        );
    }
}

#[test]
fn snapshot_respects_order_specificity_encapsulation_and_owner_version() {
    let dir = snapshot_case(
        "import {a} from 'lib';import {a as other} from 'lib/sub/a';import 'lib/a.js';",
        r#"{"name":"lib","version":"1.2.3","exports":{".":{"default":"./a.js","import":"./bad.js"},"./*":null,"./sub/*":"./*.js"}}"#,
        "",
    );
    let r = run(dir.path(), &SNAPSHOT, 2);
    let links = checks(&r, "module");
    assert_eq!(links[0]["link"]["entry"], "lib/a.js");
    assert_eq!(links[1]["link"]["entry"], "lib/a.js");
    assert_eq!(links[2]["status"], "UNSUPPORTED");
    for content in [
        r#"{"name":"lib","version":"1.2.2"}"#,
        r#"{"name":"lib","version":"2.2.2"}"#,
        r#"{"name":"other","version":"1.2.3"}"#,
        r#"{"name":"lib","version":"1.2.3","exports":{"import":"./a.js","import":null}}"#,
        r#"{"name":"lib","version":"1.2.3","exports":"./../lib/a.js"}"#,
        r#"{"name":"lib","version":"1.2.3","exports":{"import":null,"default":"./a.js"}}"#,
    ] {
        fs::write(dir.path().join("host/lib/package.json"), content).unwrap();
        let r = run(dir.path(), &SNAPSHOT, 2);
        assert!(
            checks(&r, "module")
                .iter()
                .all(|c| c["status"] == "UNSUPPORTED"),
            "{content}"
        );
    }
}

#[test]
fn snapshot_assets_and_metadata_preserve_unknown_operations() {
    let dir = tree(&[
        ("app/package.json", r#"{"dependencies":{"lib":"1.3.1"}}"#),
        (
            "app/entry.js",
            "import './site.css';import data from './ok.json';import bad from './bad.json';import css from './other.css';new URL('./note.txt',import.meta.url);",
        ),
        ("app/node.mjs", "import.meta.resolve('lib');"),
        (
            "app/unknown.mjs",
            "import.meta.resolve('lib');import.meta.resolve(name);",
        ),
        ("app/hidden.mjs", "import.meta.resolve('other');"),
        (
            "app/nourl.mjs",
            "const URL=Object;new URL('./note.txt',import.meta.url);",
        ),
        ("app/site.css", ""),
        ("app/other.css", ""),
        ("app/ok.json", "[]"),
        ("app/bad.json", "{"),
        ("app/note.txt", "text"),
        ("host/lib/package.json", LIB),
        ("host/lib/index.js", "export const x=1;"),
        (
            "host/other/package.json",
            r#"{"name":"other","version":"1.3.1"}"#,
        ),
        ("host/other/index.js", ""),
    ]);
    let r = run(
        dir.path(),
        &[
            "--application",
            "--package-snapshot",
            "host",
            "--browser-globals",
            "--bundler-urls",
            "--node-builtins",
        ],
        2,
    );
    let rules = checks(&r, "module")
        .iter()
        .filter_map(|c| c["link"]["rule"].as_str())
        .collect::<Vec<_>>();
    assert_eq!(
        rules,
        [
            "css_effect",
            "json_default",
            "asset_url",
            "asset_set",
            "node_metadata"
        ]
    );
    for key in ["unknown.mjs", "hidden.mjs", "nourl.mjs"] {
        assert_eq!(
            r["project"]["modules"][key]["checks"]
                .as_array()
                .unwrap()
                .iter()
                .find(|c| c["kind"] == "module")
                .unwrap()["status"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn snapshot_distinguishes_namespace_forwarding_and_package_scope() {
    let dir = snapshot_case(
        "import {api} from 'lib';",
        LIB,
        "import * as api from './missing.js'; export {api};",
    );
    let report = run(dir.path(), &SNAPSHOT, 2);
    assert_eq!(checks(&report, "module")[0]["status"], "UNSUPPORTED");
    let dir = tree(&[
        ("app/package.json", r#"{"dependencies":{"lib":"1.0.0"}}"#),
        (
            "app/main.js",
            "import x from 'lib/sub/module.js';export const bad=unknown();",
        ),
        (
            "host/lib/package.json",
            r#"{"name":"lib","version":"1.0.0"}"#,
        ),
        ("host/lib/sub/module.js", "const x=1;"),
    ]);
    let r = run(dir.path(), &SNAPSHOT, 2);
    assert_eq!(
        checks(&r, "module")[0]["link"]["bindings"]["default"],
        "lib/sub/module.js"
    );
    assert!(
        r["project"]["package_files"]["absent"]
            .as_array()
            .unwrap()
            .iter()
            .any(|p| p == "lib/sub/package.json")
    );
    fs::write(
        dir.path().join("host/lib/sub/package.json"),
        r#"{"type":"module"}"#,
    )
    .unwrap();
    let r = run(dir.path(), &SNAPSHOT, 2);
    assert_eq!(checks(&r, "module")[0]["status"], "UNSUPPORTED");
}

#[test]
fn snapshot_rejects_fake_commonjs_and_node_overrides() {
    let dir = tree(&[
        (
            "app/package.json",
            r#"{"dependencies":{"next":"16.5.0","fs":"1.0.0"}}"#,
        ),
        (
            "app/main.mjs",
            "import {cookies} from 'next/headers';import.meta.resolve('fs');",
        ),
        (
            "host/next/package.json",
            r#"{"name":"next","version":"16.5.0"}"#,
        ),
        ("host/next/headers.js", "exports.cookies=1;"),
        ("host/fs/package.json", r#"{"name":"fs","version":"1.0.0"}"#),
        ("host/fs/index.js", ""),
    ]);
    let r = run(
        dir.path(),
        &[
            "--application",
            "--package-snapshot",
            "host",
            "--node-builtins",
        ],
        2,
    );
    let checks = checks(&r, "module");
    assert_eq!(checks.len(), 2);
    assert!(checks.iter().all(|c| c["status"] == "UNSUPPORTED"));
}

#[cfg(unix)]
#[test]
fn snapshot_refuses_symlinks_inside_package_roots() {
    let dir = snapshot_case("import 'lib/linked.js';", LIB, "");
    std::os::unix::fs::symlink("index.js", dir.path().join("host/lib/linked.js")).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .current_dir(dir.path())
        .args(["verify", "--root", "app"])
        .args(SNAPSHOT)
        .output()
        .unwrap();
    let r: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert!(!output.status.success());
    assert!(
        r["diagnostic"]
            .as_str()
            .unwrap()
            .contains("symlink in package snapshot")
    );
    assert!(r.get("project").is_none());
}

#[test]
fn snapshot_ranks_wildcards_before_validating_the_expanded_target() {
    let dir = tree(&[
        ("app/package.json", r#"{"dependencies":{"lib":"1.0.0"}}"#),
        (
            "app/entry.js",
            "import 'lib/private/index.js';import 'lib/private.js';import 'lib/public.js';",
        ),
        (
            "host/lib/package.json",
            r#"{"name":"lib","version":"1.0.0","exports":{"./*":"./*","./private*":null,"./public*":"./allowed*"}}"#,
        ),
        ("host/lib/private.js", ""),
        ("host/lib/private/index.js", ""),
        ("host/lib/allowed.js", ""),
    ]);
    let r = run(dir.path(), &SNAPSHOT, 2);
    let sites = checks(&r, "module");
    assert_eq!(sites[0]["status"], "UNSUPPORTED");
    assert_eq!(sites[1]["status"], "UNSUPPORTED");
    assert_eq!(sites[2]["link"]["entry"], "lib/allowed.js");
}

#[test]
fn snapshot_distinguishes_default_expressions_from_live_reexports() {
    let dir = tree(&[
        ("app/package.json", r#"{"dependencies":{"lib":"1.0.0"}}"#),
        (
            "app/entry.js",
            "import {value} from 'lib';import thing from 'lib/copy.js';export const bad=unknown();",
        ),
        (
            "host/lib/package.json",
            r#"{"name":"lib","version":"1.0.0","type":"module"}"#,
        ),
        (
            "host/lib/index.js",
            "export * from './a.js';export * from './b.js';",
        ),
        (
            "host/lib/a.js",
            "export {default as value} from './source.js';",
        ),
        ("host/lib/b.js", "export {x as value} from './source.js';"),
        ("host/lib/source.js", "export let x=1;export default x;x=2;"),
        (
            "host/lib/copy.js",
            "import {x} from './source.js';export default x;",
        ),
    ]);
    let r = run(dir.path(), &SNAPSHOT, 2);
    let sites = checks(&r, "module");
    assert_eq!(sites[0]["status"], "UNSUPPORTED");
    assert_eq!(sites[1]["link"]["bindings"]["default"], "lib/copy.js");
    fs::write(
        dir.path().join("host/lib/source.js"),
        "export let x=1;export {x as default};x=2;",
    )
    .unwrap();
    let r = run(dir.path(), &SNAPSHOT, 2);
    assert_eq!(
        checks(&r, "module")[0]["link"]["bindings"]["value"],
        "lib/source.js"
    );
}

#[test]
fn async_calls_establish_the_promise_receiver_without_unwrapping() {
    let r = application(
        "import {useState} from 'react';
         async function read(){return 0}
         export function run(){
             let pending = read(); pending = read();
             const [,set]=useState(0);set(read());
         }",
        1,
    );
    let state = checks(&r, "binding_state")[0];
    assert_eq!(state["status"], "MODEL_CHECKED");
    assert_eq!(state["state"]["invariant"], "promise");
    let bad = checks(&r, "hook_state")[0];
    assert_eq!(bad["status"], "VIOLATED");
    assert_eq!(bad["state"]["transitions"][0]["output"], "promise");
}

#[test]
fn guard_suggestions_require_real_guards_and_preserve_the_original() {
    let source = r"
        import {useState} from 'react';
        export function run(x, save) {
            let count = x.start;
            count *= x.scale;
            count += x.amount;
            let task = null;
            task ??= save(function reset(){ task = null });
            const [label, set] = useState(null);
            set(x.label); save(set);
            let wrong = x; wrong = false;
            let certain = 0; certain = 'bad';
        }
    ";
    let dir = tree(&[("app/package.json", PINS), ("app/entry.ts", source)]);
    let path = dir.path().join("hints.json");
    let mut hints = serde_json::json!({"entry.ts":{"sha256":parity_core::sha256(source.as_bytes()),
        "bindings":{"count":"number","task":"promise","label":"string","wrong":"number","certain":"string"}}});
    fs::write(&path, hints.to_string()).unwrap();
    let args = [
        "--application",
        "--standard-globals",
        "--plan-state-guards",
        "--state-hints",
        "hints.json",
    ];
    let base = run(dir.path(), &args[..2], 1);
    let r = run(dir.path(), &args, 1);
    for field in ["coverage", "project", "status", "state_binding"] {
        assert_eq!(base[field], r[field]);
    }
    let plan = &r["state_guards"];
    assert_eq!(plan["sites"], 3, "{}", r["diagnostic"]);
    let sites = plan["modules"]["entry.js"]["sites"].as_array().unwrap();
    let count = sites.iter().find(|s| s["proposed"] == "number").unwrap();
    let req = count["requires"].as_array().unwrap();
    assert_eq!(req.len(), 3);
    assert!(req[0]["initial"].is_array());
    assert!(
        sites
            .iter()
            .all(|s| s["candidate"]["status"] == "MODEL_CHECKED")
    );
    let label = sites.iter().find(|s| s["proposed"] == "string").unwrap();
    assert_eq!(
        label["requires"][0]["admitted"],
        serde_json::json!(["string", "null"])
    );
    for (key, value) in [
        ("bindings", serde_json::json!({"label":"evil()"})),
        ("sha256", serde_json::json!("stale")),
    ] {
        hints["entry.ts"][key] = value;
        fs::write(&path, hints.to_string()).unwrap();
        let bad = run(dir.path(), &args, 1);
        assert!(bad.get("state_guards").is_none());
        assert!(bad["diagnostic"].as_str().unwrap().contains("hint"));
    }
}

#[test]
fn map_brand_checks_require_standard_globals_and_unshadowed_bindings() {
    let dir = tree(&[(
        "app/entry.js",
        r"
        export function run(x){
            let one=new Map();one=x;
            let two=new Map();two=((v)=>{Map.prototype.has.call(v,0);return v})(x);
            let three=new Map();three=((v)=>{Map.prototype.has.call(v,0);v=x;return v})(x);
            let four=new Map();{const Map=x;four=x;}
        }
    ",
    )]);
    let r = run(
        dir.path(),
        &["--application", "--standard-globals", "--plan-state-guards"],
        2,
    );
    let states = checks(&r, "binding_state");
    assert_eq!(states[1]["status"], "MODEL_CHECKED");
    assert_eq!(states[2]["status"], "UNSUPPORTED");
    assert_eq!(r["state_guards"]["sites"], 2);
    let plain = run(dir.path(), &["--application", "--plan-state-guards"], 2);
    assert_eq!(plain["state_guards"]["sites"], 0);
}

fn producer_states(body: &str, flags: &[&str]) -> Vec<Value> {
    let report = origin_report(body, flags);
    let mut states = checks(&report, "binding_state");
    states.sort_by_key(|s| s["span"][0].as_u64());
    states.into_iter().cloned().collect()
}

#[test]
fn producer_defaults_are_selected_only_for_missing_or_undefined_inputs() {
    let states = producer_states(
        r"
        function privateCall(x=1){let a=x; a=1}
        privateCall(); privateCall(undefined);privateCall(2);
        function mixed(x=1){let b=x;b=1}
        mixed();mixed(null);
        function escaped(x=1){let c=x;c=1}
        escaped();external(escaped);
        function value(x,y=x){return y}
        export function run(v){
            let d=value(1);d=1;
            let e=value(1,undefined);e=1;
            let f=value(1,null);f=null;
            let g=value(1,v);g=1;
        }
    ",
        &["--application"],
    );
    assert_eq!(states.len(), 7);
    for i in [0, 1, 3, 4] {
        assert_eq!(states[i]["status"], "MODEL_CHECKED", "{:?}", states[i]);
    }
    assert_eq!(states[1]["state"]["initial_empty"], "null");
    assert_eq!(states[1]["state"]["initial_payload"], true);
    assert_eq!(states[1]["state"]["invariant"], "number");
    for i in [2, 5, 6] {
        assert_eq!(states[i]["status"], "UNSUPPORTED", "{:?}", states[i]);
    }
    assert_eq!(states[5]["state"]["initial_empty"], "null");
}

#[test]
fn producer_cycles_require_all_initial_values_and_all_writes() {
    let states = producer_states(
        r"
        export function run(v){
            let a=1,b=2,c=3;a=b;b=c;c=a;
            let d=0,e=0,f=0;d=e;e=f;f=d;f=v;
            let g=null,h=1;g=h;h=g;
            let i=v,j=1;i=j;j=i;
            let k=1;k=d;
        }
    ",
        &["--application"],
    );
    assert_eq!(states.len(), 11);
    for i in [0, 1, 2] {
        assert_eq!(states[i]["status"], "MODEL_CHECKED", "{:?}", states[i]);
    }
    for i in [3, 4, 5, 6, 7, 8, 9, 10] {
        assert_eq!(states[i]["status"], "UNSUPPORTED", "{:?}", states[i]);
    }
}

#[test]
fn producer_promises_do_not_predict_fulfillment_or_trust_arbitrary_species() {
    let source = r"
        async function uncertain(x){if (x) return x;throw 0}
        async function empty(){}
        async function* stream(){yield 1}
        export async function run(x){
            let a=uncertain(x);a=empty();
            let b=empty();b=(async()=>x)();
            let c=empty();c=uncertain(x).then(x);
            let d=0;d=await uncertain(x);
            let e=empty();e=stream();
            let f=empty();f=x.then(x);
            let g=empty();g=Promise.resolve(x).catch(x);
            let h=empty();h=await empty();
        }";
    for (flags, chain) in [
        (&["--application"][..], "UNSUPPORTED"),
        (
            &["--application", "--standard-globals"][..],
            "MODEL_CHECKED",
        ),
    ] {
        let states = producer_states(source, flags);
        assert_eq!(states.len(), 8);
        for s in &states[..2] {
            assert_eq!(s["state"]["invariant"], "promise");
            assert_eq!(s["status"], "MODEL_CHECKED", "{s}");
        }
        assert_eq!(states[2]["status"], chain);
        for s in &states[3..] {
            assert_eq!(s["status"], "UNSUPPORTED", "{s}");
        }
    }
}

#[test]
fn producer_views_must_be_fresh_and_all_callers_must_agree() {
    let source = r"
        async function view(buf){return new DataView(buf)}
        async function indirect(buf){const v=new DataView(buf);alter(v);return v}
        function read(v){let n=v.getUint32(0);n=1;let large=0n;large=v.getBigInt64(0)}
        function mixed(v){let i=0;i=v.byteLength}
        export async function run(buf){
            const v=await view(buf);read(v);mixed(v);mixed(buf);
            let bad=0;bad=(await indirect(buf)).getInt8(0);
            let method=0;method=v.readInt32(0);
        }
        export function shadow(DataView){let n=0;n=new DataView().getUint8(0)}
    ";
    for flags in [
        &["--application", "--standard-globals"][..],
        &["--application", "--standard-collections"][..],
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
        ][..],
    ] {
        let states = producer_states(source, flags);
        assert_eq!(states.len(), 6);
        for (i, s) in states.iter().enumerate() {
            let expected = if i < 2 && flags.len() == 3 {
                "MODEL_CHECKED"
            } else {
                "UNSUPPORTED"
            };
            assert_eq!(s["status"], expected, "{s}");
        }
    }
}

#[test]
fn producer_web_results_require_the_selected_host_and_real_bindings() {
    let source = r"
        export async function run(file, fake){
            let text;text=new TextDecoder().decode(file);
            let stream;stream=await navigator.mediaDevices.getUserMedia({});
            let bitmap=null;bitmap=file ? await createImageBitmap(file) : null;
            let canvas;canvas=new OffscreenCanvas(1,1);
            let context;context=new AudioContext();
            let other;other=await fake.mediaDevices.getUserMedia({});
        }
        export function f(TextDecoder){let data;data=new TextDecoder().decode()}
    ";
    let enabled = producer_states(
        source,
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
            "--browser-globals",
        ],
    );
    for (s, kind) in enabled.iter().zip([
        "string",
        "media_stream",
        "image_bitmap",
        "offscreen_canvas",
        "audio_context",
        "unknown",
        "unknown",
    ]) {
        assert_eq!(s["state"]["invariant"], kind, "{s}");
    }
    assert_eq!(enabled.len(), 7);
    assert_eq!(enabled[2]["state"]["transitions"][0]["also_empty"], "null");
    for s in producer_states(
        source,
        &[
            "--application",
            "--standard-globals",
            "--standard-collections",
        ],
    ) {
        assert_eq!(s["status"], "UNSUPPORTED", "{s}");
    }
}

#[test]
fn producer_functions_are_values_only_in_plain_storage() {
    let report = origin_report(
        r"
        import {useState} from 'react';
        export function run(x){
            let a=()=>1;a=async function f(){};
            const [value,send]=useState(a);send(a);
            let resolveLater;
            new Promise(resolve=>{resolveLater=resolve});
            let forged;
            new x(resolve=>{forged=resolve});
            let recursive;
            new Promise(function task(resolve){recursive=resolve;task(1)});
        }
    ",
        &["--application", "--standard-globals"],
    );
    let states = checks(&report, "binding_state");
    assert_eq!(states.len(), 4);
    for s in &states[..2] {
        assert_eq!(s["state"]["invariant"], "function", "{s}");
    }
    for s in &states[2..] {
        assert_eq!(s["status"], "UNSUPPORTED", "{s}");
    }
    assert_eq!(checks(&report, "hook_state")[0]["status"], "UNSUPPORTED");
}

#[test]
fn producer_nullable_joins_keep_both_outcomes_and_reject_incompatible_arms() {
    let states = producer_states(
        r"
        export function run(flag,x){
            let a=null;a=flag?null:'ok';
            let b;b=flag?{}:undefined;
            let c=null;c=flag?{}:undefined;
            let d=null;d=flag?null:x;
            let e=1;e=flag?1:null;
            let f=null;f=flag?1:null;f=flag?'bad':null;
        }",
        &["--application"],
    );
    assert_eq!(states.len(), 6);
    for s in &states[..2] {
        assert_eq!(s["status"], "MODEL_CHECKED", "{s}");
        assert_eq!(
            s["state"]["initial_empty"],
            s["state"]["transitions"][0]["also_empty"]
        );
    }
    for s in &states[2..] {
        assert_eq!(s["status"], "UNSUPPORTED", "{s}");
    }
}

const DATA_FLAGS: &[&str] = &[
    "--application",
    "--standard-globals",
    "--standard-collections",
    "--closed-jsx",
    "--closed-collections",
    "--immutable-data",
];
const DICTIONARY: &str = r"
import {cache} from 'react';
import dynamic from 'next/dynamic';
import {names} from './keys';
const Lazy = dynamic(async function load(){const mod=await import('./view');return mod.View;});
async function load(country) {
    switch(country) {
        case 1: return (await import('./left')).labels;
        case 2: return (await import('./right')).labels;
        default: throw new Error();
    }
}
function combine(...records) {
    const result={};
    for (const row of records) Object.assign(result,row);
    return result;
}
function lookup(table) {return function at(key){return table[key];};}
async function build(country) {
    const [data]=await Promise.all([load(country)]);
    return lookup(combine(data));
}
const cached = cache(build);
function get(country){return cached(country);}
function project(keys,value) {
    return Object.fromEntries(keys.map(function pair(k){return [k,value(k)];}));
}
function select(f,keys){return project(keys,f);}
export async function Page({country}){
    const label=await get(country);
    return <Lazy captions={select(label,names)}/>;
}
export function unknown(x){let n=1;n=x;return n;}
";

#[test]
fn immutable_projection_checks_the_intersection_of_all_loader_exits() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/page.tsx", DICTIONARY),
        (
            "app/keys.ts",
            "const base=['ok','other'];export const names=[...base,'absent'];",
        ),
        (
            "app/left.ts",
            "export const labels={ok:'one',absent:'gone',omitted:'x'};",
        ),
        (
            "app/right.ts",
            "function id(x){return x;} export const labels=id({ok:'two',omitted:'x'});",
        ),
        (
            "app/view.tsx",
            r"import {useState} from 'react';
        export function View({captions}){
            const [,a]=useState('');a(captions['ok']);
            const [,b]=useState('');b(captions['absent']);
            const [,c]=useState('');c(captions['omitted']);
            return null;
        }",
        ),
    ]);
    let checked = |flags: &[&str]| {
        let r = run(dir.path(), flags, 2);
        let states = checks(&r, "hook_state");
        assert_eq!(states.len(), 3);
        for c in &states {
            if c["status"] == "MODEL_CHECKED" {
                assert!(
                    c["state"]["sources"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .any(|s| s["rule"] == "immutable_data")
                );
            } else {
                assert_eq!(c["status"], "UNSUPPORTED");
            }
        }
        states
            .into_iter()
            .filter(|c| c["status"] == "MODEL_CHECKED")
            .count()
    };
    assert_eq!(checked(&DATA_FLAGS[..5]), 0);
    assert_eq!(checked(DATA_FLAGS), 1);
    for source in [
        DICTIONARY.replace(
            "import {names} from './keys';",
            "const names=['ok','absent'];",
        ),
        DICTIONARY.replace(
            "return <Lazy captions={select(label,names)}/>;",
            "const result=select(label,names);return <Lazy captions={result}/>;",
        ),
    ] {
        assert_ne!(source, DICTIONARY);
        fs::write(dir.path().join("app/page.tsx"), source).unwrap();
        assert_eq!(checked(DATA_FLAGS), 1);
    }
    for (from, to) in [
        ("value(k)", "value('different')"),
        ("return table[key]", "return table.missing"),
        ("default: throw new Error();", "default: return {};"),
        ("Object.assign(result,row)", "Object.assign(row,result)"),
        (
            "function project(keys,value) {",
            "function project(keys,value) { const Object = other;",
        ),
        (
            "return <Lazy",
            "if(country) return <Lazy captions={{}}/>; return <Lazy",
        ),
        ("return [k,value(k)]", "return [k,42]"),
        ("const label=await", "names.pop(); const label=await"),
        ("return <Lazy", "const other = Lazy; return <Lazy"),
        (
            "return <Lazy",
            "const ns=await import('./view'); return <Lazy",
        ),
    ] {
        assert!(DICTIONARY.contains(from));
        fs::write(
            dir.path().join("app/page.tsx"),
            DICTIONARY.replace(from, to),
        )
        .unwrap();
        assert_eq!(checked(DATA_FLAGS), 0, "{to}");
    }
    fs::write(dir.path().join("app/page.tsx"), DICTIONARY).unwrap();
    fs::write(
        dir.path().join("app/right.ts"),
        "export const labels={ok:null};",
    )
    .unwrap();
    assert_eq!(checked(DATA_FLAGS), 0);
}

#[test]
fn normal_member_access_must_dominate_destructuring_of_the_same_binding() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/input.ts",
            r"
        function read({id}){return id;}
        function first(v){v.x;return read(v);}
        function ordered(v){return pair(v.x, read(v));}
        function optional(v){v?.x;return read(v);}
        function logical(v,cond){cond && v.x;return read(v);}
        function branch(v,cond){if(cond)v.x;return read(v);}
        function later(v){return pair(read(v),v.x);}
        function caught(v){try{v.x;}catch{}return read(v);}
        function changed(v){v.x;v=null;return read(v);}
        function deferred(v){const f=()=>v.x;return read(v);}
        function nested(v){v.x;return ()=>read(v);}
        function shadow(v){v.x;return (v)=>read(v);}
    ",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 2);
    let calls = checks(&r, "call_pattern");
    assert_eq!(calls.len(), 11);
    for (i, call) in calls.iter().enumerate() {
        assert_eq!(
            call["status"],
            if i < 2 {
                "MODEL_CHECKED"
            } else {
                "UNSUPPORTED"
            },
            "{call}"
        );
    }
}

#[test]
fn returns_establish_only_the_outer_shape_of_a_destructured_argument() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/shape.ts",
            r"
    function flat({id}){}
    function deep({field:{id}}){}
    function pair([x,y]){}
    function array(flag){if(flag)return [];return [1,2];}
    function record(flag){if(flag)return {id:1};return {id:2};}
    function nullable(flag){if(flag)return null;return {id:3};}
    export function test(flag){
        flat(record(flag));pair(array(flag));deep(record(flag));
        flat(nullable(flag));pair(record(flag));flat(unknown(flag));
    }",
        ),
    ]);
    let args = ["--application", "--standard-collections"];
    let r = run(dir.path(), &args, 2);
    let calls = checks(&r, "call_pattern");
    assert_eq!(calls.len(), 6);
    for (i, c) in calls.iter().enumerate() {
        assert_eq!(
            c["status"],
            if i < 2 {
                "MODEL_CHECKED"
            } else {
                "UNSUPPORTED"
            },
            "{c}"
        );
    }
    let r = run(dir.path(), &args[..1], 2);
    assert_eq!(checks(&r, "call_pattern")[1]["status"], "UNSUPPORTED");
}

#[test]
fn jsx_known_components_require_pins_and_validate_memo_parameters() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/ui.tsx",
            r#"
    import { Component, createContext, memo, ViewTransition } from 'react';
    import Link from 'next/link';
    const Ctx=createContext(null);
    class Simple extends Component { render(){return null;} }
    class Manual extends Component { constructor(x){super(x);} }
    const Wrapped=memo(function View({value:{id}}){return id;});
    const Unknown=memo(external);
    export function page() {
      return [<Ctx value={1}/>,<Simple/>,<Manual/>,<Wrapped value={{id:1}}/>,
        <Wrapped value={null}/>,<Unknown/>,<Link href="/"/>,<Link {...props}/>,<ViewTransition/>];
    }"#,
        ),
    ]);
    let r = run(dir.path(), &["--application"], 1);
    let components = checks(&r, "jsx_component");
    assert_eq!(components.len(), 6, "{components:?}");
    assert_eq!(components[0]["reason"], "implicit_constructor");
    assert_eq!(components[1]["status"], "UNSUPPORTED");
    assert_eq!(components[2]["status"], "MODEL_CHECKED");
    assert_eq!(components[3]["reason"], "nullish_destructuring");
    assert_eq!(components[4]["status"], "UNSUPPORTED");
    assert_eq!(components[5]["status"], "UNSUPPORTED");
    assert_eq!(
        checks(&r, "jsx_builtin")
            .iter()
            .map(|c| c["reason"].as_str().unwrap())
            .collect::<Vec<_>>(),
        [
            "context_data_config",
            "next_data_config",
            "react_data_config"
        ]
    );
    fs::write(dir.path().join("app/package.json"), "{}").unwrap();
    let r = run(dir.path(), &["--application"], 2);
    assert_eq!(checks(&r, "jsx_builtin"), [] as [&Value; 0]);
    assert!(
        checks(&r, "jsx_component")
            .iter()
            .all(|c| c["status"] == "UNSUPPORTED")
    );
}

#[test]
fn rest_forwarding_checks_void_children_and_aliases() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/inputs.tsx",
            r#"
    function Text(input){const {label,...rest}=input;return <input {...rest}/>;}
    function Unsafe(input){const {label,...rest}=input;return <img {...rest}/>;}
    function Alias(input){const {label,...rest}=input;other(rest);return <div {...rest}/>;}
    function Raw(input){const {label,...rest}=input;return <div {...rest}/>;}
    function Direct(input){return <img {...input}/>;}
    export function page(){return [<Text label="hi"/>,<Unsafe>bad</Unsafe>,<Alias/>,<Raw dangerouslySetInnerHTML={html}/>,<Direct/>];}
    "#,
        ),
    ]);
    let r = run(dir.path(), &["--application", "--closed-jsx"], 2);
    let hosts = checks(&r, "jsx_host");
    assert_eq!(hosts.len(), 5);
    for (i, c) in hosts.iter().enumerate() {
        assert_eq!(
            c["status"],
            if matches!(i, 0 | 4) {
                "MODEL_CHECKED"
            } else {
                "UNSUPPORTED"
            },
            "{c}"
        );
    }
}

#[test]
fn immutable_rows_require_a_common_own_field_on_every_possible_element() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/rows.ts",
            "export const rows=[{w:1,id:'x'},{w:2,id:7}];",
        ),
        (
            "app/main.ts",
            r"
        import {rows} from './rows';
        export function update(){
          let a=0,b='',c=0,d=0,e=0,f=0,g=0,h=0;
          const selected=rows.find(row=>row.w>0);
          if(selected)a=selected.w;
          for(const row of rows)b=row.id;
          rows.map(row=>{c=row.w;});
          const sparse=[{w:1},,{w:2}];
          for(const row of sparse)d=row.w;
          const local=[[1,2],[3,4]];
          for(const [i,row] of local.entries()){e=row[0];f=i;}
          const changed=[{w:0}];
          changed.push({w:'bad'});
          for(const row of changed)g=row.w;
          const ambiguous=[{w:0},{get w(){return 'bad';}}];
          for(const row of ambiguous)h=row.w;
          return [a,b,c,d,e,f,g,h];
        }",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    let statuses = checks(&r, "binding_state")
        .into_iter()
        .map(|c| c["status"].as_str().unwrap())
        .collect::<Vec<_>>();
    assert_eq!(
        statuses,
        [
            "MODEL_CHECKED",
            "UNSUPPORTED",
            "MODEL_CHECKED",
            "UNSUPPORTED",
            "MODEL_CHECKED",
            "MODEL_CHECKED",
            "UNSUPPORTED",
            "UNSUPPORTED"
        ]
    );
    let plain = run(dir.path(), &DATA_FLAGS[..5], 2);
    assert_eq!(
        checks(&plain, "binding_state")
            .iter()
            .filter(|c| c["status"] == "MODEL_CHECKED")
            .count(),
        1
    );
    let exposed = tree(&[
        ("app/rows.ts", "export const rows=[{w:1},{w:2}];"),
        (
            "app/main.ts",
            r"
            import {rows} from './rows';
            export function update(predicate){
                let a=0,b=0;
                const selected=rows.find(predicate);
                if(selected)a=selected.w;
                rows.map(row=>{b=row.w;});
            }
        ",
        ),
    ]);
    let r = run(exposed.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 2);
    expect_record_checks(&r, "binding_state", &[]);
}

#[test]
fn only_normal_returns_from_complete_switches_and_simple_finalizers() {
    let dir = tree(&[(
        "app/test.ts",
        r"
        function one(x){switch(x){case 1:return 1;default:return 2;}}
        function two(x){switch(x){case 1:return 1;}}
        function branch(x,c){switch(x){case 1:if(c) break;return 1;default:return 2;}return 'bad';}
        function three(x){try{return 1;}finally{x();}}
        function four(x){try{return 1;}finally{if(x)return 'bad';}}
        async function good(){return {value:1};}
        async function bad(){return {then(resolve){resolve('bad');}};}
        export async function test(x,...args){
          let a=0,b=0,c=0,d=0,e={},f={},g=0,h=0,j=0;
          a=one(x);b=two(x);c=three(x);d=four(x);e=await good();f=await bad();g=args.length;
          for (const [i] of x.entries())h=i;
          j=branch(x,args.length);
          return [a,b,c,d,e,f,g,h,j];
        }
    ",
    )]);
    let r = run(dir.path(), &DATA_FLAGS[..3], 2);
    let states = checks(&r, "binding_state");
    assert_eq!(states.len(), 9);
    for (i, state) in states.iter().enumerate() {
        assert_eq!(
            state["status"],
            if i < 8 && i % 2 == 0 {
                "MODEL_CHECKED"
            } else {
                "UNSUPPORTED"
            },
            "{state}"
        );
    }
}

#[test]
fn parameter_domains_are_additive_and_do_not_overwrite_the_base_verdict() {
    let text = r"
        function read({value}){return value;}
        export function save(x:number,row,values,mutable){
            let a=0,b='',c=0,d=0,e=0,f=0;
            a=x;
            b=row.name;
            for(const n of values)c=n;
            mutable='bad';d=mutable;
            e=row.name;
            f='bad';
            read(row.payload);
            return [a,b,c,d,e,f];
        }
    ";
    let dir = tree(&[("app/test.ts", text)]);
    let base = run(dir.path(), &DATA_FLAGS[..3], 1);
    let manifest = serde_json::json!({"test.ts":{"sha256":parity_core::sha256(text.as_bytes()),"parameters":{"x":"number","row":"record","row.name":"string","row.payload":"record","values":"array","values[]":"number","mutable":"number"}}});
    let bytes = manifest.to_string();
    fs::write(dir.path().join("domains.json"), &bytes).unwrap();
    let args = [
        "--application",
        "--standard-globals",
        "--standard-collections",
        "--assume-parameters",
        "domains.json",
    ];
    let r = run(dir.path(), &args, 1);
    assert_eq!(base["project"], r["project"]);
    assert_eq!(base["coverage"], r["coverage"]);
    assert!(base.get("parameter_analysis").is_none());
    assert_eq!(
        r["policy"]["parameter_domains"]["sha256"],
        parity_core::sha256(bytes.as_bytes())
    );
    let analysis = &r["parameter_analysis"];
    assert_eq!(analysis["verified"], 4, "{analysis}");
    assert_eq!(analysis["violated"], 1);
    let entries = analysis["modules"]["test.js"].as_array().unwrap();
    for entry in entries {
        let check = &entry["check"];
        let original = &base["project"]["modules"]["test.js"]["checks"]
            [usize::try_from(entry["index"].as_u64().unwrap()).unwrap()];
        assert_eq!(original["status"], "UNSUPPORTED");
        assert_eq!(original["span"], check["span"]);
        assert!(check.to_string().contains("parameter_domain"));
    }
}

#[test]
fn tuple_and_record_patterns_keep_only_definite_common_columns() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/loop.ts",
            r"
        export function update(){
          let a=0,b='',c=0,d=0;
          const tuples=[[1,'a'],[2,'b']];
          for(const [x,y] of tuples){a=x;b=y;}
          const records=[{n:1},{n:2}];
          records.forEach(({n})=>{c=n;});
          const missing=[[1],[]];
          for(const [value] of missing)d=value;
          return [a,b,c,d];
        }",
        ),
    ]);
    let report = run(dir.path(), DATA_FLAGS, 2);
    let states = checks(&report, "binding_state");
    assert_eq!(states.len(), 4);
    for (i, state) in states.iter().enumerate() {
        assert_eq!(
            state["status"],
            if i == 3 {
                "UNSUPPORTED"
            } else {
                "MODEL_CHECKED"
            },
            "{state}"
        );
    }
}

#[test]
fn only_normal_dominating_validation_can_refine_a_stable_input() {
    let dir = tree(&[(
        "app/guards.ts",
        r"
        function requireNumber(x){if(typeof x!=='number'){throw 1}}
        async function later(x){if(typeof x!=='number')throw 1}
        function* deferred(x){if(typeof x!=='number')throw 1}
        function returns(x){if(typeof x!=='number')return}
        function defaulted(x=0){if(typeof x!=='number')throw 1}
        export function set(ok,a,b,c,d,e,f,g,h,i,j,k){
            let v=0,w=0,x=0,y=0,z=0,aa=0,bb=0,cc=0,dd=0,ee=0,ff=0;
            requireNumber(a);
            if(typeof b!=='number')return;
            if(!Number.isFinite(c)||!ok)return;
            v=a;w=b;x=c;
            later(d);y=d;
            deferred(e);z=e;
            returns(f);aa=f;
            defaulted(g);bb=g;
            if(ok)requireNumber(h);cc=h;
            try{requireNumber(i)}catch{}dd=i;
            requireNumber(j);j=ok;ee=j;
            requireNumber(...[k]);ff=k;
            return [v,w,x,y,z,aa,bb,cc,dd,ee,ff]
        }
    ",
    )]);
    let report = run(dir.path(), &DATA_FLAGS[..3], 2);
    let states = checks(&report, "binding_state");
    assert_eq!(states.len(), 11);
    for (i, s) in states.iter().enumerate() {
        assert_eq!(
            s["status"],
            if i < 3 {
                "MODEL_CHECKED"
            } else {
                "UNSUPPORTED"
            },
            "{s}"
        );
    }
}

#[test]
fn throwing_input_candidate_has_separate_evidence_for_fields_and_parameters() {
    let text = r"
        function read({x}){return x}
        export function write(x,row,items){
            'use strict';
            let v=0,w='',a=[];
            v=x;w=row.name;a=items;
            read(row.payload);
            return [v,w,a]
        }";
    let dir = tree(&[("app/write.ts", text)]);
    let manifest = serde_json::json!({"write.ts":{"sha256":parity_core::sha256(text.as_bytes()),"parameters":{"x":"number","row":"record","row.name":"string","row.payload":"record","items":"array"}}});
    fs::write(dir.path().join("facts.json"), manifest.to_string()).unwrap();
    let args = [
        "--application",
        "--standard-globals",
        "--standard-collections",
        "--assume-parameters",
        "facts.json",
        "--plan-input-guards",
    ];
    let original = run(dir.path(), &args[..5], 2);
    let checked = run(dir.path(), &args, 2);
    for key in ["coverage", "project", "parameter_analysis", "status"] {
        assert_eq!(original[key], checked[key]);
    }
    assert_ne!(original["state_binding"], checked["state_binding"]);
    let plan = &checked["input_guards"];
    assert_eq!(plan["verified"], 4, "{plan}");
    assert_eq!(plan["remaining"], 0);
    assert_eq!(plan["scope"], "GUARDED_CANDIDATE_ONLY");
    assert!(!plan.to_string().contains("parameter_domain"));
    assert_eq!(
        fs::read_to_string(dir.path().join("app/write.ts")).unwrap(),
        text
    );
}

fn expect_record_checks(report: &Value, kind: &str, expected: &[usize]) {
    let sites = checks(report, kind);
    for (i, c) in sites.iter().enumerate() {
        assert_eq!(
            c["status"],
            if expected.contains(&i) {
                "MODEL_CHECKED"
            } else {
                "UNSUPPORTED"
            },
            "site {i}: {c}"
        );
    }
}

#[test]
fn record_flow_audits_every_alias_and_private_call() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0,j=0,k=0;
        function leaf({n:value}){a=value}
        const relay=record=>{const copy=record;leaf(copy)};
        const payload={n:1};relay(payload);relay({n:2});
        function enqueue(p){queueMicrotask(()=>{b=p.n})}
        enqueue({n:1});
        function mixed({n}){c=n} mixed({n:2});mixed({n:'s'});
        function mutate(p){p.n='x';d=p.n}
        const obj={n:1};mutate(obj);
        function accessor(p){e=p.n} accessor({get n(){return 1}});
        function leaks(p){f=p.n} const escaped={n:1};send(escaped);leaks(escaped);
        function missing({n}){g=n} missing({other:1});
        function defaults({n=0}){h=n} defaults({n:1});
        function sneaky(p){arguments[0].n='x';i=p.n} sneaky({n:1});
        function later(p){const alias=p;laterWrite(()=>{alias.n='x'});j=p.n}
        later({n:0});
        export function open(p){k=p.n}open({n:1});
    ",
    )]);
    let r = run(dir.path(), &["--application"], 2);
    assert_eq!(checks(&r, "binding_state").len(), 11);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn record_flow_projects_only_fresh_own_data_on_all_exits() {
    let dir = tree(&[
        (
            "app/lib.ts",
            r"
            export function choose(flag,x){if(flag)return {n:x};return {n:2}}
            export const other=flag=>flag?{n:0}:{n:'x'};
            export const get=()=>({get n(){return 1}});
            export async function later(){return {n:1}}
            export function partial(flag){if(flag)return {n:2}}
        ",
        ),
        (
            "app/main.ts",
            r"
            import {choose,other,get,later,partial} from './lib';
            export function read(flag) {
                let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0;
                a=choose(flag,1).n;
                const r=choose(flag,2);const copy=r;b=copy['n'];
                c=other(flag).n;d=get().n;e=later().n;f=partial(flag).n;
                const leak=choose(flag,1);send(leak);g=leak.n;
                const bad=choose(flag,1);bad.n='x';h=bad.n;
                i=choose(flag,'s').n;
                return [a,b,c,d,e,f,g,h,i]
            }
        ",
        ),
    ]);
    let r = run(dir.path(), &["--application"], 2);
    assert_eq!(checks(&r, "binding_state").len(), 9);
    expect_record_checks(&r, "binding_state", &[0, 1]);
    fs::write(
        dir.path().join("app/main.ts"),
        "import {choose} from './lib'; let x='';x=choose(true,1).n;",
    )
    .unwrap();
    let r = run(dir.path(), &["--application"], 1);
    assert_eq!(checks(&r, "binding_state")[0]["status"], "VIOLATED");
}

#[test]
fn record_flow_jsx_inputs_must_agree_and_remain_private() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r"
        import {useState} from 'react';
        function A({row}){const [x,set]=useState(0);set(row.n);return null}
        function B({row}){const [x,set]=useState(0);set(row.n);return null}
        function C({row}){const [x,set]=useState(0);row.n='x';set(row.n);return null}
        export function page(){return [<A row={{n:1}}/>,<B row={{n:1}}/>,<B row={{n:'bad'}}/>,<C row={{n:1}}/>]}
    ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "hook_state").len(), 3);
    expect_record_checks(&r, "hook_state", &[0]);
    expect_record_checks(&run(dir.path(), &DATA_FLAGS[..5], 2), "hook_state", &[]);
}

#[test]
fn record_flow_indirect_jsx_does_not_certify_the_lookup() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r"
        function A(p){return <div {...p}/>}
        function B(p){return <img {...p}/>}
        function C(p){return <img {...p}/>}
        function D(p){return <div {...p}/>}
        function E(p){return <div {...p}/>}
        const views={left:A,right:B}, others={extra:C}, unknown={also:D};
        leak(unknown);
        export const publicViews={item:E};
        export function View({k}){const Item=k?views[k]:A;const Image=others[k];return [<Item/>,<Image>bad</Image>,<D/>,<E/>]}
    ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "jsx_host").len(), 5);
    expect_record_checks(&r, "jsx_host", &[0, 1]);
    assert_eq!(checks(&r, "jsx_component")[0]["status"], "UNSUPPORTED");
    expect_record_checks(&run(dir.path(), &DATA_FLAGS[..5], 2), "jsx_host", &[]);
}

#[test]
fn record_flow_arrays_require_dense_unmodified_sources() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        export function visit(input) {
            let a=[],b=[],c='',d=[],e=[],f=[],g=[],h=[],i=[];
            const pairs=[[1],[2]], entries=Object.entries(input), keys=Object.keys(input);
            pairs.forEach(x=>{a=x});for(const pair of entries)b=pair;
            for(const key of keys)c=key;
            const sparse=[[1],,[2]];for(const x of sparse)d=x;
            const mixed=[[1],{}];for(const x of mixed)e=x;
            const changed=[[1]];changed.push(null);for(const x of changed)f=x;
            const alias=[[1]];const other=alias;other.push(null);for(const x of alias)g=x;
            const failed=Object.entries(input);change(failed);for(const x of failed)h=x;
            const [first,...rest]=input;i=rest;
            return [a,b,c,d,e,f,g,h,i]
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 9);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 8]);
}

#[test]
fn record_flow_checks_direct_arguments_and_destructured_results() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0;
        const make=n=>({n,size:n});
        function read(p){a=p.n} read(make(1));
        const {n:value}=make(1); b=value;
        function unpack({n}){c=n}unpack(make(2));
        d=make(3).size;
        function exposed(p){other(p);e=p.n}exposed(make(1));
        function partial(p){f=p.n}partial(make(1));partial({n:false});
        const {missing,n:found}=make(2);g=found;
    ",
    )]);
    let r = run(dir.path(), &["--application"], 2);
    assert_eq!(checks(&r, "binding_state").len(), 7);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 3]);
}

const HOST_FLAGS: &[&str] = &[
    "--application",
    "--react-events",
    "--standard-globals",
    "--standard-collections",
    "--browser-globals",
];

#[test]
fn state_domains_host_reads_require_exclusive_dispatch() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r#"
        import {useState} from 'react';
        export function A(props){
            const [a,setA]=useState(''), [b,setB]=useState(false), [c,setC]=useState(0);
            const [d,setD]=useState(null), [e,setE]=useState(null), [f,setF]=useState('');
            const [g,setG]=useState(''), [h,setH]=useState(''), [i,setI]=useState('');
            const [j,setJ]=useState(0), [k,setK]=useState(0), [l,setL]=useState(null);
            const [m,setM]=useState(''), [n,setN]=useState(0), [o,setO]=useState(0);
            const send=v=>setG(v.currentTarget.value);
            save(setL);
            return [<input onChange={v=>setA(v.currentTarget.value)}/>,
                <input onInput={v=>setB(v.currentTarget.checked)}/>,
                <video onTimeUpdate={v=>setC(v.currentTarget.currentTime)}/>,
                <div ref={setD}/>,<div is="x-cell" ref={setE}/>,
                <input onInput={v=>{save(v);setF(v.currentTarget.value)}}/>,
                <input onChange={send}/>,<textarea onChange={v=>setH(v.target.value)}/>,
                <input {...props} onChange={v=>setI(v.currentTarget.value)}/>,
                <div onScroll={v=>setJ(v.currentTarget.scrollTop)}/>,
                <select onChange={v=>setK(v.currentTarget.valueAsNumber)}/>,
                <div onScroll={v=>save(()=>setN(v.currentTarget.scrollTop))}/>,
                <div onScroll={async v=>{await wait();setO(v.currentTarget.scrollTop)}}/>,
                <div ref={setL}/>,<input onChange={function handle(v){save(handle);setM(v.currentTarget.value)}}/>];
        }
    "#,
        ),
    ]);
    let r = run(dir.path(), HOST_FLAGS, 2);
    let states = checks(&r, "hook_state");
    assert_eq!(states.len(), 15);
    expect_record_checks(&r, "hook_state", &[0, 1, 2, 3, 9]);
    assert_eq!(states[3]["state"]["invariant"], "dom_element");
    assert_eq!(states[3]["state"]["transitions"][0]["also_empty"], "null");
    expect_record_checks(&run(dir.path(), &HOST_FLAGS[..4], 2), "hook_state", &[0, 1]);
    expect_record_checks(
        &run(dir.path(), &["--application", "--browser-globals"], 2),
        "hook_state",
        &[],
    );
}

#[test]
fn state_domains_observer_callbacks_require_untouched_entries() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
        let a=false,b=false,c=false,d=false,e=false;
        new IntersectionObserver(items=>{const x=items.at(-1);if(x){const n=x.isIntersecting;a=n}});
        new IntersectionObserver(items=>{items.push({isIntersecting:0});const x=items.at(-1);if(x){const n=x.isIntersecting;b=n}});
        new IntersectionObserver(items=>{const x=items.at(0);change(x);const n=x.isIntersecting;c=n});
        function f(IntersectionObserver){new IntersectionObserver(items=>{const x=items.at(0);const n=x.isIntersecting;d=n})}
        new IntersectionObserver(function observe(items){save(observe);const x=items.at(0);const n=x.isIntersecting;e=n});
    ",
        ),
    ]);
    let r = run(dir.path(), HOST_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
    expect_record_checks(&run(dir.path(), &HOST_FLAGS[..4], 2), "binding_state", &[]);
}

#[test]
fn state_domains_nullable_seeds_require_all_writers() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
        const hits=new Map(), weak=new WeakMap(), mixed=new Map(), shared=new Map(), aliased=new Map();
        export const publicCache=new Map();
        export function read(key,input){
            let a=hits.get(key); if(!a){a=new Intl.Segmenter();hits.set(key,a)}
            let b=weak.get(key); if(!b){b=new Intl.ListFormat();weak.set(key,b)}
            let c=mixed.get(key); if(!c){c=1;mixed.set(key,c)} mixed.set('other',input);
            let d=shared.get(key); if(!d){d=1;save(shared.set(key,d))}
            let e=aliased.get(key); if(!e){e=1;aliased.set(key,e)} save(aliased);
            let f=publicCache.get(key); if(!f){f=1;publicCache.set(key,f)}
            let g=input?null:1;g=0;g=null;
            let h=input?1:null;h=input;
            let i=input?1:null;i='bad';
            let j=input?1:undefined;j=1;
        }
        function fake(Map){const m=new Map();let k=m.get(0);k=1;m.set(0,k)}
        function custom(key){const wm=new WeakMap();wm.clear();let v=wm.get(key);v=1;wm.set(key,v)}
    ",
        ),
    ]);
    let r = run(dir.path(), HOST_FLAGS, 2);
    let states = checks(&r, "binding_state");
    assert_eq!(states.len(), 12);
    expect_record_checks(&r, "binding_state", &[0, 1, 6, 9]);
    assert_eq!(states[0]["state"]["invariant"], "intl_segmenter");
    assert_eq!(states[1]["state"]["invariant"], "intl_list_format");
    for i in [0, 1, 6, 9] {
        assert_eq!(states[i]["state"]["initial_payload"], true);
        assert_eq!(
            states[i]["state"]["initial_empty"],
            if i == 6 { "null" } else { "undefined" }
        );
    }
    expect_record_checks(
        &run(dir.path(), &HOST_FLAGS[..3], 2),
        "binding_state",
        &[6, 9],
    );
    expect_record_checks(
        &run(dir.path(), &["--application", "--standard-collections"], 2),
        "binding_state",
        &[6, 9],
    );
}

#[test]
fn state_domains_guard_overlaps_are_isolated_and_reported() {
    let source = r"
        import {useState} from 'react';
        export function screen(input){
            const [a,setA]=useState(false);
            const [b]=useState(create({callback:setA}));
            let c=0;c=input;
            return [a,b,c];
        }
    ";
    let dir = tree(&[("app/package.json", PINS), ("app/main.ts", source)]);
    let hints = serde_json::json!({"main.ts":{"sha256":parity_core::sha256(source.as_bytes()),"bindings":{"b":"record"}}});
    fs::write(dir.path().join("hints.json"), hints.to_string()).unwrap();
    let args = [
        "--application",
        "--standard-globals",
        "--plan-state-guards",
        "--state-hints",
        "hints.json",
    ];
    let r = run(dir.path(), &args, 2);
    let g = &r["state_guards"];
    assert_eq!(g["sites"], 2, "{}", r["diagnostic"]);
    assert_eq!(
        g["conflicts"]["main.js"][0],
        checks(&r, "hook_state")[0]["span"]
    );
    assert_eq!(g["coverage"]["total"], r["coverage"]["sites"]["total"]);
    assert_eq!(
        g["coverage"]["unresolved"].as_u64().unwrap() + 2,
        r["coverage"]["sites"]["unresolved"]
    );
}

#[test]
fn state_domains_guard_flat_arguments_only_and_reject_early_returns() {
    let source = r"
        function pair({a}, {b}) {return a+b}
        function read({a}){return a}
        function nested({a:{b}}){return b}
        function fallback({a}={a:1}){return a}
        function first([a]){return a}
        export function run(x,y,z){
            pair(x,y); nested(x); first(x); fallback(z);
            read(((v)=>{if(v==null)return null;return v})(x));
            read(((v)=>{if(v==null)throw 0;return v})(x));
            read(null);
        }
    ";
    let dir = tree(&[("app/main.ts", source)]);
    let args = [
        "--application",
        "--plan-state-guards",
        "--guard-destructuring",
    ];
    let r = run(dir.path(), &args, 1);
    let g = &r["state_guards"];
    let states = checks(&r, "call_pattern");
    assert_eq!(states.len(), 7);
    assert_eq!(states[4]["status"], "UNSUPPORTED");
    assert_eq!(states[5]["status"], "MODEL_CHECKED");
    assert_eq!(states[6]["status"], "VIOLATED");
    assert_eq!(g["sites"], 0, "{}", r["diagnostic"]);
    assert_eq!(g["arguments"], 3);
    assert_eq!(g["coverage"]["by_kind"]["call_pattern"]["verified"], 3);
    assert_eq!(g["coverage"]["by_kind"]["call_pattern"]["violated"], 1);
    let base = run(dir.path(), &args[..2], 1);
    assert_eq!(base["project"], r["project"]);
    assert_eq!(base["state_guards"]["arguments"], 0);
}

#[test]
fn state_domains_guarded_argument_retains_only_its_own_evidence() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function read({id}) {return id}
        export function f(x,y,z,flag){
            const a = read(((v)=>{if(v==null)throw 1;return v})(x));
            const b = read(((v={})=>{if(v==null)throw 1;return v})(y));
            const c = read(((v)=>{if(v==null)throw 1;return v})({id:z}));
            return [read(x),read(y),read(z),read(flag?x:y)];
        }
    ",
    )]);
    let r = run(dir.path(), &["--application"], 2);
    let calls = checks(&r, "call_pattern");
    assert_eq!(calls.len(), 7);
    expect_record_checks(&r, "call_pattern", &[0, 1, 2, 3]);
}

const FRAMEWORK: &[&str] = &[
    "--application",
    "--standard-globals",
    "--standard-collections",
    "--browser-globals",
    "--closed-jsx",
    "--closed-collections",
    "--immutable-data",
    "--framework-startup",
    "--require-initialization",
];

fn framework_tree() -> TempDir {
    tree(&[
        ("app/package.json", PINS),
        (
            "app/view.tsx",
            r#""use client"; import {useId} from "react";export function View(){return <><span>{useId()}</span></>}export function flip(x){return !x}export const palette=["red","blue"]"#,
        ),
        (
            "app/unsafe.ts",
            r#"import {useId} from "react";export function id(){return useId()}export function wrap(){return id()}"#,
        ),
        (
            "app/shadow.ts",
            r#"import {useId as Infinity} from "react";export function f(){return Infinity}"#,
        ),
        ("app/effect.ts", "throw 1;export const v=1"),
        (
            "app/blocked.ts",
            r#""use client";import "./effect";export function f(){return 1}"#,
        ),
        (
            "app/cycle.ts",
            r#""use client";import "./cycle";export function f(){return 1}"#,
        ),
        (
            "app/conflict.ts",
            r#""use client";"use server";export function f(){return 1}"#,
        ),
        (
            "app/server.ts",
            r#""use server";export function f(){return 1}"#,
        ),
        (
            "app/escape.ts",
            r#""use\x20client";export function f(){return 1}"#,
        ),
        (
            "app/duplicate.ts",
            r#""use client";"use client";export function f(){return 1}"#,
        ),
        (
            "app/alias.ts",
            r#"import {jsx,Fragment} from "react/jsx-runtime";export function f(){return jsx('span',{})}export const bad=Fragment;"#,
        ),
        (
            "app/arity.ts",
            r#"import {jsx} from "react/jsx-runtime";export function f(){return jsx('span')}"#,
        ),
        (
            "app/named.ts",
            r#"import {jsx} from "react/jsx-runtime";export function f(){return jsx('span',{})}export function g(){return jsx}"#,
        ),
    ])
}

#[test]
fn framework_slices_scalar_exports_only_after_static_closure() {
    let dir = framework_tree();
    let r = run(dir.path(), FRAMEWORK, 2);
    let boot = |p: &str| &r["project"]["modules"][format!("{p}.js")]["initialization"];
    assert_eq!(boot("view")["closure"], "MODEL_CHECKED");
    assert!(boot("view")["client_directive"].is_array());
    for p in [
        "blocked",
        "cycle",
        "conflict",
        "server",
        "escape",
        "duplicate",
        "alias",
        "arity",
        "named",
    ] {
        assert_eq!(boot(p)["closure"], "UNSUPPORTED", "{p}");
    }
    let file = |p: &str| {
        r["files"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["path"] == p)
            .unwrap()
    };
    let entry = |p: &str, n: &str| {
        file(p)["entries"]
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["name"] == n)
            .unwrap()
    };
    assert_eq!(entry("view.tsx", "flip")["status"], "SOLVER_VERIFIED");
    assert_eq!(entry("view.tsx", "View")["status"], "UNSUPPORTED");
    assert_eq!(entry("view.tsx", "palette")["status"], "MODEL_CHECKED");
    assert!(entry("view.tsx", "palette")["initialized_data"].is_number());
    for (p, n) in [
        ("unsafe.ts", "id"),
        ("unsafe.ts", "wrap"),
        ("shadow.ts", "f"),
    ] {
        assert_eq!(entry(p, n)["status"], "UNSUPPORTED");
    }
    assert!(file("blocked.ts")["entries"].is_null());
    let base = run(dir.path(), &["--application"], 2);
    let view = base["files"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["path"] == "view.tsx")
        .unwrap();
    assert!(view["entries"].is_null());
}

#[test]
fn data_exports_are_conditional_and_never_certify_callable_values() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/data.ts",
            r#""use client"; export const items=[{f(){throw 1}}]; export const title="ok";export function flip(x){return !x}"#,
        ),
    ]);
    let r = run(dir.path(), FRAMEWORK, 0);
    assert_eq!(r["phases"]["exports"], "MODEL_CHECKED");
    assert_eq!(r["files"][0]["coverage"]["verified"], 3);
    for flag in ["--finite", "--spec"] {
        let mut args = FRAMEWORK.to_vec();
        args.push(flag);
        if flag == "--spec" {
            fs::write(
                dir.path().join("spec.ts"),
                "export function ensures_items(x){return true}",
            )
            .unwrap();
            args.push("spec.ts");
        }
        let gated = run(dir.path(), &args, if flag == "--finite" { 1 } else { 2 });
        assert!(
            !gated["files"]
                .as_array()
                .unwrap()
                .iter()
                .any(|v| v["status"] == "MODEL_CHECKED")
        );
    }
    fs::write(dir.path().join("app/data.ts"),r#""use client";function id(v){return v}export const fail=id(()=>{throw 1});export const own=function(){throw 1};export const alias=own"#).unwrap();
    let callable = run(dir.path(), FRAMEWORK, 2);
    assert_eq!(callable["files"][0]["coverage"]["verified"], 0);
}

fn startup_tree() -> TempDir {
    tree(&[
        ("app/package.json", PINS),
        (
            "app/table.ts",
            r#"const text="a:0,b:1"; export const table=new Map(text.split(",").map(function parse(row){const [k="",v=""]=row.split(":");return [k,v]}))"#,
        ),
        (
            "app/pairs.ts",
            r#"export const byCategory=Object.fromEntries([["one","a b"],["two","c"]].flatMap(function expand([name,list]){return list.split(" ").map(function make(key){return [key,name]})}))"#,
        ),
        (
            "app/data.ts",
            r#"export const entries=["a","b"]; export const fields={a:1,b:2}; export function keys(o){return Object.keys(o).filter(function own(k){return has(o,k)})} function has(o,k){return Object.hasOwn(o,k)}"#,
        ),
        (
            "app/barrel.ts",
            r#"export {entries as rows,fields,keys} from "./data";"#,
        ),
        (
            "app/slice.ts",
            r#"import {rows,keys,fields} from "./barrel";export const selected=keys(fields);export const options=[...rows.slice(1)].join("|")"#,
        ),
        (
            "app/math.ts",
            "const n=4; function scale(a,b){return {y:Math.cos(a*Math.PI/n)*b}} export const list=[scale(1,2),scale(3,4)];",
        ),
        (
            "app/encoding.ts",
            r#"export const items=[new TextDecoder("utf-8",{fatal:true}),new Set("a b"),new Date(2022,1,1).getTime(),new Int16Array(4).fill(-1),new FinalizationRegistry(function release(){throw 1})]"#,
        ),
        (
            "app/throw.ts",
            "export const x=[1].map(function bad(v){throw v})",
        ),
        (
            "app/await.ts",
            "export const x=[1].map(async function bad(v){return v})",
        ),
        (
            "app/iterate.ts",
            "const a={[Symbol.iterator](){throw 1}};export const x=[...a]",
        ),
        (
            "app/coerce.ts",
            "const a={valueOf(){throw 1}};export const x=Math.cos(a)",
        ),
        (
            "app/key.ts",
            "export const x=Object.fromEntries([[{toString(){throw 1}},1]])",
        ),
        (
            "app/cycle.ts",
            "function f(a,b){return f(a,b)}export const x=f(1,2)",
        ),
        (
            "app/tdz.ts",
            "function f(a,b){return a+b+c}export const x=f(1,2);const c=3",
        ),
        (
            "app/reenter.ts",
            "function f(a,b){const n=f(a,b);return n}export const x=f(1,2)",
        ),
        (
            "app/shadow.ts",
            "const Math={cos(){throw 1}}; export const n=Math.cos(1)",
        ),
        (
            "app/default.ts",
            "function f(a,b=bad()){return a}export const n=f(1)",
        ),
        (
            "app/getter.ts",
            "const obj={get x(){throw 1}};export const keys=Object.values(obj)",
        ),
        ("app/index.ts", "export const x=new Float32Array([-1n])"),
        ("app/size.ts", "export const x=new Float32Array(1e12)"),
        (
            "app/labels.ts",
            r#"export const x=new TextDecoder("utf-8",{get fatal(){throw 1}})"#,
        ),
        (
            "app/sparse.ts",
            "export const x=new Map([1].map(function invalid(a){return [a,,]}))",
        ),
        (
            "app/invalid.ts",
            "export const x=new Map([1].map(function invalid(a){return a}))",
        ),
        (
            "app/caller.ts",
            r#"import {keys} from "./data"; export const xs=keys(null)"#,
        ),
    ])
}

#[test]
fn startup_abstract_execution_checks_each_argument_and_user_callback() {
    let dir = startup_tree();
    let r = run(dir.path(), FRAMEWORK, 2);
    let modules = r["project"]["modules"].as_object().unwrap();
    for (p, m) in modules {
        let positive = matches!(
            p.as_str(),
            "data.js"
                | "barrel.js"
                | "table.js"
                | "pairs.js"
                | "slice.js"
                | "math.js"
                | "encoding.js"
        );
        assert_eq!(
            m["initialization"]["closure"] == "MODEL_CHECKED",
            positive,
            "{p}: {}",
            m["initialization"]
        );
    }
    let slice = &modules["slice.js"]["initialization"];
    assert_eq!(slice["imported_calls"][0][1], "data.js");
    assert_eq!(slice["imported_data"][0][1], "data.js");
    assert_eq!(
        modules["math.js"]["initialization"]["eager_calls"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    let strict = run(
        dir.path(),
        &["--application", "--require-initialization"],
        2,
    );
    for p in ["slice", "math", "table", "encoding", "pairs"] {
        assert_eq!(
            strict["project"]["modules"][format!("{p}.js")]["initialization"]["closure"],
            "UNSUPPORTED"
        );
    }
}

#[test]
fn jsx_spread_content_checks_both_arms_and_all_aliases() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/literal.tsx",
            "export function V(p){const attr={title:p};return <><div {...attr}/><input {...(p?{disabled:true}:{})}/><div {...attr} children={1}/></>}",
        ),
        (
            "app/hidden.tsx",
            "export function V(p){return <input {...(p?{children:1}:{})}/>;}",
        ),
        (
            "app/alias.tsx",
            "export function V(p){const attr={title:p};change(attr);return <img {...attr}/>;}",
        ),
        (
            "app/raw.tsx",
            "export function V(p){const attr={dangerouslySetInnerHTML:p};return <div {...attr}/>;}",
        ),
        (
            "app/computed.tsx",
            "export function V(p){const attr={[p]:1};return <div {...attr}/>;}",
        ),
        (
            "app/getter.tsx",
            "export function V(p){const attr={get key(){throw 1}};return <div {...attr}/>;}",
        ),
        (
            "app/public.tsx",
            "export const props={title:'x'};export function V(){return <input {...props}/>;}",
        ),
        (
            "app/closed.tsx",
            "function Box(input){return <span {...input}/>}; export {Box}; export function V(){return <Box/>}",
        ),
        (
            "app/escaped.tsx",
            "function Box(input){return <span {...input}/>}; export {Box};export function V(){unknown(Box);return <Box/>}",
        ),
    ]);
    let r = run(dir.path(), FRAMEWORK, 2);
    let mut covered = 0;
    for (path, m) in r["project"]["modules"].as_object().unwrap() {
        let mut count = 0;
        for c in m["checks"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|c| c["kind"] == "jsx_host")
        {
            count += 1;
            if path == "literal.js" || path == "closed.js" {
                assert_eq!(c["status"], "MODEL_CHECKED", "{path}");
                covered += 1;
            } else {
                assert_eq!(c["status"], "UNSUPPORTED", "{path}");
            }
        }
        assert!(count > 0, "{path}");
    }
    assert_eq!(covered, 4);
}

#[test]
fn data_fast_path_requires_a_complete_oxc_export_inventory() {
    let table = format!("export const big=[{}];", "2,".repeat(1200));
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/table.ts", &table),
        (
            "app/default.ts",
            &format!("{table} export default function (){{ throw 1 }}"),
        ),
        (
            "app/alias.ts",
            &format!("{table} function bad(){{ throw 1 }} export {{bad as also}}"),
        ),
        ("app/barrel.ts", &format!("{table} export * from './alias'")),
        (
            "app/callable.ts",
            &format!("{table} export const f=()=>{{throw 1}}"),
        ),
    ]);
    let r = run(dir.path(), FRAMEWORK, 2);
    assert_eq!(r["coverage"]["files"]["verified"], 1);
    for row in r["files"].as_array().unwrap() {
        assert_eq!(
            row["status"] == "MODEL_CHECKED",
            row["path"] == "table.ts",
            "{row}"
        );
    }
}

#[test]
fn framework_peer_requires_a_compatible_workspace_manifest() {
    let dir = tree(&[
        (
            "app/package.json",
            r#"{"name":"app","dependencies":{"react":"19.3.1","ui":"workspace:*"}}"#,
        ),
        (
            "app/page.tsx",
            "import {Badge} from 'ui'; export function Page(){return <Badge/>}",
        ),
        (
            "packages/ui/package.json",
            r#"{"name":"ui","exports":{".":"./badge.tsx"},"peerDependencies":{"react":"^19.0.0"}}"#,
        ),
        (
            "packages/ui/badge.tsx",
            "import {useId} from 'react'; export function Badge(){return <span id={useId()}/>}",
        ),
    ]);
    let args = [
        "--application",
        "--packages",
        "packages",
        "--framework-startup",
        "--require-initialization",
    ];
    let closure = || {
        run(dir.path(), &args, 2)["project"]["modules"]["page.js"]["initialization"]["closure"]
            .clone()
    };
    assert_eq!(closure(), "MODEL_CHECKED");
    for fields in [
        r#""peerDependencies":{"react":"^18.0.0"}"#,
        r#""peerDependencies":{"react":"^19.0.0"},"dependencies":{"react":"18.0.0"}"#,
        r#""peerDependencies":{"react":"^19.0.0"},"peerDependenciesMeta":{"react":{"optional":true}}"#,
    ] {
        fs::write(
            dir.path().join("packages/ui/package.json"),
            format!(r#"{{"name":"ui","exports":{{".":"./badge.tsx"}},{fields}}}"#),
        )
        .unwrap();
        assert_eq!(closure(), "UNSUPPORTED");
    }
}

#[test]
fn state_paths_preserve_both_seeds_and_every_updater_exit() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/source.ts",
            r"
        export function choose(flag) { if (flag) return null; return {n: 0} }
        export function label(flag) { if (flag) return undefined; return 'label' }
        export function other(flag) { if (flag) return 1; return 'bad' }
        ",
        ),
        (
            "app/main.ts",
            r"
        import {useState} from 'react';
        import {choose,label,other} from './source';
        export function Panel(flag){
            const [a,setA]=useState(()=>choose(flag));
            setA(prev=>{if (!prev) return prev; return {n:1}});
            const [b,setB]=useState(null);
            setB({});setB(prev=>prev && {...prev});
            const [c,setC]=useState('');setC(label(flag) ?? '');
            const [d,setD]=useState(null);setD({});setD(prev=>flag ? prev : undefined);
            const [e,setE]=useState('');setE(other(flag) ?? '');
            const [f,setF]=useState(null);setF({});setF(prev=>flag ? prev : flag);
            const [g,setG]=useState(null);setG({});setG(prev=>{if(flag)return prev});
            const [h,setH]=useState(null);setH({});setH(prev=>{if(!prev)return 1;return {}});
            const [i,setI]=useState(null);setI({});unknown(setI);
        }",
        ),
    ]);
    let report = run(dir.path(), DATA_FLAGS, 2);
    let sites = checks(&report, "hook_state");
    assert_eq!(sites.len(), 9);
    expect_record_checks(&report, "hook_state", &[0, 1, 2]);
    assert_eq!(sites[0]["state"]["initial_payload"], true);
    assert_eq!(sites[0]["state"]["transitions"][0]["also_empty"], "null");
    assert_eq!(sites[1]["state"]["transitions"][1]["also_empty"], "null");
}

#[test]
fn state_paths_validate_mutual_seeds_and_retract_failed_hypotheses() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        export function step(input){
            let head=0;
            let tail=head+1;
            head=tail; tail+=1;
            let first=0;
            let second=first+1;
            first=second; second+=1; second=input;
            let third=0;third=first;
            let uncontrolled=input;uncontrolled+=1;
            let reverse=0;let missing=reverse+1;reverse=missing;missing+=input;
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    let sites = checks(&r, "binding_state");
    assert_eq!(sites.len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 1]);
    for check in &sites[0..2] {
        assert!(
            check["state"]["sources"]
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s["rule"] == "state")
        );
    }
}

#[test]
fn state_paths_require_closed_callbacks_and_matching_recursive_arguments() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
            let a=0,b=0,c=0,d=0,e=0,f=0;
            function tick(time){a=time;requestAnimationFrame(tick)}
            requestAnimationFrame(tick);
            function leaked(time){b=time} store(leaked); requestAnimationFrame(leaked);
            function mix(time){c=time} requestAnimationFrame(mix);mix('bad');
            function fake(requestAnimationFrame){function send(time){d=time}requestAnimationFrame(send)}
            function recur(n){e=n;if(n>0)recur(n-1)}
            recur(1);
            function broken(n){f=n;if(n>0)broken('bad')}
            broken(1);
        ",
        ),
    ]);
    let r = run(dir.path(), HOST_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 6);
    expect_record_checks(&r, "binding_state", &[0, 4]);
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "binding_state", &[4]);
}

#[test]
fn state_paths_join_jsx_props_defaults_and_all_callers() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/view.tsx",
            r"
        import {useState} from 'react';
        export function View({page=1}){ const [p,set]=useState(page);set(1);return null }
        export function Read(props){ const [p,set]=useState(props.count);set(1); return null }
        export function Mixed({page=1}){ const [p,set]=useState(page);set(1); return null }
        export function Escaped(props){ edit(props);const [p,set]=useState(props.count);set(1); return null }
        ",
        ),
        (
            "app/main.tsx",
            r"
        import {View,Read,Mixed,Escaped} from './view';
        export function App(x){return [<View/>,<View page={2}/>,<Read count={1}/>,<Mixed/>,<Mixed page={x}/>,<Escaped count={1}/>]}
        ",
        ),
    ]);
    let report = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&report, "hook_state").len(), 4);
    expect_record_checks(&report, "hook_state", &[0, 1]);
    expect_record_checks(&run(dir.path(), &DATA_FLAGS[..3], 2), "hook_state", &[]);
}

#[test]
fn state_paths_preserve_only_proven_intrinsic_sources() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        export function run(text,key){
            const re=/x/g;let match=re.exec(text);match=re.exec(text);
            let position=0;position=re.lastIndex;
            const copy=/x/g;other(copy);let bad=copy.exec(text);bad=copy.exec(text);
            const edited=/x/g;edited.exec=other;let custom=edited.exec(text);custom=edited.exec(text);
            const receiver=/x/g;receiver.lastIndex=other;receiver.lastIndex();let escaped=receiver.exec(text);escaped=receiver.exec(text);
            let segmenter;segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter():null;
            const values=[1,2];let amount=0;amount=values[Number(key)]??0;
            let unchecked=0;unchecked=values[key]??0;
            const mixed=[1,'x'];let conflict=0;conflict=mixed[Number(key)]??0;
            const changed=[1];changed[0]='s';let mutation=0;mutation=changed[Number(key)]??0;
        }
        function shadow(Intl){let s;s=typeof Intl.Segmenter==='function'?new Intl.Segmenter():null;}
        function draw(){for(;;){if(ready())return 'yes'}}
        function broken(){for(;;){if(ready())return 'yes';if(stop())break}}
        let a='';a=draw();let b='';b=broken();
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 13);
    expect_record_checks(&r, "binding_state", &[0, 1, 5, 6, 11]);
    expect_record_checks(
        &run(dir.path(), &["--application"], 2),
        "binding_state",
        &[11],
    );
}

#[test]
fn state_paths_follow_finite_callback_keys_through_imports() {
    let dir = tree(&[
        (
            "app/data.ts",
            r"
        export const keys=['small','large'];
        export const missing=['small','absent'];
        export const inherited=['small','toString'];
        const rows={small:[1],large:[1,2]};
        const mixed={small:[1],large:42};
        export function load(k){return rows[k]}
        export function conflict(k){return mixed[k]}
        ",
        ),
        (
            "app/main.ts",
            r"
        import {keys,missing,inherited,load,conflict} from './data';
        let a=load('small'),b=[],c=[],d=[],e=[];
        function choose(k){a=load(k)}
        keys.map(k=>choose(k));
        missing.map(k=>{b=load(k)});
        inherited.map(k=>{c=load(k)});
        keys.map(k=>{d=conflict(k)});
        export function open(k){e=load(k)}
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
    expect_record_checks(&run(dir.path(), &DATA_FLAGS[..3], 2), "binding_state", &[]);
}

#[test]
fn state_paths_reject_invalid_induction_and_escaped_receivers() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
        import {useState} from 'react';
        let queue=Promise.resolve(); queue=queue.then(run);queue=queue.catch(report);
        let publicQueue=Promise.resolve();save(publicQueue);publicQueue=publicQueue.then(run);
        let altered=Promise.resolve();altered.then=other;altered=altered.then(run);
        let leaked=Promise.resolve();send(leaked=leaked.then(run));
        const changed={ready:0};
        changed.ready='wrong';
        function read(k){return changed[k]}
        let count=0;count=read('ready');
        export function View(flag){
            const [a,setA]=useState(null);setA(prev=>prev??{});
            const [b,setB]=useState(null);setB(prev=>prev===null?{}:'changed');
            const [c,setC]=useState(flag?null:1);setC(prev=>prev??1);setC(flag);
        }
        ",
        ),
    ]);
    let report = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&report, "binding_state").len(), 5);
    expect_record_checks(&report, "binding_state", &[0]);
    expect_record_checks(&report, "hook_state", &[0]);
    let sites = checks(&report, "hook_state");
    assert_eq!(sites[2]["state"]["invariant"], "unknown");
    assert_eq!(sites[2]["state"]["transitions"][0]["output"], "unknown");
}
#[test]
fn call_graph_resolves_only_grounded_cycles() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function first(n){ return n > 0 ? second(n-1) : 1 }
        function second(n){ return n > 0 ? first(n-1) : 0 }
        function again(n){ let count=0; count=n; more(n+1) }
        function more(n){ again(n) }
        again(2);
        let value=0; value=first(3);
        function cycle(){return cycle()}
        let open=0; open=cycle();
        function conflict(n){return n?opposite(n-1):1}
        function opposite(n){return n?conflict(n-1):'bad'}
        let mixed=0; mixed=conflict(2);
        function bounce(n){let s=0; s=n; kick(n)}
        function kick(n){bounce(n)}
        bounce(0); kick('bad');
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn call_graph_specializes_forwarded_callbacks_across_modules() {
    let dir = tree(&[
        (
            "app/ops.ts",
            r"
            export function apply(f,x){return f(x)}
            export function relay(g,x){return apply(g,x)}
        ",
        ),
        (
            "app/main.ts",
            r"
            import {relay} from './ops';
            function id(n){return n}
            const alias=id;
            let n=0;n=relay(alias,3);
            let s='';s=relay(id,'text');
            let bad=0;bad=relay(opaque,2);
            function replace(f,x){ f=opaque;return f(x) }
            let changed=0;changed=replace(id,1);
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn call_graph_audits_calls_through_aliases_and_patterns() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function pair({data:[v]}){let a=0;a=v}
        const pass=pair;pass({data:[1]});pair({data:[2]});
        function choose({data:[v]}){let b=0;b=v}
        const other=choose;other({data:['bad']});choose({data:[2]});
        function open(x){let c=0;c=x}
        const unsafe=open; register(unsafe);open(2);
        export function publicApi({v}: {v:number}){let d=0;d=v}
        publicApi({v:2});
        function emit(x){return {data:[x]}}
        const {data:[amount]}=emit(4);
        let e=0;e=amount;
        function fallback({v='bad'}){let f=0;f=v}
        fallback({v:1});fallback({});
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 6);
    expect_record_checks(&r, "binding_state", &[0, 4]);
    expect_record_checks(&run(dir.path(), &DATA_FLAGS[..3], 2), "binding_state", &[]);
}

#[test]
fn call_graph_joins_builder_writes_and_rejects_aliasing() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function make(v){const r={n:0};if(flag)r.n=v;return r}
        let a=0;a=make(1).n;
        let b=0;b=make('bad').n;
        function escape(){const r={n:0};edit(r);return r}
        let c=0;c=escape().n;
        const r={a:{x:1}};r.a.x='bad';let d=0;d=r.a.x;
        const data=make(1);mutate(data);let e=0;e=data.n;
        function array(){const xs=[]; xs.push(1,2); return xs}
        let f=0;for(const v of array()) f=v;
        function mixed(){const xs=[]; xs.push(1,'bad'); return xs}
        let g=0;for(const v of mixed()) g=v;
        const source={n:1};function field(x){return x.n}
        let h=0;h=field(source);
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 5, 7]);
}

#[test]
fn call_graph_factory_requires_closed_receivers() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function factory(){return {step(n){return n}}}
        const api=factory();let a=0;a=api.step(5);
        const escaped=factory();register(escaped);let b=0;b=escaped.step(5);
        const replaced=factory();replaced.step=opaque;let c=0;c=replaced.step(5);
        function sensitive(){return {step(){send(this);return 1}}}
        const receiver=sensitive();let d=0;d=receiver.step();
        const dynamic={get step(){return opaque}};let e=0;e=dynamic.step();
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn call_graph_settles_async_results_without_assuming_thenables() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        async function value(n){return n}
        async function relay(n){return value(n)}
        async function pair(n){return {message:n}}
        async function maybe(n){return n?1:null}
        async function custom(){return {then:opaque}}
        async function run(x){
            let a=0;a=await relay(3);
            let b='';b=(await pair('hi')).message;
            const result=await maybe(x);let c=0;if(result!==null)c=result;
            let d=0;d=await custom();
            let e=0;e=await relay(x);
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0, 1, 2]);
}

#[test]
fn call_graph_reports_incompatible_result_from_callback() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function invoke(fn,x){return fn(x)}
        function identity(n){return n}
        let n=0; n=invoke(identity,'bad');
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 1);
    let sites = checks(&r, "binding_state");
    assert_eq!(sites.len(), 1);
    assert_eq!(sites[0]["status"], "VIOLATED");
}

#[test]
fn call_graph_routes_only_fully_observed_callback_invocations() {
    let dir = tree(&[
        (
            "app/lib.ts",
            r"
            export function send(consume,x){consume(x)}
            export function conflict(consume,x){consume(x);consume('bad')}
            export function expose(consume,x){consume(x);external(consume)}
        ",
        ),
        (
            "app/main.ts",
            r"
            import {send,conflict,expose} from './lib';
            function a(x){let n=0;n=x} send(a,1);send(a,2);
            function b(x){let n=0;n=x} send(b,1);send(b,'bad');
            function c(x){let n=0;n=x} conflict(c,1);
            function d(x){let n=0;n=x} expose(d,1);
            function e(x){let n=0;n=x} send(e,1); register(e);
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn call_graph_distinguishes_promise_handlers_from_custom_then() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        async function value(v){return v}
        value(3).then(n=>{let a=0;a=n});
        function custom(){return {then(f){f('bad')}}}
        custom().then(n=>{let b=0;b=n});
        value(4).then(function repeat(n){let c=0;c=n;repeat('bad')});
        value(4).then(n=>{let d=0;d=n},error=>{let e=0;e=error});
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0, 3]);
    expect_record_checks(
        &run(dir.path(), &["--application"], 2),
        "binding_state",
        &[],
    );
}

#[test]
fn call_graph_preserves_numeric_index_holes_and_element_kinds() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function test(i){
            const xs=[];xs.push(2);let a=0;a=xs[+i]??0;
            const mixed=[];mixed.push(2,'bad');let b=0;b=mixed[+i]??0;
            const bytes=new Uint8Array(5);bytes[0]=1;let c=0;c=bytes[+i]??0;
            let d=0;d=bytes[+i];
            let e=0;e=bytes[i]??0;
            const big=new BigUint64Array(2);let f=0;f=big[+i]??0;
            const arr=[1,,3];let g=0;g=arr[1];
        }
        function shadow(Uint8Array,i){
            const bytes=new Uint8Array(5);let h=0;h=bytes[+i]??0;
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 2]);
}

#[test]
fn call_graph_rejects_arrays_exposed_through_callback_arguments() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function test(i) {
            const a=[1];a.forEach((_,j,xs)=>xs.push('bad'));let p=0;p=a[+i]??0;
            const b=[1];b.map((...args)=>args[2].push('bad'));let q=0;q=b[+i]??0;
            const c=[1];c.some(function(){arguments[2].push('bad')});let r=0;r=c[+i]??0;
            const d=[1];d.filter(external);let s=0;s=d[+i]??0;
            const e=[1];e.every((v,j)=>v>j);let t=0;t=e[+i]??0;
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[4]);
}

#[test]
fn reachable_writes_join_every_terminal_even_across_callback_aliases() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function relay(fn, n){const forward=fn;const emit=forward; emit(Math.max(n,1))}
        function mixed(fn){const send=fn;send(Math.floor(1));fn(String(1))}
        function escape(fn){const emit=fn;emit(Math.floor(2));register(emit)}
        function partial(fn,x){fn(Math.floor(2));fn(x)}
        function raw(fn){fn(()=>3)}
        function a(value){let x=0;x=value}
        function b(value){let x=0;x=value}
        function c(value){let x=0;x=value}
        function d(value){let x=0;x=value}
        function e(value){let x=0;x=value}
        relay(a,2);relay(a,3);mixed(b);escape(c);partial(d,external());raw(e)
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
    let checked = checks(&r, "binding_state")[0];
    assert!(
        checked["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["rule"] == "callback")
    );
    expect_record_checks(
        &run(dir.path(), &["--application"], 2),
        "binding_state",
        &[],
    );
}

#[test]
fn reachable_writes_project_only_complete_immutable_callback_inputs() {
    let dir = tree(&[
        (
            "app/producer.ts",
            r"
        export function send(cb){cb({v:Math.abs(2)});cb({v:Math.min(1,2)})}
        export function missing(cb){cb({v:1});cb({})}
        export function mixed(cb){cb({v:1});cb({v:'bad'})}
    ",
        ),
        (
            "app/main.ts",
            r"
        import {send,missing,mixed} from './producer'
        function ok(row){let a=0;a=row.v}
        function no(row){let b=0;b=row.v}
        function conflict(row){let c=0;c=row.v}
        function changed(row){row.v=external();let d=0;d=row.v}
        function open(row){let e=0;e=row.v}
        send(ok);missing(no);mixed(conflict);send(changed);send(open);expose(open)
    ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
    expect_record_checks(
        &run(
            dir.path(),
            &[
                "--application",
                "--standard-globals",
                "--standard-collections",
            ],
            2,
        ),
        "binding_state",
        &[],
    );
}

#[test]
fn reachable_writes_require_a_pinned_effect_event_and_all_references() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r"
        import {useEffectEvent as forward} from 'react'
        function Control({send}){const notify=forward(send);notify(Math.abs(1));return null}
        function Shadow({send},forward){const notify=forward(send);notify(1);return null}
        function Leak({send}){const notify=forward(send);notify(2);unknown(notify);return null}
        function onA(v){let a=0;a=v}
        function onB(v){let b=0;b=v}
        function onC(v){let c=0;c=v}
        export const app=<><Control send={onA}/><Shadow send={onB}/><Leak send={onC}/></>
    ",
        ),
    ]);
    let flags = [
        "--application",
        "--react-events",
        "--standard-globals",
        "--standard-collections",
        "--closed-jsx",
        "--closed-collections",
        "--immutable-data",
    ];
    let r = run(dir.path(), &flags, 2);
    assert_eq!(checks(&r, "binding_state").len(), 3);
    expect_record_checks(&r, "binding_state", &[0]);
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "binding_state", &[]);
}

#[test]
fn reachable_writes_preserve_nullish_alternatives_across_bindings() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function read(flag, unknown){
            let x=null;if(flag)x='ok';
            let a='';a=x??'';
            let b='';b=x;
            let c=0;c=x.length;
            let d='';d=x?.trim();
            let e='';e=x||'fallback';
            let bad=null;if(flag)bad='ok';else bad=unknown;
            let f='';f=bad??'';
            let g='';g=bad.trim();
            let h='';const table={en:'USD'};h=table[unknown]??'USD';
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 10);
    expect_record_checks(&r, "binding_state", &[0, 1, 3, 5]);
}

#[test]
fn reachable_writes_preserve_the_missing_element_and_the_numeric_family() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function make(){const bytes=new Uint8Array(3);bytes[1]=1;return bytes}
        function other(){const bytes=new BigInt64Array(3);return bytes}
        function mixed(flag){if(flag)return make();return other()}
        function read(i){
            const data=make();const wide=other();const list=mixed(i);
            let a=0;a=data[+i]??0;
            let b=0;b=data[+i];
            let c=0;c=wide[+i]??0;
            let d=0;d=list[+i]??0;
            let e=0;e=data[i]??0;
            const rows=[1,2];
            const value=rows.find(row=>row>i);
            let f=0;f=value??0;
            let g=0;g=value;
            const words=[1,'bad'];
            let h=0;h=words.at(0)??0;
            let j=0;j=make().subarray(1).length;
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 9);
    expect_record_checks(&r, "binding_state", &[0, 5, 8]);
}

#[test]
fn reachable_writes_exclude_escaped_and_thenable_buffers() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        async function copy(input){const out=new Uint8Array(4);out.set(input);return out}
        async function direct(){return new Uint8Array(1)}
        async function bad(){const out=new Uint8Array(4);out.then=resolve=>resolve('bad');return out}
        async function leak(){const out=new Uint8Array(4);expose(out);return out}
        async function run(input){
            let a=new Uint8Array();a=await copy(input);
            let b=new Uint8Array();b=await direct();
            let c=new Uint8Array();c=await bad();
            let d=new Uint8Array();d=await leak();
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn reachable_writes_require_closed_browser_streams() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        async function count(transform){
            const stream=new Blob().stream().pipeThrough(transform);
            const chunks=[];let n=0;for await(const chunk of stream){n+=chunk.byteLength;chunks.push(chunk)}
            let offset=0;for(const chunk of chunks) offset+=chunk.byteLength;
        }
        count(new CompressionStream('gzip'));count(new DecompressionStream('gzip'))
        async function mixed(transform){
            let x=0;for await(const b of new Blob().stream().pipeThrough(transform))x+=b.byteLength;
        }
        mixed(new CompressionStream('gzip'));mixed(new TextDecoderStream())
        export async function open(transform){
            let x=0;for await(const b of new Blob().stream().pipeThrough(transform))x+=b.byteLength;
        }
        async function fake(Blob){
            let x=0;for await(const b of new Blob().stream())x+=b.byteLength;
        }
        async function escaped(){
            const s=new Blob().stream();leak(s);let x=0;for await(const b of s)x+=b.byteLength;
        }
        async function text(){
            let x='';for await(const t of new Blob().stream().pipeThrough(new TextDecoderStream()))x=t;
        }
    ",
    )]);
    let flags = [
        "--application",
        "--standard-globals",
        "--standard-collections",
        "--browser-globals",
        "--closed-jsx",
        "--closed-collections",
        "--immutable-data",
    ];
    let r = run(dir.path(), &flags, 2);
    assert_eq!(checks(&r, "binding_state").len(), 7);
    expect_record_checks(&r, "binding_state", &[0, 1, 6]);
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "binding_state", &[]);
}

#[test]
fn provenance_projects_all_normal_exits_through_scoped_calls_and_collections() {
    let dir = tree(&[
        (
            "app/producer.ts",
            r"
            export function make(x){return {data:{columns:[{meta:{count:x}}]}}}
            export function varied(flag){if(flag)return make(2); return make('oops')}
        ",
        ),
        (
            "app/input.ts",
            r"
            import {make,varied} from './producer'
            function read({data:{columns}}){ for(const row of columns) { let n=0;n=row.meta.count } }
            read(make(42))
            const rows=make(42).data.columns
            const out=rows.filter(row=>row.meta.count>0).map(x=>({nested:x.meta.count}))
            for(const item of out) {let a=0;a=item.nested}
            let q=0;q=make(1).data.columns.find(row=>row.meta.count).meta.count
            for (const {meta} of make(7).data.columns) {let r=0;r=meta.count}
            let x=0;x=varied(flag).data.columns[0].meta.count
            let y=0;y=make(external()).data.columns[0].meta.count
            let z=0;z=make(1).data.columns.find(row=>false)?.meta.count
            export function open({data}){ let t=0;t=data.count }
            open({data:{count:1}})
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 3]);
    expect_record_checks(&run(dir.path(), &DATA_FLAGS[..3], 2), "binding_state", &[]);
}

#[test]
fn provenance_revokes_imported_facts_across_reexports_and_writers() {
    let dir = tree(&[
        (
            "app/data.ts",
            r"
           export const rows=[{meta:{count:7}}], unsafe=[{meta:{count:1}}], escaped=[{meta:{count:9}}];
        ",
        ),
        (
            "app/public.ts",
            "export {rows as list,unsafe,escaped} from './data'",
        ),
        (
            "app/writer.ts",
            "import {unsafe,escaped} from './public';unsafe[0].meta.count='bad';save(escaped)",
        ),
        (
            "app/read.ts",
            r"
           import {list,unsafe,escaped} from './public'
           for(const row of list){let n=0;n=row.meta.count}
           for(const row of unsafe){let m=0;m=row.meta.count}
           for(const row of escaped){let k=0;k=row.meta.count}
           const local={data:{x:1}};local.data.x='bad';let x=0;x=local.data.x;
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0]);
    let first = checks(&r, "binding_state")[0];
    assert!(
        first["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["module"] == "data.js" && s["rule"] == "immutable_data")
    );
}

#[test]
fn provenance_distinguishes_library_results_from_unknown_receivers_and_mappers() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        for(const a of Array.from(source(),()=>({field:2}))){let h=0;h=a.field}
        for(const x of ['1','2'].map(Number)){let y=0;y=x}
        for(const [key,value] of Object.entries(source())){let k='';k=key;let v=0;v=value}
        for(const x of ['1','2'].map(async ()=>1)){let a=0;a=x}
        for(const x of source().map(()=>1)){let b=0;b=x}
        for(const x of [1,,3].map(()=>1)){let c=0;c=x}
        for(const x of [1].map(i=>{if(i)return 1})){let d=0;d=x}
        for(const s of 'a,b'.split(',')){let e='';e=s}
        for(const s of 'x'.split(/(x)?/)){let f='';f=s}
        function shadow(Array,Number){
            for(const x of Array.from(source(),()=>1)){let g=0;g=x}
            for(const x of [0].map(Number)){let j=0;j=x}
        }
        for(const x of Array.from(...unknown,()=>1)){let p=0;p=x}
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 13);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 8]);
}

#[test]
fn provenance_checks_all_jsx_invocations_and_every_array_return() {
    let page = SELECTOR.replace("entries.map", "entries().map");
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/data.ts",
            "export function entries(){try{return Intl.supportedValuesOf('timeZone')}catch{return ['UTC']}}",
        ),
        ("app/page.tsx", &page),
        (
            "app/widgets.tsx",
            r"
            function Card({config}){let a=0;a=config.deep.count;return a}
            function Mixed({config}){let b=0;b=config.deep.count;return b}
            export function Main(){
                return [<Card config={{deep:{count:2}}}/>,<Mixed config={{deep:{count:2}}}/>,<Mixed config={{deep:{count:'bad'}}}/>]
            }
        ",
        ),
    ]);
    let flags = [
        "--application",
        "--react-events",
        "--standard-globals",
        "--standard-collections",
        "--closed-jsx",
        "--closed-collections",
        "--immutable-data",
    ];
    let r = run(dir.path(), &flags, 2);
    assert_eq!(checks(&r, "binding_state").len(), 2);
    expect_record_checks(&r, "binding_state", &[0]);
    assert_eq!(checks(&r, "hook_state")[0]["status"], "MODEL_CHECKED");
    std::fs::write(
        dir.path().join("app/data.ts"),
        "export function entries(){if(flag)return [];return foreign()}",
    )
    .unwrap();
    assert_eq!(
        checks(&run(dir.path(), &flags, 2), "hook_state")[0]["status"],
        "UNSUPPORTED"
    );
}

#[test]
fn provenance_follows_only_native_fulfillment_and_direct_host_refs() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/page.tsx",
            r"
        import {useState} from 'react'
        async function count(){return 12}
        export function View(props){
            const [,a]=useState(null),[,b]=useState(null),[,c]=useState(null),[,d]=useState(null),
                  [,e]=useState(null),[,f]=useState(null),[,g]=useState(null);
            Notification.requestPermission().then(a);
            count().then(b);
            unknown().then(c);
            count().then(null,d);
            return [<div ref={e} {...props}/>,<div {...props} is='custom' ref={f}/>,<Custom {...props} ref={g}/>]
        }
    ",
        ),
    ]);
    let flags = [
        "--application",
        "--react-events",
        "--standard-globals",
        "--standard-collections",
        "--browser-globals",
    ];
    let r = run(dir.path(), &flags, 2);
    assert_eq!(checks(&r, "hook_state").len(), 7);
    expect_record_checks(&r, "hook_state", &[0, 1, 4]);
    expect_record_checks(&run(dir.path(), &flags[..4], 2), "hook_state", &[1]);
}

#[test]
fn provenance_rejects_writes_through_nested_aliases_and_mapped_rows() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        const obj={meta:{count:1}}
        const inner=obj.meta
        inner.count='bad'
        let x=0;x=obj.meta.count
        const rows=[{meta:{count:1}}]
        rows.forEach(item=>{item.meta.count='bad'})
        for(const item of rows){let y=0;y=item.meta.count}
        const others=[{meta:{count:1}}]
        for(const row of others){const child=row.meta;child.count='bad'}
        for(const item of others){let z=0;z=item.meta.count}
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 3);
    expect_record_checks(&r, "binding_state", &[]);
}

#[test]
fn provenance_filters_null_keys_only_under_a_dominating_guard() {
    let dir = tree(&[
        (
            "app/provider.ts",
            r"
            export function key(x){switch(x){case 1:case 2:{return 'left'}case 3:{return null}default:{return 'right'}}}
            export function open(x){if(x)return 'left';return arbitrary()}
            export function partial(x){switch(x){case 1:return 'left';default:}}
        ",
        ),
        (
            "app/main.ts",
            r"
            import {key,open,partial} from './provider'
            const messages={left:'L',right:'R',null:123};
            const id=key(input);
            let a='';if(id)a=messages[id]
            let b='';b=messages[id]
            let c='';c=messages[open(input)]
            let d='';d=messages[partial(input)]
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn provenance_composes_esm_jsx_and_iterator_boundaries() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/data.ts",
            "export const rows=[{meta:{id:1}},{meta:{id:2}}]",
        ),
        (
            "app/view.tsx",
            r"
            function Card({items}){for(const item of items){let n=0;n=item.meta.id}return null}
            export function View({rows}){return <Card items={rows}/>}
        ",
        ),
        (
            "app/main.tsx",
            r"
            import {rows} from './data'
            import {View} from './view'
            export function Main(){return <View rows={rows}/>}
            export function arbitrary(x){let m=0;m=x}
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    let sites = checks(&r, "binding_state");
    assert_eq!(sites.len(), 2);
    assert_eq!(sites[1]["status"], "MODEL_CHECKED", "{}", sites[1]);
    std::fs::write(
        dir.path().join("app/writer.ts"),
        "import {rows} from './data';rows[0].meta.id='bad';",
    )
    .unwrap();
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "binding_state", &[]);
}

#[test]
fn provenance_keeps_native_promise_fields_and_rejects_foreign_thenables() {
    let dir = tree(&[
        (
            "app/load.ts",
            "export async function load(x){return {meta:{value:x}}}",
        ),
        (
            "app/main.ts",
            r"
            import {load} from './load'
            load(4).then(result=>{let a=0;a=result.meta.value})
            async function run(){const result=await load(1);let b=0;b=result.meta.value}
            function foreign(){return {then(send){send({meta:{value:'bad'}})}}}
            foreign().then(result=>{let c=0;c=result.meta.value})
        ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 3);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

fn closed_calls(root: &Path, code: i32) -> Value {
    let mut args = DATA_FLAGS.to_vec();
    args.push("--closed-calls");
    run(root, &args, code)
}

#[test]
fn application_arguments_link_aliases_defaults_recursive_edges_and_all_callers() {
    let dir = tree(&[
        (
            "app/lib.ts",
            r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0;
        export function direct(n){a=n}
        export const arrow=n=>{b=n};
        export function nested({price}){c=price}
        export function mixed(n:number){d=n}
        export function escaped(n){e=n}
        export function count(n=1){f=n}
        export function walk(n){g=n;if(n)walk(n)}
        export function total(rows){for(const row of rows)h+=row.price}
        export function start(n){direct(n);arrow(n);nested({price:n});count()}
    ",
        ),
        (
            "app/barrel.ts",
            "export {start as alias,total} from './lib';",
        ),
        (
            "app/main.ts",
            r"
        import {alias,total} from './barrel';
        import {walk,mixed,escaped} from './lib';
        const run=alias;run(1);mixed(2);walk(0);escaped(2);unknown(escaped);total([{price:1},{price:3}]);
    ",
        ),
        (
            "app/consumer.ts",
            "import {mixed} from './lib'; mixed('2');",
        ),
    ]);
    let baseline = run(dir.path(), DATA_FLAGS, 2);
    expect_record_checks(&baseline, "binding_state", &[]);
    assert!(baseline["project"].get("caller_graph").is_none());
    let report = closed_calls(dir.path(), 2);
    assert_eq!(report["policy"]["closed_calls"], true);
    let states = checks(&report, "binding_state");
    assert_eq!(states.len(), 8);
    expect_record_checks(&report, "binding_state", &[0, 1, 2, 5, 6, 7]);
    let graph = &report["project"]["caller_graph"]["lib.js"];
    assert_eq!(graph[3]["calls"].as_array().unwrap().len(), 2);
    assert_eq!(graph[4]["reason"], "untracked_reference");
    assert!(
        states[0]["state"]["sources"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["rule"] == "application_argument" && s["module"] == "main.js")
    );
}

#[test]
fn application_arguments_revoke_facts_for_opaque_or_missing_consumers() {
    let dir = tree(&[
        ("app/opaque.ts", "let a=0;export function first(x){a=x}"),
        ("app/lazy.ts", "let b=0;export function second(x){b=x}"),
        ("app/route.ts", "let c=0;export function GET(x){c=x}"),
        (
            "app/lib.ts",
            r"
           let d=0,e=0,f=0,g=0,h=0,i=0,j=0;
           export function missing(x){d=x}
           export function spread(x){e=x}
           export function forwarded(x){f=x}
           export function reentered(x){g=x;return arguments}
           export function defaulted(x=1){h=x}
           export function recursive(x){i=x;recursive(x)}
           export const named=function self(x){j=x;unknown(self)};
       ",
        ),
        ("app/barrel.ts", "export * from './opaque'"),
        (
            "app/main.ts",
            r"
            import * as ns from './barrel'; import {first} from './opaque'; import {second} from './lazy';
            import {GET} from './route'; import {spread,forwarded,reentered,defaulted,named} from './lib';
            first(1); second(1); GET(1);unknown(ns);import('./lazy');spread(1);spread(...args);
            const alias=forwarded; forwarded(1); unknown(alias); reentered(1);defaulted();defaulted('bad');named(1)
       ",
        ),
    ]);
    let report = closed_calls(dir.path(), 2);
    assert_eq!(checks(&report, "binding_state").len(), 10);
    expect_record_checks(&report, "binding_state", &[]);
    let graph = &report["project"]["caller_graph"];
    assert_eq!(graph["opaque.js"][0]["reason"], "opaque_module");
    assert_eq!(graph["lazy.js"][0]["reason"], "opaque_module");
    assert_eq!(graph["route.js"][0]["reason"], "entry_point");
    assert_eq!(graph["lib.js"][0]["reason"], "no_calls");
}

#[test]
fn application_arguments_distinguish_numeric_and_text_addition() {
    let dir = tree(&[
        (
            "app/lib.ts",
            "export function run(step:number){let i=0;i+=step}",
        ),
        ("app/main.ts", "import {run} from './lib'; run('2');"),
    ]);
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "binding_state", &[]);
    let report = closed_calls(dir.path(), 1);
    let state = checks(&report, "binding_state")[0];
    assert_eq!(state["status"], "VIOLATED");
    assert_eq!(state["state"]["transitions"][0]["output"], "string");
}

#[test]
fn typed_buffer_paths_keep_element_kinds_across_own_mutation_and_calls() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0;
        const data=new Float64Array(4).fill(0);
        data[0]=2;
        for(let i=0;i<7;i+=1)a+=data[i]??0;
        b=data[8]??1;
        function read(buffer){for(const x of buffer)c=x}
        read(new Uint8Array(4));
        function unknown(Float64Array){const fake=new Float64Array(2).fill(1);d=fake[1]??0}
    ",
    )]);
    let report = run(dir.path(), DATA_FLAGS, 2);
    expect_record_checks(&report, "binding_state", &[0, 1, 2, 4]);
}

#[test]
fn abstract_stores_join_aliases_callbacks_and_cyclic_updates() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0,j=0,k='';
        const xs=[1,2]; const ys=xs;ys.push(3);a=xs.pop()??0;
        xs.forEach(v=>{b+=v});for (const v of ys)c+=v;
        const cache=new Map();cache.set('a',(cache.get('a')??0)+1);
        d=cache.get('k')??0;
        for (const v of cache.values())e+=v;
        const obj={n:1};const alias=obj;alias.n++;f=obj.n;
        const set=new Set();set.add(1);for(const v of set)g+=v;
        const rec={a:0};[1,2].forEach(v=>{rec.a+=v});h=rec.a;
        const sparse=[0];sparse[100]=1;i=sparse[2]??0;
        for(const [key,value] of cache){j=value;k=key}
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 11);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
}

#[test]
fn abstract_stores_reject_leaks_holes_and_conflicting_writers() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0,j=0,k=0,l=0,m=0;
        const xs=[1];const ys=xs;ys.push('s');a=xs.at(-1)??0;
        const bad={a:1};leak(bad);bad.a++;b=bad.a;
        const sparse=[0];sparse[100]=1;for(const v of sparse)c=v;
        const mixed={a:1};if(test)mixed.a='s';d=mixed.a;
        const data=[1];data.forEach((v,i,all)=>{all.push('bad')});e=data.pop()??0;
        const cache=new Map();cache.set('a',0).set('b','bad');f=cache.get('b')??0;
        const m1=new Map();m1.set(0,1);m1.forEach(function(){arguments[2].set(0,false)});g=m1.get(0)??0;
        const item={n:1};const alias=item;alias[key()]='bad';h=item.n;
        const hole={n:1};delete hole.n;i=hole.n;
        const set=new Set();set.add(1);if(flag)set.add(false);for(const value of set)j=value;
        const dyn=[1];dyn[external()]=2;k=dyn[1]??0;
        const changing={n:0};later(()=>{changing.n=read()});l=changing.n;
        const nested={n:0};[nested.n]=read();m=nested.n;
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 13);
    expect_record_checks(&r, "binding_state", &[]);
}

#[test]
fn abstract_values_cross_calls_and_keep_both_empty_kinds() {
    let dir = tree(&[
        (
            "app/lib.ts",
            r"
        export function add(x){let n=0;n+=x??1}
        export function mixed(x){let n=0;n+=x??1}
    ",
        ),
        (
            "app/main.ts",
            r"
        import {add,mixed} from './lib';
        add(null);add();add(1);mixed(1);mixed('x');
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0;
        function read(v){a+=v??0}read(null);read(undefined);read(1);
        function withDefault(v=2){b=v}withDefault(flag?undefined:1);
        function keepNull(v=2){c=v}keepNull(flag?null:1);
        const a1=flag?null:other?undefined:42;d=a1??0;
        const a2=flag?null:other?undefined:unknown();e=a2??0;
        const a3=flag?null:other?true:42;f=1+a3;
        const a4=flag?null:other?'text':42;g=1+a4;
    ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 9);
    expect_record_checks(&r, "binding_state", &[0, 2, 3, 5, 7]);
}

#[test]
fn abstract_sequences_track_borrowers_and_mapper_conversion() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0;
        function sorted(input){return Float64Array.from(input).toSorted()}
        function first(data){return data[0]}
        const xs=Array.from(sorted(input));first(xs);first(xs);
        for(const value of xs)a+=value;
        const ys=[...Uint8Array.of(1,2)];for(const v of ys)b=v;
        for(const v of Array.from([1,2],(x,i)=>x+i))c=v;
        for(const v of Uint8Array.of(1).map(x=>'4'))d=v;
        function change(data){data[0]='bad';return data[0]}
        const zs=Array.from(sorted(input));change(zs);for(const v of zs)e=v;
        function indirect(data){arguments[0][0]='bad';return data[0]}
        const ws=Array.from(sorted(input));indirect(ws);for(const v of ws)f=v;
        function shadow(Uint8Array){for(const x of Uint8Array.from(source))g=x}
        for(const v of Array.from([1,,2]))h=v;
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 3]);
}

#[test]
fn abstract_folds_and_optional_reads_join_all_reachable_results() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0,j=0,k=0;
        a=[1,2].reduce((sum,v,i)=>sum+v+i,0);
        b=[1,2].reduceRight((prev,v)=>prev??v,null)??0;
        c=[1,2].reduce((sum,v)=>flag?sum:'bad',0);
        d=[1,2].reduce((sum,v)=>{if(flag)return sum+v},0);
        e=untrusted.reduce((sum,v)=>0,0);
        function choose(x){if(flag)return null;if(other)return undefined;return {cost:x}}
        f=choose(42)?.cost??0;
        const item=flag?null:{cost:1};g=item?.cost??0;
        const items=flag?[1,2]:null;h=items?.length??0;
        const getter=flag?null:{get cost(){return 's'}};i=getter?.cost??0;
        const unknown=flag?{cost:1}:otherValue;j=unknown?.cost??0;
        const written=flag?null:{cost:1};if(written)written.cost='s';k=written?.cost??0;
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 11);
    expect_record_checks(&r, "binding_state", &[0, 1, 5, 6, 7]);
}

#[test]
fn flow_follows_normal_completion_and_keeps_invocation_contexts_separate() {
    let dir = tree(&[
        (
            "app/provider.ts",
            r"
        export async function handoff(pending,consume){
            let value;
            try { value=await pending } catch(error){ if(error)throw error;return }
            await consume(value)
        }
        export function pass(input, callback){callback(input)}
    ",
        ),
        (
            "app/use.ts",
            r"
        import {handoff,pass} from './provider'
        async function make(){return {ready:true}}
        let a=null,b=0,c='',d=0,e='',f=0;
        handoff(make(),v=>{a=v})
        handoff(1,v=>{b=v})
        handoff('ok',v=>{c=v})
        pass(1,v=>{d=v})
        pass('ok',v=>{e=v})
        pass('wrong',v=>{f=v})
    ",
        ),
    ]);
    let r = closed_calls(dir.path(), 1);
    let sites = checks(&r, "binding_state");
    let outputs = sites
        .iter()
        .filter(|c| c["reason"] != "unestablished_payload")
        .collect::<Vec<_>>();
    assert_eq!(outputs.len(), 6);
    for (i, kind) in ["record", "number", "string", "number", "string"]
        .iter()
        .enumerate()
    {
        assert_eq!(outputs[i]["status"], "MODEL_CHECKED", "{}", outputs[i]);
        assert_eq!(outputs[i]["state"]["invariant"], *kind);
    }
    assert_eq!(outputs[5]["status"], "VIOLATED");
}

#[test]
fn flow_requires_dominance_and_a_closed_callback() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0;
        function good(){let x;try{x=1}catch{throw 0}a=x}
        function missing(){let x;try{x=maybe()?1:fail()}catch{}b=x}
        function repeat(){let x;x=1;if(flag)x='bad';c=x}
        function early(){let x;try{x=read()}catch{d=x;return}}
        function late(){let x;try{x=1}finally{e=x}}
        function hoist(){use();let x;x=1;function use(){f=x}}
        function leak(x,cb){escape(cb);cb(x)}
        leak(2,v=>{g=v})
        async function poison(x,cb){x.then=r=>r('bad');cb(await x)}
        poison({},v=>{h=v})
        function mix(x,cb){cb(x);cb('bad')}
        mix(1,v=>{i=v})
    ",
    )]);
    let r = closed_calls(dir.path(), 1);
    let sites = checks(&r, "binding_state");
    assert!(sites.len() >= 9);
    assert_eq!(sites[0]["status"], "MODEL_CHECKED");
    for c in &sites[1..9] {
        assert_eq!(c["status"], "UNSUPPORTED", "{c}");
    }
}

#[test]
fn flow_picks_only_dense_positions_on_every_return_path() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b='',c=0,d=0,e=0,f=0,g=0;
        function pair(x){if(flag)return [x,'a'];return [2,'b']}
        [a,b]=pair(1);
        function missing(){return []}
        [c]=missing();
        function hole(){return [,1]}
        [d]=hole();
        function conflict(){return flag?[1]:['no']}
        [e]=conflict();
        async function later(){return [1]}
        [f]=later();
        function fake(){return {0:1,[Symbol.iterator]:evil}}
        [g]=fake();
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 7);
    expect_record_checks(&r, "binding_state", &[0, 1]);
    let weak = run(dir.path(), &["--application", "--standard-globals"], 2);
    expect_record_checks(&weak, "binding_state", &[]);
}

#[test]
fn flow_tracks_shallow_fields_only_through_audited_reads() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0;
        function leaf(v){return v.x}
        function read(v){return leaf(v)}
        const obj={x:1,nested:{y:2}};obj.nested.y=3;a=read(obj);
        const changed={x:1};changed.x='bad';b=read(changed);
        const aliased={x:1},alias=aliased;alias.x='bad';c=read(aliased);
        function mutate(v){later(()=>{v.x='bad'})}
        const captured={x:1};mutate(captured);d=read(captured);
        function forwarded(v){arguments[0].x='bad'}
        const exposed={x:1};forwarded(exposed);e=read(exposed);
        const removed={x:1};delete removed.x;f=read(removed);
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 6);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn flow_keeps_delayed_hook_values_separate_from_other_instances() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
        import {useState} from 'react';
        export function usePrior(value){const [old,send]=useState(value);later(()=>send(value));return old}
        export function useLeaky(value){const [old,send]=useState(value);escape(send);return old}
        export function useChanged(value){const [old,send]=useState(value);later(()=>send('text'));return old}
        function Page(){
            const [v,setV]=useState(1);
            const [s,setS]=useState('');
            const x=usePrior(v);
            const y=usePrior(s);
            const z=useLeaky(v);
            const w=useChanged(v);
            let a=0,b='',c=0,d=0;
            a=x;b=y;c=z;d=w
        }
    ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn flow_distinguishes_fresh_instances_from_replacing_constructors() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/lib.ts",
            r"
        export class Cell {constructor(x){this.x=x} read(){return this.x}}
        export class Replaces {constructor(){return []}}
    ",
        ),
        (
            "app/main.ts",
            r"
        import {Cell,Replaces} from './lib'
        import {useState} from 'react'
        class Derived extends Replaces {}
        class Local {}
        class Mutable {}
        if(flag)Mutable=Replaces
        function App(){
            const [a]=useState(()=>new Cell(1))
            const [b]=useState(()=>new Local())
            const [c]=useState(()=>new Replaces())
            const [d]=useState(()=>new Derived())
            const [e]=useState(()=>new Mutable())
        }
    ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    let sites = checks(&r, "hook_state");
    assert_eq!(sites.len(), 5);
    expect_record_checks(&r, "hook_state", &[0, 1]);
    assert_eq!(sites[0]["state"]["invariant"], "class_instance");
}

#[test]
fn flow_tracks_confined_collections_and_revokes_escaped_or_replaced_instances() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
    import {useRef} from 'react'
    let a=0,b=false,c=false,d=0,e=0,f=0,g=0,h=0;
    class Store {
        #xs=new Map()
        update(x){this.#xs.set(x,1);a=this.#xs.size;b=this.#xs.delete(x);c=this.#xs.has(x)}
    }
    class Mutable {
        #ys=new Set()
        update(x){this.#ys=x;d=this.#ys.size}
    }
    class Escaped {
        #zs=new Map()
        update(){leak(this.#zs.set(1,2));e=this.#zs.size}
    }
    function Page(){
        const r=useRef(new Map()); const peer=r.current;peer.clear();
        r.current.set(0,1);f=r.current.size;
        const w=useRef(new Map());w.current=fake;g=w.current.size;
        const u=useRef(new Set()); const alias=u.current;leak(alias);h=u.current.size;
    }
 ",
        ),
    ]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 5]);
}

#[test]
fn flow_checks_fresh_method_records_for_promise_assimilation() {
    let dir = tree(&[(
        "app/main.ts",
        r"
    async function open(){return {value:1,read(){return this.value}}}
    async function trap(){return {then(resolve){resolve('bad')}}}
    async function key(){return {[prop](){},read(){}}}
    async function proto(){return {__proto__:host,read(){}}}
    async function spread(){return {...extra,read(){}}}
    async function getter(){return {get then(){return evil}}}
    async function run(){
        let a={},b={},c={},d={},e={},f={};
        a=await open();b=await trap();c=await key();d=await proto();e=await spread();f=await getter()
    }
 ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 6);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn flow_optional_references_preserve_delete_and_call_receivers() {
    let dir = tree(&[(
        "app/main.ts",
        r"
    let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0,j=0,k=0;
    function read(o){return o.n}
    const sa={n:1}; delete sa?.n; a=read(sa);
    const sb={n:1}; delete (sb?.n); b=sb.n;
    const sc=[1];delete sc?.[0];for(const item of sc)c=item;
    const sd=[{n:1}];delete sd?.[0].n;for(const item of sd)d=item.n;
    const se={n:1,mutate:function(){this.n='bad'}};(se?.mutate)();e=read(se);
    const sf={n:1,mutate:function(){this.n='bad'}};(sf?.mutate)();f=sf.n;
    const sg={n:1,mutate:function(){this.n='bad'}};sg?.mutate();g=sg.n;
    const sh={n:1};delete sh?.['n'];h=sh.n;
    const si={n:1};delete si?.n;i=si?.n;
    const sj={n:1};delete sj?.n;j=sj.n;
    const sk={n:1};k=sk?.n;
 ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 11);
    expect_record_checks(&r, "binding_state", &[10]);
}

#[test]
fn factory_callbacks_follow_arguments_and_nullable_results_across_modules() {
    let dir = tree(&[
        (
            "app/task.ts",
            r"
        export function create(){
            function reset(){}
            async function apply(fn){
                try {
                    const value=await fn({context:1})
                    if(cancelled)return undefined
                    return value
                } catch {return undefined}
            }
            return {apply,reset,status:{busy:false}}
        }
        export async function consume(pending,fn){
            let value;try{value=await pending}catch{return}
            fn(value)
        }",
        ),
        (
            "app/main.ts",
            r"
        import {create,consume} from './task';
        async function load({context}){return {count:context}}
        export function view(){
            let a={},b={},c={},d={};
            const task=create()
            const busy=task.status.busy
            consume(task.apply(function read(ctx){a=ctx;return load(ctx)}),v=>{if(v)b=v})
            consume(task.apply(ctx=>load(ctx)),v=>{if(v!==undefined)c=v})
            consume(task.apply(ctx=>load(ctx)),v=>{d=v})
            task.reset()
            return {busy,status:task.status}
        }",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    let patterns = checks(&r, "call_pattern");
    assert_eq!(patterns.len(), 3);
    expect_record_checks(&r, "call_pattern", &[0, 1, 2]);
    let bindings = checks(&r, "binding_state");
    assert_eq!(bindings.len(), 5);
    expect_record_checks(&r, "binding_state", &[0, 1, 2]);
    for rule in ["binding", "allocation", "argument", "async_return", "guard"] {
        assert!(
            bindings[1]["state"]["sources"]
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s["rule"] == rule),
            "{rule}"
        );
    }
}

#[test]
fn factory_callbacks_require_closed_receivers_and_all_invocations() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function make(){
            function run(cb){cb(1)}
            function mixed(cb){cb(1);cb('x')}
            function leak(cb){cb(1);publish(cb)}
            function args(cb){cb(1);arguments[0]('x')}
            function change(){this.run=other}
            return {run,mixed,leak,args,change}
        }
        function choice(){function run(cb){cb(1)};function other(cb){cb('x')};if(flag)return {run};return {run:other}}
        function test(){
            let a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0,j=0,k=0,l=0;
            const ok=make();ok.run(v=>{a=v});
            const alias=make();publish(alias);alias.run(v=>{b=v});
            const swap=make();swap.run=other;swap.run(v=>{c=v});
            const bad=make();bad.change();bad.run(v=>{d=v});
            const both=make();both.mixed(v=>{e=v});
            const leak=make();leak.leak(v=>{f=v});
            const args=make();args.args(v=>{g=v});
            const uncertain=choice();uncertain.run(v=>{h=v});
            const gone=make();delete (gone?.run);gone.run(v=>{i=v});
            const unpack=make();({run:unpack.run}=external);unpack.run(v=>{j=v});
            const recursive=make();recursive.run(function go(v){k=v;go('x')})
            const write=make();write.run(v=>{v='x';l=v})
        }
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 12);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn factory_results_reject_thenables_conflicting_exits_and_escaped_values() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function make(){
            async function run(cb){return await cb({})}
            async function exposed(cb){const x=await cb({});x.then=r=>r('x');return x}
            async function mixed(cb){if(flag)return 'x';return await cb({})}
            return {run,exposed,mixed}
        }
        async function send(p,fn){fn(await p)}
        function demo(){
            let a={},b={},c={},d={},e={};
            const task=make()
            send(task.run(v=>({n:1})),x=>{if(x)a=x})
            send(task.exposed(v=>({n:1})),x=>{if(x)b=x})
            send(task.run(v=>({then(r){r('bad')}})),x=>{if(x)c=x})
            send(task.mixed(v=>({n:1})),x=>{if(x)d=x})
            send(task.run(v=>flag?{n:1}:'bad'),x=>{if(x)e=x})
        }
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn state_paths_closed_methods_require_private_receivers_and_every_call() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        class Tree {
            build(stop){if(stop)return {kind:'leaf'};return this.node()}
            node(){let r=this.build(true);if(flag)r={kind:'branch'};return r}
            maybe(){if(flag)return 3;return undefined}
            store(input){let seen='';seen=input}
            run(){let t={};t=this.build(false);let x;x=this.maybe();this.store('ok')}
        }
        new Tree().run();
        class Open{answer(){return 1} read(){let n=0;n=this.answer()}}
        export const open=new Open();
        class Escape{answer(){return 1} read(){leak(this);let n=0;n=this.answer()}}
        new Escape().read();
        class Mixed{store(value){let n=0;n=value}run(x){this.store(0);this.store(x)}}
        new Mixed().run(external);
        class Async{async f(){return 0}run(){let n=0;n=this.f()}}
        new Async().run();
        class Indirect{f(){return 0}run(){const cb=this.f;let n=0;n=this.f();return cb}}
        new Indirect().run();
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 9);
    expect_record_checks(&r, "binding_state", &[0, 1, 2, 3]);
}

#[test]
fn state_paths_predicates_require_membership_and_a_stable_subject() {
    let dir = tree(&[
        (
            "app/guard.ts",
            r"
        const allowed=['aa','bb'];
        export function valid(x){return allowed.some(function test(y){return x===y})}
        export function loose(x){return allowed.some(y=>x==y)}
        export function broken(x){return allowed.some(async y=>x===y)}
        export async function select(){const x=await source();return x&&valid(x)?x:'aa'}
    ",
        ),
        (
            "app/main.ts",
            r"
        import {valid,loose,broken,select} from './guard';
        const codes={aa:1,bb:2};
        function get(x){return codes[x]}
        async function test(x){
            const [,k]=await Promise.all([other(),select()]);
            let a=0,b='',c='',d='',e='',f=0,g='',h='';
            a=get(k);
            if(valid(x)) b=x;
            if(loose(x)) c=x;
            if(broken(x)) d=x;
            if(!valid(x)) e=x;
            const [bad]=await Promise.all([other(),select()]);
            f=get(bad);
            for (const v of unknown){if(!valid(v)) continue;g=v}
            if(valid(x)){x=source();h=x}
        }
        test(unknown)
    ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 6]);
}

#[test]
fn state_paths_predicates_reject_mutation_and_missing_table_keys() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        const stableKeys=['a','b'], unsafeKeys=['a'], inherited=['a','toString'];
        function safe(x){return stableKeys.includes(x)}
        function bad(x){return unsafeKeys.includes(x)}
        function proto(x){return inherited.includes(x)}
        unsafeKeys.push(3);
        const table={a:'A',b:'B'};
        export function check(x){
            let a='',b='',c='',d='';
            if(safe(x)){a=x;b=table[x]}
            if(bad(x))c=x;
            if(proto(x))d=table[x]
        }
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn state_paths_filter_return_variants_only_by_own_stable_flags() {
    let dir = tree(&[
        (
            "app/lib.ts",
            r"
        export function data(x){if(x)return {ok:true,items:[1]};return {ok:false,items:0}}
        export function pass(x){const r=data(x);if(!r.ok)return r;return {ok:true,items:r.items.slice()}}
        export function opaque(x){if(x)return {ok:true,items:[]};return x}
        export function getter(x){if(x)return {ok:true,items:[]};return {get ok(){return true},items:0}}
    ",
        ),
        (
            "app/main.ts",
            r"
        import {data,pass,opaque,getter} from './lib';
        export function check(x){
            let a=[],b=0,c=[],d=[],e=[],f=[],g=[];
            const r=data(x);
            if(r.ok)a=r.items;else b=r.items;
            const s=pass(x);
            if(s.ok)c=s.items;
            const t=opaque(x);
            if(t.ok)d=t.items;
            const u=getter(x);
            if(u.ok)e=u.items;
            const v=data(x);
            v.ok=true;
            if(v.ok)f=v.items;
            const w=data(x);
            change(w);
            if(w.ok)g=w.items;
        }
    ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 7);
    expect_record_checks(&r, "binding_state", &[0, 1, 2]);
}

#[test]
fn state_paths_suffix_and_split_respect_overrides_and_captures() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function good(x){return {...x,n:3}}
        function bad(x){return {n:3,...x}}
        function computed(x){return {n:3,[x]:unknown}}
        export function run(x){
            let a=0,b=0,c=0,d='',e='';
            a=good(x).n;b=bad(x).n;c=computed(x).n;
            for(const v of 'a,b'.split(/[,;]/u))d=v;
            for(const v of 'a,b'.split(/(z)?[,;]/u))e=v;
        }
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0, 3]);
}

#[test]
fn state_paths_table_loaders_follow_only_closed_default_imports() {
    let dir = tree(&[
        (
            "app/sources.ts",
            "export const sources={first:function load(){return import('./view')}}",
        ),
        (
            "app/table.ts",
            "import {sources} from './sources'; export const pages={...sources}",
        ),
        (
            "app/view.tsx",
            r"
            const map={small:1,big:2};
            function lookup(key){return map[key]}
            export default function View({name}){
                let n=0;
                n=lookup(name);
                return <div>{n}</div>
            }",
        ),
        (
            "app/page.tsx",
            r"
            import {pages} from './table';
            const names=['small','big'];
            function valid(x){return names.some(y=>x===y)}
            async function selected(x){return valid(x)?x:'small'}
            export default async function Page({slug}){
                const run=pages[slug];
                if(!run)throw Error();
                const [name,{default:View}]=await Promise.all([selected(slug),run()]);
                return <View name={name}/>
            }",
        ),
    ]);
    let view = |r: &Value| {
        r["project"]["modules"]["view.js"]["checks"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["kind"] == "binding_state")
            .unwrap()["status"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    let report = closed_calls(dir.path(), 2);
    assert_eq!(
        view(&report),
        "MODEL_CHECKED",
        "{}",
        report["project"]["modules"]["view.js"]["checks"]
    );
    for source in [
        "import {sources} from './sources'; export const f=sources.first",
        "import {pages} from './table'; export const f=pages.first",
        "export const unknown=()=>import('./view')",
        "export * from './table'",
        "import * as bag from './sources'; export {bag}",
    ] {
        std::fs::write(dir.path().join("app/extra.ts"), source).unwrap();
        assert_eq!(
            view(&closed_calls(dir.path(), 2)),
            "UNSUPPORTED",
            "{source}"
        );
    }
}

#[test]
fn state_paths_queue_provenance_requires_dense_private_storage() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let n=0,b=0,c=0,d=0;
        const queue=[];queue.push(2);const batch=[...queue];queue.length=0;n=queue.shift()??0;
        const sparse=[1];sparse.length=10;for(const item of sparse)b=item;
        const escaped=[2];save(escaped);escaped.length=0;c=escaped.pop()??0;
        const mixed=[1];mixed.length=0;mixed.push('x');d=mixed.shift()??0;
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn state_paths_imported_membership_requires_every_consumer() {
    let dir = tree(&[
        ("app/keys.ts", "export const keys=['a','b']"),
        (
            "app/lib.ts",
            "import {keys} from './keys'; export function valid(x){return keys.includes(x)}",
        ),
        (
            "app/main.ts",
            "import {valid} from './lib'; export function check(x){let s='';if(valid(x))s=x}",
        ),
    ]);
    expect_record_checks(&closed_calls(dir.path(), 2), "binding_state", &[0]);
    std::fs::write(
        dir.path().join("app/extra.ts"),
        "import {keys} from './keys'; keys.push(123)",
    )
    .unwrap();
    expect_record_checks(&closed_calls(dir.path(), 2), "binding_state", &[]);
}

#[test]
fn state_paths_method_results_require_intact_constructors_and_known_parameters() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        class Plain{value(x){return x}}
        class Mixed{value(x){return x}}
        class Replaced{
            constructor(){new.target.prototype.value=()=>false}
            value(){return 1}
        }
        class Indirect{
            constructor(){const target=new.target;target.prototype.value=()=>false}
            value(){return 1}
        }
        class Getter{
            constructor(){Object.defineProperty(new.target.prototype,'value',{get(){return ()=>false}})}
            value(){return 1}
        }
        let a=0,b=0,c=0,d=0,e=0;
        a=new Plain().value(1);
        b=new Mixed().value(1);
        new Mixed().value(false);
        c=new Replaced().value();
        d=new Indirect().value();
        e=new Getter().value();
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn field_reads_follow_completed_assignments_in_the_allocation_block() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0;
        const one={n:input()};const alias=one;alias.n=1;a=one.n;
        const two={n:1};b=two.n;two.n=input();
        const three={n:input()};if(flag)three.n=1;c=three.n;
        const four={n:input()};four.n=four.n;d=four.n;
        const five={n:input()};later(()=>{e=five.n});five.n=1;
        const six={n:input()};six.n=1;leak(six);f=six.n;
        const seven={n:input()};seven.n=2;g=seven.n;seven.n='later';
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 7);
    expect_record_checks(&r, "binding_state", &[0, 1, 6]);
}

#[test]
fn private_stores_cross_only_complete_parameter_and_callback_routes() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0,g=0;
        function inner(x){x.n++}
        function outer(p){const alias=p;inner(alias)}
        const first={n:1};outer(first);a=first.n;
        function visit(p,cb){cb(p)}
        const second={n:1};visit(second,x=>{x.n+=1});b=second.n;
        function pair(p){p.n=unknown()}
        const third={n:1};pair(third);pair({n:1});c=third.n;
        function leak(p){send(arguments[0]);p.n=1}
        const fourth={n:1};leak(fourth);d=fourth.n;
        function expose(p,cb){send(cb);cb(p)}
        const fifth={n:1};expose(fifth,x=>{x.n=unknown()});e=fifth.n;
        function push(queue){queue.push(1)}
        const queue=[];push(queue);f=queue.shift()??0;
        function mixed(p,cb){cb(p);cb(other)}
        const last={n:1};mixed(last,x=>{x.n=unknown()});g=last.n;
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 7);
    expect_record_checks(&r, "binding_state", &[0, 1, 5]);
}

#[test]
fn reaching_assignments_cover_every_normal_predecessor() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=0,b=0,c=0,d=0,e=0,f=0;
        function both(flag){let v;if(flag)v=1;else v=2;a=v}
        function caught(){let v;try{v=1}catch{v=2}b=v}
        function abrupt(flag){let v;if(flag){return}else{v=2}c=v}
        function gap(flag){let v;if(flag)v=1;d=v}
        function conflict(flag){let v;if(flag)v=1;else v=input();e=v}
        function capture(flag){let v;if(flag)v=1;else v=2;function use(){f=v}use()}
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    let rows = checks(&r, "binding_state");
    assert!(rows.len() >= 6);
    for (i, row) in rows[..6].iter().enumerate() {
        assert_eq!(row["status"] == "MODEL_CHECKED", i < 3, "{row}");
    }
}

#[test]
fn nullable_induction_retracts_dependent_cells_after_an_unknown_write() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        export function step(value){
            function seed(){return 1}
            let x=null,y=null;
            x=seed();y=2;x=y;y=x;
            let p=null,q=null;
            p=1;q=2;p=q;q=p;q=value;
            let unseeded=null,other=null;
            unseeded=other;other=unseeded;
        }
    ",
    )]);
    let r = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&r, "binding_state").len(), 6);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn nested_array_writes_keep_outer_field_kinds_separate_from_elements() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        let a=[],b='',c=0,d=[],e=[];
        function finish(row){a=row.items;b=row.items.join(',')}
        const grouped={items:[]};
        grouped.items.push(1);grouped.items.unshift('x');finish(grouped);
        const mixed={items:[]};mixed.items.push(1);mixed.items.push('x');
        for(const item of mixed.items)c=item;
        const escaped={items:[]};send(escaped);escaped.items.push(1);d=escaped.items;
        const replaced={items:[]};replaced.items.push(2);replaced.items=read();e=replaced.items;
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

fn provenance(root: &Path) -> Value {
    let mut args = HOST_FLAGS.to_vec();
    args.extend([
        "--closed-jsx",
        "--closed-collections",
        "--immutable-data",
        "--closed-calls",
    ]);
    run(root, &args, 2)
}

#[test]
fn provenance_web_idl_tracks_null_missing_and_receiver_identity() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r#"
        export async function run(node, foreign, dynamic) {
            const walker=document.createTreeWalker(node);
            let iter=walker.nextNode();iter=walker.previousNode();
            let other=foreign.nextNode();other=foreign.nextNode();
            let ctx,unknown,raw;
            ctx=document.createElement("canvas").getContext("2d")??undefined;
            unknown=document.createElement(dynamic).getContext("2d")??undefined;
            raw=document.createElement("canvas").getContext("2d");
            const stream=await navigator.mediaDevices.getUserMedia({});
            let track=null,badTrack=null;
            track=stream.getVideoTracks()[0]??null;
            badTrack=foreign.getVideoTracks()[0]??null;
            let size=0,untrusted=0;
            const response=await fetch("/");
            for await (const chunk of response.body) size+=chunk.byteLength;
            for await (const chunk of foreign.body) untrusted+=chunk.byteLength;
        }
        export async function f(document,fetch,node){
            let shadow=null,bytes=0;
            shadow=document.createTreeWalker(node).firstChild();
            const response=await fetch("/");
            for await (const chunk of response.body) bytes+=chunk.byteLength;
        }
        "#,
        ),
    ]);
    let report = provenance(dir.path());
    let states = checks(&report, "binding_state");
    assert_eq!(states.len(), 11);
    expect_record_checks(&report, "binding_state", &[0, 2, 5, 7]);
    for (index, tag) in [
        (0, "dom_node"),
        (2, "canvas_context_2d"),
        (5, "media_track"),
        (7, "number"),
    ] {
        assert_eq!(states[index]["state"]["invariant"], tag);
        assert!(
            states[index]["state"]["sources"]
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s["rule"] == "browser")
        );
    }
    expect_record_checks(&closed_calls(dir.path(), 2), "binding_state", &[]);
}

#[test]
fn provenance_factories_require_all_routes_to_agree() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/lib.ts",
            r"
        export function run(make,other,exposed,asyncFactory){
            let a=null,b=null,c=null,d=null;
            function inner(){ const item=make();return item; }
            a=inner(); b=other(); c=exposed(); d=asyncFactory();
        }
        export function consume(f){let next=0;next=f()}
        ",
        ),
        (
            "app/main.ts",
            r"
        import {run,consume} from './lib';
        run(()=>new Worker('a'),()=>1,()=>true,async()=>1);
        run(function create(){return new Worker('b')},()=>true,getFactory(),async()=>1);
        consume(()=>1); pass(consume);
        ",
        ),
    ]);
    let report = provenance(dir.path());
    assert_eq!(checks(&report, "binding_state").len(), 5);
    expect_record_checks(&report, "binding_state", &[0]);
    expect_record_checks(&run(dir.path(), HOST_FLAGS, 2), "binding_state", &[]);
}

#[test]
fn provenance_factory_receivers_cover_private_calls_and_reject_escapes() {
    let dir = tree(&[
        (
            "app/lib.ts",
            r"
        export function make(){
            let n=0;
            return {step(x){n=x;return n}};
        }
        export function mixed(){let m=0; return {step(x){m=x;return m}}}
        export function escape(){let e=0; return {step(x){e=x;return e}}}
        export function self(){let s=0;return {step(x){s=x;return this}}}
        export function hidden(){let h=0;return {step(x){h=x;return h}}}
        ",
        ),
        (
            "app/main.ts",
            r"
        import {make,mixed,escape,self,hidden} from './lib';
        function call(target,value){return target.step(value)}
        function leak(target){save(arguments);return target.step(2)}
        const good=make();call(good,1);good.step(Date.now());
        const bad=mixed();bad.step(1);
        const exposed=escape();save(exposed);exposed.step(1);
        const obj=self();obj.step(1);
        const h=hidden();leak(h);
        ",
        ),
        (
            "app/other.ts",
            r"
        import {make,mixed} from './lib';
        const good=make();good.step(1);
        const bad=mixed();bad.step('bad');
        ",
        ),
    ]);
    let report = closed_calls(dir.path(), 2);
    assert_eq!(checks(&report, "binding_state").len(), 5);
    expect_record_checks(&report, "binding_state", &[0]);
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "binding_state", &[]);
}

#[test]
fn provenance_cache_publication_requires_the_last_use() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        export function table(k){
            const map=new Map();
            function get(key){
                let entry=map.get(key);
                if(!entry){entry={};map.set(key,entry)}
                return entry;
            }
            if(map.size>10)map.clear();get(k);return map;
        }
        export function list(keys){
            const items=[];
            for(const k of keys){let entry=items.at(-1);entry={k};items.push(entry)}
            return items;
        }
        export function early(keys){
            const items=[];send(items);
            for(const k of keys){let entry=items.at(-1);entry={k};items.push(entry)}
            return items;
        }
        export function later(k){
            const map=new Map();
            function get(){let entry=map.get(k);entry={};map.set(k,entry)}
            schedule(get);return map;
        }
        export function mixed(k){
            const map=new Map();
            let entry=map.get(k);entry={};map.set(k,entry);map.set('x',1);
            return map;
        }
        export function after(){
            const items=[];
            try {return items} finally {let v=items.pop();v={};items.push(v)}
        }
    ",
    )]);
    let report = closed_calls(dir.path(), 2);
    assert_eq!(checks(&report, "binding_state").len(), 6);
    expect_record_checks(&report, "binding_state", &[0, 1]);
}

#[test]
fn provenance_guards_and_optional_results_keep_absent_matches() {
    let dir = tree(&[
        (
            "app/guards.ts",
            r"
        export function hasText(x){return typeof x==='string' && x.length>0}
        export function either(x){return typeof x==='string' || true}
        export async function pending(x){return typeof x==='string'}
        ",
        ),
        (
            "app/main.ts",
            r"
        import {hasText,either,pending} from './guards';
        function value(x){if(x)return 2;return undefined}
        export function test(x){
            let a='',b='',c='',d=0,e=0,f='',g='',h='',i='',j='',k='',l='';
            const n=value(x);
            if(hasText(x))a=x;
            if(either(x))b=x;
            if(pending(x))c=x;
            if(n!==undefined && x)d=n;
            if(n!==undefined || x)e=n;
            f='s'.match(/./g)?.join('-')??'';
            g=x.match(/./g)?.join('-')??'';
            h=/(x)?/.exec(x)?.[1]??'';
            i=x.exec(x)?.[1]??'';
            const arr=[];
            arr.join=()=>7;
            j=arr?.join()??'';
            const result='s'.match(/./g);
            if(result)result.join=()=>7;
            k=result?.join()??'';
            l='s'.match(x)?.join()??'';
        }
        ",
        ),
    ]);
    let report = closed_calls(dir.path(), 2);
    assert_eq!(checks(&report, "binding_state").len(), 12);
    expect_record_checks(&report, "binding_state", &[0, 3, 5, 7]);
}

#[test]
fn provenance_react_deferred_values_require_established_state_and_pinned_hook() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r"
        import {useState,useDeferredValue as defer} from 'react';
        export function A(foreign){
            const [x,setX]=useState('a');
            const value=defer(x);
            const mixed=defer(x,false);
            const unknown=foreign(x);
            let a='',b='',c='';
            a=value;b=mixed;c=unknown;
            return <button onClick={()=>setX('b')}/>;
        }
        ",
        ),
    ]);
    let report = provenance(dir.path());
    assert_eq!(checks(&report, "binding_state").len(), 3);
    expect_record_checks(&report, "binding_state", &[0]);
}

#[test]
fn provenance_input_file_copies_require_exclusive_react_dispatch() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r"
        export function A(){
            let a='',b='',c='',d='',f='';
            return <><input onChange={ev=>{
                const files=Array.from(ev.currentTarget.files??[]);
                ev.currentTarget.value='';
                for(const file of files) a=file.name;
                const [first]=files;
                if(first) b=first.name;
            }}/><input onChange={ev=>{
                const files=Array.from(ev.currentTarget.files??[bad]);
                for(const file of files)c=file.name
            }}/><input onChange={ev=>{
                const files=Array.from(ev.currentTarget.files??[]);
                files.push(bad);
                for(const file of files)d=file.name
            }}/><input onChange={ev=>{
                leak(ev);
                for(const file of Array.from(ev.currentTarget.files??[]))f=file.name
            }}/></>;
        }
        ",
        ),
    ]);
    let report = provenance(dir.path());
    assert_eq!(checks(&report, "binding_state").len(), 5);
    expect_record_checks(&report, "binding_state", &[0, 1]);
    expect_record_checks(&closed_calls(dir.path(), 2), "binding_state", &[]);
}

#[test]
fn provenance_file_copies_cross_closed_jsx_and_private_handlers() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/picker.tsx",
            r#"
        export function Pick({send,flag}){
            return <input {...(flag?{multiple:true}:{})} onChange={event=>{
                const files=Array.from(event.currentTarget.files??[]);
                event.currentTarget.value="";
                if(files.length>0)send(files)
            }}/>
        }
        "#,
        ),
        (
            "app/main.tsx",
            r"
        import {Pick} from './picker';
        export function A(){
            let a='',b='',c='';
            async function open(files) {
                const [file]=files;
                if(!file)return;
                const text=await file.text();
                a=text.slice(0,42);b=file.name;
            }
            return <><Pick send={files=>{void open(files)}}/>
              <input {...(flag?{is:custom}:{})} onChange={ev=>{
                 for(const f of Array.from(ev.currentTarget.files??[]))c=f.name
              }}/></>
        }
        ",
        ),
    ]);
    let report = provenance(dir.path());
    assert_eq!(checks(&report, "binding_state").len(), 3);
    expect_record_checks(&report, "binding_state", &[0, 1]);
}

#[test]
fn summaries_recursive_fields_require_productive_exits_and_unmodified_receivers() {
    let dir = tree(&[
        (
            "app/build.ts",
            r"
        export function fold(n) {
            if(!n)return {value:'x', ignored:unknown};
            return {value:fold(n-1).value.trim()};
        }
        export function cycle(n){return {value:cycle(n).value}}
        export function conflict(n){
            if(n>1)return {value:conflict(n-1).value};
            return n ? {value:'x'} : {value:3};
        }
        ",
        ),
        (
            "app/main.ts",
            r"
        import {fold,cycle,conflict} from './build';
        export function read(n) {
            let a='',b='',c='',d='',e='';
            const good=fold(n);
            a=good.value;
            const infinite=cycle(n);
            b=infinite.value;
            const mixed=conflict(n);
            c=mixed.value;
            const written=fold(n);
            written.value=3;
            d=written.value;
            const escaped=fold(n);
            leak(escaped);
            e=escaped.value;
        }
        ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 5);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn summaries_private_methods_keep_only_owned_fields_without_receiver_access() {
    let dir = tree(&[
        (
            "app/lib.ts",
            r"
        export function make(){function step(){return 1}return {items:[],step}}
        export function unsafe(){function step(){this.items='bad'}return {items:[],step}}
        ",
        ),
        (
            "app/main.ts",
            r"
        import {make,unsafe} from './lib';
        export function run(){
            let a=0,b=0,c=0;
            const x=make(); x.step();
            const {items}=x;
            items.map(function visit(v,i){a=i});
            const y=unsafe(); y.step();
            const {items:other}=y;
            other.map(function visit(v,i){b=i});
            const z=make(); z.step();leak(z);
            const {items:last}=z;
            last.map(function visit(v,i){c=i});
        }
        ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 3);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn summaries_host_operations_require_genuine_receivers_and_imports() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
        import {dirname as parent,format} from 'node:path';
        export function run(other){
            let a=null,b=null,c=null,d=null,e=null,f='',g=null,h='';
            const ctx=new AudioContext();
            a=ctx.createOscillator(); b=ctx.createStereoPanner();
            c=other.createOscillator();
            const changed=new AudioContext();
            changed.createGain=other;
            d=changed.createGain();
            e=LanguageDetector.create();
            f=parent(other); h=format({base:42});
            function local(Translator){g=Translator.create()}
            local(other);
        }
        ",
        ),
    ]);
    let mut args = HOST_FLAGS.to_vec();
    args.extend([
        "--node-builtins",
        "--closed-jsx",
        "--closed-collections",
        "--immutable-data",
        "--closed-calls",
    ]);
    let r = run(dir.path(), &args, 2);
    assert_eq!(checks(&r, "binding_state").len(), 8);
    expect_record_checks(&r, "binding_state", &[0, 1, 4, 5]);
    expect_record_checks(&provenance(dir.path()), "binding_state", &[0, 1, 4]);
    expect_record_checks(&closed_calls(dir.path(), 2), "binding_state", &[]);
}

#[test]
fn summaries_recursive_jsx_requires_every_delivery_and_a_seed() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r"
        import {useState} from 'react';
        function Branch({flag}){const [a,setA]=useState(flag); setA(false); return <Branch flag={flag}/>}
        function Mixed({flag}){const [b,setB]=useState(flag); setB(false); return <Mixed flag={flag}/>}
        function Cycle({flag}){const [c,setC]=useState(flag); setC(false); return <Cycle flag={flag}/>}
        export function App(){return <><Branch flag={true}/><Mixed flag={true}/><Mixed flag={'x'}/></>}
        ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "hook_state").len(), 3);
    expect_record_checks(&r, "hook_state", &[0]);
}

#[test]
fn summaries_switch_fallthrough_requires_total_exits() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function safe(x){switch(x){case 0:log();case 1:return [];default:log();return []}}
        function broken(x){switch(x){case 0:if(flag)break;return [];default:log();return []}return 1}
        function partial(x){switch(x){case 0:log();return []}}
        export function run(x){let a=[],b=[],c=[];a=safe(x);b=broken(x);c=partial(x)}
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 3);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn summaries_finite_keys_require_every_option_seed_and_consumer() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/keys.ts", "export const names=['a','b'];"),
        (
            "app/main.tsx",
            r"
    import {useState} from 'react';
    import {names} from './keys';
    function Menu({values,onChange}){values.map(item=>onChange(item.value))}
    const table={a:'x',b:'y'},partial={a:'x'};
    export function App(){
      const [key,setKey]=useState('a');
      const [bad,setBad]=useState('missing');
      let a='',b='',c='',d='';
      a=table[key]; b=table[bad];
      return <>
        <Menu values={names.map(v=>({value:v}))} onChange={setKey}/>
        <Menu values={names.map(v=>({value:v}))} onChange={setBad}/>
        <Menu values={names.map(v=>({value:v}))} onChange={v=>{c=table[v];d=partial[v]}}/>
      </>
    }
    ",
        ),
    ]);
    let r = provenance(dir.path());
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0, 2]);
    fs::write(
        dir.path().join("app/escape.ts"),
        "import {names} from './keys'; names[0]='missing'",
    )
    .unwrap();
    expect_record_checks(&provenance(dir.path()), "binding_state", &[]);
}

#[test]
fn contexts_keep_field_mutations_separate_across_aliases_and_imports() {
    let dir = tree(&[
        (
            "app/set.ts",
            r"
    export function put(record,value){const alias=record;alias.current=value}
    export function opaque(record){escape(record)}
    export function indirect(record){arguments[0].current=42}
    ",
        ),
        (
            "app/main.ts",
            r"
    import {put,opaque,indirect} from './set';
    function send(dest,input){put(dest,input)}
    export function run(input){
        let a='',b=0,c='',d='',e='',f='',g='';
        const strings={current:'start'},numbers={current:1};
        const other=strings;
        send(other,'ok');
        send(numbers,3);
        a=strings.current;
        b=numbers.current;
        const mixed={current:''};send(mixed,'ok');send(mixed,3);c=mixed.current;
        const lost={current:''};opaque(lost);d=lost.current;
        const hidden={current:''};indirect(hidden);e=hidden.current;
        const changed={current:''};const copy=changed;send(copy,input);f=changed.current;
        const computed={current:''};computed[input]=3;g=computed.current;
    }
    ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 7);
    expect_record_checks(&r, "binding_state", &[0, 1]);
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "binding_state", &[]);
}

#[test]
fn contexts_follow_only_stable_condition_aliases() {
    let dir = tree(&[(
        "app/main.ts",
        r"
    function read(flag){if(flag)return 1;return undefined}
    export function run(flag){
      const x=read(flag),y=read(!flag);
      const valid=x!==undefined && flag;
      const alias=valid;
      let a=0,b=0,c=0,d=0;
      if(alias)a=x;
      if(alias)b=y;
      const ambiguous=x!==undefined || flag;
      if(ambiguous)c=x;
      let changed=x!==undefined;
      changed=true;
      if(changed)d=x;
    }
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    let checks = checks(&r, "binding_state");
    assert_eq!(checks.len(), 5);
    assert_eq!(checks[0]["status"], "MODEL_CHECKED");
    for c in &checks[1..4] {
        assert_ne!(c["status"], "MODEL_CHECKED", "{c}");
    }
}

#[test]
fn contexts_require_fresh_rows_and_every_fallback_column() {
    let dir = tree(&[
        (
            "app/rows.ts",
            r"
        export function rows(count){return Array.from({length:count},(_,i)=>[i,1])}
    ",
        ),
        (
            "app/main.ts",
            r"
        import {rows} from './rows';
        export function read(i,unknown){
            const index=Number(i);
            const ok=rows(4);
            const [first]=ok[index]??[0];
            const different=rows(4);
            const [second]=different[index]??['bad'];
            const leaked=rows(4);
            escape(leaked[0]);
            const [third]=leaked[index]??[0];
            const mixed=[[1],['bad']];
            const [fourth]=mixed[index]??[0];
            const nested=rows(4);
            nested[0][0]='bad';
            const [fifth]=nested[index]??[0];
            const uncontrolled=rows(4);
            const [sixth]=uncontrolled[unknown]??[0];
            let a=0,b=0,c=0,d=0,e=0,f=0;
            a=first;b=second;c=third;d=fourth;e=fifth;f=sixth;
        }
    ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 6);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn contexts_bound_table_reads_by_all_selection_inputs() {
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/options.ts", "export const table={a:{},b:{}};"),
        (
            "app/main.tsx",
            r"
            import {table} from './options';
            import {useState} from 'react';
            export function App(){
                const [key,setKey]=useState('a');
                const [,setRecord]=useState({});
                function choose(next){setKey(next);setRecord(table[next]);}
                return <><button onClick={()=>choose('b')}/><button onClick={()=>choose(key)}/></>
            }
            export function open(x){let n=1;n=x;return n}
        ",
        ),
    ]);
    let report = provenance(dir.path());
    assert_eq!(checks(&report, "hook_state").len(), 2);
    expect_record_checks(&report, "hook_state", &[0, 1]);
    fs::write(
        dir.path().join("app/mutation.ts"),
        "import {table} from './options';table.b=4;",
    )
    .unwrap();
    expect_record_checks(&provenance(dir.path()), "hook_state", &[0]);
}

#[test]
fn contexts_validate_translated_fields_at_every_loader_exit() {
    let page=DICTIONARY.replace("return <Lazy captions={select(label,names)}/>;", "const titles={ready:label('ok'),unknown:label('absent')}; return <Lazy captions={titles}/>;");
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/page.tsx", &page),
        ("app/keys.ts", "export const names=['ok'];"),
        (
            "app/left.ts",
            "export const labels={ok:'one',absent:'gone'};",
        ),
        ("app/right.ts", "export const labels={ok:'two'};"),
        (
            "app/view.tsx",
            r"import {useState} from 'react';
        export function View({captions}){
            const [,a]=useState('');a(captions.ready);
            const [,b]=useState('');b(captions.unknown);
            return null;
        }",
        ),
    ]);
    let report = run(dir.path(), DATA_FLAGS, 2);
    assert_eq!(checks(&report, "hook_state").len(), 2);
    expect_record_checks(&report, "hook_state", &[0]);
    fs::write(
        dir.path().join("app/right.ts"),
        "export const labels={ok:4};",
    )
    .unwrap();
    expect_record_checks(&run(dir.path(), DATA_FLAGS, 2), "hook_state", &[]);
}

#[test]
fn contexts_link_only_resolved_stable_dynamic_imports() {
    let dir = tree(&[
        (
            "app/provider.ts",
            "export async function make(x){try {return {x}} finally {cleanup()}}",
        ),
        (
            "app/reexport.ts",
            "export {make as build} from './provider';",
        ),
        (
            "app/thenable.ts",
            "export function then(resolve){resolve({make:()=>2})} export {make} from './provider';",
        ),
        (
            "app/main.ts",
            r"
        export async function read(){
            let a={},b={},c={},d={};
            const {build:read}=await import('./reexport');
            const {make}=await import('./thenable');
            let {make:other}=await import('./provider');
            const {missing=()=>42}=await import('./provider');
            other=()=>42;
            a=await read(1);b=await make();c=await other();d=await missing();
            return [a,b,c,d];
        }
        ",
        ),
    ]);
    let report = closed_calls(dir.path(), 2);
    assert_eq!(checks(&report, "binding_state").len(), 4);
    expect_record_checks(&report, "binding_state", &[0]);
}

#[test]
fn lazy_callers_audit_every_namespace_and_fulfillment() {
    let dir = tree(&[
        (
            "app/lib.ts",
            "let result=1;export function write(x){result=x}",
        ),
        ("app/api.ts", "export {write as save} from './lib';"),
        (
            "app/main.ts",
            r"
        export function open(x){let n=1;n=x}
        export async function run(){
            const {save:put}=await import('./api');
            put(1);
            return import('./api').then(function receive({save}){
                const send=save;
                send(2);
            });
        }
        ",
        ),
    ]);
    let report = closed_calls(dir.path(), 2);
    let graph = &report["project"]["caller_graph"]["lib.js"][0];
    assert_eq!(graph["reason"], "direct_calls");
    assert_eq!(graph["calls"].as_array().unwrap().len(), 2);
    expect_record_checks(&report, "binding_state", &[0]);
    for extra in [
        "import('./api').then(({save})=>save('wrong'))",
        "import('./api').then(function receive({save}){receive({save:other});save(1)})",
        "import('./api').then(function receive({save}){leak(arguments);save(1)})",
        "import('./api').then(({save,...rest})=>save(1))",
        "import('./api').then(({save})=>leak(save))",
        "import('./api').then(ns=>leak(ns))",
        "import('./api').then(({save})=>save(...args))",
        "async function test(){const ns=await import('./api');ns.save('wrong')}",
    ] {
        fs::write(dir.path().join("app/extra.ts"), extra).unwrap();
        expect_record_checks(&closed_calls(dir.path(), 2), "binding_state", &[]);
    }
    fs::write(dir.path().join("app/extra.ts"), "").unwrap();
    fs::write(
        dir.path().join("app/api.ts"),
        "export {write as save} from './lib';export function then(resolve){resolve({save:other})}",
    )
    .unwrap();
    expect_record_checks(&closed_calls(dir.path(), 2), "binding_state", &[]);
}

#[test]
fn lazy_callers_preserve_only_audited_hook_fields_across_callbacks() {
    let hook = r"
        import {useState} from 'react';
        export function useDelayed(value){
            const [current,send]=useState(value);
            schedule(()=>send(value));
            return current;
        }
    ";
    let main = r"
        import {useDelayed} from './hook';
        import {useState,useEffect} from 'react';
        export function View({ready}){
            const [title,edit]=useState('a');
            const [last,remember]=useState(null);
            const request=useDelayed(ready ? {title} : null);
            useEffect(function load(){
                if(request===null)return;
                const active=request;
                import('./worker').then(({publish})=>publish(active));
                remember({ticket:active});
            },[request]);
            return last?.ticket===request;
        }
        export function unknown(x){let n=0;n=x;return n}
    ";
    let worker = r"
        export function publish(options){forward(options)}
        function forward(input){
            let displayed='';
            displayed=input.title;
            return displayed;
        }
    ";
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/main.ts", main),
        ("app/hook.ts", hook),
        ("app/worker.ts", worker),
    ]);
    let check = |a: &str, b: &str, c: &str, code| {
        for (path, text) in [("main", a), ("hook", b), ("worker", c)] {
            fs::write(dir.path().join(format!("app/{path}.ts")), text).unwrap();
        }
        let r = closed_calls(dir.path(), code);
        if code == 1 {
            let changed = r["project"]["modules"]["main.js"]["checks"]
                .as_array()
                .unwrap()
                .iter()
                .find(|s| s["kind"] == "binding_state")
                .unwrap();
            assert_eq!(changed["status"], "VIOLATED");
            assert_eq!(changed["reason"], "primitive_kind_change");
            assert_eq!(changed["state"]["invariant"], "number");
            assert_eq!(changed["state"]["transitions"][0]["output"], "record");
        }
        let state = &r["project"]["modules"]["worker.js"]["checks"][0];
        assert_eq!(state["kind"], "binding_state");
        state["status"] == "MODEL_CHECKED"
    };
    let escape = main.replace("remember({ticket:active});", "unknown(active);");
    assert!(!check(&escape, hook, worker, 1));
    let verified = |a: &str, b: &str, c: &str| check(a, b, c, 2);
    assert!(verified(main, hook, worker));
    for src in [
        main.replace("remember({ticket:active});", "active.title=42;"),
        main.replace(
            "remember({ticket:active});",
            "remember({ticket:active});remember(x=>{x.ticket.title=7;return x});",
        ),
        main.replace("{title}", "{title:ready}"),
        main.replace("return last", "edit(ready);return last"),
        main.replace("{title}", "{title,toJSON(){this.title=4}}"),
        main.replace(
            "{ticket:active}",
            "{ticket:active,get data(){this.ticket.title=2}}",
        ),
        main.replace("if(request===null)return;", ""),
        main.replace(
            "const active=request;",
            "const bad=request;bad.title=42;const active=request;",
        ),
    ] {
        assert!(!verified(&src, hook, worker), "{src}");
    }
    for src in [
        hook.replace("send(value)", "send({title:1})"),
        hook.replace("schedule", "value.title=3;schedule"),
        hook.replace("return current", "mutate(current);return current"),
    ] {
        assert!(!verified(main, &src, worker), "{src}");
    }
    assert!(!verified(
        main,
        hook,
        &worker.replace("forward(options)", "options.title=1;forward(options)")
    ));
}

#[test]
fn lazy_callers_distinguish_throw_only_exits_from_rejections_and_returns() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        function fail(){throw Error()}
        function sometimes(flag){if(flag)return bad();throw Error()}
        async function reject(){throw Error()}
        function caught(){try{throw 1}catch(e){return bad()}throw Error()}
        function a(flag){if(flag)return 'x';return fail()}
        function b(flag){if(flag)return 'x';return sometimes(flag)}
        function c(flag){if(flag)return 'x';return reject()}
        function d(flag){if(flag)return 'x';return caught()}
        export function run(flag){
            let first='',second='',third='',fourth='';
            first=a(flag);second=b(flag);third=c(flag);fourth=d(flag);
            return [first,second,third,fourth]
        }
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn lazy_callers_revoke_mutated_regexp_and_match_provenance() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        export function run(input,other){
            let a=0,b=0,c=0,d=0;
            const r=new RegExp(input,'i');
            const first=r.exec(input);
            a=first?first.index:0;
            const t=new RegExp(input);t.exec=other;
            const second=t.exec(input);b=second?second.index:0;
            const s=/a/;
            const third=s.exec(input);other(third);c=third?third.index:0;
            const last=s.exec(input);if(last)last.index=other;d=last?last.index:0;
            return [a,b,c,d];
        }
    ",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn value_origins_audit_record_replacements_and_missing_receivers() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.tsx",
            r"
        import {useState} from 'react';
        function copy(input){let displayed='';displayed=input;return displayed}
        export function Panel({dynamic}){
            const [active,setActive]=useState({text:'initial'});
            const [draft,setDraft]=useState();
            const [changed,setChanged]=useState({text:''});
            const [escaped,setEscaped]=useState({text:''});
            const [indirect,send]=useState({text:''});
            const [partial,setPartial]=useState({text:''});
            const [mixed,replace]=useState({text:''});
            const [functional,update]=useState({text:''});
            const [accessor,setAccessor]=useState({text:''});
            setActive({text:'next'}); setDraft({text:'new'}); setDraft(undefined);
            setChanged({text:'new'}); changed.text=42;
            setEscaped({text:'new'}); leak(escaped);
            send({text:'new'}); pass(send);
            setPartial({other:'other'});
            replace({text:42});
            update(prev=>({text:dynamic}));
            setAccessor({get text(){return dynamic}});
            let exact='',optional='',a='',b='',c='',d='',e='',f='',g='',h='';
            exact=draft.text; optional=draft?.text;
            a=changed.text;b=escaped.text;c=indirect.text;d=partial.text;
            e=mixed.text;f=functional.text;g=accessor.text;h=active.text;
            return copy(active.text);
        }
        ",
        ),
    ]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 11);
    expect_record_checks(&r, "binding_state", &[0, 1, 10]);
}

#[test]
fn value_origins_require_complete_table_and_callback_evidence() {
    let table = r"export const rows=[{title:String.raw`one`},{title:'two'}];";
    let picker = r"
        import {rows} from './table';
        export function Picker({onSelect}){
            return rows.map(function render(row){
                return <button onClick={()=>onSelect(row)}>{row.title}</button>
            })
        }";
    let main = r"
        import {rows} from './table';
        import {Picker} from './picker';
        import {useState} from 'react';
        const first=rows[0];
        export function View(){
            const [value,send]=useState(first?.title??'');
            function select(item){send(item.title)}
            return <Picker onSelect={select}/>
        }
        export function unknown(x){let n=0;n=x;return n}
    ";
    let dir = tree(&[("app/package.json", PINS)]);
    let verify = |source: &str, child: &str, caller: &str| {
        for (name, src) in [
            ("table.ts", source),
            ("picker.tsx", child),
            ("main.tsx", caller),
        ] {
            fs::write(dir.path().join("app").join(name), src).unwrap();
        }
        let mut flags = DATA_FLAGS.to_vec();
        flags.insert(1, "--react-events");
        flags.push("--closed-calls");
        let code = if child.contains("onSelect({title:42})") {
            1
        } else {
            2
        };
        let r = run(dir.path(), &flags, code);
        let sites = checks(&r, "hook_state");
        assert_eq!(sites.len(), 1);
        sites[0]["status"] == "MODEL_CHECKED"
    };
    assert!(verify(table, picker, main));
    for source in [
        table.replace("title:'two'", "title:2"),
        table.replace("title:'two'", "get title(){return 2}"),
        table.replace("title:'two'", "other:'two'"),
        table.replace("},{", "},, {"),
        format!("const String={{raw:()=>3}};{table}"),
        format!("{table}unknown(rows)"),
    ] {
        assert!(!verify(&source, picker, main), "{source}");
    }
    for child in [
        picker.replace("return <button", "row.title=42;return <button"),
        picker
            .replace("render(row)", "render(row,index,all)")
            .replace("return <button", "all[0].title=42;return <button"),
        picker.replace("return <button", "leak(arguments);return <button"),
        picker.replace("onSelect(row)", "onSelect({title:42})"),
    ] {
        assert!(!verify(table, &child, main), "{child}");
    }
    for caller in [
        main.replace("send(item.title)", "item.title=3;send(item.title)"),
        main.replace("send(item.title)", "mutate(item);send(item.title)"),
        main.replace("rows[0];", "rows[0];first.title=42;"),
        main.replace("rows[0];", "rows[0];rows[1].title=42;"),
        main.replace("rows[0];", "rows[0];rows.map(x=>{x.title=3});"),
    ] {
        assert!(!verify(table, picker, &caller), "{caller}");
    }
}

#[test]
fn value_origins_separate_full_matches_from_nullable_captures() {
    let dir = tree(&[(
        "app/main.ts",
        r"
        export function run(text){
            let offset=0,unknown=0,leaked=0,changed=0;
            const hit=/(a)?/.exec(text);
            if(hit?.[1]) use(hit[1]);
            offset=hit[0].length+hit.index;
            unknown=hit[1];
            const escaped=/(a)/.exec(text);
            mutate(escaped);leaked=escaped[0].length;
            const modified=/(a)/.exec(text);
            modified[0]=other;changed=modified[0].length;
            return [offset,unknown,leaked,changed]
        }",
    )]);
    let r = closed_calls(dir.path(), 2);
    assert_eq!(checks(&r, "binding_state").len(), 4);
    expect_record_checks(&r, "binding_state", &[0]);
}

#[test]
fn producer_callbacks_bind_one_function_across_imports_and_escaped_closures() {
    let lib = r"
        export function factory(make) {
            let slot=new Uint8Array(1);
            return function later(){slot=make(2);return slot}
        }
        export function bytes(n){return new Uint8Array(n)}
        export function other(n){return String(n)}
    ";
    let dir = tree(&[
        ("app/package.json", PINS),
        ("app/lib.ts", lib),
        (
            "app/a.ts",
            "import {factory,bytes} from './lib'; export const first=factory(bytes);",
        ),
        (
            "app/b.ts",
            "import {factory,bytes as f} from './lib';export const second=factory(f);",
        ),
        (
            "app/z.ts",
            "export function unknown(x){let s=0;s=x;return s}",
        ),
    ]);
    let check = |expected: &[usize]| {
        let r = provenance(dir.path());
        assert_eq!(checks(&r, "binding_state").len(), 2);
        expect_record_checks(&r, "binding_state", expected);
    };
    check(&[0]);
    for input in [
        "factory(other)",
        "factory()",
        "expose(factory)",
        "factory(dynamic)",
        "factory(...inputs)",
    ] {
        fs::write(
            dir.path().join("app/b.ts"),
            format!("import {{factory,other}} from './lib';{input}"),
        )
        .unwrap();
        check(&[]);
    }
}

#[test]
fn producer_file_inputs_follow_optional_notifications_and_reject_mixed_sources() {
    let file = r#"
    import {useState} from 'react';
    function Pick({notify,update}){
        async function read(file){
            if(!file)return;
            if(file.size>5)return;
            update(await file.text());
            notify?.(file.name)
        }
        function receive(files){void read(files[0])}
        return <Button send={receive}/>
    }
    function Button({send}){
        return <input type="file" onChange={e=>{
            const files=Array.from(e.currentTarget.files??[]);
            if(files.length>0)send(files)
        }}/>
    }
    export function View(){
        const [a,setA]=useState('');
        const [b,setB]=useState('');
        return <Pick update={setA} notify={name=>setB(name)}/>
    }
    export function unknown(x){let s=0;s=x;return s}
    "#;
    let dir = tree(&[("app/package.json", PINS)]);
    let run = |s: &str, expected: &[usize]| {
        fs::write(dir.path().join("app/main.tsx"), s).unwrap();
        let r = provenance(dir.path());
        assert_eq!(checks(&r, "hook_state").len(), 2);
        expect_record_checks(&r, "hook_state", expected);
    };
    run(file, &[0, 1]);
    for mutation in [
        file.replace("void read", "files[0]=bad;void read"),
        file.replace("void read", "expose(arguments);void read"),
        file.replace("if(!file)", "expose(file);if(!file)"),
        file.replace("return <Button", "receive(unknownFiles);return <Button"),
        file.replace("file.size", "(file.name=5),file.size"),
        file.replace("e.currentTarget.files", "e.dataTransfer.files"),
    ] {
        run(&mutation, &[]);
    }
}

#[test]
fn producer_matches_separate_full_results_from_captures_and_untrusted_iterators() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
    const pattern=/(a)?/gu;
    function parse(text){
        let off=0,full='',unknown='',mutated='',escaped='',custom='';
        for(const hit of text.matchAll(pattern)){
            const [,group]=hit;
            off=hit.index+hit[0].length;
            full=hit[0];
            unknown=hit[1];
        }
        for(const hit of text.matchAll(/./g)){hit[0]=null;mutated=hit[0]}
        for(const hit of text.matchAll(/./g)){leak(hit);escaped=hit[0]}
        for(const hit of text.matchAll(dynamic)){custom=hit[0]}
    }
    parse('a');
    ",
        ),
    ]);
    let r = provenance(dir.path());
    assert_eq!(checks(&r, "binding_state").len(), 6);
    expect_record_checks(&r, "binding_state", &[0, 1]);
}

#[test]
fn producer_lookups_require_total_rows_factories_and_audited_consumers() {
    let lib = r"
    function make(id){return {id,scale:function(x){return x+1}}}
    export const rows=[{key:'a',items:[make('x')]},{key:'b',items:[make('y')]}];
    export function root(key){return rows.find(x=>x.key===key)??rows[0]}
    export function child(row,id){return row.items.find(x=>x.id===id)??row.items[0]}
    export function use(item){return item.scale(1)}
    ";
    let app = r"
    import {root,child,use,rows} from './lib';
    const names=rows.map(x=>x.key);
    export function run(k){
        const top=root(k);
        const found=child(top,k);
        let first='',second='',unknown=0;
        first=top.key;
        second=found.id;
        unknown=k;
        return use(found);
    }";
    let dir = tree(&[("app/package.json", PINS)]);
    let run = |src: &str, client: &str, other: &str| {
        for (name, content) in [("lib", src), ("main", client), ("other", other)] {
            fs::write(dir.path().join(format!("app/{name}.ts")), content).unwrap();
        }
        let r = provenance(dir.path());
        let sites = checks(&r, "binding_state");
        assert_eq!(sites.len(), 3);
        (
            sites[0]["status"] == "MODEL_CHECKED",
            sites[1]["status"] == "MODEL_CHECKED",
        )
    };
    assert_eq!(run(lib, app, ""), (true, true));
    for changed in [
        lib.replace("make('y')", "make(9)"),
        lib.replace("make('y')", "make('y'),,make('z')"),
        lib.replace("return x+1", "this.id=9;return x+1"),
        lib.replace("row.items[0]", "row.items[4]"),
        lib.replace("x=>x.id===id", "x=>{x.id=4;return true}"),
        lib.replace("return item.scale", "leak(item);return item.scale"),
    ] {
        assert!(!run(&changed, app, "").1, "{changed}");
    }
    assert!(!run(&lib.replace("key:'a'", "key:4"), app, "").0);
    assert!(
        !run(
            lib,
            &app.replace("const found", "top.key=9;const found"),
            ""
        )
        .0
    );
    assert!(!run(lib, app, "import {root} from './lib'; leak(root('a'));").0);
    assert!(!run(lib, app, "import {rows} from './lib'; rows[0].key=9;").0);
}

#[test]
fn producer_handler_inputs_require_exclusive_dispatch_and_a_consistent_first_argument() {
    let src = r"
    import {useState} from 'react';
    function Child({push}){push(true,0);push(false,1);return null}
    export function View(){
        const [a,setA]=useState('');
        const [b,setB]=useState(false);
        function accept(e){const value=e.currentTarget.value;setA(value)}
        function notify(next,time){setB(next)}
        return <><textarea onChange={accept}/><Child push={notify}/></>
    }
    export function unknown(x){let s=0;s=x;return s}
    ";
    let dir = tree(&[("app/package.json", PINS)]);
    let run = |s: &str, expected: &[usize]| {
        fs::write(dir.path().join("app/main.tsx"), s).unwrap();
        let r = provenance(dir.path());
        assert_eq!(checks(&r, "hook_state").len(), 2);
        expect_record_checks(&r, "hook_state", expected);
    };
    run(src, &[0, 1]);
    for extra in [
        "expose(accept);",
        "accept(opaque);",
        "accept({currentTarget:{value:1}});",
    ] {
        run(
            &src.replace("return <>", &format!("{extra}return <>")),
            &[1],
        );
    }
    for extra in [
        "push(opaque,2);",
        "push('no',2);",
        "push(...values);",
        "leak(push);",
    ] {
        run(
            &src.replace("return null", &format!("{extra}return null")),
            &[0],
        );
    }
}

#[test]
fn producer_nullable_inputs_include_every_caller_and_retract_dependent_collections() {
    let src = r"
    import {useState} from 'react';
    export function View(){
        const [side,setSide]=useState(null);
        function settle(next){setSide(next)}
        settle('left');settle(null);
        const [items,setItems]=useState(null);
        const [text,setText]=useState('');
        setItems(text.split(','));
        if(items)setText(items.join(','));
        return side;
    }
    export function unknown(x){let s=0;s=x;return s}
    ";
    let dir = tree(&[("app/package.json", PINS)]);
    let run = |s: &str, expected: &[usize]| {
        fs::write(dir.path().join("app/main.ts"), s).unwrap();
        let r = provenance(dir.path());
        assert_eq!(checks(&r, "hook_state").len(), 3);
        expect_record_checks(&r, "hook_state", expected);
    };
    run(src, &[0, 1, 2]);
    for extra in ["settle(opaque);", "settle(()=>42);", "leak(settle);"] {
        run(
            &src.replace("return side", &format!("{extra}return side")),
            &[1, 2],
        );
    }
    run(
        &src.replace("return side", "setItems(opaque);return side"),
        &[0],
    );
    run(
        &src.replace("return side", "setText(opaque);return side"),
        &[0],
    );
}

#[test]
fn producer_shared_regex_requires_all_receivers_to_be_strings() {
    let dir = tree(&[
        ("app/package.json", PINS),
        (
            "app/main.ts",
            r"
        const local=/ab/g, shared=/cd/g, exposed=/ef/g;
        function split(text){return text.split(local)}
        function unsafeSplit(text){return text.split(shared)}
        function escaped(text){return text.split(exposed)}
        let a=[],b=[],c=[];
        unsafeSplit(unknown);
        leak(exposed);
        a=split('abc');
        b=unsafeSplit('abc');
        c=escaped('abc');
    ",
        ),
    ]);
    let r = provenance(dir.path());
    assert_eq!(checks(&r, "binding_state").len(), 3);
    expect_record_checks(&r, "binding_state", &[0]);
}
