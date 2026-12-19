use super::{Json, Snapshot, identity, json};
use crate::app::emission::compiler;
use parity_core::{CompiledProject, ProjectFile, check_boundaries};
use std::collections::BTreeMap;

pub(super) fn emit(tree: &Snapshot, report: &mut Json) -> Result<Snapshot, String> {
    if tree.files.keys().any(|k| {
        std::path::Path::new(k)
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("cjs") || s.eq_ignore_ascii_case("cts"))
    }) {
        return Err("CommonJS files outside emitted ESM policy".into());
    }
    report["trusted_computing_base"]
        .as_array_mut()
        .expect("array")
        .push(json!(
            "Pinned TypeScript 7.0.2 isolated compiler and libraries, manifest and root resolver"
        ));
    report["assumptions"].as_array_mut().expect("array").push(json!("Only the pinned isolated ESM output is consumed. The root config's explicit bundler paths are authoritative. No additional inherited mappings, plugins, transforms or package remapping. Case-sensitive paths with unique file or index resolution."));
    report["resource_budget"]["compiler_seconds"] = json!(60);
    report["policy"]["resolution"] = json!(
        "emitted ESM, root wildcard aliases, exact TypeScript extensions when enabled and unique .js or index.js fallback"
    );
    report["source_mode"] = json!("compiler output with byte positions in emitted JavaScript");
    let output = compiler::single(tree, report)?;
    report["emitted_snapshot"] = json!({"sha256":identity(&output),"files":output.files.len()});
    report["status"] = json!("UNSUPPORTED");
    Ok(output)
}

pub(super) fn analyze<'a>(
    tree: &'a Snapshot,
    emitted: &'a Snapshot,
    report: &mut Json,
) -> Result<CompiledProject<'a>, String> {
    let files = emitted
        .files
        .iter()
        .map(|(key, js)| {
            Ok((
                key.clone(),
                ProjectFile {
                    path: tree.files[key].path.as_str(),
                    text: Some(js.source()?.text),
                },
            ))
        })
        .collect::<Result<_, String>>()?;
    let manifests = if report.get("packages").is_some() {
        report["assumptions"].as_array_mut().expect("array").push(json!("Package directories supplied explicitly. Workspace imports follow self references and workspace:* dependencies through exact or wildcard exports. No implicit path remapping inside a package."));
        tree.manifests()?
    } else {
        BTreeMap::new()
    };
    let result = check_boundaries(tree.config()?, &files, &manifests)?;
    report["policy"]["config_sha256"] = json!(tree.files.get("tsconfig.json").map(|f| &f.digest));
    Ok(result)
}

#[derive(Default)]
struct Counts {
    verified: usize,
    violated: usize,
    unresolved: usize,
}
impl Counts {
    fn add(&mut self, status: &str) {
        match status {
            "MODEL_CHECKED" => self.verified += 1,
            "VIOLATED" => self.violated += 1,
            _ => self.unresolved += 1,
        }
    }
    fn json(&self) -> Json {
        json!({"total":self.verified+self.violated+self.unresolved,"verified":self.verified,"violated":self.violated,"unresolved":self.unresolved})
    }
    fn status(&self) -> &'static str {
        if self.violated > 0 {
            "VIOLATED"
        } else if self.unresolved > 0 || self.verified == 0 {
            "UNSUPPORTED"
        } else {
            "MODEL_CHECKED"
        }
    }
}

pub(super) fn boundaries(
    tree: &Snapshot,
    rest: &[String],
    report: &mut Json,
) -> Result<(), String> {
    report["schema_version"] = json!("parity.boundaries.v1");
    report["mode"] = json!("boundaries");
    report["semantic_model"] = json!("emitted-esm-jsx-boundaries-v1");
    report["scope"] = json!(
        "Local ESM requests, direct React automatic factories and parameter patterns for resolved direct calls. Site contracts apply if evaluated to the binding point. No claim of reachability, completion, rendering or application correctness."
    );
    report["policy"] = json!({"external_exports":"unresolved","jsx_runtime":"react/jsx-runtime"});
    report["assumptions"] = json!([
        "Stable initialized ESM declarations, pristine prototypes and array iterators. React automatic jsx/jsxs/Fragment runtime with plain data props, key removed, no defaultProps or injected component inputs."
    ]);
    report["limitations"] = json!([
        "No dynamic dispatch, unlinked callees, framework transforms, type checking, default expression evaluation, application code execution or whole-program proof. Counts measure individual obligations."
    ]);
    report["trusted_computing_base"] = json!([
        "Git snapshot, Oxc 0.161.0 ESM and binding semantics, Parity export search, descriptor and pattern rules"
    ]);
    report["resource_budget"] = json!({"requests":100_000,"calls":250_000,"module_bytes":65536,"destructuring_depth":6,"provider_steps":1_000_000});
    if !rest.is_empty() && rest != ["--format", "json"] {
        return Err("boundary checks accept only --format json".into());
    }
    let emitted = emit(tree, report)?;
    let result = analyze(tree, &emitted, report)?;
    let mut totals = Counts::default();
    let mut by_kind = BTreeMap::<&str, Counts>::new();
    let mut reasons = BTreeMap::<&str, usize>::new();
    let mut no_sites = 0;
    let mut calls = 0;
    let mut factories = 0;
    for module in result.modules().values() {
        calls += module.calls;
        factories += module.factories;
        no_sites += usize::from(module.checks.is_empty());
        for check in &module.checks {
            totals.add(check.status);
            by_kind.entry(check.kind).or_default().add(check.status);
            if check.status != "MODEL_CHECKED" {
                *reasons.entry(check.reason).or_default() += 1;
            }
        }
    }
    report["status"] = json!(totals.status());
    report["coverage"] = totals.json();
    report["coverage"]["unit"] = json!("boundary_obligations");
    report["coverage"]["by_kind"] = json!(
        by_kind
            .into_iter()
            .map(|(k, v)| (k, v.json()))
            .collect::<BTreeMap<_, _>>()
    );
    report["inventory"] = json!({"modules":result.modules().len(),"without_obligations":no_sites,"calls":calls,"jsx_factories":factories,"blockers":reasons});
    report["project"] = json!(result);
    Ok(())
}
