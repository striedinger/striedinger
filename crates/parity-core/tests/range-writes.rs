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

fn replay(a: &str, b: &str) -> Value {
    let rows = host_changes([a, b]).unwrap();
    let [row] = rows.as_slice() else {
        panic!("expected one host change")
    };
    json!(row.range_write.as_ref().expect("static link").replay)
}

#[test]
fn interprets_the_argument_in_the_selected_lexical_environment() {
    let effect = "let count=1;function tick(){ if (!node) return; const delta=value?2:0;count=count+delta;node.parentElement.setAttribute('aria-valuenow',String(Math.round(count+0.5)));}requestAnimationFrame(tick);";
    let a = view(BEFORE, effect);
    let b = view(AFTER, effect);
    let result = replay(&a, &b);
    assert_eq!(result["prop"], "value");
    for (i, write) in [2, 4].into_iter().enumerate() {
        let sides = &result["cases"][i]["sides"];
        for side in [0, 1] {
            let frame = &sides[side]["frames"][0];
            assert_eq!(frame["write"], write);
            assert_eq!(frame["observed"], if side == 0 { write } else { 4 });
            assert!(frame["rescheduled"].is_null());
        }
    }
    let reversed = replay(&b, &a);
    assert_eq!(
        reversed["cases"][0]["sides"][1],
        result["cases"][0]["sides"][0]
    );
    let fixed = |layout| {
        view(layout, effect)
            .replace("{value}", "{}")
            .replace("[value]", "[]")
            .replace("value?2:0", "false?unknown():0")
    };
    let constant = replay(&fixed(BEFORE), &fixed(AFTER));
    assert_eq!(constant["cases"][0]["input"], json!({"kind":"empty"}));
    assert_eq!(constant["cases"][0]["sides"][0]["frames"][0]["write"], 2);
}

#[test]
fn refuses_partial_replays_and_keeps_the_static_warning() {
    for prefix in [
        "if(value)return;",
        "throw 0;",
        "const String=1;",
        "if(!value)unknown();",
        "const x=3;x=4;",
        "const x=x;",
        "while(false){}",
        "requestAnimationFrame(tick);requestAnimationFrame(tick);",
        "const x=1/0;",
        "const x=Math.log10(2);",
        "node.parentElement.setAttribute('id',String(value));",
    ] {
        let code = format!("function tick(){{{prefix}{SET}}}requestAnimationFrame(tick);");
        assert!(
            replay(&view(BEFORE, &code), &view(AFTER, &code)).is_null(),
            "{prefix}"
        );
    }
    for prefix in [
        "return;",
        "const pending=requestAnimationFrame(tick);",
        "throw 0;",
    ] {
        let code = format!("function tick(){{{SET}}}{prefix}requestAnimationFrame(tick);");
        assert!(
            replay(&view(BEFORE, &code), &view(AFTER, &code)).is_null(),
            "{prefix}"
        );
    }
    let code = format!("function tick(){{{SET}}}requestAnimationFrame(tick);");
    let renamed = view(AFTER, &code).replace("{value}", "{level:value}");
    assert!(replay(&view(BEFORE, &code), &renamed).is_null());
    for expr in ["value+1", "value/3", "-1", "value?0:0.5"] {
        let edit = code.replace("String(value)", &format!("String({expr})"));
        assert!(
            replay(&view(BEFORE, &edit), &view(AFTER, &edit)).is_null(),
            "{expr}"
        );
    }
}

fn audio(layout: &str) -> String {
    let effect = "
        const canvas=screen.current;
        const ctx=canvas?.getContext('2d');
        if(!ctx)return;
        const audio=new AudioContext();
        const input=audio.createMediaStreamSource(value);
        const device=audio.createAnalyser();
        device.fftSize=32;
        input.connect(device);
        const data=new Float32Array(device.fftSize);
        let previous=0;
        function draw(){
            device.getFloatTimeDomainData(data);
            let sum=0;
            for(const [i,x] of data.entries()){
                const item=x*i;
                sum=sum+item;
            }
            previous=Math.max(sum/496,previous*0.7);
            node.parentElement.setAttribute('aria-valuenow',String(Math.round(previous*10)));
            requestAnimationFrame(draw);
        }
        requestAnimationFrame(draw);
        return function cleanup(){unknown()};";
    view(&format!("[h('canvas',{{ref:screen}}),{layout}]"), effect)
        .replace("const bar", "const screen=r(null);const bar")
}

