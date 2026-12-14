use super::{Instant, Json, MAX_TRIALS, Snapshot, execute, json, receipt, sha256, sources};
use parity_core::{DispatchWitness, regexp_dispatch};

struct Trial {
    index: usize,
    input: Json,
    witness: DispatchWitness,
}

fn trial(outputs: &[Snapshot; 2], index: usize, row: &Json) -> Option<Trial> {
    if row["method"] != "selector" || row["status"] != "UNSUPPORTED" {
        return None;
    }
    let path = row["runtime_path"].as_str()?;
    let sources = sources(outputs, path, &row["emitted_sha256"], row).ok()?;
    let witness = regexp_dispatch([sources[0], sources[1]])?;
    Some(Trial {
        index,
        input: json!({"name":witness.export,"methods":witness.methods,"sources":sources}),
        witness,
    })
}

fn confirm(trials: Vec<Trial>, changes: &mut [Json], receipt: &mut Json) -> Result<(), String> {
    let input: Vec<_> = trials.iter().map(|t| &t.input).collect();
    let output = execute(&json!({"dispatch":input}), receipt)?;
    let results = output["results"]
        .as_array()
        .filter(|r| r.len() == trials.len())
        .ok_or("Missing dispatch results")?;
    let mut witnesses = Vec::new();
    for (t, observed) in trials.into_iter().zip(results) {
        let [before, after] = t.witness.sites.each_ref().map(|s| s.unicode);
        if before == after || *observed != json!([before, after]) {
            continue;
        }
        let row = &mut changes[t.index];
        row["method"] = json!("dispatch_replay");
        row["status"] = json!("NOT_EQUIVALENT");
        row["replay"] = json!(t.witness);
        row.as_object_mut().expect("change").remove("diagnostic");
        witnesses.push(row.clone());
    }
    if witnesses.is_empty() {
        return Err("No matching pair of escaped dispatch tokens".into());
    }
    receipt["confirmed_exports"] = json!(witnesses.len());
    receipt["witnesses_sha256"] = json!(sha256(Json::Array(witnesses).to_string().as_bytes()));
    receipt["status"] = json!("NOT_EQUIVALENT");
    receipt["node"] = output["node"].clone();
    Ok(())
}

pub(in crate::app::emission) fn run(
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    report: &mut Json,
) {
    if report["semantic_model"] != "isolated-esm-runtime-v3"
        || (report["string_probes"]["status"] == "NOT_EQUIVALENT"
            && report["string_replay"]["status"] != "NOT_EQUIVALENT")
    {
        return;
    }
    let start = Instant::now();
    let trials: Vec<_> = changes
        .iter()
        .enumerate()
        .filter_map(|(i, row)| trial(outputs, i, row))
        .take(MAX_TRIALS)
        .collect();
    if trials.is_empty() {
        return;
    }
    let mut receipt = receipt("parity.dispatch-replay.v1");
    receipt["scope"] = json!(
        "One synchronous call to a named export of each complete emitted module in a fresh standard realm. No caller reachability or application claim."
    );
    receipt["input_domain"] = json!(
        "Undefined this and one frozen null-prototype object. Each listed own method returns this without arguments, otherwise throws a private token indexed by the intrinsic RegExp unicode getter on its first argument."
    );
    receipt["observable_equivalence"] = json!(
        "SameValue on the escaped throw with respect to two distinct caller-owned tokens. The token index is sites[].unicode."
    );
    receipt["trusted_computing_base"] = json!([
        "Oxc strict ESM, symbol resolution and Parity prefix and flag extraction",
        "Node WebAssembly isolation, QuickJS, Emscripten and the pinned worker"
    ]);
    if let Err(message) = confirm(trials, changes, &mut receipt) {
        receipt["diagnostic"] = json!(message);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report["dispatch_replay"] = receipt;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_escaped_caller_tokens_count() {
        let bodies = [
            "return x.run(/a/)",
            "return x.run(/a/u)",
            "throw false",
            "throw true",
            "throw Object.freeze(Object.create(null))",
            "try { x.run(/a/u) } catch(e) { return e }",
            "try { x.run(/a/u) } finally { return }",
            "return x.run({unicode:true})",
            "return x.run(/a/u, missing)",
            "while(true){}",
        ];
        let trials: Vec<_> = bodies.iter().map(|body| {
            let source = format!("export function f(x){{{body}}}");
            json!({"name":"f","methods":["run"],"sources":[source,"export function f(x){return x.run(/a/)}"]})
        }).collect();
        let mut report = json!({});
        let result = execute(&json!({"dispatch":trials}), &mut report).unwrap();
        let observations = result["results"].as_array().unwrap();
        assert_eq!(observations.len(), bodies.len());
        for (i, observed) in observations.iter().enumerate() {
            assert_eq!(
                *observed,
                json!([if i < 2 { Some(i == 1) } else { None }, false])
            );
        }
    }
}
