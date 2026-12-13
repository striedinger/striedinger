use super::{Json, Snapshot, json};
use std::time::Instant;

const FILES: usize = 512;
const LIMIT: usize = 256;
const SECONDS: u64 = 10;

pub(super) fn run(
    outputs: &[Snapshot; 2],
    changes: &[Json],
    parent: &mut Json,
    mut sites: Option<&mut Vec<parity_core::HostChange>>,
) {
    let start = Instant::now();
    let mut files = Vec::new();
    let mut returns = Vec::new();
    let mut skipped = vec![];
    let mut scanned = 0;
    let mut count = 0;
    let mut truncated = false;
    for change in changes {
        if change["status"] != "UNSUPPORTED" || change["method"] != "selector" {
            continue;
        }
        let path = change["runtime_path"].as_str().expect("runtime path");
        let texts = outputs
            .each_ref()
            .map(|output| output.files[path].source().expect("emitted module").text);
        if !texts.iter().all(|s| s.contains("react/jsx-runtime")) {
            continue;
        }
        if scanned == FILES || count == LIMIT || start.elapsed().as_secs() >= SECONDS {
            truncated = true;
            break;
        }
        scanned += 1;
        let Ok(mut rows) = parity_core::host_changes(texts) else {
            skipped.push(path);
            continue;
        };
        if rows.is_empty() {
            continue;
        }
        if rows.len() > LIMIT - count {
            rows.truncate(LIMIT - count);
            truncated = true;
        }
        for (index, row) in rows.iter().enumerate() {
            if let Some(renders) = row.initial_render.as_deref() {
                returns.push(json!({"file":files.len(), "site":index, "renders":renders}));
            }
        }
        count += rows.len();
        files.push(
            json!({"runtime_path":path,"emitted_sha256":change["emitted_sha256"],"sites":rows}),
        );
        if let Some(batch) = sites.as_mut() {
            batch.extend(rows);
        }
    }
    if scanned == 0 {
        return;
    }
    if !returns.is_empty() {
        parent["host_returns"] = json!({
            "schema_version":"parity.host-returns.v1","status":"NOT_EQUIVALENT",
            "scope":"Only the listed descriptor paths on direct initial invocation of each paired export. No application, effect, DOM or accessibility verdict.",
            "input_domain":"Same ordinary null-prototype data record as props on both sides. Each key in either record_props list must hold another such record. Other data values are unrestricted.",
            "observable_equivalence":"Equal tag and explicit own role at the indexed host_changes path in the returned descriptor tree. Every listed pair differs.",
            "assumptions":[
                "Both modules and imported bindings are initialized and stable. Direct invocation uses a fresh hook dispatcher with sufficient resources.",
                "useRef(null) returns a fresh ref. useEffect registers its setup without invoking it. Neither operation throws or runs user code.",
                "jsx and jsxs are total, inert constructors preserving tag and own config fields, including children. Imported element types are opaque. No defaults, rendering, commit or ref callbacks."
            ],
            "trusted_computing_base":["Pinned TypeScript emission","Oxc spans, syntax and binding resolution","Parity initial render rules, descriptor path matching and literal extraction"],
            "resource_budget":{"props":32,"hooks":16,"depth":32,"expressions":256},
            "pairs":returns
        });
    }
    parent["host_changes"] = json!({
        "schema_version":"parity.host-changes.v1","status":"INCONCLUSIVE",
        "scope":"Literal host differences at paired JSX call sites in unresolved emitted modules. No reachability, rendering, accessibility or application verdict.",
        "input_domain":"Any executions reaching both selected calls with their literal arguments intact.",
        "observable_equivalence":"Equality of the JSX tag string and, when known on both sides, the presence and exact string value of the explicit own role prop. Other props, keys, effects, DOM and implicit roles are outside this projection.",
        "assumptions":["Successful module initialization, stable imports and ordinary JSX runtime calls with completed argument evaluation.","Paths label corresponding syntax slots only. Matching conditions need not produce the same value."],
        "trusted_computing_base":["Pinned TypeScript emission","Oxc spans, syntax and bindings","Parity JSX path pairing and literal extraction"],
        "resource_budget":{"files":FILES,"sites":LIMIT,"sites_per_file":16,"path_steps":32,"syntax_units":8192,"scheduling_seconds":SECONDS},
        "scanned":scanned,"skipped":skipped,"truncated":truncated,"sites":count,"duration_ms":start.elapsed().as_secs_f64()*1000.,"files":files,
    });
}
