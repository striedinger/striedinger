use serde_json::{Value, json};
use std::{fs, process::Command};
use tempfile::tempdir;

fn compare(original: &str, candidate: &str, expected: &str) -> Value {
    let dir = tempdir().unwrap();
    fs::write(dir.path().join("a.tsx"), original).unwrap();
    fs::write(dir.path().join("b.jsx"), candidate).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args(["jsx", "a.tsx", "b.jsx"])
        .current_dir(dir.path())
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(report["status"], expected, "{report}");
    let code = match expected {
        "SOLVER_VERIFIED" => 0,
        "NOT_EQUIVALENT" => 1,
        _ => 2,
    };
    assert_eq!(output.status.code(), Some(code));
    report
}

#[test]
fn alpha_equivalence_includes_import_aliases_and_immutable_destructuring() {
    let r = compare(
        r#"import {Text} from "ui";export function Banner({text: t,active}: Props){
        if(!active) return null;
        return <Text hidden={!active}><b>{t}</b></Text>;
    }"#,
        r#"import {Text as Label} from "ui";function Banner(props){
        return !!props.active ? <Label hidden={!props.active}><b>{props.text}</b></Label> : null;
    }"#,
        "SOLVER_VERIFIED",
    );
    assert_eq!(r["entries"][0]["name"], "Banner");
    assert_eq!(r["entries"][0]["ir"]["props"], json!(["active", "text"]));
    assert!(r["entries"][0]["query_sha256"].is_string());
}

#[test]
fn branch_witness_replays_the_exact_string_including_non_ascii_text() {
    let a = r#"function Preview({title}){return <p>{title==="🦀" ? <i>crab</i> : title}</p>}"#;
    let b = r"function Preview({title}){return <p>{title}</p>}";
    let r = compare(a, b, "NOT_EQUIVALENT");
    let c = &r["entries"][0]["counterexamples"][0];
    assert_eq!(c["props"]["title"], json!({"kind":"string","payload":"🦀"}));
    assert_eq!(c["original"]["children"][0]["tag"]["host"], "i");
    assert_eq!(c["candidate"]["children"][0]["payload"], "🦀");
    assert!(c["replay"].as_str().unwrap().contains("Node"));
}

#[test]
fn structural_and_logic_changes_are_observable_before_rendering() {
    for (a, b) in [
        ("<p/>", "<b/>"),
        ("<p a b/>", "<p b a/>"),
        ("<p>x y</p>", "<p>xy</p>"),
        ("<p>{x}{y}</p>", "<p>{y}{x}</p>"),
        ("<p hidden={!x}/>", "<p hidden={x}/>"),
        ("x && <p/>", "x ? <p/> : null"),
        ("<p>{x || y}</p>", "<p>{x}</p>"),
        ("<p>{x}</p>", "<p>{y}</p>"),
        ("<p>{x}</p>", "<p>{!!x}</p>"),
    ] {
        let f = |s: &str| format!("function View({{x,y}}){{return {s}}}");
        let r = compare(&f(a), &f(b), "NOT_EQUIVALENT");
        let c = &r["entries"][0]["counterexamples"][0];
        assert_ne!(c["original"], c["candidate"]);
    }
    let a = "import X from 'a'; function View(){return <X/>}";
    compare(a, &a.replace("'a'", "'b'"), "NOT_EQUIVALENT");
}

#[test]
fn no_effectful_or_unknown_elements_receive_credit() {
    for source in [
        "function A(){ useState();return <p/> }",
        "function A(){return <p onClick={false}/>}",
        "function A({x}){return <p ref={x}/>}",
        "function A({x}){return <p key={x}/>}",
        "function A(p){return <p {...p}/>}",
        "function A(){return <p x x/>}",
        "function A(){return <p>{get()}</p>}",
        "function A(){return <X/>}",
        "import X from 'a'; function A({X}){return <X/>}",
        "function A(){return <p></b>}",
        "function A({x=false}){return <p>{x}</p>}",
        "function A(){return <p>&amp;</p>}",
        "function A(){return <p>x\ny</p>}",
        "function A(){return <p/>} A=other;",
        "function A({x,y}){return <p>{x===y}</p>}",
        "function A({x}){return <p>{x[0]}</p>}",
        "async function A(){return <p/>}",
        "function A(){return <p>{globalThis.name}</p>}",
        "function A(){return <p>{new Date()}</p>}",
        "function A({a,b,c,d,e,f,g,h,i}){return <p>{a}{b}{c}{d}{e}{f}{g}{h}{i}</p>}",
        "function A(){return <p",
    ] {
        compare(source, source, "UNSUPPORTED");
    }
}

