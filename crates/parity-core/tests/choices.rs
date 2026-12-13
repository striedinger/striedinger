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
    checks(buttons, owners, ["export function Panel(){}"; 2]).0
}

fn checks(buttons: [&str; 2], owners: [&str; 2], panels: [&str; 2]) -> (Value, Value) {
    let (choices, checks, _) =
        analyze_modules(buttons, owners, panels, ["export function release(){}"; 2]);
    (choices, checks)
}

fn analyze_modules(
    buttons: [&str; 2],
    owners: [&str; 2],
    panels: [&str; 2],
    helpers: [&str; 2],
) -> (Value, Value, Value) {
    let files = [0, 1].map(|i| {
        [
            ("buttons.js", buttons[i]),
            ("page.js", owners[i]),
            ("panel.js", panels[i]),
            ("release.js", helpers[i]),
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
    let choices = choice_checks(&files);
    let checks = choices.as_ref().and_then(|c| c.panel_checks(&files));
    let resources = checks
        .as_ref()
        .map_or_else(Value::default, |c| json!(c.resource_checks()));
    (json!(choices), json!(checks), resources)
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

const ASYNC_PANEL: &str = r"
import {useEffect as setup, useRef as ref, useState} from 'react';
import {release as free} from './release';
export function Panel() {
 const current=ref(false);
 const saved=ref(null);
 const ticket=ref(0);
 const [value,set]=useState(null);
 setup(function show(){
   current.current=true;
   return function close(){current.current=false;};
 },[]);
 async function start() {
   const n=ticket.current;
   try {
     const opened=await resource();
     if(!current.current){free([opened]);return;}
     saved.current=opened;
     set(opened);
   } catch {}
 }
 return null;
}";

fn panel_change(edit: &str) -> Value {
    checks([SWITCH; 2], [OWNER; 2], [ASYNC_PANEL, edit]).1["pairs"][0].clone()
}

#[test]
fn tracks_the_old_callback_through_remount_and_detects_child_only_changes() {
    let row = panel_change(&ASYNC_PANEL.replace("current.current=false", "current.current=true"));
    assert_eq!(
        row["presence"]["schedules"],
        json!([
            {"clicks":[1],"request_after":1,"cleanup_after":null,"remounted":false},
            {"clicks":[1,0],"request_after":1,"cleanup_after":2,"remounted":false},
            {"clicks":[1,0,1],"request_after":1,"cleanup_after":2,"remounted":true}
        ])
    );
    let pending = &row["pending"];
    assert_eq!(pending["sites"][0]["guard"]["export"], "release");
    assert_eq!(
        pending["outcomes"],
        json!([
            {"schedule":0,"equal":null,"early_return":[false,false]},
            {"schedule":1,"equal":null,"early_return":[true,false]},
            {"schedule":2,"equal":null,"early_return":[true,false]}
        ])
    );
    let removed =
        panel_change(&ASYNC_PANEL.replace("if(!current.current){free([opened]);return;}", ""));
    assert_eq!(removed["pending"]["outcomes"], pending["outcomes"]);
    assert!(removed["pending"]["sites"][1]["guard"].is_null());
}

#[test]
fn extra_comparison_has_explicit_inputs_and_short_circuits_on_cleanup() {
    let a = ASYNC_PANEL.replace("!current.current", "!current.current || n!==ticket.current");
    let b = a.replace("n!==ticket", "n===ticket");
    let (_, report) = checks([SWITCH; 2], [OWNER; 2], [&a, &b]);
    let outcomes = &report["pairs"][0]["pending"]["outcomes"];
    assert_eq!(
        outcomes[0],
        json!({"schedule":0,"equal":false,"early_return":[true,false]})
    );
    assert_eq!(
        outcomes[1],
        json!({"schedule":0,"equal":true,"early_return":[false,true]})
    );
    for i in 2..6 {
        assert_eq!(outcomes[i]["early_return"], json!([true, true]));
    }
}

#[test]
fn closed_choices_do_not_imply_matching_panels_or_reachable_requests() {
    let diff = OWNER.replace("mode==='b'", "mode==='a'");
    let (choices, report) = checks([SWITCH; 2], [OWNER, &diff], [ASYNC_PANEL; 2]);
    assert_eq!(
        choices["pairs"][0]["comparison"]["outcome"]["kind"],
        "closed"
    );
    assert_eq!(
        report["pairs"][0]["presence"],
        json!({"kind":"distinguished","clicks":[],"present":[false,true]})
    );
    assert!(report["pairs"][0]["pending"].is_null());
    let diff = OWNER.replace("mode==='b'", "mode==='c'");
    let (_, report) = checks([SWITCH; 2], [OWNER, &diff], [ASYNC_PANEL; 2]);
    assert_eq!(report["pairs"][0]["presence"]["clicks"], json!([1]));
    let inert = SWITCH.replace("send(entry.value)", "send(current)");
    let (_, report) = checks(
        [&inert; 2],
        [OWNER; 2],
        [ASYNC_PANEL, &ASYNC_PANEL.replace("Panel()", "Panel( )")],
    );
    assert_eq!(report["pairs"][0]["presence"]["schedules"], json!([]));
    assert!(report["pairs"][0]["pending"].is_null());
}

#[test]
fn rejects_ambiguous_panels_and_unmodeled_ref_or_await_behavior() {
    let repeated = OWNER.replace("mode==='b'?", "mode==='a'?h(Panel,{}):null,mode==='b'?");
    let (_, report) = checks([SWITCH; 2], [OWNER, &repeated], [ASYNC_PANEL; 2]);
    assert_eq!(report["skipped"], 1);
    assert_eq!(report["pairs"], json!([]));
    for (before, after) in [
        ("'react'", "'other'"),
        ("setup(function", "setup(async function"),
        ("},[]", "},[value]"),
        ("const n=", "escape(current);const n="),
        ("current.current=false", "ticket.current=false"),
        ("function close()", "function close(current)"),
        ("if(!current.current)", "if(!current?.current)"),
        (
            "if(!current.current)",
            "if(!current.current || arbitrary())",
        ),
        ("[opened]", "[value]"),
        ("./release", "./unknown"),
        ("free([opened])", "other([opened])"),
        ("return;}", "return free();}"),
        ("saved.current=opened", "saved.current=value"),
        ("set(opened)", "set(value)"),
        ("set(opened)", "set?.(opened)"),
        ("await resource()", "await resource?.()"),
        ("catch {}", "finally {free([value])}"),
    ] {
        let report = panel_change(&ASYNC_PANEL.replace(before, after));
        assert!(!report.is_null() && report["pending"].is_null(), "{after}");
    }
}

#[test]
fn panel_proofs_require_complete_data_only_models() {
    let report =
        panel_change(&ASYNC_PANEL.replace("current.current=false", "current.current=true"));
    let model = &report["certificate"];
    assert!(
        parity_core::panel_proof(&model.to_string())
            .unwrap()
            .contains(".guarded true false false none")
    );
    for key in ["extra", "cleanup", "kind"] {
        let mut invalid = model.clone();
        invalid["models"][1]["handler"]
            .as_object_mut()
            .unwrap()
            .remove(key);
        assert!(parity_core::panel_proof(&invalid.to_string()).is_err());
    }
    for edit in [
        json!({"kind":"unknown"}),
        json!({"kind":"retain","cleanup":true}),
        json!({"kind":"#eval panic!"}),
    ] {
        let mut invalid = model.clone();
        invalid["models"][1]["handler"] = edit;
        assert!(parity_core::panel_proof(&invalid.to_string()).is_err());
    }
    for slots in [
        json!([true, true]),
        json!([false]),
        json!([true, false, false]),
    ] {
        let mut invalid = model.clone();
        invalid["models"][0]["selects"] = slots;
        assert!(parity_core::panel_proof(&invalid.to_string()).is_err());
    }
}

const DISPOSE: &str = r"export function release(items) {
  for(const item of items){
    for(const track of item?.getTracks() ?? []) { track.stop(); }
  }
}";

fn owning_panel() -> String {
    ASYNC_PANEL.replace(
        "current.current=false;",
        "current.current=false;free([saved.current]);saved.current=null;set(null);",
    )
}

fn resources(panel: &str, helper: &str) -> Value {
    let base = owning_panel();
    analyze_modules([SWITCH; 2], [OWNER; 2], [&base, panel], [DISPOSE, helper]).2
}

#[test]
fn matching_models_can_both_lose_the_first_granted_resource() {
    let report = resources(&owning_panel(), DISPOSE);
    let row = &report[0];
    assert_eq!(row["certificate"]["complete"], json!([false, false]));
    assert!(row["first_difference"].is_null());
    assert_eq!(row["first_incomplete"], json!([15, 15]));
    let schedules = row["schedules"].as_array().unwrap();
    assert_eq!(schedules.len(), 28);
    let gaps: Vec<_> = schedules
        .iter()
        .filter(|s| s["traces"][0]["missing"] != json!([]))
        .collect();
    assert_eq!(gaps.len(), 2);
    for (i, case) in gaps.iter().enumerate() {
        assert_eq!(case["grants"], json!([true, true]));
        assert_eq!(case["order"], json!([i, 1 - i]));
        assert_eq!(case["leave_after"], 2);
        assert_eq!(case["traces"][0]["missing"], json!([[i, 0], [i, 1]]));
        assert_eq!(
            case["traces"][0]["stops"],
            json!([[2, 1 - i, 0], [2, 1 - i, 1]])
        );
    }
}

#[test]
fn catches_changed_helpers_and_dropped_cleanup_through_unchanged_callers() {
    let panel = owning_panel();
    for (helper, stops) in [
        ("export function release(items){}".to_owned(), json!([])),
        (
            DISPOSE.replace("track.stop();", "track.stop();break;"),
            json!([[1, 0, 0]]),
        ),
        (
            DISPOSE.replace("track.stop();", "track.stop();track.stop();"),
            json!([[1, 0, 0], [1, 0, 0], [1, 0, 1], [1, 0, 1]]),
        ),
    ] {
        let report = resources(&panel, &helper);
        assert_eq!(report[0]["first_difference"], 2);
        assert_eq!(report[0]["schedules"][2]["traces"][1]["stops"], stops);
    }
    let removed = resources(&panel.replace("free([saved.current]);", ""), DISPOSE);
    assert_eq!(removed[0]["first_difference"], 3);
    assert_eq!(
        removed[0]["schedules"][3]["traces"][1]["missing"],
        json!([[0, 0], [0, 1]])
    );
}

#[test]
fn rejects_unsupported_track_iteration_and_untracked_ownership() {
    let panel = owning_panel();
    for (from, to) in [
        ("track.stop()", "other.stop()"),
        ("track.stop()", "track.stop(1)"),
        ("track.stop()", "track?.stop()"),
        ("of items", "of other"),
        ("item?.getTracks()", "item.getTracks()"),
        ("[]", "[extra]"),
        ("for(const track", "for await(const track"),
        ("function release", "async function release"),
        ("track.stop();", "track.stop();effect();"),
        ("track.stop();", "if(flag)track.stop();"),
    ] {
        assert_eq!(
            resources(&panel, &DISPOSE.replace(from, to)),
            json!([]),
            "{to}"
        );
    }
    for edit in [
        panel.replace("free([saved.current])", "free([ticket.current])"),
        panel.replace("saved.current=null", "saved.current=value"),
        panel.replace("set(opened);", "set(opened);saved.current=null;"),
        panel.replace("catch {}", "catch {unknown();}"),
        panel.replace("set(opened);", "set(opened);free([opened]);"),
        panel.replace("set(opened);", "set(opened);await escape(opened);"),
        panel.replace("free([saved.current])", "other([saved.current])"),
    ] {
        assert_eq!(resources(&edit, DISPOSE), json!([]));
    }
}

#[test]
fn choice_pairs_follow_mapped_named_imports_even_when_only_provider_changes() {
    let source = format!(
        "import {{keys as names}} from './release';{}",
        OWNER.replace(
            "[{value:'a'},{value:'b'}]",
            "names.map(function row(key){return {value:key}})"
        )
    );
    let provider = "export const keys = ['a','b'];";
    let changed = "export const keys = ['b','a'];";
    let compare =
        |right: &str| analyze_modules([SWITCH; 2], [&source; 2], [""; 2], [provider, right]).0;
    let report = compare(changed);
    let pair = &report["pairs"][0];
    let sites = &pair["caller"]["sites"];
    assert_eq!(pair["comparison"]["outcome"]["clicks"], json!([]));
    for (index, data) in [provider, changed].iter().enumerate() {
        let item = &sites[index]["provider"];
        assert_eq!(item["sha256"], parity_core::sha256(data.as_bytes()));
        assert_eq!(item["path"], "release.js");
        assert_eq!(item["export"], "keys");
        assert_eq!(item["literals"], json!([20, 29]));
    }
    assert!(compare(provider).is_null());
    for invalid in [
        "export let keys=['a','b']",
        "export const other=['a','b']",
        "export const keys=['a','a']",
        "export const keys=['a',,'b']",
        "export const keys=['a',...others]",
        "export const keys=['a',call()]",
        "export const keys=['a','b']; keys.reverse()",
        "export {keys} from './unknown'",
        "export default ['a','b']",
    ] {
        assert!(compare(invalid).is_null(), "{invalid}");
    }
}
