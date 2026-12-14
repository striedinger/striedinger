use super::{BTreeMap, Json, Snapshot, changes, compiler, identity, initial_report, json, sha256};
use parity_core::{ECMA262_REVISION, initialization};

fn configure(report: &mut Json) {
    *report = initial_report();
    report
        .as_object_mut()
        .expect("emission report")
        .remove("changes");
    report["schema_version"] = json!("parity.initialization.v1");
    report["semantic_model"] = json!("closed-esm-v1");
    report["specification_revision"] = json!(ECMA262_REVISION);
    report["scope"] = json!(
        "Every emitted module separately as a fresh entry in the closed synchronous graph. No bundled, framework, browser loader or deployment guarantee."
    );
    report["input_domain"] = json!(
        "All corresponding initial realms, globals and external choices under the closed host model."
    );
    report["assumptions"] = json!([
        "Stable snapshots and the pinned TypeScript emission. Only emitted strict ESM is executed.",
        "A fresh registry and synchronous acyclic evaluation per entry. Loading exact case-sensitive relative paths from the snapshot is total and invisible. Module identity is its normalized path.",
        "No reentrant module loading or observation of source, positions, stacks, error wording, registry, weak reachability, instrumentation, timing or resource limits."
    ]);
    report["observable_equivalence"] = json!(
        "Same exported live bindings, ordered executable module bodies, effects and normal, abrupt or divergent outcome for each fresh entry."
    );
    report["trusted_computing_base"] = json!([
        "Git, OS, filesystem, SHA-256 and pinned TypeScript native compiler and libraries",
        "Oxc 0.161.0 strict ESM syntax, spans and references",
        "Parity record extraction, live binding resolution, inert declaration classification and graph traversal"
    ]);
    report["resource_budget"]["modules"] = json!(256);
    report["resource_budget"]["graph_entries"] = json!(4096);
    report["resource_budget"]["syntax_units"] = json!(8192);
    report["resource_budget"]["prefix_declarations"] = json!(128);
    report["rule"] = json!({"model":"initialization-v1","theorem":"Parity.Initialization.equivalent","sha256":sha256(crate::proof::INITIALIZATION.as_bytes()),"checked_during_emission":false});
}

fn manifest(trees: &[Snapshot; 2], outputs: &[Snapshot; 2]) -> Result<(), String> {
    if !trees[0].files.keys().eq(trees[1].files.keys())
        || !outputs[0].files.keys().eq(outputs[1].files.keys())
    {
        return Err("closed graph requires identical file sets".into());
    }
    for (key, a) in &trees[0].files {
        let b = &trees[1].files[key];
        if a.path != b.path || (!outputs[0].files.contains_key(key) && a.digest != b.digest) {
            return Err(format!("{key}: changed path or non-module file"));
        }
    }
    Ok(())
}

fn package_profile(report: &mut Json) {
    report["schema_version"] = json!("parity.package.v1");
    report["semantic_model"] = json!("closed-package-esm-v1");
    report["scope"] = json!(
        "Every literal package export as a fresh public entry. No private path, bundler, framework, native package loader, build or type API guarantee."
    );
    report["assumptions"].as_array_mut().expect("initialization assumptions").push(json!("Only the unchanged root package.json exports map selects entries. Targets denote exact source files under pinned isolated ESM emission. No other entry mechanism, conditional resolution, filesystem or private path observation."));
    report["trusted_computing_base"].as_array_mut().expect("initialization trust").push(json!("Parity manifest decoding, public target mapping, executable body pairing and live cell correspondence"));
    report["resource_budget"]["public_entries"] = json!(128);
    report["package_rule"] = json!({"model":"package-entries-v1","theorem":"Parity.Package.entries","sha256":sha256(crate::proof::PACKAGE.as_bytes()),"checked_during_emission":false});
}

fn package(
    trees: &[Snapshot; 2],
    outputs: &[Snapshot; 2],
    report: &mut Json,
) -> Result<(), String> {
    let manifest = trees[0]
        .package
        .as_deref()
        .ok_or("expected a UTF-8 root package.json up to 64 KiB")?;
    if trees[1].package.as_deref() != Some(manifest) {
        return Err("package.json must be byte-identical".into());
    }
    report["manifest_sha256"] = json!(sha256(manifest.as_bytes()));
    for side in 0..2 {
        for (key, file) in &trees[side].files {
            if !outputs[side].files.contains_key(key)
                && (outputs[1 - side].files.contains_key(key)
                    || trees[1 - side]
                        .files
                        .get(key)
                        .is_none_or(|other| file.path != other.path || file.digest != other.digest))
            {
                return Err(format!("{key}: non-module artifact changed"));
            }
        }
    }
    let files = [0, 1].map(|i| {
        outputs[i]
            .files
            .iter()
            .map(|(path, file)| {
                Ok((
                    path.clone(),
                    parity_core::ProjectFile {
                        path: &trees[i].files[path].path,
                        text: Some(file.source()?.text),
                    },
                ))
            })
            .collect::<Result<BTreeMap<_, _>, String>>()
    });
    let [a, b] = files;
    let (a, b) = (a?, b?);
    let graph = parity_core::package_initialization(manifest, [&a, &b])?;
    report["graph"] = json!(graph);
    report["coverage"] =
        json!({"public_entries":graph.entry_count(),"modules":[a.len(),b.len()],"unresolved":0});
    report["evidence_kind"] = json!("package_initialization");
    report["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}

pub(super) fn run(args: &[String], report: &mut Json, public: bool) -> Result<(), String> {
    configure(report);
    if public {
        package_profile(report);
    }
    let args = match args {
        [rest @ .., flag, format] if flag == "--format" && format == "json" => rest,
        _ => args,
    };
    let (origin, trees) = changes::snapshots(args)?;
    report["origin"] = origin;
    report["snapshot_sha256"] = json!(trees.each_ref().map(identity));
    report["status"] = json!("INCONCLUSIVE");
    let (outputs, _) = compiler::pair(&trees, report, false, None)?;
    report["emitted_snapshot_sha256"] = json!(outputs.each_ref().map(identity));
    report["status"] = json!("UNSUPPORTED");
    if public {
        return package(&trees, &outputs, report);
    }
    manifest(&trees, &outputs)?;
    let mut files = BTreeMap::new();
    for (path, left) in &outputs[0].files {
        files.insert(
            path.clone(),
            [left.source()?.text, outputs[1].files[path].source()?.text],
        );
    }
    let graph = initialization(&files)?;
    report["graph"] = json!(graph);
    report["coverage"] = json!({"entries":files.len(),"changed_modules":files.values().filter(|s|s[0]!=s[1]).count(),"unresolved":0});
    report["evidence_kind"] = json!("closed_esm_initialization");
    report["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}
