use super::{Json, Snapshot, json};
use parity_core::CompiledProject;
use std::{
    collections::BTreeMap,
    fs,
    io::{ErrorKind, Read},
    path::{Path, PathBuf},
};

pub(super) fn option(combined: bool, rest: &mut &[String]) -> Result<Option<PathBuf>, String> {
    if combined
        && let [flag, path, tail @ ..] = *rest
        && flag == "--package-snapshot"
    {
        let root = Path::new(path);
        if path.is_empty() || path.starts_with("--") || !root.is_dir() {
            return Err("expected a flat package snapshot directory".into());
        }
        *rest = tail;
        return root.canonicalize().map(Some).map_err(|e| e.to_string());
    }
    Ok(None)
}

fn read(root: &Path, key: &str) -> Result<Option<String>, String> {
    let mut path = root.to_owned();
    for part in key.split('/') {
        if matches!(part, "" | "." | "..") || part.contains(['\\', ':']) {
            return Err("invalid package path".into());
        }
        path.push(part);
        match path.symlink_metadata() {
            Ok(meta) if meta.is_symlink() => return Err("symlink in package snapshot".into()),
            Ok(_) => (),
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.to_string()),
        }
    }
    if path.is_dir() {
        return Ok(None);
    }
    if !path.is_file() {
        return Err("expected regular package source".into());
    }
    let mut s = String::new();
    fs::File::open(path)
        .and_then(|f| f.take(4_194_305).read_to_string(&mut s))
        .map_err(|e| e.to_string())?;
    Ok(Some(s))
}

pub(super) fn link<'a>(
    root: Option<&Path>,
    project: CompiledProject<'a>,
    tree: &Snapshot,
    report: &mut Json,
) -> Result<CompiledProject<'a>, String> {
    let Some(root) = root else { return Ok(project) };
    report["semantic_model"] = json!("compiled-application-contracts-v38");
    report["policy"]["package_snapshot"] = json!(true);
    report["assumptions"].as_array_mut().expect("array").push(json!("The supplied flat, case-sensitive UTF-8 package tree and its optional workspace development manifest are the exact immutable resolution environment. Import/default conditions, module before main, .js and directory index fallback, no remapping. Node metadata uses stock Node import conditions. CommonJS uses the reviewed production namespaces. Next compiler transforms are assumed for the pinned font catalog and root layout. CSS side effects and JSON defaults use a bundler."));
    report["limitations"].as_array_mut().expect("array").push(json!("Snapshot links check requested entry paths and static names only. Dynamic imports establish the entry only. No guarantee of package provenance, loading, evaluation, returned namespace values, thenables, style processing, computed URL destinations, generated implementations or framework placement. Source barriers, startup and scalar export obligations remain independent."));
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Approved package bytes, Oxc module records, package and asset resolution, reviewed CommonJS surfaces and the Next compiler contract"));
    report["resource_budget"]["package_snapshot"] = json!({"paths":4096,"bytes":67_108_864,"file_bytes":4_194_304,"binding_steps":250_000,"binding_depth":24});
    resolve(root, project, tree, report.get("packages").is_some())
}

pub(super) fn resolve<'a>(
    root: &Path,
    project: CompiledProject<'a>,
    tree: &Snapshot,
    packages: bool,
) -> Result<CompiledProject<'a>, String> {
    let owners = if packages {
        tree.manifests()?
    } else {
        BTreeMap::from([(
            String::new(),
            tree.root_manifest()
                .ok_or("missing root package manifest")?,
        )])
    };
    let assets = tree
        .files
        .values()
        .filter(|f| f.link_asset)
        .map(|f| (f.path.clone(), f.digest.clone()))
        .collect();
    project.link_packages(&owners, &assets, |file| read(root, file))
}
