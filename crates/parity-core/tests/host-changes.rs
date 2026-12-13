use parity_core::host_changes;
use serde_json::{Value, json};

fn module(expression: &str) -> String {
    format!(
        "import {{jsx as h,jsxs as many,Fragment as Group}} from 'react/jsx-runtime';export function Screen(input){{return ({expression})}}"
    )
}

fn compare(left: &str, right: &str) -> Value {
    let sources = [left, right].map(module);
    json!(host_changes(sources.each_ref().map(String::as_str)).unwrap())
}

#[test]
fn follows_return_slots_and_uses_decoded_literals_with_exact_byte_spans() {
    let before = module(
        "many(Group,{children:['📦',input.ok && (input.photo ? h('canvas',{'role':'i\\x6dg'}) : h('div',{role:'group'}))]})",
    );
    let after = before
        .replace("'role':'i\\x6dg'", "children:input.name")
        .replace("'div',{role:'group'}", "'fieldset',{}");
    let rows = json!(host_changes([&before, &after]).unwrap());
    assert_eq!(rows.as_array().unwrap().len(), 2);
    assert_eq!(
        rows[0]["path"],
        json!(["children",{"index":1},"right","consequent"])
    );
    assert_eq!(rows[1]["path"][3], "alternate");
    assert_eq!(rows[1]["hosts"][1]["tag"]["value"], "fieldset");
    let role = &rows[0]["hosts"][0]["role"];
    assert_eq!(role["value"], "img");
    assert_eq!(rows[0]["hosts"][1]["role"]["state"], "absent");
    let at = |i: usize| usize::try_from(role["span"][i].as_u64().unwrap()).unwrap();
    assert_eq!(&before[at(0)..at(1)], "'i\\x6dg'");
    let reversed = json!(host_changes([&after, &before]).unwrap());
    assert_eq!(reversed[0]["hosts"][1], rows[0]["hosts"][0]);
}

#[test]
fn absence_is_distinct_from_a_literal_empty_role_but_not_inferred_for_dynamic_props() {
    let base = "h('div',{})";
    let empty = compare(base, "h('div',{role:''})");
    assert_eq!(empty[0]["hosts"][1]["role"]["value"], "");
    for props in [
        "role:input",
        "role:void 0",
        "role:null",
        "role:'a',...input",
        "...input",
        "get role(){return 'a'}",
        "role(){}",
        "role:'a','role':'b'",
        "['role']:'a'",
        "[input]:'a'",
        "__proto__:input,role:'a'",
    ] {
        let other = format!("h('div',{{{props}}})");
        assert_eq!(compare(base, &other), json!([]), "{other}");
        assert_eq!(compare("h('div',{role:'x'})", &other), json!([]), "{other}");
    }
    assert_eq!(
        compare(
            "h('div',{role:'g\\x72oup'})",
            "h('div',{role:'group',children:1})"
        ),
        json!([])
    );
}

#[test]
fn rejects_unstable_imports_and_does_not_align_unrelated_slots() {
    let old = module("h('div',{role:'group'})");
    let new = module("h('fieldset',{})");
    for changed in [
        new.replace("'react/jsx-runtime'", "'other'"),
        new.replace("jsx as h", "fake as h"),
        new.replace("Screen(input)", "Screen(h)"),
        new.replace("function Screen", "async function Screen"),
        new.replace("Screen(input)", "Other(input)"),
        new.replace("return (", "eval(input);return ("),
        new.replace("h('fieldset'", "h?.('fieldset'"),
        new.replace("h('fieldset'", "h(...'fieldset'"),
        new.replace("h('fieldset',{})", "h('fieldset',{},...input)"),
        format!("{new}; Screen=other;"),
    ] {
        assert!(
            host_changes([&old, &changed]).unwrap().is_empty(),
            "{changed}"
        );
    }
    for (a, b) in [
        ("[A]", "[null,B]"),
        ("[A,...input]", "[B,...input]"),
        ("[,A]", "[,B]"),
        ("input && A", "!input && B"),
        ("input && A", "input || B"),
        ("input ? A:null", "other ? B:null"),
        ("()=>A", "()=>B"),
        ("h('div',{item:A})", "h('div',{item:B})"),
    ] {
        assert_eq!(
            compare(&a.replace('A', "h('x',{})"), &b.replace('B', "h('y',{})")),
            json!([])
        );
    }
}

#[test]
fn fails_closed_on_malformed_and_oversized_modules() {
    assert!(host_changes(["", "export function ("]).is_err());
    for source in [
        format!("[{}]", "h('a',{}),".repeat(17)),
        format!("{}h('a',{{}}){}", "[".repeat(33), "]".repeat(33)),
    ] {
        let left = module(&source);
        let right = left.replace("'a'", "'b'");
        assert!(host_changes([&left, &right]).is_err());
    }
}

#[test]
fn tag_changes_survive_spreads_without_guessing_the_role() {
    let result = compare(
        "h('div',{role:'group',...input})",
        "h('fieldset',{...input})",
    );
    for host in result[0]["hosts"].as_array().unwrap() {
        assert_eq!(host["role"], json!({"state":"unknown"}));
    }
    assert_eq!(result[0]["hosts"][1]["tag"]["value"], "fieldset");
}

#[test]
fn traverses_named_props_portals_and_map_return_sites_only_at_matched_positions() {
    let original = format!(
        "import {{createPortal as portal}} from 'react-dom';import {{Panel}} from './ui';{}",
        module(
            "portal(h(Panel,{footer:input.map(function item(value){return h('span',{role:'status'})})}),target)"
        )
    );
    let current = original.replace("h('span',{role:'status'})", "h('output',{})");
    let rows = json!(host_changes([&original, &current]).unwrap());
    assert_eq!(
        rows[0]["path"],
        json!(["portal",{"prop":"footer"},"map_return"])
    );
    for edit in [
        current.replace("'react-dom'", "'other'"),
        current.replace("'./ui'", "'other'"),
        current.replace("footer:", "header:"),
        current.replace("input.map", "other.map"),
        current.replace("input.map", "input?.map"),
        current.replace("function item", "function other"),
        current.replace("function item", "async function item"),
        current.replace("function item", "function"),
        current.replace("portal(h", "portal(...h"),
    ] {
        assert!(
            host_changes([&original, &edit]).unwrap().is_empty(),
            "{edit}"
        );
    }
}

#[test]
fn lean_ir_preserves_dynamic_uncertainty_and_only_encodes_relevant_strings() {
    let original = module(r"h('div',{role:'\x00😀',title:'sensitive'})");
    let candidate = module("h('div',{role:'',title:0})");
    let rows = host_changes([&original, &candidate]).unwrap();
    assert_eq!(
        rows[0].lean_site(),
        concat!(
            "⟨⟨0x01646976, some [(0x01726f6c65, some 0x0100f09f9880), (0x017469746c65, none)]⟩, ",
            "⟨0x01646976, some [(0x01726f6c65, some 0x01), (0x017469746c65, none)]⟩⟩"
        )
    );
    let unknown = module("h('p',{role:input})");
    let spread = module("h('b',{role:'x', ...input})");
    let rows = host_changes([&unknown, &spread]).unwrap();
    assert_eq!(
        rows[0].lean_site(),
        "⟨⟨0x0170, some [(0x01726f6c65, none)]⟩, ⟨0x0162, none⟩⟩"
    );
}
