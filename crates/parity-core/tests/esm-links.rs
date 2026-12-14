use parity_core::esm_links;
use serde_json::json;

fn equivalent(a: &str, b: &str) -> bool {
    esm_links([a, b]).ok().flatten().is_some()
}

#[test]
fn ordered_records_preserve_default_namespace_and_indirect_names() {
    let a = r#"import "a"; import run, * as ns from "b"; import { value as x } from "a"; export { run as fire, x }; await run(ns, x);"#;
    let b = r#"import {} from "a"; import { default as run } from "b"; export { default as fire } from "b"; import * as ns from "b"; import { value as x } from "a"; export { value as x } from "a"; await run(ns, x);"#;
    for pair in [[a, b], [b, a]] {
        let links = esm_links(pair).unwrap().unwrap();
        let ranges = pair.map(|s| [0, s.find(" await").unwrap()]);
        assert_eq!(
            serde_json::to_value(links).unwrap(),
            json!({
                "ranges":ranges,
                "requests":["a","b"],
                "imports":[{"request":1,"imported":"default","local":"run"},
                           {"request":1,"imported":null,"local":"ns"},
                           {"request":0,"imported":"value","local":"x"}],
                "indirect":[{"request":1,"imported":"default","exported":"fire"},
                            {"request":0,"imported":"value","exported":"x"}]
            })
        );
    }
}

#[test]
fn all_groupings_preserve_order_and_reject_each_binding_mutation() {
    let original = "import { a,b,c,d,e,f } from 'm'; export { a, b, c, d, e, f };";
    for mask in 0..32 {
        let mut grouped = "import { a".to_owned();
        for (i, name) in "bcdef".chars().enumerate() {
            grouped.push_str(if mask & (1 << i) == 0 {
                ", "
            } else {
                " } from 'm'; import { "
            });
            grouped.push(name);
        }
        grouped.push_str(" } from 'm'; export { a,b,c,d,e,f } from 'm';");
        assert!(equivalent(original, &grouped));
        for name in "abcdef".chars() {
            let at = grouped
                .find(&format!(" {name},"))
                .or_else(|| grouped.find(&format!(" {name} }}")))
                .unwrap()
                + 1;
            let mut changed = grouped.clone();
            changed.insert_str(at, "other as ");
            assert!(!equivalent(original, &changed), "{changed}");
        }
    }
}

#[test]
fn dependencies_live_targets_names_and_executable_context_are_observable() {
    let original = "import 'a'; import {x,y} from 'b'; export { x as z }; use(x,y);";
    for candidate in [
        "import { x, y } from 'b'; import 'a'; export {x as z}; use(x,y);",
        "import {x,y} from 'b'; export {x as z}; use(x,y);",
        "import 'a'; import 'c'; import {x,y} from 'b'; export {x as z}; use(x,y);",
        "import 'a'; import { y, x } from 'b'; export {x as z}; use(x,y);",
        "import 'a'; import { y as x, x as y } from 'b'; export {x as z}; use(x,y);",
        "import 'a'; import {x,y} from 'b'; export {x as z} from 'a'; use(x,y);",
        "import 'a'; import {x,y} from 'b'; export {y as z}; use(x,y);",
        "import 'a'; import {x,y} from 'b'; export {x as v}; use(x,y);",
        "import 'a'; import {x,y} from 'b'; export {x as z}; use(y,x);",
        "import 'a'; import {x,y} from 'b'; export {x as z}; await use(x,y);",
        "'use client'; import 'a'; import {x,y} from 'b'; export {x as z}; use(x,y);",
        "import 'a'; import {x,y} from 'b'; export {x as z}; throw 1;",
    ] {
        assert!(!equivalent(original, candidate), "{candidate}");
    }
}

#[test]
fn reject_ambiguous_or_unsupported_prefixes() {
    for prefix in [
        "import {x, x} from 'm';",
        "import {x} from 'm'; export {x,x};",
        "import {x} from 'm' with { type: 'json' };",
        "import defer * as x from 'm';",
        "import source x from 'm';",
        "import * as ns from 'm'; export {ns};",
        "import x from 'm'; export * from 'm';",
        "import {x} from 'm' /* ignored */;",
        "import {x} from '\\u006d';",
        "import {x} from 'm'",
        "import {x} from ;",
        "import 'm'; export {missing};",
    ] {
        let changed = prefix
            .replace("from ", "from  ")
            .replace("export ", "export  ");
        assert!(!equivalent(prefix, &changed), "{prefix}");
    }
    let huge = "a".repeat(513);
    assert!(!equivalent(
        &format!("import {huge} from 'm';"),
        &format!("import {{default as {huge}}} from 'm';")
    ));
    let over = "import 'm';".repeat(129);
    assert!(!equivalent(&over, "import 'm';"));
    assert!(!equivalent(
        "import * as x from 'm';",
        "import { namespace as x } from 'm';"
    ));
}
