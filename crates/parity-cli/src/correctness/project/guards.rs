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
    Destructure,
    Seed,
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
    browser: bool,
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
    let Some(assert) = assertion(kind, globals, browser) else {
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
        let suffix = format!("(p=>{assert}(typeof {arg}===\"function\"?{arg}(p):{arg})))");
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
            "map" => Some("Map.prototype.has.call(v,0)"),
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

pub(super) fn options<'a>(
    combined: bool,
    domains: bool,
    rest: &mut &'a [String],
) -> Result<Option<(Option<&'a str>, bool)>, String> {
    if !combined || !super::take_flag(rest, "--plan-state-guards") {
        return Ok(None);
    }
    if domains {
        return Err("plan state guards separately from parameter assumptions".into());
    }
    let hints = if super::take_flag(rest, "--state-hints") {
        let (file, tail) = rest
            .split_first()
            .filter(|(f, _)| !f.is_empty() && !f.starts_with("--"))
            .ok_or("expected state hint path")?;
        *rest = tail;
        Some(file.as_str())
    } else {
        None
    };
    Ok(Some((
        hints,
        super::take_flag(rest, "--guard-destructuring"),
    )))
}

pub(super) struct Suggestions {
    patterns: BTreeMap<String, Vec<(Span, Span)>>,
    digest: Option<String>,
    sites: BTreeMap<String, BTreeMap<Span, Proposal>>,
}

struct Proposal {
    kind: Option<String>,
    seed: Option<(Span, bool)>,
}

pub(super) fn suggestions(
    tree: &Snapshot,
    emitted: &Snapshot,
    project: &parity_core::CompiledProject<'_>,
    path: Option<&str>,
    guard_calls: bool,
) -> Result<Suggestions, String> {
    let mut patterns = BTreeMap::<String, Vec<(Span, Span)>>::new();
    if guard_calls {
        for (key, module) in project.modules() {
            for check in &module.checks {
                for range in check.destructuring_inputs() {
                    let site = check.emitted_span().ok_or("missing call range")?;
                    patterns
                        .entry(key.clone())
                        .or_default()
                        .push((site.map(|n| n as usize), range.map(|n| n as usize)));
                }
            }
        }
    }
    let mut sites = BTreeMap::new();
    let Some(path) = path else {
        return Ok(Suggestions {
            patterns,
            digest: None,
            sites,
        });
    };
    let data = crate::proof::read_bounded(path, 8 * 1024 * 1024)?;
    let hints: Json = serde_json::from_str(&data).map_err(|_| "invalid state hints")?;
    let files = hints
        .as_object()
        .ok_or("expected state hints by source file")?;
    for (key, module) in project.modules() {
        let file = &tree.files[key];
        let Some(hint) = files.get(&file.path) else {
            continue;
        };
        if hint["sha256"] != file.digest {
            return Err(format!("stale state hints for {}", file.path));
        }
        let bindings = hint["bindings"]
            .as_object()
            .ok_or("missing state bindings")?;
        let text = emitted.files[key].source()?.text;
        let mut targets = BTreeMap::new();
        for c in &module.checks {
            if c.status != "UNSUPPORTED"
                || !matches!(
                    c.reason,
                    "unmodeled_initializer"
                        | "unestablished_payload"
                        | "unmodeled_state_or_binding"
                )
            {
                continue;
            }
            let (Some(site), Some([lo, hi])) = (c.emitted_span(), c.state_binding()) else {
                continue;
            };
            let name = text
                .get(lo as usize..hi as usize)
                .ok_or("invalid state name")?;
            let kind = bindings
                .get(name)
                .map(|k| k.as_str().ok_or("invalid state hint"))
                .transpose()?;
            if kind.is_some_and(|k| assertion(k, true, true).is_none()) {
                return Err("unsupported state hint".into());
            }
            let seed = c
                .state_initializer()
                .map(|(range, shadowed)| (range.map(|n| n as usize), shadowed));
            if seed.is_none() && c.reason != "unestablished_payload" {
                continue;
            }
            targets.insert(
                site.map(|n| n as usize),
                Proposal {
                    kind: kind.map(str::to_owned),
                    seed,
                },
            );
        }
        sites.insert(key.clone(), targets);
    }
    Ok(Suggestions {
        patterns,
        digest: Some(sha256(data.as_bytes())),
        sites,
    })
}

