use parity_core::async_export;

#[test]
fn a_single_async_edit_classifies_the_first_read_in_either_direction() {
    for (body, receiver, parameter) in [
        ("return x.field", "x", Some(0)),
        ("return y.a.b(mayThrow())", "y", Some(1)),
        ("return crypto.subtle.importKey(makeKey(x))", "crypto", None),
    ] {
        let a = format!("function α(){{}} export async function read(x,y){{{body}}}");
        let b = a.replace("async ", "");
        for (i, pair) in [[&a[..], &b[..]], [&b[..], &a[..]]].into_iter().enumerate() {
            let change = async_export(pair).unwrap().unwrap();
            assert_eq!(change.async_side, i);
            let data = serde_json::to_value(change).unwrap();
            let read = &data["null_read"];
            assert_eq!(read["receiver"], receiver);
            assert_eq!(read["parameter"], serde_json::json!(parameter));
            for (j, source) in pair.iter().enumerate() {
                let spans = &data["declarations"][j];
                let [start, end]: [usize; 2] = serde_json::from_value(spans.clone()).unwrap();
                assert_eq!(&source[start..end], source.split_once("export ").unwrap().1);
            }
        }
    }
}

#[test]
fn a_constructor_witness_does_not_imply_an_abrupt_call() {
    for body in [
        "return x?.field",
        "return x[key()]",
        "return x().field",
        "return read.field",
        "return helper.field",
        "return arguments.length",
        "return undefined.field",
        "return x.field;function x(){}",
        "if (false) return x.field",
        "try{return x.field}catch{}",
        "return (x || {}).field",
        "return x.field;var x",
    ] {
        let a = format!("function helper(){{}} export async function read(x){{{body}}}");
        let b = a.replace("async ", "");
        let change = async_export([&a, &b]).unwrap().unwrap();
        assert!(change.null_read.is_none(), "{a}");
    }
}

#[test]
fn ambiguous_declarations_effects_and_mixed_changes_are_rejected() {
    for a in [
        "async function f(){}",
        "export default async function f(){}",
        "export async function* f(){}",
        "export async function f(){}; f=other;",
        "export async function f(){} export {f as g}",
        "import 'side-effect'; export async function f(){}",
        "export async function f(arg = fire()){}",
        "export async function f({x}){}",
        "export async function f(...args){}",
        "export async function f(){",
        "export async function f(){} function f(){}",
        "export function f(){return 'async function'}",
        "export function f(){async function g(){}}",
        "export async function f(){} export async function g(){}",
    ] {
        assert!(
            !matches!(async_export([a, &a.replace("async ", "")]), Ok(Some(_))),
            "{a}"
        );
    }
    assert!(
        async_export([
            "export async function f(){return x.y}",
            "export function f(){return x.z}"
        ])
        .unwrap()
        .is_none()
    );
}
