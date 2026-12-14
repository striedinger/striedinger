use super::{BTreeMap, Instant, Json, Snapshot, json, probes, sha256};
use parity_core::{FunctionPlan, LoadingModule, LoadingPlan, NamespaceIndex};
const FUNCTION_RULE: &[u8] =
    include_bytes!("../../../../parity-core/proofs/FunctionInstantiation.lean");

pub(super) const WORKER: &str = include_str!("loading.js.fixture");
const RULE: &[u8] = include_bytes!("../../../../parity-core/proofs/ModuleLoading.lean");
const TRIALS: usize = 64;
const BATCHES: usize = 4;
const PLANS: usize = TRIALS * BATCHES * 2;
const MAX_BYTES: usize = 2 * 1024 * 1024;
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

    pub(super) fn emitted<'a>(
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

enum Plan<'a> {
    Request(LoadingPlan),
    Function(FunctionPlan<'a>),
}

impl Plan<'_> {
    fn parts(&self) -> (Json, &[Vec<LoadingModule>; 2], Json) {
        match self {
            Self::Request(plan) => (json!(plan), &plan.graphs, expected(plan.side)),
            Self::Function(plan) => {
                let pair = plan.predictions();
                (
                    json!(plan),
                    &plan.graphs,
                    json!({"original_graph":pair,"candidate_graph":pair}),
                )
            }
        }
    }
}

struct Trial {
    index: usize,
    witness: Json,
    expected: Json,
}

#[derive(Default)]
struct Batch<'a> {
    sources: BTreeMap<&'a str, &'a str>,
    trials: Vec<Trial>,
    size: usize,
}

enum Placement {
    Accepted,
    Full,
    Skip,
}