#[test]
fn runs_the_sample_loop_preserving_only_captured_frame_state() {
    let a = audio(BEFORE);
    let b = audio(AFTER);
    let result = replay(&a, &b);
    let case = &result["cases"][0];
    assert_eq!(case["input"], json!({"kind":"audio","samples":[0,1,0]}));
    for (frame, n) in [0, 10, 7].into_iter().enumerate() {
        for side in [0, 1] {
            let event = &case["sides"][side]["frames"][frame];
            assert_eq!(event["buffer_length"], 32);
            assert_eq!(event["write"], n);
            assert_eq!(event["observed"], if side == 0 { n } else { 4 });
            assert!(event["rescheduled"].is_array());
        }
    }
    for (before, after) in [
        ("'canvas'", "'div'"),
        ("ref:screen", "title:screen"),
        ("input.connect(device);", ""),
        ("fftSize=32", "fftSize=4096"),
        ("fftSize=32", "fftSize=31"),
        ("function draw()", "function draw(timestamp)"),
        ("requestAnimationFrame(draw);\n        }", "}"),
        ("const item=x*i;", "const item=x*i;if(x)return;"),
        (
            "sum=sum+item;",
            "for(const [j,y] of data.entries()){for(const [k,z] of data.entries()){for(const [l,w] of data.entries()){sum=sum+item;}}}",
        ),
        ("previous*0.7", "previous*2"),
    ] {
        assert!(
            replay(&a.replace(before, after), &b.replace(before, after)).is_null(),
            "{before} => {after}"
        );
    }
}

const PARENT: &str = r"
import {useState as state} from 'react';
import {jsx as el,jsxs as list} from 'react/jsx-runtime';
import {Screen as Target} from './scope';
import {useLive as useChannel} from './provider';
import {Start as Button} from '../start';
export function Parent(){
 const [stream,update]=state(null);
 const recorder=useChannel();
 async function open(){
   try {
     const input=await navigator.mediaDevices.getUserMedia({audio:true});
     if(cancelled())return;
     update(input);
     recorder.begin(input);
   } catch(error){failed(error)}
 }
 const active=recorder.mode!=='ready';
 return list('div',{children:[
   active && stream ? el(Target,{value:stream}):null,
   active?null:el(Button,{onClick:function(){void open()}})
 ]});
}
";
const BUTTON: &str = r"
import {jsx as el} from 'react/jsx-runtime';
export function Start({onClick:launch}){return el('button',{onClick:launch})}
";
const HOOK: &str = r"
import {useState as cell} from 'react';
export function useLive(){
 const [phase,setPhase]=cell('ready');
 function start(data){attach(data);setPhase('live')}
 return {mode:phase,begin:start}
}
";

fn paths(parents: [&str; 2], buttons: [&str; 2], hooks: [&str; 2], extra: Option<&str>) -> Value {
    let [a, b] = [BEFORE, AFTER].map(audio);
    let rows = host_changes([&a, &b]).unwrap();
    let trees = [0, 1].map(|i| {
        let mut files = std::collections::BTreeMap::new();
        for (path, text) in [
            ("src/scope.js", [a.as_str(), b.as_str()][i]),
            ("src/panel.js", parents[i]),
            ("start.js", buttons[i]),
            ("src/provider.js", hooks[i]),
        ] {
            files.insert(
                path.to_owned(),
                parity_core::ProjectFile {
                    path,
                    text: Some(text),
                },
            );
        }
        if i == 1
            && let Some(path) = extra
        {
            files.insert(
                path.to_owned(),
                parity_core::ProjectFile {
                    path,
                    text: Some("changed"),
                },
            );
        }
        files
    });
    json!(rows[0].frame_paths("src/scope.js", &trees))
}

