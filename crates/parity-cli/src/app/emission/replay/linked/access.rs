use super::{Json, Trial, json, receipt, sha256};

pub(super) const METHOD: &str = "linked_exec_replay";

pub(super) fn plan(texts: &[&str]) -> Option<(Json, Json)> {
    if !texts.iter().all(|s| s.contains('/')) || !texts.iter().any(|s| s.contains('u')) {
        return None;
    }
    let targets = parity_core::exec_targets([texts[0], texts[1]]);
    (!targets.is_empty()).then(|| (json!({"targets":targets}), json!({})))
}

fn traces(runs: &Json) -> Option<(Vec<bool>, [bool; 2])> {
    let left = runs[0][0].as_str()?;
    let right = runs[0][1].as_str()?;
    if !(1..=4).contains(&left.len())
        || left.len() != right.len()
        || !left
            .bytes()
            .chain(right.bytes())
            .all(|b| matches!(b, b'0' | b'1'))
    {
        return None;
    }
    let last = left.len() - 1;
    if left == right
        || left[..last] != right[..last]
        || *runs != json!([[left, right], [right, left], [left, right], [right, left]])
    {
        return None;
    }
    let prior = left[..last].bytes().map(|b| b == b'1').collect();
    Some((prior, [left.ends_with('1'), right.ends_with('1')]))
}

fn arguments(targets: &[Json], index: usize, item: &Json, evidence: &mut Json) -> Option<()> {
    let selected = targets.get(index)?;
    let arity = usize::try_from(selected["arity"].as_u64()?).ok()?;
    if let Some(record) = item.get("record") {
        let i = usize::try_from(record.as_u64()?).ok()?;
        let hint = selected["records"].as_array()?.get(i)?;
        let key = hint["key"].as_str()?;
        let earlier: usize = targets[..index]
            .iter()
            .filter_map(|t| t["records"].as_array())
            .map(Vec::len)
            .sum();
        if arity != 1 || earlier + i >= 8 || item["input"] != json!({(key):"a"}) {
            return None;
        }
        let inputs = json!([item["input"]]);
        let mut plan = hint.clone();
        plan["inputs_sha256"] = json!(sha256(&serde_json::to_vec(&inputs).ok()?));
        evidence["record_input"] = plan;
        evidence["inputs"] = inputs;
    } else {
        let input = item["input"].as_str()?;
        if !matches!(input, "a" | "") || (arity == 0 && !input.is_empty()) {
            return None;
        }
        evidence["inputs"] = json!(vec![input; arity]);
    }
    Some(())
}

pub(super) fn confirm(t: Trial, item: &Json) -> Option<Json> {
    let n = usize::try_from(item["target"].as_u64()?).ok()?;
    let targets = t.input["targets"].as_array()?;
    let selected = targets.get(n)?;
    let (prior, forward) = traces(&item["runs"])?;
    let mut evidence = t.evidence;
    evidence["export"] = selected["export"].clone();
    evidence["declarations"] = selected["declarations"].clone();
    arguments(targets, n, item, &mut evidence)?;
    evidence["property"] = json!("exec");
    evidence["forwarded_unicode"] = json!(prior);
    evidence["escaped_unicode"] = json!(forward);
    evidence["runs"] = item["runs"].clone();
    Some(evidence)
}

pub(super) fn evidence() -> Json {
    let mut evidence = receipt("parity.linked-exec-replay.v3");
    evidence["scope"] = json!(
        "A direct call after initialization of a closed local Git module graph. No production or caller reachability guarantee."
    );
    evidence["input_domain"] = json!(
        "Undefined this, recorded primitive strings or one fresh ordinary object with a single own writable enumerable configurable string property valued a. Install the same inherited exec getter after evaluation. Return the captured intrinsic for the recorded prefix, then throw a private token selected by the intrinsic RegExp unicode getter."
    );
    evidence["observable_equivalence"] = json!(
        "Identity of the escaping token after one to four getter invocations with a common Unicode prefix. The traces must differ only on the final read and repeat under both graphs in both orders."
    );
    evidence["trusted_computing_base"] = json!([
        "Git snapshots, SHA-256, TypeScript emission, Oxc and Parity module resolution",
        "Captured RegExp intrinsics and exception transport",
        "QuickJS WebAssembly, Emscripten, Node isolation and replay worker"
    ]);
    evidence["linker"] = json!({"abstract_rule":{"theorem":"Parity.LinkedExec.crossed","checked_during_emission":false,"sha256":sha256(include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/../parity-core/proofs/LinkedExec.lean")))},
        "targets":8,"arity":6,"strings":["a",""],"max_reads_per_call":4,"record_inputs":{"per_pair":8,"arity":1,"value":"a","helper_hops":1,"positions":8,"calls":8,"keys_per_slot":8},"installation":"after_evaluation"});
    evidence
}

#[cfg(test)]
mod tests {
    use super::{arguments, json, traces};

    #[test]
    fn record_arguments_must_match_the_scheduled_probe() {
        let target = json!({"arity":1,"records":[{"key":"q"}]});
        let item = json!({"record":0,"input":{"q":"a"}});
        for invalid in [
            json!({"record":1,"input":{"q":"a"}}),
            json!({"record":0,"input":{"j":"a"}}),
            json!({"record":0,"input":{"q":"a","n":"a"}}),
            json!({"input":{"q":"a"}}),
        ] {
            assert!(
                arguments(std::slice::from_ref(&target), 0, &invalid, &mut json!({})).is_none()
            );
        }
        let mut targets = vec![target; 9];
        assert!(arguments(&targets, 8, &item, &mut json!({})).is_none());
        assert!(arguments(&targets, 7, &item, &mut json!({})).is_some());
        targets[0]["arity"] = json!(2);
        assert!(arguments(&targets, 0, &item, &mut json!({})).is_none());
    }

    #[test]
    fn both_graphs_must_confirm_the_same_first_unequal_read() {
        let runs = |a: &str, b: &str| json!([[a, b], [b, a], [a, b], [b, a]]);
        for (a, b) in [("0", "1"), ("11", "10"), ("1010", "1011")] {
            let (prior, bits) = traces(&runs(a, b)).unwrap();
            assert_eq!(prior.len() + 1, a.len());
            assert_eq!(bits, [a.ends_with('1'), b.ends_with('1')]);
            let mut stale = runs(a, b);
            stale[3][1] = json!(b);
            assert!(traces(&stale).is_none());
        }
        for (a, b) in [
            ("", ""),
            ("0", "0"),
            ("0", "01"),
            ("00", "11"),
            ("00000", "00001"),
            ("π", "11"),
            ("01", "02"),
        ] {
            assert!(traces(&runs(a, b)).is_none());
        }
    }
}
