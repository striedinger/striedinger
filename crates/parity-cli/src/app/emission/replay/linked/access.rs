use super::{Json, Trial, json, receipt, sha256};

pub(super) const METHOD: &str = "linked_exec_replay";

pub(super) fn plan(texts: &[&str]) -> Option<(Json, Json)> {
    if !texts.iter().all(|s| s.contains('/')) || !texts.iter().any(|s| s.contains('u')) {
        return None;
    }
    let targets = parity_core::exec_targets([texts[0], texts[1]]);
    (!targets.is_empty()).then(|| (json!({"targets":targets}), json!({})))
}

pub(super) fn confirm(t: Trial, item: &Json) -> Option<Json> {
    let n = usize::try_from(item["target"].as_u64()?).ok()?;
    let selected = t.input["targets"].as_array()?.get(n)?;
    let arity = usize::try_from(selected["arity"].as_u64()?).ok()?;
    let input = item["input"].as_str()?;
    if !matches!(input, "a" | "") || (arity == 0 && !input.is_empty()) {
        return None;
    }
    let first = item["runs"][0][0].as_bool()?;
    let forward = [first, !first];
    let reverse = [!first, first];
    if item["runs"] != json!([forward, reverse, forward, reverse]) {
        return None;
    }
    let mut evidence = t.evidence;
    evidence["export"] = selected["export"].clone();
    evidence["declarations"] = selected["declarations"].clone();
    evidence["inputs"] = json!(vec![input; arity]);
    evidence["property"] = json!("exec");
    evidence["escaped_unicode"] = json!(forward);
    evidence["runs"] = item["runs"].clone();
    Some(evidence)
}

pub(super) fn evidence() -> Json {
    let mut evidence = receipt("parity.linked-exec-replay.v1");
    evidence["scope"] = json!(
        "A direct call after initialization of a closed local Git module graph. No production or caller reachability guarantee."
    );
    evidence["input_domain"] = json!(
        "Undefined this, recorded primitive strings. Install the same inherited exec getter after evaluation. Throw a private token selected by the intrinsic RegExp unicode getter."
    );
    evidence["observable_equivalence"] = json!(
        "Identity of the escaping token after exactly one getter invocation. The pair must differ under each fixed graph and repeat in reverse under monitoring."
    );
    evidence["trusted_computing_base"] = json!([
        "Git snapshots, SHA-256, TypeScript emission, Oxc and Parity module resolution",
        "Captured RegExp intrinsics and exception transport",
        "QuickJS WebAssembly, Emscripten, Node isolation and replay worker"
    ]);
    evidence["linker"] = json!({"abstract_rule":{"theorem":"Parity.LinkedExec.crossed","checked_during_emission":false,"sha256":sha256(include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/../parity-core/proofs/LinkedExec.lean")))},
        "targets":8,"arity":6,"strings":["a",""],"reads_per_call":1,"installation":"after_evaluation"});
    evidence
}
