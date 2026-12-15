use super::{BTreeMap, Json, Snapshot, identity, json, sha256};
use parity_core::{
    BindingChange, ECMA262_REVISION, binding_change, binding_identity, call_group_identity,
    callback_equivalence, comment_identity, discarded_returns, esm_links, guarded_calls,
    layout_identity, regexp_intrinsic_equivalence, string_intrinsic_equivalence,
    unicode17_intrinsic_equivalence,
};

const DATA_PROPS: &str = "Every invocation of each relocated export on either side, including construction, receives a non-null ordinary object as its first argument. All own properties are data properties and the prototype is null or an unmodified intrinsic Object.prototype. No observation of weak reachability or garbage collection.";

fn assume_data_props(report: &mut Json) {
    let model = report["semantic_model"].as_str().expect("runtime profile");
    report["semantic_model"] = json!(format!("{model}+data-props-v1"));
    report["assume_data_props"] = json!(true);
    report["assumptions"]
        .as_array_mut()
        .expect("assumptions")
        .push(json!(DATA_PROPS));
    report["input_domain"] = json!(
        "Ordinary data objects at relocated destructuring exports. Other inputs subject to the recorded assumptions and selector_evidence."
    );
    let observation = report["observable_equivalence"]
        .as_str()
        .expect("runtime scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} Also permits moving a read-only object parameter pattern to or from a leading const binding under the data props assumption."
    ));
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Oxc strict function syntax, symbol and write resolution, Parity binding relocation and unchanged context checks"));
    report["data_props_rule"] = json!({"theorem":"Parity.DataProps.relocation","sha256":sha256(crate::proof::DATA_PROPS.as_bytes()),"checked_during_emission":false});
}

pub(super) fn configure(report: &mut Json) {
    report["schema_version"] = json!("parity.runtime.v1");
    report["semantic_model"] = json!("isolated-esm-runtime-v3");
    report["specification_revision"] = json!(ECMA262_REVISION);
    report["observable_equivalence"] = json!(
        "Identical emitted bytes or identical strict module syntax after optional trailing object binding commas, standalone comment lines or grouping of direct calls in paired value positions, plus any universal replacements in selector_evidence."
    );
    report["input_domain"] = json!(
        "All runtime inputs for structural identity. Additional assumptions for selector replacements are in selector_evidence."
    );
    report["assumptions"].as_array_mut().expect("assumptions").push(json!("No observation of emitted source text, including Function.prototype.toString, locations, stack, timing, resources, instrumentation or source-sensitive transforms."));
    report["trusted_computing_base"]
        .as_array_mut()
        .expect("trusted components")
        .push(json!(
            "Oxc object binding, comment and call spans, AST comparison and Parity punctuation, call position and standalone line checks"
        ));
}

fn assume_regexp(report: &mut Json) {
    report["semantic_model"] = json!("isolated-esm-regexp-v1");
    report["assume_regexp_intrinsics"] = json!(true);
    report["assumptions"].as_array_mut().expect("assumptions").push(json!("Standard RegExp.prototype.test and RegExp.prototype.exec data properties remain unmodified throughout evaluation, including argument evaluation and coercion. No observation of legacy RegExp statics."));
    report["observable_equivalence"] = json!(
        "Runtime syntax identity, equal direct RegExp test and exec behavior including captures, UTF-16 offsets, argument effects and abrupt completion, and universal replacements under selector_evidence."
    );
    report["input_domain"] = json!(
        "All JavaScript inputs for structural and RegExp comparisons under the recorded assumptions. See selector_evidence for further restrictions."
    );
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Oxc regex AST and Parity BMP and greedy run checks, receiver pairing and Unicode matching argument"));
    report["unicode_run_rule"] = json!({
        "model":"unicode-runs-v1", "theorem":"Parity.UnicodeRuns.sameRuns",
        "sha256":sha256(crate::proof::UNICODE_RUNS.as_bytes()),"checked_during_emission":false
    });
    report["resource_budget"]["regexp_sites_per_module"] = json!(128);
    report["resource_budget"]["regexp_pattern_bytes"] = json!(512);
}

