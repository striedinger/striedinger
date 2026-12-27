use parity_core::{
    BinaryOp, Comparison, Domain, ECMA262_REVISION, Expr, Function, Intrinsics, Language, Layout,
    Lowered, SYNTAX_BUDGET, Shape, UnaryOp, Value, counterexamples, evaluate, lower_comparison,
    obligation, sha256,
};
use serde_json::{Value as Json, json};
use std::{
    env, fs,
    io::{Read, Write},
    process::{Command, Stdio},
    time::Instant,
};

mod app;
mod build;
mod correctness;
mod jsx;
mod modules;
mod proof;
mod records;
mod response;

const MODELED_INPUTS: &str = "Each modeled input ranges independently over all binary64 numbers, both booleans, null and undefined. Strings, BigInts, symbols, functions and objects are excluded.";

fn main() {
    let start = Instant::now();
    let args: Vec<_> = env::args().skip(1).collect();
    let mut result = json!({
        "schema_version":"parity.result.v2", "semantic_model":"primitive-js-v2",
        "specification":{"name":"ECMA-262","revision":ECMA262_REVISION,"url":"https://tc39.es/ecma262/"},
        "status":"INCONCLUSIVE", "source_mode":"strict module", "input_domain":[], "assumptions":[],
        "observable_equivalence":"Object.is return values; NaN payloads unobservable",
        "scope":"isolated pure terminating function; exact arity; conditional on reported runtime domain",
        "unsupported_behavior":[], "proof_artifacts":[], "counterexamples":[],
        "trusted_computing_base":["Oxc 0.161.0 parser and semantic syntax checker", "Parity lowering, interpreter and SMT encoder", "Rust binary64 operations", "Z3 for SOLVER_VERIFIED", "Node.js for replay"],
        "limitations":["ToInt32 is overapproximated in SMT; SAT requires concrete validation", "Lean bitvector theorem does not certify source lowering"],
        "tool_versions":{"parity":env!("CARGO_PKG_VERSION"),"z3":"not_used","node":"not_used"},
        "resource_budget":{"source_bytes":65536,"syntax_units":SYNTAX_BUDGET,"replay_process_seconds":2,"replay_heap_mb":64,"tool_version_process_seconds":2,"parameters":4,"expanded_ir_nodes":4096,"expanded_ir_depth":128,"retained_local_ir_nodes":16_384,"solver_ms":5000,"solver_memory_mb":512,"solver_rlimit":10_000_000},
        "obligations":[]
    });
    if let Err(e) = run(&args, &mut result) {
        result["diagnostic"] = json!(e);
    }
    result["duration_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    println!(
        "{}",
        serde_json::to_string_pretty(&result).expect("JSON result")
    );
    let success = matches!(
        result["status"].as_str(),
        Some("PROVEN_EQUIVALENT" | "SOLVER_VERIFIED" | "MODEL_CHECKED")
    );
    std::process::exit(if success {
        0
    } else if matches!(
        result["status"].as_str(),
        Some("NOT_EQUIVALENT" | "VIOLATED")
    ) {
        1
    } else {
        2
    });
}
fn version(tool: &str, args: &[&str]) -> String {
    Command::new("timeout")
        .args(["2", tool])
        .args(args)
        .output()
        .map_or_else(
            |_| "unavailable".into(),
            |output| {
                if output.status.success() {
                    String::from_utf8_lossy(&output.stdout).trim().to_string()
                } else {
                    "unavailable".into()
                }
            },
        )
}

fn language(path: &str) -> Result<Language, String> {
    let path = path.strip_suffix(".fixture").unwrap_or(path);
    if path.ends_with(".d.ts") || path.ends_with(".d.mts") {
        return Err("declaration files are not executable modules".into());
    }
    match std::path::Path::new(path)
        .extension()
        .and_then(std::ffi::OsStr::to_str)
    {
        Some("js" | "mjs") => Ok(Language::JavaScript),
        Some("ts" | "mts") => Ok(Language::TypeScript),
        _ => Err("expected a .js, .mjs, .ts or .mts module".into()),
    }
}

