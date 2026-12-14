use super::{Instant, Json, Snapshot, execute, json, receipt, sha256, sources, workspace};

pub(super) const JSX: &str = "1e46f15002696985e80c61d47aaa30dabb03c954270a690f5f7dfbbacfa9002b";

fn runtime() -> Result<String, String> {
    package("react/cjs/react-jsx-runtime.production.js", JSX)
}

pub(super) fn package(relative: &str, expected: &str) -> Result<String, String> {
    let testing = workspace()?
        .join("node_modules/@testing-library/react")
        .canonicalize()
        .map_err(|_| "Missing React test dependency")?;
    let path = testing
        .ancestors()
        .nth(2)
        .ok_or("Missing peer dependencies")?
        .join(relative);
    let bytes = std::fs::read(path).map_err(|_| "Missing production React package")?;
    if sha256(&bytes) != expected {
        return Err("Unknown production React package".into());
    }
    String::from_utf8(bytes).map_err(|_| "Invalid React package".into())
}

fn confirm(
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    matches: &[Json],
    receipt: &mut Json,
) -> Result<(), String> {
    let mut pairs = Vec::new();
    let mut indices = Vec::new();
    let mut expected = Vec::new();
    for item in matches {
        let key = item["path"].as_str().ok_or("Missing script path")?;
        let index = changes
            .iter()
            .position(|r| {
                r["runtime_path"] == key
                    && r["method"] == "selector"
                    && r["status"] == "UNSUPPORTED"
            })
            .ok_or("Missing unresolved script module")?;
        let sources = sources(outputs, key, &item["emitted_sha256"], &changes[index])?;
        let sites = &item["sites"];
        if indices.contains(&index)
            || sites[0]["export"] != sites[1]["export"]
            || sites[0]["prop"] != sites[1]["prop"]
            || sites[0]["channel"] == sites[1]["channel"]
        {
            return Err("Invalid script pair".into());
        }
        expected.push(json!([sites[0]["channel"], sites[1]["channel"]]));
        indices.push(index);
        pairs.push(json!({"sources": sources, "name":sites[0]["export"],"prop":sites[0]["prop"]}));
    }
    let output = execute(&json!({"runtime":runtime()?,"pairs":pairs}), receipt)?;
    if output["results"] != Json::Array(expected) {
        return Err("Incomplete replay or different JSX observations".into());
    }
    receipt["node"] = output["node"].clone();
    receipt["status"] = json!("NOT_EQUIVALENT");
    receipt["confirmed_exports"] = json!(indices.len());
    for (i, index) in indices.into_iter().enumerate() {
        let row = &mut changes[index];
        let site = &matches[i]["sites"][0];
        let prop = site["prop"].as_str().expect("prop");
        row["method"] = json!("descriptor_replay");
        row["status"] = json!("NOT_EQUIVALENT");
        row["replay"] = json!({"match":i,"export":site["export"],"inputs":[{(prop):{}}],
            "original":output["results"][i][0],"candidate":output["results"][i][1]});
        row.as_object_mut().expect("change").remove("diagnostic");
    }
    Ok(())
}

pub(super) fn run(outputs: &[Snapshot; 2], changes: &mut [Json], report: &mut Json) {
    let analysis = &report["script_checks"]["analysis"];
    let Some(matches) = analysis["matches"].as_array() else {
        return;
    };
    if matches.is_empty() || matches.len() > 8 || analysis["truncated"] != false {
        return;
    }
    let start = Instant::now();
    let mut receipt = receipt("parity.descriptor-replay.v1");
    receipt["jsx_runtime_sha256"] = json!(JSX);
    receipt["scope"] = json!(
        "Direct synchronous component call on raw emitted ESM with React 19.3.1 production jsx. No route reachability, rendering, hydration or HTML claim."
    );
    receipt["observable_equivalence"] = json!(
        "Own props on returned script elements of type application/ld+json. Exactly one of dangerouslySetInnerHTML.__html (raw) or children carries the string {}."
    );
    receipt["input_domain"] = json!(
        "One ordinary object with the matched own data property set to a fresh empty object. Fresh standard intrinsics."
    );
    receipt["trusted_computing_base"] = json!([
        "Oxc script pair extraction and the production React JSX factory in an ESM wrapper",
        "Node WebAssembly isolation, QuickJS, Emscripten and the pinned worker"
    ]);
    if let Err(reason) = confirm(outputs, changes, matches, &mut receipt) {
        receipt["diagnostic"] = json!(reason);
    }
    receipt["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    report["descriptor_replay"] = receipt;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_distinct_own_channels_with_the_expected_payload_can_match() {
        let raw = r#"import {jsx} from "react/jsx-runtime"; export function Card({表}) {return jsx("script",{ type:"application/ld+json", dangerouslySetInnerHTML:{__html:JSON.stringify(表)}})}"#;
        let child = raw.replace(
            "dangerouslySetInnerHTML:{__html:JSON.stringify(表)}",
            "children:JSON.stringify(表)",
        );
        let candidates = [
            child.clone(),
            child.replace("JSON.stringify(表)", "'different'"),
            child.replace("children:", "dangerouslySetInnerHTML:null,children:"),
            child.replace("children:JSON.stringify(表)", "__proto__:{children:'{}'}"),
            child.replace("react/jsx-runtime", "node:fs"),
            child.replace("script", "section"),
            child.replace("return jsx", "throw jsx"),
            child.replace("Card", "Other"),
        ];
        let pairs =
            candidates.map(|source| json!({"sources":[raw, source],"name":"Card","prop":"表"}));
        let mut input = json!({"runtime":runtime().unwrap(), "pairs":pairs});
        let output = execute(&input, &mut Json::Null).unwrap();
        let rows = output["results"].as_array().unwrap();
        assert_eq!(rows.len(), 8);
        assert_eq!(rows[0], json!(["raw", "children"]));
        assert!(rows[1..].iter().all(|r| *r == json!(["raw", null])));
        input["runtime"] = json!("exports.jsx=() => null");
        assert!(execute(&input, &mut Json::Null).is_err());
    }
}