#[derive(Clone, Copy)]
enum Strings {
    Standard,
    Unicode17,
}

fn assume_strings(report: &mut Json, strings: Strings, callback: bool) {
    report["semantic_model"] = json!(match (strings, callback) {
        (Strings::Standard, false) => "isolated-esm-string-v2",
        (Strings::Standard, true) => "isolated-esm-string-callback-v2",
        (Strings::Unicode17, false) => "isolated-esm-string-u17-v2",
        (Strings::Unicode17, true) => "isolated-esm-string-u17-callback-v2",
    });
    report["assume_string_intrinsics"] = json!(true);
    report["assumptions"].as_array_mut().expect("assumptions").push(json!("At every changed string call the receiver is a primitive string. Standard String and RegExp intrinsics, prototypes, symbol methods, flag accessors, constructor and species remain unmodified throughout execution, including coercions and callbacks."));
    report["input_domain"] = json!(
        "Primitive strings at changed string calls. Other inputs subject to the recorded assumptions and selector_evidence."
    );
    report["observable_equivalence"] = json!(
        "Runtime syntax identity, equal direct RegExp test and exec behavior and string match, split, replace and replaceAll results, observable UTF-16 offsets, captures, callback effects and abrupt completion. Empty literal deletions may have different internal match counts. Further replacements under selector_evidence."
    );
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Oxc module binding resolution, Parity pattern use and anchor checks, string call pairing, binding comma composition, repeated match and substitution semantics"));

    report["resource_budget"]["references_per_regexp"] = json!(128);
    if matches!(strings, Strings::Unicode17) {
        report["assume_unicode"] = json!("17.0.0");
        report["case_folding_sha256"] =
            json!("ff8d8fefbf123574205085d6714c36149eb946d717a0c585c27f0f4ef58c4183");
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("RegExp canonicalization uses Unicode 17.0.0 default case conversion and simple or common case folding."));
        report["trusted_computing_base"]
            .as_array_mut()
            .expect("trust list")
            .push(json!(
                "Unicode 17.0.0 CaseFolding.txt, UnicodeData.txt and SpecialCasing.txt. Parity ASCII exclusions and audited singleton ranges (case-invariant-v1)."
            ));
    }
}

#[derive(Default, Clone, Copy)]
pub(super) struct Policy {
    pub routes: bool,
    pub regexp: bool,
    strings: Option<Strings>,
    pub global_undefined: bool,
    pub data_props: bool,
    pub array_intrinsics: bool,
    pub local_esm: bool,
}

