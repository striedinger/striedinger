use super::{
    Instant, Json, MAX_TRIALS, Snapshot, execute, json, receipt, record_witnesses, sources,
};
use parity_core::capture_trial;

struct Trial {
    index: usize,
    request: Json,
}

fn trial(outputs: &[Snapshot; 2], index: usize, row: &Json) -> Option<Trial> {
    if row["method"] != "selector" || row["status"] != "UNSUPPORTED" {
        return None;
    }
    let path = row["runtime_path"].as_str()?;
    let modules = sources(outputs, path, &row["emitted_sha256"], row).ok()?;
    let plan = capture_trial([modules[0], modules[1]])?;
    Some(Trial {
        index,
        request: json!({"name":plan.export,"inputs":plan.inputs,"sites":plan.sites,"sources":modules}),
    })
}

fn confirm(trials: &[Trial], changes: &mut [Json], receipt: &mut Json) -> Result<(), String> {
    let work: Vec<_> = trials.iter().map(|t| &t.request).collect();
    let output = execute(&json!({"captures":work}), receipt)?;
    let results = output["results"]
        .as_array()
        .filter(|r| r.len() == trials.len())
        .ok_or("Missing capture results")?;
    let mut witnesses = Vec::new();
    for (t, observed) in trials.iter().zip(results) {
        if observed.is_null() {
            continue;
        }
        let request = &t.request;
        if !request["inputs"]
            .as_array()
            .is_some_and(|inputs| inputs.contains(&observed["input"]))
            || observed["original"] == observed["candidate"]
            || !["original", "candidate"].iter().all(|&k| {
                let value = &observed[k];
                value == &json!({"kind":"null"})
                    || (value["kind"] == "match"
                        && value["input"] == observed["input"]
                        && value["values"].is_array())
            })
        {
            return Err("Inconsistent capture witness".into());
        }
        let mut result = observed.clone();
        result["sites"] = request["sites"].clone();
        result["export"] = request["name"].clone();
        witnesses.push((t.index, result));
    }
    record_witnesses("capture_replay", witnesses, changes, receipt, &output)
}

pub(in crate::app::emission) fn run(
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    report: &mut Json,
) {
    match report["semantic_model"].as_str() {
        Some("isolated-esm-runtime-v3")
            if report["string_probes"]["status"] != "NOT_EQUIVALENT"
                || report["string_replay"]["status"] == "NOT_EQUIVALENT" => {}
        Some("isolated-esm-regexp-v1") => {}
        _ => return,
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
    let mut receipt = receipt("parity.capture-replay.v1");
    receipt["scope"] = json!(
        "One direct synchronous export call per confirmed pair of complete emitted modules, fresh standard realms. No caller reachability or application claim."
    );
    receipt["input_domain"] = json!(
        "Undefined this and one primitive string encoded as UTF-16 units. Search up to 64 inputs of at most 64 units per module pair."
    );
    receipt["observable_equivalence"] = json!(
        "Null or match with UTF-16 index and input, full match, up to 16 numbered captures and ordered named captures. Distinguish undefined from empty strings."
    );
    receipt["trusted_computing_base"] = json!([
        "Oxc strict ESM and regular expression parsing, Parity binding and direct call extraction",
        "Node RegExp and UTF-16 prediction, QuickJS execution and independent guest projection, WebAssembly isolation and pinned worker"
    ]);
    if let Err(reason) = confirm(&trials, changes, &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report["capture_replay"] = receipt;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requires_the_actual_module_and_all_own_capture_fields() {
        let bodies = [
            "return /(a)?(.)/u.exec(x)",
            "return /(a)?(.)/.exec(x)",
            "return null",
            "throw 1",
            "while(true) {}",
            "const m=/(a)?(.)/u.exec(x);delete m[1];return m",
            "const m=/(a)?(.)/u.exec(x);m[1]='';return m",
            "const m=/(a)?(.)/u.exec(x);m.index=1;return m",
            "const m=/(a)?(.)/u.exec(x);delete m.groups;return m",
            "const m=/(a)?(.)/u.exec(x);Object.defineProperty(m,'input',{get:()=>x});return m",
        ];
        let pairs: Vec<_> = bodies.iter().map(|body| {
            let source = format!("export function f(x){{{body}}}");
            json!({"sources":["export function f(x){return /(a)?(.)/.exec(x)}",source],
                "name":"f","inputs":[[55296,56320]],"sites":[{"text":"(a)?(.)","flags":""},{"text":"(a)?(.)","flags":"u"}]})
        }).collect();
        let output = execute(&json!({"captures":pairs}), &mut json!({})).unwrap();
        let outcomes = output["results"].as_array().unwrap();
        assert_eq!(outcomes.len(), bodies.len());
        assert_eq!(
            outcomes[0]["original"]["values"][2]["units"],
            json!([55296])
        );
        assert_eq!(
            outcomes[0]["candidate"]["values"][2]["units"],
            json!([55296, 56320])
        );
        assert!(outcomes[1..].iter().all(Json::is_null));
    }
}
