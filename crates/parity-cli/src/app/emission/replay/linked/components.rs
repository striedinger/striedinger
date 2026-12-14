use super::{BTreeSet, Json, Trial, json, render_receipt, sha256};

pub(super) const METHOD: &str = "component_render_replay";

pub(super) fn plan(texts: &[&str]) -> Option<(Json, Json)> {
    if !texts.iter().all(|s| s.contains("react/jsx-runtime")) {
        return None;
    }
    let targets = parity_core::component_targets([texts[0], texts[1]]);
    if targets.is_empty() {
        return None;
    }
    let mut choices = Vec::new();
    for (index, target) in targets.iter().enumerate() {
        let keys = target
            .fields
            .iter()
            .flat_map(|m| m.keys())
            .collect::<BTreeSet<_>>();
        if keys.is_empty() {
            choices.push(json!({"target":index,"name":target.export,"shape":"empty","props":{}}));
            continue;
        }
        for (shape, sample) in [
            ("string", json!("a")),
            ("array", json!([])),
            ("record", json!({})),
        ] {
            let mut props = json!({});
            for &key in &keys {
                props[key] = sample.clone();
            }
            choices.push(json!({"target":index,"name":target.export,"shape":shape,"props":props}));
        }
    }
    Some((json!({"choices":choices}), json!({"targets":targets})))
}

pub(super) fn selected(trial: &mut Trial, result: &Json) -> Option<()> {
    let i = usize::try_from(result["choice"].as_u64()?).ok()?;
    let choice = trial.input["choices"].as_array()?.get(i)?;
    let target = usize::try_from(choice["target"].as_u64()?).ok()?;
    let digest = sha256(&serde_json::to_vec(&choice["props"]).ok()?);
    if result["props_sha256"] != digest {
        return None;
    }
    let evidence = &mut trial.evidence;
    let mut targets = evidence.as_object_mut()?.remove("targets")?;
    let entry = targets.as_array_mut()?.get_mut(target)?;
    evidence["export"] = entry["export"].take();
    evidence["declarations"] = entry["declarations"].take();
    evidence["bindings"] = entry["fields"].take();
    evidence["props"] = choice["props"].clone();
    evidence["shape"] = choice["shape"].clone();
    evidence["props_sha256"] = json!(digest);
    Some(())
}

pub(super) fn evidence() -> Json {
    let mut evidence = render_receipt();
    evidence["schema_version"] = json!("parity.component-render-replay.v4");
    evidence["scope"] = json!(
        "Shared named components with linked Git dependencies. No production, hydration, accessibility or route guarantee."
    );
    evidence["input_domain"] = json!(
        "React.createElement with one recorded JSON props object. Each selected binding key gets the string a, a fresh empty array or a fresh empty object. No TypeScript caller contract assumed."
    );
    evidence["linker"]["input_search"] = json!({"targets":2,"keys":48,"choices":6,"shapes":["string","array","record"],"no_keys":"empty"});
    evidence
}
