use super::{Json, json, sha256};
use ring::signature::{ED25519, UnparsedPublicKey};

fn decode<const N: usize>(hex: &str) -> Result<[u8; N], String> {
    if hex.len() != 2 * N
        || !hex
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return Err(format!("expected {} lowercase hex characters", 2 * N));
    }
    let mut bytes = [0; N];
    for (i, byte) in bytes.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).map_err(|e| e.to_string())?;
    }
    Ok(bytes)
}

pub(super) struct Request<'a> {
    digest: &'a str,
    signature: Option<(&'a str, &'a str)>,
}

pub(super) fn parse(args: &[String]) -> Result<(Option<Request<'_>>, &[String]), String> {
    let [flag, digest, rest @ ..] = args else {
        return Ok((None, args));
    };
    if flag != "--build-inputs" {
        return Ok((None, args));
    }
    decode::<32>(digest)?;
    let (signature, rest) = match rest {
        [flag, key, sig, rest @ ..] if flag == "--signature" => {
            (Some((key.as_str(), sig.as_str())), rest)
        }
        _ => (None, rest),
    };
    Ok((Some(Request { digest, signature }), rest))
}

impl Request<'_> {
    pub(super) fn verify(&self, report: &mut Json) -> Result<(), String> {
        let trees = &report["artifacts"]["trees"];
        if trees.as_array().is_none_or(|v| v.len() != 2) {
            return Err("build input binding requires --artifacts OLD NEW".into());
        }
        let payload = json!({
            "domain":"parity.build-pair.v1",
            "build_inputs_sha256":self.digest,
            "snapshot_sha256":report["snapshot_sha256"],
            "emitted_snapshot_sha256":report["emitted_snapshot_sha256"],
            "artifact_sha256":[trees[0]["sha256"],trees[1]["sha256"]],
            "compiler":report["compiler"],
            "policy":{"model":report["semantic_model"],"assumptions":report["assumptions"],
                "scope":report["scope"],"observable":report["observable_equivalence"],
                "specification":report["specification_revision"],"rules_sha256":report["rules"]["sha256"]}
        }).to_string();
        report["attestation"] = json!({"algorithm":"Ed25519","payload":payload,"payload_sha256":sha256(payload.as_bytes()),
            "build_inputs_sha256":self.digest,"verified":false});
        let Some((key, sig)) = self.signature else {
            return Err("unsigned build statement. A trusted builder must authenticate the inputs and sign the exact UTF-8 attestation.payload bytes".into());
        };
        let pk = decode::<32>(key)?;
        let signature = decode::<64>(sig)?;
        UnparsedPublicKey::new(&ED25519, pk)
            .verify(payload.as_bytes(), &signature)
            .map_err(|_| "build signature verification failed")?;
        report["attestation"]["verified"] = json!(true);
        report["attestation"]["public_key"] = json!(key);
        report["attestation"]["signature"] = json!(sig);
        Ok(())
    }
}
