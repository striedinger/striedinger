use parity_core::Dependency;
use serde_json::{Value, json};

const MANIFEST: &str = r#"{"name":"@tools/widget","version":"1.2.3","exports":{".":{"import":{"types":"./types.d.ts","default":"./lib.mjs"},"require":"./index.cjs"}}}"#;
fn inspect(source: &str) -> Value {
    json!(Dependency::inspect(MANIFEST, source).unwrap())
}

#[test]
fn import_condition_never_guesses_or_falls_back_to_main() {
    assert_eq!(Dependency::entry(MANIFEST).unwrap(), "lib.mjs");
    for invalid in [
        r#"{"main":"./a.mjs"}"#,
        r#"{"exports":"./a.js"}"#,
        r#"{"exports":{"default":"./a.mjs","import":"./b.mjs"}}"#,
        r#"{"exports":{"browser":"./a.mjs","default":"./b.mjs"}}"#,
        r#"{"exports":{".":"./a.mjs","import":"./b.mjs"}}"#,
        r#"{"exports":"./../a.mjs"}"#,
        r#"{"exports":"./node_modules/other.mjs"}"#,
        r#"{"exports":"./%2e/a.mjs"}"#,
        r#"{"exports":["./a.mjs"]}"#,
        r#"{"exports":{"require":"./a.mjs"}}"#,
    ] {
        assert!(Dependency::entry(invalid).is_err(), "{invalid}");
    }
    assert!(Dependency::inspect(MANIFEST, "export const x=x; const x=0;").is_err());
    assert!(Dependency::inspect(MANIFEST, &" ".repeat(65537)).is_err());
    assert!(Dependency::inspect(MANIFEST, &";".repeat(32769)).is_err());
}

#[test]
fn eager_initialization_follows_all_arguments_and_ignores_deferred_bodies() {
    let r = inspect("const g=f=>()=>f(); const deferred=g(()=>bad()); export {g as make};");
    assert_eq!(r["startup"], "MODEL_CHECKED");
    assert_eq!(r["factories"]["make"]["work"]["calls"], 1);
    for source in [
        "import './side.mjs';",
        "export * from './side.mjs';",
        "const x=missing;",
        "const x=f(0);const f=x=>x;",
        "const g=f=>()=>f();const deferred=g(bad())",
        "const x=Object.freeze([]); const Object={};",
        "const Map=()=>0;const x=new Map()",
        "const x=new Map([[1,,2]])",
        "const x=new Map([1])",
        "const x=[...[]];",
        "const x={a:bad(),a:1};",
        "const x={get a(){return 1}}",
        "const x={__proto__:null}",
        "const x=Object.freeze({});",
        "const x=new Uint8Array(-1)",
        "const x=new Int32Array(1.5)",
        "const x=new Uint8Array(65537)",
        "const x=new Uint8Array(32769),y=new Uint8Array(32768)",
        "const x=new Int32Array(8).fill(1n)",
        "const x=await 1;",
        "const f=x=>f(x);f(0)",
        "const f=x=>{throw x};f(0)",
        "const f=async x=>()=>x;f(0)",
    ] {
        let r = inspect(source);
        assert_eq!(r["startup"], "UNSUPPORTED", "{source}");
        assert!(r["blocked"].is_array());
        assert_eq!(r["factories"], json!({}));
    }
}

#[test]
fn fresh_writes_never_extend_to_caller_or_previous_invocation() {
    let r = inspect(
        r"
    const helper=x=>{const g=()=>x();g.fetch=()=>x;return g};
    const cached=helper(null);
    export const make=x=>{const g=helper(x);const f=g.fetch;return function(){return f()}}
    ",
    );
    assert_eq!(r["startup"], "MODEL_CHECKED");
    assert_eq!(r["factories"]["make"]["work"]["writes"], 1);
    for body in [
        "x()",
        "x.value",
        "x.value=0",
        "cache.v=1",
        "Object.freeze(cache)",
        "const y=cache;y.v=1",
        "const f=()=>0;f.name=1",
        "const f=()=>0;f.__proto__=null",
        "const f=()=>0;f.caller=0",
        "const f=()=>0;const q=f.value",
        "const y=Object.create(x)",
        "typeof x==='function'? x():()=>0",
        "let n=3; n=4",
        "const y=new Int32Array(x)",
        "const n=()=>0;const a=n.x",
        "throw x",
        "const y=()=>0;Object.freeze(y)",
        "const o={ [x]:1 }",
        "const Map=()=>1;const y=new Map()",
    ] {
        let source = format!("const cache=()=>0;export const make=x=>{{{body};return ()=>x}}");
        let r = inspect(&source);
        assert_eq!(r["startup"], "MODEL_CHECKED", "{body}");
        assert_eq!(r["factories"], json!({}), "{body}");
    }
    for params in ["x=bad()", "{x}", "...x", "x,y"] {
        let r = inspect(&format!("export const make=({params})=>()=>x"));
        assert_eq!(r["factories"], json!({}));
    }
}

#[test]
fn bounded_array_fill_requires_identical_induction_and_fresh_receiver() {
    let source = "const repeat=(limit,item)=>{let a=[];for(let i=0;i<limit;i++)a.push(item);return a};export const make=x=>{const a=repeat(16,x);return ()=>a}";
    assert_eq!(
        inspect(source)["factories"]["make"]["work"]["iterations"],
        16
    );
    for (from, to) in [
        ("i++", "i--"),
        ("i<limit", "i<=limit"),
        ("i<limit", "i<item"),
        ("i++", "limit++"),
        ("i=0", "i=1"),
        ("a=[]", "a=item"),
        ("a.push(item)", "item.push(item)"),
        ("push(item)", "push(item())"),
        ("16,x", "65537,x"),
        ("16,x", "x,x"),
        ("16,x", "1.5,x"),
    ] {
        let r = inspect(&source.replace(from, to));
        assert_eq!(r["factories"], json!({}), "{to}");
    }
}
