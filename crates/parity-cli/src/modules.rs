use super::{CompareOptions, describe, prepare, verify, verify_domain};
use parity_core::{Comparison, Entry, Shape, sha256};
use serde_json::{Value as Json, json};
use std::time::Instant;

pub(super) fn aggregate(reports: &[Json]) -> &'static str {
    for status in ["NOT_EQUIVALENT", "TIMEOUT", "INCONCLUSIVE", "UNSUPPORTED"] {
        if reports.iter().any(|r| r["status"] == status) {
            return status;
        }
    }
    if !reports.is_empty() && reports.iter().all(|r| r["status"] == "SOLVER_VERIFIED") {
        "SOLVER_VERIFIED"
    } else {
        "INCONCLUSIVE"
    }
}

fn assess(
    template: &Json,
    sources: &[&str; 2],
    name: Option<&str>,
    entry: Result<Entry, String>,
    options: &CompareOptions<'_>,
) -> Json {
    let entry = match entry {
        Ok(entry) => entry,
        Err(e) => return json!({"name":name,"status":"UNSUPPORTED","diagnostic":e}),
    };
    let mut results = Vec::new();
    for (i, functions) in entry.components.iter().enumerate() {
        let start = Instant::now();
        let mut report = template.clone();
        report
            .as_object_mut()
            .expect("report")
            .remove("parsing_lowering_ms");
        if let Some(name) = name {
            report["function"] = json!(name);
        }
        let path = match &entry.shape {
            Shape::Constant | Shape::Scalar => json!([]),
            Shape::Record { keys } => json!([keys[i]]),
            Shape::Array { .. } => json!([i]),
        };
        report["scope"] = json!(
            "one return observation of an isolated pure terminating declaration at exact arity under the reported runtime assumptions"
        );
        report["observation_path"] = path;
        report["observable_equivalence"] = json!(
            "Object.is on the selected component of the return value, NaN payloads unobservable"
        );
        if entry.shape == Shape::Constant {
            report["scope"] = json!(
                "read an initialized primitive export, represented by closed IR with zero inputs"
            );
            report["observable_equivalence"] = json!("Object.is on the exported primitive value");
        }
        describe(&mut report, functions, sources);
        let layout = entry.layout.as_ref();
        let domains = verify_domain(&mut report, functions, layout, options.domains.clone());
        if let Err(e) = prepare(&mut report, functions, &domains, None).and_then(|query| {
            verify(
                &mut report,
                functions.each_ref().map(|f| &f.function),
                layout,
                &domains,
                &query,
            )
        }) {
            report["diagnostic"] = json!(e);
        }
        report["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        results.push(report);
    }
    json!({"name":name,"status":aggregate(&results),"shape":entry.shape,"observations":results})
}

pub(super) fn compare(
    r: &mut Json,
    sources: &[&str; 2],
    comparison: Comparison,
    options: &CompareOptions<'_>,
) -> Result<(), String> {
    if options.proof_path.is_some()
        || options.emit.is_some()
        || (matches!(&comparison, Comparison::Exports(entries) if entries.len()>1)
            && options.domains.is_some())
    {
        r["status"] = json!("UNSUPPORTED");
        return Err("artifacts require an isolated scalar comparison and explicit domains require a single declaration".into());
    }
    let (selection, entries) = match comparison {
        Comparison::Single(entry) => (
            "single",
            vec![assess(r, sources, options.name, Ok(entry), options)],
        ),
        Comparison::Exports(entries) => (
            "exports",
            entries
                .into_iter()
                .map(|(name, entry)| assess(r, sources, Some(&name), entry, options))
                .collect(),
        ),
    };
    let count = |status: &str| {
        entries
            .iter()
            .filter(|entry| entry["status"] == status)
            .count()
    };
    let verified = count("SOLVER_VERIFIED");
    let different = count("NOT_EQUIVALENT");
    *r = json!({
        "schema_version":"parity.module.v1","selection":selection,"status":aggregate(&entries),
        "scope":"Calls or primitive export reads assuming initialized, stable bindings. Excludes module evaluation, live bindings, call sites, identity and effects.",
        "observable_equivalence":"Same ordered own data keys or dense array length for fresh literals, Object.is per primitive component. Scalar results use Object.is.",
        "sources":r["sources"], "source_languages":r["source_languages"],
        "source_sha256":sources.each_ref().map(|source|sha256(source.as_bytes())),
        "parsing_lowering_ms":r["parsing_lowering_ms"],
        "coverage":{"total":entries.len(),"verified":verified,"different":different,"unresolved":entries.len()-verified-different},
        "entries":entries
    });
    Ok(())
}
