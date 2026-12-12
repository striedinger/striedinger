use crate::{feed, language, version, write_new};
use parity_core::{Certificate, Domain, Language, PROOF_SOURCE_BYTES, output_model, sha256};
use serde_json::{Value as Json, json};
use std::{
    fs,
    io::Read,
    process::{Command, Stdio},
    time::Instant,
};

const LEGACY: &str = include_str!("../../parity-core/proofs/Bitwise.lean");
const LEGACY_AUDIT: &str = "'Parity.bitwise_equivalence' depends on axioms: [propext, Quot.sound]";
const NUMBER_AUDIT: &str = "
'Parity.NumberModel.toInt32_ofInt32' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.ofInt32_representable' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.bitwise_union' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.bitwise_union_binary64' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.decode_representable' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.toIntegerOrInfinity_nan' does not depend on any axioms
'Parity.NumberModel.toIntegerOrInfinity_infinity' does not depend on any axioms
'Parity.NumberModel.toFixedSizeInteger_infinity' depends on axioms: [propext]
'Parity.NumberModel.toIntegerOrInfinity_zero' depends on axioms: [propext]
'Parity.Source.lowering_correct' depends on axioms: [propext, Quot.sound]
'Parity.Source.translation_correct' depends on axioms: [propext, Quot.sound]
'Parity.Output.encode_exact' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Output.exact_roundtrip' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Output.unique_bits' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Certificate.originalTranslation' depends on axioms: [propext]
'Parity.Certificate.candidateTranslation' depends on axioms: [propext]
'Parity.Certificate.checkedIR' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Certificate.checked' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Certificate.checkedOutput' depends on axioms: [propext, Classical.choice, Quot.sound]";

