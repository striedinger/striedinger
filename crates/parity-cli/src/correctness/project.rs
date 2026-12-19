use super::{Json, MODELED_INPUTS, Request, aggregate, json, parse_flags};
use crate::app::{identity, snapshot::Snapshot};
use std::{
    path::Path,
    time::{Duration, Instant},
};

pub(super) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    let (root, rest) = args.split_first().ok_or("expected Git worktree root")?;
    if root.is_empty() || root.starts_with("--") {
        return Err("expected Git worktree root".into());
    }
    let opts = super::flags(rest, false)?;
    let flags = parse_flags(&opts.rest, report)?;
    if opts.nullable.is_some() || flags.domains.is_some() {
        return Err("worktree checks require full scalar domain".into());
    }
    let specs = opts
        .spec
        .map(|p| super::load(p, "specification", flags.intrinsics, report))
        .transpose()?;
    let mut unused = specs
        .iter()
        .flat_map(|map| map.keys().cloned())
        .collect::<std::collections::BTreeSet<_>>();
    let assumptions = report["assumptions"].as_array_mut().expect("assumptions");
    assumptions.push(json!(MODELED_INPUTS));
    assumptions.push(json!("Initialized stable declaration and helper bindings"));
    assumptions.push(json!("Closed relative ESM graph with paths resolved exactly as reported and no loader hooks or package remapping"));
    report["scope"] = json!(
        "Normal return and selected postconditions for isolated runtime exports linked within one Git worktree. JSX, unverified imports and empty export sets block success. No claim about host initialization, callers or unspecified business rules."
    );
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Git snapshot, runtime path mapping, Oxc binding resolution and scalar import substitution"));
    report["resource_budget"]["analysis_start_deadline_seconds"] = json!(90);
    let tree = Snapshot::worktree(root)?;
    report["snapshot"] = json!({"root":root,"sha256":identity(&tree),"files":tree.files.len(),"selection":"Git tracked and non-ignored untracked files"});
    let sources = tree
        .files
        .iter()
        .filter_map(|(k, f)| Some((k.clone(), f.source().ok()?)))
        .collect();
    let mut app = parity_core::Application::new(sources, flags.intrinsics);
    report["policy"] = json!({"finite_number_required":opts.finite,"contracts_required":specs.is_some(),"resolution":"relative .js and .mjs imports with .ts and .mts mapped to emitted paths"});
    let request = Request {
        specs,
        baseline: None,
        flags,
        finite: opts.finite,
        nullable: None,
    };
    let start = Instant::now();
    let mut files = vec![];
    for (key, file) in &tree.files {
        if !matches!(
            Path::new(&file.path)
                .extension()
                .and_then(|ext| ext.to_str()),
            Some("js" | "ts" | "mjs" | "mts" | "jsx" | "tsx" | "cjs" | "cts")
        ) {
            continue;
        }
        let mut row = json!({"path":file.path,"sha256":file.digest,"status":"UNSUPPORTED"});
        if start.elapsed() >= Duration::from_secs(90) {
            row["status"] = json!("TIMEOUT");
        } else {
            if let Some(imports) = app.imports(key).filter(|edges| !edges.is_empty()) {
                row["imports"] = json!(imports);
            }
            let functions = file.source().and_then(|_| app.contract_exports(key));
            match functions {
                Ok(functions) => {
                    for name in functions.keys() {
                        for prefix in ["requires", "ensures"] {
                            unused.remove(&format!("{prefix}_{name}"));
                        }
                    }
                    request.assess_exports(&functions, &mut row);
                }
                Err(e) => row["diagnostic"] = json!(e),
            }
        }
        files.push(row);
    }
    if files.is_empty() {
        return Err("no source files in worktree".into());
    }
    let count = |status: &str| files.iter().filter(|r| r["status"] == status).count();
    let verified = count("SOLVER_VERIFIED");
    let violated = count("VIOLATED");
    report["coverage"] = json!({"unit":"files","total":files.len(),"verified":verified,"violated":violated,"unresolved":files.len()-verified-violated});
    report["status"] = json!(aggregate(&files, "SOLVER_VERIFIED"));
    report["files"] = Json::Array(files);
    if !unused.is_empty() {
        report["unused_specifications"] = json!(unused);
        if report["status"] != "VIOLATED" {
            report["status"] = json!("UNSUPPORTED");
        }
        return Err("unmatched specification exports".into());
    }
    Ok(())
}
