use super::{Json, audit, json, pinned_lean, run_lean, sha256, write_new};
use std::time::Instant;

pub(super) fn verify(args: &[String], input: &str, result: &mut Json) -> Result<(), String> {
    let export = match &args[3..] {
        [] => None,
        [flag, path] if flag == "--emit-lean" && !path.is_empty() && !path.starts_with("--") => {
            Some(path)
        }
        _ => {
            return Err(
                "usage: parity verify-proof comparison.json --choice [--emit-lean fresh.lean]"
                    .into(),
            );
        }
    };
    let script = parity_core::choice_proof(input)?;
    let installed = pinned_lean()?;
    result["resource_budget"] =
        json!({"proof_process_seconds":20,"lean_memory_mb":2048,"tool_version_process_seconds":2});
    let now = Instant::now();
    let output = run_lean(&script)?;
    result["proof_checking_ms"] = json!(now.elapsed().as_secs_f64() * 1000.);
    if output.status.code() == Some(124) {
        result["status"] = json!("TIMEOUT");
        return Err("Lean choice check exceeded 20 seconds".into());
    }
    audit(
        &output,
        "'Parity.Choices.traces' does not depend on any axioms
'Parity.Choices.instanceTraces' does not depend on any axioms",
    )?;
    if let Some(path) = export {
        write_new(path, script.as_bytes())?;
    }
    result["scope"] = json!("Two abstract finite choice machines supplied in the certificate");
    result["semantic_model"] = json!("choice-traces-v1");
    result["evidence_kind"] = json!("lean-choice-traces");
    result["input_domain"] = json!(["abstract-choice-history"]);
    result["observable_equivalence"] = json!(
        "Equal pressed vectors and optional notification IDs for every finite sequence of valid option indices"
    );
    result["assumptions"] = json!([
        "One shared label ID table. Each notification becomes the next state before the next input."
    ]);
    result["limitations"] = json!([
        "Model only. No source binding, feasibility, framework, event delivery, DOM or application guarantee."
    ]);
    result["trusted_computing_base"] = json!([
        "Lean 4.36.0 kernel",
        "Restricted numeric model renderer, SHA-256 and axiom audit",
        "Operating system and toolchain"
    ]);
    result["tool_versions"]["lean"] = json!(installed);
    if let Some(obj) = result.as_object_mut() {
        obj.remove("source_mode");
        obj.remove("specification");
    }
    result["proof_artifacts"] = json!([{"theorem":"Parity.Choices.instanceTraces","axioms":[],"lean":installed,"path":args[1],"sha256":sha256(input.as_bytes()),"script_sha256":sha256(script.as_bytes()),"script_path":export}]);
    result["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}
