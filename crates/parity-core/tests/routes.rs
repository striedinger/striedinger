use parity_core::{RouteIndex, index_emission};
use serde_json::{Value, json};

fn inventory(files: &[(&str, &str)]) -> Value {
    let mut graph = RouteIndex::default();
    index_emission(files.iter().copied(), Some(&mut graph)).unwrap();
    serde_json::to_value(graph.inventory().unwrap()).unwrap()
}

#[test]
fn pages_include_ancestor_shells_but_handlers_and_siblings_do_not() {
    let files = [
        ("src/app/a/page.js", "import('./lazy');"),
        ("src/app/a/lazy.js", "export * from '../shared';"),
        ("src/app/shared/index.js", "import '../a/page';"),
        ("src/app/layout.js", "import './theme.js'"),
        ("src/app/theme.js", ""),
        ("src/app/a/error.mjs", ""),
        ("src/app/b/loading.js", ""),
        ("src/app/b/route.mjs", "import '../theme'"),
        ("src/layout.js", ""),
        ("other/page.js", ""),
    ];
    let report = inventory(&files);
    let entries = &report["entries"];
    assert_eq!(entries.as_object().unwrap().len(), 2);
    assert_eq!(
        entries["src/app/a/page.js"]["modules"],
        json!([
            "src/app/a/error.mjs",
            "src/app/a/lazy.js",
            "src/app/a/page.js",
            "src/app/layout.js",
            "src/app/shared/index.js",
            "src/app/theme.js"
        ])
    );
    assert_eq!(
        entries["src/app/b/route.mjs"]["modules"],
        json!(["src/app/b/route.mjs", "src/app/theme.js"])
    );
    assert_eq!(report["boundaries"], json!({}));
    let mut reversed = files;
    reversed.reverse();
    assert_eq!(inventory(&reversed), report);
}

#[test]
fn opaque_requests_and_ambiguity_are_visible_without_guessing_targets() {
    let report = inventory(&[
        (
            "app/page.js",
            "import x from 'react'; export * from './missing'; import(v); import('./a'); import('../../escape');",
        ),
        ("app/a.js", ""),
        ("app/a/index.js", ""),
    ]);
    assert_eq!(
        report["entries"]["app/page.js"]["modules"],
        json!(["app/page.js"])
    );
    let events = report["boundaries"]["app/page.js"].as_array().unwrap();
    assert_eq!(events.len(), 5);
    for (kind, spec) in [
        ("dynamic", ""),
        ("dynamic", "../../escape"),
        ("dynamic", "./a"),
        ("reexport", "./missing"),
        ("import", "react"),
    ] {
        assert!(
            events.iter().any(|e| e["specifier"] == spec
                && e["kind"] == kind
                && e["diagnostic"].is_string())
        );
    }
}

#[test]
fn limit_rejects_the_index_instead_of_dropping_the_last_route() {
    let mut index = RouteIndex::default();
    let names: Vec<_> = (0..513).map(|i| format!("app/{i}/page.js")).collect();
    index_emission(
        names.iter().map(|k| (k.as_str(), "export {};")),
        Some(&mut index),
    )
    .unwrap();
    assert!(index.inventory().is_err());
}
