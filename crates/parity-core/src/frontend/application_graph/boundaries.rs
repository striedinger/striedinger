mod catalog;
mod dependency;
pub use dependency::Dependency;
mod interface;
mod runtime;
pub use interface::{ApplicationLinks, EsmInterface};
pub use runtime::{ApplicationRuntime, ReactRuntime};
mod calls;
mod framework;
mod guards;
mod input_guards;
mod packages;
mod state;
mod values;

use super::{
    ApplicationHost, Assets, BTreeMap, BTreeSet, Files, Module, Serialize, index_with, project,
};
use crate::{Application, Intrinsics, Language, ModuleSource};
use calls::Sites;
use serde_json::Value;
use std::path::Path;

#[derive(Serialize)]
pub struct CompiledProject<'a> {
    #[serde(skip)]
    sources: BTreeMap<String, ModuleSource<'a>>,
    aliases: BTreeMap<String, String>,
    source_extensions: bool,
    inherited: bool,
    packages: packages::Packages,
    #[serde(skip_serializing_if = "dependency::Registry::empty")]
    dependencies: dependency::Registry,
    #[serde(skip_serializing_if = "Option::is_none")]
    react_runtime: Option<ReactRuntime>,
    #[serde(skip_serializing_if = "interface::Interfaces::empty")]
    interfaces: interface::Interfaces,
    #[serde(skip)]
    host: Option<framework::Profile>,
    #[serde(skip)]
    urls: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    package_files: Option<catalog::graph::Files>,
    #[serde(skip_serializing_if = "Option::is_none")]
    caller_graph: Option<BTreeMap<String, Vec<calls::kinds::CallerSet>>>,
    modules: BTreeMap<String, BoundaryModule>,
}

#[derive(Serialize)]
pub struct BoundaryModule {
    #[serde(skip_serializing_if = "Option::is_none")]
    initialization: Option<calls::startup::Startup>,
    source: String,
    sha256: String,
    requests: Vec<super::Edge>,
    unresolved_bindings: Vec<[String; 2]>,
    barriers: BTreeSet<&'static str>,
    pub checks: Vec<Check>,
    pub calls: usize,
    pub factories: usize,
}

