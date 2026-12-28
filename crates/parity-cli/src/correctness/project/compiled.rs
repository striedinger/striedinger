use super::{Json, Snapshot, identity, json};
use crate::app::emission::compiler;
use parity_core::{
    ApplicationOptions, ApplicationPolicy, CompiledProject, ProjectFile, StartupPolicy,
    check_boundaries,
};
use std::collections::BTreeMap;

pub(super) fn emit(tree: &Snapshot, report: &mut Json) -> Result<Snapshot, String> {
    if tree.files.keys().any(|k| {
        std::path::Path::new(k)
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("cjs") || s.eq_ignore_ascii_case("cts"))
    }) {
        return Err("CommonJS files outside emitted ESM policy".into());
    }
    report["trusted_computing_base"]
        .as_array_mut()
        .expect("array")
        .push(json!(
            "Pinned TypeScript 7.0.2 isolated compiler and libraries, manifest and root resolver"
        ));
    report["assumptions"].as_array_mut().expect("array").push(json!("Only the pinned isolated ESM output is consumed. The root config's explicit bundler paths are authoritative. No additional inherited mappings, plugins, transforms or package remapping. Case-sensitive paths with unique file or index resolution."));
    report["resource_budget"]["compiler_seconds"] = json!(60);
    report["policy"]["resolution"] = json!(
        "emitted ESM, root wildcard aliases, exact TypeScript extensions when enabled and unique .js or index.js fallback"
    );
    report["source_mode"] = json!("compiler output with byte positions in emitted JavaScript");
    let output = compiler::single(tree, report)?;
    report["emitted_snapshot"] = json!({"sha256":identity(&output),"files":output.files.len()});
    report["status"] = json!("UNSUPPORTED");
    Ok(output)
}

pub(super) fn analyze<'a>(
    tree: &'a Snapshot,
    emitted: &'a Snapshot,
    report: &mut Json,
    options: Option<Options>,
    runtime: parity_core::ApplicationLinks<'_>,
    domains: Option<&(String, super::parameters::Domains)>,
) -> Result<CompiledProject<'a>, String> {
    let packages = report.get("packages").is_some();
    if packages {
        report["assumptions"].as_array_mut().expect("array").push(json!("Package directories supplied explicitly. Workspace imports follow self references and workspace:* dependencies through exact or wildcard exports. No implicit path remapping inside a package."));
    }
    let result = inspect(tree, emitted, packages, options, runtime)?;
    if let Some((digest, inputs)) = domains {
        let analysis = inspect(
            tree,
            emitted,
            packages,
            options,
            parity_core::ApplicationLinks {
                parameter_domains: Some(inputs),
                ..runtime
            },
        )?;
        super::parameters::compare(&result, &analysis, report, digest, inputs.len())?;
    }
    report["policy"]["config_sha256"] = json!(tree.files.get("tsconfig.json").map(|f| &f.digest));
    Ok(result)
}

pub(super) fn inspect<'a>(
    tree: &'a Snapshot,
    emitted: &'a Snapshot,
    packages: bool,
    options: Option<Options>,
    runtime: parity_core::ApplicationLinks<'_>,
) -> Result<CompiledProject<'a>, String> {
    let manifests = if packages {
        tree.manifests()?
    } else {
        BTreeMap::new()
    };
    let files = emitted
        .files
        .iter()
        .map(|(key, js)| {
            Ok((
                key.clone(),
                ProjectFile {
                    path: tree.files[key].path.as_str(),
                    text: Some(js.source()?.text),
                },
            ))
        })
        .collect::<Result<_, String>>()?;
    let result = if let Some(host) = options {
        parity_core::check_application_links(
            tree.config()?,
            &files,
            &manifests,
            tree.root_manifest(),
            host.host,
            ApplicationPolicy {
                startup: host.startup,
                closed_collections: host.closed_collections,
                immutable_data: host.immutable_data,
                closed_calls: host.closed_calls,
            },
            runtime,
        )?
    } else {
        check_boundaries(tree.config()?, &files, &manifests)?
    };
    Ok(result)
}

