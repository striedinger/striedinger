use super::{Json, json, probes, sha256};
use parity_core::{AsyncLibrary, Continuation, KeyProbe};
use std::time::Instant;

const REPLAY: &str = include_str!("keys.js.fixture");
const MAX_BYTES: usize = 524_288;

#[derive(Default)]
pub(super) struct Keys {
    work: String,
    pairs: Vec<Json>,
    truncated: bool,
    probes: Vec<KeyProbe>,
    registrations: Vec<(usize, Continuation, Json)>,
}

impl Keys {
    pub fn record(
        &mut self,
        libraries: &[AsyncLibrary<'_>; 2],
        site: &Continuation,
        producers: &Json,
    ) -> Option<usize> {
        if self.truncated {
            return None;
        }
        let probe = match site.key_probe(libraries) {
            Ok(Some(probe)) => probe,
            Ok(None) => return None,
            Err(_) => {
                self.truncated = true;
                return None;
            }
        };
        let Ok(code) = serde_json::to_string(&probe) else {
            self.truncated = true;
            return None;
        };
        if self.work.len() + code.len() + 2 > MAX_BYTES || self.pairs.len() == 32 {
            self.truncated = true;
            return None;
        }
        self.work
            .push(if self.pairs.is_empty() { '[' } else { ',' });
        self.work.push_str(&code);
        let mut row = json!(probe);
        row.as_object_mut().expect("key probe").remove("inputs");
        row["producers"] = producers.clone();
        row["input_count"] = json!(probe.inputs.len());
        row["ir_sha256"] = json!(sha256(code.as_bytes()));
        self.pairs.push(row);
        self.probes.push(probe);
        Some(self.probes.len() - 1)
    }

    pub fn link(&mut self, id: usize, site: Continuation, path: &Json) {
        self.registrations.push((id, site, path.clone()));
    }

    fn render_paths(&self, parent: &mut Json, libraries: &[AsyncLibrary<'_>; 2]) {
        const LIMIT: usize = 32;
        let start = Instant::now();
        let mut paths = Vec::new();
        let mut truncated = false;
        for (id, site, path) in &self.registrations {
            let witness = &self.pairs[*id]["result"]["witness"];
            let (Some(a), Some(b)) = (
                witness["original"].as_bool(),
                witness["candidate"].as_bool(),
            ) else {
                continue;
            };
            if a == b || !witness["key"].is_string() {
                continue;
            }
            if paths.len() == LIMIT {
                truncated = true;
                break;
            }
            let mut row = json!({"key_pair":id,"caller":path,"calls":site.calls});
            match self.probes[*id].render_path(site, libraries) {
                Ok(Some([left, right])) => {
                    row["included"] = json!([left.includes_element(a), right.includes_element(b)]);
                    row["traces"] = json!([left, right]);
                }
                Ok(None) => {
                    row["diagnostic"] = json!("No matching supported state and JSX projection");
                }
                Err(_) => {
                    row["diagnostic"] = json!("Render path analysis failed or exceeded budget");
                }
            }
            paths.push(row);
        }
        if paths.is_empty() {
            return;
        }
        parent["render_paths"] = json!({
            "schema_version":"parity.render-paths.v1","status":"INCONCLUSIVE",
            "scope":"Conditional data flow from key_probes witnesses at matched registrations. No reachability, DOM or application verdict.",
            "input_domain":"The two Boolean results of the referenced one-key experiment, in original and candidate order.",
            "observable_equivalence":"Whether the selected conditional constructs a JSX descriptor or returns null. No comparison of props, effects or rendered output.",
            "assumptions":[
                "All key_probes assumptions. Successful module initialization, stable relative imports, standard React hooks and JSX runtime.",
                "Both paths reach the identified expressions. The producer fulfills with the identified record, the handler does not exit early and its state update commits.",
                "The next render reads that update and invokes the identified child with the indicated prop. No mutation, cancellation, replacement, interference or intervening failures."
            ],
            "trusted_computing_base":["key_probes replay and its dependencies","Oxc spans and bindings","Parity projection and branch polarity"],
            "resource_budget":{"registrations":LIMIT,"syntax_units":8192,"early_exits":8},
            "duration_ms":start.elapsed().as_secs_f64()*1000.,"truncated":truncated,"paths":paths
        });
    }

    pub fn finish(mut self, parent: &mut Json, libraries: &[AsyncLibrary<'_>; 2]) {
        if self.pairs.is_empty() && !self.truncated {
            return;
        }
        let start = Instant::now();
        let mut report = json!({
            "schema_version":"parity.key-probes.v1","status":"INCONCLUSIVE",
            "scope":"Isolated Object.keys(...).some(...) expressions with linked unary regular expression predicates. No module initialization, caller reachability or application verdict.",
            "input_domain":"Fresh null-prototype records with one own enumerable string key and null value. Up to 256 keys per pair.",
            "observable_equivalence":"Boolean some result on the same record. A null witness grants no verification credit.",
            "assumptions":["Shared strict ESM environment with successfully initialized, stable named imports via Parity relative resolution.","Standard unmodified Object.keys, Array.prototype.some, RegExp and related intrinsics. No observation of source text, timing or resource limits."],
            "trusted_computing_base":["Oxc syntax and bindings","Parity linkage, restricted predicate lowering and input generation","Fixed Node replay and V8 Unicode tables"],
            "resource_budget":{"pairs":32,"ir_bytes":MAX_BYTES,"syntax_units":8192,"key_count":256,"pattern_bytes":128,"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096},
            "truncated":self.truncated,"interpreter_sha256":sha256(REPLAY.as_bytes()),
        });
        if self.pairs.is_empty() {
            report["diagnostic"] = json!("linked predicate analysis truncated");
        } else {
            self.work.push(']');
            match probes::execute(REPLAY, &self.work, &mut report) {
                Ok(mut data)
                    if data["node"].is_string()
                        && data["results"]
                            .as_array()
                            .is_some_and(|a| a.len() == self.pairs.len()) =>
                {
                    report["node"] = data["node"].take();
                    for (i, row) in self.pairs.iter_mut().enumerate() {
                        row["result"] = data["results"][i].take();
                    }
                }
                Ok(_) => report["diagnostic"] = json!("invalid linked predicate replay"),
                Err(error) => report["diagnostic"] = json!(error),
            }
        }
        report["replay_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
        self.render_paths(parent, libraries);
        report["pairs"] = Json::Array(self.pairs);
        parent["key_probes"] = report;
    }
}
