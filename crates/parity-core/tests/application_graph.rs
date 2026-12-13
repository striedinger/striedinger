//! Closed module initialization, cross-module contracts and exact string predicates.
use parity_core::{
    Application, Comparison, Entry, Intrinsics, Language, ModuleSource, Value, evaluate,
};

fn snapshot<'a>(sources: &[(&str, &'a str)]) -> Application<'a> {
    Application::new(
        sources
            .iter()
            .map(|(path, text)| {
                (
                    String::from(*path),
                    ModuleSource {
                        text,
                        language: Language::TypeScript,
                    },
                )
            })
            .collect(),
        Intrinsics::Numeric,
    )
}

fn pair(left: &str, right: &str, dep: &str) -> Result<Entry, String> {
    let mut a = snapshot(&[("app.js", left), ("dep.js", dep)]);
    let mut b = snapshot(&[("app.js", right), ("dep.js", dep)]);
    let Comparison::Exports(mut entries) = a.compare(&mut b, "app.js", true)? else {
        panic!()
    };
    entries.remove("run").unwrap()
}

#[test]
fn initialization_and_binding_checks_precede_inlining() {
    let good = "export const value=x=>x;";
    for source in [
        "throw 0;export const run=x=>x;",
        "const config=effect();export const run=x=>x;",
        "export default run;const run=x=>x;",
        "import './dep.js';export const run=x=>x;",
        "import {value} from '../dep.js';export const run=x=>value(x);",
        "import {value} from './dep';export const run=x=>value(x);",
        "import {value} from 'lib';export const run=x=>value(x);",
        "import type {value} from './dep.js';export const run=x=>value(x);",
        "import {value} from './dep.js';export const run=value=>value(1);",
        "import {value} from './dep.js';export const run=x=>value(x,x);",
        "import {value} from './app.js';export const run=x=>value(x);",
        "import {other} from './dep.js';export const run=x=>x;",
        "import * as api from './dep.js';export const run=x=>api.value(x);",
        "export const run=x=>import('./dep.js');",
        "export const run=x=>{const v=foo();return x;};",
    ] {
        assert!(pair(source, source, good).is_err(), "{source}");
    }
}

#[test]
fn even_unused_arguments_must_satisfy_the_imported_primitive_contract() {
    let source = "import {value} from './dep.js';export const run=x=>value(x)+x.n;";
    let dependency = "export function value(x){const coerced=+x;return 0;}";
    assert!(pair(source, source, dependency).is_err());
    let safe = "import {value} from './dep.js';export const run=x=>value(x.n)+x.n;";
    assert!(pair(safe, safe, dependency).is_ok());
}

#[test]
fn cycles_side_effects_and_missing_transitive_exports_fail_closed() {
    let source = "import {value} from './dep.js';export const run=x=>value(x);";
    for dependency in [
        "import {run} from './app.js';export const value=x=>run(x);",
        "import {f} from './other.js';export const value=x=>f(x);",
        "export function value(x){return x;} value=()=>0;",
        "export const value=x=>x;throw 1;",
        "export const value=x=>x?.field;",
        "export const value=x=>x==='yes';",
    ] {
        assert!(pair(source, source, dependency).is_err(), "{dependency}");
    }
}

#[test]
fn strict_string_partition_preserves_both_classes() {
    let source = "function helper(d){return d==='up';} export const run=(x,d)=>helper(d)?x:-x;";
    let replacement = "export const run=(y,s)=>'up'!==s?-y:y;";
    let entry = pair(source, replacement, "").unwrap();
    let layout = entry.layout.unwrap();
    assert_eq!(String::from(layout.predicates()[&1]), "up");
    for f in &entry.components[0] {
        for positive in [true, false] {
            let result =
                evaluate(&f.function, &[Value::Number(0), Value::Boolean(positive)]).unwrap();
            assert_eq!(result, Value::Number(if positive { 0 } else { 1 << 63 }));
        }
    }
}

#[test]
fn no_boolean_surrogate_can_leak_into_general_string_semantics() {
    let a = "export const run=x=>x==='up';";
    for expr in [
        "x",
        "x+1",
        "!x",
        "x==='down'",
        "x=='up'",
        "x==='up'||x==='down'",
        "x==='up'?x:0",
        "x?.n",
        "x==='up' && +x",
        "(x==='up')==='up'",
    ] {
        let b = format!("export const run=x=>{expr};");
        assert!(pair(a, &b, "").is_err(), "accepted {expr}");
    }
    let eager = "export function run(x){const ignored=x+x;return x==='up';}";
    assert!(pair(a, eager, "").is_err());
}

#[test]
fn module_constants_obey_initialization_order_and_keep_their_kind() {
    let source = "import {limit as max} from './dep.js';const step=2;const cap=max*step;export const run=x=>x>=cap;";
    let equivalent = "export const run=n=>n>=20;";
    let entry = pair(source, equivalent, "export const limit=10;").unwrap();
    assert_eq!(
        entry.components[0][0].function,
        entry.components[0][1].function
    );
    for bad in [
        "const y=z; const z=1; export const run=x=>x;",
        "const y=y; export const run=x=>x;",
        "const y=read(); export const run=x=>x;",
        "const y=1; export function run(x){const y=y;return y;}",
        "const y=1; export function run(x){const z=y;const y=3;return z;}",
        "const y=1; export const run=x=>y();",
        "let y=1;export const run=x=>y;",
        "const y={k:effect()};export const run=x=>x;",
        "const y='1'+1; export const run=x=>y;",
        "import {limit} from './dep.js'; export const run=x=>limit();",
    ] {
        assert!(pair(bad, bad, "export const limit=42;").is_err(), "{bad}");
    }
    assert!(pair("export const run=1;", "export const run=()=>1;", "").is_err());
}

#[test]
fn constants_preserve_number_rounding_and_parameter_shadowing() {
    let a = "const k=9007199254740992;export const run=(x)=>k+1-k;";
    let b = "export const run=(x)=>0;";
    let entry = pair(a, b, "").unwrap();
    assert_eq!(
        evaluate(&entry.components[0][0].function, &[Value::Null]).unwrap(),
        Value::Number(0)
    );
    let shadow = pair(
        "const k=42;export const run=k=>k;",
        "export const run=x=>x;",
        "",
    )
    .unwrap();
    assert_eq!(
        shadow.components[0][0].function,
        shadow.components[0][1].function
    );
}

#[test]
fn literal_tables_can_initialize_but_cannot_escape_or_execute_code() {
    let data = "const table={x:[-1,'ok'],y:{a:true}} as const;export const run=x=>x;";
    assert!(pair(data, data, "").is_ok());
    for init in [
        "{[effect()]:1}",
        "{get x(){return 1;}}",
        "{...other}",
        "[...xs]",
        "[effect()]",
        "{x:{y:read()}}",
    ] {
        let source = format!("const table={init};export const run=x=>x;");
        assert!(pair(&source, &source, "").is_err(), "{source}");
    }
    for body in ["table", "table.x", "table[x]", "!!table"] {
        let source = format!("const table={{x:1}};export const run=x=>{body};");
        assert!(pair(&source, &source, "").is_err());
    }
}
