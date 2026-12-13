use super::{Json, json, links, sha256};
use std::fmt::Write;

const MODEL: &str = include_str!("../../../parity-core/proofs/Script.lean");
const SCOPE: &str = "JSON-LD script body at matched server render sites only. No component, props, client, framework or application equivalence.";
const DOMAIN: &str = "Same prop read and serialization outcome. Any UTF-16 string including lone surrogates, or a shared abrupt or divergent prefix. Excludes normal non-string serialization results.";
const OBS: &str = "Same serialized script text after replacing every less-than code unit, or the same stopped prefix.";
const ASSUMPTIONS: [&str; 4] = [
    "Standard strict ESM and unmodified JSON.stringify and String.prototype.replaceAll. Shared inputs, serialization effects and scheduling. No interference, reflection or resource observations.",
    "Standard JSX factory with ordinary data props, no interception or extra props. Only observe server script content, never the JSX descriptor.",
    "Raw __html strings pass through unchanged. The child renderer preserves strings without U+003C as in React DOM 19.3.1 pushScriptImpl.",
    "No observation of client rendering, hydration, transport, warnings, resource hoisting, metadata or other output.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission, Oxc AST and bindings",
    "Parity script extraction, ECMAScript and React DOM correspondence, UTF-16 encoding and proof renderer",
    "Lean 4.36.0 toolchain and kernel for checked artifacts only",
];

fn context() -> Json {
    json!({"scope": SCOPE, "input_domain": DOMAIN, "observable_equivalence": OBS,
        "assumptions": ASSUMPTIONS, "trusted_computing_base": TRUST,
        "model_sha256": sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(matches: &[Json], scanned: usize, truncated: bool, ms: f64) -> Json {
    let mut result = context();
    result["schema_version"] = json!("parity.scripts.v1");
    result["checked_during_emission"] = json!(false);
    result["resource_budget"] = json!({"files":64,"matches":8,"syntax_units":8192});
    result["analysis"] = json!({"matches":matches,"scanned":scanned,"truncated":truncated});
    result["duration_ms"] = json!(ms);
    result
}

fn site(input: &Json) -> Result<String, String> {
    let key = input["prop"]
        .as_str()
        .ok_or("missing script prop")?
        .as_bytes();
    let channel = match input["channel"].as_str() {
        Some("raw") => "raw",
        Some("children") => "children",
        _ => return Err("invalid script channel".into()),
    };
    let units: Vec<u16> = serde_json::from_value(input["replacement"].clone())
        .map_err(|_| "invalid replacement units")?;
    Ok(format!("⟨{key:?}, .{channel}, {units:?}⟩"))
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.Script.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut audit = String::from(
        "'Parity.Script.eliminates' does not depend on any axioms\n'Parity.Script.verify' does not depend on any axioms\n",
    );
    for (i, item) in items.iter().enumerate() {
        let a = site(&item["sites"][0])?;
        let b = site(&item["sites"][1])?;
        writeln!(script,"def left{i} : Site := {a}\ndef right{i} : Site := {b}\ntheorem checked{i} : Agreement left{i} right{i} := verify left{i} right{i} rfl rfl rfl\n#print axioms checked{i}").expect("script theorem");
        writeln!(audit, "'{ns}.checked{i}' does not depend on any axioms").expect("script audit");
    }
    writeln!(script, "end {ns}").expect("script namespace");
    if script.len() > links::LIMIT {
        return Err("script proof exceeds byte budget".into());
    }
    Ok((script, audit))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.script-proof.v1");
    report["semantic_model"] = json!("script-body-v1");
    report["status"] = json!("INCONCLUSIVE");
    report["resource_budget"] = json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":links::LIMIT,"matches":8});
    links::run(
        &links::Spec {
            max_matches: 8,
            name: "script",
            namespace: "Script",
            section: "script_checks",
            sections: &["script_checks"],
            obligation,
        },
        args,
        report,
    )
}
