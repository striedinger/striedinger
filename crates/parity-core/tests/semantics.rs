//! Adversarial semantic and end-to-end regression checks.
use parity_core::{Domain, Language, Value, counterexamples, evaluate, lower, obligation};
use std::fmt::Write;

fn function(body: &str) -> parity_core::Function {
    lower(
        &format!("const f = (x: number, y: number) => {body};"),
        Language::TypeScript,
        true,
    )
    .unwrap()
}
fn number(n: f64) -> Value {
    Value::Number(n.to_bits())
}

#[test]
fn mandatory_negative_examples() {
    for (left, right) in [
        ("x || 100", "x ?? 100"),
        ("x > y ? x : y", "Math.max(x,y)"),
        ("(x+1)-1", "x"),
    ] {
        let witnesses = counterexamples(
            &function(left),
            &function(right),
            &[Domain::NumberUndefined, Domain::Number],
        )
        .unwrap();
        assert!(!witnesses.is_empty(), "{left} versus {right}");
    }
    let witnesses = counterexamples(
        &function("x || 100"),
        &function("x ?? 100"),
        &[Domain::NumberUndefined, Domain::Number],
    )
    .unwrap();
    assert!(witnesses.iter().any(|p| p[0] == number(0.0)));
    assert!(
        witnesses
            .iter()
            .any(|p| matches!(p[0],Value::Number(bits) if f64::from_bits(bits).is_nan()))
    );
}

#[test]
fn signed_zero_nan_and_coercion() {
    let max = function("Math.max(x,y)");
    assert_eq!(
        evaluate(&max, &[number(-0.0), number(0.0)]).unwrap(),
        number(0.0)
    );
    assert_eq!(
        evaluate(&max, &[number(-0.0), number(-0.0)]).unwrap(),
        number(-0.0)
    );
    let bit = function("x | 0");
    for (input, expected) in [
        (f64::NAN, 0.0),
        (f64::INFINITY, 0.0),
        (-0.0, 0.0),
        (4_294_967_295.0, -1.0),
        (4_294_967_296.0, 0.0),
        (-1.5, -1.0),
        (2_147_483_648.0, -2_147_483_648.0),
    ] {
        assert_eq!(
            evaluate(&bit, &[number(input), number(0.0)]).unwrap(),
            number(expected)
        );
    }
    assert_eq!(
        evaluate(&function("x === y"), &[number(f64::NAN), number(f64::NAN)]).unwrap(),
        Value::Boolean(false)
    );
    assert_eq!(
        evaluate(&function("x === y"), &[number(0.0), number(-0.0)]).unwrap(),
        Value::Boolean(true)
    );
}

#[test]
fn reject_effects_ambient_bindings_and_runtime_type_inference() {
    for source in [
        "const f = (a:boolean, f:()=>boolean)=>a && f();",
        "function f(x) { while(x) {} return x; }",
        "const f=(x)=>x.value;",
        "const f=(x)=>{let y=x;return y;};",
        "const f=({x})=>x;",
        "const f=(x=1)=>x;",
        "const f=(x)=>unknown(x);",
        "const f=(x)=>{const Math=x;return Math;};",
        "const NaN=(x)=>NaN;",
        "function undefined(x) {return undefined;}",
        "const f=(x)=>this;",
        "const f=async(x)=>x;",
        "const f=(x)=>x as number;",
        "const f=(x)=>x == 0;",
        "const f=(x)=>{return x; x();}",
        "not valid TypeScript",
    ] {
        assert!(
            lower(source, Language::TypeScript, true).is_err(),
            "accepted {source}"
        );
    }
    assert!(lower("const f=(x)=>Math.max(x,1);", Language::TypeScript, false).is_err());
    assert!(obligation(&function("x"), &function("x"), &[], 5000).is_err());
}

#[test]
fn alpha_equivalence_and_local_substitution() {
    let first = lower(
        "function first(a:number,b:number) {const c=a&b; return c | (a ^ b);}",
        Language::TypeScript,
        false,
    )
    .unwrap();
    let second = lower(
        "const second=(x,y)=>(x&y)|(x^y);",
        Language::TypeScript,
        false,
    )
    .unwrap();
    assert_eq!(first, second);
    assert_eq!(
        obligation(&first, &second, &[Domain::Number, Domain::Number], 100).unwrap(),
        obligation(&first, &second, &[Domain::Number, Domain::Number], 100).unwrap()
    );
}

