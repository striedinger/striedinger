use super::{
    Instant, Json, MAX_BYTES, Snapshot, descriptors, execute, json, receipt, record_witnesses,
    sha256, sources,
};
use parity_core::static_renders;

pub(super) const REACT: &str = "0b5529981841afa1b58c76ba85c29bb681ff5f07cd8cde6a10b967d3915b8e1c";
pub(super) const DOM: &str = "7a05d7f7bb2b02aae84018a88d4815a2181eef48d2cb8172d403eaa2b131eefd";
pub(super) const SERVER: &str = "a470866a7a27a7f4fa69ef04e9bfdea0514fc9defdcc48bda43516b9ae2dfadd";
const LIMIT: usize = 16;
const HTML_BYTES: usize = 8192;
const METHOD: &str = "static_render_replay";

struct Trial {
    index: usize,
    input: Json,
    declarations: [[u32; 2]; 2],
}

fn trials(outputs: &[Snapshot; 2], changes: &[Json]) -> Vec<Trial> {
    let mut result = Vec::new();
    let mut remaining = MAX_BYTES;
    for (index, row) in changes.iter().enumerate() {
        if row["method"] != "selector" || row["status"] != "UNSUPPORTED" {
            continue;
        }
        let Some(path) = row["runtime_path"].as_str() else {
            continue;
        };
        let Ok(texts) = sources(outputs, path, &row["emitted_sha256"], row) else {
            continue;
        };
        if !texts.iter().all(|s| s.contains("react/jsx-runtime")) {
            continue;
        }
        for plan in static_renders([texts[0], texts[1]]) {
            let mut props = json!({});
            for (k, fields) in plan.records {
                for field in fields {
                    props[&k][&field] = json!("a");
                }
            }
            let input = json!({"sources":texts,"name":plan.export,"props":props});
            let Some(next) = remaining.checked_sub(input_size(&input)) else {
                continue;
            };
            remaining = next;
            result.push(Trial {
                index,
                input,
                declarations: plan.declarations,
            });
            if result.len() == LIMIT {
                return result;
            }
        }
    }
    result
}

pub(super) fn input_size(value: &Json) -> usize {
    serde_json::to_vec(value).expect("JSON input").len() + 1
}

pub(super) fn packages() -> Result<Json, String> {
    Ok(json!([
        descriptors::package("react/cjs/react.production.js", REACT)?,
        descriptors::package("react-dom/cjs/react-dom.production.js", DOM)?,
        descriptors::package(
            "react/cjs/react-jsx-runtime.production.js",
            descriptors::JSX
        )?,
        descriptors::package(
            "react-dom/cjs/react-dom-server-legacy.browser.production.js",
            SERVER
        )?
    ]))
}

pub(super) fn difference(pair: &Json, limit: usize) -> Option<usize> {
    let [left, right] = pair.as_array()?.as_slice() else {
        return None;
    };
    let (a, b) = (left.as_str()?, right.as_str()?);
    if a == b || a.len().max(b.len()) > limit || a.contains('\0') || b.contains('\0') {
        return None;
    }
    Some(a.bytes().zip(b.bytes()).take_while(|(x, y)| x == y).count())
}

fn confirm(mut plans: Vec<Trial>, changes: &mut [Json], report: &mut Json) -> Result<(), String> {
    let mut work = json!({"packages":packages()?,"renders":[]});
    let mut remaining = MAX_BYTES.saturating_sub(input_size(&work));
    plans.retain(|p| {
        let Some(next) = remaining.checked_sub(input_size(&p.input)) else {
            return false;
        };
        remaining = next;
        true
    });
    if plans.is_empty() {
        return Err("Render byte budget exhausted".into());
    }
    work["renders"] = Json::Array(plans.iter_mut().map(|p| p.input.take()).collect());
    let output = execute(&work, report)?;
    let rows = output["results"]
        .as_array()
        .filter(|r| r.len() == plans.len())
        .ok_or("Incomplete render results")?;
    let mut witnesses = Vec::new();
    let mut last = None;
    for (i, (p, pair)) in plans.iter().zip(rows).enumerate() {
        if pair.is_null() {
            continue;
        }
        let offset = difference(pair, HTML_BYTES).ok_or("Invalid render result")?;
        if last == Some(p.index) {
            continue;
        }
        let input = &work["renders"][i];
        let witness = json!({"export":input["name"],"declarations":p.declarations,
            "props":input["props"],"html":pair,"first_different_byte":offset});
        witnesses.push((p.index, witness));
        last = Some(p.index);
    }
    record_witnesses(METHOD, witnesses, changes, report, &output)
}

pub(in crate::app::emission) fn run(
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    report: &mut Json,
) {
    if report["semantic_model"] != "isolated-esm-runtime-v3" {
        return;
    }
    let start = Instant::now();
    let plans = trials(outputs, changes);
    if plans.is_empty() {
        return;
    }
    let mut evidence = receipt("parity.static-render-replay.v1");
    evidence["scope"] = json!(
        "Synchronous named exports of complete emitted modules. React 19.3.1 production renderToStaticMarkup in fresh realms. No claim about routing, accessibility, hydration or effects."
    );
    evidence["input_domain"] = json!(
        "React.createElement with the recorded plain data props. Nested fields contain the string a. No TypeScript caller contract assumed."
    );
    evidence["observable_equivalence"] = json!(
        "Exact UTF-8 of two successful HTML strings. Both must repeat in reverse execution order. Offset counts common leading bytes."
    );
    evidence["trusted_computing_base"] = json!([
        "TypeScript emission, Oxc binding analysis and Parity render eligibility",
        "Pinned React, React DOM, JSX runtime and browser legacy server renderer",
        "QuickJS WebAssembly, Emscripten, Node isolation and replay worker"
    ]);
    evidence["renderer"] = json!({
        "packages_sha256":[REACT,DOM,descriptors::JSX,SERVER],
        "order":[0,1,1,0],"max_pairs":LIMIT,"html_bytes":HTML_BYTES,
        "abstract_rule":{"theorem":"Parity.StaticRender.distinguished","checked_during_emission":false,
        "sha256":sha256(include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/../parity-core/proofs/StaticRender.lean")))}
    });
    if let Err(error) = confirm(plans, changes, &mut evidence) {
        evidence["diagnostic"] = json!(error);
    }
    evidence["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report[METHOD] = evidence;
}
