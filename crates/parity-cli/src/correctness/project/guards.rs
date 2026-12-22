use super::{Json, Snapshot, compiled, identity, json};
use crate::sha256;
use parity_core::ApplicationRuntime;
use std::collections::BTreeMap;

type Span = [usize; 2];

fn span(value: &Json) -> Result<Span, String> {
    serde_json::from_value(value.clone()).map_err(|_| "missing guard range".into())
}

struct Edit {
    range: Span,
    prefix: String,
    suffix: String,
    adapter: bool,
    site: Span,
    write: Span,
    kind: String,
}

fn setters(
    check: &Json,
    text: &str,
    globals: bool,
    kind: &str,
    writes: &[Json],
) -> Result<Vec<Edit>, String> {
    let site = span(&check["span"])?;
    let (condition, result) = match kind {
        "string" | "number" | "boolean" | "bigint" => (format!("typeof v!==\"{kind}\""), "v"),
        "array" if globals => ("!Array.isArray(v)".into(), "[...v]"),
        "record" if globals => (
            "v===null||typeof v!==\"object\"||Array.isArray(v)".into(),
            "({...v})",
        ),
        "set" if globals => ("!(v instanceof Set)".into(), "new Set(v)"),
        _ => return Ok(vec![]),
    };
    let mut pending = vec![];
    for t in writes.iter().filter(|w| w["output"] == "unknown") {
        let range = span(&t["span"])?;
        let name = text.get(range[0]..range[1]).ok_or("invalid setter range")?;
        if name.len() > 128 || name.contains('\\') || matches!(name, "Set" | "Array") {
            return Ok(vec![]);
        }
        let key = match (t["operation"].as_str(), t["setter_use"].as_str()) {
            (Some("escape"), Some("shorthand")) if name == "__proto__" => format!("[\"{name}\"]:"),
            (Some("escape"), Some("shorthand")) => format!("{name}:"),
            (Some("escape"), Some("value")) | (Some("update" | "dispatch"), _) => String::new(),
            _ => return Ok(vec![]),
        };
        let arg = if name == "a" { "action" } else { "a" };
        let prefix = format!("{key}({arg}=>");
        let suffix = format!(
            "(p=>((v)=>{{if({condition})throw \"Parity expected {kind}\";return {result}}})(typeof {arg}===\"function\"?{arg}(p):{arg})))"
        );
        pending.push(Edit {
            range,
            site,
            write: range,
            kind: kind.to_owned(),
            prefix,
            suffix,
            adapter: true,
        });
    }
    Ok(pending)
}

fn edits(check: &Json, text: &str, globals: bool) -> Result<Vec<Edit>, String> {
    if check["reason"] != "unresolved_transition" {
        return Ok(vec![]);
    }
    let state = &check["state"];
    let kind = state["invariant"].as_str().unwrap_or_default();
    let writes = state["transitions"].as_array().ok_or("missing writes")?;
    if check["kind"] == "hook_state"
        && writes
            .iter()
            .any(|w| w["operation"] == "escape" && w["output"] == "unknown")
    {
        return setters(check, text, globals, kind, writes);
    }
    if state.get("initial_empty").is_some()
        || !matches!(kind, "number" | "bigint" | "string" | "boolean")
    {
        return Ok(vec![]);
    }
    let mut pending = vec![];
    for t in writes {
        if t["output"] != "unknown" {
            continue;
        }
        match t["operation"].as_str() {
            Some("=" | "dispatch") => (),
            Some("+=") if matches!(kind, "number" | "bigint") => (),
            _ => return Ok(vec![]),
        }
        if t.get("input_span").is_none() {
            return Ok(vec![]);
        }
        pending.push(Edit {
            range: span(&t["input_span"])?,
            suffix: "))".into(),
            adapter: false,
            site: span(&check["span"])?,
            write: span(&t["span"])?,
            prefix: format!(
                "((v)=>{{if(typeof v!==\"{kind}\")throw \"Parity expected {kind}\";return v}})(("
            ),
            kind: kind.to_owned(),
        });
    }
    Ok(pending)
}

