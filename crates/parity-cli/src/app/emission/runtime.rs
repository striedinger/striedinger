use super::{BTreeMap, Json, Snapshot, identity, json, sha256};
use parity_core::{
    ECMA262_REVISION, binding_identity, call_group_identity, callback_equivalence,
    comment_identity, regexp_intrinsic_equivalence, string_intrinsic_equivalence,
};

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

fn assume_regexp(report: &mut Json) {
    report["semantic_model"] = json!("isolated-esm-regexp-v1");
    report["assume_regexp_intrinsics"] = json!(true);
    report["assumptions"].as_array_mut().expect("assumptions").push(json!("Standard RegExp.prototype.test and RegExp.prototype.exec data properties remain unmodified throughout evaluation, including argument evaluation and coercion. No observation of legacy RegExp statics."));
    report["observable_equivalence"] = json!(
        "Runtime syntax identity, equal direct RegExp test and exec behavior including captures, UTF-16 offsets, argument effects and abrupt completion, and universal replacements under selector_evidence."
    );
    report["input_domain"] = json!(
        "All JavaScript inputs for structural and RegExp comparisons under the recorded assumptions. See selector_evidence for further restrictions."
    );
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Oxc regex AST and Parity nonempty BMP pattern checks, receiver pairing and Unicode matching argument"));
    report["resource_budget"]["regexp_sites_per_module"] = json!(128);
    report["resource_budget"]["regexp_pattern_bytes"] = json!(512);
}

#[derive(Default, Clone, Copy)]
pub(super) struct Policy {
    pub regexp: bool,
    strings: bool,
    pub global_undefined: bool,
}

pub(super) fn policy<'a>(
    report: &mut Json,
    mut args: &'a [String],
) -> Result<(Policy, &'a [String]), String> {
    let mut selected = Policy::default();
    while let [flag, rest @ ..] = args {
        let field = match flag.as_str() {
            "--assume-string-intrinsics" => &mut selected.strings,
            "--assume-regexp-intrinsics" => &mut selected.regexp,
            "--assume-global-undefined" => &mut selected.global_undefined,
            _ => break,
        };
        if *field {
            return Err(format!("duplicate runtime assumption {flag}"));
        }
        *field = true;
        args = rest;
    }
    selected.regexp |= selected.strings;
    if selected.regexp {
        assume_regexp(report);
    }
    if selected.strings {
        report["semantic_model"] = json!("isolated-esm-string-v1");
        report["assume_string_intrinsics"] = json!(true);
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("At every changed string call the receiver is a primitive string. Standard String and RegExp intrinsics, prototypes, symbol methods, flag accessors, constructor and species remain unmodified throughout execution, including coercions and callbacks."));
        report["input_domain"] = json!(
            "Primitive strings at changed string calls. Other inputs subject to the recorded assumptions and selector_evidence."
        );
        report["observable_equivalence"] = json!(
            "Runtime syntax identity, equal direct RegExp test and exec behavior and string match, split, replace and replaceAll results, UTF-16 offsets, captures, callback effects and abrupt completion. Further replacements under selector_evidence."
        );
        report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Parity string call pairing, binding comma composition, repeated match and substitution semantics"));
    }
    if selected.global_undefined {
        report["semantic_model"] = json!(if selected.strings {
            "isolated-esm-string-callback-v1"
        } else if selected.regexp {
            "isolated-esm-regexp-callback-v1"
        } else {
            "isolated-esm-callback-v1"
        });
        report["assume_global_undefined"] = json!(true);
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("Every unbound undefined reference resolves without observable effects or exceptions to the standard undefined value throughout execution."));
        report["observable_equivalence"] = json!(format!(
            "{} Also permits one ordinary callback tail edit in otherwise identical emitted code after validated object binding comma removal.",
            report["observable_equivalence"]
                .as_str()
                .expect("runtime scope")
        ));
        if !selected.strings {
            report["input_domain"] = json!(
                "All JavaScript inputs for runtime rules under the recorded assumptions. See selector_evidence for further restrictions."
            );
        }
        report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Oxc ordinary function boundaries and bindings, Parity callback completion and surrounding byte checks"));
    }
    Ok((selected, args))
}

pub(super) fn normalize(
    inputs: &[Snapshot; 2],
    outputs: &mut [Snapshot; 2],
    report: &mut Json,
    policy: Policy,
) -> BTreeMap<String, Json> {
    let mut evidence = BTreeMap::new();
    let regex = if policy.strings {
        string_intrinsic_equivalence
    } else {
        regexp_intrinsic_equivalence
    };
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
        } else if policy.regexp
            && let Ok(Some(matched)) = regex([a, b])
        {
            let mut proof = json!({"method":"regexp_equivalence","regexp_sites":matched.sites});
            if let Some(commas) = matched.binding_commas {
                proof["comma_bytes"] = json!(commas);
            }
            (matched.canonical, proof)
        } else if policy.global_undefined
            && let Ok(Some(replacement)) = callback_equivalence([a, b])
        {
            (
                a.clone(),
                json!({"method":"callback_equivalence","callback":replacement}),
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
