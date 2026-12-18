use super::{
    BTreeMap, BTreeSet, Json, Snapshot, changes, compiler, identity, initial_report, json,
};
use parity_core::{
    ApplicationHost, ECMA262_REVISION, application_graph_with_host,
    application_graph_with_intrinsic_promises,
};
use std::time::Instant;

const REPLAY: &str = include_str!("consumption.js.fixture");

fn replay(report: &mut Json, closed: bool) -> Result<bool, String> {
    let sites = report["graph"]["consumption"]["sites"]
        .as_array()
        .expect("indexed sites");
    if sites.iter().all(|s| s["original"].is_null()) {
        return Ok(false);
    }
    let direct = sites
        .iter()
        .position(|s| s["direct_export"].is_string())
        .filter(|_| closed);
    let replay = super::probes::execute(REPLAY, "", report)?;
    let trials = parity_core::promise::consumption::trials();
    let schedules = parity_core::promise::consumption::schedules();
    if !replay["node"].is_string()
        || replay["rows"] != json!(trials)
        || replay["schedules"] != json!(schedules)
    {
        return Err("Node disagreed with the Promise job model".into());
    }
    report["promise_replay"] = json!({
        "scope":"Fixed protocol trials only. A site requires the exact exported forwarding form for an application witness. Other matches do not establish caller reachability, handler behavior or input values.",
        "inputs":"Native fulfillment 1 or rejection 2, throwing own then getter on a native fulfilled promise, throwing getter on a plain object or synchronously resolving thenable. Handlers return 7 or throw the string handler. FIFO checkpoints start after observer registration. Standard same-realm intrinsics.",
        "sha256":super::sha256(REPLAY.as_bytes()),"node":replay["node"],"trials":trials, "schedules":schedules,
        "conditional_scope":"Reactions only. Assume corresponding registrations and native same-realm input promises, inert intrinsic lookup and species, identical producer settlement and callback effects under paired captures, including unobservable global undefined reads, matching cancellation and no instrumentation or observation of the discarded promise or extra silent jobs. Handler alignment is syntax evidence. No application credit."
    });
    if let Some(index) = direct {
        let s = &report["graph"]["consumption"]["sites"][index];
        let trial = replay["rows"]
            .as_array()
            .expect("checked replay")
            .iter()
            .find(|r| r["input"] == "fulfilled" && r["handlers"] == s["handlers"])
            .expect("fulfilled trial");
        report["counterexample"] =
            json!({"site":index,"entry":s["caller"],"export":s["direct_export"],"trial":trial});
        return Ok(true);
    }
    Ok(false)
}

fn configure(report: &mut Json) {
    *report = initial_report();
    report.as_object_mut().expect("report").remove("changes");
    report["schema_version"] = json!("parity.application-graph.v9");
    report["semantic_model"] = json!("contextual-esm-v9");
    report["specification_revision"] = json!(ECMA262_REVISION);
    report["scope"] = json!(
        "Every original emitted module as a public entry, all candidate modules accounted for. No claim about other builds, source reflection, framework transforms, routing or deployment."
    );
    report["input_domain"] = json!(
        "All ECMAScript values including nullish inputs, proxies, accessors and shared objects in corresponding realms under the stated host contract."
    );
    report["observable_equivalence"] = json!(
        "Same initialization order of observable actions, live exports, effects, alias relationships, completions and divergence under corresponding schedules. Includes export constructibility, synchronous throws versus rejection, calls, JSX dispatch and deferred execution through unchanged contexts."
    );
    report["assumptions"] = json!([
        "Stable snapshots. Only pinned isolated TypeScript output is run as strict ESM. Every original path remains public. New private helpers are private to the recorded graph.",
        "Same host, package code, globals, external choices and scheduling. Bare dependencies are fixed external interfaces identified by importer and specifier. Exact side-effect-only asset imports and default JSON imports with the type attribute use byte-identical assets and the same opaque host loader and effects. No hidden module access, path discovery or generated code.",
        "Total invisible case-sensitive loading by normalized relative path with unique .js or index.js extension fallback. No observable loading or compilation jobs, hot replacement or registry introspection.",
        "ECMA-262 behavior. No dependence on source text, error wording or other implementation diagnostics, stack, positions, timing, resources, instrumentation or weak reachability, including inside dependencies."
    ]);
    report["trusted_computing_base"] = json!([
        "Git, filesystem, SHA-256, pinned TypeScript compiler and libraries, Oxc parser and binding resolution",
        "Parity dependency resolution, source alignment, contextual rule selection and composition, correspondence to ECMAScript and the host contract",
        "Lean 4.36.0 kernel and toolchain for generic laws only",
        "Rust Promise job forecast and restricted Node replay of fixed protocol trials for direct forwarding witnesses",
        "Oxc export boundary matching, Node model and isolated QuickJS WASM replay of both emitted public entries",
        "Rust producer path interpreter, synthetic hosts and isolated QuickJS WASM replay of ordered effects and settlements",
        "Oxc change classification, static ESM closure, module URL base substitution, synthetic URL, opaque text codec, receiver and package bindings and isolated QuickJS WASM observation of paired synchronous event prefixes",
        "For signed builds, ring Ed25519 verification and an externally pinned builder key and build inputs digest. The signer authenticates build provenance."
    ]);
    report["resource_budget"]["artifact_limits"] = super::artifacts::limits();
    report["resource_budget"]["consumer_modules"] = json!(512);
    report["resource_budget"]["consumer_sites"] = json!(4096);
    report["resource_budget"]["replay_seconds"] = json!(5);
    report["resource_budget"]["language_replay"] = super::language::limits();
    report["resource_budget"]["producer_replay"] = super::producer_effects::limits();
    report["resource_budget"]["export_replay"] = json!({"contexts":2,"guest_heap_mib":8,"guest_stack_kib":256,"jobs_per_context":4,"interrupt_checks":128,"node_cpu_seconds":4,"node_heap_mib":64,"worker_address_space_mib":4096});
    report["resource_budget"]["requests_per_tree"] = json!(100_000);
    report["resource_budget"]["link_steps_per_name"] = json!(256);
    report["resource_budget"]["link_steps_per_tree"] = json!(1_000_000);
    report["resource_budget"]["unresolved_bindings_per_tree"] = json!(10_000);
    report["resource_budget"]["lean_seconds"] = json!(20);
    report["resource_budget"]["rewrite_syntax_units"] = json!(8192);
}

