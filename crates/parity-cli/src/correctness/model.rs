use super::{Intrinsics, Json, json, language, parse_flags, read_source, sha256};
use parity_core::contracts::{MAX_STATES, Machine, Program, StateGraph, programs};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};
mod certificate;
mod replay;
type Module = BTreeMap<String, Program>;

#[derive(Default)]
struct Options<'a> {
    spec: Option<&'a str>,
    tasks: bool,
    infer: bool,
    proof: Option<(&'a str, bool)>,
    flags: Vec<String>,
}

fn options(args: &[String]) -> Result<Options<'_>, String> {
    let mut opts = Options::default();
    let mut actions = false;
    let mut iter = args.iter();
    while let Some(flag) = iter.next() {
        let mut value = || {
            iter.next()
                .filter(|s| !s.starts_with("--") && !s.is_empty())
                .map(String::as_str)
                .ok_or_else(|| format!("missing value for {flag}"))
        };
        match flag.as_str() {
            "--spec" if opts.spec.is_none() => opts.spec = Some(value()?),
            "--tasks" if !opts.tasks => opts.tasks = true,
            "--infer" if !opts.infer => opts.infer = true,
            "--boolean-actions" if !actions => actions = true,
            "--emit-lean" | "--check-lean" if opts.proof.is_none() => {
                opts.proof = Some((value()?, flag == "--check-lean"));
            }
            "--format" if value()? == "json" => {}
            "--assume-numeric-intrinsics" | "--assume-math-max" | "--assume-stable-math" => {
                opts.flags.push(flag.clone());
            }
            _ => return Err(format!("unexpected or duplicate model option {flag}")),
        }
    }
    if !actions {
        return Err("model requires --boolean-actions".into());
    }
    Ok(opts)
}

fn load(
    path: &str,
    role: &str,
    intrinsics: Intrinsics,
    report: &mut Json,
) -> Result<Module, String> {
    let text = read_source(path, report)?;
    let grammar = language(path)?;
    report["sources"][role] =
        json!({"path":path,"language":grammar,"sha256":sha256(text.as_bytes())});
    programs(&text, grammar, intrinsics)
}

pub(super) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    let (path, rest) = args.split_first().ok_or("expected reducer module")?;
    let opts = options(rest)?;
    let flags = parse_flags(&opts.flags, report)?;
    report["assumptions"].as_array_mut().expect("array").push(json!("Initialized stable declarations, fresh fixed-shape data and every infinite stream of Boolean event tuples without fairness. No external state, getters, proxies or alias observations."));
    report["scope"] = json!(if opts.tasks {
        "One idle or pending instance per task. Each tick chooses one task to start or resume with fresh Boolean arguments. No promise queue, host, timing or fairness guarantees."
    } else {
        "Every reachable state of each isolated pure reducer from its supplied initializer under arbitrary Boolean event streams."
    });
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("State projection, event domain, scheduling, graph exploration, Node replay and temporal fixed point"));
    report["resource_budget"]["states"] = json!(MAX_STATES);
    report["policy"] = json!({"tasks":opts.tasks,"infer":opts.infer,"boolean_actions":true});
    if opts.proof.is_some() {
        report["policy"]["lean_required"] = json!(true);
        report["trusted_computing_base"]
            .as_array_mut()
            .expect("array")
            .push(json!(
                "Graph certificate generator, pinned Lean kernel and axiom audit"
            ));
    }
    let functions = load(path, "implementation", flags.intrinsics, report)?;
    let specs = load(
        opts.spec.ok_or("expected --spec requirements.ts")?,
        "specification",
        flags.intrinsics,
        report,
    )?;
    let status = evaluate(&functions, &specs, &opts, report)?;
    if let Some((path, recheck)) = opts.proof
        && status == "MODEL_CHECKED"
    {
        report["status"] = json!("INCONCLUSIVE");
        certificate::audit(path, recheck, report)?;
    }
    report["status"] = json!(status);
    Ok(())
}

pub(super) fn reducer(
    text: &str,
    spec: &str,
    intrinsics: Intrinsics,
    report: &mut Json,
) -> Result<(), String> {
    let specs = load(spec, "specification", intrinsics, report)?;
    let functions = programs(text, parity_core::Language::JavaScript, intrinsics)?;
    let status = evaluate(&functions, &specs, &Options::default(), report)?;
    report["status"] = json!(status);
    Ok(())
}

