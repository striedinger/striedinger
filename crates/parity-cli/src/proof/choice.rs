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
                "usage: parity verify-proof model.json (--choice | --panel | --resource) [--emit-lean fresh.lean]"
                    .into(),
            );
        }
    };
    let panel = args[2] == "--panel";
    let resource = args[2] == "--resource";
    let (script, module) = if resource {
        (parity_core::resource_proof(input)?, "Parity.Resources")
    } else if panel {
        (parity_core::panel_proof(input)?, "Parity.Panels")
    } else {
        (parity_core::choice_proof(input)?, "Parity.Choices")
    };
    let installed = pinned_lean()?;
    result["resource_budget"] =
        json!({"proof_process_seconds":20,"lean_memory_mb":2048,"tool_version_process_seconds":2});
    let now = Instant::now();
    let output = run_lean(&script)?;
    result["proof_checking_ms"] = json!(now.elapsed().as_secs_f64() * 1000.);
    if output.status.code() == Some(124) {
        result["status"] = json!("TIMEOUT");
        return Err("Lean model check exceeded 20 seconds".into());
    }
    let theorem = format!("{module}.instanceTraces");
    let names: &[&str] = if resource {
        &["Parity.Resources.traces", &theorem]
    } else if panel {
        &[
            "Parity.Choices.traces",
            "Parity.Panels.traces",
            "Parity.Panels.projection",
            "Parity.Panels.checked",
            &theorem,
        ]
    } else {
        &["Parity.Choices.traces", &theorem]
    };
    let expected = names
        .iter()
        .map(|name| format!("'{name}' does not depend on any axioms"))
        .collect::<Vec<_>>()
        .join("\n");
    audit(&output, &expected)?;
    if let Some(path) = export {
        write_new(path, script.as_bytes())?;
    }
    describe(&args[2], input, result)?;
    result["limitations"] = json!([
        "Model only. No source binding, feasibility, framework, event delivery, DOM or application guarantee."
    ]);
    result["trusted_computing_base"] = json!([
        "Lean 4.36.0 kernel",
        "Restricted data-only model renderer, SHA-256 and axiom audit",
        "Operating system and toolchain"
    ]);
    result["tool_versions"]["lean"] = json!(installed);
    if let Some(obj) = result.as_object_mut() {
        obj.remove("source_mode");
        obj.remove("specification");
    }
    result["proof_artifacts"] = json!([{"theorem":theorem,"axioms":[],"lean":installed,"path":args[1],"sha256":sha256(input.as_bytes()),"script_sha256":sha256(script.as_bytes()),"script_path":export}]);
    result["status"] = if resource {
        json!("BOUNDED_EQUIVALENT")
    } else {
        json!("PROVEN_EQUIVALENT")
    };
    Ok(())
}

fn describe(mode: &str, input: &str, result: &mut Json) -> Result<(), String> {
    if mode == "--resource" {
        result["scope"] = json!(
            "Two abstract resource models across 28 schedules with one or two requests, two tracks per grant and one removal"
        );
        result["semantic_model"] = json!("resource-traces-v1");
        result["evidence_kind"] = json!("lean-resource-traces");
        result["input_domain"] = json!(["bounded-resource-history"]);
        result["observable_equivalence"] = json!(
            "Equal ordered stop calls by step, request and track. Equality permits shared missing or repeated calls."
        );
        result["assumptions"] = json!([
            "All requests start before settlement and removal. Grants are distinct. Calls succeed without interference."
        ]);
        let cert: Json = serde_json::from_str(input).map_err(|e| e.to_string())?;
        result["release_complete"] = cert["complete"].clone();
    } else if mode == "--panel" {
        result["scope"] = json!("Two abstract panel models supplied in the certificate");
        result["semantic_model"] = json!("panel-traces-v1");
        result["evidence_kind"] = json!("lean-panel-traces");
        result["input_domain"] = json!(["abstract-panel-history"]);
        result["observable_equivalence"] = json!(
            "Equal panel presence history and optional early-return decision for every finite click sequence and shared equality bit"
        );
        result["assumptions"] = json!([
            "A request starts at first presence. Leaving runs cleanup permanently for that instance. Unknown handlers omit fulfillment behavior."
        ]);
    } else {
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
    }
    Ok(())
}