#[test]
fn expansion_budget_fails_closed() {
    let mut source = "function f(x) {".to_owned();
    for i in 0..20 {
        let previous = if i == 0 {
            "x".to_owned()
        } else {
            format!("v{}", i - 1)
        };
        let _ = write!(source, "const v{i}={previous}+{previous};");
    }
    source.push_str("return v19;}");
    assert!(lower(&source, Language::TypeScript, false).is_err());
}

proptest::proptest! {
    #[test]
    fn bitwise_law_holds_on_arbitrary_number_bits(left in proptest::prelude::any::<u64>(),right in proptest::prelude::any::<u64>()) {
        let original=function("(x&y)|(x^y)");
        let candidate=function("x|y");
        let inputs=[Value::Number(left),Value::Number(right)];
        proptest::prop_assert_eq!(evaluate(&original,&inputs).unwrap(),evaluate(&candidate,&inputs).unwrap());
    }
}

#[test]
fn json_preserves_special_numbers_without_json_numeric_rounding() {
    for bits in [
        0_u64,
        0x8000_0000_0000_0000,
        0x7ff8_0000_0000_0001,
        0x7ff0_0000_0000_0000,
        0xffff_ffff_ffff_ffff,
    ] {
        let value = Value::Number(bits);
        let json = serde_json::to_string(&value).unwrap();
        assert!(json.contains(&format!("\"{bits:016x}\"")));
        assert_eq!(serde_json::from_str::<Value>(&json).unwrap(), value);
    }
}

#[test]
fn strict_module_early_errors_are_unsupported_before_lowering() {
    for source in [
        "const f=(eval)=>eval;",
        "const f=(arguments)=>arguments;",
        "function f(x){const eval=x;return eval;}",
        "const f=(x)=>{const arguments=x;return arguments;};",
    ] {
        let error = lower(source, Language::TypeScript, false).unwrap_err();
        assert!(
            error.contains("semantic syntax errors"),
            "{source}: {error}"
        );
    }
}

#[test]
fn expanded_depth_and_retained_local_memory_are_bounded() {
    let mut deep = String::from("function f(x){const v0=x;");
    for index in 1..140 {
        let _ = write!(deep, "const v{index}=-v{};", index - 1);
    }
    deep.push_str("return v139;}");
    assert!(
        lower(&deep, Language::TypeScript, false)
            .unwrap_err()
            .contains("expanded IR depth")
    );
    let mut retained = String::from("function f(x){const v0=x;");
    for index in 1..8 {
        let _ = write!(retained, "const v{index}=v{0}+v{0};", index - 1);
    }
    for index in 8..100 {
        let _ = write!(retained, "const v{index}=v7;");
    }
    retained.push_str("return x;}");
    assert!(
        lower(&retained, Language::TypeScript, false)
            .unwrap_err()
            .contains("retained local IR")
    );
}

#[test]
fn invalid_functions_and_arguments_are_rejected_before_execution() {
    use serde_json::json;
    for raw in [
        json!({"arity":5,"result":{"Input":0}}),
        json!({"arity":1,"result":{"Input":1}}),
        json!({"arity":1,"result":{"Binary":["$call",{"Input":0},{"Input":0}]}}),
        json!({"arity":1,"result":{"Unary":["max",{"Input":0}]}}),
        json!({"arity":1,"result":{"Select":[{"Input":0},{"Input":0},{"Input":2}]}}),
    ] {
        assert!(serde_json::from_value::<parity_core::Function>(raw).is_err());
    }
    let f = function("x+y");
    assert!(evaluate(&f, &[]).is_err());
    assert!(evaluate(&f, &[Value::Null; 3]).is_err());
    assert!(counterexamples(&f, &f, &[Domain::Number]).is_err());
    assert_eq!(
        serde_json::from_value::<parity_core::Function>(serde_json::to_value(&f).unwrap()).unwrap(),
        f
    );
}

#[test]
fn each_position_gets_the_entire_edge_corpus_before_mixed_combinations() {
    for name in ["a", "b", "c", "d"] {
        for test in [
            format!("({name}|0)===1"),
            format!("{name}!=={name}"),
            format!("{name}===undefined"),
        ] {
            let left = lower(
                &format!("const f=(a,b,c,d)=>{test};"),
                Language::JavaScript,
                false,
            )
            .unwrap();
            let right = lower("const g=(a,b,c,d)=>false;", Language::JavaScript, false).unwrap();
            let witnesses = counterexamples(&left, &right, &[Domain::NumberUndefined; 4]).unwrap();
            assert!(!witnesses.is_empty(), "{test}");
        }
    }
}
