mod effects;
use super::{Json, Snapshot, json, probes, sha256};
use parity_core::{BATCH_PROVIDER, batch_entries};
use std::time::Instant;

const MAX_FILES: usize = 128;
const MAX_ENTRIES: usize = 64;
const SECONDS: u64 = 5;

fn forecast(input: &Json) -> Json {
    if input["signal_parameter"].is_null() {
        json!({"original":["call(1)","returned","observer_rejection"],"candidate":["returned","call(1)","observer_rejection"]})
    } else {
        json!({"original":["call(1)","returned","abort","observer_rejection"],"candidate":["returned","abort","abort_rejection"]})
    }
}

fn replay(report: &mut Json, entries: &mut [Json]) {
    let script = include_str!("batch.js.fixture")
        .replace("__PINNED_BATCH__;", &BATCH_PROVIDER.replace("export ", ""));
    report["interpreter_sha256"] = json!(sha256(script.as_bytes()));
    let inputs: Vec<_> = entries.iter().map(|e| &e["site"]["input"]).collect();
    let expected: Vec<_> = inputs.iter().map(|i| forecast(i)).collect();
    match probes::execute(&script, &json!(inputs).to_string(), report) {
        Ok(data) if data["node"].is_string() && data["results"] == json!(expected) => {
            for (entry, events) in entries.iter_mut().zip(expected) {
                entry["counterexample"] = events;
            }
            report["node"] = data["node"].clone();
            report["status"] = json!("NOT_EQUIVALENT");
        }
        Ok(_) => report["diagnostic"] = json!("batch replay disagreed with the predicted traces"),
        Err(reason) => report["diagnostic"] = json!(reason),
    }
}

pub(super) fn run(outputs: &[Snapshot; 2], parent: &mut Json) {
    let [before, after] = outputs;
    let start = Instant::now();
    let hash = sha256(BATCH_PROVIDER.as_bytes());
    if !after.files.values().any(|f| f.digest == hash) {
        return;
    }
    let mut files = None;
    let mut entries = Vec::new();
    let mut targets = Vec::new();
    let (mut scanned, mut skipped) = (0, 0);
    let mut truncated = false;
    for (path, right) in &after.files {
        let Some(left) = before.files.get(path) else {
            continue;
        };
        if left.digest == right.digest {
            continue;
        }
        let (Ok(a), Ok(b)) = (left.source(), right.source()) else {
            continue;
        };
        if !b.text.contains("processBatch") || !b.text.contains("await") {
            continue;
        }
        if scanned == MAX_FILES
            || entries.len() == MAX_ENTRIES
            || start.elapsed().as_secs() >= SECONDS
        {
            truncated = true;
            break;
        }
        scanned += 1;
        let modules = files.get_or_insert_with(|| after.module_files().collect());
        let Ok(mut pairs) = batch_entries(path, [a.text, b.text], modules) else {
            skipped += 1;
            continue;
        };
        if pairs.len() > MAX_ENTRIES - entries.len() {
            truncated = true;
            pairs.truncate(MAX_ENTRIES - entries.len());
        }
        entries.extend(pairs.iter().map(|site|json!({"runtime_path":path,"emitted_sha256":[left.digest,right.digest],"site":site})));
        targets.extend(pairs);
    }
    if entries.is_empty() && !truncated && skipped == 0 {
        return;
    }
    let mut report = json!({
        "schema_version":"parity.batch-checks.v1","semantic_model":"batch-entry-v1","status":"INCONCLUSIVE",
        "scope":"Isolated direct calls to the matched initialized async exports. No application reachability, module initialization or whole-file verdict.",
        "input_domain":"Positional arguments with unspecified slots undefined. Source is [1] for items or an own numPages field of 1. The callback or the document's own getPage logs its argument and throws a fresh sentinel. A present signal is a fresh AbortSignal aborted immediately after return.",
        "observable_equivalence":"Observer call order relative to synchronous promise return, immediate cancellation and rejection identity.",
        "assumptions":["Strict ESM with recorded named imports, unchanged export bindings and exact relative resolution.","Standard realm intrinsics, AbortController and timers. Clock readings of 0 then 0 or 16 milliseconds. No other interleaving, instrumentation or source inspection."],
        "trusted_computing_base":["Pinned TypeScript emission","Oxc syntax and symbol resolution","Parity prefix lowering and trace forecast","Node replay of validated IR with the pinned helper, without executing candidate modules"],
        "abstract_rule":{"theorem":"Parity.BatchEntry.traces","sha256":sha256(crate::proof::BATCH_ENTRY.as_bytes()),"checked_during_emission":false},
        "provider_sha256":hash,"clock_deltas_ms":[0,16],
        "resource_budget":{"files":MAX_FILES,"entries":MAX_ENTRIES,"syntax_units":8192,"scheduling_seconds":SECONDS,"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096},
        "scanned":scanned,"skipped":skipped,"truncated":truncated
    });
    if entries.is_empty() {
        report["diagnostic"] = json!("no paired export prefixes within budget");
    } else {
        replay(&mut report, &mut entries);
    }
    report["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    if report["status"] == "NOT_EQUIVALENT" {
        effects::run(outputs, &targets, &entries, parent);
    }
    report["entries"] = Json::Array(entries);
    parent["batch_checks"] = report;
}
