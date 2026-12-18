pub(super) mod changes;
pub(super) mod emission;
mod locals;
pub(super) mod snapshot;
mod views;

use self::snapshot::{File, Snapshot};
use super::{CompareOptions, modules, options};
use parity_core::{Application, Comparison, ProjectGraph, lower_comparison, sha256};
use serde_json::{Value as Json, json};
use std::{collections::BTreeSet, time::Instant};

fn git_options<'a>(
    args: &'a [String],
    mut flags: Option<&mut Vec<String>>,
) -> Result<(&'a str, Option<&'a str>), String> {
    let mut root = None;
    let mut candidate = None;
    let mut rest = args.iter();
    while let Some(option) = rest.next() {
        let target = match option.as_str() {
            "--root" => &mut root,
            "--candidate" => &mut candidate,
            _ => {
                flags
                    .as_mut()
                    .ok_or_else(|| format!("unexpected option {option}"))?
                    .push(option.clone());
                continue;
            }
        };
        let value = rest
            .next()
            .filter(|s| !s.is_empty() && !s.starts_with("--"))
            .ok_or_else(|| format!("expected value for {option}"))?;
        if target.replace(value.as_str()).is_some() {
            return Err(format!("duplicate {option}"));
        }
    }
    Ok((root.unwrap_or("."), candidate))
}

fn git_snapshots(
    root: &str,
    revision: &str,
    candidate: Option<&str>,
) -> Result<(Json, [Snapshot; 2]), String> {
    let id = Snapshot::commit(root, revision)?;
    let other = candidate
        .map(|rev| Snapshot::commit(root, rev))
        .transpose()?;
    let left = Snapshot::revision(root, &id)?;
    let right = if let Some(commit) = &other {
        let tree = Snapshot::revision(root, commit)?;
        if left.files.is_empty() || tree.files.is_empty() {
            return Err("a Git comparison requires a nonempty subtree at both revisions".into());
        }
        tree
    } else {
        Snapshot::worktree(root)?
    };
    let name = other
        .as_deref()
        .unwrap_or("working tree including non-ignored untracked files");
    Ok((
        json!({"kind":"git","root":root,"commit":id,"candidate":name}),
        [left, right],
    ))
}

pub(super) fn against(args: &[String], r: &mut Json) -> Result<(), String> {
    let revision = args
        .get(2)
        .ok_or("expected --against REV [--candidate REV] [--root directory]")?;
    let mut flags = args[..3].to_vec();
    let (root, candidate) = git_options(&args[3..], Some(&mut flags))?;
    let opts = options(&flags, r)?;
    policy(&opts)?;
    let (origin, [left, right]) = git_snapshots(root, revision, candidate)?;
    compare([&left, &right], &origin, &opts, args[0] == "project", r)
}

pub(super) fn directories(
    roots: [&str; 2],
    opts: &CompareOptions<'_>,
    project: bool,
    r: &mut Json,
) -> Result<(), String> {
    policy(opts)?;
    let [a, b] = roots.map(Snapshot::directory);
    compare(
        [&a?, &b?],
        &json!({"kind":"directories","roots":roots}),
        opts,
        project,
        r,
    )
}

fn policy(opts: &CompareOptions<'_>) -> Result<(), String> {
    if opts.name.is_some()
        || opts.proof_path.is_some()
        || opts.emit.is_some()
        || opts.domains.is_some()
    {
        return Err("application checks allow assumption flags and JSON format only".into());
    }
    Ok(())
}

pub(super) fn identity(tree: &Snapshot) -> String {
    let manifest: Vec<_> = tree
        .files
        .iter()
        .map(|(key, file)| (key, &file.path, &file.digest))
        .collect();
    sha256(&serde_json::to_vec(&manifest).expect("snapshot serialization"))
}

struct Run<'a> {
    apps: [Application<'a>; 2],
    remaining: usize,
    started: Instant,
}

