mod arrays;
mod async_probes;
mod batch;
mod compiler;
mod consumers;
mod forwarding;
mod hosts;
mod initialization;
mod joins;
mod keys;
mod loading;
mod pairs;
pub(in crate::app) mod probes;
mod producers;
mod replay;
mod routes;
mod runtime;

use super::{File, Json, Snapshot, changes, identity, json, sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    if let [flag, rest @ ..] = args
        && matches!(flag.as_str(), "--closed-esm" | "--package-esm")
    {
        return initialization::run(rest, report, flag == "--package-esm");
    }
    compare(args, report, None)
}

fn initial_report() -> Json {
    json!({
        "schema_version":"parity.emission.v1","semantic_model":"isolated-esm-v1",
        "status":"UNSUPPORTED","parity":env!("CARGO_PKG_VERSION"),
        "scope":"Pinned TypeScript output and fixed remaining files. No type checking, project configuration, bundler, framework, deployment or public type API guarantee.",
        "observable_equivalence":"Exact emitted JavaScript bytes at identical paths or universal replacement in emitted code under the nested changes report. An output difference alone is inconclusive.",
        "input_domain":"All runtime inputs for identical artifacts. See selector_evidence for any changed JavaScript.",
        "assumptions":["Stable snapshots, standard strict ESM, identical execution environment, dependencies and external inputs.","Only emitted modules and unchanged other files are consumed. No observation of original TypeScript or builds. The specified compiler profile is authoritative."],
        "trusted_computing_base":["Git, filesystem, OS, SHA-256 and Parity snapshot and byte comparisons","Pinned TypeScript native compiler and libraries","Oxc 0.161.0 emitted ESM syntax checks","Nested selector checks have their own assumptions and trusted components"],
        "compiler":{"version":"7.0.2","platform":"linux-x64","sha256":compiler::BINARY,"libraries_sha256":compiler::LIBRARIES,"options":compiler::options()},
        "resource_budget":{"compiler_seconds_per_tree":60,"cpu_seconds_per_tree":45,"address_space_mib":3072,"compiler_threads":2,"files_per_tree":20000,"tree_mib":128,"module_bytes":65536},
        "compiler_ms":{},"changes":[]
    })
}

fn options<'a>(
    args: &'a [String],
    report: &mut Json,
) -> Result<(bool, runtime::Policy, &'a [String]), String> {
    let args = match args {
        [rest @ .., option, format] if option == "--format" && format == "json" => rest,
        _ => args,
    };
    let (runtime, args) = match args {
        [option, rest @ ..] if option == "--runtime" => {
            runtime::configure(report);
            (true, rest)
        }
        _ => (false, args),
    };
    let (policy, args) = if runtime {
        runtime::policy(report, args)?
    } else {
        (runtime::Policy::default(), args)
    };
    Ok((runtime, policy, args))
}

pub(crate) fn compare(
    args: &[String],
    report: &mut Json,
    sites: Option<&mut Vec<parity_core::HostChange>>,
) -> Result<(), String> {
    *report = initial_report();
    let (runtime, policy, args) = options(args, report)?;
    let (origin, trees) = changes::snapshots(args)?;
    report["origin"] = origin;
    report["snapshot_sha256"] = json!(trees.each_ref().map(identity));
    report["status"] = json!("INCONCLUSIVE");
    let mut loading =
        (report["semantic_model"] == "isolated-esm-runtime-v3").then(loading::Context::default);
    let (mut outputs, routes) = compiler::pair(
        &trees,
        report,
        policy.routes,
        loading.as_mut().map(|c| &mut c.indices),
    )?;
    report["emitted_snapshot_sha256"] = json!(outputs.each_ref().map(identity));
    let started = Instant::now();
    let mut iterations = Vec::new();
    let identities = if runtime {
        pairs::scan(&outputs, report);
        runtime::linked_checks(&outputs, report);
        choices(&outputs, report);
        batch::run(&outputs, report);
        iterations = replay::iterations::prepare(&outputs, report);
        runtime::normalize(&trees, &mut outputs, report, policy, loading.as_mut())
    } else {
        BTreeMap::new()
    };
    let nested = compare_outputs(report, &outputs, runtime, started);
    let checks = results(
        &trees,
        &outputs,
        &nested,
        &identities,
        runtime.then_some(report),
        loading.as_ref(),
        iterations,
    )?;
    if let Some(index) = routes {
        report["routes"] = routes::report(index, &checks.entries)?;
    }
    if !nested.is_null() {
        report["selector_evidence"] = nested;
    }
    summarize(
        report,
        &identities,
        checks,
        runtime.then_some(policy),
        &outputs,
        sites,
    );
    Ok(())
}

