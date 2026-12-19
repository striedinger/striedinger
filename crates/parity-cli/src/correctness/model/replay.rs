use super::{Json, Machine, StateGraph, json};
use crate::{Expr, Function, Value, feed, js};
use std::process::{Command, Stdio};

fn literals(values: &[Value]) -> String {
    values
        .iter()
        .map(|&v| js(&Expr::Literal(v)))
        .collect::<Vec<_>>()
        .join(",")
}
fn vector(fs: &[Function]) -> String {
    format!(
        "p=>[{}]",
        fs.iter()
            .map(|f| js(f.result()))
            .collect::<Vec<_>>()
            .join(",")
    )
}

fn infer_domains(graph: &StateGraph) -> Vec<Vec<Value>> {
    let mut columns = vec![Vec::<Value>::new(); graph.states[0].values.len()];
    for state in &graph.states {
        for (values, &value) in columns.iter_mut().zip(&state.values) {
            if !values.iter().any(|x| x.same_value(value)) {
                values.push(value);
            }
        }
    }
    columns
}

pub(super) fn check(
    machine: &Machine,
    graph: &StateGraph,
    infer: bool,
) -> Result<Option<Json>, String> {
    let states = graph
        .states
        .iter()
        .map(|s| format!("[{},[{}]]", s.pending, literals(&s.values)))
        .collect::<Vec<_>>()
        .join(",");
    let actions = machine
        .actions
        .iter()
        .map(|task| {
            format!(
                "[{},{}]",
                vector(&task.start),
                task.resume.as_deref().map_or_else(|| "null".into(), vector)
            )
        })
        .collect::<Vec<_>>()
        .join(",");
    let domains = (infer && graph.closed).then(|| infer_domains(graph));
    let sets = domains
        .iter()
        .flatten()
        .map(|vs| format!("[{}]", literals(vs)))
        .collect::<Vec<_>>()
        .join(",");
    let predicate = |f: Option<&Function>| f.map_or_else(|| "false".into(), |g| js(g.result()));
    let script = format!(
        r"
        function number(h) {{const d=new DataView(new ArrayBuffer(8));d.setBigUint64(0,BigInt('0x'+h));return d.getFloat64(0);}}
        const states=[{states}], actions=[{actions}], domains=[{sets}], edges={}, inv={}, goal={}, closed={};
        const initial={}, invariant=p=>{}, eventually=p=>{};
        const same=(a,b)=>a.length===b.length && a.every((v,i)=>Object.is(v,b[i]));
        const contains=values=>domains.every((set,k)=>set.some(v=>Object.is(values[k],v)));
        const events={}.map(e=>[e.task,e.inputs.map(x=>x.payload)]);
        const expected={}.flatMap((arity,task)=>Array.from({{length:2**arity}},(_,mask)=>
          [task,Array.from({{length:arity}},(_,i)=>Boolean(mask & (1<<i)))]));
        const seen=new Set([0]);
        for(const i of seen) for(const j of edges[i]??[]) seen.add(j);
        const init=initial([]);
        process.stdout.write(String(states[0][0]===0 && same(init,states[0][1]) && contains(init) &&
          JSON.stringify(expected)===JSON.stringify(events) &&
          (!closed || (edges.length===states.length && seen.size===states.length &&
             inv.length==={} && goal.length==={} &&
             domains.every((set,k)=>set.every(v=>states.some(s=>Object.is(s[1][k],v)))))) &&
          edges.every((row,i)=>row.length===events.length && row.every((j,k)=>{{
            const [task,args]=events[k], [mask,values]=states[i], pair=actions[task];
            const phase=(mask>>task)&1, next=pair[phase]([...values,...args]);
            return states[j][0]===(pair[1] ? mask^(1<<task) : mask) && same(next,states[j][1]) && contains(next);
          }})) &&
          inv.every((v,i)=>invariant(states[i][1])===v) && goal.every((v,i)=>eventually(states[i][1])===v)));
        ",
        json!(graph.successors),
        json!(graph.invariant),
        json!(graph.eventually),
        graph.closed,
        vector(&machine.initial),
        predicate(machine.invariant.as_ref()),
        predicate(machine.eventually.as_ref()),
        json!(graph.events),
        json!(
            machine
                .actions
                .iter()
                .map(|a| a.start[0].arity() - machine.initial.len())
                .collect::<Vec<_>>()
        ),
        if machine.invariant.is_some() {
            graph.states.len()
        } else {
            0
        },
        if machine.eventually.is_some() {
            graph.states.len()
        } else {
            0
        }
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
        return Err(
            "Node failed to confirm model transitions, predicates and inferred domains".into(),
        );
    }
    Ok(domains.map(|sets|json!({"shape":machine.shape,"values_by_slot":sets,"basis":"Node checked initializer and every reachable transition under the reported event domain"})))
}
