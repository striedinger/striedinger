mod access;
mod callbacks;
mod components;
mod graph;
mod providers;
mod suspension;
use super::{
    BTreeMap, Instant, Json, MAX_BYTES, Snapshot, descriptors, execute, json, receipt,
    record_witnesses, server, sha256, sources,
};
use crate::app::emission::loading::Context;
use providers::Providers;
use std::collections::BTreeSet;

const METHOD: &str = "linked_render_replay";
const LIMIT: usize = 6;
const HTML_BYTES: usize = 32 * 1024;
const HTML_PAIR_JSON_BYTES: usize = 128 * 1024;

#[derive(Clone, Copy)]
enum Search {
    Render,
    Components,
    Exec,
    Callback,
}

impl Search {
    fn max_batches(self) -> usize {
        match self {
            Self::Components => 20,
            _ => 16,
        }
    }
}

struct Trial {
    index: usize,
    input: Json,
    evidence: Json,
    pool: BTreeMap<String, String>,
}

fn render(texts: &[&str]) -> Option<(Json, Json)> {
    if !texts.iter().all(|s| s.contains("react/jsx-runtime")) {
        return None;
    }
    let plan = parity_core::linked_renders([texts[0], texts[1]])
        .into_iter()
        .next()?;
    let mut props = json!({});
    for (k, fields) in plan.records {
        props[&k] = json!({});
        for field in fields {
            props[&k][&field] = json!("a");
        }
    }
    Some((
        json!({"name":plan.export,"props":props}),
        json!({"props":props,"export":plan.export,"declarations":plan.declarations}),
    ))
}

fn trial(
    cx: &Context,
    outputs: &[Snapshot; 2],
    search: Search,
    mut providers: Option<&mut Providers>,
    index: usize,
    row: &Json,
) -> Option<Trial> {
    let path = row["runtime_path"].as_str()?;
    let texts = sources(outputs, path, &row["emitted_sha256"], row).ok()?;
    let (mut input, mut evidence) = match search {
        Search::Render => render(&texts)?,
        Search::Components => components::plan(&texts)?,
        Search::Exec => access::plan(&texts)?,
        Search::Callback => callbacks::plan(&texts)?,
    };
    let a = graph::world(cx, outputs, 0, path, providers.as_deref_mut())?;
    let b = graph::world(cx, outputs, 1, path, providers)?;
    if a.direct != b.direct {
        return None;
    }
    let mut worlds = [a.input, b.input];
    let mut pool = BTreeMap::new();
    for world in &mut worlds {
        for group in ["files", "audited"] {
            if world.get(group).is_none() {
                continue;
            }
            for item in world[group].as_object_mut()?.values_mut() {
                let Json::String(text) = item.take() else {
                    return None;
                };
                if text.contains('\0') {
                    return None;
                }
                let digest = sha256(text.as_bytes());
                pool.insert(digest.clone(), text);
                *item = json!(digest);
            }
        }
    }
    input["worlds"] = json!(worlds);
    evidence["graphs"] = json!([a.evidence, b.evidence]);
    Some(Trial {
        index,
        input,
        evidence,
        pool,
    })
}

fn confirm_html(mut witness: Json, observations: &Json) -> Option<Json> {
    let guarded = witness["graphs"]
        .as_array()?
        .iter()
        .any(|g| g.get("entry_guards").is_some());
    let [original, second, extra @ ..] = observations.as_array()?.as_slice() else {
        return None;
    };
    let offset = server::difference(original, HTML_BYTES)?;
    if extra.len() != usize::from(guarded)
        || serde_json::to_vec(original).ok()?.len() > HTML_PAIR_JSON_BYTES
    {
        return None;
    }
    let hashes: Vec<_> = original
        .as_array()?
        .iter()
        .map(|value| Some(sha256(value.as_str()?.as_bytes())))
        .collect::<Option<_>>()?;
    if *second != json!(hashes) || extra.first().is_some_and(|entry| entry != second) {
        return None;
    }
    witness["html_sha256"] = second.clone();
    if guarded {
        witness["entry_html_sha256"] = second.clone();
    }
    witness["html"] = original.clone();
    witness["first_different_byte"] = json!(offset);
    Some(witness)
}

#[derive(Default)]
struct Batch {
    items: Vec<Trial>,
    pool: BTreeMap<String, String>,
    used: usize,
}

impl Batch {
    fn add(&mut self, mut trial: Trial, available: usize) -> Result<(), Box<Trial>> {
        let bytes = server::input_size(&trial.input)
            + trial
                .pool
                .iter()
                .filter(|(k, _)| !self.pool.contains_key(*k))
                .map(|(k, v)| k.len() + 4 + server::input_size(&json!(v)))
                .sum::<usize>();
        if self.items.len() >= LIMIT || self.used + bytes > available {
            return Err(Box::new(trial));
        }
        self.used += bytes;
        self.pool.append(&mut trial.pool);
        self.items.push(trial);
        Ok(())
    }

