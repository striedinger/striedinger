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

const LOADER: &str = r"import {jsx as h} from 'react/jsx-runtime';
import {page as state} from './page';
import {Card} from './card';
import {get} from './service';
export async function load({query:q, locale}) {
    const value = state(await q);
    const data = await get(value);
    return h(Card, {locale, data});
}";
const SERVICE: &str = "export function get(s){return s?.replace(/X$/,'')}";
const UPDATED: &str = "export function get(s){return s?.replace(/X$/u,'')}";

fn loaders(a: &str, b: &str, service: &str) -> Value {
    let mut pair = [files(ARRAY, PAGE, DEP), files(STRING, PAGE, DEP)];
    add_loader(&mut pair[0], a, SERVICE);
    add_loader(&mut pair[1], b, service);
    let (_, matched) = parity_core::query_analysis(pair.each_ref()).unwrap();
    json!(matched)
}

fn add_loader<'a>(fs: &mut BTreeMap<String, ProjectFile<'a>>, loader: &'a str, api: &'a str) {
    for (path, text) in [
        ("loader.js", loader),
        ("card.js", "export function Card(){}"),
        ("service.js", api),
    ] {
        fs.insert(
            path.to_owned(),
            ProjectFile {
                path,
                text: Some(text),
            },
        );
    }
}

#[test]
fn loader_links_the_awaited_query_slot_and_all_direct_imports() {
    let report = loaders(LOADER, LOADER, UPDATED);
    let row = &report["matches"][0];
    assert_eq!(row["query_prop"], "query");
    assert_eq!(row["client"], "page.js");
    assert_eq!(row["props"], json!(["data", "locale"]));
    assert_eq!(row["component"], "Card");
    let deps = &row["dependencies"];
    assert_eq!(deps[0]["export"], "Card");
    assert_eq!(deps[1]["regexp_sites"][0]["method"], "replace");
    assert_eq!(
        deps[1]["emitted_sha256"][1],
        parity_core::sha256(UPDATED.as_bytes())
    );
}

#[test]
fn a_common_loader_must_isolate_the_query_and_client() {
    for mutation in [
        LOADER.replace("query:q", "query:q=null"),
        LOADER.replace("query:q", "['query']:q"),
        LOADER.replace("query:q", "query:q,query:other"),
        LOADER.replace("query:q", "query:q,...rest"),
        LOADER.replace("await q", "await other"),
        LOADER.replace("await q", "(await q)??{}"),
        LOADER.replace("await q", "await q,0"),
        LOADER.replace("state(await", "state?.(await"),
        LOADER.replace("state(await", "state.call(null,await"),
        LOADER.replace("get(value)", "get(q)"),
        LOADER.replace("get(value)", "get(state)"),
        LOADER.replace("get(value)", "get(arguments)"),
        LOADER.replace("get(value)", "get(load)"),
        LOADER.replace("get(value)", "get(eval('state'))"),
        LOADER.replace("get(value)", "get(import('./query'))"),
        LOADER.replace("get(value)", "get(this)"),
        LOADER.replace("locale})", "state})"),
        LOADER.replace("page as", "other as"),
        LOADER.replace("./card", "./absent"),
        LOADER.replace("react/jsx-runtime", "custom"),
        LOADER.replace("locale, data", "...data"),
        format!("{LOADER} export {{state}}"),
        format!("{LOADER} const extra=state"),
        format!("{LOADER} function run(){{return state(null)}}"),
    ] {
        assert!(
            loaders(&mutation, &mutation, UPDATED).is_null(),
            "{mutation}"
        );
    }
}

#[test]
fn loader_and_service_mutations_cannot_inherit_the_query_proof() {
    for edit in [
        LOADER.replace("locale, data", "locale, data:0"),
        LOADER.replace("await get", "get"),
        LOADER.replace("get(value)", "get(null)"),
    ] {
        assert!(loaders(LOADER, &edit, UPDATED).is_null());
    }
    for edit in [
        UPDATED.replace('X', "."),
        UPDATED.replace('X', "Y"),
        UPDATED.replace("''", "'Z'"),
        UPDATED.replace("?.", "."),
        format!("{UPDATED} throw 0;"),
    ] {
        assert!(loaders(LOADER, LOADER, &edit).is_null(), "{edit}");
    }
}

#[test]
fn optional_replace_requires_the_same_short_circuit_and_fresh_literal() {
    use parity_core::string_intrinsic_equivalence;
    let expr = "entity.tripUpdate?.trip.routeId?.replace(/X$/,'')";
    let candidate = expr.replace("/,", "/u,");
    for pair in [[expr, candidate.as_str()], [candidate.as_str(), expr]] {
        assert!(string_intrinsic_equivalence(pair).unwrap().is_some());
        assert!(
            parity_core::regexp_intrinsic_equivalence(pair)
                .unwrap()
                .is_none()
        );
    }
    for bad in [
        "s?.replace(/./,'')",
        "s?.replace?.(/X/,'')",
        "const re=/X/;s?.replace(re,'')",
        "s?.replace(/X/,...args)",
    ] {
        let other = bad.replace("/,", "/u,").replace("/;", "/u;");
        assert!(
            string_intrinsic_equivalence([bad, &other])
                .unwrap()
                .is_none()
        );
    }
}