fn summarize(
    report: &mut Json,
    identities: &BTreeMap<String, Json>,
    checks: Summary,
    runtime: Option<runtime::Policy>,
    outputs: &[Snapshot; 2],
    sites: Option<&mut Vec<parity_core::HostChange>>,
) {
    report["coverage"] = checks.coverage;
    let count = |name: &str| identities.values().filter(|r| r["method"] == name).count();
    let comments = count("comment_identity");
    let groups = count("call_group_identity");
    let layouts = count("layout_identity");
    let closed = count("closed_binding");
    let guarded = count("guarded_calls");
    let links = count("esm_links");
    let discarded = count("discarded_returns");
    let patterns = count("regexp_equivalence");
    let forwards = count("array_forward_equivalence");
    let array_sites = count("array_callback_equivalence");
    let props = count("data_props_equivalence");
    let callbacks = count("callback_equivalence");
    if let Some(policy) = runtime {
        report["coverage"]["binding_identity"] = json!(count("binding_identity"));
        report["coverage"]["call_group_identity"] = json!(groups);
        report["coverage"]["comment_identity"] = json!(comments);
        if closed > 0 {
            runtime::record_closed_bindings(report, closed);
        }
        if guarded > 0 {
            runtime::record_guarded_calls(report, guarded);
        }
        if links > 0 {
            runtime::record_links(report, links);
        }
        if discarded > 0 {
            runtime::record_discard(report, discarded);
        }
        if layouts > 0 {
            runtime::record_layout(report, layouts);
        }
        if policy.local_esm {
            report["coverage"]["array_forward_equivalence"] = json!(forwards);
        }
        if policy.array_intrinsics {
            report["coverage"]["array_callback_equivalence"] = json!(array_sites);
        }
        if policy.data_props {
            report["coverage"]["data_props_equivalence"] = json!(props);
        }
        if policy.global_undefined {
            report["coverage"]["callback_equivalence"] = json!(callbacks);
        }
        if policy.regexp {
            report["coverage"]["regexp_equivalence"] = json!(patterns);
        }
        consumers::run(outputs, report);
        async_probes::run(outputs, &checks.entries, report);
        hosts::run(outputs, &checks.entries, report, sites);
    }
    report["changes"] = Json::Array(checks.entries);
    report["status"] = json!(checks.status);
    report["evidence_kind"] = json!(match checks.status {
        "PROVEN_EQUIVALENT" if forwards > 0 => "runtime_array_forward_equivalence",
        "PROVEN_EQUIVALENT" if array_sites > 0 => "runtime_array_callback_equivalence",
        "PROVEN_EQUIVALENT" if props > 0 => "runtime_data_props_equivalence",
        "PROVEN_EQUIVALENT" if callbacks > 0 && patterns > 0 =>
            "runtime_regexp_callback_equivalence",
        "PROVEN_EQUIVALENT" if callbacks > 0 => "runtime_callback_equivalence",
        "PROVEN_EQUIVALENT" if patterns > 0 => "runtime_regexp_equivalence",
        "PROVEN_EQUIVALENT" if discarded > 0 => "runtime_discarded_returns",
        "PROVEN_EQUIVALENT" if links > 0 => "runtime_esm_links",
        "PROVEN_EQUIVALENT" if closed > 0 => "runtime_closed_binding",
        "PROVEN_EQUIVALENT" if guarded > 0 => "runtime_guarded_calls",
        "PROVEN_EQUIVALENT" if comments > 0 || groups > 0 || layouts > 0 =>
            "runtime_syntax_identity",
        "PROVEN_EQUIVALENT" if !identities.is_empty() => "runtime_binding_identity",
        "PROVEN_EQUIVALENT" => "emitted_byte_identity",
        "NOT_EQUIVALENT" if report["string_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_string_replay",
        "NOT_EQUIVALENT" if report["descriptor_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_descriptor_replay",
        "NOT_EQUIVALENT" if report["namespace_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_namespace_replay",
        "NOT_EQUIVALENT" if report["regexp_exec_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_regexp_exec_replay",
        "NOT_EQUIVALENT" if report["regexp_get_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_regexp_get_replay",
        "NOT_EQUIVALENT" if report["linked_callback_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_linked_callback_replay",
        "NOT_EQUIVALENT" if report["linked_exec_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_linked_exec_replay",
        "NOT_EQUIVALENT" if report["linked_render_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_linked_render_replay",
        "NOT_EQUIVALENT" if report["static_render_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_static_render_replay",
        "NOT_EQUIVALENT" if report["async_iteration_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_async_iteration_replay",
        "NOT_EQUIVALENT" if report["capture_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_capture_replay",
        "NOT_EQUIVALENT" if report["dispatch_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_dispatch_replay",
        "NOT_EQUIVALENT" if report["loading_replay"]["status"] == "NOT_EQUIVALENT" =>
            "runtime_loading_replay",
        "SOLVER_VERIFIED" | "NOT_EQUIVALENT" => "emitted_selectors",
        _ => "partial_emission",
    });
}

fn compare_outputs(
    report: &Json,
    outputs: &[Snapshot; 2],
    runtime: bool,
    started: Instant,
) -> Json {
    let manifest = if runtime {
        "comparison_snapshot_sha256"
    } else {
        "emitted_snapshot_sha256"
    };
    let mut nested = Json::Null;
    if report[manifest][0] != report[manifest][1] {
        changes::compare(
            json!({"kind":"typescript-emission","profile":report["semantic_model"]}),
            outputs,
            started,
            &mut nested,
        );
        nested["duration_ms"] = json!(started.elapsed().as_secs_f64() * 1000.0);
    }
    nested
}

struct Summary {
    coverage: Json,
    entries: Vec<Json>,
    status: &'static str,
}

fn identical(pair: [Option<&File>; 2]) -> bool {
    matches!(pair, [Some(a), Some(b)] if a.path == b.path && a.source.is_ok() && a.source == b.source)
}

fn results(
    trees: &[Snapshot; 2],
    outputs: &[Snapshot; 2],
    nested: &Json,
    identities: &BTreeMap<String, Json>,
    runtime: Option<&mut Json>,
    loading: Option<&loading::Context>,
    iterations: Vec<replay::iterations::Trial>,
) -> Result<Summary, String> {
    let mut selectors = BTreeMap::new();
    for entry in nested["changes"].as_array().into_iter().flatten() {
        let name = entry["paths"][0]
            .as_str()
            .or_else(|| entry["paths"][1].as_str())
            .ok_or("missing emitted path")?;
        selectors.insert(name, entry);
    }
    let keys: BTreeSet<_> = trees.iter().flat_map(|tree| tree.files.keys()).collect();
    let mut entries = Vec::new();
    for key in &keys {
        let files = trees.each_ref().map(|tree| tree.files.get(*key));
        let paths = files.map(|f| f.map(|f| &f.path));
        let hashes = files.map(|f| f.map(|f| &f.digest));
        let pair = outputs.each_ref().map(|out| out.files.get(*key));
        let same = identical(pair);
        let evidence = identities.get(*key);
        if evidence.is_none()
            && paths[0] == paths[1]
            && hashes[0] == hashes[1]
            && (same || pair.iter().all(Option::is_none))
        {
            continue;
        }
        let mut row = if paths[0] != paths[1] || pair.iter().any(Option::is_none) {
            json!({"status":"UNSUPPORTED","method":"unhandled","diagnostic":"unpaired source or changed non-module file"})
        } else if let Some(row) = evidence {
            row.clone()
        } else if same {
            json!({"status":"PROVEN_EQUIVALENT","method":"byte_identity"})
        } else {
            let entry = selectors
                .get(key.as_str())
                .ok_or("missing emitted comparison")?;
            json!({"status":entry["status"],"method":"selector","diagnostic":entry["diagnostic"]})
        };
        row["runtime_path"] = json!(key);
        row["paths"] = json!(paths);
        row["source_sha256"] = json!(hashes);
        if evidence.is_none() {
            row["emitted_sha256"] = json!(pair.map(|f| f.map(|f| &f.digest)));
        }
        entries.push(row);
    }
    if let Some(report) = runtime {
        report["string_probes"] = probes::run(outputs, &entries);
        replay::run(outputs, &mut entries, report);
        if let Some(context) = loading {
            replay::namespaces::run(&context.indices, outputs, identities, &mut entries, report);
        }
        replay::captures::run(outputs, &mut entries, report);
        replay::dispatch::run(outputs, identities, &mut entries, report);
        replay::iterations::run(iterations, &mut entries, report);
        if let Some(context) = loading {
            loading::run(context, outputs, &mut entries, report);
            replay::server::run(outputs, &mut entries, report);
            replay::linked::run(context, outputs, &mut entries, report);
        }
    }
    let count = |s: &str| entries.iter().filter(|e| e["status"] == s).count();
    let verified = count("SOLVER_VERIFIED");
    let structural = count("PROVEN_EQUIVALENT");
    let exact = entries
        .iter()
        .filter(|e| e["method"] == "byte_identity")
        .count();
    let different = count("NOT_EQUIVALENT");
    let coverage = json!({"files":keys.len(),"unchanged":keys.len()-entries.len(),"changed":entries.len(),
        "identical_emission":exact,"solver_verified":verified,"different":different,"unresolved":entries.len()-verified-structural-different,
        "modules":outputs.each_ref().map(|out|out.files.len())});
    let status = [
        "TIMEOUT",
        "INCONCLUSIVE",
        "UNSUPPORTED",
        "NOT_EQUIVALENT",
        "SOLVER_VERIFIED",
    ]
    .into_iter()
    .find(|s| count(s) > 0)
    .unwrap_or("PROVEN_EQUIVALENT");
    if status == "PROVEN_EQUIVALENT" && !nested.is_null() {
        return Err("unexpected difference in emitted manifest".into());
    }
    Ok(Summary {
        coverage,
        entries,
        status,
    })
}

fn choices(outputs: &[Snapshot; 2], report: &mut Json) {
    let files = outputs.each_ref().map(|tree| tree.module_files().collect());
    if let Some(checks) = parity_core::choice_checks(&files) {
        if let Some(panels) = checks.panel_checks(&files) {
            let resources = panels.resource_checks();
            if !resources.is_empty() {
                report["resource_checks"] = json!({
                  "schema_version":"parity.resource-checks.v1","status":"INCONCLUSIVE",
                  "scope":"Bounded track stop projections from selected panel handlers. No source, physical device or application guarantee.",
                  "input_domain":"One or two requests issued on a fresh instance before settlement and removal. Each resolves to a distinct two-track resource or rejects.",
                  "observable_equivalence":"Equal ordered stop calls by step, request and track. Missing and repeated calls are checked separately.",
                  "assumptions":["Assume reached requests, standard hooks, fresh refs, distinct tickets and ordinary methods, arrays and iterators.",
                    "All requests settle once. One cleanup completes before, between or after settlements. Other operations do not affect modeled state, reenter or fail."],
                  "trusted_computing_base":["Pinned TypeScript emission","Oxc syntax and bindings","Parity extraction, local resolution and bounded trace interpreter"],
                  "resource_budget":{"pairs":128,"requests":2,"tracks_per_grant":2,"schedules":28,"syntax_units":8192},
                  "rule":{"sha256":sha256(parity_core::RESOURCE_RULE.as_bytes()),"theorem":"Parity.Resources.traces","checked_in_this_run":false},
                  "pairs":resources
                });
            }
            report["panel_checks"] = json!({
                "schema_version":"parity.panel-checks.v1","status":"INCONCLUSIVE",
                "scope":"Individual imported panel guards and optional fulfillment branches. No proof of mounting, resource disposal, source equivalence or application behavior.",
                "input_domain":"Finite choice histories. One successful pending call initiated on first entry. Optional shared strict equality input at fulfillment.",
                "observable_equivalence":"Panel presence after each commit. When modeled, compare taking the early return versus reaching retention and the setter.",
                "assumptions":[
                    "Use the choice inputs and hook assumptions for the persistent caller. A true guard mounts one stable child. A false guard removes it.",
                    "Effects finish before the next action. Each mount has fresh refs. The pending callback retains its initiating instance. No interference or exceptions.",
                    "Assume the indicated calls and statements are reached. Other code is inert for this projection. Equality inputs need not be feasible."
                ],
                "trusted_computing_base":["Pinned TypeScript emission","Oxc syntax, spans and bindings","Parity relative resolution, panel extraction and finite state traversal"],
                "resource_budget":{"pairs":128,"syntax_units":8192,"pending_calls":1},
                "rule":{"sha256":sha256(parity_core::PANEL_RULE.as_bytes()),"theorem":"Parity.Panels.checked","checked_in_this_run":false},
                "analysis":panels
            });
        }
        report["choice_checks"] = json!({
            "schema_version":"parity.choice-checks.v1","status":"INCONCLUSIVE",
            "scope":"Finite controlled choice models extracted from emitted modules before normalization. No source or application verdict.",
            "input_domain":"Any finite sequence of shared zero-based option indices. Options are stable unique strings. Each event is delivered to the corresponding enabled button.",
            "observable_equivalence":"Equal aria-pressed vectors initially and after every input and equal optional onChange values. Panel hints, labels, other props, effects and DOM behavior are excluded.",
            "assumptions":[
                "Stable imports, ordinary hooks, JSX constructors and array mapping. The indicated control, caller and handler expressions are reached with the listed values.",
                "Each notification commits synchronously before the next render. No competing updates, remounts, reentry, mutation, failure or interference."
            ],
            "trusted_computing_base":["Pinned TypeScript emission","Oxc syntax, spans and bindings","Parity relative resolution, extraction and finite relation traversal"],
            "resource_budget":{"control_files":128,"providers":4,"caller_files":256,"pairs":128,"options":16,"panels":16,"syntax_units":8192},
            "rule":{"sha256":sha256(parity_core::CHOICE_RULE.as_bytes()),"theorem":"Parity.Choices.traces","checked_in_this_run":false},
            "analysis":checks
        });
    }
}