fn apply(text: &str, changes: &[Edit]) -> Result<String, String> {
    let mut out = String::new();
    let mut cursor = 0;
    for e in changes {
        let [start, end] = e.range;
        out.push_str(text.get(cursor..start).ok_or("overlapping guard ranges")?);
        let input = text
            .get(start..end)
            .ok_or("invalid guard expression range")?;
        out.push_str(&e.prefix);
        out.push_str(input);
        out.push_str(&e.suffix);
        cursor = end;
    }
    out.push_str(&text[cursor..]);
    Ok(out)
}

fn shift([start, end]: Span, changes: &[Edit]) -> Span {
    let offset = |pos| {
        changes
            .iter()
            .filter(|e| e.range[1] <= pos)
            .map(|e| e.prefix.len() + e.suffix.len())
            .sum::<usize>()
    };
    [start + offset(start), end + offset(end)]
}

fn rewrite(
    snapshot: &mut Snapshot,
    modules: &Json,
    globals: bool,
) -> Result<BTreeMap<String, Vec<Edit>>, String> {
    let mut plan = BTreeMap::new();
    let mut remaining = 4096_usize;
    for (path, module) in modules.as_object().ok_or("missing project modules")? {
        let file = snapshot.files.get_mut(path).ok_or("missing emitted file")?;
        let Ok((_, text)) = file.source.as_mut() else {
            continue;
        };
        let mut changes = vec![];
        for check in module["checks"].as_array().ok_or("missing checks")? {
            let group = edits(check, text, globals)?;
            remaining = remaining
                .checked_sub(group.len())
                .ok_or("guard limit exceeded")?;
            changes.extend(group);
        }
        if changes.is_empty() {
            continue;
        }
        changes.sort_unstable_by_key(|e| e.range);
        let candidate = apply(text, &changes)?;
        if candidate.len() > 65536 {
            return Err("guarded module exceeds 64 KiB".into());
        }
        file.digest = sha256(candidate.as_bytes());
        *text = candidate;
        plan.insert(path.clone(), changes);
    }
    Ok(plan)
}

fn states(module: &Json) -> Result<BTreeMap<Span, &Json>, String> {
    let mut states = BTreeMap::new();
    for c in module["checks"].as_array().ok_or("missing module checks")? {
        if c.get("state").is_some() && states.insert(span(&c["span"])?, c).is_some() {
            return Err("ambiguous state site".into());
        }
    }
    Ok(states)
}

fn validate(original: &Json, candidate: &Json, changes: &[Edit]) -> Result<Vec<Json>, String> {
    let before = states(original)?;
    let after = states(candidate)?;
    if before.len() != after.len() {
        return Err("guarded state inventory changed".into());
    }
    let mut checked = vec![];
    for (pos, c) in before {
        let mapped = shift(pos, changes);
        let next = after.get(&mapped).ok_or("lost guarded state site")?;
        if next["kind"] != c["kind"]
            || (c["status"] != "UNSUPPORTED" && c["status"] != next["status"])
            || (next["status"] == "VIOLATED" && c["status"] != "VIOLATED")
        {
            return Err(format!(
                "guard changed a prior verdict or introduced a policy violation at {pos:?}"
            ));
        }
        if !changes.iter().any(|e| e.site == pos) {
            continue;
        }
        if next["status"] != "MODEL_CHECKED"
            || next["state"]["initial_empty"] != c["state"]["initial_empty"]
            || next["state"]["invariant"] != c["state"]["invariant"]
        {
            return Err("guarded site failed reanalysis".into());
        }
        let writes = next["state"]["transitions"]
            .as_array()
            .ok_or("missing guarded writes")?;
        let prior = c["state"]["transitions"]
            .as_array()
            .ok_or("missing original writes")?;
        if prior.len() != writes.len() {
            return Err("guard changed the number of writes".into());
        }
        for (old, new) in prior.iter().zip(writes) {
            let write = span(&old["span"])?;
            let moved = shift(write, changes);
            if let Some(edit) = changes
                .iter()
                .find(|e| e.adapter && e.site == pos && e.write == write)
            {
                let raw = [moved[0] + edit.prefix.len(), moved[1] - edit.suffix.len()];
                if new["span"] != json!(raw)
                    || new["operation"] != "update"
                    || new["output"] != c["state"]["invariant"]
                    || new["status"] != "PRESERVES"
                    || new["input_span"] != json!([raw[1] + 1, moved[1] - 2])
                {
                    return Err("unverified setter adapter".into());
                }
                continue;
            }
            if new["span"] != json!(moved)
                || new["operation"] != old["operation"]
                || new["status"] != "PRESERVES"
            {
                return Err("lost guarded write".into());
            }
            if old["output"] == "unknown" {
                let input = shift(span(&old["input_span"])?, changes);
                if new["input_span"] != json!(input) || new["output"] != c["state"]["invariant"] {
                    return Err("guard did not establish the expected input range and kind".into());
                }
            }
        }
        let obligations = changes
            .iter()
            .filter(|e| e.site == pos)
            .map(|edit| {
                if edit.adapter {
                    let mut admitted = vec![edit.kind.as_str()];
                    if let Some(empty) = c["state"]["initial_empty"].as_str() {
                        admitted.push(empty);
                    }
                    return json!({"result_of":edit.write,"admitted":admitted});
                }
                let addition = prior
                    .iter()
                    .any(|t| t["span"] == json!(edit.write) && t["operation"] == "+=");
                let admitted = if addition && edit.kind == "number" {
                    vec!["number", "boolean", "null", "undefined"]
                } else {
                    vec![edit.kind.as_str()]
                };
                json!({"input":edit.range,"write":edit.write,"admitted":admitted})
            })
            .collect::<Vec<_>>();
        checked.push(json!({"site":pos,"requires":obligations,"candidate":next}));
    }
    Ok(checked)
}

