use super::{Json, Snapshot, json, probes, sha256};
use parity_core::{AsyncLibrary, continuations};
use std::{collections::BTreeSet, time::Instant};

const REPLAY: &str = include_str!("async.js.fixture");
const MAX_FILES: usize = 256;
const MAX_SITES: usize = 256;
const SECONDS: u64 = 10;

pub(super) fn run(outputs: &[Snapshot; 2], changes: &[Json]) -> Option<Json> {
    let started = Instant::now();
    let mut cache = None;
    let mut files = Vec::new();
    let mut profiles = BTreeSet::new();
    let (mut scanned, mut skipped, mut count) = (0, 0, 0);
    let mut truncated = false;
    for change in changes {
        if change["status"] != "UNSUPPORTED" || change["method"] != "selector" {
            continue;
        }
        let key = change["runtime_path"].as_str().expect("emitted path");
        let sources = outputs
            .each_ref()
            .map(|tree| tree.files[key].source().expect("emitted JavaScript").text);
        if !sources[0].contains("then") || !sources[1].contains("import") {
            continue;
        }
        if scanned == MAX_FILES || count == MAX_SITES || started.elapsed().as_secs() >= SECONDS {
            truncated = true;
            break;
        }
        scanned += 1;
        let libraries = cache.get_or_insert_with(|| {
            outputs
                .each_ref()
                .map(|tree| AsyncLibrary::new(tree.module_files().collect()))
        });
        let Ok(mut sites) = continuations(key, sources, libraries) else {
            skipped += 1;
            continue;
        };
        if sites.is_empty() {
            continue;
        }
        if sites.len() > MAX_SITES - count {
            sites.truncate(MAX_SITES - count);
            truncated = true;
        }
        count += sites.len();
        profiles.extend(sites.iter().map(|s| s.profile));
        files.push(
            json!({"runtime_path":key,"emitted_sha256":change["emitted_sha256"],"sites":sites}),
        );
    }
    truncated |= cache.iter().flatten().any(AsyncLibrary::truncated);
    if files.is_empty() && !truncated && skipped == 0 {
        return None;
    }
    let mut report = json!({
        "schema_version":"parity.async-probes.v1","status":"INCONCLUSIVE",
        "scope":"Synthetic registration traces at potential .then to await migrations. No application execution, reachability claim or verification credit.",
        "input_domain":"Fresh same-realm native promises. Additional synthetic thenables only where neither side resolves to a direct async call.",
        "observable_equivalence":"Synchronous return or throw, instrumented then access or invocation, callback entry and one microtask checkpoint. Excludes callback bodies, arguments, downstream promises and effects.",
        "assumptions":["Strict ESM and Parity relative module resolution for declaration hints.","Standard Promise intrinsics except the indicated instrumented scenario. Callbacks log entry and return undefined."],
        "trusted_computing_base":["Oxc syntax and symbol resolution","Parity syntactic site matching and fixed replay fixture","Node Promise and microtask implementation"],
        "resource_budget":{"files":MAX_FILES,"sites":MAX_SITES,"providers_per_tree":AsyncLibrary::PROVIDERS,"syntax_units":8192,"scheduling_seconds":SECONDS,"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096},
        "interpreter_sha256":sha256(REPLAY.as_bytes()),"scanned":scanned,"skipped":skipped,"truncated":truncated,"files":files
    });
    if profiles.is_empty() {
        report["diagnostic"] = json!("no matched sites in processed modules");
    } else {
        let work = json!(profiles).to_string();
        match probes::execute(REPLAY, &work, &mut report) {
            Ok(mut data)
                if data["node"].is_string()
                    && profiles.iter().all(|p| data["profiles"][p].is_array()) =>
            {
                report["profiles"] = data["profiles"].take();
                report["node"] = data["node"].take();
            }
            Ok(_) => report["diagnostic"] = json!("invalid async probe output"),
            Err(error) => report["diagnostic"] = json!(error),
        }
    }
    report["duration_ms"] = json!(started.elapsed().as_secs_f64() * 1000.);
    Some(report)
}
