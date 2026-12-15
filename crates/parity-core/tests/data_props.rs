use parity_core::data_props;
use serde_json::json;

fn pair(fields: &str, body: &str) -> [String; 2] {
    [
        format!("export function View({{{fields}}}) {{ {body} }}"),
        format!("export function View(input) {{ const {{{fields}}} = input; {body} }}"),
    ]
}

fn accepts(sources: &[String; 2]) -> bool {
    data_props(sources.each_ref().map(String::as_str))
        .unwrap_or_default()
        .is_some()
}

#[test]
fn matches_both_directions_and_reports_utf8_ranges() {
    let fields = "label, ñ = '💡', count = 0, active = false, value = null, ...rest";
    let sources = pair(
        fields,
        "return () => ({label, ñ, count, active, value, rest});",
    )
    .map(|s| format!("const title = '📘'; {s}"));
    let [a, b] = sources.each_ref().map(String::as_str);
    for (side, pair) in [[a, b], [b, a]].into_iter().enumerate() {
        let data = json!(data_props(pair).unwrap().unwrap());
        assert_eq!(data["export"], "View");
        assert_eq!(
            data["properties"],
            json!(["label", "ñ", "count", "active", "value"])
        );
        assert_eq!(data["defaults"], 4);
        assert_eq!(data["rest"], true);
        assert_eq!(data["parameter_side"], side);
        for (source, range) in pair.iter().zip(data["patterns"].as_array().unwrap()) {
            let [start, end] =
                [0, 1].map(|i: usize| usize::try_from(range[i].as_u64().unwrap()).unwrap());
            assert_eq!(
                source.get(start..end),
                Some(format!("{{{fields}}}").as_str())
            );
        }
    }
}

#[test]
fn rejects_capture_dynamic_resolution_and_writes() {
    for body in [
        "return input;",
        "return () => input;",
        "return {input};",
        "return typeof input;",
        r"return \u0069nput;",
        "return eval('label = 0')",
        r"return () => \u0065val('input')",
        "label = 1;",
        "label++;",
        "({label} = source);",
        "for (label of rest) use(label);",
        "for (label in rest) use(label);",
        "[label] = source;",
        "label ||= true;",
        "return () => {rest = {};};",
        "function f(){ label = 0; } return f;",
        "var label;",
        "var input;",
        "function label(){}",
        "return (() => { [rest] = values; })()",
    ] {
        assert!(!accepts(&pair("label, ...rest", body)), "{body}");
    }
    assert!(accepts(&pair(
        "label, ...rest",
        "return (input) => { input++; return input + label; };"
    )));
}

#[test]
fn rejects_changes_to_binding_order_scope_or_surroundings() {
    for fields in [
        "label = make()",
        "label = input",
        "label = () => 1",
        "label = undefined",
        "label = {}",
        "[other]: label",
        "other:label",
        "label:{x}",
        "...rest",
        "__proto__",
        "label, label",
    ] {
        assert!(!accepts(&pair(fields, "return 1;")), "{fields}");
    }
    let [a, b] = pair("label, count = 1, ...rest", "return label;");
    for (from, to) in [
        ("const", "let"),
        ("View(input)", "View(input = {})"),
        ("View(input)", "View(input, n)"),
        ("count = 1", "count = 2"),
        ("label, count = 1", "count = 1, label"),
        ("...rest", "...extra"),
        (" = input;", " = other;"),
        ("return label", "return count"),
        ("const", "side(); const"),
        ("View", "Other"),
        ("export", "init(); export"),
    ] {
        assert!(
            !accepts(&[a.clone(), b.replace(from, to)]),
            "{from} -> {to}"
        );
    }
    for wrapper in ["async function", "function*"] {
        assert!(!accepts(&[
            a.replace("function", wrapper),
            b.replace("function", wrapper)
        ]));
    }
    assert!(!accepts(&[format!("{a} use(1)"), format!("{b} use(2)")]));
    assert!(!accepts(&[
        format!("{a} {}", a.replace("View", "Other")),
        format!("{b} {}", b.replace("View", "Other"))
    ]));
}

fn private(fields: &str, body: &str, caller: &str) -> [String; 2] {
    pair(fields, body).map(|src| format!("{} {caller}", src.trim_start_matches("export ")))
}

fn closed(sources: [&str; 2]) -> Option<serde_json::Value> {
    match parity_core::binding_change(sources).ok()?? {
        parity_core::BindingChange::Private(proof) => Some(json!(proof)),
        parity_core::BindingChange::Export(_) => None,
    }
}

#[test]
fn private_sites_cover_all_reads_in_both_directions() {
    let sources = private(
        "ñ, label = '💡', ...rest",
        "return () => [ñ,label,rest,arguments[0]];",
        "export function run(ñ) { return [View({ñ,label: void 0}), View({extra: work(),label: ñ,ñ})]; }",
    );
    let [a, b] = sources.each_ref().map(String::as_str);
    for (side, inputs) in [[a, b], [b, a]].into_iter().enumerate() {
        let proof = closed(inputs).unwrap();
        assert_eq!(proof["parameter_side"], side);
        assert_eq!(proof["helper"], "View");
        for sites in proof["sites"].as_array().unwrap() {
            assert_eq!(sites[0]["keys"], json!(["label", "ñ"]));
            assert_eq!(sites[1]["keys"], json!(["extra", "label", "ñ"]));
        }
    }
    assert!(!accepts(&sources));
}