pub(super) fn policy<'a>(
    report: &mut Json,
    mut args: &'a [String],
) -> Result<(Policy, &'a [String]), String> {
    let mut selected = Policy::default();
    while let [flag, rest @ ..] = args {
        let field = match flag.as_str() {
            "--assume-string-intrinsics" | "--assume-string-intrinsics=unicode-17" => {
                if selected.strings.is_some() {
                    return Err(format!("duplicate runtime assumption {flag}"));
                }
                selected.strings = Some(if flag.ends_with("=unicode-17") {
                    Strings::Unicode17
                } else {
                    Strings::Standard
                });
                args = rest;
                continue;
            }
            "--routes" => &mut selected.routes,
            "--assume-regexp-intrinsics" => &mut selected.regexp,
            "--assume-array-intrinsics" => &mut selected.array_intrinsics,
            "--assume-local-esm" => &mut selected.local_esm,
            "--assume-data-props" => &mut selected.data_props,
            "--assume-global-undefined" => &mut selected.global_undefined,
            _ => break,
        };
        if *field {
            return Err(format!("duplicate runtime assumption {flag}"));
        }
        *field = true;
        args = rest;
    }
    selected.regexp |= selected.strings.is_some();
    if selected.regexp {
        assume_regexp(report);
    }
    if let Some(strings) = selected.strings {
        assume_strings(report, strings, selected.global_undefined);
    }
    if selected.global_undefined {
        if selected.strings.is_none() {
            report["semantic_model"] = json!(if selected.regexp {
                "isolated-esm-regexp-callback-v1"
            } else {
                "isolated-esm-callback-v1"
            });
        }
        report["assume_global_undefined"] = json!(true);
        report["assumptions"].as_array_mut().expect("assumptions").push(json!("Every unbound undefined reference resolves without observable effects or exceptions to the standard undefined value throughout execution."));
        report["observable_equivalence"] = json!(format!(
            "{} Also permits one ordinary callback tail edit in otherwise identical emitted code after validated object binding comma removal.",
            report["observable_equivalence"]
                .as_str()
                .expect("runtime scope")
        ));
        if selected.strings.is_none() {
            report["input_domain"] = json!(
                "All JavaScript inputs for runtime rules under the recorded assumptions. See selector_evidence for further restrictions."
            );
        }
        report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Oxc ordinary function boundaries and bindings, Parity callback completion and surrounding byte checks"));
    }
    if selected.data_props {
        assume_data_props(report);
    }
    if selected.array_intrinsics {
        super::arrays::configure(report);
    }
    if selected.local_esm {
        super::forwarding::configure(report);
    }
    Ok((selected, args))
}

