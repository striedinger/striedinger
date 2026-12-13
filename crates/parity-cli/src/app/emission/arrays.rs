use super::{BTreeMap, Json, Snapshot, json, sha256};
use parity_core::{ArrayPatterns, compose_array_callbacks};
use std::time::Instant;

const ASSUMPTION: &str = "At each changed array callback site on either side, every reached dispatch invokes the named standard Array.prototype intrinsic directly. Recorded relative imports resolve to the specified strict ESM providers. No observation of caller frames, allocation, garbage collection or weak reachability.";
const MODULES: usize = 256;
const SECONDS: u64 = 5;

pub(super) fn configure(report: &mut Json) {
    let model = report["semantic_model"].as_str().expect("runtime profile");
    report["semantic_model"] = json!(format!("{model}+array-callbacks-v2"));
    report["assume_array_intrinsics"] = json!(true);
    report["assumptions"]
        .as_array_mut()
        .expect("assumptions")
        .push(json!(ASSUMPTION));
    let scope = report["observable_equivalence"]
        .as_str()
        .expect("runtime scope");
    report["observable_equivalence"] = json!(format!(
        "{scope} Also permits unary callback forwarding at recorded intrinsic dispatches, including checked layout and binding punctuation changes."
    ));
    report["input_domain"] = json!(
        "All inputs satisfying the recorded runtime assumptions, including array dispatch and import resolution. See selector_evidence for further restrictions."
    );
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Oxc syntax, references and writes, Parity unary callback and intermediate layout checks, ESM linking and Array intrinsic semantics"));
    report["array_callback_rule"] = json!({"theorem":"Parity.ArrayCallbacks.forwarding","sha256":sha256(crate::proof::ARRAY_CALLBACKS.as_bytes()),"checked_during_emission":false});
}

fn possible(a: &str, b: &str) -> bool {
    let Some(change) = a.bytes().zip(b.bytes()).position(|(x, y)| x != y) else {
        return false;
    };
    [a, b].iter().any(|s| {
        (change.saturating_sub(8)..=change)
            .any(|start| s.as_bytes()[start..].starts_with(b"function"))
    }) || wrappers(a).ne(wrappers(b))
}

fn wrappers(source: &str) -> impl Iterator<Item = &str> {
    const METHODS: [&str; 9] = [
        ".map",
        ".filter",
        ".some",
        ".every",
        ".find",
        ".findIndex",
        ".findLast",
        ".findLastIndex",
        ".flatMap",
    ];
    source
        .match_indices("(function")
        .filter_map(|(at, keyword)| {
            let next = source.as_bytes().get(at + keyword.len())?;
            if !next.is_ascii_whitespace() && *next != b'(' {
                return None;
            }
            let prefix = source.get(..at)?;
            METHODS.into_iter().find(|name| prefix.ends_with(name))
        })
}

pub(super) fn scan(
    inputs: &[Snapshot; 2],
    outputs: &[Snapshot; 2],
    apply: bool,
    patterns: ArrayPatterns,
    report: &mut Json,
) -> BTreeMap<String, Json> {
    let start = Instant::now();
    let mut matches = BTreeMap::new();
    let mut modules = None;
    let mut obligations = Vec::new();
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
        if !possible(a.text, b.text) {
            continue;
        }
        if scanned == MODULES || start.elapsed().as_secs() >= SECONDS {
            truncated = true;
            break;
        }
        scanned += 1;
        let files = modules
            .get_or_insert_with(|| outputs.each_ref().map(|tree| tree.module_files().collect()));
        match compose_array_callbacks(path, files.each_ref(), patterns) {
            Ok(Some(result)) => {
                let mut row = json!({"array_callbacks":result.callbacks});
                if let Some(steps) = result.composition {
                    row["composition"] = json!(steps);
                }
                if apply {
                    row["method"] = json!("array_callback_equivalence");
                    matches.insert(path.clone(), row);
                } else {
                    row["runtime_path"] = json!(path);
                    row["emitted_sha256"] = json!([left.digest, right.digest]);
                    row["required_assumption"] = json!(ASSUMPTION);
                    obligations.push(row);
                }
            }
            Ok(None) => {}
            Err(_) => skipped += 1,
        }
    }
    if scanned > 0 {
        report["array_callback_scan"] = json!({
            "scanned":scanned, "skipped":skipped, "truncated":truncated,
            "duration_ms":start.elapsed().as_secs_f64()*1000.0,
            "resource_budget":{
                "modules":MODULES, "sites_per_module":32,
                "scheduling_seconds":SECONDS, "syntax_units":8192
            },
            "obligations":obligations
        });
    }
    matches
}
