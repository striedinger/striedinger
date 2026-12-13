use super::{BTreeMap, Json, Snapshot, identity, json, sha256};
use parity_core::{ECMA262_REVISION, binding_identity, call_group_identity, comment_identity};

pub(super) fn configure(report: &mut Json) {
    report["schema_version"] = json!("parity.runtime.v1");
    report["semantic_model"] = json!("isolated-esm-runtime-v3");
    report["specification_revision"] = json!(ECMA262_REVISION);
    report["observable_equivalence"] = json!(
        "Identical emitted bytes or identical strict module syntax after optional trailing object binding commas, standalone comment lines or grouping of direct calls in paired value positions, plus any universal replacements in selector_evidence."
    );
    report["input_domain"] = json!(
        "All runtime inputs for structural identity. Additional assumptions for selector replacements are in selector_evidence."
    );
    report["assumptions"].as_array_mut().expect("assumptions").push(json!("No observation of emitted source text, including Function.prototype.toString, locations, stack, timing, resources, instrumentation or source-sensitive transforms."));
    report["trusted_computing_base"]
        .as_array_mut()
        .expect("trusted components")
        .push(json!(
            "Oxc object binding, comment and call spans, AST comparison and Parity punctuation, call position and standalone line checks"
        ));
}

pub(super) fn normalize(
    inputs: &[Snapshot; 2],
    outputs: &mut [Snapshot; 2],
    report: &mut Json,
) -> BTreeMap<String, Json> {
    let mut evidence = BTreeMap::new();
    let [before, after] = outputs;
    for (key, left) in &mut before.files {
        if inputs[0].files.get(key).map(|file| &file.path)
            != inputs[1].files.get(key).map(|file| &file.path)
        {
            continue;
        }
        let Some(right) = after.files.get_mut(key) else {
            continue;
        };
        let (Ok((_, a)), Ok((_, b))) = (&mut left.source, &mut right.source) else {
            continue;
        };
        let (canonical, mut row) = if let Ok(Some(binding)) = binding_identity([a, b]) {
            (
                binding.canonical,
                json!({"method":"binding_identity","comma_bytes":binding.comma_bytes}),
            )
        } else if let Ok(Some(comments)) = comment_identity([a, b]) {
            (
                comments.canonical,
                json!({"method":"comment_identity","removed_lines":comments.removed_lines}),
            )
        } else if let Ok(Some(calls)) = call_group_identity([a, b]) {
            (
                calls.canonical,
                json!({"method":"call_group_identity","group_bytes":calls.group_bytes}),
            )
        } else {
            continue;
        };
        let common = sha256(canonical.as_bytes());
        row["status"] = json!("PROVEN_EQUIVALENT");
        row["canonical_sha256"] = json!(common);
        row["emitted_sha256"] = json!([left.digest, right.digest]);
        evidence.insert(key.clone(), row);
        a.clone_from(&canonical);
        *b = canonical;
        left.digest.clone_from(&common);
        right.digest = common;
    }
    report["comparison_snapshot_sha256"] = json!(outputs.each_ref().map(identity));
    evidence
}
