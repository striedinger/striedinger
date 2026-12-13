use super::{
    Json, json,
    links::{self, LIMIT},
    sha256,
};
use std::fmt::Write;

const MODEL: &str = concat!(
    include_str!("../../../parity-core/proofs/DataProps.lean"),
    include_str!("../../../parity-core/proofs/Control.lean")
);
const SCOPE: &str = "Search input handlers at the listed JSX sites only. Wrapper tag and role differ. No proof of caller reachability, DOM, dispatch or application equivalence.";
const DOMAIN: &str = "Successful JSX construction and corresponding component invocations reaching the paired return, with the recorded data prop keys and arbitrary corresponding values.";
const OBS: &str = "Equal projected child continuations with the same read-only bindings. The final rest spread cannot replace onChange, onFocus, onBlur or onKeyDown.";
const ASSUMPTIONS: [&str; 4] = [
    "Strict ESM after initialization with the recorded links and corresponding imports, globals, hooks, inputs and external replies.",
    "Standard React JSX with ordinary immutable data props, unmodified intrinsic prototypes, no extra keys from defaults, cloning, mutation or intermediaries.",
    "Same continuation for unchanged code. Exclude observation of the changed parent, ancestry, interaction through the host, event targets, reconciliation and reentry.",
    "No observation of source, locations, timing, resources, weak reachability or instrumentation.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission and Oxc bindings",
    "Parity module links, caller identity, handler and rest extraction, projected body comparison, key interning and Lean renderer",
    "Lean 4.36.0 toolchain and kernel for independently checked artifacts only",
];

fn context() -> Json {
    json!({"scope":SCOPE,"input_domain":DOMAIN,"observable_equivalence":OBS,"assumptions":ASSUMPTIONS,"trusted_computing_base":TRUST,"model_sha256":sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(checks: &parity_core::ControlChecks, ms: f64) -> Json {
    let mut r = context();
    r["schema_version"] = json!("parity.controls.v1");
    r["analysis"] = json!(checks);
    r["duration_ms"] = json!(ms);
    r["checked_during_emission"] = json!(false);
    r["resource_budget"] = json!({"candidates":64,"matches":8,"syntax_units":8192});
    r
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.Control.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut expected = String::from(
        "'Parity.DataProps.relocation' does not depend on any axioms\n'Parity.Control.verify' does not depend on any axioms\n",
    );
    for (i, item) in items.iter().enumerate() {
        let mut keys = parity_core::ControlChecks::EVENTS.to_vec();
        let [fields, supplied] = [
            &item["binding"]["properties"],
            &item["calls"][0]["supplied"],
        ]
        .map(|names| {
            names
                .as_array()
                .expect("control keys")
                .iter()
                .map(|v| {
                    let key = v.as_str().expect("property name");
                    if let Some(pos) = keys.iter().position(|k| *k == key) {
                        return pos;
                    }
                    keys.push(key);
                    keys.len() - 1
                })
                .collect::<Vec<_>>()
        });
        writeln!(script,"theorem checked{i} : Agreement {fields:?} {supplied:?} := verify _ _ rfl\n#print axioms checked{i}").expect("control theorem");
        writeln!(expected, "'{ns}.checked{i}' does not depend on any axioms")
            .expect("control audit");
    }
    writeln!(script, "end {ns}").expect("control namespace");
    if script.len() > LIMIT {
        return Err("control proof exceeds byte budget".into());
    }
    Ok((script, expected))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.control-proof.v1");
    report["status"] = json!("INCONCLUSIVE");
    report["semantic_model"] = json!("control-spread-v1");
    report["resource_budget"] =
        json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":LIMIT,"matches":8});
    links::run(
        &links::Spec {
            max_matches: 8,
            name: "control",
            namespace: "Control",
            section: "control_checks",
            sections: &["control_checks"],
            obligation,
        },
        args,
        report,
    )
}