fn artifacts(inputs: &[Snapshot; 2], outputs: &[Snapshot; 2]) -> Vec<Json> {
    let paths: BTreeSet<_> = inputs.iter().flat_map(|tree| tree.files.keys()).collect();
    let mut gaps = Vec::new();
    for path in paths {
        let source = inputs.each_ref().map(|t| t.files.get(path));
        let emitted = outputs.each_ref().map(|t| t.files.contains_key(path));
        let compatible = match source {
            [Some(a), Some(b)] => {
                a.path == b.path && emitted[0] == emitted[1] && (emitted[0] || a.digest == b.digest)
            }
            [None, Some(_)] => emitted[1],
            _ => false,
        };
        if !compatible {
            gaps.push(json!({"path":path,"sources":source.map(|s|s.map(|x|&x.path)),"sha256":source.map(|s|s.map(|x|&x.digest))}));
        }
    }
    gaps
}

fn differences(
    report: &mut Json,
    outputs: &[Snapshot; 2],
    unresolved: usize,
    closed: bool,
) -> Result<bool, String> {
    if !replay(report, closed)? {
        super::boundary::witness(report, outputs)?;
    }
    let primary = report
        .as_object_mut()
        .expect("report")
        .remove("counterexample");
    let mut findings = super::producer_effects::find(report, outputs, primary.as_ref())?;
    if let Some(witness) = primary {
        findings.insert(0, witness);
    }
    let observed = super::language::find(report, outputs, &findings);
    findings.extend(observed);
    if findings.is_empty() {
        return Ok(false);
    }
    let mut entries = BTreeSet::new();
    for finding in &findings {
        let entry = finding["entry"].as_str().expect("witness entry");
        if !entries.insert(entry) || report["graph"]["modules"][entry]["rule"] != "unsupported" {
            return Err("witness contradicts a replacement rule or duplicates an entry".into());
        }
    }
    let remaining = unresolved
        .checked_sub(entries.len())
        .ok_or("invalid unresolved count")?;
    for entry in entries {
        report["graph"]["modules"][entry] = json!({"rule":"counterexample"});
    }
    report["coverage"]["different"] = json!(findings.len());
    report["coverage"]["unresolved"] = json!(remaining);
    report["graph"]["unresolved"] = json!(remaining);
    report["counterexample"] = findings.remove(0);
    report["additional_counterexamples"] = Json::Array(findings);
    report["status"] = json!("NOT_EQUIVALENT");
    Ok(true)
}