impl Run<'_> {
    fn check(
        &mut self,
        key: &str,
        files: [&File; 2],
        opts: &CompareOptions<'_>,
        template: &Json,
    ) -> Result<Json, String> {
        let start = Instant::now();
        let [left, right] = files.map(File::source);
        let sources = [left?, right?];
        let languages = sources.map(|s| s.language);
        let texts = sources.map(|s| s.text);
        let [a, b] = &mut self.apps;
        let (comparison, issue) = match a.compare(b, key, opts.records) {
            Ok(result) => (result, None),
            Err(reason) => {
                let isolated =
                    lower_comparison(texts, languages, None, opts.intrinsics, opts.records)
                        .map_err(|_| reason.clone())?;
                (isolated, Some(reason))
            }
        };
        let Comparison::Exports(entries) = &comparison else {
            return Err("no matching runtime exports".into());
        };
        let count = entries
            .values()
            .flatten()
            .map(|e| e.components.len())
            .sum::<usize>();
        if count > self.remaining {
            return Err("application observation budget exceeded".into());
        }
        self.remaining -= count;
        let mut report = template.clone();
        report["sources"] = json!(files.map(|file| &file.path));
        report["source_languages"] = json!(languages);
        report["parsing_lowering_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        modules::compare(&mut report, &texts, comparison, opts)?;
        report["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        Ok(if let Some(reason) = issue {
            json!({"status":"UNSUPPORTED","diagnostic":reason,"isolated":report})
        } else {
            json!({"status":report["status"],"module":report,"imports":[a.imports(key),b.imports(key)]})
        })
    }

    fn file(
        &mut self,
        key: &str,
        files: [Option<&File>; 2],
        opts: &CompareOptions<'_>,
        template: &Json,
    ) -> Json {
        let mut report = match files {
            [None, _] => json!({"status":"UNSUPPORTED","diagnostic":"candidate-only file"}),
            [_, None] => json!({"status":"UNSUPPORTED","diagnostic":"missing candidate file"}),
            [Some(a), Some(b)] => {
                if self.started.elapsed().as_secs() >= 120 {
                    json!({"status":"TIMEOUT","diagnostic":"application scheduling deadline exceeded"})
                } else {
                    self.check(key, [a, b], opts, template)
                        .unwrap_or_else(|e| json!({"status":"UNSUPPORTED","diagnostic":e}))
                }
            }
        };
        report["path"] = json!(key);
        report["snapshots"] =
            json!(files.map(|file| file.map(|f| json!({"path":f.path,"sha256":f.digest}))));
        report
    }
}

fn compare(
    trees: [&Snapshot; 2],
    origin: &Json,
    opts: &CompareOptions<'_>,
    project: bool,
    r: &mut Json,
) -> Result<(), String> {
    let started = Instant::now();
    let (apps, graphs) = if project {
        let [a, b] = trees.map(|tree| tree.project(opts.intrinsics));
        let (left, lgraph) = a.map_err(|e| format!("original: {e}"))?;
        let (right, rgraph) = b.map_err(|e| format!("candidate: {e}"))?;
        ([left, right], Some([lgraph, rgraph]))
    } else {
        let apps = trees.map(|tree| {
            Application::new(
                tree.files
                    .iter()
                    .filter_map(|(key, file)| {
                        file.source().ok().map(|source| (key.clone(), source))
                    })
                    .collect(),
                opts.intrinsics,
            )
        });
        (apps, None)
    };
    let mut keys: BTreeSet<_> = trees
        .iter()
        .flat_map(|tree| tree.files.keys().map(String::as_str))
        .collect();
    if graphs
        .as_ref()
        .is_some_and(|pair| pair.iter().all(|g| !g.inherited))
    {
        keys.remove("tsconfig.json");
    }
    if keys.is_empty() {
        return Err("empty application".into());
    }
    let mut run = Run {
        apps,
        remaining: 2048,
        started,
    };
    let mut files: Vec<_> = keys
        .into_iter()
        .map(|key| run.file(key, trees.map(|t| t.files.get(key)), opts, r))
        .collect();
    if let Some(graphs) = &graphs {
        views::check(&mut files, trees, graphs, &mut run.remaining, started);
    }
    let diagnostics = project.then(|| locals::scan(&mut files, trees, opts, r, started));
    let views = project.then(|| scan_jsx(&mut files, trees, started));
    finish(r, trees, origin, files, run.remaining, graphs.as_ref());
    if let Some(summary) = views {
        r["project"]["jsx"] = summary;
    }
    if let Some(summary) = diagnostics {
        r["project"]["locals"] = summary;
    }
    Ok(())
}

