use super::{
    Json, json,
    links::{self, LIMIT},
    sha256,
};
use std::fmt::Write;

const MODEL: &str = include_str!("../../../parity-core/proofs/Interaction.lean");
const SCOPE: &str = "Projected button and provider continuations only. Host tag and role differ. No proof of module initialization, actual dispatch, routing, DOM or application equivalence.";
const DOMAIN: &str = "Finite sequences of corresponding direct or mapped button events and provider actions after successful initialization.";
const OBS: &str = "Equal handler effects and final states under the shared continuation semantics with the outer host omitted. A pre-initialization read would differ.";
const ASSUMPTIONS: [&str; 4] = [
    "Strict ESM with the recorded bindings, no use before initialization, corresponding starting states, imports and globals. Unbound undefined always reads the standard value without effects.",
    "Ordinary data props, standard React JSX and hooks, dense ordinary arrays with standard map. Corresponding events, scheduling, external inputs and replies.",
    "Observe the returned button descriptors and corresponding closures in isolation. No observation of the omitted parent, role, ancestry, event targets, DOM, reconciliation or reentry through the changed view.",
    "No observation of source, locations, timing, resources, weak reachability or instrumentation.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission and Oxc bindings",
    "Parity link resolution, fragment and handler extraction, common continuation argument and Lean renderer",
    "Lean 4.36.0 toolchain and kernel for independently checked artifacts only",
];

fn context() -> Json {
    json!({"scope":SCOPE,"input_domain":DOMAIN,"observable_equivalence":OBS,"assumptions":ASSUMPTIONS,"trusted_computing_base":TRUST,"model_sha256":sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(checks: &parity_core::InteractionChecks, ms: f64) -> Json {
    let mut r = context();
    r["schema_version"] = json!("parity.interactions.v1");
    r["analysis"] = json!(checks);
    r["duration_ms"] = json!(ms);
    r["checked_during_emission"] = json!(false);
    r["resource_budget"] = json!({"candidates":64,"matches":8,"syntax_units":8192});
    r
}

fn site(row: &Json) -> String {
    let n = |x: &Json| x.as_u64().expect("interaction offset");
    let hashes = row["fragments"]
        .as_array()
        .expect("fragment hashes")
        .iter()
        .map(|h| {
            let digest = h.as_str().expect("fragment digest");
            assert!(digest.len() == 64 && digest.bytes().all(|b| b.is_ascii_hexdigit()));
            digest
        })
        .collect::<Vec<_>>();
    let seed = if row["alias"].is_null() {
        ".direct".to_owned()
    } else {
        format!(
            ".localRead {} {}",
            n(&row["alias"]["declaration"]),
            n(&row["alias"]["resolved"])
        )
    };
    format!(
        "⟨{hashes:?}, {seed}, {}, {}, {}, {}⟩",
        row["fieldset"].as_bool().expect("host tag"),
        n(&row["frame"][1]),
        n(&row["handlers"][0][0]),
        n(&row["handlers"][1][0])
    )
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.Interaction.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut expected = String::from("'Parity.Interaction.verify' does not depend on any axioms\n");
    for (i, item) in items.iter().enumerate() {
        let [a, b] = [0, 1].map(|j| site(&item["sides"][j]));
        writeln!(script,"def left{i} : Site := {a}\ndef right{i} : Site := {b}\ntheorem checked{i} : Agreement left{i} right{i} := verify left{i} right{i} (by decide) rfl rfl (by decide) rfl\n#print axioms checked{i}").expect("interaction theorem");
        writeln!(expected, "'{ns}.checked{i}' does not depend on any axioms")
            .expect("interaction audit");
    }
    writeln!(script, "end {ns}").expect("interaction namespace");
    if script.len() > LIMIT {
        return Err("interaction proof exceeds byte budget".into());
    }
    Ok((script, expected))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.interaction-proof.v1");
    report["status"] = json!("INCONCLUSIVE");
    report["semantic_model"] = json!("interaction-continuations-v1");
    report["resource_budget"] =
        json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":LIMIT,"matches":8});
    links::run(
        &links::Spec {
            max_matches: 8,
            name: "interaction",
            namespace: "Interaction",
            section: "interaction_checks",
            sections: &["interaction_checks"],
            obligation,
        },
        args,
        report,
    )
}
