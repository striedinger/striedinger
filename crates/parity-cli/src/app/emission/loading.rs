use super::{BTreeMap, Instant, Json, Snapshot, json, probes, sha256};
use parity_core::{LoadingPlan, NamespaceIndex};

pub(super) const WORKER: &str = include_str!("loading.js.fixture");
const RULE: &[u8] = include_bytes!("../../../../parity-core/proofs/ModuleLoading.lean");
const LIMIT: usize = 64;
const MAX_BYTES: usize = 1024 * 1024;
const NODE: &str = "v26.13.1";
const V8: &str = "14.6.202.34-node.40";

struct Trial {
    index: usize,
    witness: Json,
    side: usize,
}

#[derive(Default)]
struct Batch<'a> {
    sources: BTreeMap<&'a str, &'a str>,
    trials: Vec<Trial>,
    size: usize,
}

impl<'a> Batch<'a> {
    fn add(
        &mut self,
        index: usize,
        plan: &LoadingPlan,
        outputs: &'a [Snapshot; 2],
        identities: &BTreeMap<String, Json>,
        row: &Json,
    ) -> Option<()> {
        let mut witness = json!(plan);
        let mut additional = BTreeMap::new();
        let mut size = self.size;
        for (i, graph) in plan.graphs.iter().enumerate() {
            for (j, module) in graph.iter().enumerate() {
                let key = &module.path;
                if identities.contains_key(key) {
                    return None;
                }
                let file = outputs[i].files.get(key)?;
                if j == 0
                    && (row["runtime_path"] != *key || row["emitted_sha256"][i] != file.digest)
                {
                    return None;
                }
                witness["graphs"][i][j]["sha256"] = json!(file.digest);
                if self.sources.contains_key(file.digest.as_str())
                    || additional.contains_key(file.digest.as_str())
                {
                    continue;
                }
                let text = file.source().ok()?.text;
                if sha256(text.as_bytes()) != file.digest {
                    return None;
                }
                let encoded = serde_json::to_string(text).ok()?;
                size += encoded.len() + file.digest.len() + 4;
                if size > MAX_BYTES {
                    return None;
                }
                additional.insert(file.digest.as_str(), text);
            }
        }
        size += witness.to_string().len() + 1;
        if size + r#"{"sources":{},"trials":[]}"#.len() > MAX_BYTES {
            return None;
        }
        self.sources.extend(additional);
        self.size = size;
        self.trials.push(Trial {
            index,
            witness,
            side: plan.side,
        });
        Some(())
    }

    fn encode(&self) -> String {
        let trials: Vec<_> = self.trials.iter().map(|trial| &trial.witness).collect();
        json!({"sources":self.sources,"trials":trials}).to_string()
    }
}

fn expected(side: usize) -> Json {
    let mut results = ["linked", "linked"];
    results[side] = "denied";
    json!({"control":["linked","linked"],"shared_control":["linked","linked"],"restricted":results,"shared_restricted":results})
}

fn confirm(batch: Batch<'_>, changes: &mut [Json], receipt: &mut Json) -> Result<(), String> {
    let input = batch.encode();
    if input.len() > MAX_BYTES {
        return Err("Module replay exceeds the encoded byte budget".into());
    }
    let output = probes::link_modules(&input, receipt)?;
    let results = output["results"]
        .as_array()
        .filter(|rows| {
            rows.len() == batch.trials.len() && output["node"] == NODE && output["v8"] == V8
        })
        .ok_or("Incomplete loading results or unsupported VM version")?;
    let mut confirmed = Vec::new();
    for (trial, observed) in batch.trials.into_iter().zip(results) {
        if *observed != expected(trial.side) {
            continue;
        }
        let row = &mut changes[trial.index];
        row["method"] = json!("loading_replay");
        row["status"] = json!("NOT_EQUIVALENT");
        row["replay"] = trial.witness;
        row["replay"]["observations"] = observed.clone();
        row.as_object_mut().expect("change").remove("diagnostic");
        confirmed.push(trial.index);
    }
    if confirmed.is_empty() {
        return Err("No controlled static request denial confirmed".into());
    }
    let rows: Vec<_> = confirmed.iter().map(|&i| &changes[i]).collect();
    receipt["status"] = json!("NOT_EQUIVALENT");
    receipt["confirmed_modules"] = json!(rows.len());
    receipt["witnesses_sha256"] = json!(sha256(&serde_json::to_vec(&rows).expect("witnesses")));
    Ok(())
}

pub(super) fn run(
    [left, right]: &[NamespaceIndex; 2],
    outputs: &[Snapshot; 2],
    identities: &BTreeMap<String, Json>,
    changes: &mut [Json],
    report: &mut Json,
) {
    if report["semantic_model"] != "isolated-esm-runtime-v3" {
        return;
    }
    let start = Instant::now();
    let mut batch = Batch::default();
    let mut planned = 0;
    for (index, row) in changes.iter().enumerate() {
        if row["status"] != "UNSUPPORTED" || row["method"] != "selector" {
            continue;
        }
        let Some(plan) = row["runtime_path"]
            .as_str()
            .and_then(|p| left.loading_plan(right, p))
        else {
            continue;
        };
        planned += 1;
        batch.add(index, &plan, outputs, identities, row);
        if batch.trials.len() == LIMIT || planned == LIMIT * 2 {
            break;
        }
    }
    if planned == 0 {
        return;
    }
    let mut receipt = json!({
        "schema_version":"parity.loading-replay.v1","status":"INCONCLUSIVE",
        "abstract_rule":{"theorem":"Parity.ModuleLoading.distinguished","sha256":sha256(RULE),"checked_during_emission":false},
        "worker_sha256":sha256(WORKER.as_bytes()),"required_node":NODE,"required_v8":V8,
        "scope":"Static loading and linkage of fresh emitted modules. No module evaluation, application reachability or production loader claim.",
        "input_domain":"A host rejects one direct request from the root. All other static requests resolve to local emitted JavaScript. Both roots must also link freely in their own and the shared dependency snapshot.",
        "observable_equivalence":"Successful linkage versus rejection with the identical private host token. Only the root with the larger request set may reject.",
        "trusted_computing_base":["TypeScript emission, Oxc static requests, Parity resolution and graph binding","Node VM SourceTextModule parser and linker, pinned host worker and OS process limits"],
        "resource_budget":{"plans":LIMIT*2,"trials":LIMIT,"batch_bytes":MAX_BYTES,"modules_per_graph":16,"requests_per_module":16,"seconds":5,"cpu_seconds":4,"address_space_mib":4096,"heap_mib":64},
        "attempted_modules":batch.trials.len()
    });
    if batch.trials.is_empty() {
        receipt["diagnostic"] = json!("No raw dependency graph within the replay budget");
    } else if let Err(reason) = confirm(batch, changes, &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report["loading_replay"] = receipt;
}
