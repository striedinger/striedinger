use super::{BTreeMap, Instant, Json, Snapshot, json, probes, sha256};
use parity_core::{LoadingPlan, NamespaceIndex};

pub(super) const WORKER: &str = include_str!("loading.js.fixture");
const RULE: &[u8] = include_bytes!("../../../../parity-core/proofs/ModuleLoading.lean");
const LIMIT: usize = 64;
const MAX_BYTES: usize = 1024 * 1024;
const NODE: &str = "v26.13.1";
const V8: &str = "14.6.202.34-node.40";

#[derive(Default)]
pub(super) struct Context {
    pub indices: [NamespaceIndex; 2],
    originals: BTreeMap<String, [(String, String); 2]>,
}

impl Context {
    pub(super) fn retain(&mut self, path: &str, pair: [(&mut String, &mut String); 2]) {
        self.originals.insert(
            path.to_owned(),
            pair.map(|(digest, text)| (std::mem::take(digest), std::mem::take(text))),
        );
    }

    fn emitted<'a>(
        &'a self,
        outputs: &'a [Snapshot; 2],
        path: &str,
        side: usize,
    ) -> Option<(&'a str, &'a str)> {
        if let Some(pair) = self.originals.get(path) {
            return Some((&pair[side].0, &pair[side].1));
        }
        let file = outputs[side].files.get(path)?;
        Some((&file.digest, file.source().ok()?.text))
    }
}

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
        context: &'a Context,
        row: &Json,
    ) -> Option<()> {
        let mut witness = json!(plan);
        let budget = if plan.providers.is_empty() {
            MAX_BYTES
        } else {
            MAX_BYTES * 2
        };
        let mut additional = BTreeMap::new();
        let mut size = self.size;
        for (i, graph) in plan.graphs.iter().enumerate() {
            for (j, module) in graph.iter().enumerate() {
                let key = &module.path;
                let (digest, text) = context.emitted(outputs, key, i)?;
                if j == 0 && (row["runtime_path"] != *key || row["emitted_sha256"][i] != digest) {
                    return None;
                }
                witness["graphs"][i][j]["sha256"] = json!(digest);
                if self.sources.contains_key(digest) || additional.contains_key(digest) {
                    continue;
                }
                if sha256(text.as_bytes()) != digest {
                    return None;
                }
                let encoded = serde_json::to_string(text).ok()?;
                size += encoded.len() + digest.len() + 4;
                if size > budget {
                    return None;
                }
                additional.insert(digest, text);
            }
        }
        size += witness.to_string().len() + 1;
        if size + r#"{"sources":{},"trials":[]}"#.len() > budget {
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

fn confirm(
    batch: Batch<'_>,
    changes: &mut [Json],
    receipt: &mut Json,
    budget: usize,
) -> Result<(), String> {
    let input = batch.encode();
    if input.len() > budget {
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
    confirmed.sort_unstable();
    let rows: Vec<_> = confirmed.iter().map(|&i| &changes[i]).collect();
    receipt["status"] = json!("NOT_EQUIVALENT");
    receipt["confirmed_modules"] = json!(rows.len());
    receipt["witnesses_sha256"] = json!(sha256(&serde_json::to_vec(&rows).expect("witnesses")));
    Ok(())
}

fn gather<'a>(
    context: &'a Context,
    outputs: &'a [Snapshot; 2],
    changes: &[Json],
    batch: &mut Batch<'a>,
    external: bool,
) -> usize {
    let [left, right] = &context.indices;
    let mut planned = 0;
    let start = batch.trials.len();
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
        if external == plan.providers.is_empty() {
            continue;
        }
        planned += 1;
        batch.add(index, &plan, outputs, context, row);
        if batch.trials.len() - start == LIMIT || planned == LIMIT * 2 {
            break;
        }
    }
    planned
}

pub(super) fn run(
    context: &Context,
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    report: &mut Json,
) {
    if report["semantic_model"] != "isolated-esm-runtime-v3" {
        return;
    }
    let start = Instant::now();
    let mut batch = Batch::default();
    let local = gather(context, outputs, changes, &mut batch, false);
    let local_trials = batch.trials.len();
    let external = gather(context, outputs, changes, &mut batch, true);
    if local + external == 0 {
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
    let budget = if external > 0 {
        receipt["schema_version"] = json!("parity.loading-replay.v2");
        receipt["input_domain"] = json!(
            "A shared host rejects one direct relative request from the root. Other requests resolve to emitted local modules or the recorded synthetic providers. Both roots must link freely with their own and shared dependencies. No installed package behavior is assumed."
        );
        receipt["trusted_computing_base"][1] = json!(
            "Node VM SourceTextModule parser, SyntheticModule records and linker, pinned host worker and OS process limits"
        );
        receipt["resource_budget"] = json!({"plans_per_class":LIMIT*2,"trials_per_class":LIMIT,"batch_bytes":MAX_BYTES*2,"modules_per_graph":16,"requests_per_module":16,"providers_per_pair":16,"names_per_provider":32,"seconds":5,"cpu_seconds":4,"address_space_mib":4096,"heap_mib":64});
        receipt["synthetic_trials"] = json!(batch.trials.len() - local_trials);
        MAX_BYTES * 2
    } else {
        MAX_BYTES
    };
    if batch.trials.is_empty() {
        receipt["diagnostic"] = json!("No raw dependency graph within the replay budget");
    } else if let Err(reason) = confirm(batch, changes, &mut receipt, budget) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report["loading_replay"] = receipt;
}
