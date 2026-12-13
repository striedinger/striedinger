use parity_core::{ProjectFile, prop_links};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const VIEW: &str = r#"export function Button({ title, type = "button", ...other }) {
    return render(title, type, other);
}"#;
const MOVED: &str = r#"export function Button(input) {
    const { title, type = "button", ...other } = input;
    return render(title, type, other);
}"#;
const PREFIX: &str = r#"import {jsx as create,jsxs as many} from "react/jsx-runtime";
import {Button as View} from "./button";
"#;
const CALL: &str = r#"create(View, { title: data.title, "data-id": "🚀" })"#;

fn files<'a>(view: &'a str, client: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("button.js", view), ("parent.js", client)]
        .into_iter()
        .map(|(path, text)| {
            (
                path.to_string(),
                ProjectFile {
                    path,
                    text: Some(text),
                },
            )
        })
        .collect()
}

fn check(views: [&str; 2], clients: [&str; 2]) -> Value {
    json!(prop_links([
        &files(views[0], clients[0]),
        &files(views[1], clients[1])
    ]))
}

#[test]
fn pair_import_aliases_and_exact_utf8_call_bytes() {
    let a = format!("{PREFIX}export function Foo(data){{return [{CALL},many(View,{{}})]}}");
    let b = format!("const label = '東京';\n{a}");
    for (views, clients) in [([VIEW, MOVED], [&a, &b]), ([MOVED, VIEW], [&b, &a])] {
        let r = check(views, clients.map(String::as_str));
        assert_eq!(r["truncated"], false);
        assert_eq!(r["matches"].as_array().unwrap().len(), 2);
        let item = &r["matches"][0];
        assert_eq!(item["local"], "View");
        assert_eq!(item["provider"], "button.js");
        assert_eq!(item["component"]["binding"]["defaults"], 1);
        assert_eq!(item["component"]["binding"]["rest"], true);
        assert_eq!(item["call_sha256"], parity_core::sha256(CALL.as_bytes()));
        for (i, source) in clients.iter().enumerate() {
            let site = &item["sites"][i];
            assert_eq!(site["supplied"], json!(["title", "data-id"]));
            let [start, end]: [usize; 2] = serde_json::from_value(site["call"].clone()).unwrap();
            assert_eq!(&source[start..end], CALL);
        }
        assert_eq!(r["matches"][1]["sites"][0]["factory"], "jsxs");
        assert_eq!(r["matches"][1]["sites"][0]["supplied"], json!([]));
    }
}

#[test]
fn no_config_credit_for_dynamic_or_reserved_fields() {
    for props in [
        "args",
        "{...args}",
        "{ get title(){return 1} }",
        "{set title(x){}}",
        "{title(){}}",
        "{['title']:1}",
        "{[k]:1}",
        "{ title:1, title:2 }",
        "{title:1, 'title':2}",
        "{'__proto__':null}",
        "{ __proto__: proxy }",
        "{key: 'k'}",
        "{ref}",
        "{__self: x}",
        "{__source:x}",
        "{'2':1}",
        r"{'\x6bey':0}",
        r"{r\u0065f:0}",
    ] {
        let client = format!("{PREFIX}create(View,{props})");
        assert!(check([VIEW, MOVED], [&client; 2]).is_null(), "{props}");
    }
}

#[test]
fn reject_shadowing_escapes_writes_ambiguity_and_mutations() {
    let client = format!("{PREFIX}{CALL}");
    for code in [
        format!("{PREFIX}function f(create){{return {CALL}}}"),
        format!("{PREFIX}function f(View){{return {CALL}}}"),
        format!("{client};const extra = View"),
        format!("{client};export {{View}}"),
        format!("{client};View(null)"),
        format!("{client};create(View,{{...data}})"),
        format!("{client};eval('View(null)')"),
        format!("{client};View=other"),
        client.replace("react/jsx-runtime", "fake"),
        client.replace("create(View", "create?.(View"),
        client.replace("Button as", "Other as"),
        client.replace("./button", "./missing"),
        format!("{PREFIX}create(View,{{}},key)"),
        format!("{PREFIX}Reflect.apply(create,null,[View,{{}}])"),
    ] {
        assert!(check([VIEW, MOVED], [&code; 2]).is_null(), "{code}");
    }
    for changed in [
        format!("{MOVED}\nButton = x;"),
        MOVED.replace("render(", "different("),
        MOVED.replace("const", "let"),
        MOVED.replace("button", "changed"),
    ] {
        let original = if changed.contains("Button =") {
            format!("{VIEW}\nButton = x;")
        } else {
            VIEW.to_string()
        };
        assert!(check([&original, &changed], [&client; 2]).is_null());
    }
    for other in [
        client.replace("data.title", "null"),
        client.replace("create(View", "many(View"),
    ] {
        assert!(check([VIEW, MOVED], [&client, &other]).is_null());
    }
    let mut second = files(MOVED, &client);
    second.insert(
        "button/index.js".into(),
        ProjectFile {
            path: "button/index.js",
            text: Some(MOVED),
        },
    );
    assert!(prop_links([&files(VIEW, &client), &second]).is_none());
}

#[test]
fn enforce_reference_and_key_limits() {
    let fields = (0..33)
        .map(|i| format!("p{i}:1"))
        .collect::<Vec<_>>()
        .join(",");
    for client in [
        format!("{PREFIX}create(View,{{{fields}}})"),
        format!("{PREFIX}{}", format!("{CALL};").repeat(33)),
    ] {
        assert!(check([VIEW, MOVED], [&client; 2]).is_null());
    }
}
