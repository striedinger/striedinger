use super::{CompareOptions, compare_files, modules::aggregate};
use serde_json::{Value as Json, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::Path,
    time::Instant,
};

fn inventory(root: &str, source: bool) -> Result<BTreeMap<String, String>, String> {
    let root = Path::new(root);
    if !root.symlink_metadata().map_err(|e| e.to_string())?.is_dir() {
        return Err(format!("expected a directory at {}", root.display()));
    }
    let mut pending = vec![root.to_owned()];
    let mut modules = BTreeMap::new();
    let mut seen = 0;
    while let Some(dir) = pending.pop() {
        for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
            seen += 1;
            if seen > 256 {
                return Err("directory exceeds 256 filesystem entries".into());
            }
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            let kind = entry.file_type().map_err(|e| e.to_string())?;
            if kind.is_dir() {
                pending.push(path);
                continue;
            }
            if !kind.is_file() {
                return Err(format!(
                    "symlinks and special files unsupported at {}",
                    path.display()
                ));
            }
            let relative = path.strip_prefix(root).map_err(|e| e.to_string())?;
            let name = relative.to_str().ok_or("non-UTF-8 path")?;
            if [
                ".d.ts",
                ".d.mts",
                ".js.map",
                ".mjs.map",
                ".d.ts.map",
                ".d.mts.map",
            ]
            .iter()
            .any(|suffix| name.ends_with(suffix))
            {
                continue;
            }
            let extension = match relative.extension().and_then(std::ffi::OsStr::to_str) {
                Some("ts") if source => "js",
                Some("mts") if source => "mjs",
                Some(ext @ ("js" | "mjs")) => ext,
                _ => return Err(format!("unexpected build input {}", path.display())),
            };
            let key = relative
                .with_extension(extension)
                .to_str()
                .ok_or("non-UTF-8 path")?
                .to_owned();
            if modules
                .insert(key, path.to_str().ok_or("non-UTF-8 path")?.to_owned())
                .is_some()
            {
                return Err(format!("ambiguous output for {}", path.display()));
            }
            if modules.len() > 32 {
                return Err("directory exceeds 32 modules".into());
            }
        }
    }
    Ok(modules)
}

pub(super) fn check(
    roots: [&str; 2],
    options: &CompareOptions<'_>,
    r: &mut Json,
) -> Result<(), String> {
    r["status"] = json!("UNSUPPORTED");
    if options.domains.is_some()
        || options.name.is_some()
        || options.emit.is_some()
        || options.proof_path.is_some()
    {
        return Err("build checks accept only assumption flags and JSON format".into());
    }
    let original = inventory(roots[0], true)?;
    let emitted = inventory(roots[1], false)?;
    let keys: BTreeSet<_> = original.keys().chain(emitted.keys()).collect();
    if keys.is_empty() {
        return Err("no executable modules".into());
    }
    let mut files = Vec::new();
    let mut budget = 128;
    for key in keys {
        let start = Instant::now();
        let mut report = r.clone();
        report["status"] = json!("INCONCLUSIVE");
        let result = match (original.get(key), emitted.get(key)) {
            (Some(a), Some(b)) => compare_files([a, b], options, &mut report, Some(&mut budget)),
            (None, _) => Err("unexpected emitted module".into()),
            (_, None) => Err("missing emitted module".into()),
        };
        if let Err(e) = result {
            let status = if report["sources"].is_null() {
                "UNSUPPORTED"
            } else {
                report["status"].as_str().unwrap_or("INCONCLUSIVE")
            };
            files.push(json!({"path":key,"status":status,"diagnostic":e}));
        } else {
            report["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
            files.push(json!({"path":key,"status":report["status"],"module":report}));
        }
    }
    let verified = files
        .iter()
        .filter(|file| file["status"] == "SOLVER_VERIFIED")
        .count();
    let different = files
        .iter()
        .filter(|file| file["status"] == "NOT_EQUIVALENT")
        .count();
    *r = json!({
        "schema_version":"parity.build.v1",
        "scope":"Isolated exported declaration calls in matching ESM files. Excludes linking, initialization and non-code artifacts.",
        "roots":roots,"status":aggregate(&files),
        "coverage":{"total":files.len(),"verified":verified,"different":different,"unresolved":files.len()-verified-different},
        "files":files
    });
    Ok(())
}
