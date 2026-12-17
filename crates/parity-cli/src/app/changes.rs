pub(super) mod exports;
mod promise;
use super::{File, Json, Snapshot, identity, json, sha256};
use crate::jsx;
use parity_core::{HelperLibrary, JsxComparison, Replacement, lower_changes_with_helpers};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};

pub(super) fn snapshots(args: &[String]) -> Result<(Json, [Snapshot; 2]), String> {
    match args {
        [flag, revision, rest @ ..] if flag == "--against" => {
            let (root, candidate) = super::git_options(rest, None)?;
            super::git_snapshots(root, revision, candidate)
        }
        [a, b] if !a.starts_with("--") && !b.starts_with("--") => Ok((
            json!({"kind":"directories","roots":[a,b]}),
            [Snapshot::directory(a)?, Snapshot::directory(b)?],
        )),
        _ => Err(
            "expected BEFORE AFTER or --against REV [--candidate REV] [--root directory]".into(),
        ),
    }
}

const MAX_REPLACEMENTS: usize = 4096;
const MAX_CHECKS: usize = 256;
const MAX_NODES: usize = 131_072;

fn obligation(change: Replacement, budget: &mut Budget) -> Json {
    let mut result = json!({"kind":change.kind,"name":change.name,"parameters":change.parameters,"counterexamples":[],"status":"INCONCLUSIVE"});
    if let Some(fields) = &change.object_input {
        result["object_input"] = json!(fields);
    }
    if let Some(swap) = change.strict_swap {
        result["strict_swap"] = json!(swap);
    }
    if change.linked_helpers.iter().any(Option::is_some) {
        result["linked_helpers"] = json!(change.linked_helpers);
    }
    if let Some(bindings) = change.site_bindings {
        result["site_bindings"] = json!(bindings);
    }
    if let Some(operation) = &change.preserved_operation {
        result["preserved_operation"] = json!(operation);
    }
    if let Some(test) = change.preserved_test {
        result["preserved_test"] = json!(test);
    }
    match change.comparison {
        Ok(comparison) => {
            budget.solve(&comparison, &mut result);
            if matches!(change.kind, "jsx_path_condition" | "promise_function") {
                return result;
            }
            if let Some(witness) = result["counterexamples"].get_mut(0) {
                if change.kind == "strict_branch_swap" {
                    result["counterexamples"] = json!([]);
                    result["status"] = json!("INCONCLUSIVE");
                    result["diagnostic"] =
                        json!("Unexpected strict comparison continuation mismatch");
                    return result;
                }
                let args: Vec<_> = change
                    .parameters
                    .iter()
                    .map(|name| {
                        witness["props"]
                            .get(name)
                            .cloned()
                            .unwrap_or_else(|| json!({"kind":"undefined"}))
                    })
                    .collect();
                if change.kind == "branch_condition" {
                    result["branch_difference"] = json!({"inputs":args,"original":witness["original"],"candidate":witness["candidate"],"replay":"Node on validated branch IR. Site reachability and enclosing outcome unknown."});
                    result["counterexamples"] = json!([]);
                    result["status"] = json!("INCONCLUSIVE");
                    result["diagnostic"] = json!(
                        "The decisions differ for these current bindings. The site may be unreachable or both branches may have the same behavior."
                    );
                    return result;
                }
                let mut replay = if change.kind == "async_function" {
                    "Node on validated async IR with primitive inputs. Observe settlement via then and count FIFO Promise reaction checkpoints queued after registration. Caller reachability unknown."
                } else {
                    "Node on validated selector IR. Caller reachability unknown."
                };
                if let Some(operation) = &change.preserved_operation {
                    if operation.receiver.is_none() {
                        result["continuation_difference"] = json!({"completion":args[0],"original":witness["original"],"candidate":witness["candidate"]});
                        result["counterexamples"] = json!([]);
                        result["status"] = json!("INCONCLUSIVE");
                        result["diagnostic"] = json!(
                            "Normal results distinguish the continuations, but the preserved operation may never produce that result"
                        );
                        return result;
                    }
                    replay = if matches!(
                        change.kind,
                        "jsx_order_condition" | "jsx_module_order_condition"
                    ) {
                        "Node on the recorded comparison and continuation. Input is a numeric binding or final read or call result. Caller reachability unknown."
                    } else {
                        "Node on a synthetic receiver and validated continuation IR. Input is the final getter or call result. Caller reachability unknown."
                    };
                }
                let args = if let Some(fields) = &change.object_input {
                    let entries: Vec<_> = fields
                        .iter()
                        .zip(args)
                        .map(|(field, value)| json!({"key":field.key,"value":value}))
                        .collect();
                    replay = "Node on validated selector IR for the bound values. Supply one null-prototype record with these own data fields. Caller reachability unknown.";
                    vec![json!({"kind":"data_record","fields":entries})]
                } else {
                    args
                };
                *witness = json!({"inputs":args,"original":witness["original"],"candidate":witness["candidate"],"replay":replay});
            }
        }
        Err(reason) => {
            result["status"] = json!("UNSUPPORTED");
            result["diagnostic"] = json!(reason);
        }
    }
    result
}

