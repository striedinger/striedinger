//! Selected declaration boundaries, statement control flow and runtime tags.
use parity_core::{Function, Intrinsics, Language, Value, evaluate, lower_module};
use serde_json::json;

fn selected(source: &str) -> Result<Function, String> {
    lower_module(source, Language::TypeScript, Some("f"), Intrinsics::Numeric)
        .map(|lowered| lowered.function)
}

#[test]
fn selection_is_local_and_spans_are_bytes() {
    let source = "import { x } from 'é'; throw x; export const f = (v: number) => v;";
    let selected = lower_module(source, Language::TypeScript, Some("f"), Intrinsics::None).unwrap();
    assert_eq!(
        &source[selected.start as usize..selected.end as usize],
        "const f = (v: number) => v;"
    );
    assert_eq!(
        evaluate(&selected.function, &[Value::Null]).unwrap(),
        Value::Null
    );
    assert!(lower_module(source, Language::TypeScript, None, Intrinsics::None).is_err());
}

#[test]
fn selection_rejects_ambiguity_and_ambient_dependencies() {
    for source in [
        "function g(){function f(){return 0;}}",
        "function f(x:number): number; function f(x:number){return x;}",
        "function f(){return 0;} function f(){return 1;}",
        "function f(){return imported;} import {imported} from 'other';",
        "const x=0; export function f(){return x;}",
        "export let f = () => 1;",
        "export async function f(){return 1;}",
        "function f(){return Number.NaN;} const Number = {};",
        "import Math from 'x'; function f(x){return Math.abs(x);}",
        "const NaN=0; function f(){return NaN;}",
        "const f=(Number)=>Number.isFinite(0);",
        "function f(){if (false) return dangerous(); return true;}",
        "function f(){if (false) return 1;}",
        "function f(x){if (x) {const x=0;return x;} return x;}",
        "function f(x){if (x) {const y=0;} return x;}",
        "function f(x){if (x) return y;const y=0;return y;}",
        "function f(x){if (x) {const y=0; return y;} return y;}",
        "function f(x){if (x) return x;else return 1;dangerous();}",
        "function f(x){if (x) {return x;const x=0;} return x;}",
        "function f(x){if (x) return x; const undefined=0;return undefined;}",
        "function f(x){return typeof missing === 'number';}",
        "function f(x){return Math.abs(x,0);}",
        "function f(x){return Number?.isFinite(x);}",
        "function f(x){return Number.isFinite?.(x);}",
        "function f(x){return Number.isSafeInteger(...x);}",
        "function f(x){return Number.isSafeInteger<number>(x);}",
    ] {
        assert!(selected(source).is_err(), "accepted {source}");
    }
}

#[test]
fn ambient_assumptions_stay_opt_in() {
    let source = "function f(Number){return Number;}";
    assert!(lower_module(source, Language::JavaScript, None, Intrinsics::None).is_ok());
    assert!(selected(source).is_err());
    for operation in [
        "Math.abs(x)",
        "Number.NaN",
        "Number.isFinite(x)",
        "Number.isSafeInteger(x)",
    ] {
        let source = format!("function f(x){{return {operation};}}");
        assert!(selected(&source).is_ok());
        for mode in [Intrinsics::None, Intrinsics::MathMax] {
            assert!(lower_module(&source, Language::TypeScript, Some("f"), mode).is_err());
        }
    }
}

#[test]
fn branch_scopes_do_not_leak() {
    let f = selected("function f(x,y){if(x){ const z=+y; if(z) return z; return; } else if(y){const z=-y; return z;} else {return 'none';}}").unwrap();
    let call = |x, y| evaluate(&f, &[Value::Boolean(x), Value::Boolean(y)]).unwrap();
    assert_eq!(call(true, true), Value::Number(1.0_f64.to_bits()));
    assert_eq!(call(true, false), Value::Undefined);
    assert_eq!(call(false, true), Value::Number((-1.0_f64).to_bits()));
    assert_eq!(
        serde_json::to_value(call(false, false)).unwrap(),
        json!({"kind":"string","payload":"none"})
    );
}

#[test]
fn labels_cannot_become_operands_or_inputs() {
    let f = selected(r#"const f=x=>x?"\x41":"1234567890abcdef";"#).unwrap();
    let label = evaluate(&f, &[Value::Boolean(true)]).unwrap();
    assert_eq!(
        serde_json::to_value(label).unwrap(),
        json!({"kind":"string","payload":"A"})
    );
    assert!(evaluate(&f, &[label]).is_err());
    for source in [
        "const f=x=>x+'1';",
        "const f=x=>x==='red';",
        "const f=x=>'yes' ? x : 0;",
        "const f=x=>+(x?'hi':0);",
        "const f=x=>{const unused='a'+x;return x;};",
        "const f=x=>'12345678901234567';",
        "const f=x=>'é';",
        r"const f=x=>'\0';",
        r"const f=x=>'\ud800';",
    ] {
        assert!(selected(source).is_err(), "accepted {source}");
    }
    let tree = serde_json::to_value(f).unwrap();
    assert!(
        serde_json::from_value::<Function>(
            json!({"arity":1,"result":{"Unary":["+",tree["result"]]}})
        )
        .is_err()
    );
    assert!(serde_json::from_value::<Value>(json!({"kind":"string","payload":"bad\n"})).is_err());
}

#[test]
fn control_flow_cannot_bypass_ir_limits() {
    let deep = "if(x)return true;".repeat(128);
    assert!(selected(&format!("function f(x){{{deep}return false;}}")).is_err());
    let mut source = "function f(x){const v0=x;".to_owned();
    for i in 0..10 {
        use std::fmt::Write;
        write!(source, "const v{}=v{i}+v{i};", i + 1).unwrap();
    }
    source.push_str("if(x)return v10;return v10+1;}");
    assert!(selected(&source).unwrap_err().contains("4096"));
}
