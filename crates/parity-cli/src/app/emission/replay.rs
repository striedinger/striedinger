pub(super) mod captures;
mod descriptors;
pub(super) mod dispatch;
pub(super) mod iterations;
pub(super) mod linked;
pub(super) mod namespaces;
pub(super) mod server;
use super::{BTreeMap, Json, Snapshot, json, probes, sha256};
use std::{path::Path, time::Instant};

static WORKER: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
    include_str!("replay.mts").replace(
        r#"import { context, hash, linkedBatch, renderer, renderPair } from "./realm.mjs";"#,
        include_str!("realm.mts"),
    )
});
pub(super) const ENGINE: &str = "105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232";
const MAX_TRIALS: usize = 64;
const MAX_BYTES: usize = 1024 * 1024;

struct Pair {
    change: usize,
    file: usize,
    entries: Vec<usize>,
}

fn sources<'a>(
    outputs: &'a [Snapshot; 2],
    key: &str,
    hashes: &Json,
    row: &Json,
) -> Result<Vec<&'a str>, String> {
    let mut sources = Vec::new();
    for (i, tree) in outputs.iter().enumerate() {
        let source = tree
            .files
            .get(key)
            .ok_or("Missing emitted module")?
            .source()?
            .text;
        if sha256(source.as_bytes()) != hashes[i] || *hashes != row["emitted_sha256"] {
            return Err("Stale emitted module".into());
        }
        sources.push(source);
    }
    Ok(sources)
}

pub(super) fn workspace() -> Result<&'static Path, String> {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(2)
        .ok_or_else(|| "Unknown workspace".into())
}

fn execute(work: &Json, receipt: &mut Json) -> Result<Json, String> {
    let input = serde_json::to_string(work).map_err(|e| e.to_string())?;
    execute_encoded(&input, receipt)
}

fn execute_encoded(input: &str, receipt: &mut Json) -> Result<Json, String> {
    if input.len() > MAX_BYTES {
        return Err("Replay byte limit exceeded".into());
    }
    let output = probes::run_node(&WORKER, input, receipt, Some(workspace()?))?;
    if output["wasm_sha256"] != ENGINE || !output["node"].is_string() {
        return Err("Replay engine mismatch".into());
    }
    Ok(output)
}

fn prepare(
    outputs: &[Snapshot; 2],
    changes: &[Json],
    probes: &Json,
) -> Result<(Json, Vec<Pair>), String> {
    let mut positions: BTreeMap<_, _> = changes
        .iter()
        .enumerate()
        .filter(|(_, r)| r["status"] == "UNSUPPORTED" && r["method"] == "selector")
        .map(|(i, r)| (r["runtime_path"].as_str().expect("runtime path"), i))
        .collect();
    let mut work = Vec::new();
    let mut pairs = Vec::new();
    let mut count = 0;
    for (file, group) in probes["files"]
        .as_array()
        .ok_or("Missing files")?
        .iter()
        .enumerate()
    {
        let mut entries = Vec::new();
        let mut trials = Vec::new();
        for (entry, row) in group["entries"]
            .as_array()
            .ok_or("Missing entries")?
            .iter()
            .enumerate()
        {
            if row["status"] != "NOT_EQUIVALENT" {
                continue;
            }
            let Some([witness]) = row["counterexamples"].as_array().map(Vec::as_slice) else {
                return Err("Missing witness".into());
            };
            if witness["original"] == witness["candidate"] || count >= MAX_TRIALS {
                return Err("Invalid witness or replay limit exceeded".into());
            }
            trials.push(json!({"name":row["name"],"witness":witness}));
            entries.push(entry);
            count += 1;
        }
        if entries.is_empty() {
            continue;
        }
        let key = group["runtime_path"].as_str().ok_or("Missing path")?;
        let change = positions.remove(key).ok_or("Missing unresolved change")?;
        let sources = sources(outputs, key, &group["emitted_sha256"], &changes[change])?;
        work.push(json!({"sources":sources,"trials":trials}));
        pairs.push(Pair {
            change,
            file,
            entries,
        });
    }
    if count == 0 || probes["different_exports"] != count {
        return Err("Missing export witnesses".into());
    }
    Ok((Json::Array(work), pairs))
}

fn validate(output: &Json, pairs: &[Pair], node: &Json) -> Result<(), String> {
    if !node.is_string() || output["node"] != *node {
        return Err("Replay compiler or engine mismatch".into());
    }
    let rows = output["results"]
        .as_array()
        .ok_or("Missing replay results")?;
    if rows.len() != pairs.len()
        || !rows.iter().zip(pairs).all(|(row, pair)| {
            row.as_array().is_some_and(|values| {
                values.len() == pair.entries.len() && values.iter().all(|v| v == true)
            })
        })
    {
        return Err("Incomplete replay or different observations".into());
    }
    Ok(())
}

