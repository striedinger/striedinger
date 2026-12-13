use parity_core::{ProjectFile, choice_checks, choice_proof};
use serde_json::{Value, json};

const SWITCH: &str = r"
import {jsx as h} from 'react/jsx-runtime';
export function Options({value:current,options:choices,onChange:send}) {
 return h('div',{children:choices.map(function row(entry){
   const pressed=entry.value===current;
   return h('button',{'aria-pressed':pressed,onClick:function click(){
     if(!pressed)send(entry.value);
   }},entry.value);
 })});
}";
const OWNER: &str = r"
import {Options as List} from './buttons';
import {Panel} from './panel';
import {useState as pair} from 'react';
import {jsx as h,jsxs as many} from 'react/jsx-runtime';
export function Page(){
 const [mode,publish]=pair('a');
 return many('main',{children:[
  h(List,{value:mode,onChange:publish,options:[{value:'a'},{value:'b'}]}),
  mode==='b'?h(Panel,{}):null
 ]});
}";

fn analyze(buttons: [&str; 2], owners: [&str; 2]) -> Value {
    let files = [0, 1].map(|i| {
        [
            ("buttons.js", buttons[i]),
            ("page.js", owners[i]),
            ("panel.js", "export function Panel(){}"),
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
    });
    json!(choice_checks(&files))
}

#[test]
fn derives_all_reachable_pairs_and_a_resolved_panel() {
    let reversed = SWITCH
        .replace("===current", "!==current")
        .replace("pressed':pressed", "pressed':!pressed")
        .replace("if(!pressed)", "if(pressed)");
    let report = analyze([SWITCH, &reversed], [OWNER; 2]);
    assert_eq!(report["truncated"], false);
    let row = &report["pairs"][0];
    assert_eq!(row["caller"]["sites"][0]["panels"][0]["path"], "panel.js");
    assert_eq!(
        row["comparison"]["outcome"],
        json!({"kind":"closed","relation":[[0,0],[1,1]]})
    );
    assert_eq!(
        row["comparison"]["machines"][0],
        row["comparison"]["machines"][1]
    );
    assert!(choice_proof(&row["comparison"].to_string()).is_ok());
    assert_eq!(analyze([SWITCH, &reversed], [OWNER; 2]), report);
}

#[test]
fn shortest_distinguishing_prefix_can_require_a_return_click() {
    let changed = OWNER.replace("'a'", "'c'");
    let report = analyze([SWITCH; 2], [OWNER, &changed]);
    let pair = &report["pairs"][0]["comparison"];
    assert_eq!(pair["labels"], json!(["a", "b", "c"]));
    assert_eq!(
        pair["outcome"],
        json!({"kind":"distinguished","clicks":[1,0],"pressed":[[true,false],[true,false]],"last_notice":[0,2]})
    );
    assert!(choice_proof(&pair.to_string()).is_err());
    for (from, to, events) in [
        ("pressed':pressed", "pressed':!pressed", json!([])),
        ("if(!pressed)", "if(pressed)", json!([0])),
        ("if(!pressed)", "", json!([0])),
        ("send(entry.value)", "send(current)", json!([1])),
    ] {
        let edit = SWITCH.replace(from, to);
        let result = analyze([SWITCH, &edit], [OWNER; 2]);
        assert_eq!(
            result["pairs"][0]["comparison"]["outcome"]["clicks"], events,
            "{to}"
        );
    }
}

#[test]
fn unsupported_shapes_never_close_a_relation() {
    for (from, to) in [
        ("send(entry.value)", "other(entry.value)"),
        ("send(entry.value)", "send(entry.label)"),
        ("send(entry.value)", "send(entry.value);effect()"),
        ("entry.value===current", "entry.value==current"),
        ("map(function row", "map(async function row"),
        ("map(function row", "map(function* row"),
        ("if(!pressed)", "if(active)"),
        ("function click()", "function click(send)"),
        ("const pressed", "entry.value=1;const pressed"),
        ("'aria-pressed':pressed", "'aria-pressed':false"),
        ("choices.map", "elsewhere.map"),
    ] {
        assert!(
            analyze([SWITCH, &SWITCH.replace(from, to)], [OWNER; 2]).is_null(),
            "{to}"
        );
    }
    for (from, to) in [
        ("pair('a')", "pair('absent')"),
        ("publish,options", "replace,options"),
        ("value:'b'", "value:'a'"),
        ("value:'b'", "value:key"),
        ("{value:'b'}", "...unknown"),
        ("value:mode", "value:other"),
        ("./buttons", "./missing"),
        ("pair('a')", "pair(initial())"),
        ("{value:'b'}", "{value:'b'},{value:'c'}"),
    ] {
        assert!(
            analyze([SWITCH; 2], [OWNER, &OWNER.replace(from, to)]).is_null(),
            "{to}"
        );
    }
}

#[test]
fn accepts_only_stable_unique_mapped_literal_values() {
    let menu = OWNER
        .replace(
            "export function Page",
            "const names=['a','b'];export function Page",
        )
        .replace(
            "[{value:'a'},{value:'b'}]",
            "names.map(function toOption(value){return {value,label:translate(value)}})",
        );
    let report = analyze([SWITCH; 2], [OWNER, &menu]);
    assert_eq!(
        report["pairs"][0]["comparison"]["outcome"]["kind"],
        "closed"
    );
    for edit in [
        menu.replace("return {value", "return {value:other"),
        menu.replace("export function", "names.reverse();export function"),
        menu.replace("['a','b']", "['a',,'b']"),
        menu.replace("return {value", "let a=1;return {value"),
    ] {
        assert!(analyze([SWITCH; 2], [OWNER, &edit]).is_null());
    }
}

#[test]
fn only_numeric_data_can_reach_the_lean_renderer() {
    let mut certificate = analyze([SWITCH, &SWITCH.replace("div", "section")], [OWNER; 2])["pairs"]
        [0]["comparison"]
        .clone();
    certificate["labels"][0] = json!("#eval unsafeOperation");
    let script = choice_proof(&certificate.to_string()).unwrap();
    assert!(!script.contains("unsafeOperation"));
    for field in ["source", "axioms", "theorem"] {
        let mut altered = certificate.clone();
        altered[field] = json!("sorry");
        assert!(choice_proof(&altered.to_string()).is_err());
    }
    for corrupt in [
        json!([]),
        json!([[0, 0], [0, 0]]),
        json!([[0, 3]]),
        json!([[-1, 0]]),
        json!([["0", "0"]]),
    ] {
        certificate["outcome"]["relation"] = corrupt;
        assert!(choice_proof(&certificate.to_string()).is_err());
    }
}
