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
