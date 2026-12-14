use super::{feed, modules, response, valid_unsat_response, version};
use parity_core::{
    JsxComparison,
    async_exit::{Action, Reply},
    lower_jsx, sha256,
};
use serde_json::{Value as Json, json};
use std::{
    process::{Command, Stdio},
    time::Instant,
};

pub(super) fn supported(path: &str) -> bool {
    matches!(path.rsplit_once('.'), Some((_, "tsx" | "jsx")))
}

pub(super) fn compare(
    paths: [&str; 2],
    texts: [&str; 2],
    remaining: &mut usize,
    started: Instant,
) -> Result<Json, String> {
    let start = Instant::now();
    if !paths.into_iter().all(supported) {
        return Err("expected JSX or TSX sources".into());
    }
    let components = lower_jsx(paths, texts)?;
    Ok(verify(paths, texts, components, remaining, started, start))
}

pub(super) fn verify(
    paths: [&str; 2],
    texts: [&str; 2],
    components: std::collections::BTreeMap<String, Result<JsxComparison, String>>,
    remaining: &mut usize,
    started: Instant,
    start: Instant,
) -> Json {
    let mut entries = Vec::new();
    for (name, component) in components {
        let mut result = json!({"name":name,"status":"UNSUPPORTED","counterexamples":[]});
        match component {
            Err(error) => result["diagnostic"] = json!(error),
            Ok(_) if *remaining == 0 || started.elapsed().as_secs() >= 120 => {
                result["status"] = json!("TIMEOUT");
                result["diagnostic"] = json!("JSX scheduling budget exhausted");
            }
            Ok(comparison) => {
                *remaining -= 1;
                let clock = Instant::now();
                result["status"] = json!("INCONCLUSIVE");
                result["ir"] = json!(comparison);
                result["query_sha256"] = json!(sha256(comparison.query().as_bytes()));
                if let Err(reason) = solve(&comparison, &mut result) {
                    result["diagnostic"] = json!(reason);
                }
                result["duration_ms"] = json!(clock.elapsed().as_secs_f64() * 1000.0);
            }
        }
        entries.push(result);
    }
    let status = if entries.is_empty() {
        "UNSUPPORTED"
    } else {
        modules::aggregate(&entries)
    };
    json!({
        "schema_version":"parity.jsx.v2","status":status,
        "scope":"Named uppercase function declarations paired by local name, independently mounted with one props record per render. No module, browser event, DOM or React runtime guarantee.",
        "observable_equivalence":"Equal ordered pre-render trees of host tags, fragments or symbolic imported tags, explicit attributes and children. Object.is on primitive leaves at mount and after every finite sequence of indexed button handler invocations. Handler tokens compare by position.",
        "assumptions":["Stable initialized module bindings and direct imports identified by specifier and export name. No transforms changing the selected expressions.","Frozen null-prototype props with own data fields. No proxies, getters or mutation.","Standard React useState and useMemo semantics. Invoke one current handler at a time, flush all updates before the next render, preserve hook slots. Exclude event delivery, handler identity, effects and scheduling."],
        "input_domain":"Each listed prop independently ranges over all strings, binary64 numbers, booleans, null and undefined on each render. Click indices are zero-based in descriptor traversal order.",
        "trusted_computing_base":["Oxc parser and semantic analysis","Parity JSX lowering, hook model, reachable states, primitive partition and tree encoding","Z3 for UNSAT","Node for witness replay"],
        "resource_budget":{"syntax_units":2048,"bytes":65536,"props":8,"state_slots":4,"click_targets":8,"updates_per_click":8,"reachable_pairs":64,"nodes":256,"depth":32,"solver_ms":5000,"solver_memory_mb":512,"solver_rlimit":10_000_000,"max_name_bytes":256,"max_import_bytes":1024,"replay_ms":2000,"replay_heap_mb":64},
        "sources":paths,"source_sha256":texts.map(|text|sha256(text.as_bytes())),
        "duration_ms":start.elapsed().as_secs_f64()*1000.0,"entries":entries
    })
}

fn decode(text: &str, count: usize) -> Option<Vec<usize>> {
    let rest = text.strip_prefix("sat\n(:reason-unknown \"\")")?.trim();
    if count == 0 {
        return rest.is_empty().then(Vec::new);
    }
    let mut pairs = rest.strip_prefix('(')?.strip_suffix(')')?;
    let mut values = Vec::new();
    for i in 0..count {
        let value = response::binding(&mut pairs, &format!("p{i}"))?;
        values.push(value.parse().ok()?);
    }
    pairs.trim().is_empty().then_some(values)
}

