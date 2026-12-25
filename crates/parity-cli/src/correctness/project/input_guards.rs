use super::{Json, Snapshot, compiled, identity, json};
use parity_core::{ApplicationLinks, CompiledProject};
use std::collections::BTreeMap;

type Span = [u32; 2];
type Targets = BTreeMap<String, BTreeMap<Span, BTreeMap<String, String>>>;
type Edits = BTreeMap<Span, (String, String)>;

fn targets(analysis: &Json) -> Result<Targets, String> {
    let mut found = Targets::new();
    for entries in analysis["modules"]
        .as_object()
        .ok_or("missing parameter analysis")?
        .values()
    {
        for item in entries.as_array().ok_or("missing parameter entries")? {
            let check = &item["check"];
            if check["status"] != "MODEL_CHECKED" {
                continue;
            }
            for list in [&check["sources"], &check["state"]["sources"]] {
                for fact in list
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter(|s| s["rule"] == "parameter_domain")
                {
                    let module = fact["module"].as_str().ok_or("missing parameter module")?;
                    let span = serde_json::from_value(fact["span"].clone())
                        .map_err(|_| "invalid parameter range")?;
                    let [name, kind]: [String; 2] = serde_json::from_value(fact["domain"].clone())
                        .map_err(|_| "invalid domain")?;
                    found
                        .entry(module.to_owned())
                        .or_default()
                        .entry(span)
                        .or_default()
                        .insert(name, kind);
                }
            }
        }
    }
    Ok(found)
}

fn rewrite(
    snapshot: &mut Snapshot,
    report: &Json,
) -> Result<(BTreeMap<String, Edits>, Json), String> {
    let arrays = report["policy"]["standard_globals"] == true
        && report["policy"]["standard_collections"] == true;
    let mut changes = BTreeMap::new();
    let mut evidence = BTreeMap::new();
    let mut budget = 4096usize;
    for (path, facts) in targets(&report["parameter_analysis"])? {
        let file = snapshot
            .files
            .get_mut(&path)
            .ok_or("unknown parameter source")?;
        let (_, text) = file.source.as_mut().map_err(|_| "missing emitted module")?;
        let edits = CompiledProject::input_guards(text, &facts, arrays)?;
        if edits.is_empty() {
            continue;
        }
        budget = budget
            .checked_sub(edits.len())
            .ok_or("input guard edit budget exceeded")?;
        let mut output = String::new();
        let mut cursor = 0;
        let mut operations = vec![];
        for (&[lo, hi], (prefix, suffix)) in &edits {
            output.push_str(
                text.get(cursor..lo as usize)
                    .ok_or("overlapping input guards")?,
            );
            output.push_str(prefix);
            output.push_str(
                text.get(lo as usize..hi as usize)
                    .ok_or("invalid guard range")?,
            );
            output.push_str(suffix);
            cursor = hi as usize;
            operations.push(json!({"span":[lo,hi],"prefix":prefix,"suffix":suffix}));
        }
        output.push_str(&text[cursor..]);
        if output.len() > 65536 {
            return Err(format!("guarded module exceeds 64 KiB: {path}"));
        }
        let digest = crate::sha256(output.as_bytes());
        evidence.insert(
            path.clone(),
            json!({"original_sha256":file.digest,"candidate_sha256":digest,"changes":operations}),
        );
        *text = output;
        file.digest = digest;
        changes.insert(path, edits);
    }
    Ok((changes, json!(evidence)))
}

fn relocate([start, end]: Span, edits: &Edits) -> Span {
    let mut result = [start, end];
    for (&[lo, hi], (prefix, suffix)) in edits {
        if lo >= end {
            break;
        }
        let pre = u32::try_from(prefix.len()).expect("bounded guard");
        let post = u32::try_from(suffix.len()).expect("bounded guard");
        if lo <= start {
            result[0] += pre;
        }
        if hi <= start {
            result[0] += post;
        }
        result[1] += pre;
        if hi <= end {
            result[1] += post;
        }
    }
    result
}

