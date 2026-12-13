use parity_core::{AsyncLibrary, ProjectFile, continuations};
use serde_json::{Value, json};

const HELPER: &str = "export async function settle(p, ok, fail) { let v; try { v = await p; } catch (e) { if (!fail) throw e; fail(e); return; } await ok(v); }";
const LEFT: &str = "import {matches as test} from './predicate'; export async function run(input){return Object.keys(input).some(test)}";
const RIGHT: &str = "import {matches as check} from './predicate'; export async function run(input){return Object.keys(input).some(function forward(key){return check(key)})}";
const PREDICATE: &str = "import {unrelated} from 'external'; export const values=[unrelated]; export function matches(value){return /^s$/iu.test(value)}";

fn evidence(right: &str, predicate: &str, ambiguous: bool) -> Value {
    let original = PREDICATE.replace("/iu.", "/i.");
    let mut libraries =
        [(LEFT, original.as_str()), (right, predicate)].map(|(producer, matcher)| {
            let mut files = [
                ("helper.js", HELPER),
                ("api.js", producer),
                ("predicate.js", matcher),
            ]
            .into_iter()
            .map(|(path, text)| {
                (
                    path.to_owned(),
                    ProjectFile {
                        path,
                        text: Some(text),
                    },
                )
            })
            .collect::<std::collections::BTreeMap<_, _>>();
            if ambiguous {
                let path = "predicate/index.js";
                files.insert(
                    path.into(),
                    ProjectFile {
                        path,
                        text: Some(matcher),
                    },
                );
            }
            AsyncLibrary::new(files)
        });
    let before = "import { run } from './api.js'; run(input).then(function show(result){if(result)display()})";
    let after = "import { run } from './api.js'; import { settle } from './helper.js'; settle(run(input),function show(result){if(result)display()})";
    let sites = continuations("caller.js", [before, after], &mut libraries).unwrap();
    assert_eq!(sites.len(), 1);
    json!(sites[0].key_probe(&libraries).unwrap())
}

#[test]
fn follows_an_aliased_forwarder_back_to_the_predicate_and_keeps_source_spans() {
    let row = evidence(RIGHT, PREDICATE, false);
    assert!(row["inputs"].as_array().unwrap().contains(&json!("ſ")));
    for (i, text) in [LEFT, RIGHT].into_iter().enumerate() {
        let site = &row["sites"][i];
        assert_eq!(site["forwarded"], i == 1);
        assert_eq!(site["export"], "matches");
        assert_eq!(row["providers"][i]["flags"], ["i", "iu"][i]);
        let pos = &site["reference"];
        let index = |j: usize| usize::try_from(pos[j].as_u64().unwrap()).unwrap();
        assert_eq!(&text[index(0)..index(1)], ["test", "check"][i]);
    }
}

#[test]
fn uncertain_linkage_and_changed_key_sources_give_no_predicate_evidence() {
    assert!(evidence(RIGHT, PREDICATE, true).is_null());
    for right in [
        RIGHT.replace("run(input)", "run(input, Object)"),
        RIGHT.replace("run(input)", "run(input, check)"),
        RIGHT.replace("forward(key)", "check(key)"),
        RIGHT.replace("check(key)", "check('x')"),
        RIGHT.replace("check(key)", "check(key, 0)"),
        RIGHT.replace("keys(input)", "keys(other)"),
        RIGHT.replace("keys(input)", "keys(...input)"),
        RIGHT.replace(".some(", ".some?.("),
        RIGHT.replace("function forward", "async function forward"),
        RIGHT.replace(
            "return Object",
            "Object.keys(input).some(check); return Object",
        ),
        RIGHT.replace("return Object", "return () => Object"),
        RIGHT.replace("'./predicate'", "'external'"),
        RIGHT.replace("return check", "log();return check"),
    ] {
        assert!(evidence(&right, PREDICATE, false).is_null(), "{right}");
    }
}

#[test]
fn rejects_mutable_stateful_or_impure_predicates() {
    for predicate in [
        PREDICATE.replace("/iu.", "/ig."),
        PREDICATE.replace("/iu.", "/iy."),
        PREDICATE.replace("function matches", "async function matches"),
        PREDICATE.replace("return /", "log();return /"),
        PREDICATE.replace("test(value)", "test(other)"),
        PREDICATE.replace("test(value)", "test(value.trim())"),
        PREDICATE.replace("matches(value)", "matches(value='x')"),
        format!("{PREDICATE}; matches = other;"),
        format!("{PREDICATE}; eval('ignored')"),
        PREDICATE.replace("/iu.", "/i."),
    ] {
        assert!(evidence(RIGHT, &predicate, false).is_null(), "{predicate}");
    }
}
