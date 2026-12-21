use super::{Json, json};
use parity_core::Dependency;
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
    report["semantic_model"] = json!("compiled-application-contracts-v7");
    report["policy"]["dependency_startup"] = json!(true);
    report["assumptions"].as_array_mut().expect("array").push(json!("Each supplied dependency snapshot is the unique runtime binding for its declared owners under import and default conditions. No nested remapping, plugins, alternate resolutions, transformations or concurrent filesystem changes. Standard unmodified ECMAScript intrinsics including typed arrays, map insertion, regular expressions, Error construction without stack hooks, and pristine Function and Object prototypes. Sufficient allocation and stack resources."));
    report["limitations"].as_array_mut().expect("array").push(json!("Dependency analysis covers only self-contained ESM entry initialization, named export presence and listed unary closure factories. No verification of deferred bodies, runtime version selection or package provenance."));
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Dependency manifest and snapshot selection, Oxc syntax and binding resolution, eager evaluation and fresh allocation analysis"));
    report["resource_budget"]["dependency_startup"] = json!({"packages":16,"file_bytes":65536,"syntax_cost":32768,"expressions_per_package":65536,"depth":32,"iterations_per_summary":65536,"typed_elements_per_summary":65536});
}