impl<'a> Batch<'a> {
    fn add(
        &mut self,
        index: usize,
        plan: &Plan<'_>,
        outputs: &'a [Snapshot; 2],
        context: &'a Context,
        row: &Json,
    ) -> Placement {
        if self.trials.len() == TRIALS {
            return Placement::Full;
        }
        let mut additional = BTreeMap::new();
        let mut size = self.size;
        let (mut witness, graphs, expected) = plan.parts();
        for (i, graph) in graphs.iter().enumerate() {
            for (j, module) in graph.iter().enumerate() {
                let key = &module.path;
                let Some((digest, text)) = context.emitted(outputs, key, i) else {
                    return Placement::Skip;
                };
                if j == 0 && (row["runtime_path"] != *key || row["emitted_sha256"][i] != digest) {
                    return Placement::Skip;
                }
                witness["graphs"][i][j]["sha256"] = json!(digest);
                if self.sources.contains_key(digest) || additional.contains_key(digest) {
                    continue;
                }
                if text.len() > MAX_BYTES || sha256(text.as_bytes()) != digest {
                    return Placement::Skip;
                }
                size += serde_json::to_string(text).expect("module text").len() + digest.len() + 4;
                if size - self.size > MAX_BYTES {
                    return Placement::Skip;
                }
                additional.insert(digest, text);
            }
        }
        size += witness.to_string().len() + 1;
        let envelope = r#"{"sources":{},"trials":[]}"#.len() - 2;
        if size + envelope > MAX_BYTES {
            return if size - self.size + envelope > MAX_BYTES {
                Placement::Skip
            } else {
                Placement::Full
            };
        }
        self.sources.extend(additional);
        self.size = size;
        self.trials.push(Trial {
            index,
            witness,
            expected,
        });
        Placement::Accepted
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

fn validate(batch: &Batch<'_>, output: &Json) -> bool {
    output["node"] == NODE
        && output["v8"] == V8
        && output["results"].as_array().is_some_and(|results| {
            results.len() == batch.trials.len()
                && results
                    .iter()
                    .zip(&batch.trials)
                    .all(|(item, trial)| item.is_null() || *item == trial.expected)
        })
}

#[derive(Default)]
struct Evidence {
    batches: Vec<Json>,
    encoding_failed: bool,
    confirmed: Vec<usize>,
    attempted: usize,
    synthetic: usize,
}

impl Evidence {
    fn execute(&mut self, batch: Batch<'_>, changes: &mut [Json]) {
        let input = batch.encode();
        if input.len() > MAX_BYTES {
            self.encoding_failed = true;
            return;
        }
        let indices: Vec<_> = batch.trials.iter().map(|trial| trial.index).collect();
        let synthetic = batch
            .trials
            .iter()
            .filter(|trial| trial.witness.get("providers").is_some())
            .count();
        self.attempted += indices.len();
        self.synthetic += synthetic;
        let mut record = json!({"indices":indices,"synthetic_trials":synthetic,"input_bytes":input.len(),
              "input_sha256":sha256(input.as_bytes()),"status":"INCONCLUSIVE"});
        let result = probes::link_modules(&input, &mut record);
        self.apply(batch, changes, record, result);
    }

    fn apply(
        &mut self,
        batch: Batch<'_>,
        changes: &mut [Json],
        mut record: Json,
        result: Result<Json, String>,
    ) {
        match result {
            Err(reason) => record["diagnostic"] = json!(reason),
            Ok(output) if validate(&batch, &output) => {
                let mut confirmed = Vec::new();
                for (trial, observed) in batch
                    .trials
                    .into_iter()
                    .zip(output["results"].as_array().expect("validated results"))
                {
                    if observed.is_null() {
                        continue;
                    }
                    let row = &mut changes[trial.index];
                    row["method"] = if trial.witness.get("export").is_some() {
                        json!("function_replay")
                    } else {
                        json!("loading_replay")
                    };
                    row["status"] = json!("NOT_EQUIVALENT");
                    row["replay"] = trial.witness;
                    row["replay"]["observations"] = observed.clone();
                    row.as_object_mut().expect("change").remove("diagnostic");
                    confirmed.push(trial.index);
                }
                record["status"] = json!("COMPLETED");
                record["confirmed"] = json!(confirmed);
                record["witnesses_sha256"] = json!(digest(changes, &confirmed));
                self.confirmed.extend(confirmed);
            }
            Ok(_) => {
                record["diagnostic"] = json!("Invalid loading results or unsupported VM version");
            }
        }
        self.batches.push(record);
    }

    fn receipt(self, changes: &[Json]) -> Json {
        let mut receipt = json!({
            "schema_version":"parity.loading-replay.v4","status":"INCONCLUSIVE",
            "function_rule":{"theorem":"Parity.FunctionInstantiation.distinguished","sha256":sha256(FUNCTION_RULE),"checked_during_emission":false},
            "abstract_rule":{"theorem":"Parity.ModuleLoading.distinguished","sha256":sha256(RULE),"checked_during_emission":false},
            "worker_sha256":sha256(WORKER.as_bytes()),"required_node":NODE,"required_v8":V8,
            "scope":"Static loading, linkage and exported function properties of fresh emitted modules. No module evaluation, application reachability or production loader claim.",
            "input_domain":"A host links both roots with emitted local modules and shared synthetic providers. Request trials also deny one direct relative request. Function trials read the linked namespace with each dependency snapshot before evaluation.",
            "observable_equivalence":"Linkage versus rejection with the private host token, or a distinct exported function name, length, intrinsic prototype or own prototype presence.",
            "trusted_computing_base":["TypeScript emission, Oxc declarations and static requests, Parity resolution, graph binding and declaration model","Node VM SourceTextModule parser, SyntheticModule records, linker and namespace access, pinned host worker and OS process limits"],
            "resource_budget":{"plans":PLANS,"batches":BATCHES,"trials_per_batch":TRIALS,"batch_bytes":MAX_BYTES,"modules_per_graph":64,"requests_per_module":32,"providers_per_pair":16,"names_per_provider":32,"seconds":5,"cpu_seconds":4,"address_space_mib":4096,"heap_mib":64},
            "attempted_modules":self.attempted,"synthetic_trials":self.synthetic,
            "batches_sha256":sha256(&serde_json::to_vec(&self.batches).expect("batch records"))
        });
        if self.confirmed.is_empty() {
            if self.batches.iter().any(|r| r["status"] == "TIMEOUT") {
                receipt["status"] = json!("TIMEOUT");
            }
            receipt["diagnostic"] = json!(
                "No static linkage or function difference confirmed within the replay budget"
            );
        } else {
            receipt["status"] = json!("NOT_EQUIVALENT");
            receipt["confirmed_modules"] = json!(self.confirmed.len());
            receipt["witnesses_sha256"] = json!(digest(changes, &self.confirmed));
        }
        receipt["batches"] = Json::Array(self.batches);
        receipt
    }
}

fn digest(changes: &[Json], indices: &[usize]) -> String {
    let rows: Vec<_> = indices.iter().map(|&i| &changes[i]).collect();
    sha256(&serde_json::to_vec(&rows).expect("witnesses"))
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
    let [left, right] = &context.indices;
    let mut batch = Batch::default();
    let mut evidence = Evidence::default();
    let mut planned = 0;
    for index in 0..changes.len() {
        let row = &changes[index];
        if row["status"] != "UNSUPPORTED" || row["method"] != "selector" {
            continue;
        }
        let Some(plan) = row["runtime_path"].as_str().and_then(|p| {
            left.loading_plan(right, p)
                .map(Plan::Request)
                .or_else(|| left.function_plan(right, p).map(Plan::Function))
        }) else {
            continue;
        };
        planned += 1;
        if matches!(
            batch.add(index, &plan, outputs, context, row),
            Placement::Full
        ) {
            evidence.execute(std::mem::take(&mut batch), changes);
            if evidence.encoding_failed || evidence.batches.len() == BATCHES {
                break;
            }
            batch.add(index, &plan, outputs, context, &changes[index]);
        }
        if planned == PLANS {
            break;
        }
    }
    if planned == 0 {
        return;
    }
    if !batch.trials.is_empty() {
        evidence.execute(batch, changes);
    }
    let mut receipt = evidence.receipt(changes);
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report["loading_replay"] = receipt;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn batch(index: usize) -> Batch<'static> {
        Batch {
            trials: (index..index + 2)
                .map(|index| Trial {
                    index,
                    witness: json!({}),
                    expected: expected(1),
                })
                .collect(),
            ..Batch::default()
        }
    }

    #[test]
    fn late_bad_result_invalidates_the_whole_batch_but_not_its_neighbors() {
        let initial = json!({"method":"selector","status":"UNSUPPORTED"});
        let mut changes = vec![initial.clone(); 6];
        let mut evidence = Evidence::default();
        let complete = json!({"node":NODE,"v8":V8,"results":[expected(1),null]});
        let mut broken = complete.clone();
        broken["results"][1] = expected(0);
        evidence.apply(batch(0), &mut changes, json!({}), Ok(complete.clone()));
        evidence.apply(batch(2), &mut changes, json!({}), Ok(broken));
        evidence.apply(batch(4), &mut changes, json!({}), Ok(complete));
        assert_eq!(evidence.confirmed, [0, 4]);
        for index in [1, 2, 3, 5] {
            assert_eq!(changes[index], initial);
        }
        assert!(evidence.batches[1].get("confirmed").is_none());
        for output in [
            json!({"node":NODE,"v8":V8,"results":[expected(1)]}),
            json!({"node":"other","v8":V8,"results":[expected(1),null]}),
            json!({"node":NODE,"v8":"other","results":[expected(1),null]}),
        ] {
            assert!(!validate(&batch(0), &output));
        }
    }
}
