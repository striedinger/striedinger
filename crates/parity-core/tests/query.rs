use parity_core::{ProjectFile, query_projections};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const ARRAY: &str = "export function pick(v) { return Array.isArray(v) ? v[0] : v; }";
const STRING: &str = r#"export function pick(v) { return typeof v === "string" ? v : v?.[0]; }"#;
const PAGE: &str = r#"import {pick as p} from './query';
import {norm} from './other';
export function page(q) { return norm(p(q["x"]),p(q["y"])); }"#;
const DEP: &str = "export function norm(a,b){return a??b;}";

fn files<'a>(helper: &'a str, page: &'a str, dep: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("query.js", helper), ("page.js", page), ("other.js", dep)]
        .into_iter()
        .map(|(path, text)| {
            (
                path.to_owned(),
                ProjectFile {
                    path,
                    text: Some(text),
                },
            )
        })
        .collect()
}

fn compare(a: &str, b: &str) -> Value {
    serde_json::to_value(query_projections([
        &files(ARRAY, a, DEP),
        &files(STRING, b, DEP),
    ]))
    .unwrap()
}

fn blocked(report: &Value) -> bool {
    report["providers"][0]["consumers"] == json!([])
}

#[test]
fn projection_and_witness_reverse_with_the_modules() {
    let a = files(ARRAY, PAGE, DEP);
    let b = files(STRING, PAGE, DEP);
    for (side, pair) in [[&a, &b], [&b, &a]].into_iter().enumerate() {
        let r = serde_json::to_value(query_projections(pair)).unwrap();
        let p = &r["providers"][0];
        assert_eq!(p["array_side"], side);
        assert_eq!(p["null_witness"]["returns"][side], "null");
        assert_eq!(p["null_witness"]["returns"][1 - side], "undefined");
        let client = &p["consumers"][0]["sides"][0];
        assert_eq!(client["export"], "page");
        assert_eq!(client["calls"][0]["key"], "x");
        assert_eq!(client["calls"][1]["key"], "y");
        assert_eq!(
            client["dependencies"]["other.js"],
            parity_core::sha256(DEP.as_bytes())
        );
    }
}

#[test]
fn proof_requires_the_exact_projections() {
    for changed in [
        STRING.replace("?.", ""),
        STRING.replace("[0]", "[1]"),
        STRING.replace("===", "!=="),
        STRING.replace("string", "object"),
        STRING.replace("pick", "renamed"),
        STRING.replace("function", "async function"),
        STRING.replace("function", "function*"),
        STRING.replace("pick(v)", "pick(v=1)"),
        STRING.replace("return", "observe(v); return"),
        format!("{STRING} export const extra=1;"),
    ] {
        assert!(
            query_projections([&files(ARRAY, PAGE, DEP), &files(&changed, PAGE, DEP)]).is_none(),
            "{changed}"
        );
    }
    for changed in [
        ARRAY.replace('v', "Array"),
        ARRAY.replace("isArray", "isView"),
        ARRAY.replace("pick", "Array"),
        format!("const Array = globalThis; {ARRAY}"),
    ] {
        assert!(
            query_projections([&files(&changed, PAGE, DEP), &files(STRING, PAGE, DEP)]).is_none(),
            "{changed}"
        );
    }
}

#[test]
fn consumer_requires_direct_reads_and_a_closed_import_set() {
    for replacement in [
        "p(q)",
        "p(q[key])",
        "p(q['then'])",
        "p(q['toString'])",
        "p(q['__proto__'])",
        "p(q.x)",
        "p(q['x'],1)",
        "p?.(q['x'])",
        "p(q['x']||null)",
        "p(other['x'])",
        "p.call(null,q['x'])",
        "p(q?.['x'])",
        "(()=>p(q['x']))()",
        "p((q=other)['x'])",
        "eval('p(null)')",
        "p(arguments[0]['x'])",
        "p(q['x']),leak(p)",
        "p(q['x']),escape(q)",
        "p(q['x']),import('./query')",
    ] {
        let changed = PAGE.replace(r#"p(q["x"])"#, replacement);
        assert!(blocked(&compare(&changed, &changed)), "{replacement}");
    }
    for other in [
        PAGE.replace("./other", "pkg"),
        PAGE.replace("./query", "./missing"),
        PAGE.replace("function page", "async function page"),
        format!("{PAGE} export {{p}};"),
    ] {
        assert!(blocked(&compare(&other, &other)));
    }
    for dep in [
        "export const norm=0;",
        "import './secret'; export function norm(){}",
    ] {
        let a = files(ARRAY, PAGE, DEP);
        let b = files(STRING, PAGE, dep);
        assert!(blocked(
            &serde_json::to_value(query_projections([&a, &b])).unwrap()
        ));
    }
    let mut b = files(STRING, PAGE, DEP);
    b.insert(
        "query/index.js".into(),
        ProjectFile {
            path: "query/index.js",
            text: Some(STRING),
        },
    );
    assert!(blocked(
        &serde_json::to_value(query_projections([&files(ARRAY, PAGE, DEP), &b])).unwrap()
    ));
}

#[test]
fn only_approved_changes_may_accompany_the_import() {
    assert!(blocked(&compare(PAGE, &PAGE.replace("\"x\"", "\"z\""))));
    let a = PAGE.replace("return norm", r#"const flag = /\s/.test(" "); return norm"#);
    let b = a.replace("/.test", "/u.test");
    let r = compare(&a, &b);
    assert_eq!(
        r["providers"][0]["consumers"][0]["regexp_sites"][0]["method"],
        "test"
    );
    assert!(blocked(&compare(&a, &b.replace(r"\s", r"\w"))));
    assert!(blocked(&compare(
        &a,
        &b.replace("return norm", "throw norm")
    )));
}

#[test]
fn consumer_budget_cannot_return_a_partial_call_list() {
    for n in [32, 33] {
        let p = PAGE.replace(r#"p(q["x"]),p(q["y"])"#, &vec!["p(q['a'])"; n].join(","));
        assert_eq!(blocked(&compare(&p, &p)), n > 32);
    }
}
