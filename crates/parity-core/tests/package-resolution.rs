use parity_core::{PackageComparison, ProjectFile, compare_package};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const COUNTER: &str = "export let value=0;export function inc(){value++}";
const FORWARD: &str = "export {value,inc} from '../hidden.js';";
const MAP: &str = r#"{"exports":{"./*":"./src/*.js"}}"#;
type Sources<'a> = &'a [(&'a str, &'a str)];

fn check(manifest: &str, inputs: [Sources<'_>; 2]) -> Result<Value, String> {
    let files = inputs.map(|input| {
        input
            .iter()
            .map(|&(path, text)| {
                (
                    path.to_string(),
                    ProjectFile {
                        path,
                        text: Some(text),
                    },
                )
            })
            .collect::<BTreeMap<_, _>>()
    });
    match compare_package(manifest, files.each_ref())? {
        PackageComparison::Literal(_) => Err("unexpected literal contract".into()),
        PackageComparison::Resolved { entries, graph } => {
            Ok(json!({"entries":entries,"graph":graph}))
        }
    }
}

#[test]
fn exact_prefix_and_trailer_priority_are_independent_of_key_order() {
    let files = [
        ("src/rows/a.js", COUNTER),
        ("src/rows/b.js", COUNTER),
        ("src/rows/c.mjs.js", COUNTER),
        ("src/more/d.js", COUNTER),
        ("other/special.js", COUNTER),
        ("more/b.js", COUNTER),
        ("nested/c.js", COUNTER),
    ];
    let a = r#"{"exports":{"./*":"./src/*.js","./rows/*":"./more/*.js","./rows/*.mjs":"./nested/*.js","./rows/a":"./other/special.js"}}"#;
    let b = r#"{"exports":{"./rows/a":"./other/special.js","./rows/*.mjs":"./nested/*.js","./rows/*":"./more/*.js","./*":"./src/*.js"}}"#;
    let proof = check(a, [&files; 2]).unwrap();
    assert_eq!(proof, check(b, [&files; 2]).unwrap());
    assert!(proof["graph"].is_null());
    let entries = proof["entries"].as_array().unwrap();
    assert_eq!(entries.len(), 4);
    for (row, (key, path)) in entries.iter().zip([
        ("./more/d", "src/more/d.js"),
        ("./rows/a", "other/special.js"),
        ("./rows/b", "more/b.js"),
        ("./rows/c.mjs", "nested/c.js"),
    ]) {
        assert_eq!(row["subpath"], key);
        assert_eq!(row["source"], path);
    }
}

#[test]
fn check_every_condition_and_each_live_binding() {
    let before = [
        ("src/a.js", COUNTER),
        ("web/a.js", "export const env='web';"),
    ];
    let after = [("src/a.js", FORWARD), ("hidden.js", COUNTER), before[1]];
    let manifest = r#"{"exports":{"./*":{"react-server":"./src/*.js","browser":"./web/*.js","default":"./src/*.js"}}}"#;
    for inputs in [[&before[..], &after[..]], [&after[..], &before[..]]] {
        let proof = check(manifest, inputs).unwrap();
        let entries = proof["entries"].as_array().unwrap();
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0]["condition"], "react-server");
        assert_eq!(entries[1]["condition"], "browser");
        assert_eq!(entries[2]["condition"], "default");
        assert_eq!(proof["graph"]["entries"].as_array().unwrap().len(), 2);
    }
    let mut changed = after;
    changed[2].1 = "export const env='server';";
    assert!(check(manifest, [&before, &changed]).is_err());
    changed = after;
    changed[0].1 = "export {inc as value, value as inc} from '../hidden.js';";
    assert!(check(manifest, [&before, &changed]).is_err());
    let sugar = r#"{"exports":{"node":"./src/a.js","default":"./web/a.js"}}"#;
    assert_eq!(
        check(sugar, [&before; 2]).unwrap()["entries"][0]["subpath"],
        "."
    );
}

#[test]
fn union_catches_partial_and_shadowed_entries() {
    let one = [("src/a.js", COUNTER)];
    let two = [one[0], ("src/new.js", "export {value} from './a.js';")];
    for inputs in [[&one[..], &two[..]], [&two[..], &one[..]]] {
        assert!(check(MAP, inputs).is_err());
    }
    for manifest in [
        r#"{"exports":{"./*":"./src/*.js","./a":"./missing.js"}}"#,
        r#"{"exports":{"./*":{"react-server":"./missing/*.js","default":"./src/*.js"}}}"#,
        r#"{"exports":{"./*":"./other/*.js"}}"#,
    ] {
        assert!(check(manifest, [&one; 2]).is_err(), "{manifest}");
    }
    let shadowed = [("src/sub/a.js", COUNTER)];
    assert!(
        check(
            r#"{"exports":{"./*":"./src/*.js","./sub/*":"./missing/*.js"}}"#,
            [&shadowed; 2]
        )
        .is_err()
    );
}

#[test]
fn reject_exotic_maps_and_path_escapes() {
    let files = [("src/a.js", COUNTER)];
    for exports in [
        r#"{"./*":"./src/*.js","./a":null}"#,
        r#"{"./*":"./src/*.js","default":"./src/a.js"}"#,
        r#"{"./*":{"default":"./src/*.js","node":"./src/*.js"}}"#,
        r#"{"./*":{"default":"./src/*.js","defau\u006ct":"./src/*.js"}}"#,
        r#"{"./*":{"0":"./src/*.js","default":"./src/*.js"}}"#,
        r#"{"./*":{"node":"./src/*.js"}}"#,
        r#"{"./*":{"node":{"default":"./src/*.js"},"default":"./src/*.js"}}"#,
        r#"{"./*":["./src/*.js"]}"#,
        r#"{"./*":"./src/a.js"}"#,
        r#"{"./**":"./src/*.js"}"#,
        r#"{"./*":"./src/*/*.js"}"#,
        r#"{"./*":"./src/../src/*.js"}"#,
        r#"{"./*":"./src/*.js","./unmatched/*":"./node_modules/*.js"}"#,
        r#"{"./*":"./src/*.js","./unmatched/*":"./%2e/*.js"}"#,
    ] {
        assert!(
            check(&format!(r#"{{"exports":{exports}}}"#), [&files; 2]).is_err(),
            "{exports}"
        );
    }
    for name in [
        "src/../a.js",
        "src/Node_Modules/a.js",
        "src/%61.js",
        "src//a.js",
        "src/a#b.js",
    ] {
        let bad = [files[0], (name, COUNTER)];
        assert!(check(MAP, [&bad; 2]).is_err(), "{name}");
    }
}

#[test]
fn caps_apply_after_expansion_and_before_graph_credit() {
    let names = (0..129).map(|i| format!("src/x{i}.js")).collect::<Vec<_>>();
    let files = names
        .iter()
        .map(|key| (key.as_str(), COUNTER))
        .collect::<Vec<_>>();
    assert!(check(MAP, [&files[..128]; 2]).is_ok());
    assert!(check(MAP, [&files; 2]).is_err());
    let manifest = r#"{"exports":{"./*":{"node":"./src/*.js","default":"./src/*.js"}}}"#;
    assert!(check(manifest, [&files[..64]; 2]).is_ok());
    assert!(check(manifest, [&files[..65]; 2]).is_err());
}
