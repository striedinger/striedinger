use super::{Json, audit, json, pinned_lean, read_bounded, run_lean, sha256, write_new};
use parity_core::HostChange;
use std::{fmt::Write, time::Instant};

const MODEL: &str = include_str!("../../../parity-core/proofs/JsxHosts.lean");
const CHUNK: usize = 8;
const MAX_BYTES: usize = 1_048_576;

fn obligation(binding: &str, sites: &[HostChange]) -> Result<(String, String), String> {
    let namespace = format!("B{binding}");
    let mut script = format!("{MODEL}\nnamespace Parity.Hosts.{namespace}\n");
    let mut expected = String::from("'Parity.Hosts.verify' does not depend on any axioms\n");
    for (index, group) in sites.chunks(CHUNK).enumerate() {
        writeln!(script, "\ndef sites{index} : List Site := [").expect("write script");
        for (j, site) in group.iter().enumerate() {
            if j > 0 {
                script.push_str(",\n");
            }
            script.push_str("  ");
            script.push_str(&site.lean_site());
            if script.len() > MAX_BYTES {
                return Err("host proof exceeds byte budget".into());
            }
        }
        writeln!(script,"\n]\n\ntheorem checked{index} : Every sites{index} := verify sites{index} rfl\n\n#print axioms checked{index}").expect("write script");
        writeln!(
            expected,
            "'Parity.Hosts.{namespace}.checked{index}' does not depend on any axioms"
        )
        .expect("write audit");
    }
    writeln!(script, "\nend Parity.Hosts.{namespace}").expect("write script");
    if script.len() > MAX_BYTES {
        return Err("host proof exceeds byte budget".into());
    }
    Ok((script, expected))
}

fn compare(args: &[String], report: &mut Json) -> Result<Vec<HostChange>, String> {
    let mut runtime = Json::Null;
    let mut sites = vec![];
    let options: Vec<_> = std::iter::once("--runtime".to_owned())
        .chain(args.iter().cloned())
        .collect();
    crate::app::emission::compare(&options, &mut runtime, Some(&mut sites))?;
    let mut hosts = runtime["host_changes"].take();
    report["application_status"] = runtime["status"].take();
    report["origin"] = runtime["origin"].take();
    if hosts.is_null() {
        report["status"] = json!("UNSUPPORTED");
        return Err("no eligible JSX modules".into());
    }
    report["scan_ms"] = hosts
        .as_object_mut()
        .expect("host report")
        .remove("duration_ms")
        .expect("scan time");
    let incomplete = hosts["truncated"] != false || hosts["skipped"] != json!([]);
    let matches = hosts["sites"] == sites.len();
    let binding = json!({
        "parity":runtime["parity"],"compiler":runtime["compiler"],"semantic_model":runtime["semantic_model"],
        "specification_revision":runtime["specification_revision"],
        "snapshot_sha256":runtime["snapshot_sha256"],"emitted_snapshot_sha256":runtime["emitted_snapshot_sha256"],
        "comparison_snapshot_sha256":runtime["comparison_snapshot_sha256"],
        "assumptions":runtime["assumptions"],"host_changes":hosts
    });
    let digest = sha256(binding.to_string().as_bytes());
    report["binding"] = binding;
    report["binding_sha256"] = json!(digest);
    if incomplete {
        return Err("host scan incomplete".into());
    }
    if sites.is_empty() || !matches {
        report["status"] = json!("UNSUPPORTED");
        return Err("no complete set of host differences".into());
    }
    Ok(sites)
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = json!({
        "schema_version":"parity.host-proof.v1","status":"INCONCLUSIVE","semantic_model":"jsx-host-arguments-v1",
        "scope":"Only the paired JSX call argument projections in binding.host_changes.files, conditional on reaching both calls. No component, DOM, accessibility or application verdict.",
        "input_domain":"All independent completions of unknown role values on each side, including absence and arbitrary non-string values.",
        "observable_equivalence":"Equality of the literal tag and explicit own role at a selected call. NOT_EQUIVALENT means every listed pair differs for all modeled completions.",
        "assumptions":["Both sites are reached with completed argument evaluation, initialized stable imports and ordinary JSX runtime calls.","Projection uses decoded string values and unique static own keys. An uncertain config may supply any role."],
        "trusted_computing_base":["Trusted checkout, Git, filesystem, SHA-256, OS and pinned TypeScript emission","Oxc parsing, spans, binding resolution and literal decoding","Parity path selection, property extraction, UTF-8 symbol encoding and closed Lean renderer","Lean 4.36.0 toolchain and kernel"],
        "resource_budget":{"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":MAX_BYTES,"sites":256,"sites_per_theorem":CHUNK},
        "model_sha256":sha256(MODEL.as_bytes())
    });
    let [action, path, rest @ ..] = args else {
        return Err(
            "expected --emit-lean or --check-lean, an artifact path and comparison inputs".into(),
        );
    };
    let verify = match action.as_str() {
        "--emit-lean" => false,
        "--check-lean" => true,
        _ => return Err("expected --emit-lean or --check-lean".into()),
    };
    if path.is_empty() {
        return Err("empty host proof path".into());
    }
    let sites = compare(rest, report)?;
    let digest = report["binding_sha256"]
        .as_str()
        .expect("source binding")
        .to_owned();
    let (script, expected) = obligation(&digest, &sites)?;
    if verify && read_bounded(path, MAX_BYTES as u64)? != script {
        return Err("artifact differs from regenerated host proof".into());
    }
    let lean = pinned_lean()?;
    let started = Instant::now();
    let output = run_lean(&script)?;
    report["proof_checking_ms"] = json!(started.elapsed().as_secs_f64() * 1000.);
    if output.status.code() == Some(124) {
        report["status"] = json!("TIMEOUT");
        return Err("Lean host proof exceeded deadline".into());
    }
    audit(&output, &expected)?;
    if !verify {
        write_new(path, script.as_bytes())?;
    }
    report["proof_artifact"] = json!({
        "path":path,"action":action,"sha256":sha256(script.as_bytes()),"lean":lean,"axioms":[],
        "sites":sites.len(),"theorems":sites.len().div_ceil(CHUNK),"namespace":format!("Parity.Hosts.B{digest}")
    });
    report["status"] = json!("NOT_EQUIVALENT");
    Ok(())
}
