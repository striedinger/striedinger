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

const FORMS: &str = include_str!("../../../parity-core/proofs/ChoiceForms.lean");

fn obligations<const FORM: bool>(digest: &str, pairs: &[Json]) -> Result<(String, String), String> {
    use std::fmt::Write;
    let ns = format!(
        "Parity.{}.B{digest}",
        if FORM { "Forms" } else { "Choices" }
    );
    let mut script = format!("{}\nnamespace {ns}\n", parity_core::CHOICE_RULE);
    let mut expected = String::from("'Parity.Choices.traces' does not depend on any axioms\n");
    if FORM {
        script = format!(
            "{}{FORMS}\nnamespace {ns}\nopen Parity.Choices\n",
            parity_core::CHOICE_RULE
        );
        expected.push_str("'Parity.Choices.composition' does not depend on any axioms\n");
    }
    let mut earlier = std::collections::BTreeMap::new();
    for (i, pair) in pairs.iter().enumerate() {
        let term = parity_core::choice_instance(&pair["comparison"].to_string())
            .map_err(|error| format!("choice pair {i}: {error}"))?;
        let first = earlier.get(&term);
        if FORM {
            let controls = &pair["comparison"]["machines"];
            if controls[0]["initial"] != controls[1]["initial"] {
                return Err(format!("form pair {i} requires a shared initial selection"));
            }
            let proof = first.map_or_else(
                || format!("composition _ _ rfl (traces _ _ model{i}.2.2 rfl)"),
                |index| format!("checked{index}"),
            );
            writeln!(
                script,
                "def model{i} : Control × Control × Relation := {term}
theorem checked{i} : Agreement model{i}.1 model{i}.2.1 :=
  {proof}
#print axioms checked{i}"
            )
            .expect("form proof");
        } else {
            let proof = first.map_or_else(
                || format!("traces _ _ model{i}.2.2 rfl"),
                |index| format!("checked{index}"),
            );
            writeln!(script,"def model{i} : Control × Control × Relation := {term}
theorem checked{i} (events : List Nat) (valid : ∀ j ∈ events, j ∈ List.range model{i}.1.labels.length) :
    run model{i}.1 model{i}.1.initial events = run model{i}.2.1 model{i}.2.1.initial events :=
  {proof} events valid
#print axioms checked{i}").expect("choice proof");
        }
        earlier.entry(term).or_insert(i);
        writeln!(expected, "'{ns}.checked{i}' does not depend on any axioms")
            .expect("choice audit");
    }
    writeln!(script, "end {ns}").expect("choice namespace");
    if script.len() > super::links::LIMIT {
        return Err("choice proof exceeds byte budget".into());
    }
    Ok((script, expected))
}

pub(crate) fn run(args: &[String], report: &mut Json, forms: bool) -> Result<(), String> {
    use super::links;
    *report = json!({
        "schema_version":"parity.choice-proof.v1","semantic_model":"jsx-choice-links-v1","status":"INCONCLUSIVE",
        "scope":"All listed abstract choice pairs only. Excludes unmatched sites, reachability, DOM, application and deployment.",
        "input_domain":"Every finite sequence of shared valid option indices, starting at the listed initial states.",
        "observable_equivalence":"Equal ordered pressed vectors and optional notification values at each step.",
        "assumptions":["Successful initialization, stable imports, ordinary hooks, JSX and array mapping. All listed option values remain unchanged, including imported arrays.",
        "Corresponding enabled events reach the modeled expressions. Each notification commits before the next input. No competing updates, remounts, mutation, failure or interference."],
        "trusted_computing_base":["Git, filesystem, SHA-256, pinned TypeScript emission, Oxc syntax and binding resolution",
        "Parity link extraction, mapping to abstract models and restricted Lean rendering","Lean 4.36.0 kernel, toolchain and operating system"],
        "model_sha256":sha256(parity_core::CHOICE_RULE.as_bytes()),
        "resource_budget":{"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":links::LIMIT,"pairs":128}
    });
    if forms {
        report["schema_version"] = json!("parity.form-proof.v1");
        report["semantic_model"] = json!("jsx-choice-forms-v1");
        report["scope"] = json!(
            "All listed abstract form pairs. Excludes source equality of update and view, unmatched sites, reachability, DOM and application."
        );
        report["input_domain"] = json!(
            "Every finite interleaving of valid picks and shared edits from equal initial data and selection."
        );
        report["observable_equivalence"] = json!(
            "Equal initial and successive outputs for every shared pure data update and view of data and selected value."
        );
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("Picks update only the selected value. Edits update only the data. The same total deterministic update and view apply on each side."));
        report["model_sha256"] = json!(sha256(
            format!("{}{FORMS}", parity_core::CHOICE_RULE).as_bytes()
        ));
    }
    links::run_list(
        &links::Spec {
            name: if forms { "form" } else { "choice" },
            namespace: if forms { "Forms" } else { "Choices" },
            sections: &["choice_checks"],
            section: "choice_checks",
            max_matches: 128,
            obligation: if forms {
                obligations::<true>
            } else {
                obligations::<false>
            },
        },
        args,
        report,
        "pairs",
    )
}
