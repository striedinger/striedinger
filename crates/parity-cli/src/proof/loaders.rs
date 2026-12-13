use super::{Json, json, links, sha256};
use parity_core::LazyChecks;
use std::fmt::Write;

const MODEL: &str = include_str!("../../../parity-core/proofs/Lazy.lean");
const SCOPE: &str = "Listed React.lazy loader invocations only. No proof of target implementations, module evaluation, lazy consumers, rendering or application parity.";
const DOMAIN: &str = "Corresponding zero-argument calls with initialized bindings and a common dynamic import settlement and property lookup, including rejection and pending prefixes.";
const OBS: &str = "Same import request, promise return, intervening events, export read, and default value or rejection through the reaction job.";
const ASSUMPTIONS: [&str; 4] = [
    "Strict ESM with the recorded resolution. Shared import states, loader outcomes, external events, live bindings and property read effects. The target bodies may differ and remain obligations.",
    "Ordinary same-realm native import promises with unmodified constructors, species, then and FIFO jobs. No synchronous failure starting an import or registering a reaction.",
    "Fresh plain result records with no inherited thenables, accessors or interfering mutation. Corresponding identities and no observation of allocations.",
    "Exclude timing, context propagation, promise hooks, rejection tracking, instrumentation, reflection, stack traces and resource observations.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission, Oxc AST and bindings",
    "Parity loader matching, module resolution, ECMAScript import and promise correspondence and proof renderer",
    "Lean 4.36.0 toolchain and kernel for checked artifacts only",
];

fn context() -> Json {
    json!({"scope": SCOPE, "input_domain": DOMAIN, "observable_equivalence": OBS,
        "assumptions": ASSUMPTIONS, "trusted_computing_base": TRUST,
        "model_sha256": sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(matches: &LazyChecks, ms: f64) -> Json {
    let mut result = context();
    result["schema_version"] = json!("parity.loaders.v1");
    result["checked_during_emission"] = json!(false);
    result["resource_budget"] =
        json!({"files":64,"matches":32,"per_file":8,"statements":128,"syntax_units":8192});
    result["analysis"] = json!(matches);
    result["duration_ms"] = json!(ms);
    result
}

fn bytes(v: &Json) -> Result<&[u8], String> {
    Ok(v.as_str().ok_or("missing loader field")?.as_bytes())
}

fn site(s: &Json) -> Result<String, String> {
    let req = &s["import"];
    let owner = bytes(&req["owner"])?;
    let spec = bytes(&req["specifier"])?;
    let target = bytes(&req["target"])?;
    let key = bytes(&s["key"])?;
    let kind = match s["kind"].as_str() {
        Some("then") => "thenCall",
        Some("await") => "awaitCall",
        _ => return Err("invalid loader kind".into()),
    };
    Ok(format!(
        "⟨⟨{owner:?}, {spec:?}, {target:?}⟩, {key:?}, .{kind}⟩"
    ))
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.Lazy.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut audit = String::from("'Parity.Lazy.verify' does not depend on any axioms\n");
    for (i, item) in items.iter().enumerate() {
        let a = site(&item["sites"][0])?;
        let b = site(&item["sites"][1])?;
        writeln!(script,"def left{i} : Site := {a}\ndef right{i} : Site := {b}\ntheorem checked{i} : Agreement left{i} right{i} := verify left{i} right{i} rfl rfl\n#print axioms checked{i}").expect("loader theorem");
        writeln!(audit, "'{ns}.checked{i}' does not depend on any axioms").expect("loader audit");
    }
    writeln!(script, "end {ns}").expect("loader namespace");
    if script.len() > links::LIMIT {
        return Err("loader proof exceeds byte budget".into());
    }
    Ok((script, audit))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.loader-proof.v1");
    report["semantic_model"] = json!("lazy-import-v1");
    report["status"] = json!("INCONCLUSIVE");
    report["resource_budget"] = json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":links::LIMIT,"matches":32});
    links::run(
        &links::Spec {
            max_matches: 32,
            name: "loader",
            namespace: "Lazy",
            section: "loader_checks",
            sections: &["loader_checks"],
            obligation,
        },
        args,
        report,
    )
}