pub(super) fn solve(comparison: &JsxComparison, result: &mut Json) -> Result<(), String> {
    result["z3"] = json!(version("z3", &["--version"]));
    let child = Command::new("timeout")
        .args(["7", "z3", "-in", "-smt2"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let out = feed(child, comparison.query())?;
    let text = String::from_utf8_lossy(&out.stdout);
    let requested = comparison.model_width() > 0;
    if out.status.code() == Some(124) || text.contains("timeout") {
        result["status"] = json!("TIMEOUT");
        return Err("Z3 timeout".into());
    }
    if !out.stderr.is_empty() {
        return Err("unexpected Z3 diagnostics".into());
    }
    if (out.status.success() || requested && out.status.code() == Some(1))
        && valid_unsat_response(&text, requested)
    {
        result["status"] = json!("SOLVER_VERIFIED");
        return Ok(());
    }
    if !out.status.success() {
        return Err("Z3 did not complete".into());
    }
    let values = decode(&text, comparison.model_width()).ok_or("no valid Z3 model")?;
    if comparison.promise_plans().is_some() {
        return Err("Different operands may be masked by the promise continuation".into());
    }
    let clicks = comparison.trace(&values).ok_or("invalid reachable state")?;
    let props = comparison
        .witness(&values)
        .ok_or("out-of-domain JSX model")?;
    let simplify = if matches!(
        result["kind"].as_str(),
        Some("jsx_condition" | "jsx_effect_condition" | "branch_condition")
    ) {
        json!("boolean")
    } else {
        json!(true)
    };
    let input = json!({"asyncExits":comparison.async_exits(),"pathAtoms":result["ir"]["path_atoms"],"parameters":result["parameters"],"orders":result["ir"]["numeric_order"],"receiver":result["preserved_operation"]["receiver"],"props":props,"clicks":clicks,"trees":&result["ir"]["declarations"],"simplify":simplify});
    let stdout = replay(&input, result)?;
    result["node"] = json!(version("node", &["--version"]));
    if !input["pathAtoms"].is_null() {
        return path_result(&stdout, result);
    }
    let (reduced, [a, b]): (Json, [Json; 2]) =
        serde_json::from_slice(&stdout).map_err(|e| e.to_string())?;
    let simplified = reduced.is_object();
    let props = if simplified {
        reduced
    } else if reduced == false {
        json!(props)
    } else {
        return Err("unexpected Node replay response".into());
    };
    if let Some(exits) = comparison.async_exits() {
        for (exit, observation) in exits.into_iter().zip([&a, &b]) {
            let mut checkpoints = 0;
            let action = exit.run((), |()| {
                checkpoints += 1;
                Reply::Normal(())
            });
            let settlement = match action {
                Action::Resolve(()) => "fulfilled",
                Action::Reject(()) => "rejected",
                Action::Pending => return Err("unexpected pending primitive".into()),
            };
            if observation["settlement"] != settlement
                || observation["checkpoints"] != checkpoints
                || observation["value"]["kind"].as_str().is_none()
            {
                return Err("unconfirmed async observation".into());
            }
        }
    }
    if a == b {
        return Err("spurious JSX model".into());
    }
    result["counterexamples"] = json!([{"props":props,"clicks":clicks,"original":a,"candidate":b,"replay":if simplified {"Node confirmed the solver model and a simplified witness on descriptor IR"} else {"Node on validated descriptor IR only"}}]);
    result["status"] = json!("NOT_EQUIVALENT");
    Ok(())
}

fn replay(input: &Json, result: &mut Json) -> Result<Vec<u8>, String> {
    let child = Command::new("timeout")
        .args([
            "2",
            "node",
            "--max-old-space-size=64",
            "--permission",
            "-e",
            concat!(
                include_str!("jsx-replay.js.fixture"),
                "\n",
                include_str!("jsx-paths.js.fixture")
            ),
        ])
        .env_remove("NODE_OPTIONS")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let out = feed(child, &input.to_string())?;
    if out.status.code() == Some(124) {
        result["status"] = json!("TIMEOUT");
        return Err("JSX replay timeout".into());
    }
    if !out.status.success() || !out.stderr.is_empty() {
        return Err("Node did not confirm JSX difference".into());
    }
    Ok(out.stdout)
}

fn path_result(stdout: &[u8], result: &mut Json) -> Result<(), String> {
    let mut data: Json = serde_json::from_slice(stdout).map_err(|e| e.to_string())?;
    if let Some(witness) = data.get_mut("witness") {
        if witness["original"] == witness["candidate"]
            && witness["effects"][0] == witness["effects"][1]
        {
            return Err("unconfirmed branch or effect difference".into());
        }
        result["counterexamples"] = json!([witness.take()]);
        result["status"] = json!("NOT_EQUIVALENT");
    } else if let Some(difference) = data.get_mut("difference") {
        result["path_difference"] = difference.take();
        result["diagnostic"] = json!(
            "Operand outcomes distinguish the abstract paths but no concrete replay was established"
        );
    } else {
        return Err("missing path evidence".into());
    }
    Ok(())
}