fn status(entries: &[Json]) -> &'static str {
    for outcome in ["TIMEOUT", "INCONCLUSIVE", "UNSUPPORTED", "NOT_EQUIVALENT"] {
        if entries.iter().any(|entry| entry["status"] == outcome) {
            return outcome;
        }
    }
    if !entries.is_empty()
        && entries
            .iter()
            .all(|entry| entry["status"] == "SOLVER_VERIFIED")
    {
        "SOLVER_VERIFIED"
    } else {
        "INCONCLUSIVE"
    }
}

struct Budget {
    exports: exports::Replay,
    promise_replays: usize,
    checks: usize,
    reused: usize,
    nodes: usize,
    verified: BTreeMap<String, String>,
    remaining: usize,
    start: Instant,
}

impl Budget {
    fn solve(&mut self, comparison: &JsxComparison, result: &mut Json) {
        let cost = comparison.lowering_cost();
        if cost > MAX_NODES - self.nodes {
            result["diagnostic"] = json!("combined IR budget exceeded");
            return;
        }
        self.nodes += cost;
        result["ir"] = json!(comparison);
        if let Some(plans) = comparison.promise_plans()
            && plans[0] != plans[1]
        {
            if let Err(reason) =
                promise::check(comparison, plans, &mut self.promise_replays, result)
            {
                result["diagnostic"] = json!(reason);
            }
            return;
        }
        let query = comparison.query();
        result["query_sha256"] = json!(sha256(query.as_bytes()));
        if let Some(version) = self.verified.get(query) {
            self.reused += 1;
            result["status"] = json!("SOLVER_VERIFIED");
            result["z3"] = json!(version);
            result["query_reused"] = json!(true);
            return;
        }
        if self.checks >= MAX_CHECKS {
            result["diagnostic"] = json!("solver invocation budget exceeded");
            return;
        }
        self.checks += 1;
        result["query_reused"] = json!(false);
        match jsx::solve(comparison, result) {
            Err(reason) => result["diagnostic"] = json!(reason),
            Ok(()) if result["status"] == "SOLVER_VERIFIED" => {
                if let Some(version) = result["z3"].as_str() {
                    self.verified.insert(query.to_owned(), version.to_owned());
                }
            }
            Ok(()) => (),
        }
    }
}

