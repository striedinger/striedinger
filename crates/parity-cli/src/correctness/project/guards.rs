use super::{Json, Snapshot, compiled, identity, json};
use crate::sha256;
use parity_core::ApplicationLinks;
use std::collections::BTreeMap;

type Span = [usize; 2];

fn span(value: &Json) -> Result<Span, String> {
    serde_json::from_value(value.clone()).map_err(|_| "missing guard range".into())
}

#[derive(PartialEq, Eq)]
enum Mode {
    Input,
    Setter,
    Receiver,
    Assignment,
    Pair,
}

struct Edit {
    range: Span,
    prefix: String,
    suffix: String,
    mode: Mode,
    shared: Vec<(Span, Span)>,
    site: Span,
    write: Span,
    kind: String,
}

impl Edit {
    fn target(&self, site: Span) -> Option<Span> {
        if self.site == site {
            return Some(self.write);
        }
        self.shared
            .iter()
            .find_map(|(s, w)| (*s == site).then_some(*w))
    }
}

fn materialize(site: Span, writes: &[Json]) -> Result<Option<Edit>, String> {
    let mut pending = writes.iter().filter(|w| w["output"] == "unknown");
    let Some(write) = pending.next() else {
        return Ok(None);
    };
    if pending.next().is_some() || write["operation"] != "escape" {
        return Ok(None);
    }
    let Some([dispatch]) = write["dispatch"].as_array().map(Vec::as_slice) else {
        return Ok(None);
    };
    let Some(input) = dispatch.get("array_input") else {
        return Ok(None);
    };
    Ok(Some(Edit {
        range: span(input)?,
        site,
        write: span(&write["span"])?,
        kind: "array".to_owned(),
        mode: Mode::Receiver,
        shared: vec![],
        prefix: r#"[...((v)=>{if(!Array.isArray(v))throw "Parity expected array";return v})(("#
            .to_owned(),
        suffix: "))]".into(),
    }))
}

fn guard(kind: &str, globals: bool) -> Option<(String, &'static str)> {
    Some(match kind {
        "string" | "number" | "boolean" | "bigint" => (format!("typeof v!==\"{kind}\""), "v"),
        "array" if globals => ("!Array.isArray(v)".into(), "[...v]"),
        "record" if globals => (
            "v===null||typeof v!==\"object\"||Array.isArray(v)".into(),
            "({...v})",
        ),
        "set" if globals => ("!(v instanceof Set)".into(), "new Set(v)"),
        _ => return None,
    })
}

fn setters(
    check: &Json,
    text: &str,
    globals: bool,
    kind: &str,
    writes: &[Json],
) -> Result<Vec<Edit>, String> {
    let site = span(&check["span"])?;
    if globals
        && kind == "string"
        && let Some(edit) = materialize(site, writes)?
    {
        return Ok(vec![edit]);
    }
    let Some((condition, result)) = guard(kind, globals) else {
        return Ok(vec![]);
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
            mode: Mode::Setter,
            shared: vec![],
        });
    }
    Ok(pending)
}

fn assertion(kind: &str, globals: bool, browser: bool) -> Option<String> {
    if globals {
        let method = match kind {
            "typed_array" => Some("Uint8Array.prototype.values.call(v)"),
            "promise" => Some("Promise.prototype.then.call(v,()=>{},()=>{})"),
            "blob" if browser => Some("Blob.prototype.slice.call(v,0,0)"),
            _ => None,
        };
        if let Some(check) = method {
            return Some(format!("((v)=>{{{check};return v}})"));
        }
    }
    let (condition, result) = guard(kind, globals)?;
    Some(format!(
        "((v)=>{{if({condition})throw \"Parity expected {kind}\";return {result}}})"
    ))
}

