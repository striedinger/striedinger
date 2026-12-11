use crate::{feed, version, write_new};
use parity_core::{Certificate, Domain, sha256};
use serde_json::{Value as Json, json};
use std::{
    fs,
    io::Read,
    process::{Command, Stdio},
    time::Instant,
};

const LEGACY: &str = include_str!("../../parity-core/proofs/Bitwise.lean");
const AXIOMS: &str = "[propext, Classical.choice, Quot.sound]";

pub(crate) fn create(
    original: &str,
    candidate: &str,
    domains: &[Domain],
    path: &str,
    result: &mut Json,
) -> Result<(), String> {
    let certificate = Certificate::build(original, candidate, domains)
        .inspect_err(|_| result["status"] = json!("UNSUPPORTED"))?;
    let mut evidence = result.clone();
    if let Err(error) = check(&certificate, &mut evidence) {
        if evidence["status"] == "TIMEOUT" {
            result["status"] = json!("TIMEOUT");
        }
        if let Some(duration) = evidence.get("proof_checking_ms") {
            result["proof_checking_ms"] = duration.clone();
        }
        return Err(error);
    }
    let bytes = serde_json::to_vec_pretty(&certificate).map_err(|error| error.to_string())?;
    if bytes.len() > 2 * 1024 * 1024 {
        return Err("certificate exceeds its 2 MiB replay budget".into());
    }
    write_new(path, &bytes)?;
    evidence["proof_artifacts"][0]["path"] = json!(path);
    *result = evidence;
    Ok(())
}

pub(crate) fn verify(args: &[String], result: &mut Json) -> Result<(), String> {
    if args.len() < 2 {
        return Err("usage: parity verify-proof <certificate.json|Bitwise.lean> [--original source.ts --candidate source.ts]".into());
    }
    let bytes = read_bounded(&args[1], 2 * 1024 * 1024)?;
    if bytes == LEGACY {
        if args.len() != 2 {
            return Err("source binding flags require a source-bound certificate".into());
        }
        let output = run_lean(LEGACY)?;
        if output.status.code() == Some(124) {
            result["status"] = json!("TIMEOUT");
            return Err("Lean process exceeded its 20-second deadline".into());
        }
        audit(
            &output,
            "Parity.bitwise_equivalence",
            "[propext, Quot.sound]",
        )?;
        result["status"] = json!("PROVEN_EQUIVALENT");
        result["scope"] = json!("32-bit bitvector theorem only; not a source-code theorem");
        result["proof_artifacts"] = json!([{"path":args[1],"theorem":"Parity.bitwise_equivalence","axioms":["propext","Quot.sound"],"lean":version("lean",&["--version"])}]);
        return Ok(());
    }
    let certificate: Certificate = serde_json::from_str(&bytes)
        .map_err(|error| format!("invalid restricted proof certificate: {error}"))?;
    certificate.validate()?;
    let mut original_bound = false;
    let mut candidate_bound = false;
    for pair in args[2..].chunks(2) {
        if pair.len() != 2 {
            return Err("source binding flag requires a path".into());
        }
        let expected = match pair[0].as_str() {
            "--original" if !original_bound => {
                original_bound = true;
                &certificate.original.text
            }
            "--candidate" if !candidate_bound => {
                candidate_bound = true;
                &certificate.candidate.text
            }
            _ => return Err(format!("unknown or duplicate proof option {}", pair[0])),
        };
        let source = read_bounded(&pair[1], 65_536)?;
        if source != *expected {
            return Err(format!(
                "certificate does not match current source {}",
                pair[1]
            ));
        }
    }
    if original_bound != candidate_bound {
        return Err("provide both --original and --candidate to bind current source files".into());
    }
    check(&certificate, result)?;
    result["proof_artifacts"][0]["path"] = json!(args[1]);
    result["current_sources_checked"] = json!(original_bound && candidate_bound);
    Ok(())
}

