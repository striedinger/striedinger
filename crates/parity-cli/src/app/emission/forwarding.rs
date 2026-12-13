use super::{BTreeMap, Json, Snapshot, json, sha256};
use parity_core::array_forward;
use std::time::Instant;

const CONTRACT: &str = "Recorded local imports use the exact emitted strict ESM providers in the caller's realm and global environment. The added or removed dependency on an inert synchronous leaf loads and links successfully with no observable loader activity or change to other evaluation or scheduling. No observation of module graphs, call frames, allocation or weak reachability.";

pub(super) fn configure(report: &mut Json) {
    let profile = report["semantic_model"].as_str().expect("runtime model");
    report["semantic_model"] = json!(format!("{profile}+local-esm-v1"));
    report["assume_local_esm"] = json!(true);
    report["assumptions"]
        .as_array_mut()
        .expect("assumptions")
        .push(json!(CONTRACT));
    let observation = report["observable_equivalence"]
        .as_str()
        .expect("runtime observation");
    report["observable_equivalence"] = json!(format!(
        "{observation} Also permits forwarding a global Array.isArray call on a stable parameter through a verified local function. The provider's own edits are assessed separately."
    ));
    report["trusted_computing_base"].as_array_mut().expect("trust").push(json!("Oxc parameter and import resolution, Parity ESM provider and call pairing, strict binding and evaluation order model"));
    report["array_forward_rule"] = json!({"model":"array-forward-v1","theorem":"Parity.ArrayForward.forwarding","sha256":sha256(crate::proof::ARRAY_FORWARD.as_bytes()),"checked_during_emission":false});
}

pub(super) fn scan(
    inputs: &[Snapshot; 2],
    outputs: &[Snapshot; 2],
    report: &mut Json,
) -> BTreeMap<String, Json> {
    let start = Instant::now();
    let mut modules = None;
    let mut rows = BTreeMap::new();
    let (mut scanned, mut skipped, mut truncated) = (0, 0, false);
    for (path, left) in &outputs[0].files {
        let Some(right) = outputs[1].files.get(path) else {
            continue;
        };
        if left.digest == right.digest
            || inputs[0].files.get(path).map(|f| &f.path)
                != inputs[1].files.get(path).map(|f| &f.path)
        {
            continue;
        }
        let (Ok(a), Ok(b)) = (left.source(), right.source()) else {
            continue;
        };
        if !(a.text.contains("Array.isArray") && b.text.contains("import")
            || b.text.contains("Array.isArray") && a.text.contains("import"))
        {
            continue;
        }
        if scanned >= 256 || start.elapsed().as_secs() >= 5 {
            truncated = true;
            break;
        }
        scanned += 1;
        let files = modules
            .get_or_insert_with(|| outputs.each_ref().map(|tree| tree.module_files().collect()));
        match array_forward(path, files.each_ref()) {
            Ok(Some(evidence)) => {
                rows.insert(
                    path.clone(),
                    json!({"method":"array_forward_equivalence","array_forward":evidence}),
                );
            }
            Ok(None) => (),
            Err(_) => skipped += 1,
        }
    }
    report["array_forward_scan"] = json!({"scanned":scanned,"skipped":skipped,"truncated":truncated,"duration_ms":start.elapsed().as_secs_f64()*1000.0,
        "resource_budget":{"modules":256,"sites_per_module":32,"scheduling_seconds":5,"syntax_units":8192}});
    rows
}
