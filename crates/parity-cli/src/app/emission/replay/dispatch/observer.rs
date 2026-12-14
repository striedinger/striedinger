use super::super::{BTreeMap, MAX_BYTES, sha256};
use super::{Instant, Json, MAX_TRIALS, Snapshot, Trial, confirm, json, receipt, sources};
use parity_core::{ProjectFile, regexp_access, regexp_observation, replay_graph};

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
) -> [Vec<Trial>; 2] {
    let mut files = None;
    let mut budget = MAX_BYTES;
    let mut selected = [Vec::new(), Vec::new()];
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
        let pair = [roots[0], roots[1]];
        let (mut witness, expected, arity, getter) = if let Some(plan) = regexp_observation(pair) {
            (
                json!(plan),
                plan.sites.each_ref().map(|s| s.unicode),
                plan.inputs.len(),
                false,
            )
        } else if let Some(plan) = regexp_access(pair) {
            (
                json!(plan),
                plan.sites.each_ref().map(|s| s.unicode),
                plan.inputs.len(),
                true,
            )
        } else {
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
        witness["dependencies"] = Json::Array(bindings);
        let mut linked = json!({"path":path,"arity":arity,"dependencies":bodies});
        if getter {
            linked["getter"] = witness["property"].clone();
            witness["abstract_rule"] = json!({"theorem":"Parity.RegExpGet.distinguished","checked_during_emission":false,
                "sha256":sha256(include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/../parity-core/proofs/RegExpGet.lean")))});
        } else {
            linked["argument"] = witness["exec_argument"].clone();
        }
        let mode = if getter {
            "regexp_get"
        } else {
            "exec_override"
        };
        let methods = if getter { json!([]) } else { json!(["exec"]) };
        let input = json!({"sources":roots,"mode":mode,"methods":methods,"name":witness["export"],"linked":linked});
        selected[usize::from(getter)].push(Trial {
            index,
            input,
            expected,
            witness,
        });
        if selected[0].len() + selected[1].len() == MAX_TRIALS {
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
    let [exec, get] = trials(outputs, identities, changes);
    observe(exec, report, changes, start, false);
    observe(get, report, changes, start, true);
}

fn observe(
    trials: Vec<Trial>,
    report: &mut Json,
    changes: &mut [Json],
    start: Instant,
    getter: bool,
) {
    if trials.is_empty() {
        return;
    }
    let (method, version) = if getter {
        ("regexp_get_replay", "parity.regexp-get-replay.v1")
    } else {
        ("regexp_exec_replay", "parity.regexp-exec-replay.v1")
    };
    let mut receipt = receipt(version);
    receipt["scope"] = json!(
        "Direct synchronous calls in fresh emitted ESM graphs with identical local dependencies. No claim of production reachability."
    );
    receipt["input_domain"] = if getter {
        json!(
            "Undefined this and one primitive string containing the letter a per parameter. After initialization install the same getter on RegExp.prototype at the witness property on each side. It throws a private token selected by the intrinsic unicode getter."
        )
    } else {
        json!(
            "Undefined this and one primitive string containing the letter a per parameter. After initialization install the same RegExp.prototype.exec override on each side. It requires the predicted single string argument and throws a private token selected by the intrinsic unicode getter."
        )
    };
    receipt["observable_equivalence"] = json!(
        "SameValue on the escaped exception relative to two caller-owned tokens. Each token index must match the corresponding sites[].unicode."
    );
    receipt["trusted_computing_base"] = json!([
        "TypeScript emission, Oxc binding analysis, Parity string prefix and module graph extraction",
        "QuickJS WebAssembly, Node isolation, Emscripten and pinned dispatch worker"
    ]);
    if let Err(reason) = confirm(method, trials, changes, &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report[method] = receipt;
}
