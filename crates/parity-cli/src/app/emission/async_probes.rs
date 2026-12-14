use super::{Json, Snapshot, json, probes, sha256};
use parity_core::{AsyncLibrary, Continuation, continuations};
use std::{collections::BTreeSet, time::Instant};

const REPLAY: &str = include_str!("async.js.fixture");
const MAX_FILES: usize = 256;
const MAX_SITES: usize = 256;
const SECONDS: u64 = 10;

fn callback_report(files: Vec<Json>) -> Json {
    let mut report = json!({
        "schema_version":"parity.callback-checks.v1",
        "semantic_model":"callback-completion-v1",
        "scope":"Isolated ordinary callback bodies at the paired async_probes sites. No registration, scheduling, producer, module or application verdict.",
        "input_domain":"All ordinary calls under the same invocation context, including abrupt completion and divergence.",
        "observable_equivalence":"Same callback result or throw, state and effect trace through callback exit, or the same divergent trace.",
        "assumptions":[
            "Same strict realm, bindings, private names, module context, receiver, arguments, initial heap and external choices. Corresponding fresh identities.",
            "A removed or inserted global undefined read is effect-free and yields undefined.",
            "No observation of source text, stack, locations, timing, resource limits or instrumentation."
        ],
        "trusted_computing_base":["Pinned TypeScript emission","Oxc spans, binding resolution and syntax","Parity callback pairing, prefix checks and ECMAScript correspondence"],
        "abstract_rule":{"theorem":"Parity.Callback.sameHistory","sha256":sha256(crate::proof::CALLBACK.as_bytes()),"checked_during_emission":false}
    });
    report["files"] = Json::Array(files);
    report
}

fn registration_sites(caller: &Json, sites: &[Continuation]) -> Vec<Json> {
    sites
        .iter()
        .enumerate()
        .filter_map(|(index, site)| {
            let path = site.registration.as_ref()?;
            Some(json!({
                "runtime_path":caller["runtime_path"],"emitted_sha256":caller["emitted_sha256"],
                "calls":site.calls,"pending":caller["sites"][index]["pending"],
                "result_use":caller["sites"][index]["result_use"],
                "callbacks":site.callbacks,"checks":site.checks,"path":path
            }))
        })
        .collect()
}

fn callback_sites(key: &str, change: &Json, sites: &[Continuation]) -> Json {
    let rows: Vec<_> = sites
        .iter()
        .map(|site| json!({"calls":site.calls,"callbacks":site.callbacks,"checks":site.checks}))
        .collect();
    json!({"runtime_path":key,"emitted_sha256":change["emitted_sha256"],"sites":rows})
}

pub(super) fn run(outputs: &[Snapshot; 2], changes: &[Json], parent: &mut Json) {
    let started = Instant::now();
    let mut cache = None;
    let mut producers = super::producers::Producers::default();
    let mut files = Vec::new();
    let mut callbacks = Vec::new();
    let mut registrations = Vec::new();
    let mut joins = Vec::new();
    let mut profiles = BTreeSet::new();
    let (mut scanned, mut skipped, mut count) = (0, 0, 0);
    let mut truncated = false;
    for change in changes {
        if change["method"] != "loading_replay"
            && change["method"] != "function_replay"
            && (change["status"] != "UNSUPPORTED" || change["method"] != "selector")
        {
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
        let caller =
            json!({"runtime_path":key,"emitted_sha256":change["emitted_sha256"],"sites":sites});
        registrations.extend(registration_sites(&caller, &sites));
        callbacks.push(callback_sites(key, change, &sites));
        for (index, site) in sites.iter().enumerate() {
            if let Some(path) = &site.join {
                joins.push(json!({"file":files.len(),"site":index,"path":path}));
            }
        }
        producers.record(libraries, sites, &caller);
        files.push(caller);
    }
    truncated |= cache.iter().flatten().any(AsyncLibrary::truncated);
    if files.is_empty() && !truncated && skipped == 0 {
        return;
    }
    if !registrations.is_empty() {
        parent["registration_checks"] = crate::proof::registrations::analysis(
            registrations,
            scanned,
            skipped,
            truncated,
            started.elapsed().as_secs_f64() * 1000.,
        );
    }
    let mut report = json!({
        "schema_version":"parity.async-probes.v2","status":"INCONCLUSIVE",
        "scope":"Synthetic registration traces at potential .then to await migrations. No application execution, reachability claim or verification credit.",
        "input_domain":"Fresh same-realm native promises. Additional synthetic thenables only where neither side resolves to a direct async call.",
        "observable_equivalence":"Synchronous return or throw, instrumented then access or invocation, callback entry and a microtask checkpoint. Optional controls observe the returned promise with two checkpoints or Promise.all with an already fulfilled sibling and three checkpoints. Excludes real callback bodies, arguments and downstream effects.",
        "assumptions":["Strict ESM and Parity relative module resolution for declaration hints.","Standard Promise intrinsics except the indicated instrumented scenario. Callbacks log entry and return undefined."],
        "trusted_computing_base":["Oxc syntax and symbol resolution","Parity syntactic site matching and fixed replay fixture","Node Promise and microtask implementation"],
        "resource_budget":{"files":MAX_FILES,"sites":MAX_SITES,"providers_per_tree":AsyncLibrary::PROVIDERS,"syntax_units":8192,"scheduling_seconds":SECONDS,"node_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"node_address_space_mib":4096},
        "interpreter_sha256":sha256(REPLAY.as_bytes()),"scanned":scanned,"skipped":skipped,"truncated":truncated,"files":files
    });
    replay(&profiles, &mut report);
    if let Some(libraries) = cache {
        producers.finish(parent, &libraries);
    }
    if !joins.is_empty() {
        parent["join_checks"] = super::joins::report(&joins);
    }
    report["duration_ms"] = json!(started.elapsed().as_secs_f64() * 1000.);
    parent["async_probes"] = report;
    if !callbacks.is_empty() {
        parent["callback_checks"] = callback_report(callbacks);
    }
}

fn replay(profiles: &BTreeSet<&str>, report: &mut Json) {
    if profiles.is_empty() {
        report["diagnostic"] = json!("no matched sites in processed modules");
    } else {
        let work = json!(profiles).to_string();
        match probes::execute(REPLAY, &work, report) {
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
}
