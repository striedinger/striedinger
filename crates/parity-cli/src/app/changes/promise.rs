use super::{Json, json, sha256};
use crate::app::emission::probes;
use parity_core::{
    JsxComparison,
    promise::{MAX_LINKS, Plan, distinguish},
};

const REPLAY: &str = include_str!("promise.js.fixture");
const LIMIT: usize = 128;

pub(super) fn check(
    comparison: &JsxComparison,
    plans: &[Plan; 2],
    replays: &mut usize,
    result: &mut Json,
) -> Result<(), String> {
    let parameters = result["parameters"]
        .as_array()
        .ok_or("missing parameters")?;
    let slot = comparison
        .promise_parameter()
        .and_then(|name| parameters.iter().position(|value| value == name))
        .and_then(|slot| u8::try_from(slot).ok())
        .ok_or("No shared direct promise parameter for replay")?;
    let witness = distinguish(plans, slot, parameters.len())
        .ok_or("No distinguishing native Promise trace for these plans")?;
    if *replays >= LIMIT {
        return Err("Promise replay budget exhausted".into());
    }
    *replays += 1;
    let inputs: Vec<_> = (0..parameters.len())
        .map(|i| {
            if i == usize::from(slot) {
                json!({"kind":"native_promise","source":witness.scenario.source})
            } else {
                json!({"kind":"handler","throws":witness.scenario.handlers_throw})
            }
        })
        .collect();
    let work = json!({"plans":plans,"inputs":inputs});
    let observed = probes::execute(REPLAY, &work.to_string(), result)?;
    if observed["observations"] != json!(witness.observations) || !observed["node"].is_string() {
        return Err("Node disagreed with the Promise reaction forecast".into());
    }
    result["node"] = observed["node"].clone();
    result["interpreter_sha256"] = json!(sha256(REPLAY.as_bytes()));
    result["counterexamples"] = json!([{"inputs":inputs,"original":witness.observations[0],"candidate":witness.observations[1],
    "replay":"Node on validated reaction IR. Handler i logs the argument then adds i + 1 or throws -10 - i. Native input fulfills with 1, rejects with 2 or fulfills with 1 and throws -1 from its own then getter. Checkpoints start after observation registration."}]);
    result["status"] = json!("NOT_EQUIVALENT");
    Ok(())
}

pub(super) fn model(report: &mut Json) {
    report["semantic_model"] = json!("selector-promise-v1");
    report["specification_revision"] = json!(parity_core::ECMA262_REVISION);
    let budget = &mut report["resource_budget"];
    budget["awaits_per_exit"] = json!(parity_core::async_exit::MAX_AWAITS);
    budget["promise_links"] = json!(MAX_LINKS);
    budget["promise_replays"] = json!(LIMIT);
    budget["promise_replay_seconds"] = json!(5);
    report["promise_rule"] = json!({"theorem":"Parity.Reaction.sound","sha256":sha256(crate::proof::REACTION.as_bytes()),"checked_during_comparison":false});
    let observation = report["observable_equivalence"].as_str().expect("scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} Promise substitutions preserve the operand, method lookup and receiver, handler identities and order, abrupt completion and suspension. Counterexamples observe handler arguments, getter activity, settlement and FIFO checkpoints."
    ));
    report["assumptions"].as_array_mut().expect("assumptions").push(json!("Shared state, host choices, fresh allocations and job scheduling. Only witnesses assume native same-realm promises with standard intrinsics and the recorded inputs. No hooks, stack inspection or resource observations."));
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Parity promise chain extraction and parameter pairing, ECMA-262 continuation correspondence, native reaction timing and restricted Node replay"));
}
