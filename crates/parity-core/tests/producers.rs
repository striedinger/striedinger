use parity_core::{AsyncLibrary, ProjectFile, continuations};
use serde_json::{Value, json};

const HELPER: &str = "export async function settle(p, ok, fail) { let v; try { v = await p; } catch (e) { if (!fail) throw e; fail(e); return; } await ok(v); }";

fn inspect(pair: [&str; 2], guard: &str) -> (Value, Value) {
    let mut libraries = pair.map(|text| {
        AsyncLibrary::new(
            ["api.js", "helper.js"]
                .into_iter()
                .zip([text, HELPER])
                .map(|(path, text)| {
                    (
                        path.to_owned(),
                        ProjectFile {
                            path,
                            text: Some(text),
                        },
                    )
                })
                .collect(),
        )
    });
    let handler = format!("function done(x){{{guard}}}");
    let left = format!("import {{ run }} from './api.js';run(input).then({handler});");
    let right = format!(
        "import {{ run }} from './api.js';import {{settle}} from './helper.js';settle(run(input),{handler});"
    );
    let sites = continuations("caller.js", [&left, &right], &mut libraries).unwrap();
    let [site] = sites.as_slice() else {
        panic!("expected one match")
    };
    (
        json!(site.probe(&libraries).unwrap()),
        json!(site.fulfillment_guards),
    )
}

fn clipboard(body: &str) -> Value {
    let old = "export async function run(x){const api=navigator.clipboard;return false}";
    let new = format!("export async function run(x){{{body}}}");
    inspect([old, &new], "if(x)show();").0
}

#[test]
fn abrupt_completion_and_unsupported_paths_do_not_mix() {
    let report = clipboard(
        "try { const api=navigator.clipboard; if(!api) return false; await api.writeText(x); return true; } catch { return false; } finally {document.execCommand('copy');}",
    );
    let cases = report["cases"].as_array().unwrap();
    assert_eq!(cases.len(), 3);
    assert_eq!(
        cases[0]["candidate"],
        json!({"events":["copy"],"result":false})
    );
    assert_eq!(
        cases[1]["candidate"],
        json!({"events":["write_text","copy"],"result":true})
    );
    assert_eq!(
        cases[2]["candidate"],
        json!({"events":["write_text","copy"],"result":false})
    );
    let override_result = clipboard("try {return false;} finally {return true;}");
    assert_eq!(override_result["cases"][0]["candidate"]["result"], true);
    let partial = clipboard("if(navigator.clipboard) return unknown(); return true;");
    assert_eq!(partial["cases"].as_array().unwrap().len(), 1);
    assert_eq!(partial["cases"][0]["scenario"], "missing");
    assert_eq!(
        partial["unsupported_scenarios"],
        json!(["success", "rejected"])
    );
    for body in [
        "try { unknown(); } catch { return true; } return true;",
        "try { unknown(); } finally { return true; }",
        "const navigator=x;return !navigator.clipboard;",
        "const document=x;return document.execCommand('copy');",
        "const api=navigator.clipboard; api.writeText(x);return true;",
        "const api=navigator.clipboard; await api.writeText('changed'); return true;",
        "return !navigator.constructor;",
        "return !navigator['clipboard'];",
        "const el=document.createElement('textarea');el.value=x;return !el.value;",
        "const el=document.createElement('textarea');el.style.position='fixed';return !!el.style.position;",
        "return eval('true');",
        "return x;",
    ] {
        assert!(clipboard(body).is_null(), "{body}");
    }
    assert!(clipboard(&format!("{}return true;", "true;".repeat(514))).is_null());
    assert!(clipboard(&format!("return {}true;", "!".repeat(35))).is_null());
}

#[test]
fn source_guards_require_stable_parameters_and_no_alias_assumption() {
    let a = "export async function run(x){return !!navigator.clipboard}";
    let b = "export async function run(x){return false}";
    let (row, spans) = inspect([a, b], "if(x) confirm();");
    assert_eq!(row["cases"][0]["different"], false);
    assert_eq!(row["cases"][1]["different"], true);
    assert!(spans[0].is_array() && spans[1].is_array());
    for guard in [
        "if(y)confirm();",
        "if(!x)confirm();",
        "if(x){x=1}",
        "if(x.value)confirm();",
        "{if(x)confirm();}",
    ] {
        assert_eq!(inspect([a, b], guard).1, json!([null, null]));
    }
    assert!(inspect([a, a], "").0.is_null());
    for module in [
        format!("init();{a}"),
        format!("import './other.js';{a}"),
        a.replace("run(x)", "run(x='s')"),
        a.replace("run(x)", "run(x,y)"),
    ] {
        assert!(inspect([&module, b], "").0.is_null());
    }
}

#[test]
fn iteration_hints_require_corresponding_bodies_and_resolved_abort_parameters() {
    let a = "export async function run(items, signal){for(let i=0;i<1;i++){signal.throwIfAborted();await work(i);}}";
    let b = "export async function run(items, signal){for await(const i of items){signal.throwIfAborted();await work(i);}}";
    let report = inspect([a, b], "").0;
    assert_eq!(report["abort_parameter"], 1);
    assert_eq!(report["original_loop"], "for");
    let synchronous = b.replace("for await", "for");
    let other = inspect([&synchronous, b], "").0;
    assert_eq!(other["original_loop"], "for_of");
    assert_eq!(other["abort_parameter"], 1);
    assert!(inspect([&b.replace("items)", "list)"), b], "").0.is_null());
    for (i, text) in [a, b].into_iter().enumerate() {
        let span = &report["abort_calls"][i];
        let start = usize::try_from(span[0].as_u64().unwrap()).unwrap();
        let end = usize::try_from(span[1].as_u64().unwrap()).unwrap();
        assert_eq!(&text[start..end], "signal.throwIfAborted()");
    }
    for other in [
        b.replace("for await", "for"),
        b.replace("work(i)", "work(0)"),
        b.replace("for await", "notify();for await"),
    ] {
        assert!(inspect([a, &other], "").0.is_null());
    }
    for other in [
        b.replace("items, signal", "items, value"),
        b.replace("items, signal", "signal, items"),
        b.replace("const i", "const signal"),
    ] {
        let row = inspect([a, &other], "").0;
        assert_eq!(row["kind"], "iteration");
        assert!(row["abort_parameter"].is_null() && row["abort_calls"].is_null());
    }
}
