use parity_core::{ProjectFile, package_initialization};
use std::collections::BTreeMap;

type Sources<'a> = &'a [(&'a str, &'a str)];

fn check(manifest: &str, left: Sources<'_>, right: Sources<'_>) -> bool {
    let files = [left, right].map(|inputs| {
        inputs
            .iter()
            .map(|&(path, code)| {
                (
                    path.to_owned(),
                    ProjectFile {
                        path,
                        text: Some(code),
                    },
                )
            })
            .collect::<BTreeMap<_, _>>()
    });
    package_initialization(manifest, files.each_ref()).is_ok()
}

const ONE: &str = r#"{"exports":"./api.js"}"#;
const TWO: &str = r#"{"exports":{".":"./api.js","./math":"./math.js"}}"#;
const CELL: &str = "export let value=1; export function inc(){value++;}";
const BRIDGE: &str = "export {value,inc} from './state.js';";

#[test]
fn relocate_live_cells_while_preserving_public_aliases() {
    let before = [
        ("api.js", CELL),
        ("math.js", "export {value as counter} from './api.js';"),
    ];
    let after = [
        ("api.js", BRIDGE),
        ("state.js", CELL),
        ("math.js", "export {value as counter} from './state.js';"),
    ];
    assert!(check(TWO, &before, &after));
    assert!(check(TWO, &after, &before));
    let mut broken = after;
    broken[2].1 = "export {inc as counter} from './state.js';";
    assert!(!check(TWO, &before, &broken));
    broken[2].1 = "export {value as another} from './state.js';";
    assert!(!check(TWO, &before, &broken));
}

#[test]
fn package_targets_are_explicit_unique_exact_and_present() {
    let files = [("api.js", CELL)];
    for manifest in [
        "{}",
        "[]",
        r#"["./api.js"]"#,
        r#"[{"exports":"./api.js"}]"#,
        r#"{"exports":{}}"#,
        r#"{"exports":{"./*":"./api.js"}}"#,
        r#"{"exports":{"import":"./api.js"}}"#,
        r#"{"exports":{".":{"default":"./api.js"}}}"#,
        r#"{"exports":["./api.js"]}"#,
        r#"{"exports":null}"#,
        r#"{"exports":{"." : "./bad.js","\u002e":"./api.js"}}"#,
        r#"{"exports":"./bad.js","exports":"./api.js"}"#,
        r#"{"exports":"./api.ts"}"#,
        r#"{"exports":"./api.js#v"}"#,
        r#"{"exports":"./x/../api.js"}"#,
        r#"{"exports":"./node_modules/api.js"}"#,
        r#"{"exports":"./%61pi.js"}"#,
        r#"{"exports":"./API.js"}"#,
        TWO,
    ] {
        assert!(!check(manifest, &files, &files), "{manifest}");
    }
}

#[test]
fn do_not_merge_split_or_guess_private_identities() {
    let before = [("api.js", CELL)];
    assert!(!check(
        ONE,
        &before,
        &[("api.js", BRIDGE), ("state.js", CELL), ("extra.js", CELL)]
    ));
    let split = [
        (
            "api.js",
            "export {value} from './a.js'; export {inc} from './b.js';",
        ),
        ("a.js", CELL),
        ("b.js", CELL),
    ];
    assert!(!check(ONE, &split, &before));
    let aliased = [
        (
            "api.js",
            "export {value} from './a.js'; export {inc} from './a.js';",
        ),
        ("a.js", CELL),
        ("b.js", CELL),
    ];
    assert!(!check(ONE, &aliased, &split));
    let changed = [
        ("api.js", BRIDGE),
        (
            "state.js",
            "export let value=2; export function inc(){value++;}",
        ),
    ];
    assert!(!check(ONE, &before, &changed));
}

#[test]
fn namespaces_need_identity_and_the_same_exported_cells() {
    let code = "import * as lib from './lib.js'; export function get(){return lib;}";
    let original = [("api.js", code), ("lib.js", CELL)];
    let moved = [("api.js", code), ("lib.js", BRIDGE), ("state.js", CELL)];
    assert!(check(ONE, &original, &moved));
    let mut changed = moved;
    changed[1].1 = "export {inc} from './state.js';";
    assert!(!check(ONE, &original, &changed));
    changed = moved;
    changed[0].1 = "import * as lib from './state.js'; export function get(){return lib;}";
    assert!(!check(ONE, &original, &changed));
}

#[test]
fn guard_entry_order_even_when_private_bodies_are_unchanged() {
    let mut original = [
        ("api.js", "import './a.js'; import './b.js';"),
        ("a.js", "log(1);"),
        ("b.js", "throw Error();"),
    ];
    let after = [
        ("api.js", "import './barrel.js';"),
        ("barrel.js", "import './b.js'; import './a.js';"),
        ("a.js", "log(1);"),
        ("b.js", "throw Error();"),
    ];
    assert!(!check(ONE, &original, &after));
    original[0].1 = "import './b.js'; import './a.js';";
    assert!(check(ONE, &original, &after));
}

#[test]
fn preserve_environment_during_relocation() {
    let original = [
        (
            "api.js",
            "import {value} from './state.js'; export function f(){return value;}",
        ),
        ("state.js", CELL),
    ];
    let mut moved = [
        ("api.js", "export {f} from './lib/f.js';"),
        (
            "lib/f.js",
            "import {value} from '../state.js'; export function f(){return value;}",
        ),
        ("state.js", CELL),
    ];
    assert!(check(ONE, &original, &moved));
    moved[1].1 = "import {inc as value} from '../state.js'; export function f(){return value;}";
    assert!(!check(ONE, &original, &moved));
    moved[1].1 = "export function f(){return value;}";
    assert!(!check(ONE, &original, &moved));
    moved[1].1 = "import {value} from './state.js'; export function f(){return value;}";
    assert!(!check(ONE, &original, &moved));
}
