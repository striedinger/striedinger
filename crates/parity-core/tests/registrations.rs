use parity_core::{AsyncLibrary, ProjectFile, continuations};
use serde_json::{Value, json};

const HELPER: &str = "export async function settle(p, ok, fail) { let v; try { v = await p; } catch (e) { if (!fail) throw e; fail(e); return; } await ok(v); }";
const LOADER: &str = "export function load(){return import('./panel')}";
const ASYNC: &str = "export async function load(){return work()}";
const LEFT: &str = "import {load as request} from './loader';function prepare(ready){if(ready)return;request().then(function done(x){show(x);return undefined;},function failed(e){oops(e);return;});}";
const RIGHT: &str = "import {load as request} from './loader';import {settle as use} from './helper';function prepare(ready){if(ready)return;void use(request(),function done(x){show(x);},function failed(e){oops(e);});}";

fn inspect(texts: [&str; 2], providers: [&str; 2], helper: &str, panel: bool) -> Value {
    let mut libs = providers.map(|provider| {
        let files = [
            ("loader.js", provider),
            ("helper.js", helper),
            ("panel.js", "export const item=1;"),
        ]
        .into_iter()
        .filter(|(path, _)| panel || *path != "panel.js")
        .map(|(path, text)| {
            (
                path.to_owned(),
                ProjectFile {
                    path,
                    text: Some(text),
                },
            )
        })
        .collect();
        AsyncLibrary::new(files)
    });
    let sites = continuations("caller.js", texts, &mut libs).unwrap();
    sites
        .iter()
        .find_map(|site| site.registration.as_ref().map(|path| json!(path)))
        .unwrap_or_default()
}

#[test]
fn identifies_both_producer_kinds_and_verifies_actual_callback_exits() {
    for source in [ASYNC, LOADER] {
        let item = inspect([LEFT, RIGHT], [source; 2], HELPER, true);
        assert_eq!(item["owner"], "prepare");
        assert_eq!(item["helper"]["path"], "helper.js");
        let sides = &item["sides"];
        assert_eq!(
            sides[0]["tails"],
            json!(["return_undefined", "bare_return"])
        );
        assert_eq!(sides[1]["tails"], json!(["fallthrough", "fallthrough"]));
        for i in 0..2 {
            assert_eq!(sides[i]["producer"]["path"], "loader.js");
            assert_eq!(
                sides[i]["dynamic_target"],
                if source == LOADER {
                    json!("panel.js")
                } else {
                    Value::Null
                }
            );
        }
    }
}

#[test]
fn local_async_producer_requires_the_same_declaration_and_no_writes() {
    let sources = [LEFT, RIGHT].map(|s| {
        s.replace(
            "import {load as request} from './loader';",
            "async function request(){return work()}",
        )
    });
    let check = |candidate: &str| inspect([&sources[0], candidate], [LOADER; 2], HELPER, true);
    assert_eq!(
        check(&sources[1])["sides"][1]["producer"]["path"],
        "caller.js"
    );
    for bad in [
        sources[1].replace("work()", "other()"),
        sources[1].replace("async function", "function"),
        format!("{}request=other;", sources[1]),
    ] {
        assert!(check(&bad).is_null());
    }
}

#[test]
fn rejects_changed_guard_effects_arguments_and_observers() {
    for (from, to) in [
        ("if(ready)", "if(!ready)"),
        ("show(x)", "show(y)"),
        ("oops(e)", "noop(e)"),
        ("request()", "request(1)"),
        ("void use", "return use"),
        ("void use", "void (saved = use"),
        (";void use", ";if(ready)void use"),
        ("});}", "}).catch(report);}"),
        ("});}", "});next();}"),
        ("settle as use", "wrong as use"),
        ("prepare(ready)", "prepare(ready,request)"),
    ] {
        let mut bad = RIGHT.replace(from, to);
        if to == "void (saved = use" {
            bad = bad.replace("});}", "}));}");
        }
        assert_ne!(bad, RIGHT);
        assert!(
            inspect([LEFT, &bad], [ASYNC; 2], HELPER, true).is_null(),
            "{bad}"
        );
    }
}

#[test]
fn declines_unknown_or_ambiguous_resolution_and_modified_settlement() {
    for source in [
        "export function load(){return thenable}",
        "export function load(){return import(name)}",
        "export function load(){return import('./panel').then(other)}",
        "export function load(){return import('./panel',{with:{type:'json'}})}",
        "export async function* load(){yield 1}",
        "export function load(){return import('./panel')}load=other;",
        "export function load(){return import('./panel')} init();",
    ] {
        assert!(
            inspect([LEFT, RIGHT], [source; 2], HELPER, true).is_null(),
            "{source}"
        );
    }
    assert!(inspect([LEFT, RIGHT], [LOADER; 2], HELPER, false).is_null());
    for bad in [
        HELPER.replace("await ok", "void ok"),
        HELPER.replace("fail(e)", "ok(e)"),
        HELPER.replace("v = await", "v ="),
        HELPER.replace("catch (e)", "catch (fail)"),
        HELPER.replace("fail(e)", "fail()"),
        HELPER.replace("if (!fail)", "if (fail)"),
    ] {
        assert!(
            inspect([LEFT, RIGHT], [ASYNC; 2], &bad, true).is_null(),
            "{bad}"
        );
    }
}

#[test]
fn equal_callbacks_cannot_leak_a_thenable_or_shadow_undefined() {
    for body in [
        "return x;",
        "return promise;",
        "if(x)return x;",
        "const undefined=x;return undefined;",
        "return get();",
        "return ()=>x;",
        "return awaitable;",
    ] {
        let a = LEFT.replace("show(x);return undefined;", body);
        let b = RIGHT.replace("show(x);", body);
        assert!(
            inspect([&a, &b], [ASYNC; 2], HELPER, true).is_null(),
            "{body}"
        );
    }
    let [a, b] = [LEFT, RIGHT].map(|s| s.replace("show(x);", "if(!x)throw error;"));
    assert!(!inspect([&a, &b], [ASYNC; 2], HELPER, true).is_null());
}