const ROUTE: &str = r"import {jsx as h, jsxs as group} from 'react/jsx-runtime';
import {Suspense as Wait} from 'react';
import {load as view} from './loader';
import {Card} from './card';
import {extra} from './extra';
export default async function Page({query:incoming}){
    const name=await title();
    return group(Card,{children:[h(extra,{}),h(Wait,{fallback:null,children:h(view,{query:incoming,name})})]});
}";

fn pages(left: &str, right: &str) -> Value {
    let mut pair = [files(ARRAY, PAGE, DEP), files(STRING, PAGE, DEP)];
    attach(&mut pair[0], left, "export function extra(){return 1}");
    attach(&mut pair[1], right, "export function extra(){return 2}");
    json!(parity_core::query_chain(pair.each_ref()).unwrap().pages)
}

fn attach<'a>(fs: &mut BTreeMap<String, ProjectFile<'a>>, route: &'a str, extra: &'a str) {
    add_loader(fs, LOADER, SERVICE);
    for (path, text) in [("entry.js", route), ("extra.js", extra)] {
        fs.insert(
            path.to_owned(),
            ProjectFile {
                path,
                text: Some(text),
            },
        );
    }
}

#[test]
fn suspense_child_receives_the_original_page_binding() {
    let r = pages(ROUTE, ROUTE);
    let link = &r["matches"][0];
    assert_eq!(link["query_prop"], "query");
    assert_eq!(link["suspense_path"], json!([1]));
    let parent = &link["tree"]["children"][1];
    assert_eq!(parent["tag"], link["suspense_binding"]);
    let target = &parent["children"][0];
    assert_eq!(target["tag"], link["loader_binding"]);
    assert_eq!(target["props"]["query"], link["parameter"][0]);
    assert_eq!(link["dependencies"][2]["opaque_tag"], true);
}

#[test]
fn page_proof_cannot_follow_substitutions_or_unstable_aliases() {
    for edit in [
        ROUTE.replace("query:incoming,name", "query:name,name"),
        ROUTE.replace("query:incoming,name", "query:await incoming,name"),
        ROUTE.replace("query:incoming,name", "query:incoming,...other"),
        ROUTE.replace("query:incoming,name", "query:incoming,key:name"),
        ROUTE.replace("query:incoming,name", "query:incoming,query:name"),
        ROUTE.replace("query:incoming,name", "query:incoming,children:incoming"),
        ROUTE.replace("query:incoming,name", "['query']:incoming,name"),
        ROUTE.replace("query:incoming,name", "query:incoming,get name(){return 0}"),
        ROUTE.replace("query:incoming}", "query:incoming=null}"),
        ROUTE.replace("query:incoming}", "query:incoming,...other}"),
        ROUTE.replace("query:incoming}", "changed:incoming}"),
        ROUTE.replace("await title()", "incoming=other"),
        ROUTE.replace("await title()", "eval('incoming=null')"),
        ROUTE.replace("await title()", "other(incoming)"),
        ROUTE.replace("await title()", "arguments[0]"),
        ROUTE.replace("await title()", "view"),
        ROUTE.replace("await title()", "extra()"),
        ROUTE.replace("await title()", "import('./extra')"),
        ROUTE.replace("const name", "const view=other; const name"),
        ROUTE.replace("const name", "const Wait=other; const name"),
        ROUTE.replace("const name", "if (skip) return null; const name"),
        ROUTE.replace("h(view,", "h?.(view,"),
        ROUTE.replace("h(Wait,", "h(Card,"),
        ROUTE.replace("children:h(view", "child:h(view"),
        ROUTE.replace("h(extra,{}),", "...items,"),
        ROUTE.replace("from 'react'", "from 'fake'"),
        ROUTE.replace("./loader", "./missing"),
        ROUTE.replace("load as", "different as"),
        ROUTE.replace("default async", "default"),
        ROUTE.replace("function Page", "function* Page"),
    ] {
        assert!(pages(&edit, &edit).is_null(), "{edit}");
    }
    assert!(pages(ROUTE, &ROUTE.replace("name})", "name:0})")).is_null());
}

#[test]
fn dense_paths_are_bounded_and_distinguish_array_siblings() {
    for amount in [29, 30] {
        let text = ROUTE.replace("h(extra,{}),", &"h(extra,{}),".repeat(amount));
        assert_eq!(pages(&text, &text).is_null(), amount == 30);
    }
    for depth in [6, 7] {
        let text = ROUTE
            .replace(
                "h(Wait,{fallback:null,",
                &format!(
                    "{}h(Wait,{{fallback:null,",
                    "h(Card,{children:".repeat(depth)
                ),
            )
            .replace("})]});", &format!("}}){}]}});", "})".repeat(depth)));
        assert_eq!(pages(&text, &text).is_null(), depth == 7);
    }
}
