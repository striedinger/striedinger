use parity_core::host_changes;
use serde_json::{Value, json};

const BEFORE: &str = "h('div',{role:'meter','aria-valuemin':0,'aria-valuemax':10,'aria-valuenow':4,children:h('span',{ref:bar})})";
const AFTER: &str =
    "many('div',{children:[h('meter',{min:0,max:10,value:4}),h('span',{ref:bar})]})";
const SET: &str = "node.parentElement?.setAttribute('aria-valuenow',String(value))";

fn view(returned: &str, effect: &str) -> String {
    format!(
        "import {{useRef as r,useEffect as e}} from 'react';import {{jsx as h,jsxs as many}} from 'react/jsx-runtime';export function Screen({{value}}){{const bar=r(null);e(function setup(){{const node=bar.current;{effect}}},[value]);return h('div',{{children:{returned}}})}}"
    )
}

fn trace(a: &str, b: &str) -> Value {
    let rows = host_changes([a, b]).unwrap();
    assert_eq!(rows.len(), 1);
    assert!(rows[0].initial_render.is_some());
    json!(rows[0].range_write)
}

#[test]
fn selects_the_captured_ref_and_models_both_orientations() {
    let a = view(BEFORE, SET);
    let b = view(AFTER, SET);
    let result = trace(&a, &b);
    assert_eq!(
        result["probes"],
        json!([{"write":0,"observed":[0,4]},{"write":10,"observed":[10,4]}])
    );
    for (i, text) in [&a, &b].iter().enumerate() {
        let site = &result["sites"][i];
        let at = |span: &Value| {
            let pos = |j: usize| usize::try_from(span[j].as_u64().unwrap()).unwrap();
            &text[pos(0)..pos(1)]
        };
        let link = &site["effect"];
        assert!(link["frame"].is_null());
        assert_eq!(at(&link["allocation"]), "r(null)");
        assert_eq!(at(&link["capture"]), "const node=bar.current;");
        assert_eq!(at(&link["write"]), SET);
        assert_eq!(at(&link["argument"]), "String(value)");
        assert_eq!(at(&site["attached"]), "h('span',{ref:bar})");
        assert_eq!(
            at(&site["control"]),
            [BEFORE, "h('meter',{min:0,max:10,value:4})"][i]
        );
    }
    let reverse = trace(&b, &a);
    assert_eq!(
        reverse["sites"],
        json!([result["sites"][1], result["sites"][0]])
    );
    assert_eq!(reverse["probes"][1]["observed"], json!([4, 10]));
}

#[test]
fn follows_only_a_lexically_resolved_frame_registration() {
    let effect = format!("function tick(){{{SET}}}let id=0;id=requestAnimationFrame(tick);");
    let a = view(BEFORE, &effect).replace("'meter'", "'progressbar'");
    let b = view(AFTER, &effect).replace("'meter',{min:0,", "'progress',{");
    let result = trace(&a, &b);
    assert_eq!(result["role"], "progressbar");
    assert!(result["sites"][0]["effect"]["frame"].is_array());
    for (old, new) in [
        ("tick()", "tick(node)"),
        (
            "requestAnimationFrame(tick)",
            "requestAnimationFrame(other)",
        ),
        (
            "requestAnimationFrame(tick)",
            "requestAnimationFrame(...tick)",
        ),
        ("let id=0", "const requestAnimationFrame=other;let id=0"),
        ("let id=0", "tick=other;let id=0"),
        ("function tick", "async function tick"),
        ("function tick", "function* tick"),
    ] {
        assert!(
            trace(&a.replace(old, new), &b.replace(old, new)).is_null(),
            "{new}"
        );
    }
}

#[test]
fn declines_ambiguous_ownership_unsupported_writes_and_different_bounds() {
    let a = view(BEFORE, SET);
    let b = view(AFTER, SET);
    for (old, new) in [
        ("max:10", "max:11"),
        ("max:10", "max:65536"),
        ("value:4", "value:4.5"),
        ("value:4", "value:3"),
        ("value:4", "value:4,role:'meter'"),
        ("min:0", "min:1"),
        ("min:0", "'aria-valuenow':4"),
        ("min:0", "ref:bar"),
        ("h('meter'", "h('progress'"),
        ("ref:bar", "ref:value"),
        ("ref:bar", "ref:bar,title:bar"),
        (
            "h('span',{ref:bar})",
            "h('span',{children:h('span',{ref:bar})})",
        ),
        ("String(value)", "'constant'"),
    ] {
        assert!(trace(&a, &b.replace(old, new)).is_null(), "{new}");
    }
    for (old, new) in [
        ("bar.current", "bar.other"),
        ("bar.current", "bar?.current"),
        ("node.parentElement", "node.previousSibling"),
        ("aria-valuenow',String", "aria-valuetext',String"),
        ("setAttribute(", "setAttribute?.("),
        ("String(value)", "...value"),
        ("String(value)", "value,other"),
        ("node.parentElement", "bar.current=null;node.parentElement"),
        ("node.parentElement", "other.parentElement"),
        ("const node", "let node"),
        (
            "node.parentElement",
            "node.parentElement.setAttribute('aria-valuenow',value);node.parentElement",
        ),
    ] {
        assert!(
            trace(&a.replace(old, new), &b.replace(old, new)).is_null(),
            "{new}"
        );
    }
}
