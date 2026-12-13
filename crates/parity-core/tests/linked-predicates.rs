use parity_core::{AsyncLibrary, ProjectFile, continuations};
use serde_json::{Value, json};

const HELPER: &str = "export async function settle(p, ok, fail) { let v; try { v = await p; } catch (e) { if (!fail) throw e; fail(e); return; } await ok(v); }";
const LEFT: &str = "import {matches as test} from './predicate'; export async function run(input){return Object.keys(input).some(test)}";
const RIGHT: &str = "import {matches as check} from './predicate'; export async function run(input){return Object.keys(input).some(function forward(key){return check(key)})}";
const PREDICATE: &str = "import {unrelated} from 'external'; export const values=[unrelated]; export function matches(value){return /^s$/iu.test(value)}";

fn evidence(right: &str, predicate: &str, ambiguous: bool) -> Value {
    let original = PREDICATE.replace("/iu.", "/i.");
    let mut libraries =
        [(LEFT, original.as_str()), (right, predicate)].map(|(producer, matcher)| {
            let mut files = [
                ("helper.js", HELPER),
                ("api.js", producer),
                ("predicate.js", matcher),
            ]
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
            .collect::<std::collections::BTreeMap<_, _>>();
            if ambiguous {
                let path = "predicate/index.js";
                files.insert(
                    path.into(),
                    ProjectFile {
                        path,
                        text: Some(matcher),
                    },
                );
            }
            AsyncLibrary::new(files)
        });
    let before = "import { run } from './api.js'; run(input).then(function show(result){if(result)display()})";
    let after = "import { run } from './api.js'; import { settle } from './helper.js'; settle(run(input),function show(result){if(result)display()})";
    let sites = continuations("caller.js", [before, after], &mut libraries).unwrap();
    assert_eq!(sites.len(), 1);
    json!(sites[0].key_probe(&libraries).unwrap())
}

#[test]
fn follows_an_aliased_forwarder_back_to_the_predicate_and_keeps_source_spans() {
    let row = evidence(RIGHT, PREDICATE, false);
    assert!(row["inputs"].as_array().unwrap().contains(&json!("ſ")));
    for (i, text) in [LEFT, RIGHT].into_iter().enumerate() {
        let site = &row["sites"][i];
        assert_eq!(site["forwarded"], i == 1);
        assert_eq!(site["export"], "matches");
        assert_eq!(row["providers"][i]["flags"], ["i", "iu"][i]);
        let pos = &site["reference"];
        let index = |j: usize| usize::try_from(pos[j].as_u64().unwrap()).unwrap();
        assert_eq!(&text[index(0)..index(1)], ["test", "check"][i]);
    }
}

#[test]
fn uncertain_linkage_and_changed_key_sources_give_no_predicate_evidence() {
    assert!(evidence(RIGHT, PREDICATE, true).is_null());
    for right in [
        RIGHT.replace("run(input)", "run(input, Object)"),
        RIGHT.replace("run(input)", "run(input, check)"),
        RIGHT.replace("forward(key)", "check(key)"),
        RIGHT.replace("check(key)", "check('x')"),
        RIGHT.replace("check(key)", "check(key, 0)"),
        RIGHT.replace("keys(input)", "keys(other)"),
        RIGHT.replace("keys(input)", "keys(...input)"),
        RIGHT.replace(".some(", ".some?.("),
        RIGHT.replace("function forward", "async function forward"),
        RIGHT.replace(
            "return Object",
            "Object.keys(input).some(check); return Object",
        ),
        RIGHT.replace("return Object", "return () => Object"),
        RIGHT.replace("'./predicate'", "'external'"),
        RIGHT.replace("return check", "log();return check"),
    ] {
        assert!(evidence(&right, PREDICATE, false).is_null(), "{right}");
    }
}

#[test]
fn rejects_mutable_stateful_or_impure_predicates() {
    for predicate in [
        PREDICATE.replace("/iu.", "/ig."),
        PREDICATE.replace("/iu.", "/iy."),
        PREDICATE.replace("function matches", "async function matches"),
        PREDICATE.replace("return /", "log();return /"),
        PREDICATE.replace("test(value)", "test(other)"),
        PREDICATE.replace("test(value)", "test(value.trim())"),
        PREDICATE.replace("matches(value)", "matches(value='x')"),
        format!("{PREDICATE}; matches = other;"),
        format!("{PREDICATE}; eval('ignored')"),
        PREDICATE.replace("/iu.", "/i."),
    ] {
        assert!(evidence(RIGHT, &predicate, false).is_null(), "{predicate}");
    }
}

