use super::{Json, Snapshot, json};
use std::collections::BTreeMap;

pub(super) type Domains = BTreeMap<String, BTreeMap<String, String>>;

fn compatible(key: &str, parameters: &BTreeMap<String, String>) -> bool {
    let plain =
        |v: &str| !v.is_empty() && !v.contains(['[', ']', '.']) && !v.contains(char::is_whitespace);
    if let Some(root) = key.strip_suffix("[]") {
        plain(root) && parameters.get(root).is_some_and(|t| t == "array")
    } else if let Some((root, field)) = key.split_once('.') {
        plain(root) && plain(field) && parameters.get(root).is_some_and(|t| t == "record")
    } else {
        plain(key)
    }
}

fn valid(path: &str, kind: &str) -> bool {
    !path.is_empty()
        && path.len() <= 256
        && !path.contains(char::is_control)
        && !path.starts_with('.')
        && !path.ends_with('.')
        && path.matches('.').count() <= 1
        && matches!(
            kind,
            "string"
                | "number"
                | "boolean"
                | "bigint"
                | "array"
                | "record"
                | "map"
                | "set"
                | "promise"
                | "blob"
                | "typed_array"
        )
}

pub(super) fn read(
    combined: bool,
    rest: &mut &[String],
    tree: &Snapshot,
) -> Result<Option<(String, Domains)>, String> {
    if !combined || !super::take_flag(rest, "--assume-parameters") {
        return Ok(None);
    }
    let [path, tail @ ..] = *rest else {
        return Err("missing parameter domain file".into());
    };
    if path.starts_with("--") || path.is_empty() {
        return Err("missing parameter domain file".into());
    }
    *rest = tail;
    let data = crate::proof::read_bounded(path, 8 * 1024 * 1024)?;
    let input: BTreeMap<String, Json> =
        serde_json::from_str(&data).map_err(|_| "invalid parameter domain file")?;
    if input.is_empty() {
        return Err("empty parameter domains".into());
    }
    let files = tree
        .files
        .values()
        .map(|f| (f.path.as_str(), f.digest.as_str()))
        .collect::<BTreeMap<_, _>>();
    let mut domains = Domains::new();
    for (file, entry) in input {
        if entry.as_object().is_none_or(|map| map.len() != 2) || entry["sha256"].as_str().is_none()
        {
            return Err("invalid parameter domain entry".into());
        }
        let parameters: BTreeMap<String, String> =
            serde_json::from_value(entry["parameters"].clone())
                .map_err(|_| "invalid parameter bindings")?;
        if files.get(file.as_str()).copied() != entry["sha256"].as_str() {
            return Err(format!("stale or missing parameter source {file}"));
        }
        if parameters.is_empty()
            || parameters.len() > 4096
            || parameters
                .iter()
                .any(|(k, t)| !valid(k, t) || !compatible(k, &parameters))
        {
            return Err(format!("invalid parameter domains for {file}"));
        }
        domains.insert(file, parameters);
    }
    Ok(Some((crate::sha256(data.as_bytes()), domains)))
}

pub(super) fn compare(
    before: &parity_core::CompiledProject<'_>,
    after: &parity_core::CompiledProject<'_>,
    report: &mut Json,
    sha256: &str,
    count: usize,
) -> Result<(), String> {
    let mut verified = 0;
    let mut violated = 0;
    let mut modules = BTreeMap::new();
    if !before.modules().keys().eq(after.modules().keys()) {
        return Err("inconsistent parameter modules".into());
    }
    for (path, module) in before.modules() {
        let changes = &after.modules()[path].checks;
        let mut entries = Vec::new();
        if changes.len() != module.checks.len() {
            return Err("inconsistent parameter inventory".into());
        }
        for (index, (base, test)) in module.checks.iter().zip(changes).enumerate() {
            if base.kind != test.kind || base.emitted_span() != test.emitted_span() {
                return Err("inconsistent parameter sites".into());
            }
            if base.status != "UNSUPPORTED"
                || !matches!(base.kind, "binding_state" | "hook_state" | "call_pattern")
            {
                continue;
            }
            match test.status {
                "MODEL_CHECKED" => verified += 1,
                "VIOLATED" => violated += 1,
                _ => continue,
            }
            entries.push(json!({"index":index,"check":test}));
        }
        if !entries.is_empty() {
            modules.insert(path, entries);
        }
    }
    report["policy"]["parameter_domains"] = json!({"sha256":sha256,"modules":count});
    report["parameter_analysis"] =
        json!({"verified":verified,"violated":violated,"modules":modules});
    report["assumptions"].as_array_mut().expect("array").push(json!("Only parameter_analysis assumes the additional input contract. Every stable formal with the listed name in the named emitted source has its specified runtime kind after parameter binding on every invocation, including callbacks and internal calls. Named field reads always yield their listed kinds, including after mutation or suspension. Array element contracts require dense homogeneous contents throughout iteration. Arrays and branded built-ins are genuine, unmodified and have standard methods and iteration. Records are non-null non-callable non-array data objects. Callers must establish these obligations independently of TypeScript."));
    report["limitations"].as_array_mut().expect("array").push(json!("Parameter domains are assumed. Call-site compliance and satisfiability are unverified. The primary project, coverage and exit status exclude this conditional analysis."));
    Ok(())
}