#[derive(Default)]
struct Counts {
    verified: usize,
    violated: usize,
    unresolved: usize,
}
impl Counts {
    fn add(&mut self, status: &str) {
        match status {
            "MODEL_CHECKED" => self.verified += 1,
            "VIOLATED" => self.violated += 1,
            _ => self.unresolved += 1,
        }
    }
    fn json(&self) -> Json {
        json!({"total":self.verified+self.violated+self.unresolved,"verified":self.verified,"violated":self.violated,"unresolved":self.unresolved})
    }
    fn status(&self) -> &'static str {
        if self.violated > 0 {
            "VIOLATED"
        } else if self.unresolved > 0 || self.verified == 0 {
            "UNSUPPORTED"
        } else {
            "MODEL_CHECKED"
        }
    }
}

pub(super) fn boundaries(
    tree: &Snapshot,
    rest: &[String],
    report: &mut Json,
) -> Result<(), String> {
    report["schema_version"] = json!("parity.boundaries.v1");
    report["mode"] = json!("boundaries");
    report["semantic_model"] = json!("emitted-esm-jsx-boundaries-v1");
    report["scope"] = json!(
        "Local ESM requests, direct React automatic factories and parameter patterns for resolved direct calls. Site contracts apply if evaluated to the binding point. No claim of reachability, completion, rendering or application correctness."
    );
    report["policy"] = json!({"external_exports":"unresolved","jsx_runtime":"react/jsx-runtime"});
    report["assumptions"] = json!([
        "Stable initialized ESM declarations, pristine prototypes and array iterators. React automatic jsx/jsxs/Fragment runtime with plain data props, key removed, no defaultProps or injected component inputs."
    ]);
    report["limitations"] = json!([
        "No dynamic dispatch, unlinked callees, framework transforms, type checking, default expression evaluation, application code execution or whole-program proof. Counts measure individual obligations."
    ]);
    report["trusted_computing_base"] = json!([
        "Git snapshot, Oxc 0.161.0 ESM and binding semantics, Parity export search, descriptor and pattern rules"
    ]);
    report["resource_budget"] = json!({"requests":100_000,"calls":250_000,"module_bytes":65536,"destructuring_depth":6,"provider_steps":1_000_000});
    if !rest.is_empty() && rest != ["--format", "json"] {
        return Err("boundary checks accept only --format json".into());
    }
    let emitted = emit(tree, report)?;
    let result = analyze(
        tree,
        &emitted,
        report,
        None,
        parity_core::ApplicationLinks::default(),
        None,
    )?;
    summarize(&result, report);
    Ok(())
}

fn summarize(result: &CompiledProject<'_>, report: &mut Json) {
    summarize_sites(result, report);
    report["project"] = json!(result);
}

pub(super) fn summarize_sites(result: &CompiledProject<'_>, report: &mut Json) {
    let mut totals = Counts::default();
    let mut by_kind = BTreeMap::<&str, Counts>::new();
    let mut reasons = BTreeMap::<&str, usize>::new();
    let mut no_sites = 0;
    let mut calls = 0;
    let mut factories = 0;
    for module in result.modules().values() {
        calls += module.calls;
        factories += module.factories;
        no_sites += usize::from(module.checks.is_empty());
        for check in &module.checks {
            totals.add(check.status);
            by_kind.entry(check.kind).or_default().add(check.status);
            if check.status != "MODEL_CHECKED" {
                *reasons.entry(check.reason).or_default() += 1;
            }
        }
    }
    report["status"] = json!(totals.status());
    report["coverage"] = totals.json();
    report["coverage"]["unit"] = json!("boundary_obligations");
    report["coverage"]["by_kind"] = json!(
        by_kind
            .into_iter()
            .map(|(k, v)| (k, v.json()))
            .collect::<BTreeMap<_, _>>()
    );
    report["inventory"] = json!({"modules":result.modules().len(),"without_obligations":no_sites,"calls":calls,"jsx_factories":factories,"blockers":reasons});
}

#[derive(Clone, Copy)]
pub(super) struct Options {
    host: ApplicationOptions,
    pub(super) bundler_urls: bool,
    pub(super) node_builtins: bool,
    closed_collections: bool,
    immutable_data: bool,
    closed_calls: bool,
    startup: StartupPolicy,
    require_initialization: bool,
}

pub(super) fn options(rest: &mut &[String]) -> Options {
    let mut flag = |name| super::take_flag(rest, name);
    let react_events = flag("--react-events");
    let standard_globals = flag("--standard-globals");
    let standard_collections = flag("--standard-collections");
    let browser_globals = flag("--browser-globals");
    Options {
        bundler_urls: flag("--bundler-urls"),
        node_builtins: flag("--node-builtins"),
        host: ApplicationOptions {
            react_events,
            standard_globals,
            standard_collections,
            browser_globals,
            closed_jsx: flag("--closed-jsx"),
        },
        closed_collections: flag("--closed-collections"),
        immutable_data: flag("--immutable-data"),
        closed_calls: flag("--closed-calls"),
        startup: if flag("--framework-startup") {
            if flag("--deferred-loaders") {
                StartupPolicy::DeferredLoaders
            } else {
                StartupPolicy::InitializedFramework
            }
        } else {
            StartupPolicy::Closed
        },
        require_initialization: flag("--require-initialization"),
    }
}

