use super::{
    Json, json,
    links::{self, LIMIT},
    sha256,
};
use std::fmt::Write;

const MODEL: &str = concat!(
    include_str!("../../../parity-core/proofs/Callback.lean"),
    include_str!("../../../parity-core/proofs/Registration.lean")
);
const SCOPE: &str = "Paired two-handler registrations with discarded results inside the recorded functions. No proof of callers, producer behavior, loaded modules, UI or application equivalence.";
const DOMAIN: &str = "Corresponding successful native promise registrations after initialization. Any finite visible FIFO job prefix including fulfillment, rejection, unrelated jobs or no settlement.";
const OBS: &str = "Equal ordered callback entries, arguments, effects, state and completion including thrown values and divergence. Erase private resumptions of the discarded helper promise.";
const ASSUMPTIONS: [&str; 4] = [
    "Strict ESM with the recorded links, same realm and corresponding bindings, private names, inputs, initial state, imports, producer effects and settlement. Global undefined is standard and effect-free.",
    "Ordinary native promises and unmodified Promise intrinsics, then, constructors and species. Standard FIFO jobs with corresponding external choices and no host interaction through private resumptions.",
    "No observation of discarded promises, rejection tracking, async context, hooks, stack, source, timing, instrumentation, weak reachability or resources.",
    "Shared transitions for byte-identical callback prefixes in corresponding lexical contexts. Dynamic import target behavior is outside this proof.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission and Oxc bindings",
    "Parity relative module resolution, producer, wrapper and callback extraction, ECMAScript job correspondence and Lean renderer",
    "Lean 4.36.0 toolchain and kernel for independently checked artifacts only",
];

fn context() -> Json {
    json!({"scope":SCOPE,"input_domain":DOMAIN,"observable_equivalence":OBS,"assumptions":ASSUMPTIONS,"trusted_computing_base":TRUST,"model_sha256":sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(
    mut matches: Vec<Json>,
    scanned: usize,
    skipped: usize,
    truncated: bool,
    ms: f64,
) -> Json {
    let truncated = truncated || matches.len() > 8;
    matches.truncate(8);
    let mut r = context();
    r["schema_version"] = json!("parity.registrations.v1");
    r["analysis"] =
        json!({"scanned":scanned,"skipped":skipped,"matches":matches,"truncated":truncated});
    r["duration_ms"] = json!(ms);
    r["checked_during_emission"] = json!(false);
    r["resource_budget"] = json!({"files":256,"sites":256,"matches":8,"syntax_units":8192,"providers_per_tree":128,"scheduling_seconds":10});
    r
}

fn tail(v: &Json) -> &'static str {
    match v.as_str().expect("callback tail") {
        "fallthrough" => ".fallthrough",
        "bare_return" => ".bareReturn",
        "return_undefined" => ".returnUndefined",
        _ => unreachable!("unknown callback tail"),
    }
}

fn site(item: &Json, i: usize) -> String {
    let side = &item["path"]["sides"][i];
    let fragments = [
        &side["prefix_sha256"],
        &side["pending_sha256"],
        &side["producer"]["declaration_sha256"],
        &item["checks"][0]["common_sha256"],
        &item["checks"][1]["common_sha256"],
    ]
    .map(|v| {
        let hash = v.as_str().expect("registration fragment");
        assert!(hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit()));
        hash
    });
    let discarded = matches!(item["result_use"][i].as_str(), Some("statement" | "void"));
    format!(
        "⟨{fragments:?}, {}, {}, {discarded}⟩",
        tail(&side["tails"][0]),
        tail(&side["tails"][1])
    )
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.Registration.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut expected = String::from(
        "'Parity.Callback.sameHistory' does not depend on any axioms\n'Parity.Registration.verify' does not depend on any axioms\n",
    );
    for (i, item) in items.iter().enumerate() {
        let [left, right] = [0, 1].map(|j| site(item, j));
        writeln!(script,"def left{i} : Site := {left}\ndef right{i} : Site := {right}\ntheorem checked{i} : Agreement left{i} right{i} := verify left{i} right{i} rfl rfl\n#print axioms checked{i}").expect("registration theorem");
        writeln!(expected, "'{ns}.checked{i}' does not depend on any axioms")
            .expect("registration audit");
    }
    writeln!(script, "end {ns}").expect("registration namespace");
    if script.len() > LIMIT {
        return Err("registration proof exceeds byte budget".into());
    }
    Ok((script, expected))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.registration-proof.v1");
    report["status"] = json!("INCONCLUSIVE");
    report["semantic_model"] = json!("registration-trace-v1");
    report["resource_budget"] =
        json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":LIMIT,"matches":8});
    links::run(
        &links::Spec {
            max_matches: 8,
            name: "registration",
            namespace: "Registration",
            section: "registration_checks",
            sections: &["registration_checks"],
            obligation,
        },
        args,
        report,
    )
}