const OWNER: &str = r"
import {useState as state,useEffect as effect} from 'react';
import {jsx as h} from 'react/jsx-runtime';
import {run} from './api';
import {settle} from './helper';
import {Panel as Child} from './panel';
export function Page({input}){
    const [data,set]=state(null);
    effect(function start(){
        let live=true;
        settle(run(input),function loaded(v){if(!live)return;set(v)}).catch(log);
        return function stop(){live=false};
    },[input]);
    if(!data)return null;
    const {record:info}=data;
    return h('div',{children:[null,h(Child,{payload:info})]});
}";
const VIEW: &str = r"
import {jsx as node} from 'react/jsx-runtime';
export function Panel({payload:item}){
    return item.active ? node('button',{}) : null;
}";
const API: &str = r"
import {matches} from './predicate';
export async function run(input){
    const details={active:Object.keys(input).some(function pass(x){return matches(x)})};
    return {record:details};
}";

fn trace(api: &str, owner: &str, panel: &str) -> Option<[parity_core::RenderPath; 2]> {
    let before = OWNER.replace("settle(run(input),", "run(input).then(");
    let original = API.replace("function pass(x){return matches(x)}", "matches");
    let old = PREDICATE.replace("/iu.", "/i.");
    let mut libraries = [
        (original.as_str(), before.as_str(), VIEW, old.as_str()),
        (api, owner, panel, PREDICATE),
    ]
    .map(|(source, page, child, matcher)| {
        AsyncLibrary::new(
            [
                ("api.js", source),
                ("page.js", page),
                ("panel.js", child),
                ("helper.js", HELPER),
                ("predicate.js", matcher),
            ]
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
            .collect(),
        )
    });
    let sites = continuations("page.js", [&before, owner], &mut libraries).unwrap();
    let site = sites.first()?;
    let probe = site.key_probe(&libraries).unwrap()?;
    probe.render_path(site, &libraries).unwrap()
}

#[test]
fn projects_only_the_selected_conditional_with_its_own_polarity() {
    for (condition, expected) in [
        ("item.active ? node('button',{}) : null", true),
        ("!item.active ? node('button',{}) : null", false),
        ("item.active ? null : node('button',{})", false),
        ("!item.active ? null : node('button',{})", true),
    ] {
        let view = VIEW.replace("item.active ? node('button',{}) : null", condition);
        let [left, right] = trace(API, OWNER, &view).unwrap();
        assert!(!left.includes_element(false));
        assert_eq!(right.includes_element(true), expected);
        assert_eq!(right.includes_element(false), !expected);
        let row = json!(right);
        assert_eq!(row["owner"]["early_exits"].as_array().unwrap().len(), 1);
        assert_eq!(row["owner"]["target"]["prop"], "payload");
        assert_eq!(
            row["view"]["element"],
            json!({"kind":"host","tag":"button"})
        );
    }
}

#[test]
fn rejects_overrides_and_ambiguous_projections() {
    for api in [
        API.replace("return {record:", "details.active=false;return {record:"),
        API.replace("{active:", "{...input,active:"),
        API.replace("{active:", "{get active(){return true},active:"),
        API.replace("{active:", "{['active']:"),
        API.replace("{active:", "{active:false,active:"),
        API.replace("{record:", "{__proto__:input,record:"),
        API.replace("{record:", "{alias:details,record:"),
        API.replace("{record:", "{record:other,record:"),
        API.replace(
            "return {record:details};",
            "try{return {record:details}}finally{return {}}",
        ),
    ] {
        assert!(trace(&api, OWNER, VIEW).is_none(), "{api}");
    }
    for page in [
        OWNER.replace("'react'", "'other'"),
        OWNER.replace("set(v)", "set(other)"),
        OWNER.replace("set(v)", "set(v);v.record.active=false"),
        OWNER.replace("const {record", "delete data.record;const {record"),
        OWNER.replace("return h(", "info.active++;return h("),
        OWNER.replace("set(v)", "set(v);set(null)"),
        OWNER.replace("set(v)", "set(v);v=other"),
        OWNER.replace("loaded(v)", "loaded(v,set)"),
        OWNER.replace("if(!live)return", "if(!live)log()"),
        OWNER.replace("record:info", "other:info"),
        OWNER.replace("payload:info", "payload:info,payload:null"),
        OWNER.replace("payload:info", "payload:info,...input"),
        OWNER.replace("payload:info", "payload:info,extra:info"),
        OWNER.replace("h(Child", "wrap(Child"),
    ] {
        assert!(trace(API, &page, VIEW).is_none(), "{page}");
    }
    for panel in [
        VIEW.replace("item.active", "other.active"),
        VIEW.replace("return item", "item.active=false;return item"),
        VIEW.replace("item.active", "item?.active"),
        VIEW.replace("item.active", "item.other"),
        VIEW.replace("return item", "item=other;return item"),
        VIEW.replace("function Panel", "async function Panel"),
        VIEW.replace("'button'", "'menu'"),
        VIEW.replace("'react/jsx-runtime'", "'untrusted'"),
        VIEW.replace(" : null", " : 'text'"),
        VIEW.replace("return item", "return ()=>item"),
    ] {
        assert!(trace(API, OWNER, &panel).is_none(), "{panel}");
    }
}
