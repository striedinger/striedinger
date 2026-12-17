use super::{
    BTreeMap, BTreeSet, Json, Snapshot, changes, compiler, identity, initial_report, json,
};
use parity_core::{ECMA262_REVISION, application_graph};
use std::time::Instant;

fn configure(report: &mut Json) {
    *report = initial_report();
    report.as_object_mut().expect("report").remove("changes");
    report["schema_version"] = json!("parity.application-graph.v1");
    report["semantic_model"] = json!("contextual-esm-v1");
    report["specification_revision"] = json!(ECMA262_REVISION);
    report["scope"] = json!(
        "Every original emitted module as a public entry, all candidate modules accounted for. No claim about other builds, source reflection, framework transforms, routing or deployment."
    );
    report["input_domain"] = json!(
        "All ECMAScript values including nullish inputs, proxies, accessors and shared objects in corresponding realms under the stated host contract."
    );
    report["observable_equivalence"] = json!(
        "Same initialization order of observable actions, live exports, effects, alias relationships, completions and divergence under corresponding schedules. Includes calls, JSX dispatch and deferred execution through unchanged contexts."
    );
    report["assumptions"] = json!([
        "Stable snapshots. Only pinned isolated TypeScript output is run as strict ESM. Every original path remains public. New single-consumer helpers are private to the recorded graph.",
        "Same host, package code, globals, external choices and scheduling. Bare dependencies are fixed external interfaces identified by importer and specifier. Exact side-effect-only asset imports and default JSON imports with the type attribute use byte-identical assets and the same opaque host loader and effects. No hidden module access, path discovery or generated code.",
        "Total invisible case-sensitive loading by normalized relative path with unique .js or index.js extension fallback. No observable loading or compilation jobs, hot replacement or registry introspection.",
        "ECMA-262 behavior. No dependence on source text, error wording or other implementation diagnostics, stack, positions, timing, resources, instrumentation or weak reachability, including inside dependencies."
    ]);
    report["trusted_computing_base"] = json!([
        "Git, filesystem, SHA-256, pinned TypeScript compiler and libraries, Oxc parser and binding resolution",
        "Parity dependency resolution, source alignment, contextual rule selection and composition, correspondence to ECMAScript and the host contract",
        "Lean 4.36.0 kernel and toolchain for generic laws only"
    ]);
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

pub(super) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    configure(report);
    let args = match args {
        [rest @ .., a, b] if a == "--format" && b == "json" => rest,
        _ => args,
    };
    let (bundler_urls, args) = match args {
        [flag, rest @ ..] if flag == "--bundler-urls" => (true, rest),
        _ => (false, args),
    };
    report["bundler_urls"] = json!(bundler_urls);
    if bundler_urls {
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("Bundler URL contract. Each recorded literal new URL request uses a fixed import.meta.url per original path. Relative module URLs select the recorded emitted worker. Non-relative package paths select fixed external package assets. Worker startup, scheduling and messaging use corresponding hosts."));
    }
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
    let graph = application_graph([&inputs[0], &inputs[1]], &fixed_assets, bundler_urls)?;
    report["analysis_ms"] = json!(started.elapsed().as_secs_f64() * 1000.);
    report["coverage"] = json!({"modules":inputs.each_ref().map(BTreeMap::len),"unresolved":graph.unresolved,"blocked_module_sides":graph.boundaries,"artifact_gaps":gaps.len()});
    report["artifact_gaps"] = json!(gaps);
    report["graph"] = json!(graph);
    report["status"] = json!("INCONCLUSIVE");
    crate::proof::application::check(report)?;
    if graph.unresolved != 0 || graph.boundaries != 0 || !gaps.is_empty() {
        report["status"] = json!("UNSUPPORTED");
        return Err("unresolved module, dependency boundary or artifact mismatch".into());
    }
    report["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}
