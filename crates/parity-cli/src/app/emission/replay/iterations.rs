use super::{
    BTreeMap, Instant, Json, MAX_BYTES, Snapshot, execute, json, receipt, record_witnesses, sha256,
    workspace,
};
use parity_core::{ProjectFile, replay_graph};
use std::io::Read;

pub(in crate::app::emission) struct Trial {
    path: String,
    entries: Vec<usize>,
    graphs: Json,
    bindings: Json,
}

fn external(id: &str) -> Option<String> {
    if id != "fflate" {
        return None;
    }
    let path = workspace()
        .ok()?
        .join("apps/web/node_modules/fflate/esm/browser.js");
    let mut source = String::new();
    std::fs::File::open(path)
        .ok()?
        .take(90923)
        .read_to_string(&mut source)
        .ok()?;
    (sha256(source.as_bytes())
        == "b7ca4450b19559a1d50eb381adcee94b82449674be4cd17789d9beba7e6122a1")
        .then_some(source)
}

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

fn graph(path: &str, files: &Files<'_>, budget: &mut usize) -> Option<(Json, Json)> {
    let mut bodies = Vec::new();
    let mut bindings = Vec::new();
    for m in replay_graph(path, files)? {
        let package;
        let source = if let Some(key) = &m.path {
            files.get(key)?.text?
        } else {
            package = external(&m.id)?;
            &package
        };
        *budget = budget.checked_sub(source.len())?;
        bodies.push(json!({"id":m.id,"source":source,"segmenters":m.word_segmenters}));
        bindings.push(json!({"id":m.id,"path":m.path,"sha256":sha256(source.as_bytes()),"segmenters":m.word_segmenters}));
    }
    Some((Json::Array(bodies), Json::Array(bindings)))
}

