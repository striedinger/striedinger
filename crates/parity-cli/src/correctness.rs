use super::{
    CompareOptions, Domain, Intrinsics, Json, MODELED_INPUTS, Value, evaluate, json, language,
    obligation, parse_flags, read_source, sha256, verify,
};
use parity_core::contracts::{Goal, Obligation, Routine, Routines, lower_exports};
use std::time::Instant;

mod model;
mod project;

fn load(
    path: &str,
    role: &str,
    intrinsics: Intrinsics,
    report: &mut Json,
) -> Result<Routines, String> {
    let source = read_source(path, report)?;
    let grammar = language(path)?;
    report["sources"][role] =
        json!({"path":path,"language":grammar,"sha256":sha256(source.as_bytes())});
    lower_exports(&source, grammar, intrinsics).map_err(|e| format!("{role}: {e}"))
}

fn declaration(routine: &Routine) -> Json {
    let f = routine.declaration();
    json!({"start_byte":f.start,"end_byte":f.end,"helpers":f.helpers})
}

fn lookup<'a>(functions: &'a Routines, name: &str) -> Result<&'a Routine, String> {
    functions
        .get(name)
        .ok_or_else(|| format!("missing export {name}"))?
        .as_ref()
        .map_err(|e| format!("{name}: {e}"))
}

fn aggregate(rows: &[Json], success: &'static str) -> &'static str {
    for status in ["VIOLATED", "TIMEOUT", "INCONCLUSIVE", "UNSUPPORTED"] {
        if rows.iter().any(|row| row["status"] == status) {
            return status;
        }
    }
    if rows.iter().any(|row| row["status"] == success)
        && rows
            .iter()
            .all(|row| row["status"] == success || row["status"] == "WITNESSED")
    {
        success
    } else {
        "INCONCLUSIVE"
    }
}

struct Request<'a> {
    specs: Option<Routines>,
    baseline: Option<Routines>,
    flags: CompareOptions<'a>,
    finite: bool,
    model: bool,
}

fn flags(
    args: &[String],
    model: bool,
    refine: bool,
) -> Result<(Option<&String>, bool, Vec<String>), String> {
    let mut spec = None;
    let mut finite = false;
    let mut actions = false;
    let mut rest = vec![];
    let mut iter = args.iter();
    while let Some(flag) = iter.next() {
        match flag.as_str() {
            "--spec" if spec.is_none() => {
                spec = Some(
                    iter.next()
                        .filter(|s| !s.starts_with("--"))
                        .ok_or("expected spec path")?,
                );
            }
            "--finite" if !finite && !model && !refine => finite = true,
            "--boolean-actions" if model && !actions => actions = true,
            "--domain" if model => {
                return Err("model takes the event domain from --boolean-actions".into());
            }
            "--format" | "--domain" => {
                rest.push(flag.clone());
                rest.push(iter.next().ok_or("missing option value")?.clone());
            }
            "--assume-math-max" | "--assume-numeric-intrinsics" | "--assume-stable-math" => {
                rest.push(flag.clone());
            }
            _ => return Err(format!("unsupported or duplicate correctness flag {flag}")),
        }
    }
    if (model || refine) && spec.is_none() {
        return Err("expected --spec requirements.ts".into());
    }
    if model && !actions {
        return Err("model requires --boolean-actions to establish the event domain".into());
    }
    Ok((spec, finite, rest))
}

