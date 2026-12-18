use super::{Json, Routine, json};
use crate::{Expr, Function, Value, feed, js, version};
use parity_core::contracts::{Graph, explore};
use std::process::{Command, Stdio};

fn replay(
    graph: &Graph,
    step: &Function,
    initial: &Function,
    invariant: Option<&Function>,
    eventually: Option<&Function>,
) -> Result<(), String> {
    let literals = |values: &[Value]| {
        values
            .iter()
            .map(|&v| js(&Expr::Literal(v)))
            .collect::<Vec<_>>()
            .join(",")
    };
    let events = graph
        .events
        .iter()
        .map(|e| format!("[{}]", literals(e)))
        .collect::<Vec<_>>()
        .join(",");
    let predicate = |f: Option<&Function>| f.map_or_else(|| "false".into(), |g| js(g.result()));
    let script = format!(
        "function number(h) {{const d=new DataView(new ArrayBuffer(8));d.setBigUint64(0,BigInt('0x'+h));return d.getFloat64(0);}}
        const states=[{}], events=[{events}], edges={}, inv={}, goal={};
        const initial=p=>{},step=p=>{},invariant=p=>{},eventually=p=>{};
        process.stdout.write(String(Object.is(initial([]),states[0]) &&
          edges.every((row,i)=>row.every((j,k)=>Object.is(step([states[i],...events[k]]),states[j]))) &&
          inv.every((v,i)=>invariant([states[i]])===v) && goal.every((v,i)=>eventually([states[i]])===v)));",
        literals(&graph.states),json!(graph.successors),json!(graph.invariant),json!(graph.eventually),
        js(initial.result()),js(step.result()),predicate(invariant),predicate(eventually)
    );
    let child = Command::new("timeout")
        .args(["2", "node", "--max-old-space-size=64", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let out = feed(child, &script)?;
    if !out.status.success() || !out.stderr.is_empty() || out.stdout != b"true" {
        return Err("Node failed to confirm model transitions and predicates".into());
    }
    Ok(())
}

pub(super) fn check(
    step: &Routine,
    initial: &Routine,
    invariant: Option<&Routine>,
    eventually: Option<&Routine>,
    entry: &mut Json,
) -> Result<(), String> {
    let step = step.predicate()?;
    let initial = initial.predicate()?;
    let invariant = invariant.map(Routine::predicate).transpose()?;
    let eventually = eventually.map(Routine::predicate).transpose()?;
    let graph = explore(step, initial, invariant, eventually)?;
    entry["input_domain"] = json!({"state":"reachable from initial","events":graph.events});
    entry["status"] = json!("INCONCLUSIVE");
    entry["node"] = json!(version("node", &["--version"]));
    replay(&graph, step, initial, invariant, eventually)?;
    entry["evidence_kind"] = json!("explicit-state-graph-with-node-replay");
    let violated = graph.violation.as_ref().map(|trace| {
        if trace.repeat_from.is_some() {
            "eventually"
        } else {
            "invariant"
        }
    });
    let mut jobs = vec![];
    for (kind, property) in [("invariant", invariant), ("eventually", eventually)] {
        if property.is_some() {
            let status = if violated == Some(kind) {
                "VIOLATED"
            } else if graph.closed {
                "MODEL_CHECKED"
            } else {
                "INCONCLUSIVE"
            };
            jobs.push(json!({"kind":kind,"status":status}));
        }
    }
    if !graph.closed && violated.is_none() {
        entry["diagnostic"] = json!("reachable state limit reached before closure");
    }
    entry["status"] = json!(super::aggregate(&jobs, "MODEL_CHECKED"));
    entry["obligations"] = json!(jobs);
    entry["graph"] = json!(graph);
    Ok(())
}