fn startup_policy(report: &mut Json, startup: StartupPolicy) {
    report["policy"]["framework_startup"] = json!(startup != StartupPolicy::Closed);
    report["policy"]["deferred_loaders"] = json!(startup == StartupPolicy::DeferredLoaders);
    if startup != StartupPolicy::Closed {
        report["assumptions"].as_array_mut().expect("array").push(json!("The enumerated external client interfaces, including the JSX runtime, are already initialized before application startup. They have no back edges into the project. The host supplies the exact listed exports. Compatible required workspace React peers use the same root runtime. The client directive marks an emitted ESM boundary. No server execution, transport or source transformation is modeled."));
    }
    if startup == StartupPolicy::DeferredLoaders {
        report["assumptions"].as_array_mut().expect("array").push(json!("Validated React lazy and Next dynamic registrations return normally and only allocate wrappers during startup. The host defers the loader body and all callbacks, without preloading, reentry or other observable effects during registration."));
    }
}

pub(super) fn configure(
    report: &mut Json,
    options: Option<Options>,
    runtime: parity_core::ApplicationLinks<'_>,
) {
    use super::dependency;
    if let Some(o) = options {
        policy(report, o);
        if !runtime.interfaces.is_empty() {
            dependency::interface_policy(report);
        }
        if !runtime.runtime.dependencies.is_empty() {
            dependency::policy(report);
        }
        if runtime.runtime.react.is_some() {
            dependency::runtime_policy(report);
        }
    }
}