    fn run(self, packages: &Json, found: &mut Vec<(usize, Json)>) -> Option<Json> {
        let jobs: Vec<_> = self.items.iter().map(|t| &t.input).collect();
        let work = json!({"linked":jobs,"packages":packages,"pool":self.pool});
        let mut status = json!({});
        let output = execute(&work, &mut status).ok()?;
        let results = output["results"].as_array()?;
        if results.len() != self.items.len() || output["node"] != "v26.13.1" {
            return None;
        }
        let mut checked = vec![];
        for (mut t, item) in self.items.into_iter().zip(results) {
            if item.is_null() {
                continue;
            }
            if packages.is_null() {
                let index = t.index;
                let observation = if t.input.get("callbacks").is_some() {
                    callbacks::confirm(t, item)?
                } else {
                    access::confirm(t, item)?
                };
                checked.push((index, observation));
                continue;
            }
            let observations = if t.input.get("choices").is_some() {
                components::selected(&mut t, item)?;
                &item["observations"]
            } else {
                item
            };
            checked.push((t.index, confirm_html(t.evidence, observations)?));
        }
        found.extend(checked);
        Some(output)
    }
}

struct Run<'a> {
    kind: Search,
    providers: Option<&'a mut Providers>,
    packages: &'a Json,
    available: usize,
    batch: Batch,
    found: Vec<(usize, Json)>,
    batches: usize,
    attempted: usize,
    failed: usize,
}

impl Run<'_> {
    fn flush(&mut self) {
        if self.batch.items.is_empty() {
            return;
        }
        self.batches += 1;
        self.attempted += self.batch.items.len();
        if std::mem::take(&mut self.batch)
            .run(self.packages, &mut self.found)
            .is_none()
        {
            self.failed += 1;
        }
    }

    fn schedule(&mut self, cx: &Context, outputs: &[Snapshot; 2], changes: &[Json]) {
        let start = Instant::now();
        for (i, row) in changes.iter().enumerate() {
            if row["status"] != "UNSUPPORTED" || row["method"] != "selector" {
                continue;
            }
            if self.batches == self.kind.max_batches() || start.elapsed().as_secs() >= 60 {
                break;
            }
            let Some(job) = trial(
                cx,
                outputs,
                self.kind,
                self.providers.as_deref_mut(),
                i,
                row,
            ) else {
                continue;
            };
            if let Err(job) = self.batch.add(job, self.available) {
                self.flush();
                if self.batches == self.kind.max_batches() {
                    break;
                }
                let _ = self.batch.add(*job, self.available);
            }
        }
        self.flush();
    }
}

pub(in crate::app::emission) fn run(
    cx: &Context,
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    report: &mut Json,
) {
    if report["origin"]["kind"] != "git"
        || !report["origin"]["candidate"]
            .as_str()
            .is_some_and(|s| matches!(s.len(), 40 | 64))
    {
        return;
    }
    if let Ok(packages) = server::packages() {
        let mut providers = Providers::new(&report["origin"]);
        for kind in [Search::Render, Search::Components] {
            search(
                cx,
                outputs,
                changes,
                report,
                kind,
                Some((&packages, &mut providers)),
            );
        }
    }
    for kind in [Search::Exec, Search::Callback] {
        search(cx, outputs, changes, report, kind, None);
    }
}

