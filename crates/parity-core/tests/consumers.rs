use parity_core::{ConsumerPair, ProjectFile, string_consumers};
use std::collections::BTreeMap;

const IMPORT: &str = "import {probe as use} from './values';";
const DIRECT: &str = "export function visit(xs){ return xs.filter(use) }";
const BRANCH: &str = r#"export function make(kind,fields){
 switch(kind) {
    case "url":{const x=use(fields.url);return x?{status:"ready",value:x}:{status:"empty"}}
    default:throw 0;
 }
}"#;

fn tree<'a>(text: &'a str, extra: &[&'a str]) -> BTreeMap<String, ProjectFile<'a>> {
    ["main.js", "values.js"]
        .into_iter()
        .chain(extra.iter().copied())
        .map(|path| {
            (
                path.to_owned(),
                ProjectFile {
                    path,
                    text: Some(if path == "main.js" { text } else { "" }),
                },
            )
        })
        .collect()
}

fn find(before: &str, after: &str, other: &[&str]) -> Vec<ConsumerPair> {
    let targets = [("values.js".into(), ["probe".into()].into())].into();
    string_consumers(
        "main.js",
        [&tree(before, &[]), &tree(after, other)],
        &targets,
    )
    .unwrap()
}

fn same(body: &str) -> usize {
    let text = format!("{IMPORT}{body}");
    find(&text, &text, &[]).len()
}

#[test]
fn callback_requires_unique_immutable_import_and_direct_forwarding() {
    let left = format!("{IMPORT}{DIRECT}");
    let right = |callback: &str| {
        format!("{IMPORT}export function visit(xs){{return xs.filter({callback})}}")
    };
    assert_eq!(
        find(&left, &right("function pass(x){return use(x)}"), &[]).len(),
        1
    );
    for callback in [
        "function pass(x){return use(!x)}",
        "function pass(x){return use(x,1)}",
        "function use(x){return use(x)}",
        "function pass(x=1){return use(x)}",
        "function pass(x){return use?.(x)}",
        "async function pass(x){return use(x)}",
        "function pass(x){log();return use(x)}",
        "function pass(x){return use.call(null,x)}",
    ] {
        assert!(find(&left, &right(callback), &[]).is_empty(), "{callback}");
    }
    assert!(find(&left, &left, &["values/index.js"]).is_empty());
    for body in [
        "function visit(xs,use){return xs.filter(use)}",
        "function visit(xs){return xs.filter(use, ctx)}",
        "function visit(xs){return xs?.filter(use)}",
        "function visit(xs){return xs.filter?.(use)}",
        "function visit(xs){eval('');return xs.filter(use)}",
        "function visit(xs){xs.filter(use);return xs.filter(use)}",
    ] {
        assert_eq!(same(body), 0, "{body}");
    }
}

#[test]
fn tagged_result_needs_the_first_reachable_arm_and_exact_value_binding() {
    assert_eq!(same(BRANCH), 1);
    for (from, to) in [
        ("switch(kind)", "switch(fields.kind)"),
        ("switch(kind)", "side();switch(kind)"),
        ("case", "case 'other':break;case"),
        ("fields.url", "kind.url"),
        ("const x", "let x"),
        ("fields.url", "fields?.url"),
        ("return x?", "return !x?"),
        ("value:x", "value:kind"),
        ("value:x", "__proto__:x"),
        ("value:x", "status:x"),
        ("value:x", "[other()]:x"),
        ("value:x", "value:x,...extra"),
        ("value:x", "get value(){return x}"),
        ("status:\"empty\"", "other:\"empty\""),
        ("function make", "async function make"),
        ("make(kind,fields)", "make(kind,fields=side())"),
    ] {
        assert_eq!(same(&BRANCH.replace(from, to)), 0, "{to}");
    }
}

#[test]
fn gate_reads_and_literal_tests_preserve_their_own_semantics() {
    let gate = "function f(options,x,y){return options.enabled ? use(x) : x}";
    assert_eq!(same(gate), 1);
    assert_eq!(same(&gate.replace(": x", ": y")), 0);
    assert_eq!(same(&gate.replace("options.enabled", "x")), 0);
    assert_eq!(
        same(&gate.replace("options.enabled", "options.enabled()")),
        0
    );
    let eq = "function f(x){return use(x)==='date'}";
    assert_eq!(same(eq), 1);
    assert_eq!(same(&eq.replace("===", "==")), 0);
    let left = format!("{IMPORT}{eq}");
    assert!(find(&left, &left.replace("date", "number"), &[]).is_empty());
}

#[test]
fn do_not_substitute_witnesses_into_fixed_or_unrelated_inputs() {
    let call = "function check(x,y){return use(x)==='date'}";
    for input in ["42", "compute()", "use", "x?.label", "x[lookup()]"] {
        assert_eq!(
            same(&call.replace("use(x)", &format!("use({input})"))),
            0,
            "{input}"
        );
    }
    let left = format!("{IMPORT}{call}");
    assert!(find(&left, &left.replace("use(x)", "use(y)"), &[]).is_empty());
    assert_eq!(same("function f(){return use.filter(use)}"), 0);
}

#[test]
fn wrapper_observation_tracks_only_the_named_dispatch_arm() {
    let source = format!(
        "{IMPORT}import {{ok as pack}} from './result';export function codec(x,kind){{switch(kind){{case 'a':return 0;case 'b':return pack(use(x));default:throw 0;}}}}"
    );
    let lookup = |candidate: &str| find(&source, candidate, &["result.js"]);
    let pairs = lookup(&source);
    assert_eq!(pairs.len(), 1);
    let data = serde_json::to_value(&pairs[0]).unwrap();
    let operation = &data["context"]["operation"];
    assert_eq!(operation["case"], "b");
    assert_eq!(operation["wrapper"], "ok");
    assert_eq!(operation["request"], "./result");
    for (a, b) in [
        ("'b'", "'a'"),
        ("pack(use(x))", "pack(use(x),0)"),
        ("pack(use(x))", "pack(use(kind))"),
        ("pack(use(x))", "pack?.(use(x))"),
        ("pack(use(x))", "pack(!use(x))"),
        ("pack(use(x))", "pack(use(x.trim()))"),
        ("kind){", "kind=0){"),
        ("./result", "./different"),
        ("ok as", "other as"),
        ("function codec", "async function codec"),
        ("switch(kind)", "switch(x)"),
        ("switch(kind)", "x='literal';switch(kind)"),
        ("switch(kind)", "const pack=other;switch(kind)"),
    ] {
        assert!(lookup(&source.replace(a, b)).is_empty(), "{b}");
    }
}
