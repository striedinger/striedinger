use super::{Json, json, sha256};
use crate::app::emission::probes;
use parity_core::AsyncExport;

const REPLAY: &str = include_str!("async-export.js.fixture");

fn replay() -> Result<Json, Json> {
    let mut failure = json!({"status":"INCONCLUSIVE"});
    let output = probes::execute(REPLAY, "", &mut failure).map_err(|reason| {
        failure["diagnostic"] = json!(reason);
        failure
    })?;
    let expected = json!([
        {"constructible":false,"completion":"reject_type_error"},
        {"constructible":true,"completion":"throw_type_error"}
    ]);
    if output["results"] != expected || !output["node"].is_string() {
        return Err(json!({"status":"INCONCLUSIVE","diagnostic":"Unexpected async export replay"}));
    }
    Ok(output)
}

#[derive(Default)]
pub(in crate::app) struct Replay(Option<Result<Json, Json>>);

impl Replay {
    pub(in crate::app) fn check(&mut self, change: &AsyncExport) -> Json {
        let replay = match self.0.get_or_insert_with(replay) {
            Ok(r) => r,
            Err(failure) => return failure.clone(),
        };
        let mut results = replay["results"]
            .as_array()
            .expect("validated pair")
            .clone();
        results.swap(0, change.async_side);
        let mut inputs = Vec::new();
        if change.null_read.is_some() {
            inputs.resize(change.parameters.len(), json!({"kind":"null"}));
        } else {
            for result in &mut results {
                result
                    .as_object_mut()
                    .expect("validated observation")
                    .remove("completion");
            }
        }
        json!({"status":"NOT_EQUIVALENT","obligations":[{
            "kind":"async_export","status":"NOT_EQUIVALENT","name":change.name,"parameters":change.parameters,
            "export":change,"node":replay["node"],"interpreter_sha256":sha256(REPLAY.as_bytes()),
            "counterexamples":[{"inputs":inputs,"original":results[0],"candidate":results[1],
                "replay":"Node on representative declarations. Reflect.construct(Object, [], exportValue) tests constructibility without invoking the export. Only with null_read, additionally call with null arguments and a null receiver binding."}]
        }]})
    }
}

pub(super) fn model(report: &mut Json) {
    report["semantic_model"] = json!("selector-exports-v1");
    for (field, extra) in [
        (
            "scope",
            "Direct named JavaScript exports are also compared immediately after isolated module initialization. No caller reachability claim.",
        ),
        (
            "observable_equivalence",
            "Export constructibility and, for a recorded first null read, synchronous TypeError versus a returned promise rejected with TypeError.",
        ),
        (
            "input_domain",
            "A null_read with no parameter index supplies a null global lexical binding for the recorded free identifier in both environments.",
        ),
    ] {
        let prior = report[field].as_str().expect("contract");
        report[field] = json!(format!("{prior} {extra}"));
    }
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Parity declaration matching, first member read and Node replay of representative declarations"));
    report["specification_revision"] = json!(parity_core::ECMA262_REVISION);
    report["resource_budget"]["export_replay_seconds"] = json!(5);
}
