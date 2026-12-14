use super::super::{BTreeMap, MAX_BYTES, sha256};
use super::{Instant, Json, MAX_TRIALS, Snapshot, Trial, confirm, json, receipt, sources};
use parity_core::{ProjectFile, regexp_observation, replay_graph};

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

fn dependencies(
    path: &str,
    files: &[Files<'_>; 2],
    identities: &BTreeMap<String, Json>,
) -> Option<(Vec<Json>, Vec<Json>)> {
    let mut graph = replay_graph(path, &files[0])?;
    if graph != replay_graph(path, &files[1])? || graph.iter().any(|m| m.word_segmenters != 0) {
        return None;
    }
    graph.pop()?;
    let mut bodies = Vec::new();
    let mut bindings = Vec::new();
    for m in graph {
        let key = m.path?;
        if identities.contains_key(&key) {
            return None;
        }
        let text = files[0].get(&key)?.text?;
        if text != files[1].get(&key)?.text? {
            return None;
        }
        bodies.push(json!({"id":m.id,"source":text}));
        bindings.push(json!({"id":m.id,"path":key,"sha256":sha256(text.as_bytes())}));
    }
    Some((bodies, bindings))
}

fn trials(
    outputs: &[Snapshot; 2],
    identities: &BTreeMap<String, Json>,
    changes: &[Json],
) -> Vec<Trial> {
    let mut files = None;
    let mut budget = MAX_BYTES;
    let mut selected = Vec::new();
    for (index, row) in changes.iter().enumerate() {
        if row["method"] != "selector" || row["status"] != "UNSUPPORTED" {
            continue;
        }
        let Some(path) = row["runtime_path"].as_str() else {
            continue;
        };
        let Ok(roots) = sources(outputs, path, &row["emitted_sha256"], row) else {
            continue;
        };
        let Some(plan) = regexp_observation([roots[0], roots[1]]) else {
            continue;
        };
        let maps =
            files.get_or_insert_with(|| outputs.each_ref().map(|o| o.module_files().collect()));
        let Some((bodies, bindings)) = dependencies(path, maps, identities) else {
            continue;
        };
        let cost = roots[0].len()
            + roots[1].len()
            + bodies
                .iter()
                .filter_map(|m| m["source"].as_str())
                .map(str::len)
                .sum::<usize>();
        let Some(remaining) = budget.checked_sub(cost) else {
            continue;
        };
        budget = remaining;
        let mut witness = json!(plan);
        witness["dependencies"] = Json::Array(bindings);
        let input = json!({"sources":roots,"mode":"exec_override","methods":["exec"],"name":plan.export,
            "linked":{"path":path,"argument":plan.exec_argument,"arity":plan.inputs.len(),"dependencies":bodies}});
        selected.push(Trial {
            index,
            input,
            witness,
            expected: plan.sites.each_ref().map(|s| s.unicode),
        });
        if selected.len() == MAX_TRIALS {
            break;
        }
    }
    selected
}

pub(super) fn run(
    outputs: &[Snapshot; 2],
    identities: &BTreeMap<String, Json>,
    changes: &mut [Json],
    report: &mut Json,
) {
    let start = Instant::now();
    let trials = trials(outputs, identities, changes);
    if trials.is_empty() {
        return;
    }
    let mut receipt = receipt("parity.regexp-exec-replay.v1");
    receipt["scope"] = json!(
        "Direct synchronous calls in fresh emitted ESM graphs with identical local dependencies. No claim of production reachability."
    );
    receipt["input_domain"] = json!(
        "Undefined this and one primitive string containing the letter a per parameter. After initialization install the same RegExp.prototype.exec override on each side. It requires the predicted single string argument and throws a private token selected by the intrinsic unicode getter."
    );
    receipt["observable_equivalence"] = json!(
        "SameValue on the escaped exception relative to two caller-owned tokens. Each token index must match the corresponding sites[].unicode."
    );
    receipt["trusted_computing_base"] = json!([
        "TypeScript emission, Oxc binding analysis, Parity string prefix and module graph extraction",
        "QuickJS WebAssembly, Node isolation, Emscripten and pinned dispatch worker"
    ]);
    if let Err(reason) = confirm("regexp_exec_replay", trials, changes, &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report["regexp_exec_replay"] = receipt;
}
