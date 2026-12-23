use super::{Json, json};
use parity_core::{Dependency, ReactRuntime};
use std::{fs, io::Read, path::Path};

fn read(root: &Path, path: &str) -> Result<String, String> {
    let mut file = root.to_owned();
    for name in path.split('/') {
        file.push(name);
        if file
            .symlink_metadata()
            .map_err(|e| e.to_string())?
            .is_symlink()
        {
            return Err("symlink inside dependency snapshot".into());
        }
    }
    if !file.is_file() {
        return Err("expected regular dependency input".into());
    }
    let mut text = String::new();
    fs::File::open(file)
        .and_then(|f| f.take(65537).read_to_string(&mut text))
        .map_err(|e| e.to_string())?;
    if text.len() > 65536 {
        return Err("dependency input exceeds 64 KiB".into());
    }
    Ok(text)
}

pub(super) fn inputs(combined: bool, rest: &mut &[String]) -> Result<Vec<Dependency>, String> {
    let mut inputs = Vec::new();
    while combined
        && let [option, path, more @ ..] = *rest
        && option == "--dependency"
    {
        if inputs.len() >= 16 || path.starts_with("--") || path.is_empty() {
            return Err("expected up to 16 dependency roots".into());
        }
        let root = Path::new(path).canonicalize().map_err(|e| e.to_string())?;
        let manifest = read(&root, "package.json")?;
        let source = read(&root, &Dependency::entry(&manifest)?)?;
        inputs.push(Dependency::inspect(&manifest, &source)?);
        *rest = more;
    }
    Ok(inputs)
}

pub(super) fn policy(report: &mut Json) {
    report["policy"]["dependency_startup"] = json!(true);
    report["assumptions"].as_array_mut().expect("array").push(json!("Each supplied dependency snapshot is the unique runtime binding for its declared owners under import and default conditions. No nested remapping, plugins, alternate resolutions, transformations or concurrent filesystem changes. Standard unmodified ECMAScript intrinsics including typed arrays, map insertion, regular expressions, Error construction without stack hooks, and pristine Function and Object prototypes. Sufficient allocation and stack resources."));
    report["limitations"].as_array_mut().expect("array").push(json!("Dependency analysis covers only self-contained ESM entry initialization, named export presence and listed unary closure factories. No verification of deferred bodies, runtime version selection or package provenance."));
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Dependency manifest and snapshot selection, Oxc syntax and binding resolution, eager evaluation and fresh allocation analysis"));
    report["resource_budget"]["dependency_startup"] = json!({"packages":16,"file_bytes":65536,"syntax_cost":32768,"expressions_per_package":65536,"depth":32,"iterations_per_summary":65536,"typed_elements_per_summary":65536});
}

pub(super) fn runtime(
    combined: bool,
    rest: &mut &[String],
) -> Result<Option<ReactRuntime>, String> {
    if combined
        && let [flag, path, tail @ ..] = *rest
        && flag == "--react-runtime"
        && !path.is_empty()
        && !path.starts_with("--")
    {
        *rest = tail;
        let root = Path::new(path).canonicalize().map_err(|e| e.to_string())?;
        let [manifest, client, server, default_body, server_body] =
            ReactRuntime::FILES.map(|f| read(&root, f));
        return ReactRuntime::inspect([
            &manifest?,
            &client?,
            &server?,
            &default_body?,
            &server_body?,
        ])
        .map(Some);
    }
    Ok(None)
}

pub(super) fn runtime_policy(report: &mut Json) {
    report["policy"]["react_runtime"] = json!(true);
    report["assumptions"].as_array_mut().expect("array").push(json!("The supplied production React distribution supplies the direct registration bindings unchanged. Its CommonJS wrappers, captured bindings and exports are initialized and stable. A client-only registration requires an emitted use client directive and the default production entry. Shared registrations must pass both default and react-server checks. Other host contracts remain client-only."));
    report["limitations"].as_array_mut().expect("array").push(json!("Checks registration only. No claim about subsequent function invocation, cache keys, cache lifetime, server rendering or actual bundler selection."));
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Audited production manifest and wrapper hashes, CommonJS export identity, Oxc binding and eager body analysis"));
}

pub(super) fn interfaces(
    combined: bool,
    rest: &mut &[String],
) -> Result<Vec<parity_core::EsmInterface>, String> {
    let mut inputs = vec![];
    while combined
        && let [flag, path, subpath, tail @ ..] = *rest
        && flag == "--esm-interface"
    {
        if inputs.len() >= 16
            || path.starts_with("--")
            || path.is_empty()
            || subpath.starts_with("--")
        {
            return Err("expected up to 16 ESM interface roots and subpaths".into());
        }
        let root = Path::new(path).canonicalize().map_err(|e| e.to_string())?;
        let manifest = read(&root, "package.json")?;
        inputs.push(parity_core::EsmInterface::inspect(
            &manifest,
            subpath,
            |file| read(&root, file),
        )?);
        *rest = tail;
    }
    Ok(inputs)
}

pub(super) fn interface_policy(report: &mut Json) {
    report["policy"]["esm_interfaces"] = json!(true);
    report["assumptions"].as_array_mut().expect("array").push(json!("Exact ESM package snapshots and subpath bindings under import conditions, with stable initialized exports, no loader remapping or concurrent mutation. Standard client React.forwardRef and React.memo and unchanged wrapper identities and render functions."));
    report["limitations"].as_array_mut().expect("array").push(json!("ESM namespace evidence covers explicit export chains and plain parameter binding only. It does not establish package initialization, unvisited imports, rendering, effects or provenance."));
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Supplied package bytes, ESM namespace resolution and Oxc component declaration analysis"));
    report["resource_budget"]["esm_interfaces"] = json!({"subpaths":16,"modules_per_subpath":128,"bytes_per_subpath":4_194_304,"module_bytes":65536,"forwarding_depth":8});
}