fn trial(
    path: String,
    entries: Vec<usize>,
    files: &mut [Files<'_>; 2],
    batch: &Json,
    budget: &mut usize,
) -> Option<Trial> {
    let [before, after] = files;
    let mut remaining = *budget;
    let (a, original) = graph(&path, before, &mut remaining)?;
    let (b, candidate) = graph(&path, after, &mut remaining)?;
    let root = before.get(&path)?;
    let current = after.insert(
        path.clone(),
        ProjectFile {
            path: root.path,
            text: root.text,
        },
    )?;
    let cross = graph(&path, after, &mut remaining);
    after.insert(path.clone(), current);
    let (c, control) = cross?;
    let right = candidate.as_array()?;
    for &i in &entries {
        let e = &batch["entries"][i];
        if original.as_array()?.last()?["sha256"] != e["emitted_sha256"][0]
            || right.last()?["sha256"] != e["emitted_sha256"][1]
            || !right.iter().any(|m| {
                m["path"] == e["site"]["provider"] && m["sha256"] == batch["provider_sha256"]
            })
        {
            return None;
        }
    }
    *budget = remaining;
    Some(Trial {
        path,
        entries,
        graphs: json!([a, b, c]),
        bindings: json!([original, candidate, control]),
    })
}

pub(in crate::app::emission) fn prepare(outputs: &[Snapshot; 2], report: &Json) -> Vec<Trial> {
    let batch = &report["batch_checks"];
    if report["semantic_model"] != "isolated-esm-runtime-v3"
        || batch["status"] != "NOT_EQUIVALENT"
        || batch["truncated"] != false
    {
        return Vec::new();
    }
    let mut grouped = BTreeMap::<String, Vec<usize>>::new();
    for (i, e) in batch["entries"]
        .as_array()
        .into_iter()
        .flatten()
        .enumerate()
    {
        if let Some(path) = e["runtime_path"].as_str() {
            grouped.entry(path.to_owned()).or_default().push(i);
        }
    }
    let mut files = outputs.each_ref().map(|o| o.module_files().collect());
    let mut budget = MAX_BYTES;
    grouped
        .into_iter()
        .filter_map(|(path, entries)| trial(path, entries, &mut files, batch, &mut budget))
        .collect()
}

fn confirm(
    trials: Vec<Trial>,
    changes: &mut [Json],
    batch: &Json,
    receipt: &mut Json,
) -> Result<(), String> {
    let entries = &batch["entries"];
    let work: Vec<_> = trials
        .iter()
        .map(|t| {
            let sites: Vec<_> = t.entries.iter().map(|&i| &entries[i]["site"]).collect();
            json!({"graphs":t.graphs,"sites":sites})
        })
        .collect();
    let output = execute(&json!({"iterations":work}), receipt)?;
    let results = output["results"]
        .as_array()
        .filter(|r| r.len() == trials.len() && output["node"] == batch["node"])
        .ok_or("Incomplete iteration replay or different host")?;
    let mut witnesses = Vec::new();
    let mut exports = 0;
    for (trial, observed) in trials.into_iter().zip(results) {
        let Some(index) = changes.iter().position(|r| {
            r["method"] == "selector"
                && r["status"] == "UNSUPPORTED"
                && r["runtime_path"] == trial.path
        }) else {
            continue;
        };
        if observed
            .as_array()
            .is_none_or(|v| v.len() != trial.entries.len())
        {
            continue;
        }
        let mut cases = Vec::new();
        for (j, &i) in trial.entries.iter().enumerate() {
            let e = &entries[i];
            let left = &e["counterexample"]["original"];
            let right = &e["counterexample"]["candidate"];
            if e["emitted_sha256"] != changes[index]["emitted_sha256"]
                || left == right
                || observed[j] != json!([[left, left], [right, right], [left, left]])
            {
                break;
            }
            cases.push(json!({"entry":i,"export":e["site"]["export"],"input":e["site"]["input"],"traces":observed[j]}));
        }
        if cases.len() == trial.entries.len() {
            exports += cases.len();
            witnesses.push((index, json!({"cases":cases,"graphs":trial.bindings})));
        }
    }
    record_witnesses(
        "async_iteration_replay",
        witnesses,
        changes,
        receipt,
        &output,
    )?;
    receipt["confirmed_exports"] = json!(exports);
    Ok(())
}

pub(in crate::app::emission) fn run(trials: Vec<Trial>, changes: &mut [Json], report: &mut Json) {
    if trials.is_empty()
        || (report["string_probes"]["status"] == "NOT_EQUIVALENT"
            && report["string_replay"]["status"] != "NOT_EQUIVALENT")
    {
        return;
    }
    let start = Instant::now();
    let mut receipt = receipt("parity.async-iteration-replay.v1");
    receipt["scope"] = json!(
        "Direct calls in fresh emitted ESM graphs in order original, candidate, original root with candidate dependencies. No caller or UI reachability claim."
    );
    receipt["input_domain"] = json!(
        "One item or page, throwing observer and optional immediately cancelled throwIfAborted object. Clock deltas 0 and 16 ms with one timer after promise jobs."
    );
    receipt["observable_equivalence"] = json!(
        "Call order relative to return, cancellation and rejection identity on both schedules. The control must reproduce the original."
    );
    receipt["trusted_computing_base"] = json!([
        "TypeScript emission, Oxc binding analysis, Parity graph resolution and batch forecast",
        "Pinned worker and QuickJS WebAssembly, Node word segmenter allocation with opaque guest handles, recorded package bytes and deterministic scheduler"
    ]);
    if let Err(reason) = confirm(trials, changes, &report["batch_checks"], &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report["async_iteration_replay"] = receipt;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_forecast_credit_without_actual_rejection_and_complete_control() {
        let original =
            "export async function run(items,observe){for(const item of items) observe(item)}";
        let candidate = "import {processBatch} from './helper';export async function run(items,observe){for await(const item of processBatch(items)) observe(item)}";
        let root = |source: &str| json!({"id":"root.js","source":source,"segmenters":0});
        let helper = json!({"id":"helper","source":parity_core::BATCH_PROVIDER,"segmenters":0});
        let input = json!({"arity":2,"source_parameter":0,"sequence":"items","callback_parameter":1,"signal_parameter":null});
        let batch = json!({"entries":[{"site":{"export":"run","input":input},"emitted_sha256":["left","right"],
            "counterexample":{"original":["call(1)","returned","observer_rejection"],"candidate":["returned","call(1)","observer_rejection"]}}],
            "node":std::str::from_utf8(&std::process::Command::new("node").arg("--version").output().unwrap().stdout).unwrap().trim()});
        let graphs = [
            json!([
                [root(original)],
                [helper, root(candidate)],
                [root(original)]
            ]),
            json!([
                [root(original)],
                [helper, root(candidate)],
                [root("export async function run(){throw Symbol()}")]
            ]),
            json!([[root(original)], [root(candidate)], [root(original)]]),
            json!([
                [root(original)],
                [
                    helper,
                    root(&candidate.replace("observe(item)", "observe(2)"))
                ],
                [root(original)]
            ]),
            json!([
                [root(original)],
                [
                    helper,
                    root(
                        &candidate
                            .replace("observe(item)", "try{observe(item)}catch{throw Symbol()}")
                    )
                ],
                [root(original)]
            ]),
            json!([
                [root(original)],
                [
                    helper,
                    root(&candidate.replace("observe(item)", "await new Promise(()=>{})"))
                ],
                [root(original)]
            ]),
        ];
        let mut changes:Vec<_>=(0..graphs.len()).map(|i|json!({"runtime_path":i.to_string(),"status":"UNSUPPORTED","method":"selector","emitted_sha256":["left","right"]})).collect();
        let trials = graphs
            .into_iter()
            .enumerate()
            .map(|(i, graphs)| Trial {
                path: i.to_string(),
                entries: vec![0],
                graphs,
                bindings: Json::Null,
            })
            .collect();
        let mut receipt = receipt("parity.async-iteration-replay.v1");
        confirm(trials, &mut changes, &batch, &mut receipt).unwrap();
        assert_eq!(receipt["confirmed_exports"], 1);
        assert_eq!(changes[0]["status"], "NOT_EQUIVALENT");
        assert!(changes[1..].iter().all(|r| r["status"] == "UNSUPPORTED"));
    }
}