pub(super) fn linked_checks(outputs: &[Snapshot; 2], report: &mut Json) {
    if report["emitted_snapshot_sha256"][0] == report["emitted_snapshot_sha256"][1] {
        return;
    }
    let files = outputs.each_ref().map(|s| s.module_files().collect());
    let start = std::time::Instant::now();
    if let Some(checks) = parity_core::prop_links(files.each_ref()) {
        report["prop_links"] =
            crate::proof::prop_links::analysis(&checks, start.elapsed().as_secs_f64() * 1000.);
    }
    let start = std::time::Instant::now();
    if let Some(checks) = parity_core::lazy_checks(files.each_ref()) {
        report["loader_checks"] =
            crate::proof::loaders::analysis(&checks, start.elapsed().as_secs_f64() * 1000.);
    }
    let start = std::time::Instant::now();
    if let Some(checks) = parity_core::control_checks(files.each_ref()) {
        report["control_checks"] =
            crate::proof::controls::analysis(&checks, start.elapsed().as_secs_f64() * 1000.);
    }
    let start = std::time::Instant::now();
    if let Some(checks) = parity_core::interaction_checks(files.each_ref()) {
        report["interaction_checks"] =
            crate::proof::interactions::analysis(&checks, start.elapsed().as_secs_f64() * 1000.);
    }
    let start = std::time::Instant::now();
    if let Some(chain) = parity_core::query_chain(files.each_ref()) {
        let parity_core::QueryChain {
            projections: analysis,
            loaders,
            pages,
        } = chain;
        if let Some(pages) = pages {
            report["query_pages"] = json!({
                "schema_version":"parity.query-pages.v1",
                "scope":"Returned descriptor paths only. No framework input, render, invocation, sibling behavior or aggregate verdict.",
                "input_domain":"Arbitrary values of the listed stable page parameter binding on normal return.",
                "observable_equivalence":"The selected loader prop is the original query binding under Suspense on both sides.",
                "assumptions":["Initialized strict ESM and standard JSX construction preserving explicit own data props and children.","No interfering mutation, exotic props, special component defaults or reflection. Sibling components are opaque tokens."],
                "trusted_computing_base":["Pinned TypeScript emission, Oxc strict syntax and binding resolution","Parity common page bytes, direct imports, stable reads and descriptor tree extraction"],
                "rule":{"model":"query-forwarding-v1","theorem":"Parity.QueryPage.verify","sha256":sha256(crate::proof::pages::MODEL.as_bytes()),"checked_during_emission":false},
                "resource_budget":{"candidates":64,"pages":8,"bindings":32,"nodes":32,"depth":8,"props_per_node":32},
                "analysis":pages
            });
        }
        if let Some(items) = loaders {
            report["query_loaders"] = json!({
            "schema_version":"parity.query-loaders.v1",
            "scope":"Only the listed initialized loader calls under the query_projections restricted contract. No rendering, framework, module initialization or aggregate verdict.",
            "input_domain":"Matching ordinary data props. The query prop is a standard promise with corresponding settlement, yielding a fresh query record on fulfillment.",
            "observable_equivalence":"Equal finite effect traces including service requests, and corresponding pending, rejection or fulfillment observations including JSX descriptors when reached.",
            "assumptions":["All query_projections restrictions apply. Each client names its proved consumer path. The same primitive receiver and standard intrinsic requirements apply to changed dependency calls.", "Corresponding initialized bindings and states, transitive imports, host choices including clock and service replies, and deterministic JSX factories. No other observation of changed code or out-of-contract reentry.", "Standard same-realm promises, matching schedules, no interfering jobs, hooks, user thenables, timing or resource observations."],
            "trusted_computing_base":["Query projection checks, Oxc binding resolution and TypeScript emission", "Parity direct import and sole awaited input checks, identical loader continuation, direct dependency byte or string equivalence and asynchronous composition"],
            "rule":{"model": "query-loader-v1", "theorem": "Parity.QueryLoader.sameTrace", "sha256": sha256(crate::proof::QUERY_LOADER.as_bytes()), "checked_during_emission": false},
            "resource_budget":{"candidates": 64, "matches": 8, "imports_per_loader": 16, "props": 64, "syntax_units": 8192},
            "analysis":items
            });
        }
        report["query_projections"] = json!({
            "schema_version":"parity.query-projections.v1",
            "scope":"Listed initialized exports only. No framework delivery, route reachability, whole module or application verdict. No change to aggregate coverage.",
            "restricted":{
                "status": "PROVEN_EQUIVALENT",
                "input_domain": "One URL query bucket per key. Missing gives undefined, one occurrence gives a primitive string, repeats give a dense ordinary array of strings in order. Consumers receive a fresh ordinary data record with these lookups and no external aliases.",
                "observable_equivalence": "Same projected value or index-zero read. Paired consumer calls preserve results, effects and abrupt completion in corresponding states.",
                "assumptions": [
                    "Successful strict ESM initialization with the listed relative bindings, corresponding dependencies, state and choices. No other observation of changed exports or source, stacks, timing, resources or instrumentation.",
                    "Standard Array.isArray throughout. Standard String and RegExp intrinsics including species, primitive receivers at changed string calls, no legacy RegExp statics.",
                    "Ordinary calls with stable query data and no reentry outside this contract. The verifier does not establish these inputs from TypeScript or a web framework."
                ]
            },
            "witness_scope":"Call the helper directly with null under standard Array.isArray. The array-test side returns null and the string-test side returns undefined.",
            "trusted_computing_base":["Pinned TypeScript emission, Oxc strict syntax and bindings, relative module resolution", "Projection recognition, direct argument checks, dependency equality and existing String and RegExp equivalence rules"],
            "rule":{"model": "search-param-v1", "theorem": "Parity.SearchParam.query", "sha256": sha256(crate::proof::SEARCH_PARAM.as_bytes()), "checked_during_emission": false},
            "resource_budget":{"providers": 8, "candidates": 128, "imports_per_consumer": 16, "calls_per_consumer": 32, "syntax_units": 8192},
            "analysis":analysis,
            "duration_ms":start.elapsed().as_secs_f64()*1000.0
        });
    }
    let start = std::time::Instant::now();
    let Some(analysis) = parity_core::linked_returns(files.each_ref()) else {
        return;
    };
    report["linked_returns"] = json!({
        "schema_version":"parity.linked-returns.v1",
        "semantic_model":"exported-parameter-tail-v1",
        "scope":"Only listed import call boundaries and separate direct export witnesses. No exhaustive consumer scan, caller equivalence, reachability or application verdict.",
        "input_domain":"For links, corresponding initialized calls after equal operand evaluation. For each API witness pass one fresh null-prototype object in every argument position. Give it exactly one own method per distinct name in calls, each returning the object.",
        "observable_equivalence":"Linked call statements discard normal values and preserve effects, thrown values and divergence. For an API witness the return_side yields the argument object and the other side yields undefined.",
        "assumptions":[
            "Successful strict ESM initialization with the recorded static bindings, resolutions and stable function declarations.",
            "For links, corresponding initial state, arguments, unchanged dependencies and external choices during the shared body. Reentrant contexts cannot otherwise observe the changed exports."
        ],
        "trusted_computing_base":["Pinned TypeScript emission and Oxc binding and syntax resolution","Parity relative resolution, byte comparison, direct use checks and concrete object witness evaluator"],
        "rule":{"model":"discarded-returns-v1","theorem":"Parity.Discard.sameCalls","sha256":sha256(crate::proof::DISCARD.as_bytes()),"checked_during_emission":false},
        "resource_budget":{"providers":16,"bindings":256,"exports_per_provider":16,"calls_per_binding":64,"syntax_units":8192},
        "analysis":analysis,
        "duration_ms":start.elapsed().as_secs_f64()*1000.0
    });
}