#[derive(Serialize, Clone)]
pub struct Check {
    pub kind: &'static str,
    pub status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    link: Option<catalog::Receipt>,
    pub reason: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    span: Option<[u32; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    provider: Option<(String, [u32; 2])>,
    #[serde(skip_serializing_if = "Option::is_none")]
    argument: Option<usize>,
    #[serde(skip)]
    guard_inputs: Vec<[u32; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    request: Option<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    guards: Vec<[u32; 2]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    sources: Vec<calls::kinds::Source>,
    #[serde(skip_serializing_if = "Option::is_none")]
    state: Option<state::State>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    returns: Vec<(String, [u32; 2])>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    callers: Vec<(String, [u32; 2])>,
}

impl Check {
    #[must_use]
    pub fn destructuring_inputs(&self) -> &[[u32; 2]] {
        &self.guard_inputs
    }

    fn at(kind: &'static str, reason: &'static str, span: oxc_span::Span) -> Self {
        let mut check = Self::new(kind, "UNSUPPORTED", reason);
        check.span = Some([span.start, span.end]);
        check
    }

    fn new(kind: &'static str, status: &'static str, reason: &'static str) -> Self {
        Self {
            kind,
            status,
            reason,
            link: None,
            span: None,
            provider: None,
            argument: None,
            guard_inputs: vec![],
            request: None,
            guards: Vec::new(),
            sources: vec![],
            state: None,
            returns: Vec::new(),
            callers: Vec::new(),
        }
    }
}

impl BoundaryModule {
    #[must_use]
    pub fn initialization(&self) -> Option<(&'static str, &'static str)> {
        self.initialization.as_ref().map(|s| (s.local, s.closure))
    }
}

impl<'a> CompiledProject<'a> {
    #[must_use]
    pub const fn modules(&self) -> &BTreeMap<String, BoundaryModule> {
        &self.modules
    }

    #[must_use]
    pub fn application(&self, intrinsics: Intrinsics) -> Application<'a> {
        let mut app = Application::linked(self.sources.clone(), intrinsics, |path, specifier| {
            self.modules[path]
                .requests
                .iter()
                .find(|r| r.kind == "import" && r.specifier == specifier)
                .and_then(|edge| edge.target.clone())
                .ok_or_else(|| format!("unresolved compiler import {specifier}"))
        });
        if self
            .host
            .is_some_and(|p| p.policy.startup != StartupPolicy::Closed)
        {
            app.initialized.extend(
                self.modules
                    .iter()
                    .filter(|(_, m)| {
                        m.initialization
                            .as_ref()
                            .is_some_and(|s| s.closure == "MODEL_CHECKED")
                            && m.barriers.is_empty()
                            && m.checks
                                .iter()
                                .all(|c| c.kind != "module" || c.status == "MODEL_CHECKED")
                    })
                    .filter_map(|(path, m)| {
                        let startup = m.initialization.as_ref()?;
                        Some((
                            path.clone(),
                            (startup.data_exports.clone(), startup.data_only),
                        ))
                    }),
            );
        }
        app
    }
}

fn options(config: Option<&str>) -> Result<(BTreeMap<String, String>, bool, bool), String> {
    let Some(text) = config else {
        return Ok((BTreeMap::new(), false, false));
    };
    let config: Value =
        serde_json::from_str(text).map_err(|e| format!("expected strict JSON tsconfig: {e}"))?;
    let opts = &config["compilerOptions"];
    let aliases = project::aliases(opts)?;
    if aliases.keys().any(|k| "react/jsx-runtime".starts_with(k)) {
        return Err("JSX runtime alias unsupported".into());
    }
    Ok((
        aliases,
        project::source_extensions(opts)?,
        config.get("extends").is_some(),
    ))
}

impl CompiledProject<'_> {
    fn resolve(&self, files: &Files<'_>, path: &str, module: &mut Module) {
        module.barriers.remove("unresolved_local");
        module.barriers.remove("unsupported_external");
        for edge in &mut module.requests {
            if edge.kind == "module_url" {
                if !module.barriers.contains("module_url_host_required")
                    && let Some(target) = &edge.target
                    && (self.packages.owner(path) != self.packages.owner(target)
                        || project::request_path(&BTreeMap::new(), path, &edge.specifier)
                            .ok()
                            .as_deref()
                            != Some(files[target].path))
                {
                    edge.target = None;
                    module.barriers.insert("unresolved_module_url");
                }
                continue;
            }
            let spec = &edge.specifier;
            let local = spec.starts_with(['.', '/'])
                || spec.starts_with("@/")
                || self.aliases.keys().any(|prefix| spec.starts_with(prefix));
            if local {
                let root = self.packages.owner(path) == Some("");
                edge.target = if root || spec.starts_with('.') {
                    project::resolve(
                        files,
                        &self.aliases,
                        path,
                        spec,
                        root && self.source_extensions,
                    )
                    .ok()
                    .filter(|key| {
                        self.packages.owner(path).is_some()
                            && self.packages.owner(key) == self.packages.owner(path)
                    })
                } else {
                    None
                };
                if edge.target.is_none() {
                    module.barriers.insert("unresolved_local");
                }
            } else if spec != "react/jsx-runtime" {
                edge.target = self.packages.resolve(files, path, spec);
                if edge.target.is_none() {
                    module.barriers.insert("external_module");
                }
            }
        }
    }
}

fn collect(
    mut module: Module,
    source: &str,
    mut checks: Vec<Check>,
    profile: framework::Profile,
    dependencies: &dependency::Registry,
    interfaces: &interface::Interfaces,
) -> BoundaryModule {
    for (i, edge) in module.requests.iter().enumerate() {
        let mut check = if edge.kind == "module_url" {
            if !module.barriers.contains("module_url_host_required")
                && edge.target.is_some()
                && !module.barriers.contains("dynamic_code_or_commonjs")
            {
                Check::new("module", "MODEL_CHECKED", "bundled_local_url")
            } else {
                Check::new("module", "UNSUPPORTED", "module_url")
            }
        } else if let Some(reason) = profile.external(&module, edge) {
            Check::new("module", "MODEL_CHECKED", reason)
        } else if dependencies.linked(source, edge) {
            Check::new("module", "MODEL_CHECKED", "dependency_export")
        } else if interfaces.linked(source, edge) {
            Check::new("module", "MODEL_CHECKED", "esm_namespace_export")
        } else if edge.target.is_none() {
            Check::new("module", "UNSUPPORTED", "unresolved_or_external")
        } else if module
            .unresolved_bindings
            .iter()
            .any(|[from, _]| *from == edge.specifier)
        {
            Check::new("module", "UNSUPPORTED", "missing_or_ambiguous_binding")
        } else {
            Check::new("module", "MODEL_CHECKED", "local_request")
        };
        check.request = Some(i);
        checks.push(check);
    }
    if !checks.iter().any(|c| c.reason == "unresolved_or_external") {
        module.barriers.remove("external_module");
    }
    for &reason in &module.barriers {
        if !matches!(
            reason,
            "unresolved_local"
                | "unresolved_binding"
                | "external_module"
                | "module_url_host_required"
        ) {
            checks.push(Check::new("module", "UNSUPPORTED", reason));
        }
    }
    BoundaryModule {
        initialization: None,
        source: source.to_owned(),
        sha256: module.sha256,
        requests: module.requests,
        unresolved_bindings: module.unresolved_bindings,
        barriers: module.barriers,
        checks,
        calls: module.inventory.calls,
        factories: module.inventory.jsx_factories,
    }
}

