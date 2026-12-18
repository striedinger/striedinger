use parity_core::{ProjectFile, application_graph};
use serde_json::{Value, json};
use std::collections::BTreeMap;

fn files<'a>(modules: &[(&'a str, &'a str)]) -> BTreeMap<String, ProjectFile<'a>> {
    modules
        .iter()
        .map(|&(path, source)| {
            (
                path.to_owned(),
                ProjectFile {
                    path,
                    text: Some(source),
                },
            )
        })
        .collect::<BTreeMap<_, _>>()
}
fn check(original: &[(&str, &str)], candidate: &[(&str, &str)]) -> Value {
    let files = [original, candidate].map(files);
    json!(application_graph([&files[0], &files[1]], &BTreeMap::new(), false).unwrap())
}

fn pair(left: &str, right: &str) -> Value {
    check(&[("a.js", left)], &[("a.js", right)])
}

#[test]
fn ordered_effects_in_continuations() {
    for (before, after, rewrite) in [
        (
            "const r = await obj[key()](...args()); return r;",
            "return await obj[key()](...args());",
            "return_value",
        ),
        (
            "if (read()) {return obj.f(a++);} return stop();",
            "return read() ? obj.f(a++) : stop();",
            "conditional",
        ),
        (
            "useEffect(() => {register();return;}, []);",
            "useEffect(() => {register();}, []);",
            "fallthrough",
        ),
        ("return;", "", "fallthrough"),
        (
            "init();try{await store(x);}catch{return false}return true;",
            "init();try{await store(x);return true}catch{return false}",
            "try_result",
        ),
        (
            "try{return await read()}catch(e){log(e);}return false;",
            "try{return await read()}catch(e){log(e);return false}",
            "catch_result",
        ),
        (
            "const receiver = api()[key()]; return receiver.send(...args());",
            "return api()[key()].send(...args());",
            "receiver",
        ),
        (
            "if (ready()) { start(); } report();",
            "ready() && start(); report();",
            "guarded_effect",
        ),
        ("if (!busy) start();", "busy || start();", "guarded_effect"),
        (
            "useEffect(()=>{if(ready) return connect();}, [ready]);",
            "useEffect(()=>{return ready ? connect() : void 0;}, [ready]);",
            "guarded_return",
        ),
        (
            "const callback = async x=>{ return await call(x); };",
            "const callback = async x=>await call(x);",
            "arrow_return",
        ),
    ] {
        let [left, right] =
            [before, after].map(|s| format!("export async function call(obj){{{s}}}"));
        for (side, graph) in [pair(&left, &right), pair(&right, &left)]
            .iter()
            .enumerate()
        {
            let plan = &graph["modules"]["a.js"]["plan"];
            assert_eq!(plan["rewrite"], rewrite, "{graph}");
            assert_eq!(plan["expanded_side"], side);
            assert_eq!(graph["boundaries"], 0);
        }
    }
}

#[test]
fn refusals_include_scope_and_scheduling_changes() {
    for (left, right) in [
        ("const x = f(x); return x;", "return f(x);"),
        ("const fn=obj.call;return fn();", "return obj.call();"),
        (
            "const base=make();return base.run(base);",
            "return make().run(base);",
        ),
        (
            "const b=make();return b.call(x,y);",
            "return make().call(y,x);",
        ),
        ("const b=make();return b.call();", "return make()?.call();"),
        ("if (ready) register();", "ready || register();"),
        (
            "if (ready) return install();",
            "return ready ? install() : null;",
        ),
        (
            "if (ready) return install(); step();",
            "return ready ? install() : void 0; step();",
        ),
        ("const cb = x=>{ return go(x) };", "const cb = x=>go(x+1);"),
        ("const cb = x=>{ go(x) };", "const cb = x=>go(x);"),
        ("const x = f(() => x); return x;", "return f(() => x);"),
        ("read(x);const x = f();return x;", "read(x);return f();"),
        ("const x = await f(); return x;", "return f();"),
        ("const x = f(); return x;", "return await f();"),
        ("const x = a.f(); return x;", "return (0,a.f)();"),
        ("const x = a.f(b(),c()); return x;", "return a.f(c(),b());"),
        ("if(t()) return a();return b();", "return t()?b():a();"),
        (
            "try{await a();}catch{}return true",
            "try{await a();return true}catch{}",
        ),
        (
            "try{}catch{log();}return false",
            "try{}catch{log();return false}",
        ),
        (
            "try{await a();}catch{return false}return true",
            "try{a();return true}catch{return false}",
        ),
        (
            "try{await a();}catch{return false}return true",
            "try{await a();return false}catch{return false}",
        ),
        (
            "try{await a();}catch{return false}return value",
            "try{await a();return value}catch{return false}",
        ),
        (
            "try{return a()}catch(e){log(e);}return false",
            "try{return a()}catch(x){log(e);return false}",
        ),
        (
            "try{return a()}catch{}finally{end()}return true",
            "try{return a()}catch{return true}finally{end()}",
        ),
        (
            "try{using x=open();}catch{return false}return true",
            "try{using x=open();return true}catch{return false}",
        ),
        (
            "try{return a()}catch{}return true",
            "try{return a()}catch{return\ntrue}",
        ),
        ("get(); return;", "set();"),
        ("get(); return false;", "get();"),
        ("return\nget();", "return get();"),
    ] {
        let [a, b] = [left, right].map(|s| format!("async function f(){{{s}}}"));
        assert_eq!(pair(&a, &b)["unresolved"], 1, "{left}");
    }
}

