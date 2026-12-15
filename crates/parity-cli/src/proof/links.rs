use super::{Json, audit, json, pinned_lean, read_bounded, run_lean, sha256, write_new};
use std::time::Instant;

pub(super) const LIMIT: usize = 262_144;
type Obligation = fn(&str, &[Json]) -> Result<(String, String), String>;

pub(super) struct Spec {
    pub name: &'static str,
    pub namespace: &'static str,
    pub sections: &'static [&'static str],
    pub section: &'static str,
    pub max_matches: usize,
    pub obligation: Obligation,
}

fn bind(spec: &Spec, args: &[String], report: &mut Json, field: &str) -> Result<(), String> {
    let started = Instant::now();
    let mut runtime = Json::Null;
    let options: Vec<_> = std::iter::once("--runtime".to_owned())
        .chain(args.iter().cloned())
        .collect();
    crate::app::emission::compare(&options, &mut runtime, None)?;
    report["application_status"] = runtime["status"].take();
    report["origin"] = runtime["origin"].take();
    if runtime[spec.section].is_null() {
        report["status"] = json!("UNSUPPORTED");
        return Err(format!("no supported {} links", spec.name));
    }
    for &key in spec.sections {
        if runtime[key]["analysis"]["truncated"] != false {
            return Err(format!("incomplete {key} scan"));
        }
    }
    if runtime[spec.section]["analysis"][field]
        .as_array()
        .is_some_and(Vec::is_empty)
    {
        report["status"] = json!("UNSUPPORTED");
        return Err(format!("no supported {} links", spec.name));
    }
    let mut binding = json!({});
    report["scan_ms"] = runtime[spec.sections[0]]
        .as_object_mut()
        .expect("analysis report")
        .remove("duration_ms")
        .unwrap_or_else(|| json!(started.elapsed().as_secs_f64() * 1000.));
    for key in [
        "parity",
        "compiler",
        "semantic_model",
        "specification_revision",
        "snapshot_sha256",
        "emitted_snapshot_sha256",
        "assumptions",
    ]
    .into_iter()
    .chain(spec.sections.iter().copied())
    {
        binding[key] = runtime[key].take();
    }
    report["binding_sha256"] = json!(sha256(binding.to_string().as_bytes()));
    report["binding"] = binding;
    Ok(())
}

pub(super) fn run(spec: &Spec, args: &[String], report: &mut Json) -> Result<(), String> {
    run_list(spec, args, report, "matches")
}

pub(super) fn run_list(
    spec: &Spec,
    args: &[String],
    report: &mut Json,
    field: &str,
) -> Result<(), String> {
    run_checked(spec, args, report, field, |_| Ok(()))
}

pub(super) fn run_checked(
    spec: &Spec,
    args: &[String],
    report: &mut Json,
    field: &str,
    policy: impl FnOnce(&Json) -> Result<(), String>,
) -> Result<(), String> {
    let [action, path, rest @ ..] = args else {
        return Err("expected a proof option, artifact path and comparison inputs".into());
    };
    let verify = match action.as_str() {
        "--emit-lean" => false,
        "--check-lean" => true,
        _ => return Err("expected --emit-lean or --check-lean".into()),
    };
    if path.is_empty() {
        return Err("empty proof path".into());
    }
    bind(spec, rest, report, field)?;
    if let Err(reason) = policy(&report["binding"][spec.section]["analysis"]) {
        report["status"] = json!("UNSUPPORTED");
        return Err(reason);
    }
    let digest = report["binding_sha256"]
        .as_str()
        .expect("binding digest")
        .to_owned();
    let matches = report["binding"][spec.section]["analysis"][field]
        .as_array()
        .ok_or("missing proof entries")?;
    let count = matches.len();
    if count == 0 || count > spec.max_matches {
        return Err(format!(
            "expected one to {} {} links",
            spec.max_matches, spec.name
        ));
    }
    let (script, expected) = (spec.obligation)(&digest, matches)?;
    if verify && read_bounded(path, LIMIT as u64)? != script {
        return Err(format!(
            "artifact differs from regenerated {} proof",
            spec.name
        ));
    }
    let lean = pinned_lean()?;
    let start = Instant::now();
    let output = run_lean(&script)?;
    report["proof_checking_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    if output.status.code() == Some(124) {
        report["status"] = json!("TIMEOUT");
        return Err(format!("Lean {} proof exceeded deadline", spec.name));
    }
    audit(&output, &expected)?;
    if !verify {
        write_new(path, script.as_bytes())?;
    }
    report["proof_artifact"] = json!({"path":path,"action":action,"sha256":sha256(script.as_bytes()),"lean":lean,"axioms":[],"theorems":count,"namespace":format!("Parity.{}.B{digest}",spec.namespace)});
    report["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}
