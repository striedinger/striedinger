use parity_core::{ProjectFile, lazy_checks};
use std::collections::BTreeMap;

const OLD: &str = r#"import {lazy} from "react";
export const Panel=lazy(function(){return import("./panel.js").then(function(m){return {default:m.Panel}})})"#;
const NEW: &str = r#"import {lazy as make} from "react";
export const Panel=make(async function(){const v=await import("./panel.js");return {default:v.Panel}})"#;
const HELPER: &str = r#"function load(){return import("./panel.js")}"#;

fn files<'a>(view: &'a str, helper: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [
        ("view.js", view),
        ("panel.js", "export const Panel=1"),
        ("load.js", helper),
        ("other.js", "export const Panel=2"),
    ]
    .into_iter()
    .map(|(path, text)| {
        (
            path.into(),
            ProjectFile {
                path,
                text: Some(text),
            },
        )
    })
    .collect()
}

fn matches(a: &str, b: &str) -> bool {
    lazy_checks([&files(a, ""), &files(b, "")]).is_some()
}

fn indirect(s: &str) -> String {
    s.replace(r#"import("./panel.js")"#, "load()")
}

#[test]
fn detects_both_directions_and_only_matches_identical_requests() {
    assert!(matches(OLD, NEW));
    assert!(matches(NEW, OLD));
    assert!(matches(OLD, &format!("{HELPER}\n{}", indirect(NEW))));
    assert!(!matches(OLD, &format!("{OLD};")));
    for (from, to) in [
        ("lazy as", "lazyThing as"),
        ("react", "other"),
        ("Panel=make", "Widget=make"),
        ("v.Panel", "globalThis.Panel"),
        ("v.Panel", "v.Other"),
        ("v.Panel", "v?.Panel"),
        ("v.Panel", "v[effect()]"),
        ("default:", "extra:0,default:"),
        ("const v", "log();const v"),
        ("await import", "await other"),
        ("./panel", "./other"),
        ("./panel", "././panel"),
        ("function()", "function(x=effect())"),
        ("make(", "make?.("),
    ] {
        let edited = NEW.replace(from, to);
        assert_ne!(edited, NEW);
        assert!(!matches(OLD, &edited), "{edited}");
    }
    for (from, to) in [
        ("function(m)", "function(m=fail())"),
        ("function(m)", "async function(m)"),
        (".then(", ".then?.("),
        (".then(", ".catch("),
        ("return import", "log();return import"),
        ("return {", "return log(),{"),
        ("m.Panel", "m.Panel()"),
    ] {
        assert!(!matches(&OLD.replace(from, to), NEW));
    }
}

#[test]
fn requires_unshadowed_ordinary_import_helpers() {
    let view = |s: &str| format!("import {{load}} from './load.js';{}", indirect(s));
    let a = view(OLD);
    let b = view(NEW);
    let source = format!("export {HELPER}");
    let left = files(&a, &source);
    assert!(lazy_checks([&left, &files(&b, &source)]).is_some());
    assert!(lazy_checks([&left, &files(NEW, &source)]).is_none());
    for body in [
        source.replace("function", "function*"),
        source.replace("function", "async function"),
        source.replace("return", "effect();return"),
        source.replace("()", "(a=0)"),
        source.replace("panel", "other"),
        source.replace("load", "unused"),
        "export function load(){return {then(){}}}".into(),
    ] {
        assert!(lazy_checks([&left, &files(&b, &body)]).is_none(), "{body}");
    }
    for change in [
        b.replace("load()", "load?.()"),
        b.replace("function()", "function load()"),
        b.replace("load()", "load(1)"),
    ] {
        assert!(
            lazy_checks([&left, &files(&change, &source)]).is_none(),
            "{change}"
        );
    }
    let local = format!("{HELPER}\n{};load=other", indirect(NEW));
    assert!(!matches(OLD, &local));
}
