use parity_core::host_changes;
use serde_json::{Value, json};

fn compare(before: &str, after: &str) -> Value {
    let sources=[("div",before),("fieldset",after)].map(|(tag,children)|{
        let role=if tag=="div"{"role:'group',"}else{""};
        format!("import {{jsxs as h}} from 'react/jsx-runtime';export function View({{xs,ys}}){{return h('{tag}',{{{role}children:{children}}})}}")
    });
    let changes = host_changes(sources.each_ref().map(String::as_str)).unwrap();
    assert_eq!(changes.len(), 1);
    let change = &changes[0];
    assert_eq!(
        json!(change.subtree_check())["unsupported"]["reason"],
        "unsupported_child"
    );
    json!(change.list_check().unwrap())
}

#[test]
fn handles_zero_one_and_interior_crossings_and_disjoint_vectors() {
    let a = "xs.map(x=>h('button',{}))";
    let b = "ys.map(y=>h('span',{}))";
    let empty = "ys.map(y=>null)";
    assert_eq!(compare(a, b)["equal_at"], json!({"finite":[0]}));
    assert_eq!(
        compare(a, &format!("[h('button',{{}}),{empty}]"))["equal_at"],
        json!({"finite":[1]})
    );
    let twice = "ys.map(y=>[h('button',{}),h('button',{})])";
    let extra = format!("[{a},h('button',{{}}),h('button',{{}})]");
    assert_eq!(compare(&extra, twice)["equal_at"], json!({"finite":[2]}));
    assert_eq!(compare(twice, &extra)["equal_at"], json!({"finite":[2]}));
    let conflict = compare(
        "[h('button',{}),xs.map(x=>h('span',{}))]",
        "[ys.map(y=>h('button',{})),h('span',{}),h('span',{})]",
    );
    assert_eq!(conflict["counts"][0]["equal_at"], json!({"finite":[1]}));
    assert_eq!(conflict["counts"][1]["equal_at"], json!({"finite":[2]}));
    assert_eq!(conflict["equal_at"], json!({"finite":[]}));
}

#[test]
fn rejects_uninspectable_and_nonuniform_callbacks() {
    let valid = "xs.map(x=>h('button',{}))";
    for call in [
        "xs.map(render)",
        "xs.map(x=>null,ctx)",
        "xs.map(async x=>null)",
        "xs.map(function*(){return null})",
        "xs.map(function(){if(flag)return null;return h('button',{})})",
        "xs.map(x=>{let y=x;return y})",
        "xs.map(x=>{throw x})",
        "xs.map(x=>x?h('button',{}):null)",
        "xs.map(x=>x&&h('button',{}))",
        "xs.map(x=>h(Other,{}))",
        "xs.map(x=>h('button',{...x}))",
        "xs.map(x=>h('img',{alt:x}))",
        "xs.map(x=>h('button',{role:x}))",
        "xs.map(x=>ys.map(y=>h('span',{})))",
        "[xs.map(x=>null),xs.map(x=>null)]",
        "xs.map(x=>h('button',{dangerouslySetInnerHTML:x}))",
        "xs.map(x=>h('div',{children:format(x)}))",
        "xs.map(x=>[...x])",
        "xs.map(x=>h('svg',{}))",
        "null",
    ] {
        for (i, check) in [compare(call, valid), compare(valid, call)]
            .into_iter()
            .enumerate()
        {
            assert_eq!(check["unsupported"]["side"], i, "{call}");
            assert!(check.get("equal_at").is_none());
        }
    }
}

#[test]
fn retains_fixed_siblings_and_all_role_multiplicities() {
    let a = "[h('meter',{}),xs.map(function cell(x){const y=x.label;return h('button',{children:[y,h('span',{})]},x.id)})]";
    let b = "[ys.map(x=>{return h('button',{children:[h('div',{}),x.label??x]})}),h('meter',{})]";
    let check = compare(a, b);
    assert_eq!(check["equal_at"], "all");
    assert_eq!(
        check["counts"],
        json!([
            {"role":"button","fixed":[0,0],"per_visit":[1,1],"equal_at":"all"},
            {"role":"generic","fixed":[0,0],"per_visit":[1,1],"equal_at":"all"},
            {"role":"group","fixed":[1,1],"per_visit":[0,0],"equal_at":"all"},
            {"role":"meter","fixed":[1,1],"per_visit":[0,0],"equal_at":"all"}
        ])
    );
    for side in check["sides"].as_array().unwrap() {
        assert_eq!(side["item"]["text_inputs"].as_array().unwrap().len(), 1);
    }
}

#[test]
fn enforces_independent_fixed_and_item_budgets() {
    let n = |count| vec!["h('button',{})"; count].join(",");
    let many = |count| format!("xs.map(x=>[{}])", n(count));
    let fixed = |count| format!("[xs.map(x=>null),{}]", n(count));
    assert_eq!(
        compare(&many(1), &fixed(31))["equal_at"],
        json!({"finite":[31]})
    );
    assert_eq!(compare(&many(32), &many(32))["equal_at"], "all");
    assert_eq!(
        compare(&many(33), &many(1))["unsupported"]["reason"],
        "item_tree"
    );
    assert_eq!(
        compare(&fixed(32), &many(1))["unsupported"]["reason"],
        "outer_tree"
    );
}

#[test]
fn an_earlier_budget_stop_cannot_yield_a_partial_list() {
    let prefix = vec!["h('button',{})"; 32].join(",");
    let sources = ["div","fieldset"].map(|tag| {
        format!("import {{jsx as h}} from 'react/jsx-runtime';export function View({{xs}}){{return h('{tag}',{{children:[{prefix},xs.map(x=>null)]}})}}")
    });
    let changes = host_changes(sources.each_ref().map(String::as_str)).unwrap();
    let [change] = changes.as_slice() else {
        panic!("expected one paired host")
    };
    assert_eq!(
        json!(change.subtree_check())["unsupported"]["reason"],
        "budget"
    );
    assert!(change.list_check().is_none());
}
