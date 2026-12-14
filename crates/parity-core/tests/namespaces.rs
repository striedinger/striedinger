use parity_core::{NamespaceIndex, index_runtime};

fn index(files: &[(&str, &str)]) -> NamespaceIndex {
    let mut index = NamespaceIndex::default();
    index_runtime(files.iter().copied(), None, Some(&mut index)).unwrap();
    index
}

#[test]
fn namespaces_include_default_aliases_and_relative_named_imports() {
    let leaf = "export const value = [1,{key:true}];";
    let a = index(&[("app/page.js", "export {};"), ("leaf.js", leaf)]);
    let b = index(&[
        (
            "app/page.js",
            r"import {value as data} from '../leaf';
       export function z(){ throw data }
       export {data as a};
       export default async function f(){}",
        ),
        ("leaf.js", leaf),
    ]);
    let changes: Vec<_> = a.differences(&b).collect();
    assert_eq!(changes.len(), 1);
    assert_eq!(changes[0].original, Vec::<String>::new());
    assert_eq!(changes[0].candidate, ["a", "default", "z"]);
    assert_eq!(changes[0].imports[1]["leaf"], "leaf.js");
    assert!(changes[0].imports[0].is_empty());
    assert_eq!(
        b.differences(&a).next().unwrap().candidate,
        Vec::<String>::new()
    );
}

#[test]
fn namespace_discovery_excludes_effects_and_unresolved_or_ambiguous_links() {
    let a = index(&[("main.js", "export {};"), ("leaf.js", "export const x=1;")]);
    let leaf = "export const x = 'x';";
    let importer = "import {x} from './leaf'; export {x};";
    for main in [
        "export * from './leaf';",
        "export {x} from './leaf';",
        "export const x = globalThis.read();",
        "export const x = [foo()];",
        "export const x = { [foo()]: false };",
        "export const x = await Promise.resolve(null);",
        "export class C { static { throw 1 } }",
        "import {x} from 'leaf'; export {x};",
        "import {y} from './leaf'; export {y};",
        "import {x} from '../leaf'; export {x};",
        "import {x} from './missing'; export {x};",
        "import {x} from './leaf'; import {x as y} from './leaf.js'; export {x,y};",
        "export function ζ() {}",
    ] {
        let b = index(&[("main.js", main), ("leaf.js", leaf)]);
        assert!(a.differences(&b).next().is_none(), "{main}");
    }
    for b in [
        index(&[
            ("main.js", importer),
            ("leaf.js", leaf),
            ("leaf/index.js", leaf),
        ]),
        index(&[("main.js", importer), ("leaf/index.js", leaf)]),
        index(&[
            ("main.js", importer),
            ("leaf.js", "import {z} from './main'; export const x=()=>z;"),
        ]),
        index(&[("main.js", importer), ("leaf.js", "export const x=foo();")]),
    ] {
        assert!(a.differences(&b).next().is_none());
    }
}

#[test]
fn equal_keys_give_no_credit_for_different_values() {
    let a = index(&[("library.js", "export const a=true;export function b(){}")]);
    let b = index(&[(
        "library.js",
        "export function b(){throw 1} export const a=false;",
    )]);
    assert!(a.differences(&b).next().is_none());
}

#[test]
fn one_sided_request_requires_the_same_resolution_on_both_sides() {
    let dep = ("dep.js", "export const x=1;");
    let plain = ("main.js", "export {};");
    let imported = ("main.js", "import {x} from './dep'; export {x};");
    let b = index(&[imported, dep]);
    for a in [
        index(&[plain]),
        index(&[plain, dep, ("dep/index.js", dep.1)]),
    ] {
        assert!(a.differences(&b).next().is_none());
        assert!(b.differences(&a).next().is_none());
    }
    assert_eq!(index(&[plain, dep]).differences(&b).count(), 1);
}