fn policy(report: &mut Json, options: Options) {
    let ApplicationOptions {
        react_events: events,
        standard_globals: globals,
        standard_collections,
        browser_globals,
        closed_jsx,
    } = options.host;
    startup_policy(report, options.startup);
    report["policy"]["bundler_urls"] = json!(options.bundler_urls);
    report["policy"]["node_builtins"] = json!(options.node_builtins);
    if options.bundler_urls {
        report["assumptions"].as_array_mut().expect("array").push(json!("The bundler resolves literal relative new URL requests against import.meta.url to the exact listed source in the same package. URL is the standard unmodified constructor."));
        report["limitations"].as_array_mut().expect("array").push(json!("URL checks cover asset identity only. Worker construction, message payloads and execution remain separate obligations."));
    }
    if options.node_builtins {
        report["assumptions"].as_array_mut().expect("array").push(json!("Modules importing node: bindings run on stock Node.js 26.13.1 with its built-in ESM interfaces and no hooks, polyfills, mocks or remapping. Under framework startup these built-ins are initialized."));
        report["limitations"].as_array_mut().expect("array").push(json!("Built-in export checks cover linking only. No claim about API calls, permissions, side effects or availability in browser bundles."));
    }
    report["policy"]["closed_collections"] = json!(options.closed_collections);
    report["policy"]["immutable_data"] = json!(options.immutable_data);
    report["policy"]["closed_calls"] = json!(options.closed_calls);
    if options.closed_calls {
        report["assumptions"].as_array_mut().expect("array").push(json!("For exported functions traced by application_argument, the emitted ESM graph contains every call. No additional public, framework, host, plugin, reflective or transformed callers. Each recorded import resolves to exactly the indexed implementation."));
    }
    if options.immutable_data {
        report["assumptions"].as_array_mut().expect("array").push(json!("Traced literal records, dense row arrays and their individual rows, key and entry arrays, component lookup tables and derived dictionaries retain their own data and elements across aliases, awaits, callbacks and caches. Standard prototypes, Object.assign, Object.fromEntries, Object.entries, Object.keys, Object.getOwnPropertyNames, Promise.all, iteration and module imports without interception. React cache only reuses the selected producer's results. Traced lazy and indirectly selected components receive exactly the recorded JSX props with no extra consumers or rewriting."));
    }
    if options.closed_collections {
        report["assumptions"].as_array_mut().expect("array").push(json!("All consumers of selected exported arrays are present in the emitted graph. No external mutations, dynamic consumers, module namespace escapes or reflection beyond the indexed uses."));
    }
    report["policy"]["require_initialization"] = json!(options.require_initialization);
    report["policy"]["standard_collections"] = json!(standard_collections);
    report["policy"]["browser_globals"] = json!(browser_globals);
    report["policy"]["closed_jsx"] = json!(closed_jsx);
    report["resource_budget"]["closed_collection_references"] = json!(64);
    report["resource_budget"]["return_statements"] = json!(128);
    report["resource_budget"]["return_exits"] = json!(16);
    report["resource_budget"]["jsx_callers"] = json!(128);
    if closed_jsx {
        report["assumptions"].as_array_mut().expect("array").push(json!("For state input inference and forwarded host props, every invocation of the identified component comes from the enumerated JSX sites (including resolved lazy wrappers only under immutable data). React supplies precisely the recorded props. No external, namespace, dynamic or indirect consumers, prop injection, cloning or modification before spread."));
    }
    if browser_globals {
        report["assumptions"].as_array_mut().expect("array").push(json!("Unshadowed browser globals and selected Window, IntersectionObserver, Performance, TextEncoder, TextDecoder, Crypto.getRandomValues, Blob.prototype.slice (including its receiver check via unmodified Function.prototype.call), AudioContext, OffscreenCanvas and URL operations have their standard Web IDL results. On fulfillment createImageBitmap, navigator.mediaDevices.getUserMedia and getDisplayMedia supply standard ImageBitmap and MediaStream instances without thenable overrides. On fulfillment navigator.mediaDevices.enumerateDevices() supplies a fresh ordinary Web IDL sequence array with no overrides. IntersectionObserver callbacks receive genuine entry sequences with standard isIntersecting getters. No replacement, interception, named property override or Node timer handles."));
    }
    if standard_collections {
        report["assumptions"].as_array_mut().expect("array").push(json!("Recognized arrays retain standard methods, constructors, iteration, prototypes and species, with no inherited indexed properties. Fresh DataViews are non-thenable and retain standard numeric getters and byte metadata. String iteration and the size, length and byte metadata of recognized Maps, Sets, typed arrays and ArrayBuffers use standard built-ins. Private Maps and WeakMaps use standard get, set, has, delete and clear where defined. No own overrides, proxies or exotic result constructors. This holds across callbacks and captured aliases."));
    }
    report["assumptions"].as_array_mut().expect("array").push(json!("The target implements the parsed ECMAScript grammar including accepted RegExp literals. Module evaluation has sufficient implementation resources. Class instance initialization and method bodies are deferred until construction or invocation."));
    report["resource_budget"]["startup_nodes"] = json!(8192);
    report["resource_budget"]["startup_string_bound"] = json!(65536);
    report["resource_budget"]["startup_depth"] = json!(24);
    report["resource_budget"]["startup_calls"] = json!(64);
    report["resource_budget"]["heap_references"] = json!(64);
    report["resource_budget"]["heap_fields"] = json!(64);
    report["policy"]["standard_globals"] = json!(globals);
    if globals {
        report["assumptions"].as_array_mut().expect("array").push(json!("State and initialization analysis assume unshadowed ECMAScript global functions, constructors and their recognized static members and Intl constructors are standard, unmodified and free of interception, including standard array iteration, Map.prototype.set, BigInt conversion of integral literals, the Error constructor, Date.prototype.getTime and Set.prototype.add. Startup assumes standard Math, Object enumeration, FinalizationRegistry, string operations and typed array construction, with no custom protocols, prototype pollution or interception. Fresh intrinsic promises retain standard then, catch, finally, constructor and species without instrumentation or overrides. Function.prototype.call, Uint8Array.prototype.values and Promise.prototype.then are unchanged and enforce their receiver brands. Standard Promise resolution applies throughout suspension and fulfillment, with no inherited then on fresh ordinary records or arrays. No assumption about numeric accuracy beyond the normal result kind."));
    }
    report["resource_budget"]["value_steps"] = json!(256);
    report["resource_budget"]["value_depth"] = json!(24);
    report["resource_budget"]["state_sources"] = json!(64);
    report["limitations"].as_array_mut().expect("array").push(json!("Transition verdicts concern normal writes under the candidate state invariant. A trace contains caller-supplied post-update kinds. Its origin and reachability are unverified. No observation upgrades a static verdict. Array origins establish shallow kinds only. Worker payloads and data from arbitrary external APIs are not validated."));
    report["resource_budget"]["state_rounds"] = json!(3);
    report["resource_budget"]["joint_state_rounds"] = json!(8);
    report["policy"]["react_events"] = json!(events);
    if events {
        report["assumptions"].as_array_mut().expect("array").push(json!("Only React consumes the modeled JSX descriptors and dispatches registered handlers. No props inspection, extraction, cloning, overrides or manual invocation. input, select and textarea receive genuine synchronous HTML events with an unmodified currentTarget and standard Web IDL getters. With browser globals, scroll and media handlers receive genuine host events. Direct host refs receive the genuine element or null. The recognized host tags use their standard DOM interfaces without custom elements or namespace changes."));
    }
    report["resource_budget"]["state_expression_depth"] = json!(10);
    report["resource_budget"]["state_expression_nodes"] = json!(128);
    report["resource_budget"]["collection_rows"] = json!(64);
    report["resource_budget"]["collection_fields"] = json!(16);
    report["resource_budget"]["collection_references"] = json!(16);
    report["resource_budget"]["element_references"] = json!(64);
    report["resource_budget"]["callback_hops"] = json!(8);
    report["resource_budget"]["callback_nodes_per_reference"] = json!(64);
    report["schema_version"] = json!("parity.application-contracts.v1");
    report["mode"] = json!("application");
    report["semantic_model"] = json!("compiled-application-contracts-v61");
    report["scope"] = json!(
        "Conjunction of emitted export contracts (normal return for routines, normal initialization only for non-callable data under framework startup with required initialization and no explicit postconditions), local linking, JSX configuration, loader targets, direct parameter binding and state kind invariants. Each site is checked conditionally on reaching it. Local initialization assumes linked, initialized imports. Static dependency closure is independently reported and gates approval only when requested."
    );
    report["policy"]["framework"] = json!({"root_dependencies":{"react":"19.3.1","react-dom":"19.3.1","next":"16.5.0"},"surface":"selected client React, React DOM and Next navigation exports and default Next dynamic, link, form and image exports","jsx_runtime":"react/jsx-runtime"});
    report["policy"]["state"] = json!(
        "A useState slot or assigned let binding must preserve one outer kind. Only an initially null or undefined slot may also return to its own empty value. At least one payload kind must be established."
    );
    report["assumptions"].as_array_mut().expect("array").extend([
        json!("Exact root dependency pins denote the documented client interfaces. No server condition, mocking, aliases or loader overrides. React automatic runtime with plain data props, key removed, no defaultProps or injected inputs."),
        json!("Standard, unmodified intrinsic prototypes (including Array.prototype.map, find and findIndex), array iterators and promises. Dynamic imports fulfill with non-thenable module namespaces and selected functions have no then or default overrides. Wrappers pass through props."),
        json!("Each modeled hook is a stable independent React state cell with the standard dispatch protocol. All recorded writes and setters may run in any order. Data arguments retain their shape until binding.")
    ]);
    report["limitations"].as_array_mut().expect("array").push(json!("Record and array state checks cover only the outer kind. No general proof of field contents, element types, nonempty state before reads, reachability, rendering, hook ordering, host effects, heap mutations, arbitrary callbacks, progress or unspecified business requirements. No application code executed. Bindings and framework interfaces are conditional on reported assumptions."));
    report["trusted_computing_base"].as_array_mut().expect("array").push(json!("Oxc symbol and export resolution, framework profiles, guarded control flow, primitive fulfillment and closed-input summaries, ESM startup closure, allocation and escape analysis, ECMAScript result-kind rules, transition abstraction, mapped collection provenance, closed history and finite key analysis, dynamic namespace consumers, persistent hook inputs, record replacements, imported table readers, selector and callback summaries, indexed file inputs, match iterators and normal exits, awaited helper, returned record, lazy component and finite dictionary summaries, module-wide escape checks and callback use analysis and coverage aggregation"));
    report["resource_budget"]["forwarding_steps"] = json!(12);
    report["resource_budget"]["provider_and_return_budget"] = json!(1_000_000);
}