#[test]
fn arbitrary_string_atoms_are_distinct_and_source_never_runs() {
    let a = r#"throw new Error();function Name({x}){return <p>{x==="parity-1" ? null : x}</p>}"#;
    let b = r#"throw new Error();function Name({x}){return <p>{x!=="parity-1" ? x : null}</p>}"#;
    compare(a, b, "SOLVER_VERIFIED");
    compare(
        "function A(){return <p/>}",
        "function B(){return <p/>}",
        "UNSUPPORTED",
    );
}

#[test]
fn memoized_locals_preserve_primitive_values_and_nullish_logic() {
    let a = r#"import {useMemo as memo} from "react";
        function Card({x,y}) {
            const label = x ?? y;
            const text = memo(() => label === null ? "" : label, [label]);
            const visible = text && (x || y);
            return <p hidden={!visible} title={text}>{visible}</p>
        }"#;
    let b = r#"function Card(p) {
        const v = p.x ?? p.y, t = v !== null ? v : "";
        return <p hidden={!(t && (p.x || p.y))} title={t}>{t && (p.x || p.y)}</p>
    }"#;
    compare(a, b, "SOLVER_VERIFIED");
    compare(a, &b.replace("??", "||"), "NOT_EQUIVALENT");
    compare(a, &a.replace("[label]", "[x]"), "UNSUPPORTED");
}

#[test]
fn state_relation_allows_different_representations_and_cycles() {
    let a = r#"import {useState as state, useMemo} from 'react';
        function Toggle({title}){
            const [open,set] = state<boolean>(() => false);
            const toggle = () => set(old => !old);
            const label = useMemo(() => open ? title : "closed",[open,title]);
            return <button onClick={toggle}>{label}</button>
        }"#;
    let b = r#"import {useState} from 'react';
        function Toggle(p){
            const [mode,change] = useState("off");
            const off = mode === "off";
            return <button onClick={() => change(off ? "on" : "off")}>{off ? "closed" : p.title}</button>
        }"#;
    let r = compare(a, b, "SOLVER_VERIFIED");
    assert_eq!(r["entries"][0]["ir"]["reachable_pairs"], 2);
    compare(a, &a.replace("[open,title]", "[title]"), "UNSUPPORTED");
    let r = compare(
        a,
        &b.replace("useState(\"off\")", "useState(\"on\")"),
        "NOT_EQUIVALENT",
    );
    assert!(r["entries"][0]["counterexamples"][0]["clicks"].is_array());
}

#[test]
fn second_click_distinguishes_snapshots_and_queued_updates() {
    let a = r"import {useState} from 'react';
        function Click(){
            const [x,setX] = useState(false);
            const [y,setY] = useState(false);
            return <button onClick={() => {setX(!x);setY(x)}}>{y}</button>
        }";
    let r = compare(a, &a.replace("setY(x)", "setY(false)"), "NOT_EQUIVALENT");
    let w = &r["entries"][0]["counterexamples"][0];
    assert_eq!(w["clicks"], json!([0, 0]));
    assert_eq!(w["original"]["children"][0]["payload"], true);
    assert_eq!(w["candidate"]["children"][0]["payload"], false);
    let twice = a.replace("setX(!x);", "setX(!x);setX(!x);");
    compare(a, &twice, "SOLVER_VERIFIED");
    compare(a, &twice.replace("!x", "x => !x"), "NOT_EQUIVALENT");
}

