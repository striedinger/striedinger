use super::{Json, json, probes, sha256};

const REPLAY: &str = include_str!("join.js.fixture");

fn forecast(pending: &[u8], sibling: Option<u8>) -> Json {
    let chain = pending.iter().max().map(|&r| u16::from(r) + 1);
    let other = u16::from(sibling.unwrap_or(0));
    let before = match (chain, sibling) {
        (None, None) => 1,
        _ => chain.unwrap_or(0).max(other) + 2,
    };
    let delay = chain.is_some_and(|last| last >= other);
    let marker = before + u16::from(sibling.is_none());
    json!({
        "pending":pending,"sibling":sibling,"marker":marker,
        "resume":[before,before+u16::from(delay)],
        "observations":[[marker,false],[marker+u16::from(delay),delay]]
    })
}

pub(super) fn report(paths: &[Json]) -> Json {
    let cases = [
        forecast(&[], None),
        forecast(&[0], None),
        forecast(&[2, 0, 1], None),
        forecast(&[], Some(0)),
        forecast(&[0], Some(0)),
        forecast(&[0], Some(1)),
        forecast(&[0], Some(2)),
        forecast(&[2], Some(3)),
        forecast(&[2], Some(4)),
    ];
    let mut report = json!({
        "schema_version":"parity.join-checks.v1","semantic_model":"join-forecast-v1","status":"INCONCLUSIVE",
        "scope":"Conditional schedules at matched async_probes sites. Synthetic replay only. No application reachability, timing or equivalence verdict.",
        "input_domain":"Finite successful groups. Each pending or sibling promise is ready at setup (0) or in a later FIFO microtask round.",
        "observable_equivalence":"Group resume round and downstream read of a flag set at the end of the original observer round. No within-round ordering guarantee.",
        "assumptions":[
            "Same synchronous registration, selected branch, group membership and readiness rounds on both sides.",
            "Unmodified same-realm Promise, Array and iterator intrinsics. No thenable assimilation, hooks or host interleaving.",
            "Synchronous callbacks complete normally with undefined. Standard global undefined. Effects do not alter the schedule."
        ],
        "trusted_computing_base":["Pinned TypeScript emission","Oxc syntax and symbol resolution","Parity matching, forecast and correspondence to ECMAScript","Node Promise and microtask implementation for fixed replay"],
        "abstract_rule":{"theorem":"Parity.Join.sameForecast","sha256":sha256(crate::proof::JOIN.as_bytes()),"checked_during_emission":false},
        "interpreter_sha256":sha256(REPLAY.as_bytes()),"paths":paths,"forecasts":cases,
        "resource_budget":{"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096}
    });
    let work = report["forecasts"].to_string();
    match probes::execute(REPLAY, &work, &mut report) {
        Ok(data)
            if data["node"].is_string()
                && data["results"]
                    == Json::Array(
                        cases
                            .into_iter()
                            .map(|mut c| c["observations"].take())
                            .collect(),
                    ) =>
        {
            report["replay_matched"] = json!(true);
            report["node"] = data["node"].clone();
        }
        Ok(data) => {
            report["diagnostic"] =
                json!("join replay disagrees with forecast or returned invalid data");
            report["actual"] = data;
        }
        Err(error) => report["diagnostic"] = json!(error),
    }
    report
}