#[test]
fn relocation_excludes_writes_capture_and_observable_defaults() {
    for (pattern, body, accepted) in [
        ("{x = 0, ...r}", "return () => [x,r,arguments];", true),
        ("{x}", "x++;return x;", false),
        ("{x}", "({x}=other);return x;", false),
        ("{x}", "for(x of items){} return x;", false),
        ("{x}", "return () => input;", false),
        ("{x = hit()}", "return x;", false),
    ] {
        let left = format!("export function View({pattern}){{{body}}}");
        let right = format!("export function View(input){{const {pattern}=input;{body}}}");
        let report = pair(&left, &right);
        assert_eq!(report["unresolved"] == 0, accepted, "{report}");
    }
}

#[test]
fn moved_helper_must_be_private_stable_and_closed() {
    for (pre, body, post, ok) in [
        (
            "",
            "return a.run();",
            "export function g(a){return f(a)}",
            true,
        ),
        ("let state=0;", "return ++state;", "f();", false),
        ("", "return a.run();", "export {f as shared};", false),
        ("", "return a.run();", "register(f);", false),
        ("", "return a.run();", "f = x;", false),
        ("", "return a.run();", "f();", true),
    ] {
        let f = format!("function f(a){{{body}}}");
        let owner = format!("{pre}{f}{post}");
        let importer = format!("import {{f}} from './new.js';{pre}{post}");
        let helper = format!("export {f}");
        let report = check(
            &[("a.js", &owner)],
            &[("a.js", &importer), ("new.js", &helper)],
        );
        assert_eq!(report["unresolved"] == 0, ok, "{report}");
        let changed = format!("initialize();{helper}");
        assert_ne!(
            check(
                &[("a.js", &owner)],
                &[("a.js", &importer), ("new.js", &changed)]
            )["unresolved"],
            0
        );
    }
}

#[test]
fn json_requests_preserve_the_import_attribute_and_default_interface() {
    let import = "import data from 'lib/package.json' with {type:'json'}";
    assert_eq!(pair(import, import)["boundaries"], 0);
    let named = "import {version} from 'lib/package.json' with {type:'json'}";
    assert_eq!(pair(named, named)["boundaries"], 2);
    let changed = "import data from 'lib/package.json'";
    assert_eq!(pair(import, changed)["unresolved"], 1);
}

#[test]
fn linking_requires_unique_live_targets() {
    let entry = (
        "main.js",
        "import {read} from './bridge.js'; export function run(){return read()}",
    );
    let base = (
        "base.js",
        "export let f=()=>0; export function replace(next){f=next}",
    );
    let alias = ("bridge.js", "export {f as read} from './base.js'");
    let valid = [entry, base, alias];
    assert_eq!(check(&valid, &valid)["boundaries"], 0);
    for text in [
        "export * from './base.js'",
        "export {missing as read} from './base.js'",
        "export {read} from './bridge.js'",
        "export * from './a.js'; export * from './b.js'",
    ] {
        let invalid = [
            entry,
            base,
            ("bridge.js", text),
            ("a.js", "export const read = 1"),
            ("b.js", "export const read = 2"),
        ];
        let result = check(&invalid, &invalid);
        assert_eq!(
            result["trees"][0]["main.js"]["unresolved_bindings"],
            json!([["./bridge.js", "read"]])
        );
    }
}