pub(crate) fn create(
    original: &str,
    candidate: &str,
    languages: [Language; 2],
    domains: &[Domain],
    path: &str,
    result: &mut Json,
) -> Result<(), String> {
    let certificate = Certificate::build(original, candidate, languages, domains)
        .inspect_err(|_| result["status"] = json!("UNSUPPORTED"))?;
    let mut evidence = result.clone();
    if let Err(error) = check(&certificate, None, &mut evidence) {
        if matches!(evidence["status"].as_str(), Some("TIMEOUT" | "UNSUPPORTED")) {
            result["status"] = evidence["status"].take();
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
        return Err("usage: parity verify-proof <certificate.json|Bitwise.lean> [--original source.ts --candidate source.ts] [--emit-lean fresh.lean]".into());
    }
    let bytes = read_bounded(&args[1], 2 * 1024 * 1024)?;
    if bytes == LEGACY {
        if args.len() != 2 {
            return Err("source binding flags require a source-bound certificate".into());
        }
        let installed = pinned_lean()?;
        result["resource_budget"] = json!({"proof_process_seconds":20,"lean_memory_mb":2048,"tool_version_process_seconds":2});
        let start = Instant::now();
        let output = run_lean(LEGACY)?;
        result["proof_checking_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        if output.status.code() == Some(124) {
            result["status"] = json!("TIMEOUT");
            return Err("Lean process exceeded its 20-second deadline".into());
        }
        audit(&output, LEGACY_AUDIT)?;
        result["status"] = json!("PROVEN_EQUIVALENT");
        result["scope"] = json!("32-bit bitvector theorem only; not a source-code theorem");
        result["semantic_model"] = json!("bitvector32-v1");
        result["evidence_kind"] = json!("lean-bitvector");
        result["input_domain"] = json!(["bitvector32", "bitvector32"]);
        result["observable_equivalence"] = json!("equality of 32-bit result vectors");
        result["trusted_computing_base"] = json!([
            "Lean 4.36.0 kernel and approved standard axioms",
            "embedded theorem byte check and dependency audit",
            "toolchain and operating system"
        ]);
        result["limitations"] = json!(["no source binding or JavaScript number semantics"]);
        result["tool_versions"]["lean"] = json!(installed);
        if let Some(object) = result.as_object_mut() {
            object.remove("source_mode");
            object.remove("specification");
        }
        result["proof_artifacts"] = json!([{"path":args[1],"theorem":"Parity.bitwise_equivalence","axioms":["propext","Quot.sound"],"lean":installed,"sha256":sha256(LEGACY.as_bytes())}]);
        return Ok(());
    }
    let certificate: Certificate = serde_json::from_str(&bytes)
        .map_err(|error| format!("invalid restricted proof certificate: {error}"))?;
    certificate.validate()?;
    let mut original_bound = false;
    let mut candidate_bound = false;
    let mut export = None;
    for pair in args[2..].chunks(2) {
        if pair.len() != 2 || pair[1].is_empty() || pair[1].starts_with("--") {
            return Err("proof option requires a path".into());
        }
        let expected = match pair[0].as_str() {
            "--emit-lean" if export.is_none() => {
                export = Some(pair[1].as_str());
                continue;
            }
            "--original" if !original_bound => {
                original_bound = true;
                &certificate.original
            }
            "--candidate" if !candidate_bound => {
                candidate_bound = true;
                &certificate.candidate
            }
            _ => return Err(format!("unknown or duplicate proof option {}", pair[0])),
        };
        let source = read_bounded(&pair[1], 65_536)?;
        if source != expected.text || language(&pair[1])? != expected.language {
            return Err(format!(
                "certificate does not match current source {}",
                pair[1]
            ));
        }
    }
    if original_bound != candidate_bound {
        return Err("provide both --original and --candidate to bind current source files".into());
    }
    check(&certificate, export, result)?;
    result["proof_artifacts"][0]["path"] = json!(args[1]);
    result["current_sources_checked"] = json!(original_bound && candidate_bound);
    Ok(())
}

fn pinned_lean() -> Result<String, String> {
    let installed = version("lean", &["--version"]);
    if !installed.starts_with("Lean (version 4.36.0,") {
        return Err("certificate requires the pinned Lean 4.36.0 toolchain".into());
    }
    Ok(installed)
}

fn check(certificate: &Certificate, export: Option<&str>, result: &mut Json) -> Result<(), String> {
    let installed = pinned_lean()?;
    let script = certificate.lean_obligation()?;
    let start = Instant::now();
    let output = run_lean(&script)?;
    result["proof_checking_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    if output.status.code() == Some(124) {
        result["status"] = json!("TIMEOUT");
        return Err("Lean process exceeded its 20-second deadline".into());
    }
    if output.status.code() == Some(1) {
        let diagnostics = String::from_utf8_lossy(&output.stdout);
        for (marker, side) in [
            ("error: PARITY_UNSUPPORTED_ORIGINAL", "original"),
            ("error: PARITY_UNSUPPORTED_CANDIDATE", "candidate"),
        ] {
            if diagnostics.lines().any(|line| line.ends_with(marker)) {
                result["status"] = json!("UNSUPPORTED");
                return Err(format!(
                    "{side} outside the Lean bitwise source grammar or parser budget"
                ));
            }
        }
    }
    audit(&output, NUMBER_AUDIT)?;
    let identity = certificate.identity()?;
    if let Some(path) = export {
        write_new(path, script.as_bytes())?;
        result["obligations"] = json!([{"lean":path}]);
    }
    result["source_languages"] = json!([
        certificate.original.language,
        certificate.candidate.language
    ]);
    result["evidence_kind"] = json!("lean-bitwise-source");
    result["translation_validation"] = json!({
        "model":"bitwise-source-v1",
        "sha256":certificate.translation_sha256,
        "original":"Parity.Certificate.originalTranslation",
        "candidate":"Parity.Certificate.candidateTranslation",
        "correctness":"Parity.Source.translation_correct"
    });
    result["status"] = json!("PROVEN_EQUIVALENT");
    result["output_encoding"] = json!({
        "model":"int32-to-binary64-v1",
        "sha256":sha256(output_model().as_bytes()),
        "exactness":"Parity.Output.encode_exact",
        "uniqueness":"Parity.Output.unique_bits",
        "roundtrip":"Parity.Output.exact_roundtrip"
    });
    result["semantic_model"] = json!(certificate.model);
    result["input_domain"] = json!(certificate.domains);
    result["scope"] = json!(
        "same successful return and unique binary64 result bits under the restricted Lean bitwise grammar for all binary64 inputs"
    );
    result["evidence"] = json!(
        "Lean checked both byte-to-IR translations, semantics preservation, bitwise equivalence and exact signed 32-bit result encoding without Z3"
    );
    result["tool_versions"]["lean"] = json!(installed);
    result["assumptions"] = json!([
        "exact arity and declared primitive number domains",
        "isolated pure function semantics"
    ]);
    result["trusted_computing_base"] = json!([
        "Oxc strict-module validity and early errors; correspondence of the restricted Lean grammar to JS/TS",
        "certificate validation, source byte and language binding, and closed obligation renderer",
        "Lean 4.36.0 kernel and approved standard axioms",
        "audited binary64 decoder and dyadic semantics correspondence to ECMAScript",
        "toolchain and operating system"
    ]);
    result["limitations"] = json!([
        "the Lean grammar and interpreter cover a restricted language, not all ECMAScript or TypeScript",
        "the binary64 output theorem covers signed 32-bit results only",
        "certificate identity is not baseline approval or authorship"
    ]);
    result["proof_artifacts"] = json!([{"format":certificate.format,"certificate_sha256":identity,"model_sha256":certificate.model_sha256,"specification_revision":certificate.specification_revision,"obligation_sha256":sha256(script.as_bytes()),"source_binding_sha256":certificate.source_binding_sha256,"original_sha256":certificate.original.sha256,"candidate_sha256":certificate.candidate.sha256,"theorem":"Parity.Certificate.checkedOutput","rule":certificate.rule,"axioms":["propext","Classical.choice","Quot.sound"],"lean_version":certificate.lean_version}]);
    result["resource_budget"]["proof_process_seconds"] = json!(20);
    result["resource_budget"]["lean_memory_mb"] = json!(2048);
    result["resource_budget"]["proof_source_bytes"] = json!(PROOF_SOURCE_BYTES);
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
fn audit(output: &std::process::Output, expected: &str) -> Result<(), String> {
    let text = String::from_utf8_lossy(&output.stdout);
    if !output.status.success()
        || !output.stderr.is_empty()
        || !text.split_whitespace().eq(expected.split_whitespace())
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
