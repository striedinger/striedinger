use parity_core::host_changes;
use serde_json::{Value, json};

const VIEW: &str = r"
import {jsx as h,jsxs as many} from 'react/jsx-runtime';
import {useRef as cell,useEffect as register} from 'react';
import {Frame} from './ui';
export function Photo({image:pic,label}) {
    const ref = cell(null);
    register(function setup(){throw Error('later')},[pic.width, label]);
    return many(Frame,{children:[h('canvas',{role:'img',ref,title:label}),h('span',{})]})
}";

fn evidence(a: &str, b: &str) -> Value {
    let rows = host_changes([a, b]).unwrap();
    assert_eq!(rows.len(), 1);
    json!(rows[0].initial_render.as_deref())
}

fn change(source: &str) -> String {
    source.replace("role:'img',", "children:label,")
}

#[test]
fn links_both_complete_returns_and_only_requires_records_where_accessed() {
    let after = change(VIEW).replace("pic.width", "pic");
    let result = evidence(VIEW, &after);
    assert_eq!(result[0]["record_props"], json!(["image"]));
    assert_eq!(result[1]["record_props"], json!([]));
    for (i, text) in [VIEW, &after].iter().enumerate() {
        let at = |span: &Value| {
            let index = |j: usize| usize::try_from(span[j].as_u64().unwrap()).unwrap();
            &text[index(0)..index(1)]
        };
        let hooks = &result[i]["hooks"];
        assert_eq!(at(&hooks[0]["call"]), "cell(null)");
        assert!(at(&hooks[1]["setup"]).starts_with("function setup()"));
        assert!(at(&result[i]["returned"]).starts_with("return many"));
        let calls = result[i]["constructors"].as_array().unwrap();
        assert_eq!(calls.len(), 3);
        assert!(at(&calls[0]).starts_with("h('canvas'"));
        assert_eq!(at(&calls[1]), "h('span',{})");
        assert!(at(&calls[2]).starts_with("many(Frame"));
    }
    assert_eq!(evidence(&after, VIEW), json!([result[1], result[0]]));
}

#[test]
fn declines_top_level_effects_unvalidated_bindings_and_throwing_siblings() {
    for (old, new) in [
        ("'react'", "'./react'"),
        ("image:pic", "image:pic,cell"),
        ("image:pic", "image:pic,register"),
        ("image:pic", "image:pic,Frame"),
        ("image:pic", "image:pic=init()"),
        ("image:pic", "[key()]:pic"),
        ("cell(null)", "cell?.(null)"),
        ("cell(null)", "cell(before())"),
        ("cell(null)", "cell(null,extra())"),
        ("register(function", "register(async function"),
        ("[pic.width, label]", "[ref.current]"),
        ("pic.width", "pic.size.width"),
        ("pic.width", "pic[computed()]"),
        ("pic.width", "unknown"),
        ("pic.width", "throwing()"),
        ("return many", "if(label)return null;return many"),
        ("return many", "throw 0;return many"),
        ("return many", "if(false){}return many"),
        ("h('span',{})", "throwing()"),
        ("h('span',{})", "h('span',{key:label})"),
        ("h('span',{})", "h('span',{},pic)"),
        ("h('span',{})", "h('span',{...pic})"),
        ("h('span',{})", "h('span',{style:{get x(){}}})"),
        ("h('span',{})", "h('span',{style:{__proto__:pic}})"),
        ("h('span',{})", "h('span',{title:unbound})"),
        ("[pic.width, label]);", "[late]);const late=cell(null);"),
    ] {
        let candidate = change(VIEW).replace(old, new);
        let rows = host_changes([VIEW, &candidate]).unwrap();
        assert!(
            rows.iter().all(|r| r.initial_render.is_none()),
            "{candidate}"
        );
    }
}

#[test]
fn reports_dormant_functions_but_excludes_branch_and_depth_uncertainty() {
    let view = |body: &str| {
        format!(
            "import {{jsx as h}} from 'react/jsx-runtime';export function Sample({{label}}){{{body}}}"
        )
    };
    let call = "h('canvas',{role:'img',ref:function attach() {fail()},onClick:()=>fail()})";
    let accepted = view(&format!("return {call}"));
    assert_eq!(
        evidence(&accepted, &change(&accepted))[0]["hooks"],
        json!([])
    );
    for body in [
        format!("return label && {call}"),
        format!("return false ? {call}:null"),
        format!("return [{call},{}0{}]", "[".repeat(33), "]".repeat(33)),
        format!("return [{call},{}0]", "1,".repeat(256)),
    ] {
        let text = view(&body);
        let rows = host_changes([&text, &change(&text)]);
        assert!(rows.is_err() || rows.unwrap().iter().all(|r| r.initial_render.is_none()));
    }
}