#[test]
fn click_order_and_unreachable_combinations_matter() {
    let a = r#"import {useState} from 'react';
        function View({name}){
            const [x,set] = useState(null);
            return <div><button onClick={()=>set("ready")}/><button onClick={()=>set(v=>v==="ready"?"yes":v)}/>{x==="yes" ? name : null}</div>
        }"#;
    let r = compare(
        a,
        &a.replace("v===\"ready\"", "v===\"absent\""),
        "NOT_EQUIVALENT",
    );
    let clicks = r["entries"][0]["counterexamples"][0]["clicks"]
        .as_array()
        .unwrap();
    assert_eq!(clicks[..2], [0, 1]);
    compare(
        a,
        &a.replace("x===\"yes\"", "x===\"yes\" || x===\"never\""),
        "SOLVER_VERIFIED",
    );
}

#[test]
fn hooks_and_handlers_fail_closed() {
    let prefix =
        "import {useState,useMemo} from 'react';function A(p){const [x,set] = useState(false);";
    for body in [
        "return <button onClick={() => set(p.x)}/>}",
        "const a=p.x;return <button onClick={() => set(a)}/>}",
        "return p.x ? <button onClick={()=>set(true)}/> : null}",
        "return <button onClick={(e)=>set(e.target)}/>}",
        "return <button onClick={() => set(p => p.x)}/>}",
        "return <button onClick={() => {set(true);log()}}/>}",
        "return <button onClick={async () => set(true)}/>}",
        "return <button onClick={() => set(x => alert(x))}/>}",
        "return <button onClick={set}/>}",
        "const a=b;const b=true;return <p>{a}</p>}",
        "const a=alert();return <p/>}",
        "const y=useMemo(()=>p.y,[p.x]);return <p>{y}</p>}",
        "const z=useMemo(()=>set(true),[]);return <p/>}",
        "const [y,s]=useState(p.y);return <p/>}",
        "if (x) return null;const [y,s]=useState(false);return <p/>}",
        "let y=true;return <p>{y}</p>}",
        "const y = useEffect(() => {},[]); return <p/>}",
    ] {
        let source = format!("{prefix}{body}");
        compare(&source, &source, "UNSUPPORTED");
    }
    for prefix in [
        prefix.replace("react", "fake"),
        prefix.replace("A(p)", "A(useState)"),
        prefix.replace("import {", "import type {"),
    ] {
        let source = format!("{prefix}return <p>{{x}}</p>}}");
        compare(&source, &source, "UNSUPPORTED");
    }
}

#[test]
fn literal_partition_keeps_numbers_distinct_and_compares_both_zeros() {
    let a = "function View({x}){return <><p>{x===0 ? 0 : x}</p><><b title={42}/></></>}";
    let r = compare(a, &a.replace("x===0 ? 0 : x", "x"), "NOT_EQUIVALENT");
    assert_eq!(
        r["entries"][0]["counterexamples"][0]["props"]["x"]["payload"],
        "8000000000000000"
    );
    compare(a, &a.replace("{42}", "\"42\""), "NOT_EQUIVALENT");
    compare(
        a,
        &a.replace("<><b title={42}/></>", "<b title={42}/>"),
        "NOT_EQUIVALENT",
    );
    compare(a, &a.replace("x===0", "x===4294967296"), "UNSUPPORTED");
    let b = "function View({x}){return <p>{x===42}</p>}";
    let r = compare(
        b,
        "function View(){return <p>{false}</p>}",
        "NOT_EQUIVALENT",
    );
    assert_eq!(
        r["entries"][0]["counterexamples"][0]["props"]["x"]["payload"],
        "4045000000000000"
    );
}

#[test]
fn reachable_pair_budget_cannot_prove_a_partial_search() {
    let source = r"import {useState} from 'react'; function V(){
        const [a,A]=useState(0), [b,B]=useState(0), [c,C]=useState(0), [d,D]=useState(0);
        return <><button onClick={()=>A(a===0?1:a===1?2:0)}/>
        <button onClick={()=>B(b===0?1:b===1?2:0)}/>
        <button onClick={()=>C(c===0?1:c===1?2:0)}/>
        <button onClick={()=>D(d===0?1:d===1?2:0)}/></>}";
    let r = compare(source, source, "UNSUPPORTED");
    assert!(
        r["entries"][0]["diagnostic"]
            .as_str()
            .unwrap()
            .contains("before closure")
    );
}