fn validate(
    before: &CompiledProject<'_>,
    after: &CompiledProject<'_>,
    changes: &BTreeMap<String, Edits>,
    analysis: &Json,
) -> Result<(usize, Json), String> {
    if !before.modules().keys().eq(after.modules().keys()) {
        return Err("input guard modules changed".into());
    }
    let mut verified = 0;
    let mut modules = BTreeMap::new();
    let empty = Edits::new();
    for (path, module) in before.modules() {
        let edits = changes.get(path).unwrap_or(&empty);
        let checks = &after.modules()[path].checks;
        if checks.len() != module.checks.len() {
            return Err(format!("input guard check inventory changed in {path}"));
        }
        let mut entries = vec![];
        for (index, (old, new)) in module.checks.iter().zip(checks).enumerate() {
            if old.kind != new.kind
                || old.emitted_span().map(|s| relocate(s, edits)) != new.emitted_span()
                || (old.status != "UNSUPPORTED" && new.status != old.status)
                || (new.status == "VIOLATED" && old.status != "VIOLATED")
            {
                return Err(format!(
                    "input guard check changed in {path} at {index} {} {:?} {} -> {:?} {}",
                    old.kind,
                    old.emitted_span(),
                    old.status,
                    new.emitted_span(),
                    new.status
                ));
            }
            if old.status != "UNSUPPORTED" || new.status != "MODEL_CHECKED" {
                continue;
            }
            let Some(item) = analysis["modules"][path].as_array().and_then(|a| {
                a.iter()
                    .find(|v| v["index"] == index && v["check"]["status"] == "MODEL_CHECKED")
            }) else {
                continue;
            };
            let candidate = json!(new);
            let state = &item["check"]["state"];
            if !state.is_null()
                && (state["invariant"] != candidate["state"]["invariant"]
                    || state["transitions"].as_array().map(Vec::len)
                        != candidate["state"]["transitions"].as_array().map(Vec::len))
            {
                continue;
            }
            entries.push(json!({"index":index,"check":candidate}));
            verified += 1;
        }
        if !entries.is_empty() {
            modules.insert(path, entries);
        }
    }
    Ok((verified, json!(modules)))
}

pub(super) fn plan(
    tree: &Snapshot,
    emitted: &Snapshot,
    report: &mut Json,
    options: Option<compiled::Options>,
    runtime: ApplicationLinks<'_>,
    before: &CompiledProject<'_>,
) -> Result<(), String> {
    let mut candidate = emitted.clone();
    let (changes, edits) = std::thread::scope(|scope| {
        std::thread::Builder::new()
            .stack_size(256 * 1024 * 1024)
            .spawn_scoped(scope, || rewrite(&mut candidate, report))
            .map_err(|e| e.to_string())?
            .join()
            .map_err(|_| "input guard worker failed")?
    })?;
    let after = compiled::inspect(
        tree,
        &candidate,
        report.get("packages").is_some(),
        options,
        ApplicationLinks {
            parameter_domains: None,
            ..runtime
        },
    )?;
    let analysis = &report["parameter_analysis"];
    let (verified, modules) = validate(before, &after, &changes, analysis)?;
    let remaining = analysis["verified"]
        .as_u64()
        .ok_or("invalid input guard count")?
        - verified as u64;
    report["input_guards"] = json!({"scope":"GUARDED_CANDIDATE_ONLY","candidate_sha256":identity(&candidate),"edits":edits,"modules":modules,"verified":verified,"remaining":remaining});
    report["limitations"].as_array_mut().expect("array").push(json!("Input guard evidence applies only to the separately rechecked emitted candidate without parameter domains. Guards may throw and change behavior. Accepted checks establish neither reachability nor equivalence or caller compliance. The original verdict is unchanged."));
    Ok(())
}