fn search(
    cx: &Context,
    outputs: &[Snapshot; 2],
    changes: &mut [Json],
    report: &mut Json,
    kind: Search,
    renderer: Option<(&Json, &mut Providers)>,
) {
    let (packages, providers) = renderer.map_or((&Json::Null, None), |(packages, providers)| {
        (packages, Some(providers))
    });
    let start = Instant::now();
    let available = MAX_BYTES.saturating_sub(server::input_size(
        &json!({"linked":[],"packages":packages,"pool":{}}),
    ));
    let mut run = Run {
        kind,
        providers,
        packages,
        available,
        batch: Batch::default(),
        found: vec![],
        batches: 0,
        attempted: 0,
        failed: 0,
    };
    run.schedule(cx, outputs, changes);
    if run.attempted == 0 {
        return;
    }
    let (method, mut evidence) = match kind {
        Search::Render => (METHOD, render_receipt()),
        Search::Components => (components::METHOD, components::evidence()),
        Search::Exec => (access::METHOD, access::evidence()),
        Search::Callback => (callbacks::METHOD, callbacks::evidence()),
    };
    evidence["resource_budget"]["trials"] = json!(kind.max_batches() * LIMIT);
    if matches!(kind, Search::Render | Search::Components) {
        let plans = run
            .found
            .iter()
            .flat_map(|(_, w)| w["graphs"].as_array().into_iter().flatten())
            .filter_map(|g| g["entry_guards"].as_object())
            .flat_map(serde_json::Map::values);
        let mut modules = 0;
        let mut parameters = 0;
        for plan in plans {
            modules += 1;
            for body in plan["entries"].as_array().expect("guarded bodies") {
                parameters += body["parameter_sites"]
                    .as_array()
                    .expect("guarded parameters")
                    .len();
            }
        }
        evidence["linker"]["guarded_modules"] = json!(modules);
        evidence["linker"]["parameter_sites"] = json!(parameters);
    }
    let linker = evidence["linker"]
        .as_object_mut()
        .expect("linked replay policy");
    let limits = json!({"model":"crossed-esm-v1","audited":[false,false,true,true],"order":[0,1,1,0],"graphs":2,"max_batches":kind.max_batches(),"batch_pairs":LIMIT,"scheduling_seconds":60,
        "batches":run.batches,"failed_batches":run.failed,"attempted":run.attempted});
    if let Json::Object(items) = limits {
        linker.extend(items);
    }
    if let Err(err) = record_witnesses(
        method,
        run.found,
        changes,
        &mut evidence,
        &json!({"node":"v26.13.1"}),
    ) {
        evidence["diagnostic"] = json!(err);
    }
    evidence["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    report[method] = evidence;
}

fn render_receipt() -> Json {
    let mut evidence = receipt("parity.linked-render-replay.v5");
    evidence["scope"] = json!(
        "Paired host edits in synchronous named exports under each complete linked Git graph. No production, hydration, accessibility or route guarantee."
    );
    evidence["input_domain"] = json!(
        "React.createElement with the recorded ordinary data props. No TypeScript caller contract assumed."
    );
    evidence["observable_equivalence"] = json!(
        "Unequal successful UTF-8 static HTML on the same props. Results must follow the root in both graphs and repeat in reverse order."
    );
    evidence["trusted_computing_base"] = json!([
        "Git snapshots, SHA-256, TypeScript emission, Oxc and Parity module resolution",
        "Pinned React 19.3.1 server renderer and external dependencies in the recorded graphs",
        "QuickJS WebAssembly, Emscripten, Node isolation and replay worker"
    ]);
    evidence["linker"] = json!({"packages_sha256":[server::REACT,server::DOM,descriptors::JSX,server::SERVER],"cnfast_sha256":providers::CN,
        "abstract_rule":{"theorem":"Parity.LinkedRender.crossedAt","checked_during_emission":false,"sha256":sha256(include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/../parity-core/proofs/LinkedRender.lean")))},
        "entry_boundary":"reject_top_level_and_preflight_nested_entry_v2","html_bytes":HTML_BYTES,"html_pair_json_bytes":HTML_PAIR_JSON_BYTES});
    evidence
}

#[cfg(test)]
mod tests {
    use super::{HTML_BYTES, Json, confirm_html, json, sha256};

    fn observe(a: &str, b: &str) -> Json {
        json!([[a, b], [sha256(a.as_bytes()), sha256(b.as_bytes())]])
    }

    #[test]
    fn first_byte_can_be_inside_a_scalar_or_at_end_of_input() {
        let prefix = "x".repeat(HTML_BYTES - 4);
        let left = format!("{prefix}😀");
        let right = format!("{prefix}😁");
        for (a, b, offset) in [
            (&left, &right, HTML_BYTES - 1),
            (&left, &prefix, prefix.len()),
            (&prefix, &left, prefix.len()),
        ] {
            let trial = observe(a, b);
            let result = confirm_html(json!({"graphs":[{},{}]}), &trial).unwrap();
            assert_eq!(result["first_different_byte"], offset);
            assert_eq!(result["html"], trial[0]);
            assert_eq!(result["html_sha256"], trial[1]);
        }
    }

    #[test]
    fn require_complete_outputs_under_both_byte_limits() {
        let evidence = json!({"graphs":[{},{}]});
        let escaped = "\u{1}".repeat(10921);
        let a = format!("{escaped}123456");
        let b = format!("{a}7");
        let at_limit = observe(&a, &b);
        assert_eq!(
            serde_json::to_vec(&at_limit[0]).unwrap().len(),
            super::HTML_PAIR_JSON_BYTES
        );
        assert!(confirm_html(evidence.clone(), &at_limit).is_some());
        for pair in [
            observe(&a, &format!("{b}8")),
            observe("ok", &"é".repeat(HTML_BYTES / 2 + 1)),
            observe("x", "\0"),
            observe("same", "same"),
            json!([at_limit[0], at_limit[0]]),
            json!([at_limit[0], ["", ""]]),
            json!([at_limit[0], at_limit[1], at_limit[1]]),
        ] {
            assert!(confirm_html(evidence.clone(), &pair).is_none());
        }
        let guarded = json!({"graphs":[{},{"entry_guards":{}}]});
        assert!(confirm_html(guarded.clone(), &at_limit).is_none());
        assert!(
            confirm_html(
                guarded.clone(),
                &json!([at_limit[0], at_limit[1], ["", ""]])
            )
            .is_none()
        );
        assert!(confirm_html(guarded, &json!([at_limit[0], at_limit[1], at_limit[1]])).is_some());
    }
}