fn edits(check: &Json, text: &str, policy: &Json) -> Result<Vec<Edit>, String> {
    if check["reason"] != "unresolved_transition" {
        return Ok(vec![]);
    }
    let state = &check["state"];
    let kind = state["invariant"].as_str().unwrap_or_default();
    let writes = state["transitions"].as_array().ok_or("missing writes")?;
    let primitive = matches!(kind, "number" | "bigint" | "string" | "boolean");
    let nullable = state.get("initial_empty").is_some();
    let globals = policy["standard_globals"] == true
        && !writes
            .iter()
            .any(|w| w["output"] == "unknown" && w["shadowed_guard"] == true);
    if check["kind"] == "hook_state"
        && (nullable
            || !primitive
            || writes
                .iter()
                .any(|w| w["output"] == "unknown" && w["operation"] != "dispatch"))
    {
        return setters(check, text, globals, kind, writes);
    }
    let Some(assert) = assertion(kind, globals, policy["browser_globals"] == true) else {
        return Ok(vec![]);
    };
    let pair = writes
        .iter()
        .any(|w| w["operation"] == "pattern" && w["output"] == "unknown");
    let mut pending = vec![];
    for t in writes {
        if t["output"] != "unknown" {
            continue;
        }
        match t["operation"].as_str() {
            Some("=" | "dispatch") => (),
            Some("+=") if kind == "number" || !nullable && kind == "bigint" => (),
            Some("pattern") if primitive && policy["standard_collections"] == true => (),
            _ => return Ok(vec![]),
        }
        if t.get("input_span").is_none() {
            return Ok(vec![]);
        }
        let (mode, prefix) = if t["operation"] == "pattern" {
            (
                Mode::Pair,
                format!("(([a,b])=>[{assert}(a),{assert}(b)])(("),
            )
        } else {
            let mode = if nullable || !primitive || pair {
                Mode::Assignment
            } else {
                Mode::Input
            };
            (mode, format!("{assert}(("))
        };
        pending.push(Edit {
            range: span(&t["input_span"])?,
            suffix: "))".into(),
            mode,
            shared: vec![],
            site: span(&check["span"])?,
            write: span(&t["span"])?,
            prefix,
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
    policy: &Json,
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
            let group = edits(check, text, policy)?;
            remaining = remaining
                .checked_sub(group.len())
                .ok_or("guard limit exceeded")?;
            changes.extend(group);
        }
        if changes.is_empty() {
            continue;
        }
        changes.sort_unstable_by_key(|e| e.range);
        changes.dedup_by(|next, first| {
            if !matches!(first.mode, Mode::Receiver | Mode::Pair)
                || next.mode != first.mode
                || next.range != first.range
                || next.prefix != first.prefix
            {
                return false;
            }
            first.shared.push((next.site, next.write));
            true
        });
        if changes
            .iter()
            .any(|e| e.mode == Mode::Pair && e.shared.len() != 1)
        {
            continue;
        }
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

fn validate_receiver(old: &Json, new: &Json, edit: &Edit, changes: &[Edit]) -> Result<(), String> {
    let Some([dispatch]) = new["dispatch"].as_array().map(Vec::as_slice) else {
        return Err("ambiguous guarded dispatch".into());
    };
    let expected = shift(edit.range, changes);
    let sources = dispatch["matched_row"]["sources"]
        .as_array()
        .ok_or("missing guarded row sources")?;
    if old["dispatch"][0]["array_input"] != json!(edit.range)
        || new["output"] != "string"
        || !sources
            .iter()
            .any(|step| step[1] == json!(expected) && step[2] == "fresh")
    {
        return Err("missing regenerated array witness".into());
    }
    Ok(())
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
        if !changes.iter().any(|e| e.target(pos).is_some()) {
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
                .find(|e| e.mode == Mode::Setter && e.site == pos && e.write == write)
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
            if let Some(edit) = changes
                .iter()
                .find(|e| e.mode == Mode::Receiver && e.target(pos) == Some(write))
            {
                validate_receiver(old, new, edit, changes)?;
                continue;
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
            .filter_map(|edit| edit.target(pos).map(|write| (edit, write)))
            .map(|(edit, write)| {
                if edit.mode != Mode::Input {
                    let mut admitted = vec![&c["state"]["invariant"]];
                    if c["state"]["initial_empty"].is_string() {
                        admitted.push(&c["state"]["initial_empty"]);
                    }
                    return json!({"result_of":write,"admitted":admitted});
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
    runtime: ApplicationLinks<'_>,
) -> Result<(), String> {
    let status = report["status"].take();
    report["status"] = if status == "VIOLATED" {
        json!("VIOLATED")
    } else {
        json!("INCONCLUSIVE")
    };
    let original = &report["project"]["modules"];
    let changes = rewrite(&mut emitted, original, &report["policy"])?;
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
            let edit = evidence.last_mut().ok_or("missing guard edit")?;
            match e.mode {
                Mode::Setter => edit["mode"] = json!("setter"),
                Mode::Receiver | Mode::Pair => {
                    edit["mode"] = json!(if e.mode == Mode::Receiver {
                        "receiver"
                    } else {
                        "pair"
                    });
                    edit["shared"] = json!(e.shared);
                }
                Mode::Assignment => edit["mode"] = json!("assignment"),
                Mode::Input => (),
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
        "effect":"Input and assignment guards may reject valid values or updaters. Pair guards check both values before either write. Brand checks may allocate, throw, run species constructors and attach Promise handlers that change rejection handling. Structured array and record assignments copy their payload and can change identity, prototypes and iteration. Setter adapters check data or updater results, may throw on resets, change callback identity and timing, and shallow-copy structured payloads. Receiver guards require an array and materialize a fresh copy. They can change iteration, holes, allocation and error behavior. No equivalence or original-site credit."});
    report["status"] = status;
    Ok(())
}
