use super::{
    Json, json,
    links::{self, LIMIT},
    sha256,
};
use std::fmt::Write;

pub(crate) const MODEL: &str = include_str!("../../../parity-core/proofs/QueryPage.lean");

fn number(v: &Json) -> u64 {
    v.as_u64().expect("query page unsigned index")
}

fn node(out: &mut String, tree: &Json) {
    write!(out, ".element {} [", number(&tree["tag"])).expect("write tag");
    for (index, (key, value)) in tree["props"]
        .as_object()
        .expect("static props")
        .iter()
        .enumerate()
    {
        if index > 0 {
            out.push_str(", ");
        }
        write!(out, "({:?}, ", key.as_bytes()).expect("write key");
        if value.is_null() {
            out.push_str("none)");
        } else {
            write!(out, "some {})", number(value)).expect("write symbol");
        }
    }
    out.push_str("] [");
    for (index, child) in tree["children"]
        .as_array()
        .expect("page children")
        .iter()
        .enumerate()
    {
        if index > 0 {
            out.push_str(", ");
        }
        node(out, child);
    }
    out.push(']');
}

fn obligation(digest: &str, pages: &[Json]) -> Result<(String, String), String> {
    let mut script = format!("{MODEL}\nnamespace Parity.QueryPage.B{digest}\n");
    let mut expected = String::from("'Parity.QueryPage.verify' does not depend on any axioms\n");
    for (i, page) in pages.iter().enumerate() {
        let path: Vec<_> = page["suspense_path"]
            .as_array()
            .expect("page path")
            .iter()
            .map(number)
            .collect();
        let key = page["query_prop"].as_str().expect("prop name").as_bytes();
        write!(script, "\ndef page{i} : Page := ⟨").expect("write page");
        node(&mut script, &page["tree"]);
        writeln!(
            script,
            ", {path:?}, {}, {}, {key:?}, {}⟩",
            number(&page["suspense_binding"]),
            number(&page["loader_binding"]),
            number(&page["parameter"][0])
        )
        .expect("write page fields");
        writeln!(
            script,
            "theorem checked{i} : Forwards page{i} := verify page{i} rfl\n#print axioms checked{i}"
        )
        .expect("write check");
        writeln!(
            expected,
            "'Parity.QueryPage.B{digest}.checked{i}' does not depend on any axioms"
        )
        .expect("write audit");
        if script.len() > LIMIT {
            return Err("page proof exceeds byte budget".into());
        }
    }
    writeln!(script, "\nend Parity.QueryPage.B{digest}").expect("write script");
    if script.len() > LIMIT {
        return Err("page proof exceeds byte budget".into());
    }
    Ok((script, expected))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = json!({
        "schema_version":"parity.page-proof.v1","status":"INCONCLUSIVE","semantic_model":"query-forwarding-v1",
        "scope":"Only query forwarding in the common returned descriptor tree of each listed page. No proof of page completion, loader behavior, rendering or application equivalence.",
        "input_domain":"Arbitrary values of the listed stable page parameter binding on normal return.",
        "observable_equivalence":"The sole loader child of the selected Suspense descriptor receives exactly the original query value on both sides.",
        "assumptions":["Initialized strict ESM with the recorded bindings, ordinary data props and standard JSX construction preserving explicit own data props and children.","No interfering mutation, exotic props, special component defaults or reflection. Sibling components are opaque tokens."],
        "trusted_computing_base":["Git, filesystem, SHA-256, pinned TypeScript emission and Oxc bindings","Parity page selection, common byte comparison, descriptor and symbol extraction, UTF-8 keys and numeric Lean renderer","Lean 4.36.0 toolchain and kernel"],
        "model_sha256":sha256(MODEL.as_bytes()),
        "resource_budget":{"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":LIMIT,"pages":8}
    });
    links::run(
        &links::Spec {
            max_matches: 8,
            name: "query page",
            namespace: "QueryPage",
            sections: &["query_projections", "query_loaders", "query_pages"],
            section: "query_pages",
            obligation,
        },
        args,
        report,
    )
}
