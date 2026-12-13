use super::{Json, json, probes, sha256};
use parity_core::{AsyncLibrary, Continuation};
use std::{collections::BTreeMap, time::Instant};

const ITERATION: &str = include_str!("iteration.js.fixture");
type Key = [(String, [u32; 2]); 2];

#[derive(Default)]
pub(super) struct Producers {
    pairs: BTreeMap<Key, (Json, Option<usize>)>,
    keys: super::keys::Keys,
}

impl Producers {
    pub fn record(
        &mut self,
        libraries: &[AsyncLibrary<'_>; 2],
        sites: Vec<Continuation>,
        caller: &Json,
    ) {
        for (index, site) in sites.into_iter().enumerate() {
            let Some(key) = site.changed_producers() else {
                continue;
            };
            let key = key.map(|(name, span)| (name.to_owned(), span));
            let (entry, probe) = self.pairs.entry(key).or_insert_with(|| {
                let probe =
                    self.keys
                        .record(libraries, &site, &caller["sites"][index]["producers"]);
                let (observation, diagnostic) = match site.probe(libraries) {
                    Ok(Some(probe)) => (Some(probe), None),
                    Ok(None) => (None, Some("No supported producer observation")),
                    Err(_) => (None, Some("Producer analysis failed or exceeded budget")),
                };
                (
                    json!({
                        "producers":caller["sites"][index]["producers"],
                        "observation":observation,
                        "diagnostic":diagnostic,
                        "registrations":[],
                    }),
                    probe,
                )
            });
            entry["registrations"]
                .as_array_mut()
                .expect("registration list")
                .push(json!({
                    "runtime_path":caller["runtime_path"],
                    "calls":site.calls,
                    "fulfillment_guards":site.fulfillment_guards,
                }));
            if let Some(id) = probe {
                self.keys.link(*id, site, &caller["runtime_path"]);
            }
        }
    }

    pub fn finish(self, parent: &mut Json, libraries: &[AsyncLibrary<'_>; 2]) {
        if self.pairs.is_empty() {
            return;
        }
        self.keys.finish(parent, libraries);
        let mut report = json!({
            "schema_version":"parity.producer-probes.v1","status":"INCONCLUSIVE",
            "scope":"Changed declarations at matched registrations. Isolated clipboard paths and synthetic iteration only. No caller, browser or application verdict.",
            "input_domain":"One string sample with missing, successful or rejecting clipboard. Synthetic one-item loops with control, immediate and microtask cleanup.",
            "observable_equivalence":"Selected host events and fulfilled booleans for completed clipboard paths. Synthetic entry, work, cancellation and settlement order for loops.",
            "assumptions":["Same strict ESM, standard intrinsics, stable host and no interleavings within clipboard experiments.","Clipboard input sample, null active element, successful legacy copy, inert DOM substitutes. No inference of actual arguments or callback reachability.","Synthetic iteration starts at the loop with a fresh controller and one async generator yield. No claim about the actual iterator, entry, body or cleanup schedule."],
            "trusted_computing_base":["Oxc syntax and binding resolution","Parity producer matching and partial Rust host interpreter","Fixed iteration fixture and Node for synthetic ordering"],
            "resource_budget":{"steps_per_path":512,"depth":32,"syntax_units":8192,"pairs":256,"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096},
        });
        if self
            .pairs
            .values()
            .any(|(row, _)| row["observation"]["kind"] == "iteration")
        {
            report["iteration_replay"] = replay();
        }
        report["pairs"] = Json::Array(self.pairs.into_values().map(|(row, _)| row).collect());
        parent["producer_probes"] = report;
    }
}

fn replay() -> Json {
    let start = Instant::now();
    let mut report = json!({"status":"INCONCLUSIVE","fixture_sha256":sha256(ITERATION.as_bytes())});
    match probes::execute(ITERATION, "", &mut report) {
        Ok(mut row)
            if row["node"].is_string() && row["cases"].as_array().is_some_and(|a| a.len() == 6) =>
        {
            report["cases"] = row["cases"].take();
            report["node"] = row["node"].take();
        }
        Ok(_) => report["diagnostic"] = json!("invalid iteration replay output"),
        Err(error) => report["diagnostic"] = json!(error),
    }
    report["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report
}