fn evaluate(
    functions: &Module,
    specs: &Module,
    opts: &Options<'_>,
    report: &mut Json,
) -> Result<&'static str, String> {
    let groups = groups(functions, opts.tasks)?;
    for name in specs.keys() {
        let (prefix, target) = name.split_once('_').ok_or("invalid state specification")?;
        if !matches!(prefix, "initial" | "invariant" | "eventually") || !groups.contains_key(target)
        {
            return Err(format!("unmatched specification {name}"));
        }
    }
    let mut entries = vec![];
    for (name, actions) in groups {
        let start = Instant::now();
        let mut entry = json!({"name":name,"status":"UNSUPPORTED","obligations":[]});
        entry["node"] = report["tool_versions"]["node"].clone();
        if let Err(e) = check(name, &actions, specs, opts.infer, &mut entry) {
            entry["diagnostic"] = json!(e);
        }
        entry["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
        entries.push(entry);
    }
    let status = super::aggregate(&entries, "MODEL_CHECKED");
    let count = |s: &str| entries.iter().filter(|row| row["status"] == s).count();
    let verified = count("MODEL_CHECKED");
    let failed = count("VIOLATED");
    report["coverage"] = json!({"total":entries.len(),"verified":verified,"violated":failed,"unresolved":entries.len()-verified-failed});
    report["entries"] = Json::Array(entries);
    Ok(status)
}

type Action<'a> = (&'a str, &'a Program, Option<&'a Program>);
fn groups(functions: &Module, tasks: bool) -> Result<BTreeMap<&str, Vec<Action<'_>>>, String> {
    if !tasks {
        return Ok(functions
            .iter()
            .map(|(name, f)| (name.as_str(), vec![(name.as_str(), f, None)]))
            .collect());
    }
    let mut names = BTreeSet::new();
    for key in functions.keys() {
        let (phase, name) = key
            .split_once('_')
            .ok_or("expected start_NAME and resume_NAME exports")?;
        if name.is_empty() || !matches!(phase, "start" | "resume") {
            return Err(format!("invalid task phase {key}"));
        }
        names.insert(name);
    }
    let mut actions = vec![];
    for name in names {
        let get = |phase| {
            functions
                .get(&format!("{phase}_{name}"))
                .ok_or_else(|| format!("missing {phase}_{name}"))
        };
        actions.push((name, get("start")?, Some(get("resume")?)));
    }
    Ok(BTreeMap::from([("shared", actions)]))
}

fn location(f: &Program) -> Json {
    let [start, end] = f.span();
    json!({"start_byte":start,"end_byte":end,"helpers":f.helpers()})
}

fn check(
    name: &str,
    actions: &[Action<'_>],
    specs: &Module,
    infer: bool,
    entry: &mut Json,
) -> Result<(), String> {
    let mut spec = |kind| {
        let key = format!("{kind}_{name}");
        let routine = specs.get(&key)?;
        entry["specification"][key] = location(routine);
        Some(routine)
    };
    let initial = spec("initial").ok_or("missing initial state")?;
    let invariant = spec("invariant");
    let eventually = spec("eventually");
    if invariant.is_none() && eventually.is_none() && !infer {
        return Err("expected a state property or --infer".into());
    }
    let machine = Machine::build(actions, initial, invariant, eventually)?;
    entry["implementation"] = if actions[0].2.is_none() {
        location(actions[0].1)
    } else {
        json!(actions.iter().map(|(name,start,resume)|json!({"name":name,"start":location(start),"resume":resume.map(location)})).collect::<Vec<_>>())
    };
    let graph = machine.explore()?;
    let mut serialized = json!(&graph);
    if machine.actions[0].resume.is_none() {
        serialized["events"] = json!(
            graph
                .events
                .iter()
                .map(|event| &event.inputs)
                .collect::<Vec<_>>()
        );
        if machine.shape == parity_core::Shape::Scalar {
            serialized["states"] =
                json!(graph.states.iter().map(|s| s.values[0]).collect::<Vec<_>>());
        }
    }
    entry["input_domain"] = json!({"state":"reachable from initializer","shape":machine.shape,"events":serialized["events"]});
    entry["status"] = json!("INCONCLUSIVE");
    let inferred = replay::check(&machine, &graph, infer)?;
    entry["evidence_kind"] = json!("explicit-state-graph-with-node-replay");
    if machine.actions[0].resume.is_some()
        && let Some(trace) = &graph.violation
    {
        entry["schedule"] = json!(trace.events.iter().zip(&trace.states).map(|(&e,&s)|{
            let event=&graph.events[e];
            let phase=if graph.states[s].pending & (1<<event.task)==0 {"start"}else{"resume"};
            json!({"task":machine.actions[event.task].name,"phase":phase,"inputs":event.inputs})
        }).collect::<Vec<_>>());
    }
    entry["graph"] = serialized;
    if let Some(fields) = inferred {
        entry["inferred"] = fields;
    }
    finish(&machine, &graph, infer, entry);
    Ok(())
}

fn finish(machine: &Machine, graph: &StateGraph, infer: bool, entry: &mut Json) {
    let violated = graph.violation.as_ref().map(|t| {
        if t.repeat_from.is_some() {
            "eventually"
        } else {
            "invariant"
        }
    });
    let mut jobs = vec![];
    for (kind, enabled) in [
        ("invariant", machine.invariant.is_some()),
        ("eventually", machine.eventually.is_some()),
        ("reachable_values", infer),
    ] {
        if enabled {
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
}
