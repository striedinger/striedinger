use super::{Json, json, links, sha256};
use parity_core::PropLinks;
use std::fmt::Write;

const MODEL: &str = concat!(
    include_str!("../../../parity-core/proofs/DataProps.lean"),
    include_str!("../../../parity-core/proofs/PropLinks.lean")
);
const SCOPE: &str = "Component binding relocation at listed direct JSX calls only. No proof of caller evaluation, reachability, all uses, rendering, modules or application parity.";
const DOMAIN: &str = "Both listed calls reached with corresponding spread branch choices and field evaluations, with arbitrary paired values, aliasing and initialized bindings.";
const OBS: &str = "The ordinary keyless config passes through, giving the same bound values, defaults and ordered rest entries to the unchanged component continuation.";
const ASSUMPTIONS: [&str; 4] = [
    "Standard strict ESM and recorded import resolution. Corresponding live dependencies, globals and external choices.",
    "Production React jsx and jsxs pass an ordinary keyless config through. No prototype changes, defaultProps, cloning, mutation, intercepted dispatch or prop substitution before invocation.",
    "Same continuation for unchanged code, with corresponding states and identities. No other use exposes the modified declarations.",
    "Exclude source, locations, stack frames, instrumentation, allocation, timing, resources and weak reachability.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission, Oxc AST and bindings",
    "Parity provider relocation, import resolution, finite spread projection, key interning, React and ECMAScript correspondence and Lean renderer",
    "Lean 4.36.0 toolchain and kernel for checked artifacts only",
];

fn context() -> Json {
    json!({"scope": SCOPE, "input_domain": DOMAIN, "observable_equivalence": OBS,
        "assumptions": ASSUMPTIONS, "trusted_computing_base": TRUST,
        "model_sha256": sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(checks: &PropLinks, ms: f64) -> Json {
    let mut r = context();
    r["schema_version"] = json!("parity.prop-links.v2");
    r["analysis"] = json!(checks);
    r["duration_ms"] = json!(ms);
    r["checked_during_emission"] = json!(false);
    r["resource_budget"] = json!({"provider_candidates":512,"caller_candidates":512,
        "providers":32,"matches":256,"references_per_binding":32,"fields":32,"spreads":8,"choices":3,"references_per_side":512,"syntax_units":8192});
    r
}

fn intern<'a>(names: &'a Json, keys: &mut Vec<&'a str>) -> Vec<usize> {
    names
        .as_array()
        .expect("property list")
        .iter()
        .map(|v| {
            let key = v.as_str().expect("property name");
            if let Some(pos) = keys.iter().position(|k| *k == key) {
                return pos;
            }
            keys.push(key);
            keys.len() - 1
        })
        .collect()
}

fn shape<'a>(node: &'a Json, keys: &mut Vec<&'a str>) -> String {
    if node.is_array() {
        format!("(.fields {:?})", intern(node, keys))
    } else if let Some(index) = node["index"].as_u64() {
        format!(
            "(.branch {index} {} {})",
            shape(&node["yes"], keys),
            shape(&node["no"], keys)
        )
    } else {
        format!(
            "(.append {} {})",
            shape(&node["left"], keys),
            shape(&node["right"], keys)
        )
    }
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.PropLinks.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut audit = String::from(
        "'Parity.DataProps.relocation' does not depend on any axioms\n'Parity.PropLinks.verify' does not depend on any axioms\n'Parity.PropLinks.verifyBranches' does not depend on any axioms\n",
    );
    for (i, item) in items.iter().enumerate() {
        let binding = &item["component"]["binding"];
        let rest = binding["rest"].as_bool().ok_or("missing rest policy")?;
        let mut keys = vec!["key", "ref", "__proto__", "__self", "__source"];
        let [a, b] = [0, 1].map(|side| shape(&item["sites"][side]["supplied"], &mut keys));
        let pattern = intern(&binding["properties"], &mut keys);
        writeln!(script,"theorem checked{i} : AllBranches {a} {b} {pattern:?} {rest} := verifyBranches _ _ _ _ rfl rfl\n#print axioms checked{i}").expect("props theorem");
        writeln!(audit, "'{ns}.checked{i}' does not depend on any axioms").expect("props audit");
    }
    writeln!(script, "end {ns}").expect("props namespace");
    if script.len() > links::LIMIT {
        return Err("props proof exceeds byte budget".into());
    }
    Ok((script, audit))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.prop-proof.v2");
    report["semantic_model"] = json!("jsx-prop-links-v2");
    report["status"] = json!("INCONCLUSIVE");
    report["resource_budget"] = json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":links::LIMIT,"matches":256});
    links::run(
        &links::Spec {
            max_matches: 256,
            name: "prop",
            namespace: "PropLinks",
            section: "prop_links",
            sections: &["prop_links"],
            obligation,
        },
        args,
        report,
    )
}
