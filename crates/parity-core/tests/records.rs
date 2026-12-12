//! Static path resolution, runtime presence and exact helper inlining.
use parity_core::{
    Domain, Intrinsics, Language, Layout, Lowered, Value, counterexamples, evaluate, lower_module,
    lower_records,
};
use std::fmt::Write;

fn pair(a: &str, b: &str) -> Result<([Lowered; 2], Layout), String> {
    lower_records(
        [a, b],
        [Language::TypeScript; 2],
        Some("f"),
        Intrinsics::None,
    )
}

fn scalar(source: &str) -> Result<Lowered, String> {
    lower_module(source, Language::JavaScript, Some("f"), Intrinsics::None)
}

#[test]
fn repeated_reads_and_aliases_share_one_slot() {
    let (pair, layout) = pair(
        "function f(r){const a=r.nested;return a.x+r.nested.x;}",
        "function double(x){return x+x;} export const f=obj=>double(obj.nested.x);",
    )
    .unwrap();
    assert_eq!(pair[0].function, pair[1].function);
    assert_eq!(layout.arity(), 1);
    assert_eq!(layout.slots().len(), 1);
    assert_eq!(layout.slots()[0].path.fields, ["nested", "x"]);
    assert_eq!(layout.slots()[0].domain, Domain::Modeled);
    assert!(pair[1].helpers.contains_key("double"));
}

#[test]
fn candidate_cannot_change_the_record_precondition() {
    for (a, b) in [
        ("const f=r=>r?.n;", "const f=r=>r.n;"),
        ("const f=r=>r.a?.n;", "const f=r=>r.a.n;"),
        ("const f=r=>r.a?.n;", "const f=r=>r.b.n;"),
        ("const f=r=>r.n;", "const f=r=>r.n.x;"),
        ("const f=(r,x)=>r.n;", "const f=(r,x)=>x.n;"),
        ("const f=r=>r.n;", "const f=r=>r;"),
        ("const f=r=>r.a.n;", "const f=r=>r.a===r.a;"),
        ("const f=r=>r.n;", "const f=r=>+r;"),
        ("const f=r=>r.n;", "const f=r=>r[key];"),
        ("const f=r=>r.n;", "const f=r=>r.n();"),
        ("const f=r=>r.n;", "const f=r=>r.n++;"),
        ("const f=r=>r.n;", "const f=r=>r.n=2;"),
        ("const f=r=>r?.a.n;", "const f=r=>(r?.a).n;"),
        (
            "const f=r=>r?.n;",
            "const f=r=>{const unused=r.n;return r?.n;};",
        ),
        (
            "const f=r=>r?.n;",
            "function ignore(x){return 1;} const f=r=>ignore(r.n);",
        ),
        ("const f=r=>r?.n;", "const f=r=>r===undefined && r.n;"),
        ("const f=r=>r?.n;", "const f=r=>r!==undefined || r.n;"),
        ("const f=r=>r?.n;", "const f=r=>r===undefined?r.n:0;"),
        (
            "const f=r=>r?.n;",
            "const f=r=>r!==undefined || true ? r.n : 0;",
        ),
        ("const f=r=>r.a?.n;", "const f=r=>r.b!==undefined?r.a.n:0;"),
    ] {
        assert!(pair(a, b).is_err(), "accepted {b}");
    }
}

#[test]
fn optional_guards_include_absence_and_preserve_zero_and_null() {
    let absent = Value::Boolean(false);
    let present = Value::Boolean(true);
    for source in [
        "const f=r=>r?.x;",
        "const f=r=>r && r.x;",
        "const f=r=>r ? r.x : undefined;",
        "function f(r){if(!r)return;return r.x;}",
        "function f(r){if(undefined===r)return;return r.x;}",
        "function f(r){if(r!==undefined)return r.x;return;}",
    ] {
        let (pair, layout) = pair(source, "const f=r=>r?.x;").unwrap();
        assert_eq!(layout.slots().len(), 2, "{source}");
        for lowered in pair {
            let f = lowered.function;
            for v in [
                Value::Null,
                Value::Undefined,
                absent,
                present,
                Value::Number(0),
                Value::Number(1 << 63),
            ] {
                assert_eq!(evaluate(&f, &[absent, v]).unwrap(), Value::Undefined);
                assert_eq!(evaluate(&f, &[present, v]).unwrap(), v);
            }
        }
    }
}

#[test]
fn nested_optional_payloads_are_masked_independently() {
    let (pair, layout) = pair("const f=r=>r.a?.b?.x??1;", "const f=r=>r.a?.b?.x||1;").unwrap();
    assert_eq!(layout.slots().len(), 3);
    let domains: Vec<_> = layout.slots().iter().map(|s| s.domain).collect();
    assert_eq!(domains, [Domain::Boolean, Domain::Boolean, Domain::Modeled]);
    let witnesses = counterexamples(&pair[0].function, &pair[1].function, &domains).unwrap();
    assert!(witnesses.iter().any(|row| row[2] == Value::Number(0)));
    for w in witnesses {
        assert_eq!(&w[..2], &[Value::Boolean(true); 2]);
    }
}