fn check(certificate: &Certificate, result: &mut Json) -> Result<(), String> {
    let installed = version("lean", &["--version"]);
    if !installed.starts_with("Lean (version 4.36.0,") {
        return Err("certificate requires the pinned Lean 4.36.0 toolchain".into());
    }
    let script = certificate.lean_obligation()?;
    let start = Instant::now();
    let output = run_lean(&script)?;
    result["proof_checking_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    if output.status.code() == Some(124) {
        result["status"] = json!("TIMEOUT");
        return Err("Lean process exceeded its 20-second deadline".into());
    }
    audit(&output, "Parity.Certificate.checked", AXIOMS)?;
    result["status"] = json!("PROVEN_EQUIVALENT");
    result["semantic_model"] = json!(certificate.model);
    result["input_domain"] = json!(certificate.domains);
    result["scope"] = json!(
        "exact lowered bitwise IR under Lean number semantics for all binary64 inputs; source parsing/lowering and correspondence of the dyadic model to ECMAScript remain trusted"
    );
    result["evidence"] = json!(
        "Lean kernel checked the generated obligation for the exact source-bound IR; Z3 is not a proof dependency"
    );
    result["tool_versions"]["lean"] = json!(installed);
    result["assumptions"] = json!([
        "exact arity and declared primitive number domains",
        "isolated pure function semantics"
    ]);
    result["trusted_computing_base"] = json!([
        "Oxc parser, semantic syntax checker and Rust source-to-IR lowering",
        "restricted certificate validation and IR-to-Lean rendering",
        "Lean 4.36.0 kernel and approved standard axioms",
        "audited binary64 decoder and dyadic semantics correspondence to ECMAScript",
        "toolchain and operating system"
    ]);
    result["limitations"] = json!([
        "source-to-IR translation is not independently certified",
        "signed integer results use exact dyadic embeddings; canonical output-bit encoder correspondence is not proved",
        "certificate identity is not baseline approval or authorship"
    ]);
    result["proof_artifacts"] = json!([{"format":certificate.format,"certificate_sha256":certificate.identity()?,"model_sha256":certificate.model_sha256,"specification_revision":certificate.specification_revision,"obligation_sha256":sha256(script.as_bytes()),"original_sha256":certificate.original.sha256,"candidate_sha256":certificate.candidate.sha256,"theorem":"Parity.Certificate.checked","rule":certificate.rule,"axioms":["propext","Classical.choice","Quot.sound"],"lean_version":certificate.lean_version}]);
    result["resource_budget"]["proof_process_seconds"] = json!(20);
    result["resource_budget"]["lean_memory_mb"] = json!(2048);
    result["resource_budget"]["proof_ir_depth"] = json!(48);
    result["resource_budget"]["certificate_bytes"] = json!(2 * 1024 * 1024);
    Ok(())
}
fn run_lean(script: &str) -> Result<std::process::Output, String> {
    let child = Command::new("timeout")
        .args(["20", "lean", "-M2048", "-T200000", "--stdin"])
        .env_remove("LEAN_PATH")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("cannot start Lean: {error}"))?;
    feed(child, script)
}
fn audit(output: &std::process::Output, theorem: &str, axioms: &str) -> Result<(), String> {
    let text = String::from_utf8_lossy(&output.stdout);
    let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let expected = format!("'{theorem}' depends on axioms: {axioms}");
    if !output.status.success()
        || !normalized.contains(&expected)
        || text.contains("sorry")
        || text.contains("error:")
    {
        return Err(format!(
            "Lean proof or dependency audit failed (exit {:?}): {text} {}",
            output.status.code(),
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    Ok(())
}
fn read_bounded(path: &str, limit: u64) -> Result<String, String> {
    let mut text = String::new();
    fs::File::open(path)
        .map_err(|error| error.to_string())?
        .take(limit + 1)
        .read_to_string(&mut text)
        .map_err(|error| error.to_string())?;
    if text.len() as u64 > limit {
        return Err("proof/source artifact exceeds byte budget".into());
    }
    Ok(text)
}
