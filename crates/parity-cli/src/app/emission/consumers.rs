use super::{Json, Snapshot, json};
use parity_core::{Consumer, ConsumerPair, string_consumers};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};

const MAX_TARGETS: usize = 32;
const MAX_FILES: usize = 256;
const MAX_PAIRS: usize = 128;
const SECONDS: u64 = 5;

#[derive(Default)]
struct Witnesses<'a> {
    exports: BTreeMap<String, BTreeSet<String>>,
    indices: BTreeMap<(&'a str, &'a str), (usize, usize)>,
    truncated: bool,
}

fn targets(report: &Json) -> Option<Witnesses<'_>> {
    if report["status"] != "NOT_EQUIVALENT" {
        return None;
    }
    let mut selected = Witnesses::default();
    for (file, f) in report["files"].as_array()?.iter().enumerate() {
        let path = f["runtime_path"].as_str()?;
        for (entry, e) in f["entries"].as_array()?.iter().enumerate() {
            if e["status"] != "NOT_EQUIVALENT" {
                continue;
            }
            if selected.indices.len() == MAX_TARGETS {
                selected.truncated = true;
                return Some(selected);
            }
            let name = e["name"].as_str()?;
            selected.indices.insert((path, name), (file, entry));
            selected
                .exports
                .entry(path.to_owned())
                .or_default()
                .insert(name.to_owned());
        }
    }
    Some(selected)
}

fn projection(op: &Consumer, input: &Json, out: &Json) -> Option<Json> {
    let value = &out["payload"];
    let truth = match value {
        Json::String(s) => !s.is_empty(),
        Json::Bool(b) => *b,
        _ => return None,
    };
    Some(match op {
        Consumer::Filter if truth => json!([input]),
        Consumer::Filter => json!([]),
        Consumer::Map => json!([value]),
        Consumer::Conditional { .. } | Consumer::PushArgument | Consumer::SwitchArgument { .. } => {
            value.clone()
        }
        Consumer::Equals { literal } => json!(value.as_str() == Some(literal)),
        Consumer::TaggedReturn {
            tag,
            payload,
            present,
            empty,
            ..
        } => {
            if truth {
                json!({(tag):present,(payload):value})
            } else {
                json!({(tag):empty})
            }
        }
    })
}

fn row(pair: &ConsumerPair, report: &Json, selected: &Witnesses<'_>) -> Option<Json> {
    let &(file, entry) = selected
        .indices
        .get(&(pair.provider.as_str(), pair.export.as_str()))?;
    let witness = &report["files"][file]["entries"][entry]["counterexamples"][0];
    let op = pair.operation();
    let input = &witness["inputs"][0]["payload"];
    let a = projection(op, input, &witness["original"])?;
    let b = projection(op, input, &witness["candidate"])?;
    let mut observations = Vec::new();
    if matches!(op, Consumer::Conditional { .. }) {
        observations.push(json!({"scenario":"disabled","values":[input,input],"different":false}));
    }
    let scenario = match op {
        Consumer::Conditional { .. } => "enabled",
        Consumer::Map | Consumer::Filter => "singleton",
        Consumer::TaggedReturn { .. } => "first_case",
        Consumer::PushArgument | Consumer::SwitchArgument { .. } => "argument",
        Consumer::Equals { .. } => "comparison",
    };
    observations.push(json!({"scenario":scenario,"values":[a,b],"different":a!=b}));
    Some(json!({"file":file,"entry":entry,"pair":pair,"observations":observations}))
}

pub(super) fn run(outputs: &[Snapshot; 2], parent: &mut Json) {
    let report = &parent["string_probes"];
    let Some(selected) = targets(report) else {
        return;
    };
    let started = Instant::now();
    let trees = outputs
        .each_ref()
        .map(|s| s.module_files().collect::<BTreeMap<_, _>>());
    let (mut scanned, mut skipped, mut count) = (0, 0, 0);
    let mut files = Vec::new();
    let mut truncated = selected.truncated;
    for (key, source) in &trees[0] {
        if started.elapsed().as_secs() >= SECONDS {
            truncated = true;
            break;
        }
        let Some(text) = source.text else { continue };
        if !matches!(key.rsplit_once('.'), Some((_, "js" | "mjs")))
            || !trees[1].contains_key(key)
            || !text.contains("import")
            || !selected.indices.keys().any(|(_, name)| text.contains(name))
        {
            continue;
        }
        if scanned == MAX_FILES || count == MAX_PAIRS {
            truncated = true;
            break;
        }
        scanned += 1;
        let Ok(pairs) = string_consumers(key, trees.each_ref(), &selected.exports) else {
            skipped += 1;
            continue;
        };
        let mut rows = Vec::new();
        for pair in pairs {
            let Some(data) = row(&pair, report, &selected) else {
                skipped += 1;
                continue;
            };
            if count == MAX_PAIRS {
                truncated = true;
                break;
            }
            rows.push(data);
            count += 1;
        }
        if !rows.is_empty() {
            let digests = outputs.each_ref().map(|s| &s.files[key].digest);
            files.push(json!({"runtime_path":key,"comparison_sha256":digests,"uses":rows}));
        }
    }
    parent["string_consumers"] = json!({
        "schema_version":"parity.string-consumers.v1","semantic_model":"local-string-observations-v1","status":"INCONCLUSIVE",
        "scope":"Paired caller expressions for differing string_probes exports. Conditional local observations only. No caller reachability, module or application verdict.",
        "input_domain":"First reported probe witness at each linked call. Independent gate values, singleton arrays, a first switch case with a fresh record or the indicated switch arm as applicable.",
        "observable_equivalence":"Primitive values, singleton result elements, push or wrapper argument, or returned own field values. Ignores object identity and property order.",
        "assumptions":[
            "The selected expression is reached normally. Inputs, bindings and import resolution match the indicated initialized strict modules.",
            "Same fresh provider state and intrinsics as string_probes. Standard dense arrays and no observable extra callback arguments.",
            "Ordinary data properties and stable local reads. No other effects, exceptions or interference during the observation."
        ],
        "trusted_computing_base":["Linked string_probes evidence","Oxc syntax and bindings","Parity relative module resolution, consumer matching and projection"],
        "resource_budget":{"exports":MAX_TARGETS,"files":MAX_FILES,"pairs":MAX_PAIRS,"contexts_per_file":64,"syntax_units":8192,"scheduling_seconds":SECONDS},
        "scanned":scanned,"skipped":skipped,"truncated":truncated,"files":files,
        "duration_ms":started.elapsed().as_secs_f64()*1000.
    });
}