pub(super) fn plan(
    tree: &Snapshot,
    mut emitted: Snapshot,
    report: &mut Json,
    options: compiled::Options,
    runtime: ApplicationRuntime<'_>,
) -> Result<(), String> {
    let status = report["status"].take();
    report["status"] = if status == "VIOLATED" {
        json!("VIOLATED")
    } else {
        json!("INCONCLUSIVE")
    };
    let original = &report["project"]["modules"];
    let changes = rewrite(
        &mut emitted,
        original,
        report["policy"]["standard_globals"] == true,
    )?;
    let project = compiled::inspect(
        tree,
        &emitted,
        report.get("packages").is_some(),
        Some(options),
        runtime,
    )?;
    let mut modules = BTreeMap::new();
    let mut count = 0;
    let mut total = 0;
    for (path, m) in project.modules() {
        let edits = changes.get(path).map_or(&[][..], Vec::as_slice);
        let before = &original[path];
        let checks = validate(before, &json!(m), edits)?;
        if edits.is_empty() {
            continue;
        }
        count += checks.len();
        total += edits.len();
        let file = &emitted.files[path];
        let mut evidence = vec![];
        let mut offset = 0;
        for e in edits {
            let start = e.range[0] + offset;
            offset += e.prefix.len() + e.suffix.len();
            evidence.push(
                json!({"site":e.site,"write":e.write,"input":e.range,"kind":e.kind,
                "candidate_input":[start,e.range[1]+offset],"prefix":e.prefix,"suffix":e.suffix}),
            );
            if e.adapter {
                evidence.last_mut().ok_or("missing adapter edit")?["mode"] = json!("setter");
            }
        }
        modules.insert(path,json!({"original_sha256":before["sha256"],"candidate_sha256":file.digest,"edits":evidence,"sites":checks}));
    }
    if modules.len() != changes.len()
        || Some(project.modules().len()) != original.as_object().map(serde_json::Map::len)
    {
        return Err("guarded module inventory changed".into());
    }
    report["state_guards"] = json!({"scope":"GUARDED_CANDIDATE_ONLY","candidate_sha256":identity(&emitted),"sites":count,"writes":total,"modules":modules,
        "effect":"Input guards may reject valid values or updaters. Setter adapters check data or updater results, may throw on resets, change callback identity and timing, and shallow-copy structured payloads. No equivalence or original-site credit."});
    report["status"] = status;
    Ok(())
}