pub(super) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    report["schema_version"] = json!("parity.correctness.v1");
    report["mode"] = json!(args[0]);
    report["tool_versions"] = json!({"parity":env!("CARGO_PKG_VERSION"),"node":super::version("node",&["--version"]),"z3":super::version("z3",&["--version"])});
    for field in ["input_domain", "obligations", "counterexamples"] {
        report.as_object_mut().expect("report").remove(field);
    }
    report["scope"] = json!(
        "Exact-arity calls to isolated export declarations. Excludes module initialization, arbitrary effects, live binding changes and callers."
    );
    report
        .as_object_mut()
        .expect("report")
        .remove("observable_equivalence");
    report["status"] = json!("UNSUPPORTED");
    if args[0] == "verify" && args.get(1).is_some_and(|a| a == "--root") {
        return project::run(&args[2..], report);
    }
    let refine = args[0] == "refine";
    let model = args[0] == "model";
    let position = 1 + usize::from(refine);
    let path = args
        .get(position)
        .filter(|s| !s.starts_with("--"))
        .ok_or("expected implementation path")?;
    let (spec, finite, rest) = flags(&args[position + 1..], model, refine)?;
    let flags = parse_flags(&rest, report)?;
    let assumptions = report["assumptions"].as_array_mut().expect("array");
    assumptions.push(json!("Implementation, baseline, helper and specification bindings are initialized and retain their declarations"));
    if model {
        assumptions.push(json!("Each transition consumes one tuple of Boolean event values. Every infinite sequence of such events is possible, without fairness."));
        report["scope"] = json!(
            "Pure scalar reducer from the specified initial state. Every reachable state and every infinite sequence of Boolean events. No scheduling or host effects."
        );
        report["trusted_computing_base"]
            .as_array_mut()
            .expect("array")
            .push(json!(
                "Parity reachable state enumeration and temporal fixed point"
            ));
        report["resource_budget"]["states"] = json!(parity_core::contracts::MAX_STATES);
    } else if flags
        .domains
        .as_ref()
        .is_none_or(|d| d.contains(&Domain::Modeled))
    {
        assumptions.push(json!(MODELED_INPUTS));
    }
    report["policy"] = json!({"finite_number_required":finite,"requires_exact_true":true,"postcondition_exact_true":true,"preserve_outside_precondition":refine});
    let functions = load(path, "implementation", flags.intrinsics, report)?;
    let baseline = refine
        .then(|| load(&args[1], "baseline", flags.intrinsics, report))
        .transpose()?;
    if baseline
        .as_ref()
        .is_some_and(|b| b.keys().ne(functions.keys()))
    {
        return Err("refinement requires identical runtime export sets".into());
    }
    let specs = spec
        .map(|p| load(p, "specification", flags.intrinsics, report))
        .transpose()?;
    if let Some(specs) = &specs {
        for name in specs.keys() {
            let (kind, target) = name
                .split_once('_')
                .ok_or_else(|| format!("unknown specification {name}"))?;
            let valid = if model {
                matches!(kind, "initial" | "invariant" | "eventually")
            } else {
                matches!(kind, "requires" | "ensures")
            };
            if !valid || !functions.contains_key(target) {
                return Err(format!("unmatched specification {name}"));
            }
        }
    }
    let request = Request {
        specs,
        baseline,
        flags,
        finite,
        model,
    };
    request.assess_exports(&functions, report);
    Ok(())
}

impl Request<'_> {
    fn assess_exports(&self, functions: &Routines, report: &mut Json) {
        let mut entries = Vec::new();
        for name in functions.keys() {
            let start = Instant::now();
            let mut entry = json!({"name":name,"status":"UNSUPPORTED","obligations":[]});
            if let Err(e) = self.check(name, functions, &mut entry) {
                entry["diagnostic"] = json!(e);
            }
            entry["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
            entries.push(entry);
        }
        let success = if self.model {
            "MODEL_CHECKED"
        } else {
            "SOLVER_VERIFIED"
        };
        let count = |s: &str| entries.iter().filter(|row| row["status"] == s).count();
        let verified = count(success);
        let failed = count("VIOLATED");
        report["coverage"] = json!({"total":entries.len(),"verified":verified,"violated":failed,"unresolved":entries.len()-verified-failed});
        report["status"] = json!(aggregate(&entries, success));
        report["entries"] = Json::Array(entries);
    }

    fn check(&self, name: &str, functions: &Routines, entry: &mut Json) -> Result<(), String> {
        let implementation = lookup(functions, name)?;
        entry["implementation"] = declaration(implementation);
        let baseline = self
            .baseline
            .as_ref()
            .map(|b| lookup(b, name))
            .transpose()?;
        if let Some(old) = baseline {
            entry["baseline"] = declaration(old);
        }
        let mut spec = |kind: &str| -> Result<Option<&Routine>, String> {
            let key = format!("{kind}_{name}");
            let Some(specs) = self.specs.as_ref().filter(|s| s.contains_key(&key)) else {
                return Ok(None);
            };
            let routine = lookup(specs, &key)?;
            entry["specification"][&key] = declaration(routine);
            Ok(Some(routine))
        };
        if self.model {
            return model::check(
                implementation,
                spec("initial")?.ok_or("missing initial state")?,
                spec("invariant")?,
                spec("eventually")?,
                entry,
            );
        }
        let requires = spec("requires")?;
        let ensures = spec("ensures")?;
        if self.specs.is_some() && ensures.is_none() {
            return Err(format!("missing ensures_{name}"));
        }
        let jobs = implementation.obligations(requires, ensures, self.finite, baseline)?;
        let domains = self
            .flags
            .domains
            .clone()
            .unwrap_or_else(|| vec![Domain::Modeled; implementation.value().arity()]);
        entry["input_domain"] = json!(domains);
        if domains.len() != implementation.value().arity() {
            return Err("explicit domain must match each export's arity".into());
        }
        let mut reports = vec![];
        for job in jobs {
            let result = assess(&job, implementation, baseline, &domains);
            let proceed = match job.kind {
                Goal::BooleanPrecondition => result["status"] == "SOLVER_VERIFIED",
                Goal::PreconditionWitness => result["status"] == "WITNESSED",
                _ => true,
            };
            reports.push(result);
            if !proceed {
                break;
            }
        }
        entry["status"] = json!(aggregate(&reports, "SOLVER_VERIFIED"));
        entry["obligations"] = json!(reports);
        Ok(())
    }
}