#[test]
fn graph_accounts_for_cycles_reexports_and_order() {
    let a = (
        "a.js",
        "export * from './b.js';export function load(){return import('./b.js')}",
    );
    let b = ("b.js", "import './a.js';import 'lib'; export let value=1;");
    let graph = check(&[a, b], &[a, b]);
    assert_eq!(graph["unresolved"], 0);
    assert_eq!(graph["boundaries"], 0);
    assert_eq!(graph["trees"][0]["a.js"]["requests"][1]["target"], "b.js");
    let changed = ("b.js", "import 'lib';import './a.js'; export let value=1;");
    assert_eq!(check(&[a, b], &[a, changed])["unresolved"], 1);
    assert_eq!(check(&[a, b], &[a])["boundaries"], 1);
    for src in [
        "import(x)",
        "import.meta.url",
        "import './missing.js'",
        "eval('1')",
        "import './x.js' with {type:'json'}",
    ] {
        assert_eq!(pair(src, src)["boundaries"], 2, "{src}");
    }
}
const CONSUMER: &str = "async function observe(p,ok,fail){let v;try{v=await p}catch(e){if(!fail)throw e;fail(e);return;}await ok(v)}";
const DUAL: &str = "async function observe(task,done,error){let value;try{value=await task}catch(reason){if(error){error(reason);return;}throw reason;}await done(value)}";

#[test]
fn shared_consumers_need_every_inbound_reference() {
    let old = format!("{CONSUMER} export function send(a,b){{return observe(a,b)}}");
    let other = format!("{DUAL} export function send(a,b){{return observe(a,b)}}");
    let new = "import {observe} from './ops.js'; export function send(a,b){return observe(a,b)}";
    let helper = format!("export {DUAL}");
    let source = [("left.js", old.as_str()), ("right.js", other.as_str())];
    let candidate = [
        ("left.js", new),
        ("right.js", new),
        ("ops.js", helper.as_str()),
    ];
    let graph = check(&source, &candidate);
    assert_eq!(graph["unresolved"], 0, "{graph}");
    assert_eq!(
        graph["modules"]["ops.js"]["owners"],
        json!(["left.js", "right.js"])
    );
    assert_eq!(graph["modules"]["left.js"]["leaf"]["continuation"], true);
    for bad in [
        "import './ops.js';",
        "export * from './ops.js';",
        "import('./ops.js');",
    ] {
        let mut changed = candidate;
        changed[1].1 = bad;
        let refused = check(&source, &changed);
        assert_eq!(refused["unresolved"], 3, "{refused}");
    }
}

#[test]
fn identity_sensitive_helpers_cannot_be_shared() {
    for f in [
        "function f(){return tag`x`}",
        "function* f(){yield 1}",
        "function f(){return ()=>f}",
    ] {
        let old = format!("{f} export function run(){{return f()}}");
        let new = "import {f} from './new.js'; export function run(){return f()}";
        let helper = format!("export {f}");
        assert_eq!(
            check(
                &[("a.js", &old), ("b.js", &old)],
                &[("a.js", new), ("b.js", new), ("new.js", &helper)]
            )["unresolved"],
            3
        );
    }
}

#[test]
fn rejection_scope_and_both_await_boundaries_are_observable() {
    let old = format!("export {CONSUMER}");
    let new = format!("export {DUAL}");
    assert_eq!(
        pair(&old, &new)["modules"]["a.js"]["rule"],
        "await_consumer"
    );
    for other in [
        new.replace("await task", "task"),
        new.replace("await done", "return done"),
        new.replace("error(reason);", "await error(reason);"),
        new.replace("throw reason", "throw task"),
        new.replace("catch(reason)", "catch(error)"),
        new.replace("if(error)", "if(!error)"),
        new.replace("done(value)", "done(task)"),
        new.replace("try{", "try{effect();"),
        new.replace("observe", "newName"),
    ] {
        assert_eq!(pair(&old, &other)["unresolved"], 1, "{other}");
    }
}