fn run(args: &[String], r: &mut Json) -> Result<(), String> {
    if matches!(
        args.first().map(String::as_str),
        Some("verify" | "refine" | "model")
    ) {
        return correctness::run(args, r);
    }
    if args.first().is_some_and(|s| s == "prove-stderr") {
        return proof::stderr::run(&args[1..], r);
    }
    if let Some(command @ ("prove-choices" | "prove-forms")) = args.first().map(String::as_str) {
        return proof::choice::run(&args[1..], r, command == "prove-forms");
    }
    if args.first().is_some_and(|s| s == "prove-props") {
        return proof::prop_links::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "prove-loaders") {
        return proof::loaders::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "prove-scripts") {
        return proof::scripts::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "prove-registrations") {
        return proof::registrations::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "prove-controls") {
        return proof::controls::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "prove-interactions") {
        return proof::interactions::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "prove-pages") {
        return proof::pages::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "prove-hosts") {
        return proof::hosts::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "emission") {
        return app::emission::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "changes") {
        return app::changes::run(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "jsx") {
        r["status"] = json!("UNSUPPORTED");
        if args.len() != 3 {
            return Err("expected parity jsx original.tsx candidate.tsx".into());
        }
        let sources = [read_source(&args[1], r)?, read_source(&args[2], r)?];
        *r = jsx::compare(
            [&args[1], &args[2]],
            sources.each_ref().map(String::as_str),
            &mut 32,
            Instant::now(),
        )?;
        return Ok(());
    }
    if args.first().is_some_and(|s| s == "verify-batch") {
        return proof::verify_batch(&args[1..], r);
    }
    if args.first().is_some_and(|s| s == "verify-proof") {
        return proof::verify(args, r);
    }
    if args.first().is_some_and(|s| s == "check" || s == "project")
        && args.get(1).is_some_and(|s| s == "--against")
    {
        return app::against(args, r);
    }
    if args.len() < 3 || !matches!(args[0].as_str(), "compare" | "check" | "app" | "project") {
        return Err("usage: parity verify (file.ts [--nullable-field key] | --root DIR [--compiler [--packages DIR] | --application [--packages DIR] [--dependency DIR]... [--esm-interface DIR SUBPATH]... [--package-snapshot DIR] [--react-runtime DIR] [--react-events] [--standard-globals] [--standard-collections] [--browser-globals [--bundler-urls]] [--node-builtins] [--closed-jsx] [--closed-collections] [--immutable-data] [--closed-calls] [--framework-startup [--deferred-loaders]] [--require-initialization] [--assume-parameters FILE [--plan-input-guards]] [--plan-state-guards [--state-hints FILE] [--guard-destructuring]] [--emit-lean PATH | --check-lean PATH] [--state-trace FILE] [--boolean-reducer SOURCE SPEC]...]) [--spec spec.ts] [--finite]; parity verify --root DIR --boundaries [--packages DIR]; parity refine old.ts new.ts --spec spec.ts; parity model reducer.ts --spec spec.ts --boolean-actions [--tasks] [--infer] [--emit-lean fresh.lean | --check-lean existing.lean]; parity prove-stderr (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-forms (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-choices (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-props [--require-arguments|--require-entry|--require-initialization|--require-linked-calls|--require-flow] (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-loaders (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-scripts (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-registrations (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-controls (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-interactions (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-pages (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity prove-hosts (--emit-lean fresh.lean | --check-lean existing.lean) (before after | --against REV [--candidate REV] [--root path]); parity emission --application [--bundler-urls] [--bundler-json] [--assume-promise-intrinsics] [--artifacts OLD NEW [--build-inputs SHA256 [--signature KEY_HEX SIG_HEX]]] (before after | --against REV [--candidate REV] [--root path]); parity emission [--runtime [--routes] [--assume-regexp-intrinsics] [--assume-string-intrinsics[=unicode-17]] [--assume-global-undefined] [--assume-data-props] [--assume-array-intrinsics] [--assume-local-esm]] (before after | --against REV [--candidate REV] [--root path]); parity changes (before after | --against REV [--candidate REV] [--root path]); parity jsx original.tsx candidate.tsx; parity project (original-dir candidate-dir | --against REV [--candidate REV] [--root path]) [assumptions]; parity app original-dir candidate-dir [assumptions]; parity check --against REV [--candidate REV] [--root path] [assumptions]; parity check source-dir emitted-dir [assumptions]; parity compare original.ts candidate.ts [--domain number,number] [--function name] [--assume-immutable-records] [--assume-math-max | --assume-numeric-intrinsics | --assume-stable-math] [--emit-smt path] [--proof certificate.json]; parity verify-proof model.json (--choice | --panel | --resource) [--emit-lean fresh.lean]; parity verify-proof <certificate.json|Bitwise.lean|JsxGuard.lean|StrictSwap.lean|BatchEntry.lean|BatchEffects.lean|DataProps.lean|ArrayCallbacks.lean|ArrayForward.lean|JsxOrder.lean|JsxPaths.lean|UnicodeScan.lean|UnicodeMatches.lean|UnicodeRuns.lean|AsciiLetters.lean|RoleQueries.lean|SubtreeQueries.lean|ListQueries.lean|ListVisits.lean|Discard.lean|SearchParam.lean|QueryLoader.lean|Callback.lean|Join.lean|RangeWrite.lean> [--original source.ts --candidate source.ts] [--emit-lean fresh.lean]; parity verify-batch [--bind-sources] [--emit-lean fresh.lean] cert.json ...".into());
    }
    let options = options(args, r)?;
    if args[0] == "app" || args[0] == "project" {
        return app::directories([&args[1], &args[2]], &options, args[0] == "project", r);
    }
    if args[0] == "check" {
        return build::check([&args[1], &args[2]], &options, r);
    }
    compare_files([&args[1], &args[2]], &options, r, None)
}

fn compare_files(
    paths: [&str; 2],
    options: &CompareOptions<'_>,
    r: &mut Json,
    build_budget: Option<&mut usize>,
) -> Result<(), String> {
    let [original, candidate] =
        paths.map(|path| language(path).inspect_err(|_| r["status"] = json!("UNSUPPORTED")));
    let languages = [original?, candidate?];
    r["source_languages"] = json!(languages);
    let parse_start = Instant::now();
    r["sources"] = json!(paths);
    let sources = [read_source(paths[0], r)?, read_source(paths[1], r)?];
    let sources = sources.each_ref().map(String::as_str);
    let comparison = lower_comparison(
        sources,
        languages,
        options.name,
        options.intrinsics,
        options.records,
    )
    .inspect_err(|e| {
        r["status"] = json!("UNSUPPORTED");
        r["unsupported_behavior"] = json!([{"diagnostic":e}]);
    })?;
    r["parsing_lowering_ms"] = json!(parse_start.elapsed().as_secs_f64() * 1000.0);
    if let Some(budget) = build_budget {
        let Comparison::Exports(entries) = &comparison else {
            r["status"] = json!("UNSUPPORTED");
            return Err("build checks require exported declarations".into());
        };
        let observations = entries
            .values()
            .flatten()
            .map(|e| e.components.len())
            .sum::<usize>();
        if observations > *budget {
            r["status"] = json!("UNSUPPORTED");
            return Err("build exceeds 128 observations".into());
        }
        *budget -= observations;
    }
    if let Comparison::Single(entry) = &comparison
        && entry.shape == Shape::Scalar
    {
        describe(r, &entry.components[0], &sources);
        let domains = verify_domain(
            r,
            &entry.components[0],
            entry.layout.as_ref(),
            options.domains.clone(),
        );
        let query = prepare(r, &entry.components[0], &domains, options.emit)?;
        if let Some(path) = options.proof_path {
            return proof::create(sources[0], sources[1], languages, &domains, path, r);
        }
        return verify(
            r,
            entry.components[0].each_ref().map(|f| &f.function),
            entry.layout.as_ref(),
            &domains,
            &query,
        );
    }
    modules::compare(r, &sources, comparison, options)
}

fn verify_domain(
    r: &mut Json,
    functions: &[Lowered; 2],
    layout: Option<&Layout>,
    domains: Option<Vec<Domain>>,
) -> Vec<Domain> {
    let [a, b] = functions.each_ref().map(|f| &f.function);
    r["structural_identity"] = json!(a == b);
    let domains = if let Some(layout) = layout {
        records::describe(r, layout)
    } else {
        let domains = domains.unwrap_or_else(|| vec![Domain::Modeled; a.arity()]);
        r["input_domain"] = json!(domains);
        domains
    };
    if layout.is_none() && domains.contains(&Domain::Modeled) {
        r["assumptions"]
            .as_array_mut()
            .expect("assumptions array")
            .push(json!(MODELED_INPUTS));
    }
    domains
}

fn prepare(
    r: &mut Json,
    functions: &[Lowered; 2],
    domains: &[Domain],
    emit: Option<&String>,
) -> Result<String, String> {
    let [a, b] = functions.each_ref().map(|f| &f.function);
    let query =
        obligation(a, b, domains, 5000).inspect_err(|_| r["status"] = json!("UNSUPPORTED"))?;
    if let Some(path) = emit {
        write_new(path, query.as_bytes())?;
        r["obligations"] = json!([{"smt_lib":path}]);
    }
    Ok(query)
}

fn verify(
    r: &mut Json,
    [a, b]: [&Function; 2],
    layout: Option<&Layout>,
    domains: &[Domain],
    query: &str,
) -> Result<(), String> {
    if a != b {
        let mut witnesses = counterexamples(a, b, domains)?;
        if !witnesses.is_empty() {
            if layout.is_some_and(|l| !l.predicates().is_empty()) {
                let example: Vec<_> = domains
                    .iter()
                    .map(|domain| match domain {
                        Domain::Boolean => Value::Boolean(true),
                        _ => Value::Number(10.0_f64.to_bits()),
                    })
                    .collect();
                if let (Ok(left), Ok(right)) = (evaluate(a, &example), evaluate(b, &example))
                    && !left.same_value(right)
                {
                    witnesses.retain(|input| *input != example);
                    witnesses.truncate(7);
                    witnesses.insert(0, example);
                }
            }
            return report_witnesses(r, a, b, &witnesses, "edge-corpus", layout);
        }
    }
    solve(r, a, b, domains, query, layout)
}

fn read_source(path: &str, r: &mut Json) -> Result<String, String> {
    let mut source = String::new();
    fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take(65_537)
        .read_to_string(&mut source)
        .map_err(|e| e.to_string())?;
    if source.len() > 65536 {
        r["status"] = json!("UNSUPPORTED");
        return Err("source exceeds 64 KiB budget".into());
    }
    Ok(source)
}

fn describe(r: &mut Json, functions: &[Lowered; 2], sources: &[&str; 2]) {
    let declarations:Vec<_>=functions.iter().zip(sources).map(|(f,source)|json!({
        "sha256":sha256(source.as_bytes()),"start_byte":f.start,"end_byte":f.end,"helpers":f.helpers
    })).collect();
    r["declarations"] = json!(declarations);
    if functions.iter().any(|f| !f.helpers.is_empty()) {
        r["assumptions"].as_array_mut().expect("array").push(json!("Each listed helper binding is initialized and retains its declared implementation throughout the call"));
        r["resource_budget"]["helper_calls"] = json!(32);
        r["resource_budget"]["helper_depth"] = json!(8);
    }
}

fn solve(
    r: &mut Json,
    a: &Function,
    b: &Function,
    domains: &[Domain],
    query: &str,
    layout: Option<&Layout>,
) -> Result<(), String> {
    r["tool_versions"]["z3"] = json!(version("z3", &["--version"]));
    let solver_start = Instant::now();
    let child = Command::new("timeout")
        .args(["7", "z3", "-in", "-smt2"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("cannot start Z3: {e}"))?;
    let out = feed(child, query)?;
    r["solver_ms"] = json!(solver_start.elapsed().as_secs_f64() * 1000.0);
    if out.status.code() == Some(124) {
        r["status"] = json!("TIMEOUT");
        return Ok(());
    }
    let text = String::from_utf8_lossy(&out.stdout);
    match text.lines().next() {
        Some("unsat")
            if (out.status.success() || (!domains.is_empty() && out.status.code() == Some(1)))
                && out.stderr.is_empty()
                && valid_unsat_response(&text, !domains.is_empty()) =>
        {
            r["status"] = json!("SOLVER_VERIFIED");
            r["evidence_kind"] = json!("z3-unsat");
            r["evidence"] =
                json!("Z3 UNSAT; shared ToInt32 overapproximation; no Lean source proof");
        }
        Some("sat") if out.status.success() && out.stderr.is_empty() => {
            if let Some(inputs) = response::model(&text, domains) {
                let (Ok(left), Ok(right)) = (evaluate(a, &inputs), evaluate(b, &inputs)) else {
                    r["diagnostic"] = json!(
                        "SAT depends on implementation-approximated math. Concrete replay unavailable."
                    );
                    return Ok(());
                };
                if !left.same_value(right) {
                    return report_witnesses(r, a, b, &[inputs], "solver-model", layout);
                }
            }
            r["diagnostic"] = json!(
                "SAT model was spurious or could not be decoded; abstraction requires refinement"
            );
        }
        _ if out.status.code() == Some(124) || text.contains("timeout") => {
            r["status"] = json!("TIMEOUT");
        }
        _ => {
            r["diagnostic"] = json!(format!(
                "solver did not decide: {text} {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }
    }
    Ok(())
}
fn feed(mut child: std::process::Child, input: &str) -> Result<std::process::Output, String> {
    let Some(mut stdin) = child.stdin.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return Err("missing subprocess stdin".into());
    };
    let delivery = stdin.write_all(input.as_bytes());
    drop(stdin);
    let output = child
        .wait_with_output()
        .map_err(|error| error.to_string())?;
    if let Err(error) = delivery
        && output.status.code() != Some(124)
    {
        return Err(format!("subprocess input delivery failed: {error}"));
    }
    Ok(output)
}

fn js(e: &Expr) -> String {
    match e {
        Expr::Literal(Value::Number(b)) => format!("number('{b:016x}')"),
        Expr::Literal(Value::Boolean(b)) => b.to_string(),
        Expr::Literal(Value::Undefined) => "undefined".into(),
        Expr::Literal(Value::String(label)) => {
            serde_json::to_string(label).expect("validated ASCII label")
        }
        Expr::Literal(Value::Null) => "null".into(),
        Expr::Input(i) => format!("p[{i}]"),
        Expr::Unary(UnaryOp::IsNumber, a) => format!("(typeof ({}) === 'number')", js(a)),
        Expr::Unary(UnaryOp::PowerTen, a) => format!("(10 ** ({}))", js(a)),
        Expr::Unary(op, a) => format!("({}({}))", op.as_str(), js(a)),
        Expr::Binary(BinaryOp::Max, a, b) => format!("Math.max({}, {})", js(a), js(b)),
        Expr::Binary(op @ (BinaryOp::Hypot | BinaryOp::SameValue), a, b) => {
            format!("{}({}, {})", op.as_str(), js(a), js(b))
        }
        Expr::Binary(op, a, b) => format!("({} {} {})", js(a), op.as_str(), js(b)),
        Expr::Select(t, a, b) => format!("({} ? {} : {})", js(t), js(a), js(b)),
    }
}
fn report_witnesses(
    r: &mut Json,
    a: &Function,
    b: &Function,
    inputs: &[Vec<Value>],
    origin: &str,
    layout: Option<&Layout>,
) -> Result<(), String> {
    r["tool_versions"]["node"] = json!(version("node", &["--version"]));
    let start = Instant::now();
    let mut cases = Vec::with_capacity(inputs.len());
    let mut reports = Vec::with_capacity(inputs.len());
    for p in inputs {
        let original = evaluate(a, p)?;
        let candidate = evaluate(b, p)?;
        let literal = |v: Value| js(&Expr::Literal(v));
        let (reported, arguments) = if let Some(layout) = layout {
            records::arguments(layout, p)?
        } else {
            (
                json!(p),
                p.iter().copied().map(literal).collect::<Vec<_>>().join(","),
            )
        };
        cases.push(format!(
            "[[{arguments}],{},{}]",
            literal(original),
            literal(candidate)
        ));
        reports.push(json!({"inputs":reported,"original":original,"candidate":candidate,"origin":origin,"replay":"both outputs confirmed with Object.is on Node using validated pure IR; original source never executed"}));
    }
    let project = layout.map_or_else(|| "args".to_owned(), records::projection);
    let script = format!(
        "function number(h) {{const d=new DataView(new ArrayBuffer(8));d.setBigUint64(0,BigInt('0x'+h));return d.getFloat64(0);}} const cases=[{}];process.stdout.write(String(cases.every(([args,a,b])=>{{ const p={project}; return !Object.is(a,b) && Object.is({},a) && Object.is({},b); }})));",
        cases.join(","),
        js(a.result()),
        js(b.result())
    );
    let child = Command::new("timeout")
        .args(["2", "node", "--max-old-space-size=64", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Node replay unavailable: {e}"))?;
    let out = feed(child, &script)?;
    r["replay_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    if out.status.code() == Some(124) {
        r["status"] = json!("TIMEOUT");
        return Err("Node replay exceeded its two-second deadline".into());
    }
    if !out.status.success() || !out.stderr.is_empty() || out.stdout != b"true" {
        return Err("JavaScript replay did not confirm every counterexample".into());
    }
    r["counterexamples"] = json!(reports);
    r["status"] = json!("NOT_EQUIVALENT");
    r["evidence_kind"] = json!("node-witness");
    Ok(())
}

struct CompareOptions<'a> {
    domains: Option<Vec<Domain>>,
    intrinsics: Intrinsics,
    name: Option<&'a str>,
    records: bool,
    emit: Option<&'a String>,
    proof_path: Option<&'a String>,
}
fn options<'a>(args: &'a [String], r: &mut Json) -> Result<CompareOptions<'a>, String> {
    parse_flags(&args[3..], r)
}

fn parse_flags<'a>(args: &'a [String], r: &mut Json) -> Result<CompareOptions<'a>, String> {
    let mut domains = None;
    let mut intrinsics = Intrinsics::None;
    let mut name = None;
    let mut records = false;
    let mut emit = None;
    let mut proof_path = None;
    let mut seen = std::collections::BTreeSet::new();
    let mut i = 0;
    while i < args.len() {
        if !seen.insert(&args[i]) {
            return Err(format!("duplicate option {}", args[i]));
        }
        let path_value = |index: usize| {
            args.get(index)
                .filter(|path| !path.is_empty() && !path.starts_with("--"))
        };
        match args[i].as_str() {
            "--domain" => {
                i += 1;
                let raw = args.get(i).ok_or("missing domain")?;
                domains = Some(if raw.is_empty() {
                    Vec::new()
                } else {
                    raw.split(',')
                        .map(|d| match d {
                            "number-boolean-null-undefined" => Ok(Domain::Modeled),
                            "number" => Ok(Domain::Number),
                            "number-undefined" => Ok(Domain::NumberUndefined),
                            "boolean" => Ok(Domain::Boolean),
                            _ => Err(format!("unknown domain {d}")),
                        })
                        .collect::<Result<Vec<_>, _>>()?
                });
            }
            "--assume-math-max" | "--assume-numeric-intrinsics" | "--assume-stable-math" => {
                if intrinsics != Intrinsics::None {
                    return Err("choose one intrinsic assumption".into());
                }
                intrinsics = if args[i] == "--assume-math-max" {
                    Intrinsics::MathMax
                } else if args[i] == "--assume-stable-math" {
                    Intrinsics::StableMath
                } else {
                    Intrinsics::Numeric
                };
            }
            "--assume-immutable-records" => records = true,
            "--function" => {
                i += 1;
                name = Some(path_value(i).ok_or("missing function name")?.as_str());
            }
            "--proof" => {
                i += 1;
                proof_path = Some(path_value(i).ok_or("missing certificate path")?);
            }
            "--emit-smt" => {
                i += 1;
                emit = Some(path_value(i).ok_or("missing SMT path")?);
            }
            "--format" => {
                i += 1;
                if args.get(i).map(String::as_str) != Some("json") {
                    return Err("only stable JSON output supported".into());
                }
            }
            other => return Err(format!("unknown option {other}")),
        }
        i += 1;
    }
    let options = CompareOptions {
        domains,
        intrinsics,
        name,
        records,
        emit,
        proof_path,
    };
    record_options(&options, r)?;
    Ok(options)
}

fn record_options(options: &CompareOptions<'_>, r: &mut Json) -> Result<(), String> {
    let CompareOptions {
        ref domains,
        intrinsics,
        name,
        records,
        emit,
        proof_path,
    } = *options;
    r["domain_source"] = if let Some(explicit) = &domains {
        r["input_domain"] = json!(explicit);
        json!("explicit")
    } else {
        json!("default")
    };
    if records && (domains.is_some() || proof_path.is_some()) {
        r["status"] = json!("UNSUPPORTED");
        return Err("immutable record comparisons require the full scalar domain and do not support Lean certificates".into());
    }
    if let Some(name) = name {
        r["function"] = json!(name);
        r["scope"] = json!(
            "isolated pure terminating declaration at exact arity under reported runtime assumptions; excludes module initialization, live bindings and export behavior"
        );
        if proof_path.is_some() {
            r["status"] = json!("UNSUPPORTED");
            return Err("Lean certificates cannot bind selected module declarations".into());
        }
    }
    if proof_path.is_some() && intrinsics != Intrinsics::None {
        r["status"] = json!("UNSUPPORTED");
        return Err("Lean certificates do not support ambient intrinsic assumptions".into());
    }
    if emit.is_some() && emit == proof_path {
        return Err("artifact paths must differ".into());
    }
    if matches!(intrinsics, Intrinsics::Numeric | Intrinsics::StableMath) {
        r["assumptions"] = json!([
            "Pristine Math, Math.max, Math.abs, Math.floor, Math.round, Number, Number.NaN, Number.isFinite and Number.isSafeInteger without getters, proxies or modification"
        ]);
        if intrinsics == Intrinsics::StableMath {
            r["limitations"].as_array_mut().expect("limitations").push(json!("stable-math-v1 treats powers of ten and two-argument Math.hypot symbolically. Witnesses requiring concrete results from either operation are skipped."));
            r["assumptions"].as_array_mut().expect("assumptions").push(json!("Pristine Object, Object.is and Math.hypot. Both programs use the same deterministic numeric implementation. Powers with literal base ten and two-argument Math.hypot are shared arbitrary functions of their ordered binary64 arguments, with NaNs indistinguishable."));
        }
    } else if intrinsics == Intrinsics::MathMax {
        r["assumptions"] =
            json!(["Math and Math.max are pristine and unmodified; no getters or proxies"]);
    }
    Ok(())
}

fn write_new(path: &str, bytes: &[u8]) -> Result<(), String> {
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|error| format!("cannot create fresh artifact {path}: {error}"))?
        .write_all(bytes)
        .map_err(|error| error.to_string())
}

fn valid_unsat_response(text: &str, requested_model: bool) -> bool {
    let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let Some(remainder) = normalized.strip_prefix("unsat (:reason-unknown \"\")") else {
        return false;
    };
    let remainder = remainder.trim();
    if !requested_model {
        return remainder.is_empty();
    }
    let Some(message) = remainder
        .strip_prefix("(error \"")
        .and_then(|rest| rest.strip_suffix("\")"))
    else {
        return false;
    };
    let Some(location) = message.strip_suffix("model is not available") else {
        return false;
    };
    let parts: Vec<_> = location.split_whitespace().collect();
    parts.is_empty()
        || matches!(parts.as_slice(),["line",line,"column",column] if line.parse::<u32>().is_ok() && column.strip_suffix(':').is_some_and(|value|value.parse::<u32>().is_ok()))
}
