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