fn host_options<'a>(
    args: &'a [String],
    report: &mut Json,
) -> (ApplicationHost, bool, &'a [String]) {
    let (bundler_urls, args) = match args {
        [flag, rest @ ..] if flag == "--bundler-urls" => (true, rest),
        _ => (false, args),
    };
    report["bundler_urls"] = json!(bundler_urls);
    if bundler_urls {
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("Bundler URL contract. Each recorded literal new URL request uses a fixed import.meta.url per original path. Relative module URLs select the recorded emitted worker. Non-relative package paths select fixed external package assets. Worker startup, scheduling and messaging use corresponding hosts."));
    }
    let (bundler_json, args) = match args {
        [flag, rest @ ..] if flag == "--bundler-json" => (true, rest),
        _ => (false, args),
    };
    report["bundler_json"] = json!(bundler_json);
    if bundler_json {
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("Bundler JSON contract. Relative default imports of recorded .json assets without attributes use the same fixed loader, default binding, identity sharing, errors and effects in both trees."));
    }
    let (intrinsic_promises, args) = match args {
        [flag, rest @ ..] if flag == "--assume-promise-intrinsics" => (true, rest),
        _ => (false, args),
    };
    report["intrinsic_promises"] = json!(intrinsic_promises);
    if intrinsic_promises {
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("Intrinsic Promise contract. For the entire execution, same-realm native async results and reaction chains use inert unmodified then, catch, constructor and species, and global undefined reads are inert. FIFO microtasks, no observation of discarded promises, rejection tracking, async context, job counts or extra silent turns, including through dependencies."));
    }
    (
        ApplicationHost {
            bundler_urls,
            bundler_json,
        },
        intrinsic_promises,
        args,
    )
}

pub(super) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    configure(report);
    let args = match args {
        [rest @ .., a, b] if a == "--format" && b == "json" => rest,
        _ => args,
    };
    let (host, intrinsic_promises, args) = host_options(args, report);
    let (assets_match, args) = match args {
        [flag, a, b, rest @ ..] if flag == "--artifacts" => {
            (super::artifacts::check([a, b], report)?, rest)
        }
        _ => (true, args),
    };
    let (attestation, args) = super::attestation::parse(args)?;
    let (origin, trees) = changes::snapshots(args)?;
    report["origin"] = origin;
    report["snapshot_sha256"] = json!(trees.each_ref().map(identity));
    report["status"] = json!("INCONCLUSIVE");
    let (outputs, _) = compiler::pair(&trees, report, false, None)?;
    report["emitted_snapshot_sha256"] = json!(outputs.each_ref().map(identity));
    report["status"] = json!("UNSUPPORTED");
    let gaps = artifacts(&trees, &outputs);
    let inputs = [0, 1].map(|side| {
        outputs[side]
            .module_files()
            .map(|(key, mut file)| {
                file.path = &trees[side].files[&key].path;
                (key, file)
            })
            .collect::<BTreeMap<_, _>>()
    });
    let fixed_assets = trees[0]
        .files
        .iter()
        .filter(|(path, file)| {
            !outputs.iter().any(|t| t.files.contains_key(*path))
                && trees[1]
                    .files
                    .get(*path)
                    .is_some_and(|other| other.path == file.path && other.digest == file.digest)
        })
        .map(|(_, file)| (file.path.clone(), file.digest.clone()))
        .collect();
    let started = Instant::now();
    let analyze = if intrinsic_promises {
        application_graph_with_intrinsic_promises
    } else {
        application_graph_with_host
    };
    let graph = analyze([&inputs[0], &inputs[1]], &fixed_assets, host)?;
    report["analysis_ms"] = json!(started.elapsed().as_secs_f64() * 1000.);
    report["coverage"] = json!({"modules":inputs.each_ref().map(BTreeMap::len),"different":0,"unresolved":graph.unresolved,"blocked_module_sides":graph.boundaries,"artifact_gaps":gaps.len()});
    report["artifact_gaps"] = json!(gaps);
    report["graph"] = json!(graph);
    report["status"] = json!("INCONCLUSIVE");
    crate::proof::application::check(report)?;
    if let Some(request) = attestation {
        request.verify(report)?;
    }
    if graph.unresolved != 0
        && differences(
            report,
            &outputs,
            graph.unresolved,
            graph.boundaries == 0 && gaps.is_empty(),
        )?
    {
        return Ok(());
    }
    if !assets_match {
        report["status"] = json!("UNSUPPORTED");
        return Err("build artifacts differ under the required byte identity policy".into());
    }
    if graph.unresolved != 0 || graph.boundaries != 0 || !gaps.is_empty() {
        report["status"] = json!("UNSUPPORTED");
        return Err("unresolved module, dependency boundary or artifact mismatch".into());
    }
    report["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}
