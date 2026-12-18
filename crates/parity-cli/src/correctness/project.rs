use super::{Json, MODELED_INPUTS, Request, aggregate, json, lower_exports, parse_flags};
use crate::app::{identity, snapshot::Snapshot};
use std::{
    path::Path,
    time::{Duration, Instant},
};

pub(super) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    let (root, rest) = args.split_first().ok_or("expected Git worktree root")?;
    if root.starts_with("--")
        || root.is_empty()
        || rest.iter().any(|arg| {
            !matches!(
                arg.as_str(),
                "--assume-numeric-intrinsics" | "--assume-math-max" | "--assume-stable-math"
            )
        })
    {
        return Err("expected verify --root directory [intrinsic assumption]".into());
    }
    let flags = parse_flags(rest, report)?;
    let assumptions = report["assumptions"].as_array_mut().expect("assumptions");
    assumptions.push(json!(MODELED_INPUTS));
    assumptions.push(json!("Initialized stable declaration and helper bindings"));
    report["scope"] = json!(
        "Normal return of isolated runtime exports in JS and TS modules of one Git worktree. JSX, unlowerable modules and empty export sets block success. No claim about initialization, callers or business rules."
    );
    report["resource_budget"]["analysis_start_deadline_seconds"] = json!(90);
    let tree = Snapshot::worktree(root)?;
    report["snapshot"] = json!({"root":root,"sha256":identity(&tree),"files":tree.files.len(),"selection":"Git tracked and non-ignored untracked files"});
    let request = Request {
        specs: None,
        baseline: None,
        flags,
        finite: false,
        model: false,
    };
    let start = Instant::now();
    let mut files = vec![];
    for file in tree.files.values() {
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
            match file.source().and_then(|source| {
                lower_exports(source.text, source.language, request.flags.intrinsics)
            }) {
                Ok(functions) => request.assess_exports(&functions, &mut row),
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
    Ok(())
}