#[test]
fn direct_witness_needs_resolved_non_async_forwarding() {
    let old = "export function run(p,cb){return p.then(cb)}";
    let new =
        "import {observe as send} from './lib.js'; export function run(p,cb){return send(p,cb)}";
    let lib = format!("export {CONSUMER}");
    let analyze = |a: &str, b: &str| {
        check(&[("a.js",a)],&[("a.js",b),("lib.js",&lib)])["consumption"]["sites"][0]["direct_export"].clone()
    };
    assert_eq!(analyze(old, new), "run");
    assert!(analyze(old, &new.replace("send(p,cb)", "send(cb,p)")).is_null());
    assert!(analyze(&old.replace("function", "async function"), new).is_null());
    assert!(analyze(old, &new.replace("(p,cb){", "(p,send){")).is_null());
    assert!(analyze(old, &new.replace("{return", "{hit();return")).is_null());
}
#[test]
fn preserve_owner_directives_and_require_unambiguous_pending_operands() {
    let old = format!("'use client'; {CONSUMER} export function send(p,f){{return observe(p,f)}}");
    let new = "'use client'; import {observe} from './lib.js'; export function send(p,f){return observe(p,f)}";
    let lib = format!("export {CONSUMER}");
    let compare = |a: &str, b: &str| check(&[("a.js", a)], &[("a.js", b), ("lib.js", &lib)]);
    assert_eq!(compare(&old, new)["unresolved"], 0);
    assert_eq!(
        compare(&old, &new.replace("client", "server"))["unresolved"],
        2
    );
    let a = "p.then(function save(){});q.then(function save(){});";
    let b = "import {observe} from './lib.js';observe(p,function save(){});observe(q,function save(){});";
    let paired = compare(a, b);
    let records = paired["consumption"]["sites"].as_array().unwrap();
    assert_eq!(records.len(), 2);
    assert!(
        records
            .iter()
            .all(|s| s["original"].is_array() && s["direct_export"].is_null())
    );
    for ambiguous in [
        compare(&a.replace("q.", "p."), b),
        compare(a, &b.replace("(q,", "(p,")),
    ] {
        assert!(
            ambiguous["consumption"]["sites"]
                .as_array()
                .unwrap()
                .iter()
                .all(|s| s["original"].is_null())
        );
    }
    assert_eq!(
        pair("async function* g(){return;}", "async function* g(){}")["unresolved"],
        1
    );
}
#[test]
fn reaction_pairs_follow_producers_handlers_and_cleanup_bindings() {
    let provider = ("load.js", "export async function load(x){return x}");
    let old = "import {load as start} from './load.js';export function install(write){let live=true; start(1).then(function show(x){if(!live)return undefined;write(x);return undefined;}).catch(function fail(){if(live)write(null);});return function stop(){live=false;}}";
    let new = "import {load as start} from './load.js';import {observe} from './consumer.js';export function install(write){let live=true; observe(start(1),function show(x){if(!live)return;write(x);}).catch(function fail(){if(live)write(null);});return function stop(){live=false;}}";
    let consumer = format!("export {CONSUMER}");
    let analyze = |before: &str, after: &str, load: &str| {
        let graph = check(
            &[("caller.js", before), provider],
            &[
                ("caller.js", after),
                ("load.js", load),
                ("consumer.js", &consumer),
            ],
        );
        assert_ne!(graph["unresolved"], 0);
        graph["consumption"]["sites"][0]["reactions"].clone()
    };
    let pair = analyze(old, new, provider.1);
    assert_eq!(pair["conditional_rule"], "discard_after_catch", "{pair}");
    for observation in pair["observations"].as_array().unwrap() {
        assert_eq!(observation["producer"]["path"], "load.js");
        assert_eq!(observation["result_use"], "catch_discarded");
        let callbacks = observation["callbacks"].as_array().unwrap();
        assert_eq!(callbacks.len(), 2);
        for callback in callbacks {
            assert!(callback["cancellation"]["cleanup"].is_array());
            assert_eq!(callback["normal_undefined"], true);
        }
    }
    for mutation in [
        new.replace("write(null)", "write(0)"),
        new.replace("write(x);", "write(x);return x;"),
        new.replace("if(!live)", "if(live)"),
        new.replace("function show(x)", "async function show(x)"),
        new.replace("observe(start", "return observe(start"),
        new.replace("write(x);", "write(x);return undefined;")
            .replace("install(write)", "install(write,undefined)"),
    ] {
        let trace = analyze(old, &mutation, provider.1);
        assert!(trace["conditional_rule"].is_null(), "{mutation} {trace}");
    }
    let changed = analyze(old, new, "export function load(x){return x}");
    assert!(changed["conditional_rule"].is_null());
    assert!(changed["observations"][1]["producer"].is_null());
    for mutation in [
        new.replace("stop()", "stop(live)"),
        new.replace("live=false;", "live=true;"),
        new.replace("write(x);", "write(x);live=false;"),
        new.replace("show(x)", "show(live)"),
    ] {
        let observed = analyze(old, &mutation, provider.1);
        assert!(
            observed["observations"][1]["callbacks"][0]["cancellation"].is_null(),
            "{mutation}"
        );
    }
}