fn edits(
    check: &Json,
    text: &str,
    policy: &Json,
    proposal: Option<&Proposal>,
) -> Result<Vec<Edit>, String> {
    if check["reason"] != "unresolved_transition" && proposal.is_none() {
        return Ok(vec![]);
    }
    let state = &check["state"];
    let writes = state["transitions"].as_array().ok_or("missing writes")?;
    let kind = if let Some(hint) = proposal {
        let Some(kind) = hint.kind.as_deref().or_else(|| {
            writes
                .iter()
                .filter_map(|t| t["output"].as_str())
                .find(|k| !matches!(*k, "unknown" | "undefined" | "null"))
        }) else {
            return Ok(vec![]);
        };
        kind
    } else {
        state["invariant"].as_str().unwrap_or_default()
    };
    if proposal.is_some()
        && (state["invariant"] != "unknown"
            || writes.iter().any(|t| {
                t["output"] != "unknown"
                    && t["output"] != kind
                    && t["output"] != state["initial_empty"]
            }))
    {
        return Ok(vec![]);
    }
    let mut changes = write_edits(check, text, policy, kind, writes, proposal.is_some())?;
    if let Some((range, shadowed)) = proposal.and_then(|p| p.seed) {
        if changes.is_empty()
            && writes.iter().any(|w| {
                w["output"] == "unknown"
                    && !numeric_write(w, kind)
                    && !(w["operation"] == "+=" && kind == "string")
            })
        {
            return Ok(vec![]);
        }
        let Some(assert) = assertion(
            kind,
            !shadowed && policy["standard_globals"] == true,
            policy["browser_globals"] == true,
        ) else {
            return Ok(vec![]);
        };
        let site = span(&check["span"])?;
        changes.push(Edit {
            site,
            write: site,
            range,
            mode: Mode::Seed,
            shared: vec![],
            kind: kind.to_owned(),
            prefix: format!("{assert}(("),
            suffix: "))".into(),
        });
    }
    Ok(changes)
}

fn numeric_write(write: &Json, kind: &str) -> bool {
    matches!(kind, "number" | "bigint")
        && matches!(
            write["operation"].as_str(),
            Some(
                "-=" | "*="
                    | "/="
                    | "%="
                    | "**="
                    | "&="
                    | "|="
                    | "^="
                    | "<<="
                    | ">>="
                    | "++"
                    | "--"
            )
        )
}