pub(super) fn record_layout(report: &mut Json, layouts: usize) {
    report["coverage"]["layout_identity"] = json!(layouts);
    let observation = report["observable_equivalence"]
        .as_str()
        .expect("runtime scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} Also permits terminal commas in nonempty array and object bindings without rest or elisions, line breaks before a simple member dot, or standalone line comments and indentation after an object literal comma."
    ));
    report["trusted_computing_base"].as_array_mut().expect("runtime trust").push(json!("Oxc array and object binding, property and member spans, AST comparison and Parity strict ESM layout checks"));
}

pub(super) fn record_closed_bindings(report: &mut Json, count: usize) {
    report["coverage"]["closed_binding"] = json!(count);
    let observation = report["observable_equivalence"]
        .as_str()
        .expect("runtime scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} Also permits a read-only object pattern to move between a private parameter and a leading const when every direct call supplies a fresh literal covering every key, directly or via a stable local factory whose normal returns all have those keys."
    ));
    report["trusted_computing_base"].as_array_mut().expect("runtime trust").push(json!("Oxc symbols and strict module syntax, Parity private call enumeration, stable factory resolution, all return branches, own-key coverage, read-only bindings and context comparison"));
    report["closed_binding_rule"] = closed_rule();
}

pub(super) fn closed_rule() -> Json {
    json!({"model":"closed-binding-v2","theorem":"Parity.ClosedBinding.relocation","composition":"Parity.ClosedBinding.compose","sha256":sha256(crate::proof::CLOSED_BINDING.as_bytes()),"checked_during_emission":false})
}

pub(super) fn record_guarded_calls(report: &mut Json, count: usize) {
    report["coverage"]["guarded_calls"] = json!(count);
    let observation = report["observable_equivalence"]
        .as_str()
        .expect("runtime scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} Also permits retaining just the selected return branch in a private function when every direct call establishes the primitive typeof tag by construction or a guard."
    ));
    report["trusted_computing_base"].as_array_mut().expect("runtime trust").push(json!("Oxc strict syntax, symbols and references, Parity closed use analysis, guard dominance, stable arguments and exact return comparison"));
    report["guarded_calls_rule"] = json!({"model":"guarded-calls-v1","theorem":"Parity.GuardedCalls.sameBranch","sha256":sha256(crate::proof::GUARDED_CALLS.as_bytes()),"checked_during_emission":false});
}

