use super::{CERTIFICATE_BYTES, bind_source, check_script, describe, read_bounded, write_new};
use parity_core::{Certificate, MAX_BATCH_BYTES, MAX_PROOF_BATCH, sha256};
use serde_json::{Value as Json, json};

struct Batch<'a> {
    export: Option<&'a str>,
    bind: bool,
    files: &'a [String],
    stride: usize,
}

impl<'a> Batch<'a> {
    fn parse(mut args: &'a [String]) -> Result<Self, String> {
        let mut bind = false;
        let mut export = None;
        while let Some(option) = args.first().filter(|s| s.starts_with("--")) {
            match option.as_str() {
                "--bind-sources" if !bind => bind = true,
                "--emit-lean" if export.is_none() => {
                    let Some(path) = args
                        .get(1)
                        .filter(|p| !p.is_empty() && !p.starts_with("--"))
                    else {
                        return Err("--emit-lean requires a fresh path".into());
                    };
                    export = Some(path.as_str());
                    args = &args[1..];
                }
                _ => return Err(format!("unknown or duplicate batch option {option}")),
            }
            args = &args[1..];
        }
        let stride = if bind { 3 } else { 1 };
        if args.is_empty()
            || args.len() > MAX_PROOF_BATCH * stride
            || !args.len().is_multiple_of(stride)
            || args.iter().any(|p| p.is_empty() || p.starts_with("--"))
        {
            return Err(format!(
                "expected 1 to {MAX_PROOF_BATCH} certificates, each followed by original and candidate paths when --bind-sources is set"
            ));
        }
        Ok(Self {
            export,
            bind,
            files: args,
            stride,
        })
    }

    fn load(&self) -> Result<Vec<Certificate>, String> {
        self.files
            .chunks_exact(self.stride)
            .enumerate()
            .map(|(i, paths)| {
                let read = || -> Result<Certificate, String> {
                    let bytes = read_bounded(&paths[0], CERTIFICATE_BYTES as u64)?;
                    let cert: Certificate = serde_json::from_str(&bytes)
                        .map_err(|e| format!("invalid proof certificate: {e}"))?;
                    if self.bind {
                        bind_source(&paths[1], &cert.original)?;
                        bind_source(&paths[2], &cert.candidate)?;
                    }
                    Ok(cert)
                };
                read().map_err(|e| format!("certificate {i}: {e}"))
            })
            .collect()
    }
}

pub(crate) fn verify(args: &[String], result: &mut Json) -> Result<(), String> {
    *result = json!({
        "schema_version":"parity.batch.v1", "status":"INCONCLUSIVE","entries":[],
        "resource_budget":{"certificates":MAX_PROOF_BATCH,"certificate_bytes":CERTIFICATE_BYTES,
            "lean_source_bytes":MAX_BATCH_BYTES,"proof_process_seconds":20,"lean_memory_mb":2048},
        "tool_versions":{"parity":env!("CARGO_PKG_VERSION")}
    });
    let batch = Batch::parse(args)?;
    let certificates = batch.load()?;
    let script = Certificate::lean_batch(&certificates)?;
    let installed = check_script(&certificates, true, &script, result)?;
    let digest = sha256(script.as_bytes());
    let mut entries = Vec::new();
    for (i, certificate) in certificates.iter().enumerate() {
        let mut entry = json!({"index":i,"observable_equivalence":"Object.is return values","source_mode":"strict module"});
        describe(
            certificate,
            &certificate.identity()?,
            &digest,
            &format!("Parity.Certificate{i}"),
            &mut entry,
        );
        entry["proof_artifacts"][0]["path"] = json!(batch.files[i * batch.stride]);
        if batch.bind {
            entry["sources"] = json!(batch.files[i * batch.stride + 1..i * batch.stride + 3]);
        }
        entries.push(entry);
    }
    if let Some(path) = batch.export {
        write_new(path, script.as_bytes())?;
        result["lean_path"] = json!(path);
    }
    result["current_sources_checked"] = json!(batch.bind);
    result["tool_versions"]["lean"] = json!(installed);
    result["obligation_sha256"] = json!(digest);
    result["entries"] = json!(entries);
    result["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}
