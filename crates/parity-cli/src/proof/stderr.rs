use super::{Json, json, links, sha256};
use std::fmt::Write;

const MODEL: &str = include_str!("../../../parity-core/proofs/Stderr.lean");
const SCOPE: &str = "Single discarded JSON warning versus direct stderr line in each listed emitted module. No unconditional Node, Next or application parity.";
const DOMAIN: &str = "Arbitrary finite prefixes of a common state machine. Serialization produces a UTF-16 string or has shared abrupt or divergent behavior before delivery.";
const OBS: &str = "Ordered stderr strings, shared external events, modeled state and completion after any number of steps. Discard the write return value.";
const ASSUMPTIONS: [&str; 4] = [
    "Strict ESM with stable globals and unmodified Node 26.13.1 console, process.stderr and JSON.stringify. Pure, total callee lookups with no observable initialization.",
    "Successful ordered writes with common encoding and stream effects. No subscribers, console grouping, redirection, interception, write failures, observable callbacks, listener changes or backpressure observations.",
    "Common continuation and state transitions outside the edit, including serialization effects, external choices, dependencies and scheduling.",
    "Exclude reflection, source and stack locations, instrumentation, timing, resource exhaustion and weak reachability.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission, Oxc AST and bindings",
    "Parity statement and comment extraction, ECMAScript and Node correspondence, common machine abstraction and proof renderer",
    "Lean 4.36.0 toolchain and kernel for checked artifacts only",
];

fn context() -> Json {
    json!({"scope":SCOPE,"input_domain":DOMAIN,"observable_equivalence":OBS,"assumptions":ASSUMPTIONS,"trusted_computing_base":TRUST,"model_sha256":sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(matches: &[Json], scanned: usize, truncated: bool, ms: f64) -> Json {
    let mut result = context();
    result["schema_version"] = json!("parity.stderr.v1");
    result["checked_during_emission"] = json!(false);
    result["resource_budget"] = json!({"files":64,"matches":8,"syntax_units":8192});
    result["analysis"] = json!({"matches":matches,"scanned":scanned,"truncated":truncated});
    result["duration_ms"] = json!(ms);
    result
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.Stderr.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut audit = String::from(
        "'Parity.Stderr.verify' does not depend on any axioms\n'Parity.Stderr.distinguish' does not depend on any axioms\n",
    );
    for (i, item) in items.iter().enumerate() {
        let sites = &item["sites"];
        let (idx, reverse) = match (sites[0]["sink"].as_str(), sites[1]["sink"].as_str()) {
            (Some("warn"), Some("write")) => (1, false),
            (Some("write"), Some("warn")) => (0, true),
            _ => return Err("expected one warning and one write".into()),
        };
        let units: Vec<u16> =
            serde_json::from_value(sites[idx]["suffix"].clone()).map_err(|_| "invalid suffix")?;
        let write = format!("(.write {units:?})");
        let (a, b, symm) = if reverse {
            (write.as_str(), ".warn", ".symm")
        } else {
            (".warn", write.as_str(), "")
        };
        writeln!(script,"theorem checked{i} : Agreement {a} {b} := by\n  intro S E R m s t n\n  exact (verify {units:?} rfl m s t n){symm}\n#print axioms checked{i}").expect("stderr theorem");
        writeln!(audit, "'{ns}.checked{i}' does not depend on any axioms").expect("stderr audit");
    }
    writeln!(script, "end {ns}").expect("stderr namespace");
    if script.len() > links::LIMIT {
        return Err("stderr proof exceeds byte budget".into());
    }
    Ok((script, audit))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.stderr-proof.v1");
    report["semantic_model"] = json!("stderr-traces-v1");
    report["status"] = json!("INCONCLUSIVE");
    report["resource_budget"] = json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":links::LIMIT,"matches":8});
    links::run(
        &links::Spec {
            max_matches: 8,
            name: "stderr",
            namespace: "Stderr",
            section: "stderr_checks",
            sections: &["stderr_checks"],
            obligation,
        },
        args,
        report,
    )
}
