//! Rejection of observable shape, purity and input-contract changes.
use parity_core::{Comparison, Intrinsics, Language, Value, evaluate, lower_comparison};

fn accepted(a: &str, b: &str, records: bool) -> bool {
    matches!(
        lower_comparison(
            [a, b],
            [Language::JavaScript; 2],
            None,
            Intrinsics::None,
            records
        ),
        Ok(Comparison::Single(_))
    )
}

#[test]
fn no_accidental_heap_or_effect_support() {
    for expression in [
        "({__proto__:x})",
        "({x,x:0})",
        "({[x]:1})",
        "({get x(){return 1}})",
        "({...x})",
        "({x:{a:1}})",
        "({x:1,y:effect()})",
        "({x:1,y:[x]})",
        "[x,,x]",
        "[...x]",
        "[]",
        "x?{x}:[x]",
        "x?{x}:{y:x}",
        "x?{x}:x",
        "[1,2,3,4,5,6,7,8,9]",
    ] {
        let source = format!("const f=x=>{expression};");
        assert!(!accepted(&source, &source, false), "{expression}");
    }
    for replacement in ["({b:x,a:x})", "({a:x})", "[x,x]", "x"] {
        assert!(!accepted(
            "const f=x=>({a:x,b:x});",
            &format!("const f=x=>{replacement};"),
            false
        ));
    }
}

#[test]
fn array_domain_is_established_only_by_the_baseline() {
    let a = "const f=x=>x[0];";
    assert!(!accepted(a, a, false));
    for expression in [
        "x.length",
        "x[1.2]",
        "x[-1]",
        "x[65536]",
        "x[x]",
        "x['0']",
        "x[0].a",
        "x[0]++",
        "x.a",
        "x.map(y=>y)",
    ] {
        assert!(
            !accepted(a, &format!("const f=x=>{expression};"), true),
            "{expression}"
        );
    }
    assert!(!accepted("const f=x=>x.a;", a, true));
    assert!(!accepted("const f=x=>x?.[0];", a, true));
    assert!(!accepted(
        "const f=x=>[x?.[0],x?.[1]];",
        "const f=x=>[x?.[0],x[1]];",
        true
    ));
    assert!(accepted(a, "const f=x=>x[1];", true));
}

#[test]
fn branches_share_a_projection_and_keep_signed_zero() {
    let source = "function f(x){if(!x)return {a:0,b:0};return {a:x[2],b:x[2]};}";
    let Comparison::Single(entry) = lower_comparison(
        [source; 2],
        [Language::JavaScript; 2],
        None,
        Intrinsics::None,
        true,
    )
    .unwrap() else {
        panic!()
    };
    assert_eq!(entry.layout.as_ref().unwrap().slots().len(), 2);
    for pair in entry.components {
        for f in pair {
            for present in [true, false] {
                let n = Value::Number(1 << 63);
                let result = evaluate(&f.function, &[Value::Boolean(present), n]).unwrap();
                assert_eq!(result, if present { n } else { Value::Number(0) });
            }
        }
    }
}