#[test]
fn exported_and_private_require_distinct_evidence() {
    let pair = private("x", "return x;", "export {View}; View({x:1});");
    assert!(accepts(&pair));
    assert!(closed(pair.each_ref().map(String::as_str)).is_none());
    for escape in [
        "export {View as V};",
        "export {View as default};",
        "export default View;",
        "export default (View);",
        "export const alias = View;",
        "register(View);",
        "View.call(null,{x:1});",
        "export function f(){return View;}",
        "eval('View(null)');",
        "export function run(){return ()=>View(null);}",
        "new View({x:1});",
        "View = other;",
        "View?.({x:1});",
        "export const view = {View};",
        "View(null);",
        "View({});",
        "View({get x(){return 1}});",
        "View({x(){}});",
        "View({[k]:1});",
        "View({x:1,...props});",
        "View({x:1,x:2});",
        "View({__proto__:null,x:1});",
        "View(...[{x:1}]);",
        "View({x:1},2);",
        "View({x:1,extra:0});",
    ] {
        let sources = private("x", "return x;", &format!("View({{x:1}}); {escape}"));
        assert!(
            closed(sources.each_ref().map(String::as_str)).is_none(),
            "{escape}"
        );
    }
}

#[test]
fn private_rejects_dynamic_binding_initialization_and_changed_effects() {
    for body in [
        "return input;",
        "x++;",
        "return () => {x = 2};",
        "return View({x:1});",
        "for(x of [1]) use(x);",
        "({x}=value);",
        "var input;",
        "return eval('x');",
    ] {
        let sources = private("x", body, "View({x:1});");
        assert!(
            closed(sources.each_ref().map(String::as_str)).is_none(),
            "{body}"
        );
    }
    for fields in [
        "x = effect()",
        "x = input",
        "x = () => x",
        "[key]: x",
        "x: {a}",
    ] {
        let sources = private(fields, "return x;", "View({x:1});");
        assert!(
            closed(sources.each_ref().map(String::as_str)).is_none(),
            "{fields}"
        );
    }
    let [a, b] = private("x", "return x;", "View({x:first()});");
    for mutated in [
        b.replace("first", "second"),
        b.replace("const", "let"),
        b.replace("return x", "return 0"),
        b.replace("const", "call();const"),
    ] {
        assert!(closed([&a, &mutated]).is_none());
    }
}

#[test]
fn private_call_budget_never_truncates_evidence() {
    for n in [0, 1, 64, 65] {
        let sources = private("x", "return x;", &"View({x:1});".repeat(n));
        assert_eq!(
            closed(sources.each_ref().map(String::as_str)).is_some(),
            (1..=64).contains(&n)
        );
    }
}

#[test]
fn factory_summary_requires_every_normal_exit_to_be_fresh() {
    let sources = private(
        "x = 7, ...rest",
        "return [x, rest];",
        "export function make(v) { return v ? {x: read(v), y: 2} : (other ? {y: 3, x: null} : {x:v, y: 1}); } export function run(v){return View(make(v));}",
    );
    let [a, b] = sources.each_ref().map(String::as_str);
    for pair in [[a, b], [b, a]] {
        let proof = closed(pair).unwrap();
        for (i, source) in pair.iter().enumerate() {
            let site = &proof["sites"][i][0];
            assert_eq!(site["keys"], json!(["x", "y"]));
            assert_eq!(site["producer"]["name"], "make");
            let literals = site["producer"]["literals"].as_array().unwrap();
            assert_eq!(literals.len(), 3);
            for literal in literals {
                let [lo, hi]: [usize; 2] = serde_json::from_value(literal.clone()).unwrap();
                assert!(source[lo..hi].starts_with('{'));
            }
        }
    }
    for bad in [
        "null",
        "v",
        "{y:3}",
        "{x:v}",
        "{x:1,...v}",
        "{get x(){return 1},y:2}",
        "{__proto__:v,x:1,y:2}",
        "new Proxy({x:v,y:1},v)",
        "{[v]:1,y:2}",
    ] {
        let pair = sources.each_ref().map(|s| s.replace("{x:v, y: 1}", bad));
        assert!(
            closed(pair.each_ref().map(String::as_str)).is_none(),
            "{bad}"
        );
    }
}

#[test]
fn refuses_unstable_or_unresolved_record_sources() {
    for src in [
        "function make(){return {x:1}} make = other; View(make());",
        "function make(){return {x:1}} export function run(make){return View(make())}",
        "function make(){return {x:1}} export function run(){eval('make = other');return View(make())}",
        "function make(){return {x:1}} const a=make(); other(a); View(a);",
        "function make(){return {x:1}} View(make()); View(unknown());",
        "function make(){return {x:1}} View(make?.());",
        "function make(){return {x:1}} View(make.call(null));",
        "function* make(){return {x:1}} View(make());",
        "async function make(){return {x:1}} View(make());",
        "function make(){try {return {x:1}} finally {return null}} View(make());",
        "import {make} from './make.js'; View(make());",
    ] {
        let pair = private("x", "return x;", src);
        assert!(
            closed(pair.each_ref().map(String::as_str)).is_none(),
            "{src}"
        );
    }
}

#[test]
fn a_single_bad_exit_or_excess_branch_blocks_the_whole_summary() {
    for count in [1, 2, 8, 16, 17] {
        for bad in 0..=count {
            let choices = (0..count)
                .map(|i| {
                    let value = if i == bad { "null" } else { "{x: i}" };
                    if i + 1 == count {
                        value.to_owned()
                    } else {
                        format!("i === {i} ? {value} : ")
                    }
                })
                .collect::<String>();
            let text =
                format!("function make(i){{return {choices};}} View(make(1)); View(make(2));");
            let pair = private("x", "return x;", &text);
            assert_eq!(
                closed(pair.each_ref().map(String::as_str)).is_some(),
                count <= 16 && bad == count,
                "{text}"
            );
        }
    }
}
