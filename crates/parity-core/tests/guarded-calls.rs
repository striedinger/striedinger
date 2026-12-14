use parity_core::guarded_calls;

fn check(source: &str, expected: bool) {
    let simple = source.replace(
        "typeof value === 'string' ? value.trim() : fail()",
        "value.trim()",
    );
    for pair in [[source, simple.as_str()], [simple.as_str(), source]] {
        assert_eq!(guarded_calls(pair).unwrap().is_some(), expected, "{source}");
    }
}

const PRIVATE: &str =
    "function normalize(value){return typeof value === 'string' ? value.trim() : fail();}";

#[test]
fn all_paths_end_at_a_guard_or_a_literal() {
    for caller in [
        "export function run(x){return typeof x === 'string' ? normalize(x) : false}",
        "export function run(x){return 'string' !== typeof x || normalize(x)}",
        "export function run(x){return typeof x === 'string' && normalize(x)}",
        "export function run(x){if(typeof x!=='string'){throw 1}return normalize(x)}",
        "export function run(x){if(typeof x!=='string')return;return normalize(x)}",
        "export function run(x){return normalize(`a${x}`)}",
        "function next(a,b){return normalize(b)} export function run(x){return typeof x === 'string' ? next(null,x) : null}",
        "function use(x){return normalize(x)} export function run(){return [use('a'),use('b'),normalize('c')]}",
        "export function run(){return normalize('x')} export function other(normalize){return normalize(1)}",
    ] {
        check(&format!("{PRIVATE} {caller}"), true);
    }
}

#[test]
fn no_escapes_unknown_calls_or_unstable_bindings() {
    for caller in [
        "export {normalize as default};normalize('x');",
        "export default normalize;normalize('x');",
        "export const alias=normalize;normalize('x');",
        "normalize('x'); normalize(new String('x'));",
        "normalize('x'); normalize();",
        "normalize('x'); eval('normalize(3)');",
        "normalize('x'); new normalize('x');",
        "normalize('x'); ({normalize});",
        "normalize('x'); [3].map(normalize);",
        "normalize(...['x']);",
        "normalize?.('a');",
        "normalize('a'); (0,normalize)(4);",
        "export function run(x){return normalize(x)}",
        "export function run(x,y){return typeof x === 'string' ? normalize(y) : false}",
        "export function run(x){return typeof x !== 'string' && normalize(x)}",
        "export function run(x){return typeof x === 'string' || normalize(x)}",
        "export function run(x){return typeof x === 'string' ? null : normalize(x)}",
        "export function run(x){if(typeof x!=='string')log();return normalize(x)}",
        "export function run(x){if(typeof x!=='string')return;return normalize(x=1)}",
        "export function run(x){function change(){x=1}return typeof x==='string' && normalize(x)}",
        "export function run(x){for(x of arr){}return typeof x==='string' && normalize(x)}",
        "export function run(x){({x}=other);return typeof x==='string' && normalize(x)}",
        "export function run(x){return typeof x.a==='string' && normalize(x.a)}",
        "function pass(x){return normalize(x)} export {pass};pass('x');",
        "function pass(x){return normalize(x)} export function run(x){return pass(x)}",
        "function pass(x){return [normalize(x),pass(x)]} pass('x');",
    ] {
        check(&format!("{PRIVATE} {caller}"), false);
    }
    check(&format!("export {PRIVATE} normalize('a')"), false);
}

#[test]
fn selected_result_and_every_surrounding_byte_must_match() {
    let long = format!("{PRIVATE} normalize('x')");
    for candidate in [
        "function normalize(value){return value.toString();} normalize('x')",
        "function normalize(value){return value.trim();} normalize(4)",
        "function normalize(value){return fail();} normalize('x')",
        "function normalize(value){return value.trim();} normalize('x');",
    ] {
        assert!(guarded_calls([&long, candidate]).unwrap().is_none());
    }
}

#[test]
fn handles_non_string_primitive_tags_without_object_or_undefined_inference() {
    for (kind, arg, pass) in [
        ("boolean", "false", true),
        ("number", "0", true),
        ("bigint", "4n", true),
        ("boolean", "0", false),
        ("string", "null", false),
        ("object", "null", false),
        ("undefined", "undefined", false),
    ] {
        let long = format!("function f(x){{return typeof x !== '{kind}' ? 0 : x;}} f({arg});");
        let short = format!("function f(x){{return x;}} f({arg});");
        assert_eq!(
            guarded_calls([&long, &short]).unwrap().is_some(),
            pass,
            "{long}"
        );
    }
}
