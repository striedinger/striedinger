use super::{File, Json, Snapshot, identity, json, sha256};
use crate::jsx;
use parity_core::{Replacement, lower_changes};
use std::{collections::BTreeSet, time::Instant};

fn snapshots(args: &[String]) -> Result<(Json, [Snapshot; 2]), String> {
    match args {
        [flag, revision, rest @ ..] if flag == "--against" => {
            let root = match rest {
                [] => ".",
                [option, path] if option == "--root" && !path.is_empty() && !path.starts_with("--") => path,
                _ => return Err("expected --against REV [--root directory]".into()),
            };
            let (commit, left) = Snapshot::revision(root, revision)?;
            Ok((json!({"kind":"git","commit":commit,"root":root,"candidate":"working tree including non-ignored untracked files"}),[left, Snapshot::worktree(root)?]))
        }
        [a,b] if !a.starts_with("--") && !b.starts_with("--") =>
            Ok((json!({"kind":"directories","roots":[a,b]}),[Snapshot::directory(a)?, Snapshot::directory(b)?])),
        _ => Err("expected parity changes BEFORE AFTER or parity changes --against REV [--root directory]".into()),
    }
}

fn obligation(change: Replacement) -> Json {
    let mut result = json!({"kind":change.kind,"name":change.name,"parameters":change.parameters,"counterexamples":[],"status":"INCONCLUSIVE"});
    match change.comparison {
        Ok(comparison) => {
            result["query_sha256"] = json!(sha256(comparison.query().as_bytes()));
            result["ir"] = json!(comparison);
            if let Err(reason) = jsx::solve(&comparison, &mut result) {
                result["diagnostic"] = json!(reason);
            }
            if let Some(witness) = result["counterexamples"].get_mut(0) {
                let args: Vec<_> = change
                    .parameters
                    .iter()
                    .map(|name| {
                        witness["props"]
                            .get(name)
                            .cloned()
                            .unwrap_or_else(|| json!({"kind":"undefined"}))
                    })
                    .collect();
                *witness = json!({"inputs":args,"original":witness["original"],"candidate":witness["candidate"],"replay":"Node on validated selector IR. Caller reachability unknown."});
            }
        }
        Err(reason) => {
            result["status"] = json!("UNSUPPORTED");
            result["diagnostic"] = json!(reason);
        }
    }
    result
}

fn status(entries: &[Json]) -> &'static str {
    for outcome in ["TIMEOUT", "INCONCLUSIVE", "UNSUPPORTED", "NOT_EQUIVALENT"] {
        if entries.iter().any(|entry| entry["status"] == outcome) {
            return outcome;
        }
    }
    if !entries.is_empty()
        && entries
            .iter()
            .all(|entry| entry["status"] == "SOLVER_VERIFIED")
    {
        "SOLVER_VERIFIED"
    } else {
        "INCONCLUSIVE"
    }
}

struct Budget {
    remaining: usize,
    start: Instant,
}

fn check(files: [Option<&File>; 2], budget: &mut Budget) -> Result<Json, String> {
    let [Some(left), Some(right)] = files else {
        return Err("file added or removed".into());
    };
    if left.path != right.path {
        return Err("file renamed or extension changed".into());
    }
    let [a, b] = [left, right].map(|file| {
        file.declaration_source()
            .ok_or("expected UTF-8 module of at most 64 KiB")
    });
    if budget.start.elapsed().as_secs() >= 120 {
        return Ok(json!({"status":"TIMEOUT","diagnostic":"scheduling deadline exceeded"}));
    }
    let changes = lower_changes(&left.path, [a?.text, b?.text])?;
    budget.remaining = budget
        .remaining
        .checked_sub(changes.len())
        .ok_or("replacement budget exceeded")?;
    let mut entries = Vec::new();
    for change in changes {
        if budget.start.elapsed().as_secs() >= 120 {
            return Ok(
                json!({"status":"TIMEOUT","diagnostic":"scheduling deadline exceeded","obligations":entries}),
            );
        }
        entries.push(obligation(change));
    }
    Ok(json!({"status":status(&entries),"obligations":entries}))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    let mut budget = Budget {
        remaining: 256,
        start: Instant::now(),
    };
    *report = json!({
        "schema_version":"parity.changes.v1","semantic_model":"selector-js-v1","status":"UNSUPPORTED",
        "scope":"Universal replacement of every changed function body or JSX site in a fixed source context. A failed substitution need not be reachable in this application.",
        "observable_equivalence":"SameValue for returns and JSX values, ToBoolean for JSX conditions, termination and absence of effects",
        "input_domain":"All JavaScript argument lists or arbitrary current parameter bindings at JSX sites, independent of TypeScript annotations",
        "assumptions":[
            "Strict ECMAScript modules after type erasure. Valid builds preserve the modeled semantics and unchanged context.",
            "Stable snapshots. Same environment, dependencies, external inputs and files outside the manifest. Only paths and file bytes compared.",
            "No observation of source text, locations, stack, timing, resource use or NaN payloads. No source-sensitive transforms or instrumentation."
        ],
        "trusted_computing_base":["Git and filesystem snapshot","SHA-256 collision resistance","Oxc 0.161.0 parser and syntax checker","Parity body pairing, lowering and finite abstraction","Z3 for UNSAT","Node for counterexample replay on IR"],
        "parity":env!("CARGO_PKG_VERSION"),
        "resource_budget":{"replacements":256,"scheduling_seconds":120,"solver_ms":5000,"solver_memory_mb":512,"solver_rlimit":10_000_000,"syntax_units":4096,"source_bytes":65536,"parameters":8},
        "changes":[]
    });
    let args = match args {
        [rest @ .., option, format] if option == "--format" && format == "json" => rest,
        _ => args,
    };
    let (origin, trees) = snapshots(args)?;
    let keys: BTreeSet<_> = trees.iter().flat_map(|tree| tree.files.keys()).collect();
    let mut changes = Vec::new();
    for key in &keys {
        let files = trees.each_ref().map(|tree| tree.files.get(*key));
        let paths = files.map(|file| file.map(|f| &f.path));
        let hashes = files.map(|file| file.map(|f| &f.digest));
        if paths[0] == paths[1] && hashes[0] == hashes[1] {
            continue;
        }
        let mut entry = check(files, &mut budget)
            .unwrap_or_else(|reason| json!({"status":"UNSUPPORTED","diagnostic":reason}));
        entry["paths"] = json!(paths);
        entry["sha256"] = json!(hashes);
        changes.push(entry);
    }
    let count = |s: &str| changes.iter().filter(|c| c["status"] == s).count();
    let verified = count("SOLVER_VERIFIED");
    let different = count("NOT_EQUIVALENT");
    if changes
        .iter()
        .filter_map(|c| c["obligations"].as_array())
        .flatten()
        .any(|entry| entry["kind"] != "function")
    {
        report["semantic_model"] = json!("selector-jsx-v1");
        report["assumptions"].as_array_mut().expect("assumption list").push(json!("JSX lowering preserves the surrounding code and evaluation order. JSX inputs denote bindings at the expression, not component calls."));
    }
    report["origin"] = origin;
    report["snapshot_sha256"] = json!(trees.each_ref().map(identity));
    report["coverage"] = json!({"files":keys.len(),"unchanged":keys.len()-changes.len(),"changed":changes.len(),"verified":verified,"different":different,"unresolved":changes.len()-verified-different});
    report["status"] = json!(status(&changes));
    if changes.is_empty() {
        report["diagnostic"] = json!("no changed function bodies to verify");
    }
    report["changes"] = Json::Array(changes);
    Ok(())
}