pub(super) fn record_links(report: &mut Json, count: usize) {
    report["coverage"]["esm_links"] = json!(count);
    let observation = report["observable_equivalence"]
        .as_str()
        .expect("runtime scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} Also permits regrouping static module declarations with identical ordered requests, imports, indirect exports and unchanged executable text."
    ));
    report["assumptions"].as_array_mut().expect("assumptions").push(json!("ECMA-262 source text modules with corresponding host choices for equal module requests. No loader or error observation depending on declaration spelling or source locations."));
    report["trusted_computing_base"].as_array_mut().expect("runtime trust").push(json!("Oxc strict module syntax, spans and names, Parity static record extraction, import lookup and prefix comparison"));
    report["esm_rule"] = json!({"model":"esm-links-v1","theorem":"Parity.EsmLinks.sameLink","sha256":sha256(crate::proof::ESM_LINKS.as_bytes()),"checked_during_emission":false});
}

pub(super) fn record_discard(report: &mut Json, count: usize) {
    report["coverage"]["discarded_returns"] = json!(count);
    let observation = report["observable_equivalence"]
        .as_str()
        .expect("runtime scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} Also permits a final parameter return and the same parameter on existing bare exits in private synchronous helpers used only as direct call statements. Normal call values are discarded. Effects and throws remain observable."
    ));
    report["trusted_computing_base"].as_array_mut().expect("runtime trust").push(json!("Oxc symbol resolution and spans, Parity private call, parameter binding, exit pairing and exact byte reconstruction checks"));
    report["discard_rule"] = json!({"model":"discarded-returns-v1","theorem":"Parity.Discard.sameCalls","sha256":sha256(crate::proof::DISCARD.as_bytes()),"checked_during_emission":false});
}

fn structural(a: &str, b: &str) -> Option<(String, Json)> {
    Some(if let Ok(Some(binding)) = binding_identity([a, b]) {
        (
            binding.canonical,
            json!({"method":"binding_identity","comma_bytes":binding.comma_bytes}),
        )
    } else if let Ok(Some(comments)) = comment_identity([a, b]) {
        (
            comments.canonical,
            json!({"method":"comment_identity","removed_lines":comments.removed_lines}),
        )
    } else if let Ok(Some(calls)) = call_group_identity([a, b]) {
        (
            calls.canonical,
            json!({"method":"call_group_identity","group_bytes":calls.group_bytes}),
        )
    } else if let Ok(Some(layout)) = layout_identity([a, b]) {
        (
            layout.canonical,
            json!({"method":"layout_identity","layout":{"model":layout.model,"edits":layout.edits}}),
        )
    } else if let Ok(Some(links)) = esm_links([a, b]) {
        (a.to_owned(), json!({"method":"esm_links","links":links}))
    } else if let Ok(Some(proof)) = guarded_calls([a, b]) {
        let canonical = [b, a][proof.guarded_side].to_owned();
        (canonical, json!({"method":"guarded_calls","guarded":proof}))
    } else if let Ok(Some(proof)) = discarded_returns([a, b]) {
        let canonical = [b, a][proof.return_side].to_owned();
        (
            canonical,
            json!({"method":"discarded_returns","discard":proof}),
        )
    } else {
        return None;
    })
}

fn binding_evidence(
    change: BindingChange,
    assume: bool,
    key: &str,
    hashes: [&str; 2],
    obligations: &mut Vec<Json>,
) -> Option<Json> {
    match change {
        BindingChange::Private(proof) => {
            let value = json!(proof);
            let digest = sha256(json!([key, hashes, value]).to_string().as_bytes());
            Some(json!({"method":"closed_binding","closed":value,"closed_sha256":digest}))
        }
        BindingChange::Export(binding) if assume => {
            Some(json!({"method":"data_props_equivalence","binding":binding}))
        }
        BindingChange::Export(binding) => {
            obligations.push(json!({"runtime_path":key,"emitted_sha256":hashes,"binding":binding,"required_assumption":DATA_PROPS}));
            None
        }
    }
}

