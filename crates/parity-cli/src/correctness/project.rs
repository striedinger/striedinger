mod catalog;
mod certificate;
mod compiled;
mod dependency;
mod guards;
mod input_guards;
mod parameters;
use super::{Json, MODELED_INPUTS, Request, aggregate, json, parse_flags};
use crate::app::{identity, snapshot::Snapshot};
use std::{
    path::Path,
    time::{Duration, Instant},
};

fn take_flag(rest: &mut &[String], name: &str) -> bool {
    if rest.first().is_some_and(|s| s == name) {
        *rest = &rest[1..];
        true
    } else {
        false
    }
}

fn parse_reducers<'a>(
    combined: bool,
    rest: &mut &'a [String],
) -> Result<std::collections::BTreeMap<&'a str, &'a str>, String> {
    let mut reducers = std::collections::BTreeMap::new();
    while combined
        && let [flag, path, spec, remaining @ ..] = *rest
        && flag == "--boolean-reducer"
    {
        if [path, spec]
            .iter()
            .any(|s| s.is_empty() || s.starts_with("--"))
            || reducers.len() >= 16
            || reducers.insert(path.as_str(), spec.as_str()).is_some()
        {
            return Err(
                "expected up to 16 distinct reducer source paths and specifications".into(),
            );
        }
        *rest = remaining;
    }
    Ok(reducers)
}

fn packages(tree: &mut Snapshot, report: &mut Json, rest: &mut &[String]) -> Result<(), String> {
    if let [flag, path, remaining @ ..] = *rest
        && flag == "--packages"
        && !path.is_empty()
        && !path.starts_with("--")
    {
        let extra = Snapshot::worktree(path)?;
        report["packages"] =
            json!({"root":path,"sha256":identity(&extra),"files":extra.files.len()});
        tree.attach_packages(extra)?;
        *rest = remaining;
    }
    Ok(())
}

fn describe_scope(report: &mut Json) {
    let assumptions = report["assumptions"].as_array_mut().expect("assumptions");
    assumptions.push(json!(MODELED_INPUTS));
    assumptions.push(json!("Initialized stable declaration and helper bindings"));
    assumptions.push(json!("Closed relative ESM graph with paths resolved exactly as reported and no loader hooks or package remapping"));
    report["scope"] = json!(
        "Normal return and selected postconditions for isolated runtime exports linked within one Git worktree. JSX, unverified imports and empty export sets block success. No claim about host initialization, callers or unspecified business rules."
    );
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Git snapshot, runtime path mapping, Oxc binding resolution and scalar import substitution"));
    report["resource_budget"]["analysis_start_deadline_seconds"] = json!(90);
}