fn finish(
    r: &mut Json,
    trees: [&Snapshot; 2],
    origin: &Json,
    files: Vec<Json>,
    remaining: usize,
    graphs: Option<&[ProjectGraph; 2]>,
) {
    let count = |status: &str| files.iter().filter(|file| file["status"] == status).count();
    let verified = count("SOLVER_VERIFIED");
    let different = count("NOT_EQUIVALENT");
    let unresolved = files.len() - verified - different;
    let mut changes: BTreeSet<String> = files
        .iter()
        .filter(|f| f["snapshots"][0] != f["snapshots"][1])
        .map(|f| f["path"].as_str().expect("file key").to_owned())
        .collect();
    let observations = observation_counts(&files);
    let status = if unresolved == 0 {
        modules::aggregate(&files)
    } else if count("TIMEOUT") > 0 {
        "TIMEOUT"
    } else if count("INCONCLUSIVE") > 0 {
        "INCONCLUSIVE"
    } else {
        "UNSUPPORTED"
    };
    *r = json!({
        "schema_version":"parity.application.v1","status":status,"origin":origin,
        "snapshot_sha256":trees.map(identity),
        "scope":"All files must form closed acyclic pure ESM graphs. Compare every exported primitive and every exported operation by runtime path and name at exact arity under its reported contract. Excludes UI, bundlers, external effects, reflection and identity.",
        "observable_equivalence":"Effect-free initialization with Object.is on primitive exports, followed by any finite sequence of independent calls on valid inputs. Same shape and Object.is per result component.",
        "trusted_computing_base":["Snapshot inventory, Git when selected, Oxc parsing and binding resolution, Parity linking and IR substitution, and each observation's reported trusted components"],
        "assumptions":["Stable snapshots and exact case-sensitive ESM resolution after type erasure. No host transforms, external modules or caller reflection.", "Inputs to each operation must satisfy its reported domain. Isolated results are diagnostic only."],
        "resource_budget":{"files_per_tree":20000,"bytes_per_tree":134_217_728,"file_bytes":8_388_608,"observations":2048,"schedule_seconds":120,"import_depth":32,"imports_per_module":32,"imported_ir_nodes_per_tree":1_000_000},
        "coverage":{"total":files.len(),"verified":verified,"different":different,"unresolved":unresolved,"observations":2048-remaining},
        "changed_files":changes.len(),"observation_coverage":observations,
    });
    r["files"] = Json::Array(files);
    if let Some([left, right]) = graphs {
        let configs = trees.map(|tree| &tree.files["tsconfig.json"].digest);
        if configs[0] != configs[1] {
            changes.insert("tsconfig.json".into());
        }
        r["changed_files"] = json!(changes.len());
        let affected = left.affected(right, changes);
        let routes: Vec<_> = left
            .route_roots()
            .union(right.route_roots())
            .filter(|path| affected.contains(*path))
            .collect();
        r["project"] = json!({
            "config_sha256": configs,
            "graphs": [left,right],
            "affected": affected,
            "affected_routes":routes,
            "differences":differences(r["files"].as_array().expect("files")),
            "scope":"Diagnostic static reachability under local resolution assumptions. Next app route conventions are discovery hints. Gaps, dynamic imports and external packages can hide dependencies. Every file is still checked.",
        });
        r["assumptions"][0] = json!(
            "Stable snapshots. Runtime resolves local imports exactly as recorded under the case-sensitive bundler model. Only root paths and local files participate. No inherited overrides, host transforms, external modules or caller reflection."
        );
        if r["files"]
            .as_array()
            .expect("files")
            .iter()
            .any(|f| f["linked_jsx"].is_object())
        {
            views::contract(r);
        }
        r["trusted_computing_base"].as_array_mut().expect("array").push(json!("Parity project configuration, Oxc module records and local resolver. Independently validate the recorded resolution against the intended build."));
    }
}