pub(super) fn combine(project: &CompiledProject<'_>, report: &mut Json) {
    let exports = report["status"].take();
    let files = report["coverage"].take();
    summarize(project, report);
    let sites = if report["coverage"]["total"] == 0 {
        json!("NOT_APPLICABLE")
    } else {
        report["status"].take()
    };
    let checks = report["coverage"].take();
    report["coverage"] = json!({"files":files,"sites":checks});
    let reducers = report["reducers"].as_array().expect("reducer list");
    let state = if reducers.is_empty() {
        "NOT_APPLICABLE"
    } else {
        super::aggregate(reducers, "MODEL_CHECKED")
    };
    let mut local = Counts::default();
    let mut closure = Counts::default();
    for module in project.modules().values() {
        let (l, c) = module
            .initialization()
            .unwrap_or(("UNSUPPORTED", "UNSUPPORTED"));
        local.add(l);
        closure.add(c);
    }
    report["coverage"]["transitions"] = project.transition_coverage();
    report["coverage"]["initialization"] = json!({"local":local.json(),"closure":closure.json()});
    let mut phases = json!({"exports":exports,"sites":sites,"reducers":state});
    if report["policy"]["require_initialization"] == true {
        phases["initialization"] = json!(closure.status());
    }
    let results = phases.as_object().expect("phases");
    let blocked = ["VIOLATED", "TIMEOUT", "INCONCLUSIVE", "UNSUPPORTED"]
        .into_iter()
        .find(|&s| results.values().any(|r| r == s));
    report["status"] = json!(blocked.unwrap_or_else(|| {
        if (exports == "SOLVER_VERIFIED" || exports == "MODEL_CHECKED")
            && [sites.as_str(), Some(state)]
                .iter()
                .all(|s| matches!(s, Some("MODEL_CHECKED" | "NOT_APPLICABLE")))
        {
            "MODEL_CHECKED"
        } else {
            "INCONCLUSIVE"
        }
    }));
    report["phases"] = phases;
}