fn reactions(old: &str, new: &str, provider: &str, helper: &str) -> Value {
    let base = "export async function load(x){return x}";
    let pair = [
        files(&[("app.js", old), ("p.js", base)]),
        files(&[("app.js", new), ("p.js", provider), ("h.js", helper)]),
    ];
    json!(
        parity_core::application_graph_with_intrinsic_promises(
            [&pair[0], &pair[1]],
            &BTreeMap::new(),
            parity_core::ApplicationHost::default()
        )
        .unwrap()
    )
}

#[test]
fn prove_only_discarded_intrinsic_reactions_in_paired_contexts() {
    let prefix = "import {load} from './p.js';";
    let extra = "import {observe as send} from './h.js';";
    let handler = "function show(x){if(live)write(x);return undefined;}";
    let catch = ".catch(function fail(e){if(live)write(e);})";
    let tail = "return function stop(){live=false;}}";
    let a = format!(
        "{prefix}export function setup({{write}}){{let live=true;load(1).then({handler}){catch};{tail}"
    );
    let b = format!(
        "{prefix}{extra}export function setup({{write,}}){{let live=true;send(load(1),{}){catch};{tail}",
        handler.replace("return undefined;", "")
    );
    let producer = "export async function load(x){return x}";
    let helper = format!("export {CONSUMER}");
    let analyze = |x: &str, y: &str| reactions(x, y, producer, &helper);
    let graph = analyze(&a, &b);
    assert_eq!(graph["unresolved"], 0, "{graph}");
    assert_eq!(graph["modules"]["app.js"]["rule"], "discarded_reactions");
    assert_eq!(
        graph["modules"]["app.js"]["plan"]["registrations"][0]["producer"],
        "p.js"
    );
    assert_eq!(graph["modules"]["h.js"]["owner"], "app.js");
    assert_ne!(
        check(
            &[("app.js", &a), ("p.js", producer)],
            &[("app.js", &b), ("p.js", producer), ("h.js", &helper)]
        )["unresolved"],
        0
    );
    for bad in [
        b.replace("live=true", "live=false"),
        b.replace("live=false", "live=true"),
        b.replace("write(e)", "write(x)"),
        b.replace("write(x);", "return write(x);"),
        b.replace("write(x);", "write(x);return 0;"),
        b.replace("write(x);", "try{write(x)}finally{return x;}"),
        b.replace("write(x);", "write(x);throw 1;"),
        b.replace("show(x)", "show(live)"),
        b.replace("function show", "async function show"),
        b.replace("load(1)", "load(2)"),
        b.replace("send(load", "return send(load"),
        b.replace("send(load", "send?.(load"),
        b.replace("let live", "let x=send; let live"),
        b.replace("let live", "let send=alias;let live"),
        b.replace("if(live)", "if(!live)"),
        b.replace("write,", "write,undefined,"),
        b.replace("write,", "write:other,"),
        b.replace("load}", "load as other}"),
        format!("{b} export {{send}};"),
    ] {
        assert_ne!(analyze(&a, &bad)["unresolved"], 0, "{bad}");
    }
    for bad in [
        "export async function* load(x){return x}",
        "export function load(x){return x}",
        "export async function load(x){return x+1}",
        "export async function load(x){return x} load=other;",
    ] {
        assert_ne!(reactions(&a, &b, bad, &helper)["unresolved"], 0, "{bad}");
    }
    for bad in [
        helper.replace("await ok", "return ok"),
        helper.replace("try{", "try{effect();"),
        format!("{helper}observe=other;"),
    ] {
        assert_ne!(reactions(&a, &b, producer, &bad)["unresolved"], 0);
    }
    for (left, right) in [
        ("let live", "send();let live"),
        ("let live", "const foo=()=>send;let live"),
        ("let live", "const captured=eval('send');let live"),
        ("let live", "const load=()=>({then(){}});let live"),
        ("let live", "const undefined=7;let live"),
        ("let live", "const load=async function*(){};let live"),
    ] {
        assert_ne!(
            analyze(&a.replace(left, right), &b.replace(left, right))["unresolved"],
            0,
            "{right}"
        );
    }
}

