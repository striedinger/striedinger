use super::{Json, Snapshot, json, sha256};
use crate::feed;
use parity_core::string_probe;
use std::{
    path::Path,
    process::{Command, Stdio},
    time::Instant,
};

const REPLAY: &str = include_str!("probes.js.fixture");
const MAX_FILES: usize = 32;
const MAX_BYTES: usize = 524_288;

pub(in crate::app) fn execute(script: &str, work: &str, report: &mut Json) -> Result<Json, String> {
    run_node(script, work, report, None)
}

fn allow_package(command: &mut Command, path: &Path) -> Result<std::path::PathBuf, String> {
    let target = path.canonicalize().map_err(|_| "Missing QuickJS package")?;
    for directory in [path, target.as_path()] {
        command.arg(format!("--allow-fs-read={}", directory.display()));
    }
    Ok(target)
}

fn configure_wasm(command: &mut Command, root: &Path) -> Result<(), String> {
    command.current_dir(root).args([
        "--disable-wasm-trap-handler",
        "--input-type=module-typescript",
    ]);
    let modules = root.join("node_modules");
    let core = allow_package(command, &modules.join("quickjs-emscripten-core"))?;
    allow_package(
        command,
        &modules.join("@jitl/quickjs-wasmfile-release-sync"),
    )?;
    let dependencies = core.parent().ok_or("Missing QuickJS dependencies")?;
    allow_package(command, &dependencies.join("@jitl/quickjs-ffi-types"))?;
    Ok(())
}

pub(super) fn run_node(
    script: &str,
    work: &str,
    report: &mut Json,
    root: Option<&Path>,
) -> Result<Json, String> {
    run_worker(script, work, report, root, false)
}

pub(super) fn link_modules(work: &str, report: &mut Json) -> Result<Json, String> {
    run_worker(super::loading::WORKER, work, report, None, true)
}

fn run_worker(
    script: &str,
    work: &str,
    report: &mut Json,
    root: Option<&Path>,
    linking: bool,
) -> Result<Json, String> {
    let mut command = Command::new("/usr/bin/timeout");
    command.args([
        "-k",
        "1",
        "5",
        "/usr/bin/prlimit",
        "--as=4294967296",
        "--core=0",
        "--cpu=4",
        "--fsize=0",
        "--",
        "node",
        "--permission",
        "--max-old-space-size=64",
        "--regexp-interpret-all",
    ]);
    if let Some(root) = root {
        configure_wasm(&mut command, root)?;
    } else {
        command
            .current_dir("/")
            .arg("--disallow-code-generation-from-strings");
    }
    if linking {
        command.args([
            "--experimental-vm-modules",
            "--disable-warning=ExperimentalWarning",
        ]);
    }
    let child = command
        .args(["-e", script])
        .env_clear()
        .env(
            "PATH",
            std::env::var_os("PATH").ok_or("missing tool search path")?,
        )
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let out = feed(child, work)?;
    if matches!(out.status.code(), Some(124 | 137)) {
        report["status"] = json!("TIMEOUT");
        return Err("probe budget exhausted".into());
    }
    if !out.status.success() || !out.stderr.is_empty() {
        return Err(format!("probe process failed: {}", out.status));
    }
    serde_json::from_slice(&out.stdout).map_err(|e| e.to_string())
}

fn replay(work: &str, report: &mut Json) -> Result<(), String> {
    let data = execute(REPLAY, work, report)?;
    let files = report["files"].as_array_mut().expect("probe files");
    let results = data["results"]
        .as_array()
        .filter(|r| r.len() == files.len())
        .ok_or("invalid string probe output")?
        .iter();
    let mut differences = 0;
    for (entry, rows) in files.iter_mut().zip(results) {
        differences += rows
            .as_array()
            .ok_or("missing string probe entries")?
            .iter()
            .filter(|r| r["status"] == "NOT_EQUIVALENT")
            .count();
        entry["entries"] = rows.clone();
    }
    report["node"] = data["node"].clone();
    report["different_exports"] = json!(differences);
    report["status"] = json!(if differences > 0 {
        "NOT_EQUIVALENT"
    } else {
        "INCONCLUSIVE"
    });
    Ok(())
}

pub(super) fn run(outputs: &[Snapshot; 2], changes: &[Json]) -> Json {
    let started = Instant::now();
    let mut report = json!({
        "schema_version":"parity.string-probes.v2","status":"UNSUPPORTED",
        "scope":"Concrete return values of direct unary export calls on freshly initialized emitted modules. Caller reachability and application impact are unknown. No verification credit.",
        "input_domain":"Primitive strings and frozen null-prototype records of one to four own enumerable string fields inferred from static reads. Paths reaching unsupported operations are skipped.",
        "observable_equivalence":"Object.is on completed primitive results only.",
        "assumptions":["Strict ESM with standard unmodified RegExp, String and Number intrinsics, under the indicated Node runtime."],
        "trusted_computing_base":["Oxc symbol resolution and regular expression syntax checks","Parity partial path lowering and interpreter","Node RegExp, own data property and primitive operations"],
        "resource_budget":{"files":MAX_FILES,"ir_bytes":MAX_BYTES,"strings_per_module":256,"records_per_export":256,"fields_per_record":4,"regex_variants":16,"steps_per_call":512,"call_depth":8,"syntax_units":8192,"scheduling_seconds":10,"template_substitutions":16,"constructed_utf16_units":256,"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096},
        "interpreter_sha256":sha256(REPLAY.as_bytes()),"files":[],"truncated":false
    });
    let mut work = String::from("[");
    let mut files = Vec::new();
    for change in changes {
        if change["status"] != "UNSUPPORTED" || change["method"] != "selector" {
            continue;
        }
        if files.len() == MAX_FILES || started.elapsed().as_secs() >= 10 {
            report["truncated"] = json!(true);
            break;
        }
        let key = change["runtime_path"].as_str().expect("emitted path");
        let sources = outputs
            .each_ref()
            .map(|tree| tree.files[key].source().expect("emitted JavaScript").text);
        if !sources.iter().any(|s| {
            [
                ".test(",
                ".exec(",
                "?.",
                "??",
                ".replaceAll(",
                ".startsWith(",
                ".endsWith(",
                ".includes(",
                "`",
            ]
            .iter()
            .any(|marker| s.contains(marker))
        }) {
            continue;
        }
        let Ok(Some(probe)) = string_probe(sources) else {
            continue;
        };
        let Ok(serialized) = serde_json::to_string(&probe) else {
            continue;
        };
        if work.len() + serialized.len() + 2 > MAX_BYTES {
            report["truncated"] = json!(true);
            break;
        }
        if !files.is_empty() {
            work.push(',');
        }
        work.push_str(&serialized);
        files.push(json!({
            "runtime_path":key,"emitted_sha256":change["emitted_sha256"],"ir_sha256":sha256(serialized.as_bytes())
        }));
    }
    work.push(']');
    if !files.is_empty() {
        report["files"] = Json::Array(files);
        report["status"] = json!("INCONCLUSIVE");
        if let Err(error) = replay(&work, &mut report) {
            report["diagnostic"] = json!(error);
        }
    }
    report["duration_ms"] = json!(started.elapsed().as_secs_f64() * 1000.0);
    report
}