fn differences(files: &[Json]) -> Vec<Json> {
    let mut changes = Vec::new();
    for file in files {
        for scope in ["module", "isolated", "locals", "jsx", "linked_jsx"] {
            for entry in file[scope]["entries"].as_array().into_iter().flatten() {
                if entry["status"] == "NOT_EQUIVALENT" {
                    changes.push(json!({"path":file["path"],"scope":scope,"name":entry["name"]}));
                }
            }
        }
    }
    changes
}

fn observation_counts(files: &[Json]) -> Json {
    let mut verified = 0;
    let mut different = 0;
    let mut unresolved = 0;
    let mut isolated = 0;
    for file in files {
        if let Some(entries) = file["linked_jsx"]["entries"].as_array() {
            for entry in entries {
                match entry["status"].as_str() {
                    Some("SOLVER_VERIFIED") => verified += 1,
                    Some("NOT_EQUIVALENT") => different += 1,
                    _ => unresolved += 1,
                }
            }
            continue;
        }
        let linked = file["module"].is_object();
        let module = if linked {
            &file["module"]
        } else {
            &file["isolated"]
        };
        for entry in module["entries"].as_array().into_iter().flatten() {
            for result in entry["observations"].as_array().into_iter().flatten() {
                if !linked {
                    isolated += 1;
                    continue;
                }
                match result["status"].as_str() {
                    Some("SOLVER_VERIFIED") => verified += 1,
                    Some("NOT_EQUIVALENT") => different += 1,
                    _ => unresolved += 1,
                }
            }
        }
    }
    json!({"verified":verified,"different":different,"unresolved":unresolved,"isolated":isolated})
}

fn scan_jsx(files: &mut [Json], trees: [&Snapshot; 2], started: Instant) -> Json {
    let mut remaining = 256;
    let mut verified = 0;
    let mut different = 0;
    let mut unresolved = 0;
    let mut skipped = 0;
    let mut work: Vec<_> = files
        .iter_mut()
        .filter(|f| f["status"] == "UNSUPPORTED" && f["linked_jsx"].is_null())
        .collect();
    work.sort_by_key(|f| f["snapshots"][0] == f["snapshots"][1]);
    for file in work {
        let key = file["path"].as_str().expect("runtime path");
        let [Some(a), Some(b)] = trees.map(|tree| tree.files.get(key)) else {
            continue;
        };
        let paths = [a.path.as_str(), b.path.as_str()];
        if !paths.iter().all(|path| super::jsx::supported(path)) {
            continue;
        }
        let Some(texts) = a
            .declaration_source()
            .zip(b.declaration_source())
            .map(|(a, b)| [a.text, b.text])
        else {
            file["jsx_diagnostic"] = json!("missing or oversized JSX input");
            skipped += 1;
            continue;
        };
        if started.elapsed().as_secs() >= 120 || remaining == 0 {
            file["jsx_diagnostic"] = json!("JSX scheduling budget exhausted");
            skipped += 1;
            continue;
        }
        match super::jsx::compare(paths, texts, &mut remaining, started) {
            Ok(report) => {
                let entries = report["entries"].as_array().expect("entries");
                if entries.is_empty() {
                    continue;
                }
                for e in entries {
                    match e["status"].as_str() {
                        Some("SOLVER_VERIFIED") => verified += 1,
                        Some("NOT_EQUIVALENT") => different += 1,
                        _ => unresolved += 1,
                    }
                }
                file["jsx"] = report;
            }
            Err(error) => {
                file["jsx_diagnostic"] = json!(error);
                skipped += 1;
            }
        }
    }
    json!({"verified":verified,"different":different,"unresolved":unresolved,"skipped_files":skipped,"queries":256-remaining,"query_limit":256,
       "scope":"Isolated JSX descriptor comparisons only. Excludes React rendering and effects. No module credit."})
}