#[test]
fn positional_paths_are_sorted_and_new_scalar_names_distinct() {
    let (pair, layout) = pair("const f=(a,b)=>a.z-b.z;", "const f=(b,a)=>a.z-b.x;").unwrap();
    let slots = layout.slots();
    assert_eq!(slots.len(), 3);
    assert_eq!(slots[0].path.parameter, 0);
    assert_eq!(slots[0].path.fields, ["x"]);
    assert_eq!(slots[1].path.parameter, 0);
    assert_eq!(slots[1].path.fields, ["z"]);
    assert_eq!(slots[2].path.parameter, 1);
    assert_ne!(pair[0].function, pair[1].function);
}

#[test]
fn pure_helpers_bind_arguments_in_their_own_scope() {
    let f=scalar("function add(x,y){return x+y;} const inc=v=>add(1,v); export function f(x){const y=2;return inc(add(y,x));}").unwrap();
    assert_eq!(f.helpers.len(), 2);
    assert_eq!(f.function, scalar("const f=y=>1+(2+y);").unwrap().function);
    let f =
        scalar("function choose(x,y){if(x)return y;return 3;} function f(x){return choose(x,x);}")
            .unwrap();
    assert_eq!(
        evaluate(&f.function, &[Value::Boolean(true)]).unwrap(),
        Value::Boolean(true)
    );
}

#[test]
fn helpers_reject_effects_capture_mutable_bindings_and_cycles() {
    for source in [
        "function f(x){return f(x);}",
        "function g(x){return f(x);} function f(x){return g(x);}",
        "import {g} from 'pkg'; function f(x){return g(x);}",
        "function g(x){return x;} g=other; function f(x){return g(x);}",
        "function g(x){return x;} function replace(){g=other;} function f(x){return g(x);}",
        "let g=x=>x; function f(x){return g(x);}",
        "function g(x){return x;} function f(g){return g(0);}",
        "function g(x){return x;} function f(){const result=g(0);const g=1;return result;}",
        "function g(){return x;} function f(x){return g();}",
        "function g(x){return x;} function f(x){return g();}",
        "function g(){return 1;} function f(x){return g(x);}",
        "function g(x){return 1;} function f(x){return g(unknown(x));}",
        "function g(x){return 1;} function f(x){return g(...x);}",
        "async function g(x){return x;} function f(x){return g(x);}",
        "function g(x){return x;} function f(x){return g?.(x);}",
        "function g(x){return this;} function f(x){return g(x);}",
        "function g(x){return x++;} function f(x){return g(x);}",
    ] {
        assert!(scalar(source).is_err(), "accepted {source}");
    }
}

#[test]
fn helper_and_projection_budgets_fail_closed() {
    let mut src = "const f=x=>h0(x);".to_owned();
    for i in 0..8 {
        write!(src, "const h{i}=x=>h{}(x);", i + 1).unwrap();
    }
    src.push_str("const h8=x=>x;");
    assert!(scalar(&src).is_err());
    let many = "h(x)+".repeat(33);
    assert!(scalar(&format!("const h=x=>x; const f=x=>{many}0;")).is_err());
    for source in [
        "const f=x=>x.a+x.b+x.c+x.d+x.e;",
        "const f=x=>x.a.b.c.d.e.f.g.h.i;",
    ] {
        assert!(pair(source, source).is_err());
    }
}

#[test]
fn guards_apply_to_eager_reads_only_on_the_executed_branch() {
    for candidate in [
        "function f(r){if(!r)return;const x=r.n;return x;}",
        "function id(x){return x;}function f(r){return r && id(r.n);}",
        "function id(x){return x;}function f(r){return r!==undefined?id(r.n):undefined;}",
        "function read(r){const n=r.n;return n;}function f(r){return r && read(r);}",
    ] {
        let (pair, layout) = pair("const f=r=>r?.n;", candidate).unwrap();
        let domains: Vec<_> = layout.slots().iter().map(|s| s.domain).collect();
        assert_eq!(
            counterexamples(&pair[0].function, &pair[1].function, &domains)
                .unwrap()
                .len(),
            0
        );
    }
    for candidate in [
        "function f(r){if(!r){const unused=r.n;return;}return r.n;}",
        "function ignore(x){return true;}function f(r){return r || ignore(r.n);}",
        "function ignore(x){return true;}function f(r){return r ? r.n : ignore(r.n);}",
        "function f(r){if(r){const a=r.n;return a;}const bad=r.n;return;}",
        "function ignore(x){return 0;}function f(r){return r===undefined && ignore(r.n);}",
    ] {
        assert!(pair("const f=r=>r?.n;", candidate).is_err(), "{candidate}");
    }
}
