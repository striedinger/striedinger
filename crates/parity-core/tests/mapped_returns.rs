use parity_core::host_changes;
use serde_json::{Value, json};

const BEFORE: &str = "import {jsx as h} from 'react/jsx-runtime';const xs=[0,1,2];export function View({label}){return h('div',{role:'status','aria-label':label,children:xs.map(function item(x){return h('div',{children:h('span',{})},x)})})}";
fn after() -> String {
    BEFORE.replace("role:'status',", "")
}
fn check(pair: [&str; 2]) -> Option<Value> {
    let sites = host_changes(pair).ok()?;
    let mapped = sites.first()?.mapped_return.as_ref()?;
    Some(json!(mapped))
}

#[test]
fn root_invocation_reaches_the_list_and_preserves_independent_lengths() {
    let rhs = after().replace("0,1,2", "4294967295,5");
    let row = check([BEFORE, &rhs]).unwrap();
    assert_eq!(row["props"], json!({"label":"sample"}));
    assert_eq!(row["query"], "status");
    assert_eq!(row["matches"], json!([1, 0]));
    assert_eq!(row["sides"][0]["keys"], json!([0, 1, 2]));
    assert_eq!(row["sides"][1]["keys"], json!([u32::MAX, 5]));
    assert_eq!(row["sides"][0]["item_roles"], json!(["generic", "generic"]));
    assert_eq!(check([&rhs, BEFORE]).unwrap()["matches"], json!([0, 1]));
    let changed = rhs.replace("h('span',{})", "h('button',{})");
    let row = check([BEFORE, &changed]).unwrap();
    assert_eq!(row["query"], "button");
    assert_eq!(row["matches"], json!([0, 2]));
}

#[test]
fn no_invocation_claim_for_unsafe_initialization_arguments_or_callbacks() {
    for (pattern, replacement) in [
        ("0,1,2", "0,,2"),
        ("0,1,2", ""),
        ("0,1,2", "1,1"),
        ("0,1,2", "1,other()"),
        ("0,1,2", "{}"),
        ("const xs", "export const xs"),
        ("export function", "leak(xs);export function"),
        ("export function", "export {xs};export function"),
        ("export function", "xs.map(side);export function"),
        ("{label}", "{label = effect()}"),
        ("{label}", "{[effect()]:label}"),
        ("{label}", "{label,...rest}"),
        ("{return h('div'", "{throw Error();return h('div'"),
        ("item(x){", "item(x){const y=fail();"),
        ("item(x)", "item(x=1)"),
        ("item(x)", "item(x,i,arr)"),
        ("item(x)", "item({x})"),
        ("item(x)", "item(h)"),
        ("},x)", "},label)"),
        ("},x)", "},effect())"),
        ("},x)", "},arguments[2])"),
        ("},x)", "})"),
        ("h('span',{})", "h('span',{title:effect()})"),
        ("h('span',{})", "h('span',{...spread})"),
        ("'aria-label':label", "'aria-label':label.x"),
        ("'aria-label':label", "'aria-label':unbound"),
        ("'aria-label':label", "'aria-label':label,ref:apply"),
        ("xs.map", "xs?.map"),
    ] {
        let candidate = after().replace(pattern, replacement);
        assert_ne!(after(), candidate, "{pattern}");
        for pair in [[BEFORE, candidate.as_str()], [candidate.as_str(), BEFORE]] {
            assert!(check(pair).is_none(), "{candidate}");
        }
    }
}

#[test]
fn rejects_nested_unreachable_hosts_and_equal_counts() {
    let wrap = |s: &str| s.replace("{return h('div',", "{return flag && h('div',");
    assert!(check([&wrap(BEFORE), &wrap(&after())]).is_none());
    let same = BEFORE.replace("role:'status'", "role:'generic'");
    assert!(check([&same, &after()]).is_none());
    let large = after().replace(
        "0,1,2",
        &(0..33).map(|i| i.to_string()).collect::<Vec<_>>().join(","),
    );
    assert!(check([BEFORE, &large]).is_none());
}