#[doc = "# Errors\nRequires the complete, unambiguous emitted ESM manifest with original source paths and a supported root resolution policy."]
pub fn check_boundaries<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
) -> Result<CompiledProject<'a>, String> {
    analyze(
        config,
        files,
        manifests,
        None,
        ApplicationLinks::default(),
        None,
    )
}

#[doc = "# Errors
Requires the same manifest as `check_boundaries` and exact dependency versions for framework credit. The root manifest must match the workspace root when supplied."]
pub fn check_application<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
) -> Result<CompiledProject<'a>, String> {
    check_application_profile(config, files, manifests, root, false)
}

#[doc = "# Errors
Checks compiled site obligations with an optional React event contract. Requires the same inputs as `check_application` and a pinned React client interface for events."]
pub fn check_application_profile<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
    react_events: bool,
) -> Result<CompiledProject<'a>, String> {
    check_application_options(config, files, manifests, root, react_events, false)
}

#[doc = "# Errors
Requires the same manifest and React event contract as `check_application_profile`. The final switch assumes standard unmodified JavaScript global operations for state checks."]
pub fn check_application_options<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
    react_events: bool,
    standard_globals: bool,
) -> Result<CompiledProject<'a>, String> {
    check_application_with(
        config,
        files,
        manifests,
        root,
        ApplicationOptions {
            react_events,
            standard_globals,
            ..ApplicationOptions::default()
        },
    )
}

#[derive(Default, Clone, Copy)]
pub struct ApplicationOptions {
    pub react_events: bool,
    pub standard_globals: bool,
    pub browser_globals: bool,
    pub closed_jsx: bool,
    pub standard_collections: bool,
}

#[doc = "# Errors
Checks emitted ESM using explicitly selected runtime contracts. Rejects inconsistent manifests, unsupported aliases, missing event pins or exhausted graph budgets."]
pub fn check_application_with<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
    options: ApplicationOptions,
) -> Result<CompiledProject<'a>, String> {
    check_application_policy(
        config,
        files,
        manifests,
        root,
        options,
        ApplicationPolicy::default(),
    )
}

#[derive(Default, Clone, Copy)]
pub struct ApplicationPolicy {
    pub startup: StartupPolicy,
    pub closed_calls: bool,
    pub closed_collections: bool,
    pub immutable_data: bool,
}

#[derive(Default, Clone, Copy, PartialEq, Eq)]
pub enum StartupPolicy {
    #[default]
    Closed,
    InitializedFramework,
    DeferredLoaders,
}

#[doc = "# Errors
Requires the same inputs as `check_application_with`. Conditional startup profiles require the React client pin and explicitly trusted initialized interfaces."]
pub fn check_application_policy<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
    options: ApplicationOptions,
    policy: ApplicationPolicy,
) -> Result<CompiledProject<'a>, String> {
    check_application_dependencies(config, files, manifests, root, options, policy, &[])
}

#[doc = "# Errors
Requires supplied ESM dependency snapshots to be the unique runtime bindings of declared bare imports. Rejects conflicting bindings, missing intrinsic contracts and invalid application policies."]
pub fn check_application_dependencies<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
    options: ApplicationOptions,
    policy: ApplicationPolicy,
    dependencies: &[Dependency],
) -> Result<CompiledProject<'a>, String> {
    check_application_runtime(
        config,
        files,
        manifests,
        root,
        options,
        policy,
        ApplicationRuntime {
            dependencies,
            react: None,
        },
    )
}

