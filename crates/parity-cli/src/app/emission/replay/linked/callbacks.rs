use super::{Json, Trial, json, receipt, sha256};

pub(super) const METHOD: &str = "linked_callback_replay";

pub(super) fn plan(texts: &[&str]) -> Option<(Json, Json)> {
    let plan = parity_core::callback_plan([texts[0], texts[1]])?;
    Some((json!(plan), json!({})))
}

pub(super) fn confirm(t: Trial, item: &Json) -> Option<Json> {
    let selected = t.input["targets"]
        .as_array()?
        .get(usize::try_from(item["target"].as_u64()?).ok()?)?;
    let callback = t.input["callbacks"]
        .as_array()?
        .get(usize::try_from(item["callback"].as_u64()?).ok()?)?;
    let arity = selected["arity"].as_u64()?;
    let place = item["input"].as_str()?;
    let names = callback["names"].as_array()?;
    if names.len() != 2
        || names[0] == names[1]
        || !(place == "prototype" || place == "own" && arity > 0)
        || item["runs"] != json!([names, [names[1], names[0]], names, [names[1], names[0]]])
    {
        return None;
    }
    let mut w = t.evidence;
    w["export"] = selected["export"].clone();
    w["arity"] = json!(arity);
    w["declarations"] = selected["declarations"].clone();
    w["installation"] = json!(place);
    w["callback"] = callback.clone();
    w["runs"] = item["runs"].clone();
    Some(w)
}

pub(super) fn evidence() -> Json {
    let mut evidence = receipt("parity.linked-callback-replay.v1");
    evidence["scope"] = json!(
        "A direct synchronous export call after closed Git module evaluation. No production reachability or intrinsic dispatch guarantee."
    );
    evidence["input_domain"] = json!(
        "Undefined this. Supply the same initially empty array at every argument. Install the recorded method on that array or Array.prototype after evaluation."
    );
    evidence["observable_equivalence"] = json!(
        "Exactly one matching own callback name descriptor and the corresponding private token escaping. Require opposite tokens under both provider graphs and audited reverse runs."
    );
    evidence["trusted_computing_base"] = json!([
        "Git snapshots, SHA-256, TypeScript emission, Oxc and Parity module resolution",
        "Captured descriptor operations, method installation and exception transport",
        "QuickJS WebAssembly, Emscripten, Node isolation and replay worker"
    ]);
    evidence["linker"] = json!({"abstract_rule":{"theorem":"Parity.CallbackNames.crossed","checked_during_emission":false,"sha256":sha256(include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/../parity-core/proofs/CallbackNames.lean")))},
        "targets":8,"arity":6,"probes":4,"matching_calls":1,"arguments":"shared_empty_array","installations":["own","prototype"]});
    evidence
}
