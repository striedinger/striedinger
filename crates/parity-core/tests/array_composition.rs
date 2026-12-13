use parity_core::{ArrayPatterns, ProjectFile, array_callbacks, compose_array_callbacks, sha256};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const TARGET: &str = "function visit(x){return x;}";
const WRAP: &str = "function forward(v){return visit(v);}";
const PLAIN: &str = "export function run(xs){return { a: xs.map(visit), b: 1 };}";

fn evidence(pair: [&str; 2], profile: ArrayPatterns) -> Option<Value> {
    let trees = pair.map(|text| {
        BTreeMap::from([(
            "app.js".to_owned(),
            ProjectFile {
                path: "app.js",
                text: Some(text),
            },
        )])
    });
    assert!(
        array_callbacks("app.js", trees.each_ref())
            .unwrap_or_default()
            .is_none()
    );
    let result = compose_array_callbacks("app.js", trees.each_ref(), profile).ok()??;
    Some(json!({"composition":result.composition?,"callbacks":result.callbacks}))
}

#[test]
fn stages_reconstruct_in_both_directions() {
    let before = format!("{TARGET} {PLAIN}");
    let after = format!(
        "{TARGET} export function run(xs){{return {{\n a: xs\n .map({WRAP}),\n b: 1,\n }};}}"
    );
    let common = format!("{TARGET} export function run(xs){{return {{a: xs.map(visit),b: 1}};}}");
    let hash = sha256(common.as_bytes());
    for (i, pair) in [[after.as_str(), before.as_str()], [&before, &after]]
        .into_iter()
        .enumerate()
    {
        let result = evidence(pair, ArrayPatterns::Disabled).unwrap();
        assert_eq!(result["callbacks"][0]["wrapped_side"], i);
        let steps = &result["composition"];
        assert_eq!(
            steps["direct_sha256"][i],
            sha256(after.replace(WRAP, "visit").as_bytes())
        );
        assert_eq!(steps["layout_sha256"], json!([hash, hash]));
        assert_eq!(steps["common_sha256"], hash);
        assert_eq!(steps["removed"][i].as_array().unwrap().len(), 4);
        assert_eq!(Some(result), evidence(pair, ArrayPatterns::Unicode17));
    }
}

#[test]
fn layout_does_not_erase_executable_or_literal_edits() {
    let original = format!("{TARGET} {PLAIN}");
    let wrapped = original.replace("xs.map(visit)", &format!("xs\n.map({WRAP})"));
    for (from, to) in [
        ("return {", "return\n{"),
        ("a: xs", "b: xs"),
        ("xs\n", "ys\n"),
        ("xs\n", "xs/* comment */"),
        ("visit(v)", "visit(v,1)"),
        ("return visit", "return\nvisit"),
        ("forward(v)", "visit(v)"),
        ("return x;", "return arguments[1];"),
        ("return x;", "return y;"),
        ("map(", "filter("),
        (".map(", "?.map("),
        ("b: 1", "b: 2"),
    ] {
        let mutant = wrapped.replace(from, to);
        assert_ne!(mutant, wrapped);
        assert!(
            evidence([&original, &mutant], ArrayPatterns::Unicode17).is_none(),
            "{mutant}"
        );
    }
    for (a, b) in [
        ("[1,]", "[1,,]"),
        ("tag`a b`", "tag`ab`"),
        ("'a b'", "'ab'"),
        ("a() + b()", "b() + a()"),
        ("a && b", "a || b"),
        ("{a,b}", "{b,a}"),
        ("/a b/", "/ab/"),
    ] {
        let left = format!("{original} const k={a};");
        let right = format!("{wrapped} const k={b};");
        assert!(
            evidence([&left, &right], ArrayPatterns::Unicode17).is_none(),
            "{right}"
        );
    }
}

#[test]
fn logical_and_conditional_tokens_and_opposite_moves() {
    let a = format!("{TARGET} const a=xs.map(visit) ?? ys.every({WRAP}) ? foo : bar;");
    let b = format!("{TARGET} const a=xs.map({WRAP}) ??\nys.every(visit)\n ? foo\n : bar;");
    let result = evidence([&a, &b], ArrayPatterns::Disabled).unwrap();
    assert_eq!(result["callbacks"][0]["wrapped_side"], 1);
    assert_eq!(result["callbacks"][1]["wrapped_side"], 0);
    assert!(
        evidence(
            [&a, &b.replace("foo\n : bar", "bar\n : foo")],
            ArrayPatterns::Unicode17
        )
        .is_none()
    );
}

#[test]
fn profile_gates_are_preserved_at_each_stage() {
    let pair = |literal: &str, call: &str| {
        [("visit", "", ""), (WRAP, "u", "\n")].map(|(arg, flag, gap)| {
            format!(
                "function visit(x){{return {};}} xs{gap}.filter({arg});",
                call.replace("PAT", &format!("{literal}{flag}"))
            )
        })
    };
    for (literal, call, expected) in [
        ("/a/", "PAT.test(x)", [false, true, true, true]),
        ("/a/g", "x.replaceAll(PAT,'')", [false, false, true, true]),
        ("/a/i", "PAT.test(x)", [false, false, false, true]),
        ("/s/i", "PAT.test(x)", [false; 4]),
        ("/k/i", "PAT.test(x)", [false; 4]),
        ("/./", "PAT.test(x)", [false; 4]),
        ("/a/", "PAT.flags", [false; 4]),
    ] {
        let [a, b] = pair(literal, call);
        let actual = [
            ArrayPatterns::Disabled,
            ArrayPatterns::Regexp,
            ArrayPatterns::Strings,
            ArrayPatterns::Unicode17,
        ]
        .map(|profile| evidence([&a, &b], profile).is_some());
        assert_eq!(actual, expected, "{a}");
    }
    let [a, b] = pair("/a/", "PAT.test(x)");
    let left = format!("{a} const {{x}}=obj;");
    let right = format!("{b} const {{x,}}=obj;");
    assert!(evidence([&left, &right], ArrayPatterns::Regexp).is_none());
    let proof = evidence([&left, &right], ArrayPatterns::Strings).unwrap();
    assert!(proof["composition"]["comma_bytes"].is_array());
    assert_eq!(proof["composition"]["regexp_sites"][0]["method"], "test");
}

#[test]
fn layout_budget_and_unresolved_targets_fail_closed() {
    for (n, pass) in [(256, true), (257, false)] {
        let a = format!("{TARGET} {}xs.map(visit);", "x.y;".repeat(n));
        let b = format!("{TARGET} {}xs.map({WRAP});", "x\n.y;".repeat(n));
        assert_eq!(evidence([&a, &b], ArrayPatterns::Disabled).is_some(), pass);
    }
    let a = "import {visit} from './missing'; xs.map(visit);";
    let b = format!("import {{visit}} from './missing'; xs\n.map({WRAP});");
    assert!(evidence([a, &b], ArrayPatterns::Unicode17).is_none());
}