#[doc = "# Errors
Requires matching dependency and framework pins, approved production inputs and the explicit framework startup contract when supplying a React snapshot."]
pub fn check_application_runtime<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
    options: ApplicationOptions,
    policy: ApplicationPolicy,
    runtime: ApplicationRuntime<'_>,
) -> Result<CompiledProject<'a>, String> {
    check_application_links(
        config,
        files,
        manifests,
        root,
        options,
        policy,
        ApplicationLinks {
            runtime,
            ..ApplicationLinks::default()
        },
    )
}

#[doc = "# Errors
Checks the supplied ESM interfaces and explicit host link policies in addition to the runtime conditions. Conflicting ownership, aliases or missing prerequisites are rejected."]
pub fn check_application_links<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    root: Option<&str>,
    options: ApplicationOptions,
    policy: ApplicationPolicy,
    links: ApplicationLinks<'_>,
) -> Result<CompiledProject<'a>, String> {
    let runtime = links.runtime;
    let dependencies = runtime.dependencies;
    if !(dependencies.is_empty() || options.standard_globals && options.standard_collections) {
        return Err("dependency startup requires standard globals and collections".into());
    }
    let ApplicationOptions {
        react_events,
        standard_globals,
        browser_globals,
        closed_jsx,
        standard_collections,
    } = options;
    if !manifests.is_empty() && manifests.get("").copied() != root {
        return Err("root manifest mismatch".into());
    }
    let mut profile = framework::Profile::new(root.unwrap_or("{}"))?;
    if react_events && !profile.react {
        return Err("React event contract requires react 19.3.1 in root dependencies".into());
    }
    let ApplicationPolicy {
        startup,
        closed_collections,
        closed_calls,
        immutable_data,
    } = policy;
    if immutable_data && !(closed_jsx && closed_collections && standard_globals) {
        return Err(
            "immutable data requires closed JSX, closed collections and standard globals".into(),
        );
    }
    if closed_calls && !immutable_data {
        return Err("closed calls require immutable data".into());
    }
    profile.policy = policy;
    if closed_collections && !standard_collections {
        return Err("closed collections require standard collections".into());
    }

    if startup != StartupPolicy::Closed && !profile.react {
        return Err("framework startup requires react 19.3.1 in root dependencies".into());
    }
    if let Some(snapshot) = runtime.react
        && (startup == StartupPolicy::Closed || snapshot.needs_next() && !profile.next)
    {
        return Err(
            "runtime registrations require framework startup and matching root dependency pins"
                .into(),
        );
    }
    if links.bundler_urls && !browser_globals {
        return Err("bundler URLs require browser globals".into());
    }
    if !links.interfaces.is_empty() && !profile.react {
        return Err("component interfaces require the root React pin".into());
    }
    profile.node_builtins = links.node_builtins;

    profile.react_events = react_events;
    profile.standard_globals = standard_globals;
    profile.browser_globals = browser_globals;
    profile.closed_jsx = closed_jsx;
    profile.standard_collections = standard_collections;
    analyze(config, files, manifests, Some(profile), links, root)
}

fn sources<'a>(result: &mut CompiledProject<'a>, files: &Files<'a>) -> Result<(), String> {
    for (key, file) in files {
        if result.packages.owner(key).is_none() {
            return Err(format!("no package manifest for {key}"));
        }
        let path = Path::new(file.path);
        let ext = match path.extension().and_then(|v| v.to_str()) {
            Some("mts" | "mjs") => "mjs",
            Some("tsx" | "ts" | "js" | "jsx") => "js",
            _ => return Err("invalid source extension".into()),
        };
        if path.with_extension(ext).to_str() != Some(key)
            || file.path.ends_with(".d.ts")
            || file.path.ends_with(".d.mts")
        {
            return Err("invalid emitted manifest path".into());
        }
        result.sources.insert(
            key.clone(),
            ModuleSource {
                text: file.text.ok_or("missing emitted module")?,
                language: Language::JavaScript,
            },
        );
    }
    Ok(())
}

fn validate_aliases(
    active: bool,
    node: bool,
    aliases: &BTreeMap<String, String>,
) -> Result<(), String> {
    if active
        && aliases.keys().any(|k| {
            framework::overlaps(k) || node && ("node:".starts_with(k) || k.starts_with("node:"))
        })
    {
        return Err("framework alias unsupported".into());
    }
    Ok(())
}

