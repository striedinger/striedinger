use parity_core::host_changes;
use serde_json::{Value, json};

fn compare(left: &str, right: &str) -> Value {
    let pair=[left,right].map(|call|format!("import {{jsx as h}} from 'react/jsx-runtime';export function View({{label}}){{return {call}}}"));
    let changes = host_changes(pair.each_ref().map(String::as_str)).unwrap();
    assert_eq!(changes.len(), 1);
    json!(changes[0].role_check)
}

#[test]
fn classifies_every_combination_of_the_possible_assignments() {
    let hosts = [
        ("h('canvas',{})", vec![None]),
        ("h('search',{})", vec![None]),
        ("h('div',{role:'group'})", vec![Some("group")]),
        ("h('fieldset',{})", vec![Some("group")]),
        ("h('span',{})", vec![Some("generic")]),
        ("h('div',{role:'region'})", vec![Some("region")]),
        (
            "h('section',{'aria-label':label})",
            vec![Some("generic"), Some("region")],
        ),
        (
            "h('img',{alt:label})",
            vec![Some("img"), Some("presentation")],
        ),
        ("h('figure',{role:'img'})", vec![Some("img")]),
        (
            "h('button',{role:'presentation'})",
            vec![Some("presentation")],
        ),
        ("h('input',{type:'range'})", vec![Some("slider")]),
        ("h('button',{role:'slider'})", vec![Some("slider")]),
    ];
    for (a, x) in &hosts {
        for (b, y) in &hosts {
            if a == b {
                continue;
            }
            let check = compare(a, b);
            assert_eq!(check["sides"][0]["possible"], json!(x));
            assert_eq!(check["sides"][1]["possible"], json!(y));
            let expected = if x == y && x.len() == 1 {
                "same"
            } else if x.iter().any(|role| y.contains(role)) {
                "undetermined"
            } else {
                "different"
            };
            assert_eq!(check["relation"], expected, "{a} vs {b}");
        }
    }
}

#[test]
fn section_and_image_distinguish_missing_empty_literal_and_dynamic_attributes() {
    for (props, role) in [
        ("", "generic"),
        ("'aria-label':''", "generic"),
        ("'aria-labelledby':'id'", "region"),
        ("'aria-label':' ', 'aria-labelledby':label", "region"),
        ("'aria-labelledby':label, 'aria-label':'name'", "region"),
        ("title:'name'", "generic"),
    ] {
        let row = compare(
            "h('div',{role:'region'})",
            &format!("h('section',{{{props}}})"),
        );
        assert_eq!(row["sides"][1]["possible"], json!([role]));
    }
    for (props, state, role) in [
        ("", "absent", "img"),
        ("alt:''", "empty", "presentation"),
        ("alt:'📕'", "nonempty", "img"),
    ] {
        let row = compare(&format!("h('img',{{{props}}})"), "h('picture',{})");
        let side = &row["sides"][0];
        assert_eq!(side["possible"], json!([role]));
        assert_eq!(side["attributes"][0]["state"], state);
        assert_eq!(side["attributes"][0]["span"].is_null(), props.is_empty());
    }
    let explicit = compare("h('img',{role:'button',alt:''})", "h('button',{})");
    assert_eq!(explicit["relation"], "same");
    assert_eq!(explicit["sides"][0]["basis"], "explicit");
}

#[test]
fn unmodeled_inputs_are_explicitly_unsupported() {
    for (call, reason) in [
        ("h('span',{role:label})", "unknown_role"),
        ("h('span',{role:'img checkbox'})", "unknown_role"),
        ("h('span',{role:''})", "unknown_role"),
        ("h('span',{role:'IMG'})", "unknown_role"),
        ("h('span',{...label})", "unknown_props"),
        ("h('span',{get role(){return 'img'}})", "unknown_props"),
        ("h('span',{[label]:'img'})", "unknown_props"),
        ("h('span',{role:'img',role:'button'})", "unknown_props"),
        ("h('span',{Role:'img'})", "attribute_conflict"),
        ("h('span',{is:'x-slot'})", "attribute_conflict"),
        ("h('img',{ALT:'',alt:'text'})", "attribute_conflict"),
        ("h('input',{type:label})", "unsupported_input_type"),
        ("h('svg',{role:'img'})", "unsupported_tag"),
        ("h('x-custom',{})", "unsupported_tag"),
    ] {
        let known = "h('div',{role:'img'})";
        for (side, row) in [compare(call, known), compare(known, call)]
            .into_iter()
            .enumerate()
        {
            assert_eq!(
                row,
                json!({"relation":"unsupported","side":side,"reason":reason}),
                "{call}"
            );
        }
    }
}
