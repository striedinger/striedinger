use parity_core::host_changes;
use serde_json::{Value, json};

fn compare(left: &str, right: &str) -> Value {
    let sources = [left, right].map(|body| {
        format!("import {{jsx as h}} from 'react/jsx-runtime';export function View{body}")
    });
    let changes = host_changes(sources.each_ref().map(String::as_str)).unwrap();
    assert_eq!(changes.len(), 1);
    json!(changes[0].subtree_check())
}

fn pair(left: &str, right: &str) -> Value {
    let [a, b] = [left, right].map(|expr| format!("({{alt,label}}){{return {expr}}}"));
    compare(&a, &b)
}

#[test]
fn tracks_aliases_and_uses_initial_render_only_for_proven_prop_reads() {
    let image = "({alt:a}){return h('img',{alt:a})}";
    let picture = "({alt:b}){return h('picture',{children:h('img',{alt:b})})}";
    let check = compare(image, picture);
    assert_eq!(
        check["switches"],
        json!([{"nodes":[[0,0],[1,1]],"prop":"alt"}])
    );
    assert_eq!(check["relation"], "same");
    assert_eq!(check["assignments"], 2);
    for candidate in [
        picture.replacen("alt:b", "label:b", 1),
        picture.replace("return", "opaque();return"),
        picture.replace("alt:b}){return", "alt:b=''}){return"),
        picture.replace("alt:b})})", "alt:b.alt})})"),
    ] {
        let check = compare(image, &candidate);
        assert_eq!(check["assignments"], 4, "{candidate}");
        assert_eq!(check["relation"], "undetermined");
        assert_eq!(
            check["witnesses"],
            json!({"equal_mask":0,"different_mask":1})
        );
    }
}

#[test]
fn counts_nested_arrays_without_comparing_order_or_identity() {
    let a = "h('canvas',{role:'img',children:[h('meter',{}),[h('span',{})]]})";
    let b = "h('picture',{children:[h('span',{}),h('img',{}),h('meter',{})]})";
    assert_eq!(pair(a, b)["relation"], "same");
    let extra = b.replace("h('img',{})", "h('img',{}),h('img',{})");
    let check = pair(a, &extra);
    assert_eq!(check["relation"], "different");
    assert_eq!(
        check["counts"][1],
        json!({"role":"img","ranges":[[1,1],[2,2]],"relation":"different"})
    );
    assert_eq!(
        check["witnesses"],
        json!({"equal_mask":null,"different_mask":0})
    );
}

#[test]
fn distinguishes_aggregate_and_individual_role_counts() {
    let check = pair("h('img',{alt})", "h('picture',{})");
    assert_eq!(check["relation"], "different");
    assert_eq!(check["assignments"], 2);
    for count in check["counts"].as_array().unwrap() {
        assert_eq!(count["relation"], "undetermined");
    }
    let check = pair(
        "h('div',{role:'meter'})",
        "h('div',{children:h('meter',{})})",
    );
    assert_eq!(check["counts"][0]["relation"], "different");
    assert_eq!(check["counts"][1]["relation"], "same");
    let check = pair("h('canvas',{role:'img'})", "h('canvas',{children:label})");
    assert_eq!(
        check["sides"][1]["text_inputs"].as_array().unwrap().len(),
        1
    );
}

#[test]
fn rejects_partial_trees_even_when_the_root_has_a_known_role() {
    for child in [
        "h('div',{dangerouslySetInnerHTML:label})",
        "h('img',{children:null})",
        "h('span',{...label})",
        "h('svg',{role:'img'})",
        "h('span',{role:alt})",
        "h(Other,{})",
        "opaque('img',{})",
        "label && h('div',{})",
        "[,h('div',{})]",
        "[...label]",
    ] {
        let tree = format!("h('picture',{{children:{child}}})");
        let check = pair("h('img',{})", &tree);
        assert_eq!(check["unsupported"]["side"], 1, "{child}");
        assert!(check.get("relation").is_none());
    }
}

#[test]
fn respects_all_budgets_and_exhausts_the_last_supported_switch() {
    let root = "h('img',{})";
    let tree = |n, child: &str| format!("h('picture',{{children:[{}]}})", vec![child; n].join(","));
    let choice = "h('section',{'aria-label':label})";
    assert_eq!(pair(root, &tree(8, choice))["assignments"], 256);
    let deep = (0..17).fold("null".to_owned(), |child, _| format!("[{child}]"));
    for candidate in [
        tree(9, choice),
        tree(32, root),
        tree(127, "null"),
        tree(1, &deep),
    ] {
        assert_eq!(pair(root, &candidate)["unsupported"]["reason"], "budget");
    }
}