pub(super) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    let (root, rest) = args.split_first().ok_or("expected Git worktree root")?;
    if root.is_empty() || root.starts_with("--") {
        return Err("expected Git worktree root".into());
    }
    let mut tree = Snapshot::worktree(root)?;
    report["snapshot"] = json!({"root":root,"sha256":identity(&tree),"files":tree.files.len(),"selection":"Git tracked and non-ignored untracked files"});
    let combined = rest.first().is_some_and(|s| s == "--application");
    let compile = combined || rest.first().is_some_and(|s| s == "--compiler");
    let boundaries = rest.first().is_some_and(|s| s == "--boundaries");
    let mut rest = &rest[usize::from(compile || boundaries)..];
    if compile || boundaries {
        packages(&mut tree, report, &mut rest)?;
    }
    if boundaries {
        return compiled::boundaries(&tree, rest, report);
    }
    let deps = dependency::inputs(combined, &mut rest)?;
    let interfaces = dependency::interfaces(combined, &mut rest)?;
    let catalog = catalog::option(combined, &mut rest)?;
    let react = dependency::runtime(combined, &mut rest)?;
    let options = combined.then(|| compiled::options(&mut rest));
    let domains = parameters::read(combined, &mut rest, &tree)?;
    let input_plan = domains.is_some() && take_flag(&mut rest, "--plan-input-guards");
    let guards = guards::options(combined, domains.is_some(), &mut rest)?;
    let certificate = certificate::options(combined, &mut rest);
    let trace = compiled::trace_option(combined, &mut rest)?;
    let reducers = parse_reducers(combined, &mut rest)?;
    let opts = super::flags(rest, false)?;
    let flags = parse_flags(&opts.rest, report)?;
    if opts.nullable.is_some() || flags.domains.is_some() {
        return Err("worktree checks require full scalar domain".into());
    }
    let specs = opts
        .spec
        .map(|p| super::load(p, "specification", flags.intrinsics, report))
        .transpose()?;

    describe_scope(report);
    report["policy"] = json!({"finite_number_required":opts.finite,"contracts_required":specs.is_some(),"resolution":"relative .js and .mjs imports with .ts and .mts mapped to emitted paths"});
    let request = Request {
        specs,
        baseline: None,
        flags,
        finite: opts.finite,
        nullable: None,
    };
    if compile {
        let runtime = parity_core::ApplicationLinks {
            parameter_domains: None,
            interfaces: &interfaces,
            bundler_urls: options.is_some_and(|o| o.bundler_urls),
            node_builtins: options.is_some_and(|o| o.node_builtins),
            runtime: parity_core::ApplicationRuntime {
                dependencies: &deps,
                react: react.as_ref(),
            },
        };
        compiled::configure(report, options, runtime);
        let emitted = compiled::emit(&tree, report)?;
        let project =
            compiled::analyze(&tree, &emitted, report, options, runtime, domains.as_ref())?;
        if input_plan {
            input_guards::plan(&tree, &emitted, report, options, runtime, &project)?;
        }
        let project = catalog::link(catalog.as_deref(), project, &tree, report)?;
        let app = project.application(request.flags.intrinsics);
        let result = assess(&tree, Some(&emitted), app, &request, report);
        if combined {
            compiled::reducers(&tree, &emitted, &reducers, request.flags.intrinsics, report);
            compiled::combine(&project, report);
            compiled::transitions(&project, trace, report)?;
            if let Some((hints, patterns)) = guards {
                let suggestions = guards::suggestions(&tree, &emitted, &project, hints, patterns)?;
                drop(project);
                guards::plan(
                    &tree,
                    emitted,
                    report,
                    options.ok_or("missing application policy")?,
                    &suggestions,
                    catalog.as_deref(),
                    runtime,
                )?;
            }
            if let Some((path, check)) = certificate {
                certificate::audit(path, check, report)?;
            }
        }
        return result;
    }
    let sources = tree
        .files
        .iter()
        .filter_map(|(k, f)| Some((k.clone(), f.source().ok()?)))
        .collect();
    let app = parity_core::Application::new(sources, request.flags.intrinsics);
    assess(&tree, None, app, &request, report)
}

fn assess(
    tree: &Snapshot,
    emitted: Option<&Snapshot>,
    mut app: parity_core::Application<'_>,
    request: &Request<'_>,
    report: &mut Json,
) -> Result<(), String> {
    let mut unused = request
        .specs
        .iter()
        .flat_map(|map| map.keys().cloned())
        .collect::<std::collections::BTreeSet<_>>();
    let data_allowed = report["policy"]["require_initialization"] == true
        && request.specs.is_none()
        && request.baseline.is_none()
        && !request.finite;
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
            let functions = if let Some(js) = emitted {
                if let Some(output) = js.files.get(key) {
                    row["emitted"] = json!({"path":key,"sha256":output.digest});
                    if data_allowed && let Some(values) = app.only_initialized_data(key) {
                        let entries = values
                            .iter()
                            .map(|(name, &slot)| Request::data_entry(name, slot))
                            .collect();
                        Request::finish_exports(entries, &mut row);
                        files.push(row);
                        continue;
                    }
                    app.contract_exports(key)
                } else {
                    Err("no executable compiler output".into())
                }
            } else {
                file.source().and_then(|_| app.contract_exports(key))
            };
            match functions {
                Ok(functions) => {
                    for name in functions.keys() {
                        for prefix in ["requires", "ensures"] {
                            unused.remove(&format!("{prefix}_{name}"));
                        }
                    }
                    let data = if data_allowed {
                        app.initialized_data(key)
                    } else {
                        None
                    };
                    request.assess_exports(&functions, &mut row, data);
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
    let verified = count("SOLVER_VERIFIED") + count("MODEL_CHECKED");
    let violated = count("VIOLATED");
    report["coverage"] = json!({"unit":"files","total":files.len(),"verified":verified,"violated":violated,"unresolved":files.len()-verified-violated});
    report["status"] = json!(super::export_status(&files));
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
