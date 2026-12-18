use super::{Json, Snapshot, changes::exports::Replay, json, probes, replay, sha256};

const WORKER: &str = concat!(
    include_str!("realm.mts"),
    "\n",
    include_str!("boundary.js.fixture")
);

fn confirm(
    report: &mut Json,
    path: &str,
    sources: [&str; 2],
    change: &parity_core::AsyncExport,
) -> Result<(), String> {
    let model = Replay::default().check(change);
    if model["status"] != "NOT_EQUIVALENT" {
        report["status"] = model["status"].clone();
        return Err("Node export replay failed".into());
    }
    let row = &model["obligations"][0];
    let trial = &row["counterexamples"][0];
    let read = &row["export"]["null_read"];
    let receiver = if read["parameter"].is_null() {
        read["receiver"].as_str().unwrap_or("")
    } else {
        ""
    };
    let argc = if read.is_null() {
        json!(-1)
    } else {
        json!(change.parameters.len())
    };
    let input =
        json!({"sources": sources, "name": change.name, "argc": argc, "receiver": receiver});
    let output = probes::run_node(
        WORKER,
        &input.to_string(),
        report,
        Some(replay::workspace()?),
    )?;
    if output["wasm_sha256"] != replay::ENGINE
        || output["node"] != row["node"]
        || output["sides"] != json!([trial["original"], trial["candidate"]])
    {
        return Err("QuickJS did not confirm both emitted export observations".into());
    }
    report["counterexample"] = json!({
        "kind":"async_export", "entry":path, "export":change.name, "declaration":change,
        "emitted_sha256":sources.map(|s|sha256(s.as_bytes())),
        "inputs":trial["inputs"],"original":trial["original"],"candidate":trial["candidate"],
        "node":row["node"],"model_sha256":row["interpreter_sha256"],
        "worker_sha256":sha256(WORKER.as_bytes()),"wasm_sha256":replay::ENGINE,
        "scope":"Fresh independent strict ESM entries with only function declarations. Reflect.construct(Object, [], exportValue) tests constructibility without invoking the export. Only for null_read, also call with null arguments and, for a free receiver, that global set to null. No production caller reachability claim."
    });
    Ok(())
}

pub(super) fn witness(report: &mut Json, outputs: &[Snapshot; 2]) -> Result<bool, String> {
    for (path, left) in &outputs[0].files {
        let Some(right) = outputs[1].files.get(path) else {
            continue;
        };
        if !eligible(report, path, left, right) {
            continue;
        }
        let sources = [left.source()?.text, right.source()?.text];
        if let Ok(Some(change)) = parity_core::async_export(sources) {
            confirm(report, path, sources, &change)?;
            return Ok(true);
        }
    }
    Ok(false)
}

pub(super) fn eligible(report: &Json, path: &str, left: &super::File, right: &super::File) -> bool {
    left.digest != right.digest
        && left.path == right.path
        && (0..2).all(|i: usize| {
            let entry = &report["graph"]["trees"][i][path];
            entry["barriers"].as_array().is_some_and(Vec::is_empty)
                && entry["requests"].as_array().is_some_and(Vec::is_empty)
        })
}
