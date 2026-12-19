use crate::{Json, Value, json, proof, sha256, write_new};
use std::fmt::Write;

const PRELUDE: &str = include_str!("../../../../parity-core/proofs/StateProgress.lean");
const LIMIT: usize = 1024 * 1024;

fn code(value: &Json) -> Result<u128, String> {
    let result = match serde_json::from_value::<Value>(value.clone()).map_err(|e| e.to_string())? {
        Value::Number(bits) if f64::from_bits(bits).is_nan() => u128::from(f64::NAN.to_bits()),
        Value::Number(bits) => u128::from(bits),
        Value::Null => 1 << 64,
        Value::Undefined => (1 << 64) + 1,
        Value::Boolean(b) => (1 << 64) + 2 + u128::from(b),
        Value::String(_) => return Err("label in state graph".into()),
    };
    Ok(result)
}

fn inference(entry: &Json, i: usize) -> Result<String, String> {
    let Some(sets) = entry["inferred"]["values_by_slot"].as_array() else {
        return Ok(String::new());
    };
    let state = &entry["graph"]["states"][i];
    let slots = state["values"]
        .as_array()
        .map_or_else(|| std::slice::from_ref(state), Vec::as_slice);
    if slots.len() != sets.len() {
        return Err("field count mismatch".into());
    }
    let mut check = String::new();
    for (slot, set) in slots.iter().zip(sets) {
        let keys = set
            .as_array()
            .ok_or("missing inferred field")?
            .iter()
            .map(code)
            .collect::<Result<Vec<_>, _>>()?;
        let _ = write!(check, " && ({keys:?} : List Nat).contains {}", code(slot)?);
    }
    Ok(check)
}

fn ranks(edges: &[Vec<usize>], goal: &[bool]) -> Vec<usize> {
    let mut rank: Vec<_> = goal.iter().map(|b| usize::from(*b)).collect();
    for _ in 0..edges.len() {
        for (i, next) in edges.iter().enumerate() {
            if rank[i] == 0 && next.iter().all(|&j| rank[j] != 0) {
                rank[i] = 1 + next.iter().map(|&j| rank[j]).max().unwrap_or_default();
            }
        }
    }
    rank
}

fn generate(
    entry: &Json,
    id: usize,
    script: &mut String,
    audit: &mut String,
) -> Result<(), String> {
    let graph = &entry["graph"];
    let edges: Vec<Vec<usize>> =
        serde_json::from_value(graph["successors"].clone()).map_err(|e| e.to_string())?;
    let inv = graph["invariant"].as_array().ok_or("invariant table")?;
    let goal: Vec<bool> =
        serde_json::from_value(graph["eventually"].clone()).map_err(|e| e.to_string())?;
    if graph["closed"] != true
        || !graph["violation"].is_null()
        || edges.is_empty()
        || edges[0].is_empty()
    {
        return Err("expected completed model".into());
    }
    let _ = writeln!(script, "namespace Machine{id}\ninductive S where");
    for i in 0..edges.len() {
        let _ = writeln!(script, "  | s{i}");
    }
    script.push_str("inductive E where\n");
    for i in 0..edges[0].len() {
        let _ = writeln!(script, "  | e{i}");
    }
    script.push_str("def step : S → E → S\n");
    for (i, row) in edges.iter().enumerate() {
        for (j, target) in row.iter().enumerate() {
            let _ = writeln!(script, "  | .s{i}, .e{j} => .s{target}");
        }
    }
    if !inv.is_empty() || entry.get("inferred").is_some() {
        script.push_str("def safe : S → Bool\n");
        for i in 0..edges.len() {
            let ok = inv.is_empty() || inv[i] == true;
            let _ = writeln!(script, "  | .s{i} => {ok}{}", inference(entry, i)?);
            if script.len() > LIMIT {
                return Err("state certificate too large".into());
            }
        }
        script.push_str("theorem always (stream : Nat → E) (n : Nat) : safe (ParityState.walk step .s0 stream n) = true := by\n  cases ParityState.walk step .s0 stream n <;> decide\n#print axioms always\n");
        let _ = writeln!(audit, "'Machine{id}.always' does not depend on any axioms");
    }
    if !goal.is_empty() {
        script.push_str("def goal : S → Bool\n");
        for (i, g) in goal.iter().enumerate() {
            let _ = writeln!(script, "  | .s{i} => {g}");
        }
        script.push_str("def rank : S → Nat\n");
        for (i, r) in ranks(&edges, &goal).iter().enumerate() {
            let _ = writeln!(script, "  | .s{i} => {r}");
        }
        script.push_str("theorem reaches (stream : Nat → E) : ∃ n, goal (ParityState.walk step .s0 stream n) = true := by\n  apply ParityState.progress step goal rank\n  · intro s e\n    cases s <;> cases e <;> decide\n  · decide\n#print axioms reaches\n");
        let _ = writeln!(audit, "'Machine{id}.reaches' does not depend on any axioms");
    }
    let _ = writeln!(script, "end Machine{id}");
    Ok(())
}

pub(super) fn audit(path: &str, recheck: bool, report: &mut Json) -> Result<(), String> {
    let entries = report["entries"]
        .as_array()
        .ok_or("missing model entries")?;
    let binding = json!([
        report["semantic_model"],
        report["sources"],
        report["policy"],
        report["assumptions"],
        entries
            .iter()
            .map(|e| json!([e["name"], e["implementation"], e["graph"], e["inferred"]]))
            .collect::<Vec<_>>()
    ]);
    let digest = sha256(binding.to_string().as_bytes());
    let mut script = format!("{PRELUDE}\ndef sourceAndGraphDigest : String := \"{digest}\"\n");
    let mut expected = String::new();
    for (id, entry) in entries.iter().enumerate() {
        generate(entry, id, &mut script, &mut expected)?;
    }
    if script.len() > LIMIT || expected.is_empty() {
        return Err("empty or oversized state proof".into());
    }
    if recheck && proof::read_bounded(path, LIMIT as u64)? != script {
        return Err("artifact does not match regenerated source, policy and graph".into());
    }
    let version = proof::pinned_lean()?;
    let output = proof::run_lean(&script)?;
    if output.status.code() == Some(124) {
        report["status"] = json!("TIMEOUT");
    }
    proof::audit(&output, &expected)?;
    if !recheck {
        write_new(path, script.as_bytes())?;
    }
    report["tool_versions"]["lean"] = json!(version);
    report["proof_artifacts"] = json!([{"path":path,"sha256":sha256(script.as_bytes()),"binding":digest,"axioms":[],"theorems":expected.lines().count(),"scope":"induced graph with supplied predicate tables, excluding translation from source"}]);
    Ok(())
}
