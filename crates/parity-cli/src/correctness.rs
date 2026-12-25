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

fn export_status(rows: &[Json]) -> &'static str {
    if rows.iter().any(|r| r["status"] == "MODEL_CHECKED")
        && rows.iter().all(|r| {
            matches!(
                r["status"].as_str(),
                Some("MODEL_CHECKED" | "SOLVER_VERIFIED")
            )
        })
    {
        return "MODEL_CHECKED";
    }
    aggregate(rows, "SOLVER_VERIFIED")
}

struct Request<'a> {
    specs: Option<Routines>,
    baseline: Option<Routines>,
    flags: CompareOptions<'a>,
    finite: bool,
    nullable: Option<&'a str>,
}

#[derive(Default)]
struct Settings<'a> {
    spec: Option<&'a String>,
    finite: bool,
    nullable: Option<&'a str>,
    rest: Vec<String>,
}

fn flags(args: &[String], refine: bool) -> Result<Settings<'_>, String> {
    let mut settings = Settings::default();
    let mut iter = args.iter();
    while let Some(flag) = iter.next() {
        let mut value = || {
            iter.next()
                .filter(|s| !s.starts_with("--"))
                .ok_or_else(|| format!("missing value for {flag}"))
        };
        match flag.as_str() {
            "--spec" if settings.spec.is_none() => settings.spec = Some(value()?),
            "--finite" if !settings.finite && !refine => settings.finite = true,
            "--nullable-field" if !refine && settings.nullable.is_none() => {
                settings.nullable = Some(value()?);
            }
            "--format" | "--domain" => {
                settings.rest.push(flag.clone());
                settings.rest.push(value()?.clone());
            }
            "--assume-math-max" | "--assume-numeric-intrinsics" | "--assume-stable-math" => {
                settings.rest.push(flag.clone());
            }
            _ => return Err(format!("unsupported or duplicate correctness flag {flag}")),
        }
    }
    if refine && settings.spec.is_none() {
        return Err("expected --spec requirements.ts".into());
    }
    Ok(settings)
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
    if args[0] == "model" {
        return model::run(&args[1..], report);
    }
    let position = 1 + usize::from(refine);
    let path = args
        .get(position)
        .filter(|s| !s.starts_with("--"))
        .ok_or("expected implementation path")?;
    let Settings {
        spec,
        finite,
        nullable,
        rest,
    } = flags(&args[position + 1..], refine)?;
    let flags = parse_flags(&rest, report)?;
    if let Some(field) = nullable {
        report["nullable_field"] = json!(field);
        report["domain_source"] = json!("nullable-field");
    }
    let assumptions = report["assumptions"].as_array_mut().expect("array");
    assumptions.push(json!("Implementation, baseline, helper and specification bindings are initialized and retain their declarations"));
    if let Some(field) = nullable {
        if flags.domains.is_some() {
            return Err("nullable receiver has its own fixed domain".into());
        }
        assumptions.push(json!(format!("One input: null, undefined or an ordinary object with an own immutable data field {field}. No getters or proxies.")));
        assumptions.push(json!(format!("Field values: {MODELED_INPUTS}")));
    } else if flags
        .domains
        .as_ref()
        .is_none_or(|d| d.contains(&Domain::Modeled))
    {
        assumptions.push(json!(MODELED_INPUTS));
    }
    report["policy"] = json!({"finite_number_required":finite,"requires_exact_true":true,"postcondition_exact_true":true,"preserve_outside_precondition":refine});
    let functions = if let Some(field) = nullable {
        let source = read_source(path, report)?;
        report["sources"]["implementation"] =
            json!({"path":path,"language":language(path)?,"sha256":sha256(source.as_bytes())});
        parity_core::contracts::lower_nullable(&source, language(path)?, flags.intrinsics, field)?
    } else {
        load(path, "implementation", flags.intrinsics, report)?
    };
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
            let valid = matches!(kind, "requires" | "ensures");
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
        nullable,
    };
    request.assess_exports(&functions, report, None);
    Ok(())
}

impl Request<'_> {
    fn assess_exports(
        &self,
        functions: &Routines,
        report: &mut Json,
        data: Option<&std::collections::BTreeMap<String, u32>>,
    ) {
        let mut entries = Vec::new();
        for name in functions.keys() {
            let start = Instant::now();
            if let Some(&slot) = data.and_then(|d| d.get(name)) {
                entries.push(Self::data_entry(name, slot));
                continue;
            }
            let mut entry = json!({"name":name,"status":"UNSUPPORTED","obligations":[]});
            if let Err(e) = self.check(name, functions, &mut entry) {
                entry["diagnostic"] = json!(e);
            }
            entry["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
            entries.push(entry);
        }

        Self::finish_exports(entries, report);
    }

    fn data_entry(name: &str, slot: u32) -> Json {
        json!({"name":name,"status":"MODEL_CHECKED","initialized_data":slot,"obligations":[]})
    }

    fn finish_exports(entries: Vec<Json>, report: &mut Json) {
        let count = |s: &str| entries.iter().filter(|row| row["status"] == s).count();
        let verified = count("SOLVER_VERIFIED") + count("MODEL_CHECKED");
        let failed = count("VIOLATED");
        report["coverage"] = json!({"total":entries.len(),"verified":verified,"violated":failed,"unresolved":entries.len()-verified-failed});
        report["status"] = json!(export_status(&entries));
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
        let requires = spec("requires")?;
        let ensures = spec("ensures")?;
        if self.specs.is_some() && ensures.is_none() {
            return Err(format!("missing ensures_{name}"));
        }
        if self.nullable.is_some()
            && (requires.is_some() || ensures.is_some_and(|p| p.value().arity() != 1))
        {
            return Err("nullable checks support result-only postconditions".into());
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
        if let Some(field) = self.nullable {
            entry["input_domain"] = json!([{"nullable_own_field":field,"value":Domain::Modeled}]);
        }
        let mut reports = vec![];
        for job in jobs {
            let mut result = assess(&job, implementation, baseline, &domains);
            if let Some(field) = self.nullable {
                let mut distinct = std::collections::BTreeSet::new();
                result["counterexamples"]
                    .as_array_mut()
                    .expect("examples")
                    .retain_mut(|case| {
                        let tag = &case["inputs"][0];
                        let input = if matches!(tag["kind"].as_str(), Some("null" | "undefined")) {
                            tag.clone()
                        } else {
                            json!({"kind":"record","fields":{(field):case["inputs"][1]}})
                        };
                        case["inputs"] = json!([input]);
                        if case["implementation"]["kind"] == "throw" {
                            case["implementation"] =
                                json!({"kind":"throw","error":"TypeError","field":field});
                        }
                        distinct.insert(case["inputs"].to_string())
                    });
            }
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