fn analyze<'a>(
    config: Option<&str>,
    files: &Files<'a>,
    manifests: &BTreeMap<String, &str>,
    application: Option<framework::Profile>,
    links: ApplicationLinks<'_>,
    root_manifest: Option<&str>,
) -> Result<CompiledProject<'a>, String> {
    let runtime = links.runtime;
    let (aliases, source_extensions, inherited) = options(config)?;
    validate_aliases(application.is_some(), links.node_builtins, &aliases)?;
    let dependencies =
        dependency::Registry::build(runtime.dependencies, manifests, root_manifest, &aliases)?;
    let mut result = CompiledProject {
        sources: BTreeMap::new(),
        packages: packages::Packages::new(manifests)?,
        react_runtime: runtime.react.cloned(),
        interfaces: interface::Interfaces::build(
            links.interfaces,
            manifests,
            root_manifest,
            &aliases,
            &dependencies,
        )?,
        dependencies,
        aliases,
        source_extensions,
        inherited,
        host: application,
        urls: links.bundler_urls,
        package_files: None,
        caller_graph: None,
        modules: BTreeMap::new(),
    };
    sources(&mut result, files)?;
    analyze_sites(result, files, application, links)
}

fn analyze_sites<'a>(
    mut result: CompiledProject<'a>,
    files: &Files<'a>,
    application: Option<framework::Profile>,
    links: ApplicationLinks<'_>,
) -> Result<CompiledProject<'a>, String> {
    let runtime = links.runtime;
    std::thread::scope(|scope| {
        std::thread::Builder::new()
            .stack_size(256 * 1024 * 1024)
            .spawn_scoped(scope, || {
                let mut sites = Sites::default();
                let profile = |path: &str| {
                    if result.packages.owner(path) == Some("") {
                        application.unwrap_or_default()
                    } else {
                        application
                            .unwrap_or_default()
                            .workspace(result.packages.react_peer(path))
                    }
                };
                let index = index_with(
                    files,
                    &Assets::new(),
                    ApplicationHost {
                        bundler_urls: links.bundler_urls,
                        ..ApplicationHost::default()
                    },
                    |path, module, sem, record| {
                        result.resolve(files, path, module);
                        if module
                            .requests
                            .iter()
                            .any(|r| r.specifier == "react/jsx-runtime")
                            && !calls::valid_runtime(sem)
                        {
                            module.barriers.insert("noncanonical_jsx_runtime");
                        }
                        sites.add(
                            path,
                            sem,
                            record,
                            application.map(|_| profile(path)),
                            links
                                .parameter_domains
                                .and_then(|domains| domains.get(files[path].path)),
                        )
                    },
                )?;
                let mut budget = 2_000_000;
                sites.connect_props(&index, &mut budget, false)?;
                if application.is_some_and(|p| p.policy.immutable_data) {
                    sites.connect_props(&index, &mut budget, true)?;
                }
                if application.is_some_and(|p| p.policy.closed_collections) {
                    sites.connect_arrays(&index, &mut budget)?;
                    sites.connect_keys(&index, &mut budget)?;
                }
                if application.is_some_and(|p| p.policy.closed_calls) {
                    result.caller_graph = Some(sites.connect_calls(&index, &mut budget)?);
                }
                sites.establish(&index, &mut budget)?;
                let mut startup = if application.is_some() {
                    sites.startup(
                        files,
                        &index,
                        &mut budget,
                        &result.dependencies,
                        runtime.react,
                    )?
                } else {
                    BTreeMap::new()
                };
                let mut checks = BTreeMap::new();
                for path in index.keys() {
                    checks.insert(
                        path.clone(),
                        sites.check(path, &index, &mut budget, &result.interfaces)?,
                    );
                }
                for (path, module) in index {
                    let mut row = collect(
                        module,
                        files[&path].path,
                        checks.remove(&path).ok_or("missing boundary checks")?,
                        profile(&path),
                        &result.dependencies,
                        &result.interfaces,
                    );
                    row.initialization = startup.remove(&path);
                    result.modules.insert(path, row);
                }
                Ok(result)
            })
            .map_err(|e| e.to_string())?
            .join()
            .map_err(|_| "boundary analysis failed".to_owned())?
    })
}
