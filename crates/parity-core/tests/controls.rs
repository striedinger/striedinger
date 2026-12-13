use parity_core::{ProjectFile, control_checks};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const VIEW: &str = r#"import {jsx as make} from "react/jsx-runtime";
export function Field({ value, onFocus, ...props }) {
    return make("div", { role: "search", children: [make("label", { children: ["Find", make("input", { value, onChange: function change(e){update(e)}, onFocus: function focus(){onFocus()}, onBlur: function blur(){}, onKeyDown: function key(e){if(e.key==="Escape")cancel()}, ...props })] })] });
}"#;
const CALLER: &str = r#"import {jsx} from "react/jsx-runtime";
import {Field as Search} from "./field";
export function Form({ value }) { return jsx(Search, { value, onFocus: cb, name: "q" }); }"#;

fn moved(view: &str) -> String {
    view.replace(
        "Field({ value, onFocus, ...props }) {",
        "Field(data) {\n    const { value, onFocus, ...props } = data;",
    )
    .replace(r#""div", { role: "search", "#, r#""search", { "#)
}

fn files<'a>(view: &'a str, caller: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("field.js", view), ("form.js", caller)]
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

fn check(views: [&str; 2], calls: [&str; 2]) -> Value {
    json!(control_checks([
        &files(views[0], calls[0]),
        &files(views[1], calls[1])
    ]))
}

#[test]
fn records_actual_handlers_through_bound_imports_and_binding_commas() {
    let new = moved(VIEW);
    let form = CALLER.replace("{ value }", "{ value, }");
    for (views, calls) in [
        ([VIEW, new.as_str()], [CALLER, form.as_str()]),
        ([new.as_str(), VIEW], [form.as_str(), CALLER]),
    ] {
        let r = check(views, calls);
        assert_eq!(r["truncated"], false);
        let m = &r["matches"][0];
        assert_eq!(
            m["calls"][1]["supplied"],
            json!(["name", "onFocus", "value"])
        );
        for (i, text) in views.iter().enumerate() {
            let span = &m["sides"][i]["handlers"][3];
            let offset = |n: usize| usize::try_from(span[n].as_u64().unwrap()).unwrap();
            assert!(text[offset(0)..offset(1)].contains("Escape"));
            assert_eq!(m["binding"]["declarations"][i][1], text.len());
        }
    }
}

#[test]
fn edited_continuations_and_inexact_frames_are_rejected() {
    for (a, b) in [
        ("Escape", "Enter"),
        ("cancel()", "other()"),
        ("...props })]", "...data })]"),
        ("onBlur:", "onBlur: missing, onBlur:"),
        ("value, onFocus", "onFocus, value"),
        ("search", "form"),
        ("make(\"input\"", "local(\"input\""),
        ("update(e)", "eval(e)"),
    ] {
        let new = moved(VIEW).replace(a, b);
        assert_ne!(new, moved(VIEW));
        assert!(check([VIEW, &new], [CALLER; 2]).is_null());
    }
}

#[test]
fn unchanged_but_untrusted_construction_fails_closed() {
    for (a, b) in [
        ("...props })]", "...rest })]"),
        ("value, onChange:", "...extra, value, onChange:"),
        ("value, onChange:", "[key]: 1, value, onChange:"),
        ("return make", "props.onChange = other; return make"),
        ("onBlur:", "onBlur: null, onBlur:"),
        ("function blur()", "async function blur()"),
        ("update(e)", "eval(e)"),
        ("react/jsx-runtime", "fake"),
        ("role:", "title:"),
        ("onKeyDown:", "onKeyUp:"),
    ] {
        let before = VIEW.replace(a, b);
        assert!(
            check([&before, &moved(&before)], [CALLER; 2]).is_null(),
            "{a}"
        );
    }
}

#[test]
fn caller_cannot_supply_overrides_ambiguous_objects_or_unlinked_imports() {
    let new = moved(VIEW);
    for addition in [
        "onChange: cb",
        "...rest",
        "get name(){return 1}",
        "key: id",
        "ref: r",
        "[k]:cb",
        "__proto__: obj",
        "value",
    ] {
        let bad = CALLER.replace("name: ", &format!("{addition}, name: "));
        assert!(check([VIEW, &new], [&bad; 2]).is_null(), "{addition}");
    }
    for (a, b) in [
        ("./field", "./absent"),
        ("react/jsx-runtime", "fake"),
        ("{ value })", "{ value, Search })"),
        ("jsx(Search", "jsx(other"),
        ("value, onFocus:", "value: 2, onFocus:"),
    ] {
        let bad = CALLER.replace(a, b);
        assert!(check([VIEW, &new], [CALLER, &bad]).is_null());
        if a != "value, onFocus:" {
            assert!(check([VIEW, &new], [&bad; 2]).is_null());
        }
    }
}

#[test]
fn overload_signals_an_incomplete_scan() {
    let new = moved(VIEW);
    let mut sides = [VIEW, new.as_str()].map(|s| files(s, CALLER));
    for files in &mut sides {
        for i in 0..10 {
            files.insert(
                format!("caller{i}.js"),
                ProjectFile {
                    path: "caller.js",
                    text: Some(CALLER),
                },
            );
        }
    }
    let r = json!(control_checks(sides.each_ref()));
    assert_eq!(r["truncated"], true);
    assert_eq!(r["matches"].as_array().unwrap().len(), 8);
}