fn write_edits(
    check: &Json,
    text: &str,
    policy: &Json,
    kind: &str,
    writes: &[Json],
    proposed: bool,
) -> Result<Vec<Edit>, String> {
    let state = &check["state"];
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
        return setters(
            check,
            text,
            globals,
            policy["browser_globals"] == true,
            kind,
            writes,
        );
    }
    let Some(assert) = assertion(kind, globals, policy["browser_globals"] == true) else {
        return Ok(vec![]);
    };
    let pair = writes
        .iter()
        .any(|w| w["operation"] == "pattern" && w["output"] == "unknown");
    let conditional = writes.iter().any(|t| {
        t["output"] == "unknown" && matches!(t["operation"].as_str(), Some("??=" | "||=" | "&&="))
    });
    let mut pending = vec![];
    for t in writes {
        if t["output"] != "unknown" {
            continue;
        }
        match t["operation"].as_str() {
            Some("=" | "dispatch" | "??=" | "||=" | "&&=") => (),
            _ if proposed && !nullable && numeric_write(t, kind) => continue,
            Some("+=") if proposed && !nullable && kind == "string" => continue,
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
            let mode = if proposed || nullable || !primitive || pair || conditional {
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
            .map(|e| {
                if e.range[1] <= pos {
                    e.prefix.len() + e.suffix.len()
                } else if e.range[0] < pos {
                    e.prefix.len()
                } else {
                    0
                }
            })
            .sum::<usize>()
    };
    [start + offset(start), end + offset(end)]
}

fn independent(changes: &mut Vec<Edit>) -> Vec<Span> {
    let mut blocked = std::collections::BTreeSet::new();
    let mut occupied = BTreeMap::new();
    for edit in changes.iter() {
        let [start, end] = edit.range;
        if blocked.contains(&edit.site) {
            continue;
        }
        if edit.mode == Mode::Pair && edit.shared.len() != 1
            || occupied
                .range(..end)
                .next_back()
                .is_some_and(|(_, right)| *right > start)
        {
            blocked.insert(edit.site);
        } else {
            occupied.insert(start, end);
        }
    }
    loop {
        let count = blocked.len();
        for edit in changes.iter().filter(|e| !e.shared.is_empty()) {
            if blocked.contains(&edit.site) || edit.shared.iter().any(|(s, _)| blocked.contains(s))
            {
                blocked.insert(edit.site);
                blocked.extend(edit.shared.iter().map(|(s, _)| *s));
            }
        }
        if blocked.len() == count {
            break;
        }
    }
    changes.retain(|e| !blocked.contains(&e.site));
    blocked.into_iter().collect()
}

fn rewrite(
    snapshot: &mut Snapshot,
    modules: &Json,
    policy: &Json,
    suggestions: &Suggestions,
    conflicts: &mut BTreeMap<String, Vec<Span>>,
) -> Result<BTreeMap<String, Vec<Edit>>, String> {
    let mut plan = BTreeMap::new();
    let mut remaining = 4096_usize;
    for (path, module) in modules.as_object().ok_or("missing project modules")? {
        let file = snapshot.files.get_mut(path).ok_or("missing emitted file")?;
        let Ok((_, text)) = file.source.as_mut() else {
            continue;
        };
        let mut changes = vec![];
        for &(site, range) in suggestions.patterns.get(path).into_iter().flatten() {
            remaining = remaining.checked_sub(1).ok_or("guard limit exceeded")?;
            let prefix =
                r#"((v)=>{if(v==null)throw "Parity expected a non-nullish argument";return v})(("#;
            changes.push(Edit {
                site,
                range,
                write: range,
                shared: vec![],
                mode: Mode::Destructure,
                kind: "non_nullish".into(),
                prefix: prefix.into(),
                suffix: "))".into(),
            });
        }
        for check in module["checks"].as_array().ok_or("missing checks")? {
            if check.get("state").is_none() {
                continue;
            }
            let pos = span(&check["span"])?;
            let proposal = suggestions
                .sites
                .get(path)
                .and_then(|sites| sites.get(&pos));
            let group = edits(check, text, policy, proposal)?;
            remaining = remaining
                .checked_sub(group.len())
                .ok_or("guard limit exceeded")?;
            changes.extend(group);
        }
        if changes.is_empty() {
            continue;
        }
        changes.sort_by_key(|e| e.range);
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
        let excluded = independent(&mut changes);
        if !excluded.is_empty() {
            conflicts.insert(path.clone(), excluded);
        }
        if changes.is_empty() {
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

fn conditions(pos: Span, c: &Json, next: &Json, prior: &[Json], changes: &[Edit]) -> Json {
    let invariant = &next["state"]["invariant"];
    let proposed = c["state"]["invariant"] == "unknown";
    let mut obligations = changes
        .iter()
        .filter_map(|edit| edit.target(pos).map(|write| (edit, write)))
        .map(|(edit, write)| {
            if edit.mode == Mode::Seed {
                return json!({"initial":edit.range,"admitted":[invariant]});
            }
            if edit.mode != Mode::Input {
                let mut admitted = vec![invariant];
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
    if proposed {
        for write in prior.iter().filter(|t| t["output"] == "unknown") {
            if !obligations.iter().any(|r| r["result_of"] == write["span"]) {
                obligations.push(json!({"result_of":write["span"],"admitted":[invariant]}));
            }
        }
    }
    let mut evidence = json!({"site":pos,"requires":obligations,"candidate":next});
    if proposed {
        evidence["proposed"] = invariant.clone();
    }
    evidence
}

fn checked_arguments(a: &Json, b: &Json, changes: &[Edit]) -> Result<bool, String> {
    let site = span(&a["span"])?;
    for edit in changes
        .iter()
        .filter(|e| e.mode == Mode::Destructure && e.site == site)
    {
        let start = shift(edit.range, changes)[0] + "((v)=>{if(".len();
        if a["status"] != "UNSUPPORTED"
            || b["status"] != "MODEL_CHECKED"
            || b["reason"] != "guarded_destructuring"
            || !b["guards"]
                .as_array()
                .is_some_and(|guards| guards.contains(&json!([start, start + "v==null".len()])))
        {
            return Ok(false);
        }
    }
    Ok(true)
}

fn inventory(original: &Json, candidate: &Json, changes: &[Edit]) -> Result<(), String> {
    let before = original["checks"]
        .as_array()
        .ok_or("missing original checks")?;
    let after = candidate["checks"]
        .as_array()
        .ok_or("missing candidate checks")?;
    if before.len() != after.len() {
        return Err("guard changed check inventory".into());
    }
    for (index, (a, b)) in before.iter().zip(after).enumerate() {
        let mapped = if a["span"].is_null() {
            Json::Null
        } else {
            let range = span(&a["span"])?;
            let mut mapped = shift(range, changes);
            for e in changes {
                if e.range[0] == range[0] && range[1] <= e.range[1] {
                    mapped[0] += e.prefix.len();
                }
                if e.range[1] == range[1] && e.range[0] <= range[0] {
                    mapped[1] -= e.suffix.len();
                }
            }
            json!(mapped)
        };
        if a["kind"] != b["kind"]
            || mapped != b["span"]
            || a["kind"] == "call_pattern"
                && a["span"].is_array()
                && !checked_arguments(a, b, changes)?
            || a["status"] != "UNSUPPORTED" && a["status"] != b["status"]
            || b["status"] == "VIOLATED" && a["status"] != "VIOLATED"
        {
            return Err(format!(
                "guard changed check {index} {} {} expected {mapped} got {} {} -> {}",
                a["kind"], a["span"], b["span"], a["status"], b["status"]
            ));
        }
    }
    Ok(())
}

fn validate(original: &Json, candidate: &Json, changes: &[Edit]) -> Result<Vec<Json>, String> {
    inventory(original, candidate, changes)?;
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
        let invariant = &next["state"]["invariant"];
        let proposed = c["state"]["invariant"] == "unknown";
        if next["status"] != "MODEL_CHECKED"
            || next["state"]["initial_empty"] != c["state"]["initial_empty"]
            || (!proposed && invariant != &c["state"]["invariant"])
            || changes.iter().any(|e| {
                e.target(pos).is_some() && e.mode != Mode::Receiver && invariant != &e.kind
            })
        {
            return Err(format!(
                "guarded site {pos:?} failed reanalysis: {}",
                next["reason"]
            ));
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
                    || &new["output"] != invariant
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
                return Err(format!(
                    "lost guarded write {moved:?} at {pos:?} received {}",
                    new["span"]
                ));
            }
            if let Some(edit) = changes
                .iter()
                .find(|e| e.mode == Mode::Receiver && e.target(pos) == Some(write))
            {
                validate_receiver(old, new, edit, changes)?;
                continue;
            }
            if old["output"] == "unknown" && changes.iter().any(|e| e.target(pos) == Some(write)) {
                let input = shift(span(&old["input_span"])?, changes);
                if new["input_span"] != json!(input) || &new["output"] != invariant {
                    return Err("guard did not establish the expected input range and kind".into());
                }
            }
        }
        checked.push(conditions(pos, c, next, prior, changes));
    }
    Ok(checked)
}

pub(super) fn plan(
    tree: &Snapshot,
    mut emitted: Snapshot,
    report: &mut Json,
    options: compiled::Options,
    suggestions: &Suggestions,
    catalog: Option<&std::path::Path>,
    runtime: ApplicationLinks<'_>,
) -> Result<(), String> {
    let status = report["status"].take();
    report["status"] = if status == "VIOLATED" {
        json!("VIOLATED")
    } else {
        json!("INCONCLUSIVE")
    };
    let original = &report["project"]["modules"];
    let mut conflicts = BTreeMap::new();
    let changes = rewrite(
        &mut emitted,
        original,
        &report["policy"],
        suggestions,
        &mut conflicts,
    )?;
    let project = compiled::inspect(
        tree,
        &emitted,
        report.get("packages").is_some(),
        Some(options),
        runtime,
    )?;
    let project = if let Some(root) = catalog {
        super::catalog::resolve(root, project, tree, report.get("packages").is_some())?
    } else {
        project
    };
    let mut summary = json!({});
    compiled::summarize_sites(&project, &mut summary);
    let mut modules = BTreeMap::new();
    let mut count = 0;
    let mut total = 0;
    let mut arguments = 0;
    for (path, m) in project.modules() {
        let edits = changes.get(path).map_or(&[][..], Vec::as_slice);
        let before = &original[path];
        let checks = validate(before, &json!(m), edits).map_err(|e| format!("{path}: {e}"))?;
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
                Mode::Destructure => {
                    arguments += 1;
                    edit["mode"] = json!("destructure");
                }
                Mode::Seed => edit["mode"] = json!("initializer"),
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
    report["state_guards"] = json!({"scope":"GUARDED_CANDIDATE_ONLY","coverage":summary["coverage"],"conflicts":conflicts,"candidate_sha256":identity(&emitted),"sites":count,"writes":total-arguments,"arguments":arguments,"modules":modules,
        "effect":"Argument checks reject null, undefined and document.all before later arguments and can change effects and exceptions. Input and assignment guards may reject valid values or updaters. Pair guards check both values before either write. Brand checks may allocate, throw, run species constructors and attach Promise handlers that change rejection handling. Structured array and record assignments copy their payload and can change identity, prototypes and iteration. Setter adapters check data or updater results, may throw on resets, change callback identity and timing, and shallow-copy structured payloads. Receiver guards require an array and materialize a fresh copy. They can change iteration, holes, allocation and error behavior. No equivalence or original-site credit."});
    if let Some(digest) = &suggestions.digest {
        let effect = &mut report["state_guards"]["effect"];
        *effect = json!(format!(
            "Inferred payloads are proposals only. Initializer guards can reject valid initial values, change lazy evaluation or copy structured payloads. {}",
            effect.as_str().unwrap_or_default()
        ));
        report["state_guards"]["hints_sha256"] = json!(digest);
    }
    report["status"] = status;
    Ok(())
}