#[test]
fn resolves_the_button_and_custom_hook_across_unchanged_modules() {
    let result = paths([PARENT; 2], [BUTTON; 2], [HOOK; 2], None);
    assert_eq!(result["skipped"], 0);
    let path = &result["paths"][0];
    assert_eq!(path["button"]["module"]["path"], "start.js");
    assert_eq!(path["hook"]["module"]["export"], "useLive");
    assert_eq!(path["hook"]["field"], "mode");
    assert_eq!(path["hook"]["method"], "begin");
    assert_eq!(
        path["projections"],
        json!([
            {"stream":false,"state":"ready","trigger":true,"child":false},
            {"stream":true,"state":"ready","trigger":true,"child":false},
            {"stream":false,"state":"live","trigger":false,"child":false},
            {"stream":true,"state":"live","trigger":false,"child":true}
        ])
    );
    assert_eq!(path["handler"]["early_exits"].as_array().unwrap().len(), 1);
    assert!(path["handler"]["retained"].is_null());
    assert!(paths([PARENT; 2], [BUTTON; 2], [HOOK; 2], Some("src/scope.js")).is_null());
    for file in [
        "src/provider/index.js",
        "src/scope/index.js",
        "start/index.js",
    ] {
        assert_eq!(
            paths([PARENT; 2], [BUTTON; 2], [HOOK; 2], Some(file))["paths"],
            json!([])
        );
    }
}

#[test]
fn withholds_paths_for_ambiguous_or_unlinked_event_and_state_updates() {
    for (from, to) in [
        ("state(null)", "state(0)"),
        ("value:stream", "value:other"),
        ("open(){", "open(){const navigator=custom;"),
        ("update(input)", "update(other)"),
        ("recorder.begin(input)", "recorder.begin(other)"),
        ("recorder.begin(input)", "other.begin(input)"),
        ("active &&", "active ||"),
        ("active?null", "other?null"),
        ("void open()", "void open(1)"),
        ("await navigator", "navigator"),
        ("recorder.mode!==", "recorder.mode==="),
        (
            "recorder.mode!==",
            "recorder.mode='live';const other=recorder.mode!==",
        ),
        ("if(cancelled())return;", "if(cancelled())log();"),
        ("useChannel();", "useChannel();recorder.begin=replace;"),
        ("el(Target", "el(Other"),
        ("el(Button", "el('button'"),
    ] {
        let edit = PARENT.replace(from, to);
        assert_eq!(
            paths([&edit; 2], [BUTTON; 2], [HOOK; 2], None)["paths"],
            json!([]),
            "{to}"
        );
    }
    for (from, to) in [
        ("setPhase('live')", "setPhase('ready')"),
        ("setPhase('live')", "other('live')"),
        ("mode:phase", "other:phase"),
        ("begin:start", "begin:stop"),
        ("cell('ready')", "cell('stopped')"),
    ] {
        let edit = HOOK.replace(from, to);
        assert_eq!(
            paths([PARENT; 2], [BUTTON; 2], [&edit; 2], None)["paths"],
            json!([]),
            "{to}"
        );
    }
    let changed = BUTTON.replace("onClick:launch})}", "onClick:other})}");
    assert_eq!(
        paths([PARENT; 2], [&changed; 2], [HOOK; 2], None)["paths"],
        json!([])
    );
    for row in [
        paths(
            [PARENT, &format!("{PARENT} ")],
            [BUTTON; 2],
            [HOOK; 2],
            None,
        ),
        paths(
            [PARENT; 2],
            [BUTTON, &format!("{BUTTON} ")],
            [HOOK; 2],
            None,
        ),
        paths([PARENT; 2], [BUTTON; 2], [HOOK, &format!("{HOOK} ")], None),
    ] {
        assert_eq!(row["paths"], json!([]));
        assert_eq!(row["skipped"], 1);
    }
}