fn completion(f: &Routine, inputs: &[Value]) -> Result<Json, String> {
    let normal = f
        .normal()
        .map(|test| evaluate(test, inputs))
        .transpose()?
        .unwrap_or(Value::Boolean(true));
    let kind = if normal == Value::Boolean(true) {
        "return"
    } else {
        "throw"
    };
    Ok(json!({"kind":kind,"value":evaluate(f.value(),inputs)?}))
}

fn assess(
    job: &Obligation,
    implementation: &Routine,
    baseline: Option<&Routine>,
    domains: &[Domain],
) -> Json {
    let mut row = json!({"kind":job.kind,"status":"INCONCLUSIVE","counterexamples":[]});
    let start = Instant::now();
    let mut check = || -> Result<(), String> {
        let query = obligation(&job.observed, &job.expected, domains, 5000)?;
        row["query_sha256"] = json!(sha256(query.as_bytes()));
        verify(
            &mut row,
            [&job.observed, &job.expected],
            None,
            domains,
            &query,
        )?;
        let exists = job.kind == Goal::PreconditionWitness;
        if row["status"] == "NOT_EQUIVALENT" {
            if job.kind == Goal::BooleanPrecondition {
                row["status"] = json!("UNSUPPORTED");
                row["diagnostic"] = json!("precondition must always return a boolean");
                return Ok(());
            }
            row["status"] = json!("INCONCLUSIVE");
            let mut examples = vec![];
            for case in row["counterexamples"].as_array().ok_or("missing replay")? {
                let inputs: Vec<Value> =
                    serde_json::from_value(case["inputs"].clone()).map_err(|e| e.to_string())?;
                let mut example = json!({"inputs":inputs,"origin":case["origin"],"observed":case["original"],"expected":case["candidate"],"replay":"Node confirmed the two obligation expressions on lowered IR"});
                if !exists {
                    example["implementation"] = completion(implementation, &inputs)?;
                    if let Some(old) = baseline {
                        example["baseline"] = completion(old, &inputs)?;
                    }
                }
                examples.push(example);
            }
            if exists {
                row["witness"] = json!(examples[0]["inputs"]);
                row["counterexamples"] = json!([]);
                row["status"] = json!("WITNESSED");
            } else {
                row["counterexamples"] = json!(examples);
                row["status"] = json!("VIOLATED");
            }
        } else if exists && row["status"] == "SOLVER_VERIFIED" {
            row["status"] = json!("INCONCLUSIVE");
            row["diagnostic"] = json!("empty precondition in the selected domain");
        }
        Ok(())
    };
    if let Err(e) = check() {
        row["diagnostic"] = json!(e);
    }
    row["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    row
}