pub(super) fn normalize(
    inputs: &[Snapshot; 2],
    outputs: &mut [Snapshot; 2],
    report: &mut Json,
    policy: Policy,
    mut loading: Option<&mut super::loading::Context>,
) -> BTreeMap<String, Json> {
    use parity_core::ArrayPatterns;
    let patterns = match policy.strings {
        Some(Strings::Standard) => ArrayPatterns::Strings,
        Some(Strings::Unicode17) => ArrayPatterns::Unicode17,
        None if policy.regexp => ArrayPatterns::Regexp,
        None => ArrayPatterns::Disabled,
    };
    let mut arrays =
        super::arrays::scan(inputs, outputs, policy.array_intrinsics, patterns, report);
    let mut forwards = if policy.local_esm {
        super::forwarding::scan(inputs, outputs, report)
    } else {
        BTreeMap::new()
    };
    let mut evidence = BTreeMap::new();
    let mut obligations = Vec::new();
    let regex = match policy.strings {
        Some(Strings::Standard) => string_intrinsic_equivalence,
        Some(Strings::Unicode17) => unicode17_intrinsic_equivalence,
        None => regexp_intrinsic_equivalence,
    };
    let [before, after] = outputs;
    for (key, left) in &mut before.files {
        if inputs[0].files.get(key).map(|file| &file.path)
            != inputs[1].files.get(key).map(|file| &file.path)
        {
            continue;
        }
        let Some(right) = after.files.get_mut(key) else {
            continue;
        };
        let (Ok((_, a)), Ok((_, b))) = (&mut left.source, &mut right.source) else {
            continue;
        };
        let (canonical, mut row) = if let Some(proof) = structural(a, b) {
            proof
        } else if policy.regexp
            && let Ok(Some(matched)) = regex([a, b])
        {
            let mut proof = json!({"method":"regexp_equivalence","regexp_sites":matched.sites});
            if let Some(commas) = matched.binding_commas {
                proof["comma_bytes"] = json!(commas);
            }
            (matched.canonical, proof)
        } else if policy.global_undefined
            && let Ok(Some(replacement)) = callback_equivalence([a, b])
        {
            (
                a.clone(),
                json!({"method":"callback_equivalence","callback":replacement}),
            )
        } else if let Some(proof) = forwards.remove(key) {
            let direct = if proof["array_forward"]["helper_side"] == 1 {
                a.clone()
            } else {
                b.clone()
            };
            (direct, proof)
        } else if let Some(proof) = arrays.remove(key) {
            (a.clone(), proof)
        } else if let Ok(Some(change)) = binding_change([a, b]) {
            let Some(row) = binding_evidence(
                change,
                policy.data_props,
                key,
                [&left.digest, &right.digest],
                &mut obligations,
            ) else {
                continue;
            };
            (a.clone(), row)
        } else {
            continue;
        };
        let common = sha256(canonical.as_bytes());
        row["status"] = json!("PROVEN_EQUIVALENT");
        row["canonical_sha256"] = json!(common);
        row["emitted_sha256"] = json!([left.digest, right.digest]);
        if row["method"] == "guarded_calls" {
            row["guarded_sha256"] = json!(sha256(
                json!([key, row["emitted_sha256"], row["guarded"]])
                    .to_string()
                    .as_bytes()
            ));
        }
        evidence.insert(key.clone(), row);
        if let Some(context) = loading.as_deref_mut() {
            context.retain(key, [(&mut left.digest, a), (&mut right.digest, b)]);
        }
        a.clone_from(&canonical);
        *b = canonical;
        left.digest.clone_from(&common);
        right.digest = common;
    }
    if !obligations.is_empty() {
        report["data_props_obligations"] = json!(obligations);
    }
    report["comparison_snapshot_sha256"] = json!(outputs.each_ref().map(identity));
    evidence
}
