use super::{CompareOptions, Comparison, File, Instant, Json, Snapshot, json, modules};
use parity_core::{Entry, lower_locals};

const LIMIT: usize = 1024;

fn already_checked(file: &Json, entry: &Entry) -> bool {
    let Some(pair) = entry.components.first() else {
        return false;
    };
    ["module", "isolated"].iter().any(|key| {
        file[*key]["entries"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|item| {
                let ranges = &item["observations"][0]["declarations"];
                pair.iter().enumerate().all(|(i, f)| {
                    ranges[i]["start_byte"] == f.start && ranges[i]["end_byte"] == f.end
                })
            })
    })
}

pub(super) fn scan(
    files: &mut [Json],
    trees: [&Snapshot; 2],
    opts: &CompareOptions<'_>,
    template: &Json,
    started: Instant,
) -> Json {
    let mut remaining = LIMIT;
    let mut scanned = 0;
    let mut skipped = 0;
    let mut verified = 0;
    let mut unresolved = 0;
    let mut different = 0;
    let mut work: Vec<_> = files
        .iter_mut()
        .filter(|f| f["status"] == "UNSUPPORTED" && f["linked_jsx"].is_null())
        .collect();
    work.sort_by_key(|f| f["snapshots"][0] == f["snapshots"][1]);
    for file in work {
        let path = file["path"].as_str().expect("runtime path");
        let [Some(a), Some(b)] = trees.map(|tree| tree.files.get(path)) else {
            continue;
        };
        let pair = [a, b];
        let [Some(left), Some(right)] = pair.map(File::declaration_source) else {
            continue;
        };
        let start = Instant::now();
        if started.elapsed().as_secs() >= 120 || remaining == 0 {
            file["local_diagnostic"] = json!("local scheduling budget exhausted");
            skipped += 1;
            continue;
        }
        let texts = [left.text, right.text];
        let paths = pair.map(|f| f.path.as_str());
        let mut entries = match lower_locals(paths, texts, opts.intrinsics, opts.records) {
            Ok(entries) => entries,
            Err(reason) => {
                file["local_diagnostic"] = json!(reason);
                skipped += 1;
                continue;
            }
        };
        entries.retain(|_, entry| {
            !entry
                .as_ref()
                .is_ok_and(|entry| already_checked(file, entry))
        });
        let cost = entries
            .values()
            .flatten()
            .map(|entry| entry.components.len())
            .sum::<usize>();
        if cost > remaining {
            file["local_diagnostic"] = json!("local observation budget exceeded");
            skipped += 1;
            continue;
        }
        scanned += 1;
        if entries.is_empty() {
            continue;
        }
        remaining -= cost;
        let mut report = template.clone();
        report["sources"] = json!(paths);
        report["source_languages"] = json!([left.language, right.language]);
        report["assumptions"].as_array_mut().expect("assumptions").push(json!(
            "Module initialization completed. The selected declaration and its closed primitive constants retain their declared values throughout the isolated call."
        ));
        report["parsing_lowering_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        modules::compare(&mut report, &texts, Comparison::Exports(entries), opts)
            .expect("project options validated");
        report["selection"] = json!("locals");
        report["scope"] = json!(
            "Isolated calls paired by local name. Assumes initialized stable bindings. Excludes module initialization, rendering, effects and reachability."
        );
        report["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        for entry in report["entries"].as_array().expect("entries") {
            match entry["status"].as_str() {
                Some("SOLVER_VERIFIED") => verified += 1,
                Some("NOT_EQUIVALENT") => different += 1,
                _ => unresolved += 1,
            }
        }
        file["locals"] = report;
    }
    json!({"scanned_files":scanned, "skipped_files":skipped, "observation_limit":LIMIT, "observations":LIMIT-remaining,
        "verified":verified, "unresolved":unresolved, "different":different,
        "scope":"Additional isolated declarations in unsupported files. Diagnostic only. No effect on application or module verdicts."})
}