fn confirm(
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    probes: &Json,
    receipt: &mut Json,
) -> Result<(), String> {
    let (input, pairs) = prepare(outputs, changes, probes)?;
    let output = execute(&input, receipt)?;
    validate(&output, &pairs, &probes["node"])?;
    receipt["node"] = output["node"].clone();
    receipt["status"] = json!("NOT_EQUIVALENT");
    receipt["confirmed_exports"] = probes["different_exports"].clone();
    receipt["witnesses_sha256"] = json!(sha256(
        &serde_json::to_vec(&probes["files"]).expect("probe files")
    ));
    for pair in pairs {
        let row = &mut changes[pair.change];
        row["method"] = json!("string_replay");
        row["status"] = json!("NOT_EQUIVALENT");
        row["replay"] = json!({"file":pair.file,"entries":pair.entries});
        row.as_object_mut().expect("change").remove("diagnostic");
    }
    Ok(())
}

fn record_witnesses(
    method: &str,
    witnesses: Vec<(usize, Json)>,
    changes: &mut [Json],
    receipt: &mut Json,
    output: &Json,
) -> Result<(), String> {
    if witnesses.is_empty() {
        return Err("No confirmed pair of distinct observations".into());
    }
    for (index, replay) in witnesses {
        let row = &mut changes[index];
        row["method"] = json!(method);
        row["status"] = json!("NOT_EQUIVALENT");
        row["replay"] = replay;
        row.as_object_mut().expect("change").remove("diagnostic");
    }
    let rows: Vec<_> = changes
        .iter()
        .filter(|row| row["method"] == method)
        .collect();
    receipt["confirmed_exports"] = json!(rows.len());
    receipt["witnesses_sha256"] = json!(sha256(&serde_json::to_vec(&rows).expect("JSON rows")));
    receipt["status"] = json!("NOT_EQUIVALENT");
    receipt["node"] = output["node"].clone();
    Ok(())
}

fn receipt(version: &str) -> Json {
    json!({
        "schema_version":version,"status":"INCONCLUSIVE",
        "engine":"QuickJS 2025-09-13 f1139494 via quickjs-emscripten 0.32.0",
        "wasm_sha256":ENGINE,"worker_sha256":sha256(WORKER.as_bytes()),
        "resource_budget":{"trials":MAX_TRIALS,"batch_bytes":MAX_BYTES,"seconds":5,"cpu_seconds":4,"address_space_mib":4096,"heap_mib":64,"guest_heap_mib":8,"guest_stack_kib":256,"interrupts_per_side":128}
    })
}

pub(super) fn run(outputs: &[Snapshot; 2], changes: &mut [Json], report: &mut Json) {
    if report["semantic_model"] != "isolated-esm-runtime-v3" {
        return;
    }
    descriptors::run(outputs, changes, report);
    if report["string_probes"]["status"] != "NOT_EQUIVALENT" {
        return;
    }
    let start = Instant::now();
    let mut receipt = receipt("parity.string-replay.v2");
    receipt["scope"] = json!(
        "One direct call per witness on each raw emitted module, fresh isolated ESM, standard intrinsics. Caller reachability unknown."
    );
    receipt["observable_equivalence"] = json!(
        "SameValue on synchronous primitive returns. Each side must reproduce its own distinct V8 interpreter prediction."
    );
    receipt["input_domain"] = json!(
        "One primitive string or frozen null-prototype string record as indexed in string_probes."
    );
    receipt["trusted_computing_base"] = json!([
        "string_probes input generation and IR interpreter",
        "Node WebAssembly isolation, QuickJS, Emscripten and the pinned worker"
    ]);
    if let Err(reason) = confirm(outputs, changes, &report["string_probes"], &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    report["string_replay"] = receipt;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guest_replay_requires_exact_primitive_results_and_fresh_realms() {
        let subject = "export function f(text){globalThis.touched=true;return text}";
        let cases = [
            "export function f(){return typeof process + typeof require + typeof fetch + typeof touched}",
            "export function f(){return 'wrong'}",
            "export function f(){throw new Error()}",
            "export function f(){return {valueOf(){return 1}}}",
            "export function f(){for(;;) {}}",
            "import 'node:fs'; export function f(){return 'undefinedundefinedundefinedundefined'}",
        ];
        let text = "a\0\"; throw Error();";
        let argument = json!({"kind":"string","payload":text});
        let work = cases.map(|other| {
            json!({"sources":[subject,other],"trials":[{
                "name":"f","witness":{"inputs":[argument],"original":argument,
                "candidate":{"kind":"string","payload":"undefinedundefinedundefinedundefined"}}
            }]})
        });
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .ancestors()
            .nth(2)
            .unwrap();
        let output = probes::run_node(
            &WORKER,
            &json!(work).to_string(),
            &mut Json::Null,
            Some(root),
        )
        .unwrap();
        assert_eq!(
            output["results"],
            json!([[true], [false], [false], [false], [false], [false]])
        );
    }

    #[test]
    fn partial_or_mismatched_results_cannot_settle_a_batch() {
        let pairs = [Pair {
            change: 0,
            file: 1,
            entries: vec![2, 3],
        }];
        let node = json!("test");
        let mut output = json!({"wasm_sha256":ENGINE,"node":node,"results":[[true,true]]});
        validate(&output, &pairs, &node).unwrap();
        assert!(validate(&output, &pairs, &json!("other")).is_err());
        for results in [
            json!([[true, false]]),
            json!([[true]]),
            json!([[true, true], []]),
            json!([[1, 1]]),
        ] {
            output["results"] = results;
            assert!(validate(&output, &pairs, &node).is_err());
        }
    }
}