fn check(
    files: [Option<&File>; 2],
    budget: &mut Budget,
    libraries: &mut [HelperLibrary<'_>; 2],
) -> Result<Json, String> {
    let [Some(left), Some(right)] = files else {
        return Err("file added or removed".into());
    };
    if left.path != right.path {
        return Err("file renamed or extension changed".into());
    }
    let [a, b] = [left, right].map(|file| {
        file.declaration_source()
            .ok_or("expected UTF-8 module of at most 64 KiB")
    });
    if budget.start.elapsed().as_secs() >= 120 {
        return Ok(json!({"status":"TIMEOUT","diagnostic":"scheduling deadline exceeded"}));
    }
    let sources = [a?.text, b?.text];
    if matches!(left.path.rsplit_once('.'), Some((_, "js" | "mjs")))
        && let Some(change) = parity_core::async_export(sources)?
    {
        budget.remaining = budget
            .remaining
            .checked_sub(1)
            .ok_or("replacement budget exceeded")?;
        return Ok(budget.exports.check(&change));
    }
    let changes = lower_changes_with_helpers(&left.path, sources, libraries)?;
    budget.remaining = budget
        .remaining
        .checked_sub(changes.len())
        .ok_or("replacement budget exceeded")?;
    let mut entries = Vec::new();
    for change in changes {
        if budget.start.elapsed().as_secs() >= 120 {
            return Ok(
                json!({"status":"TIMEOUT","diagnostic":"scheduling deadline exceeded","obligations":entries}),
            );
        }
        entries.push(obligation(change, budget));
    }
    Ok(json!({"status":status(&entries),"obligations":entries}))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    let args = match args {
        [rest @ .., option, format] if option == "--format" && format == "json" => rest,
        _ => args,
    };
    let start = Instant::now();
    match snapshots(args) {
        Ok((origin, trees)) => compare(origin, &trees, start, report),
        Err(reason) => {
            *report = initial();
            return Err(reason);
        }
    }
    Ok(())
}

fn initial() -> Json {
    json!({
        "schema_version":"parity.changes.v1","semantic_model":"selector-js-v2","status":"UNSUPPORTED",
        "scope":"Universal replacement of every changed function body or JSX expression in a fixed source context. A failed substitution need not be reachable in this application.",
        "observable_equivalence":"SameValue for returns and JSX values, ToBoolean for JSX conditions. Pure replacements terminate without effects. Preserved tests evaluate the identical operand once, retaining its effects and completion.",
        "input_domain":"All JavaScript argument lists, initialized site bindings or normal operand values, independent of TypeScript annotations",
        "assumptions":[
            "Strict ECMAScript modules after type erasure with the standard global undefined binding. Valid builds preserve the modeled semantics and unchanged context.",
            "Stable snapshots. Same environment, dependencies, external inputs and files outside the manifest. Only paths and file bytes compared.",
            "No observation of source text, locations, stack, timing, resource use or NaN payloads. No source-sensitive transforms or instrumentation."
        ],
        "trusted_computing_base":["Git and filesystem snapshot","SHA-256 collision resistance","Oxc 0.161.0 parser and syntax checker","Parity source pairing, preserved operand translation, lowering and finite abstraction","Z3 for UNSAT","Node for counterexample replay on IR"],
        "parity":env!("CARGO_PKG_VERSION"),
        "resource_budget":{"replacements":MAX_REPLACEMENTS,"solver_invocations":MAX_CHECKS,"lowered_nodes":MAX_NODES,"scheduling_seconds":120,"solver_ms":5000,"solver_memory_mb":512,"solver_rlimit":10_000_000,"syntax_units":8192,"source_bytes":65536,"parameters":8},
        "changes":[]
    })
}

pub(super) fn compare(origin: Json, trees: &[Snapshot; 2], start: Instant, report: &mut Json) {
    *report = initial();
    let mut budget = Budget {
        remaining: MAX_REPLACEMENTS,
        exports: exports::Replay::default(),
        promise_replays: 0,
        checks: 0,
        reused: 0,
        nodes: 0,
        verified: BTreeMap::new(),
        start,
    };
    let mut libraries = trees
        .each_ref()
        .map(|tree| HelperLibrary::new(tree.module_files().collect()));
    let keys: BTreeSet<_> = trees.iter().flat_map(|tree| tree.files.keys()).collect();
    let mut changes = Vec::new();
    for key in &keys {
        let files = trees.each_ref().map(|tree| tree.files.get(*key));
        let paths = files.map(|file| file.map(|f| &f.path));
        let hashes = files.map(|file| file.map(|f| &f.digest));
        if paths[0] == paths[1] && hashes[0] == hashes[1] {
            continue;
        }
        let mut entry = check(files, &mut budget, &mut libraries)
            .unwrap_or_else(|reason| json!({"status":"UNSUPPORTED","diagnostic":reason}));
        entry["paths"] = json!(paths);
        entry["sha256"] = json!(hashes);
        changes.push(entry);
    }
    let count = |s: &str| changes.iter().filter(|c| c["status"] == s).count();
    let verified = count("SOLVER_VERIFIED");
    let different = count("NOT_EQUIVALENT");
    model(&changes, report);
    report["resource_usage"] = json!({"solver_invocations":budget.checks,"queries_reused":budget.reused,"lowered_nodes":budget.nodes});
    if budget.promise_replays != 0 {
        report["resource_usage"]["promise_replays"] = json!(budget.promise_replays);
    }
    report["origin"] = origin;
    report["snapshot_sha256"] = json!(trees.each_ref().map(identity));
    report["coverage"] = json!({"files":keys.len(),"unchanged":keys.len()-changes.len(),"changed":changes.len(),"verified":verified,"different":different,"unresolved":changes.len()-verified-different});
    report["status"] = json!(status(&changes));
    if changes.is_empty() {
        report["diagnostic"] = json!("no changed function bodies to verify");
    }
    report["changes"] = Json::Array(changes);
}

fn model(changes: &[Json], report: &mut Json) {
    let entries = changes
        .iter()
        .filter_map(|c| c["obligations"].as_array())
        .flatten();
    if entries.clone().any(|entry| {
        entry["kind"]
            .as_str()
            .is_some_and(|k| k.starts_with("jsx_"))
    }) {
        report["semantic_model"] = json!("selector-jsx-v4");
        report["assumptions"].as_array_mut().expect("assumption list").push(json!("JSX lowering preserves the surrounding code and evaluation order. JSX inputs are independent current bindings or the value of a preserved evaluation. Their reachability through initializers or callers is unknown."));
    }
    if entries.clone().any(|s| s.get("linked_helpers").is_some()) {
        report["semantic_model"] = json!("selector-jsx-v5");
        report["assumptions"].as_array_mut().expect("assumption list").push(json!("Standard ESM linkage. Relative imports resolve exactly to the recorded case-sensitive providers, without overrides, mocks, transforms or hot replacement."));
        report["trusted_computing_base"]
            .as_array_mut()
            .expect("trust list")
            .push(json!(
                "Parity local module resolution, helper binding and call-by-value lowering"
            ));
    }
    if entries.clone().any(|s| {
        matches!(
            s["kind"].as_str(),
            Some("jsx_order_condition" | "jsx_module_order_condition")
        )
    }) {
        report["semantic_model"] = json!("selector-jsx-v6");
        report["assumptions"].as_array_mut().expect("assumption list").push(json!("Numeric tests retain the same operand evaluation and one ToPrimitive with number hint. The threshold is an exact Number literal or a preserved module constant read. No integer or array precondition."));
        report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Parity IsLessThan ordering partition including unordered results and mixed Number and BigInt comparisons"));
    }
    if entries.clone().any(|s| s["kind"] == "jsx_path_condition") {
        report["semantic_model"] = json!("selector-jsx-v7");
        report["observable_equivalence"] = json!(
            "SameValue for returns and JSX values. ToBoolean for JSX conditions with the same ordered effects and completion, including getter reads and calls."
        );
        report["assumptions"].as_array_mut().expect("assumption list").push(json!("Identical operand occurrences have identical evaluation behavior after the same prefix. Short-circuit tests observe truthiness, ordered effects and completion."));
        report["trusted_computing_base"]
            .as_array_mut()
            .expect("trust list")
            .push(json!(
                "Parity occurrence pairing, Boolean path guards and concrete trace replay"
            ));
        report["resource_budget"]["path_operands"] = json!(8);
        report["resource_budget"]["path_nodes"] = json!(48);
        report["resource_budget"]["path_depth"] = json!(12);
    }
    if entries
        .clone()
        .any(|s| s["kind"] == "jsx_module_order_condition")
    {
        report["semantic_model"] = json!("selector-jsx-v8");
        report["assumptions"].as_array_mut().expect("assumption list").push(json!("Standard ESM lexical bindings. The same module constant is read on the same side of the comparison. An uninitialized read throws on both sides. Witnesses use the initialized case."));
        report["trusted_computing_base"]
            .as_array_mut()
            .expect("trust list")
            .push(json!(
                "Parity module constant resolution, exact initializer and read-order checks"
            ));
    }
    if entries.clone().any(|s| s["kind"] == "branch_condition") {
        report["semantic_model"] = json!("selector-branches-v1");
        report["scope"] = json!(
            "Universal replacement of changed bodies, JSX sites and branch decisions in fixed source context. Reachability and enclosing outcomes are outside this check."
        );
        let observable = report["observable_equivalence"]
            .as_str()
            .expect("observable equivalence");
        report["observable_equivalence"] = json!(format!(
            "{observable} Pure if and ternary tests must preserve ToBoolean for all initialized site bindings."
        ));
        report["assumptions"].as_array_mut().expect("assumption list").push(json!("Unchanged surrounding code reaches each branch with the same current bindings. No assumptions on their values, including after an await."));
    }
    if entries.clone().any(|s| {
        matches!(
            s["kind"].as_str(),
            Some("object_function" | "strict_branch_swap")
        )
    }) {
        bindings_model(report);
    }
    if entries.clone().any(|s| s["kind"] == "async_export") {
        exports::model(report);
    }
    if entries.clone().any(|s| s["kind"] == "async_function") {
        async_model(report);
    }
    if entries.clone().any(|s| s["kind"] == "promise_function") {
        promise::model(report);
    }
}

fn bindings_model(report: &mut Json) {
    report["semantic_model"] = json!("selector-bindings-v1");
    let observable = report["observable_equivalence"]
        .as_str()
        .expect("observable equivalence");
    report["observable_equivalence"] = json!(format!(
        "{observable} Identical parameter binding effects and completion before comparing pure bodies. Strict comparison swaps preserve operand order, abrupt outcomes and the selected arm."
    ));
    report["assumptions"].as_array_mut().expect("assumption list").push(json!("Identical binding patterns and operand expressions evaluate in the same context. Getters may have effects or throw. Strict inequality complements strict equality. No claim about React rendering or site reachability."));
    report["trusted_computing_base"]
        .as_array_mut()
        .expect("trust list")
        .push(json!(
            "Parity object binding correspondence, strict comparison and arm pairing"
        ));
}

fn async_model(report: &mut Json) {
    report["semantic_model"] = json!("selector-async-v1");
    report["specification_revision"] = json!(parity_core::ECMA262_REVISION);
    report["resource_budget"]["awaits_per_exit"] = json!(parity_core::async_exit::MAX_AWAITS);
    report["async_rule"] = json!({"theorem":"Parity.AsyncExit.sound","sha256":sha256(crate::proof::ASYNC_EXIT.as_bytes()),"checked_during_comparison":false});
    let observation = report["observable_equivalence"].as_str().expect("scope");
    report["observable_equivalence"] = json!(format!(
        "{observation} For async bodies, equal pure operands under the same sequence of Await operations and completion kind. Corresponding fresh promises, effects, reaction order and settlement, including rejection or nonsettlement."
    ));
    report["assumptions"].as_array_mut().expect("assumption list").push(json!("Corresponding realms, mutable state, host choices and FIFO Promise jobs. Async witnesses use primitive arguments, standard intrinsics and a fresh observer. No promise hooks or reflection on execution contexts."));
    report["trusted_computing_base"].as_array_mut().expect("trust list").push(json!("Parity async exit lowering, SameValue abstraction, ECMA-262 correspondence for Await and AsyncBlockStart, Node FIFO replay"));
}