#[test]
fn discard_requires_a_real_statement_and_preserves_registration_order() {
    let producer = "export async function load(x){return x}";
    let helper = format!("export {CONSUMER}");
    let pair = |x: &str, y: &str| {
        reactions(
            &format!("{producer} export function run(){{{x}}}"),
            &format!("import {{observe}} from './h.js';{producer} export function run(){{{y}}}"),
            producer,
            &helper,
        )
    };
    let a = "load(1).then(function a(x){write(x);},function b(e){fail(e);})";
    let b = "observe(load(1),function a(x){write(x);},function b(e){fail(e);})";
    for prefix in ["", "void "] {
        let left = format!("{prefix}{a};{prefix}{};", a.replace('1', "2"));
        let right = format!("{prefix}{b};{prefix}{};", b.replace('1', "2"));
        assert_eq!(pair(&left, &right)["unresolved"], 0);
        assert_ne!(
            pair(
                &left,
                &format!("{prefix}{};{prefix}{b};", b.replace('1', "2"))
            )["unresolved"],
            0
        );
    }
    for prefix in [
        "return ",
        "const v=",
        "return ()=>",
        "const f=async()=>",
        "return async()=>",
    ] {
        assert_ne!(
            pair(&format!("{prefix}{a};"), &format!("{prefix}{b};"))["unresolved"],
            0
        );
    }
}

#[test]
fn classify_changed_syntax_without_assigning_a_verdict() {
    let first = r#"import {jsx as build} from "react/jsx-runtime";
        export async function run(xs){for (const x of xs) build('p',{children:/x/.test(x)})}"#;
    let second = first
        .replace("for (", "for await (")
        .replace("/x/.", "/x/u.")
        .replace("'p'", "'i'");
    for result in [pair(first, &second), pair(&second, first)] {
        let row = &result["patterns"]["a.js"];
        assert_eq!(
            row["kinds"],
            json!(["regexp_flags", "jsx_factory", "async_iteration"])
        );
        assert_eq!(row["exports"][0]["name"], "run");
        assert_eq!(result["unresolved"], 1);
    }
    let fake = r#"import {jsx} from "react/jsx-runtime";
        export function run(jsx){return jsx("/x/")}"#;
    let graph = pair(fake, &fake.replace("/x/", "/x/u"));
    assert_eq!(graph["patterns"], json!({}));
    assert_eq!(graph["unresolved"], 1);
}

#[test]
fn discard_only_non_escaping_ordinary_results() {
    let private = "function visit(x){\nif (!x) return;\nmark(x);\n}\n";
    let with_result = private
        .replace("return;", "return x;")
        .replace("mark(x);", "mark(x);\nreturn x;");
    for (calls, accepted) in [
        ("export function go(x){visit(x);}", true),
        ("export function go(x){return visit(x);}", false),
        ("export const forward = x=>visit(x);", false),
        ("visit(1);export default visit;", false),
        ("visit(1);export {visit as api};", false),
        ("visit(1);let f=()=>visit;export {f};", false),
        ("visit(1);new visit(2);", false),
        ("export async function go(){await visit(1);}", false),
        ("visit(1);eval('visit(2)')", false),
    ] {
        let [a, b] = [private, with_result.as_str()].map(|s| format!("{s}{calls}"));
        for result in [pair(&a, &b), pair(&b, &a)] {
            assert_eq!(
                result["modules"]["a.js"]["rule"] == "discarded_returns",
                accepted,
                "{calls}"
            );
            assert_eq!(result["unresolved"] == 0, accepted, "{calls}");
        }
    }
    let body = "export function go(x){visit(x);}";
    for keyword in ["async function", "function*"] {
        let [a, b] = [private, with_result.as_str()].map(|s| s.replace("function", keyword) + body);
        assert_eq!(pair(&a, &b)["unresolved"], 1);
    }
}
