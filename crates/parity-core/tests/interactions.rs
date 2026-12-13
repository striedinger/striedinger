use parity_core::{ProjectFile, interaction_checks};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const VIEW: &str = r#"import {jsx,jsxs as group} from "react/jsx-runtime";
import {useNav as read} from "./provider";
export function Filters({ names }) {
    const { select } = read();
    return group("div", { role: "group", children: [jsx("button", { type: "button", "aria-pressed": true, onClick: function all(){ select(null); } }), names.map(function one(n) {
        const chosen = n === "x";
        return jsx("button", { type: "button", "aria-pressed": chosen, onClick: function pick(){ select(chosen ? null : n); } }, n);
    })] });
}"#;
const SOURCE: &str =
    "import {useOptimistic as use} from 'react';\nexport function useNav(){return use(undefined);}";
const FRAME: &str = r#""div", { role: "group", "#;
const NEW: &str = r#""fieldset", { "#;

fn local() -> String {
    SOURCE
        .replace(
            "export function",
            "const seed = undefined;\nexport function",
        )
        .replace("use(undefined)", "use(seed)")
}
fn files<'a>(view: &'a str, source: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("provider.js", source), ("filter.js", view)]
        .into_iter()
        .map(|(path, t)| {
            (
                path.to_owned(),
                ProjectFile {
                    path,
                    text: Some(t),
                },
            )
        })
        .collect()
}
fn pair(before: &str, after: &str, a: &str, b: &str) -> Value {
    json!(interaction_checks([&files(before, a), &files(after, b)]))
}

#[test]
fn post_initialization_is_symmetric_but_host_and_early_reads_differ() {
    let after = VIEW.replace(FRAME, NEW);
    let provider = local();
    for (l, r, x, y) in [
        (VIEW, after.as_str(), SOURCE, provider.as_str()),
        (after.as_str(), VIEW, provider.as_str(), SOURCE),
    ] {
        let result = pair(l, r, x, y);
        let link = &result["matches"][0];
        assert_eq!(link["provider"], "provider.js");
        assert_eq!(link["hook"], "useNav");
        let sides = &link["sides"];
        assert_eq!(sides[0]["fragments"], sides[1]["fragments"]);
        assert_ne!(sides[0]["fieldset"], sides[1]["fieldset"]);
        for (s, (v, p)) in sides.as_array().unwrap().iter().zip([(l, x), (r, y)]) {
            let slice = |a: &Value| {
                usize::try_from(a[0].as_u64().unwrap()).unwrap()
                    ..usize::try_from(a[1].as_u64().unwrap()).unwrap()
            };
            assert_eq!(&v[slice(&s["frame"])], if v == VIEW { FRAME } else { NEW });
            assert_eq!(
                &p[slice(&s["argument"])],
                if p == SOURCE { "undefined" } else { "seed" }
            );
            assert_eq!(s["alias"].is_null(), p == SOURCE);
            assert!(v[slice(&s["handlers"][1])].starts_with("function pick"));
        }
    }
}

#[test]
fn changes_to_either_continuation_block_the_link() {
    let new = VIEW.replace(FRAME, NEW);
    for change in [
        new.replace("select(null)", "select(0)"),
        new.replace("null : n", "null : false"),
        new.replace("chosen ?", "!chosen ?"),
        new.replace("read()", "read(other)"),
        new.replace("type: \"button\"", "type: \"submit\""),
        new.replace("useNav as", "useOther as"),
        new.replace("group(", "jsx("),
        new.replace("names.map", "names.filter"),
        new.replace("children:", "role: 'group', children:"),
        new.replace("children:", "...props, children:"),
    ] {
        assert!(pair(VIEW, &change, SOURCE, &local()).is_null(), "{change}");
    }
    for change in [
        local().replace("const seed", "let seed"),
        local().replace("= undefined", "= null"),
        local().replace("use(seed)", "use(seed,1)"),
        local().replace("return use", "log(); return use"),
        local().replace("use(seed)", "use(undefined)"),
        local().replace("const seed", "export const seed"),
        local().replace("use(seed)", "use(globalThis.seed)"),
    ] {
        assert!(pair(VIEW, &new, SOURCE, &change).is_null(), "{change}");
    }
}

#[test]
fn common_unsafe_contexts_do_not_certify() {
    let new = VIEW.replace(FRAME, NEW);
    for (from, to) in [
        ("useNav()", "useNav(undefined)"),
        ("useNav()", "useNav(seed)"),
        ("return use", "log(seed); return use"),
        ("return use", "eval('seed'); return use"),
        ("return use", "return use(undefined), use"),
        ("'react'", "'other'"),
        ("useNav()", "other()"),
        ("return use", "return use?."),
        ("return use", "return (use => use"),
        ("return use", "seed=1; return use"),
    ] {
        assert!(
            pair(
                VIEW,
                &new,
                &SOURCE.replace(from, to),
                &local().replace(from, to)
            )
            .is_null(),
            "{to}"
        );
    }
    for (from, to) in [
        ("names.map", "names.flatMap"),
        ("onClick: function", "onClick: async function"),
        ("read()", "read?.()"),
        ("Filters({ names })", "Filters({ names, read })"),
        ("read()", "other()"),
        ("react/jsx-runtime", "other"),
        ("type:", "get role(){return 'fake'}, type:"),
        ("children:", "...extra, children:"),
        ("useNav as", "other as"),
        ("provider", "missing"),
    ] {
        assert!(
            pair(
                &VIEW.replace(from, to),
                &new.replace(from, to),
                SOURCE,
                &local()
            )
            .is_null(),
            "{to}"
        );
    }
}

#[test]
fn ambiguous_import_and_truncated_discovery_fail_closed() {
    let new = VIEW.replace(FRAME, NEW);
    let source = local();
    let mut a = files(VIEW, SOURCE);
    let mut b = files(&new, &source);
    b.insert(
        "provider/index.js".to_owned(),
        ProjectFile {
            path: "provider/index.js",
            text: Some(&source),
        },
    );
    assert!(interaction_checks([&a, &b]).is_none());
    b.remove("provider/index.js");
    for i in 0..8 {
        a.insert(
            format!("view{i}.js"),
            ProjectFile {
                path: "view.js",
                text: Some(VIEW),
            },
        );
        b.insert(
            format!("view{i}.js"),
            ProjectFile {
                path: "view.js",
                text: Some(&new),
            },
        );
    }
    let checks = json!(interaction_checks([&a, &b]));
    assert_eq!(checks["truncated"], true);
    assert_eq!(checks["matches"].as_array().unwrap().len(), 8);
}
