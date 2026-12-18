use super::{Json, Snapshot, json, probes, replay, sha256};
const WORKER: &str = concat!(
    include_str!("realm.mts"),
    "\n",
    include_str!("producer-host.js.fixture")
);
const MODULES: usize = 128;
const FORECASTS: usize = 4;

pub(super) fn limits() -> Json {
    json!({"modules":MODULES,"forecasts":FORECASTS,"cases_per_pair":3,"events_per_side":32,
        "steps_per_path":512,"depth":32,"jobs_per_context":16,"guest_heap_mib":8,
        "guest_stack_kib":256,"interrupt_checks":128,"worker_seconds":5,"node_cpu_seconds":4,
        "node_heap_mib":64,"worker_address_space_mib":4096})
}

fn registrations(report: &Json, path: &str, plan: &Json) -> Vec<usize> {
    report["graph"]["consumption"]["sites"]
        .as_array()
        .expect("indexed sites")
        .iter()
        .enumerate()
        .filter_map(|(index, site)| {
            (0..2)
                .all(|i: usize| {
                    let p = &site["reactions"]["observations"][i]["producer"];
                    p["path"] == path
                        && p["declaration"] == plan["declarations"][i]
                        && p["sha256"] == report["graph"]["trees"][i][path]["sha256"]
                })
                .then_some(index)
        })
        .collect()
}

fn confirmed(plan: &Json, replays: &Json) -> bool {
    let Some(cases) = plan["cases"].as_array() else {
        return false;
    };
    let Some(runs) = replays.as_array() else {
        return false;
    };
    !cases.is_empty()
        && cases.len() == runs.len()
        && cases.iter().zip(runs).all(|(case, pair)| {
            case["original"] != case["candidate"]
                && pair.as_array().is_some_and(|x| {
                    x.len() == 2 && x[0] == case["original"] && x[1] == case["candidate"]
                })
        })
}

fn replay_batch(report: &mut Json, work: &[Json]) -> Result<Vec<Json>, String> {
    if work.is_empty() {
        return Ok(Vec::new());
    }
    let input = serde_json::to_string(work).map_err(|e| e.to_string())?;
    let response = probes::run_node(WORKER, &input, report, Some(replay::workspace()?))?;
    let runs = response["observations"]
        .as_array()
        .filter(|a| a.len() == work.len())
        .ok_or("Invalid producer replay output")?;
    if response["wasm_sha256"] != replay::ENGINE || !response["node"].is_string() {
        return Err("Unknown producer replay engine".into());
    }
    let mut witnesses = Vec::new();
    for (task, observed) in work.iter().zip(runs) {
        let plan = &task["plan"];
        if !confirmed(plan, observed) {
            continue;
        }
        let path = task["path"].as_str().expect("indexed path");
        witnesses.push(json!({
            "kind":"async_producer","entry":path,"export":plan["export"],
            "declarations":plan["declarations"],"inputs":plan["inputs"],"cases":plan["cases"],
            "registrations":registrations(report,path,plan),
            "emitted_sha256":([0,1].map(|i:usize|sha256(task["sources"][i].as_str().expect("emitted text").as_bytes()))),
            "node":response["node"],"worker_sha256":sha256(WORKER.as_bytes()),"wasm_sha256":replay::ENGINE,
            "scope":"Isolated public async export under the specified synthetic host. Both emitted traces agree with the Rust forecast. Registration indices are static links only."
        }));
    }
    Ok(witnesses)
}

pub(super) fn find(
    report: &mut Json,
    outputs: &[Snapshot; 2],
    prior: Option<&Json>,
) -> Result<Vec<Json>, String> {
    let mut work = Vec::new();
    let mut examined = 0;
    let mut skipped = 0;
    let mut truncated = false;
    for (path, left) in &outputs[0].files {
        if prior.is_some_and(|p| p["entry"] == *path)
            || report["graph"]["modules"][path]["rule"] != "unsupported"
        {
            continue;
        }
        let Some(right) = outputs[1].files.get(path) else {
            continue;
        };
        if !super::boundary::eligible(report, path, left, right)
            || !(0..2).all(|i: usize| {
                report["graph"]["trees"][i][path]["inventory"]["asynchronous_functions"]
                    .as_u64()
                    .is_some_and(|n| n > 0)
            })
        {
            continue;
        }
        if examined == MODULES || work.len() == FORECASTS {
            truncated = true;
            break;
        }
        examined += 1;
        let sources = [left.source()?.text, right.source()?.text];
        match parity_core::producer_effects(sources) {
            Ok(Some(plan)) => work.push(json!({"path":path,"sources":sources,"plan":plan})),
            Ok(None) => (),
            Err(_) => skipped += 1,
        }
    }
    let witnesses = replay_batch(report, &work)?;
    report["producer_search"] = json!({"examined":examined,"skipped":skipped,"truncated":truncated,
        "forecasts":work.len(),"unconfirmed":work.len()-witnesses.len()});
    Ok(witnesses)
}
