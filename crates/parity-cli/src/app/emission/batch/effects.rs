use super::{BATCH_PROVIDER, Json, Snapshot, json, probes, sha256};
use parity_core::{BatchEntry, batch_effects};
use std::{collections::BTreeSet, time::Instant};

const MAX_CALLERS: usize = 64;
const MAX_PAIRS: usize = 32;
const SECONDS: u64 = 5;

fn plan(row: &Json) -> Json {
    let link = &row["link"];
    json!({"progress":!link["sites"][0]["progress"].is_null(),"enabled":link["requires_enabled"],"cached":link["checks_cache"]})
}

fn predict(input: &Json) -> Json {
    let request = if input["progress"] == true {
        json!(["progress(1)", "getPage(1)", "cleanup"])
    } else {
        json!(["getPage(1)", "cleanup"])
    };
    let inactive = |scenario: &str| json!({"scenario":scenario,"original":["guard_exit"],"candidate":["guard_exit"]});
    let mut rows = vec![
        inactive("mount"),
        json!({"scenario":"immediate","original":request,"candidate":["cleanup","aborted"]}),
        json!({"scenario":"after_request","original":request,"candidate":request}),
    ];
    if input["enabled"] == true {
        rows.push(inactive("disabled"));
    }
    if input["cached"] == true {
        rows.push(inactive("cached"));
    }
    Json::Array(rows)
}

fn replay(report: &mut Json, pairs: &mut [Json]) {
    let script = include_str!("effects.js.fixture")
        .replace("__PINNED_BATCH__;", &BATCH_PROVIDER.replace("export ", ""));
    let inputs: Vec<_> = pairs.iter().map(plan).collect();
    let expected: Vec<_> = inputs.iter().map(predict).collect();
    report["interpreter_sha256"] = json!(sha256(script.as_bytes()));
    match probes::execute(&script, &json!(inputs).to_string(), report) {
        Ok(data) if data["node"].is_string() && data["results"] == json!(expected) => {
            for (pair, rows) in pairs.iter_mut().zip(expected) {
                pair["schedules"] = rows;
            }
            report["node"] = data["node"].clone();
            report["replay_matched"] = json!(true);
        }
        Ok(_) => report["diagnostic"] = json!("effect projection replay disagrees with forecast"),
        Err(reason) => report["diagnostic"] = json!(reason),
    }
}

pub(super) fn run(
    outputs: &[Snapshot; 2],
    targets: &[BatchEntry],
    entries: &[Json],
    parent: &mut Json,
) {
    let start = Instant::now();
    let names: BTreeSet<_> = entries
        .iter()
        .filter(|e| !e["site"]["input"]["signal_parameter"].is_null())
        .filter_map(|e| e["site"]["export"].as_str())
        .collect();
    if names.is_empty() {
        return;
    }
    let mut modules = None;
    let mut pairs = vec![];
    let (mut scanned, mut skipped) = (0, 0);
    let mut truncated = false;
    for (path, right) in &outputs[1].files {
        let Some(left) = outputs[0].files.get(path) else {
            continue;
        };
        let Ok(source) = right.source() else { continue };
        if !source.text.contains("useEffect")
            || !source.text.contains("AbortController")
            || !names.iter().any(|name| source.text.contains(name))
        {
            continue;
        }
        if scanned == MAX_CALLERS
            || pairs.len() == MAX_PAIRS
            || start.elapsed().as_secs() >= SECONDS
        {
            truncated = true;
            break;
        }
        scanned += 1;
        let files =
            modules.get_or_insert_with(|| outputs.each_ref().map(|s| s.module_files().collect()));
        let Ok(mut links) = batch_effects(path, files.each_ref(), targets) else {
            skipped += 1;
            continue;
        };
        if links.len() > MAX_PAIRS - pairs.len() {
            truncated = true;
            links.truncate(MAX_PAIRS - pairs.len());
        }
        for link in links {
            pairs.push(json!({"runtime_path":path,"emitted_sha256":[left.digest,right.digest],"link":link}));
        }
    }
    if pairs.is_empty() && !truncated && skipped == 0 {
        return;
    }
    let mut report = json!({
        "schema_version":"parity.batch-effects.v1","status":"INCONCLUSIVE",
        "scope":"Paired useEffect registrations at batch_checks entries. Conditional event projections only. No reachability, DOM, state commit or whole-module verdict.",
        "input_domain":"Fresh mount with empty state. Separate ready-document setups have one page and a never-settling getPage promise. Enabled and uncached unless indicated. Immediate cleanup precedes any microtask. Late cleanup follows the first request.",
        "observable_equivalence":"Progress setter invocation, first page request, cleanup and abort at the reader guard. Excludes later continuations and catch handlers.",
        "assumptions":["Initialized strict ESM, recorded import resolution, standard global undefined, AbortController, realm intrinsics, React hooks and unmodified refs and state setters.","The selected render reaches the registration and commits with the indicated bindings. No intervening updates or unrelated effects. Empty state denotes the first render before any updates.","The batch clock advances 0 or 16 ms before the first yield. The host services the timer."],
        "trusted_computing_base":["Pinned TypeScript emission","Oxc syntax and symbol resolution","Parity hook, controller, worker and reader matching","Node fixed schedule replay on validated plans"],
        "abstract_rule":{"theorem":"Parity.BatchEffects.schedules","sha256":sha256(crate::proof::BATCH_EFFECTS.as_bytes()),"checked_during_emission":false},
        "resource_budget":{"callers":MAX_CALLERS,"pairs":MAX_PAIRS,"syntax_units":8192,"effect_statements":32,"scheduling_seconds":SECONDS,"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096},
        "scanned":scanned,"skipped":skipped,"truncated":truncated
    });
    if pairs.is_empty() {
        report["diagnostic"] = json!("no matched effects in processed modules");
    } else {
        replay(&mut report, &mut pairs);
    }
    report["pairs"] = Json::Array(pairs);
    report["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    parent["batch_effects"] = report;
}