pub(super) fn reducers(
    tree: &Snapshot,
    emitted: &Snapshot,
    selected: &BTreeMap<&str, &str>,
    intrinsics: parity_core::Intrinsics,
    report: &mut Json,
) {
    let mut rows = vec![];
    if !selected.is_empty() {
        report["policy"]["boolean_reducers"] = json!(selected);
        report["resource_budget"]["states"] = json!(parity_core::contracts::MAX_STATES);
        report["assumptions"].as_array_mut().expect("array").push(json!("Selected reducer modules run independently from the specified initializer on all infinite Boolean event streams without fairness, alias observations, getters or proxies."));
        report["trusted_computing_base"]
            .as_array_mut()
            .expect("array")
            .push(json!(
                "Reducer lowering, state graph closure, Node replay and temporal fixed point"
            ));
    }
    for (&source, &spec) in selected {
        let mut row = json!({"source":source,"spec":spec,"tool_versions":report["tool_versions"],"status":"UNSUPPORTED"});
        let result = (|| {
            let (key, _) = tree
                .files
                .iter()
                .find(|(_, file)| file.path == source)
                .ok_or("missing reducer source")?;
            let output = emitted.files.get(key).ok_or("missing emitted reducer")?;
            row["emitted"] = json!({"path":key,"sha256":output.digest});
            super::super::model::reducer(output.source()?.text, spec, intrinsics, &mut row)
        })();
        if let Err(e) = result {
            row["diagnostic"] = json!(e);
        }
        rows.push(row);
    }
    report["reducers"] = Json::Array(rows);
}

pub(super) fn transitions(
    project: &CompiledProject<'_>,
    trace: Option<&str>,
    report: &mut Json,
) -> Result<(), String> {
    let binding = super::certificate::binding(report)?;
    report["state_binding"] = json!(binding);
    if let Some(path) = trace {
        let original = report["status"].take();
        report["status"] = if original == "VIOLATED" {
            json!("VIOLATED")
        } else {
            json!("INCONCLUSIVE")
        };
        let text = crate::proof::read_bounded(path, 8 * 1024 * 1024)?;
        let outcome = project.check_state_trace(&text, &binding)?;
        let passed = outcome["status"] == "TESTED_ONLY";
        report["state_trace"] = outcome;
        if !passed {
            return Err("state observations failed the supplied transition contract or conflict with the static model".into());
        }
        report["status"] = original;
    }
    Ok(())
}

pub(super) fn trace_option<'a>(
    combined: bool,
    rest: &mut &'a [String],
) -> Result<Option<&'a str>, String> {
    if combined && super::take_flag(rest, "--state-trace") {
        let (path, tail) = rest
            .split_first()
            .filter(|(p, _)| !p.is_empty() && !p.starts_with("--"))
            .ok_or("expected state trace file")?;
        *rest = tail;
        return Ok(Some(path));
    }
    Ok(None)
}
