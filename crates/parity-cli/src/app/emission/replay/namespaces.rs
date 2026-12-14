use super::{BTreeMap, Instant, Json, Snapshot, execute, json, receipt, sha256, sources};
use parity_core::{NamespaceIndex, NamespacePair};

const LIMIT: usize = 16;

struct Trial {
    index: usize,
    input: Json,
    witness: Json,
}

fn trial(
    pair: &NamespacePair<'_>,
    index: usize,
    change: &Json,
    outputs: &[Snapshot; 2],
    identities: &BTreeMap<String, Json>,
) -> Option<Trial> {
    let roots = sources(outputs, pair.path, &change["emitted_sha256"], change).ok()?;
    let mut sides = Vec::new();
    let mut dependencies = Vec::new();
    for (root, imports) in roots.iter().zip(&pair.imports) {
        let mut modules = Vec::new();
        let mut bindings = Vec::new();
        for (id, target) in imports {
            if identities.contains_key(target) {
                return None;
            }
            let a = outputs[0].files.get(target)?;
            let b = outputs[1].files.get(target)?;
            let text = a.source().ok()?.text;
            if a.digest != b.digest
                || text != b.source().ok()?.text
                || sha256(text.as_bytes()) != a.digest
            {
                return None;
            }
            modules.push(json!({"id":id,"source":text}));
            bindings.push(json!({"id":id,"path":target,"sha256":a.digest}));
        }
        modules.push(json!({"id":pair.path,"source":root}));
        sides.push(modules);
        dependencies.push(bindings);
    }
    Some(Trial {
        index,
        input: json!({"path":pair.path,"sides":sides}),
        witness: json!({"original":pair.original,"candidate":pair.candidate,"dependencies":dependencies}),
    })
}

fn confirm(trials: Vec<Trial>, changes: &mut [Json], receipt: &mut Json) -> Result<(), String> {
    if trials.len() > LIMIT {
        return Err("Namespace pair limit exceeded".into());
    }
    let input: Vec<_> = trials.iter().map(|t| &t.input).collect();
    let output = execute(&json!({"namespaces":input}), receipt)?;
    let rows = output["results"]
        .as_array()
        .ok_or("Missing namespace observations")?;
    if rows.len() != trials.len()
        || !rows.iter().zip(&trials).all(|(result, trial)| {
            let expected = &trial.witness;
            *result == json!([expected["original"], expected["candidate"]])
                && expected["original"] != expected["candidate"]
        })
    {
        return Err("Incomplete or mismatched module namespace replay".into());
    }
    receipt["node"] = output["node"].clone();
    receipt["status"] = json!("NOT_EQUIVALENT");
    receipt["confirmed_modules"] = json!(trials.len());
    let mut witnesses = Vec::new();
    for t in trials {
        let row = &mut changes[t.index];
        row["method"] = json!("namespace_replay");
        row["status"] = json!("NOT_EQUIVALENT");
        row["replay"] = t.witness;
        row.as_object_mut().expect("change").remove("diagnostic");
        witnesses.push(row.clone());
    }
    receipt["witnesses_sha256"] = json!(sha256(Json::Array(witnesses).to_string().as_bytes()));
    Ok(())
}

pub(in crate::app::emission) fn run(
    [left, right]: &[NamespaceIndex; 2],
    outputs: &[Snapshot; 2],
    identities: &BTreeMap<String, Json>,
    changes: &mut [Json],
    report: &mut Json,
) {
    let start = Instant::now();
    let trials: Vec<_> = left
        .differences(right)
        .filter_map(|pair| {
            let index = changes
                .binary_search_by_key(&pair.path, |r| {
                    r["runtime_path"].as_str().expect("runtime path")
                })
                .ok()?;
            let row = &changes[index];
            if row["method"] != "selector" || row["status"] != "UNSUPPORTED" {
                return None;
            }
            trial(&pair, index, row, outputs, identities)
        })
        .take(LIMIT + 1)
        .collect();
    if trials.is_empty() {
        return;
    }
    let mut receipt = receipt("parity.namespace-replay.v1");
    receipt["scope"] = json!(
        "Static namespace import of one raw emitted ESM file. Only identical direct local leaf dependencies. No function calls, caller reachability or application claim."
    );
    receipt["input_domain"] = json!(
        "Fresh standard realm per side. Synchronous initialization restricted to inert declarations."
    );
    receipt["observable_equivalence"] = json!(
        "Object.keys of the module namespace after successful linking and evaluation. Both ordered arrays must match the distinct Oxc export sets."
    );
    receipt["trusted_computing_base"] = json!([
        "Oxc emitted declarations, Parity relative resolution and dependency hashes",
        "Node WebAssembly isolation, QuickJS module linking, Emscripten and the pinned worker"
    ]);
    receipt["limits"] = json!({"pairs":LIMIT,"imports_per_side":8,"exports_per_side":32});
    if let Err(reason) = confirm(trials, changes, &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    report["namespace_replay"] = receipt;
}
