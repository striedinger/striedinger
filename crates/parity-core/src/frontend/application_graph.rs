mod boundaries;
pub use boundaries::{
    ApplicationLinks, ApplicationOptions, ApplicationPolicy, ApplicationRuntime, CompiledProject,
    Dependency, EsmInterface, ReactRuntime, StartupPolicy, check_application,
    check_application_dependencies, check_application_links, check_application_options,
    check_application_policy, check_application_profile, check_application_runtime,
    check_application_with, check_boundaries,
};
mod consumption;
mod discarded;
mod guard;
mod leaf;
mod links;
mod patterns;
mod reactions;
mod tail;
mod urls;

use super::{
    DataProps, ProjectFile, binding_identity, call_group_identity, comment_identity,
    continuations::range, data_props, emitted_jsx::imported, layout_identity, parse_bounded,
    parse_module, project,
};
use crate::sha256;
use oxc_allocator::Allocator;
use oxc_ast::{AstKind, ast::Expression};
use oxc_semantic::{Semantic, SemanticBuilder};
use oxc_span::SourceType;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Index = BTreeMap<String, Module>;
type Assets = BTreeMap<String, String>;

#[derive(Serialize, PartialEq)]
struct Asset {
    path: String,
    sha256: String,
}

#[derive(Default, Serialize)]
struct Inventory {
    calls: usize,
    methods: usize,
    jsx_factories: usize,
    awaits: usize,
    asynchronous_functions: usize,
}

#[derive(Serialize, PartialEq)]
struct Edge {
    #[serde(skip)]
    side_effect_only: bool,
    kind: &'static str,
    specifier: String,
    target: Option<String>,
    names: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    asset: Option<Asset>,
}

#[derive(Serialize)]
struct Module {
    sha256: String,
    requests: Vec<Edge>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    url_bases: Vec<[u32; 2]>,
    inventory: Inventory,
    #[serde(skip)]
    profile: patterns::Profile,
    protocol: Option<consumption::Protocol>,
    #[serde(skip)]
    async_exports: BTreeMap<String, [u32; 2]>,
    #[serde(skip)]
    exports: links::Exports,
    unresolved_bindings: Vec<[String; 2]>,
    barriers: BTreeSet<&'static str>,
}

#[derive(Serialize)]
#[serde(tag = "rule", rename_all = "snake_case")]
enum Evidence {
    Identity,
    Syntax { method: &'static str },
    Relocation { binding: DataProps },
    Return { plan: tail::Plan },
    DiscardedReturns { discard: super::DiscardedReturns },
    Extraction { leaf: leaf::Extraction },
    Private { owner: String },
    Shared { owners: Vec<String> },
    AwaitConsumer,
    DiscardedReactions { plan: discarded::Plan },
    Unsupported { reason: &'static str },
}

#[derive(Serialize)]
pub struct ApplicationGraph {
    trees: [Index; 2],
    modules: BTreeMap<String, Evidence>,
    pub unresolved: usize,
    pub boundaries: usize,
    consumption: consumption::Analysis,
    patterns: BTreeMap<String, patterns::Changes>,
}

impl Inventory {
    fn visit<'a>(
        &mut self,
        sem: &Semantic<'a>,
        kind: AstKind<'a>,
        profile: &mut patterns::Profile,
    ) {
        profile.visit(kind);
        match kind {
            AstKind::AwaitExpression(_) => {
                self.awaits += 1;
            }
            AstKind::Function(f) if f.r#async => {
                self.asynchronous_functions += 1;
            }
            AstKind::ArrowFunctionExpression(f) if f.r#async => {
                self.asynchronous_functions += 1;
            }
            AstKind::CallExpression(c) => {
                self.calls += 1;
                profile.call(sem, c);
                self.methods += usize::from(c.callee.without_parentheses().is_member_expression());
                if matches!(
                    imported(sem, &c.callee),
                    Some(("react/jsx-runtime", "jsx" | "jsxs"))
                ) {
                    self.jsx_factories += 1;
                    profile.factory(c.span);
                }
            }

            _ => (),
        }
    }
}

impl Module {
    fn resolve(
        &mut self,
        files: &Files<'_>,
        assets: &Assets,
        path: &str,
        specifier: &str,
        side_effect_only: bool,
    ) -> (Option<String>, Option<Asset>) {
        if specifier.starts_with('.') {
            if let Ok(base) = project::request_path(&BTreeMap::new(), path, specifier) {
                if let Some(digest) = assets.get(&base) {
                    if side_effect_only
                        && !files.contains_key(&format!("{base}.js"))
                        && !files.contains_key(&format!("{base}/index.js"))
                    {
                        return (
                            None,
                            Some(Asset {
                                path: base,
                                sha256: digest.clone(),
                            }),
                        );
                    }
                } else if let Ok(target) = project::resolve_runtime(files, base) {
                    return (Some(target), None);
                }
            }
            self.barriers.insert("unresolved_local");
        } else if specifier.starts_with('/')
            || specifier.starts_with("@/")
            || !project::safe(specifier) && !specifier.starts_with("node:")
        {
            self.barriers.insert("unsupported_external");
        }
        (None, None)
    }

    fn empty(text: &str) -> Self {
        Self {
            sha256: sha256(text.as_bytes()),
            requests: Vec::new(),
            url_bases: Vec::new(),
            inventory: Inventory::default(),
            profile: patterns::Profile::default(),
            protocol: None,
            async_exports: BTreeMap::new(),
            exports: links::Exports::default(),
            unresolved_bindings: vec![],
            barriers: BTreeSet::new(),
        }
    }

    fn scan(
        files: &Files<'_>,
        assets: &Assets,
        path: &str,
        sem: &Semantic<'_>,
        remaining: &mut usize,
        bundler_json: bool,
    ) -> Result<Self, String> {
        let mut out = Self::empty(sem.source_text());
        for node in sem.nodes().iter() {
            let edge = match node.kind() {
                AstKind::ImportDeclaration(d) if bundler_json && links::bundler_json(d) => {
                    Some(("bundler_json", &d.source))
                }
                AstKind::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                    Some(("import", &d.source))
                }
                AstKind::ImportDeclaration(d) if links::json_module(d) => Some(("json", &d.source)),
                AstKind::ExportFromDeclaration(d) if d.with_clause.is_none() => {
                    Some(("reexport", &d.source))
                }
                AstKind::ExportAllDeclaration(d) if d.with_clause.is_none() => {
                    Some(("star", &d.source))
                }
                AstKind::ImportExpression(d)
                    if d.options.is_none()
                        && d.phase.is_none()
                        && let Expression::StringLiteral(s) = &d.source =>
                {
                    Some(("dynamic", s.as_ref()))
                }
                AstKind::ImportExpression(_)
                | AstKind::ImportDeclaration(_)
                | AstKind::ExportFromDeclaration(_)
                | AstKind::ExportAllDeclaration(_) => {
                    out.barriers.insert("unknown_request_or_attributes");
                    None
                }
                AstKind::ImportMeta(meta) => {
                    if let Some((text, base)) = urls::literal(sem, meta) {
                        out.url_bases.push(range(base));
                        Some(("module_url", text))
                    } else {
                        out.barriers.insert("import_meta");
                        None
                    }
                }
                AstKind::IdentifierReference(id)
                    if matches!(id.name.as_str(), "eval" | "require") =>
                {
                    out.barriers.insert("dynamic_code_or_commonjs");
                    None
                }
                _ => {
                    out.inventory.visit(sem, node.kind(), &mut out.profile);
                    None
                }
            };
            let Some((kind, literal)) = edge else {
                continue;
            };
            *remaining = remaining
                .checked_sub(1)
                .ok_or("application request budget exceeded")?;
            let Some(specifier) = literal
                .value
                .as_str()
                .filter(|s| !s.is_empty() && s.len() <= 1024)
            else {
                out.barriers.insert("invalid_specifier");
                continue;
            };
            let side_effect_only =
                matches!(node.kind(),AstKind::ImportDeclaration(d) if d.specifiers.is_none());
            let (target, asset) = if kind == "module_url" {
                (out.url_target(files, path, specifier), None)
            } else {
                out.resolve(
                    files,
                    assets,
                    path,
                    specifier,
                    side_effect_only || matches!(kind, "json" | "bundler_json"),
                )
            };
            if matches!(kind, "json" | "bundler_json") && target.is_some() {
                out.barriers.insert("json_requires_asset");
            }
            out.requests.push(Edge {
                side_effect_only,
                kind,
                specifier: specifier.to_owned(),
                target,
                asset,
                names: vec![],
            });
        }
        Ok(out)
    }
}

#[derive(Clone, Copy, Default)]
pub struct ApplicationHost {
    pub bundler_urls: bool,
    pub bundler_json: bool,
}

fn index(files: &Files<'_>, assets: &Assets, host: ApplicationHost) -> Result<Index, String> {
    index_with(files, assets, host, |_, _, _, _| Ok(()))
}

fn index_with(
    files: &Files<'_>,
    assets: &Assets,
    host: ApplicationHost,
    mut visit: impl for<'a> FnMut(
        &str,
        &mut Module,
        &'a Semantic<'a>,
        &oxc_syntax::module_record::ModuleRecord<'a>,
    ) -> Result<(), String>,
) -> Result<Index, String> {
    if files.is_empty() || files.len() > 20_000 {
        return Err("expected 1 to 20000 modules".into());
    }
    let mut allocator = Allocator::default();
    let mut remaining = 100_000;
    let mut modules = Index::new();
    for (path, file) in files {
        let source = file.text.ok_or("missing emitted module")?;
        if source.len() > 65536
            || path.len() > 1024
            || !matches!(path.rsplit_once('.'), Some((_, "js" | "mjs")))
        {
            return Err(format!("invalid or over-budget emitted module {path}"));
        }
        allocator.reset();
        let parsed = parse_module(&allocator, source, SourceType::mjs());
        if parsed.fatal_error || !parsed.diagnostics.is_empty() {
            return Err(format!("invalid module {path}"));
        }
        let checked = SemanticBuilder::new_compiler()
            .with_build_nodes(true)
            .build(&parsed.program);
        if !checked.diagnostics.is_empty() {
            return Err(format!("invalid bindings in {path}"));
        }
        let mut module = Module::scan(
            files,
            assets,
            path,
            &checked.semantic,
            &mut remaining,
            host.bundler_json,
        )?;
        if !host.bundler_urls && module.requests.iter().any(|r| r.kind == "module_url") {
            module.barriers.insert("module_url_host_required");
        }

        module.protocol = consumption::provider(&parsed.program);
        if module.barriers.is_empty() {
            for f in super::emitted_jsx::exported(&parsed.program) {
                if let Some(id) = &f.id
                    && super::emitted_jsx::stable(checked.semantic.scoping(), id).is_some()
                {
                    module.profile.export(id.name.as_str(), f);
                    if f.r#async {
                        module
                            .async_exports
                            .insert(id.name.to_string(), range(f.span));
                    }
                }
            }
        }
        module.bindings(&parsed.module_record)?;
        visit(path, &mut module, &checked.semantic, &parsed.module_record)?;
        modules.insert(path.clone(), module);
    }
    links::validate(&mut modules)?;
    Ok(modules)
}

fn compare(sources: [&str; 2]) -> Evidence {
    if sources[0] == sources[1] {
        return Evidence::Identity;
    }
    if let Ok(Some(binding)) = data_props(sources) {
        return Evidence::Relocation { binding };
    }
    if let Ok(Some(discard)) = super::discarded_returns(sources) {
        return Evidence::DiscardedReturns { discard };
    }
    if let Some(plan) = tail::compare(sources) {
        return Evidence::Return { plan };
    }
    let method = if matches!(binding_identity(sources), Ok(Some(_))) {
        "binding"
    } else if matches!(call_group_identity(sources), Ok(Some(_))) {
        "call_group"
    } else if matches!(layout_identity(sources), Ok(Some(_))) {
        "layout"
    } else if matches!(comment_identity(sources), Ok(Some(_))) {
        "comment"
    } else {
        return Evidence::Unsupported {
            reason: "changed_execution",
        };
    };
    Evidence::Syntax { method }
}

fn analyze(
    files: [&Files<'_>; 2],
    assets: &Assets,
    host: ApplicationHost,
    intrinsic_promises: bool,
) -> Result<ApplicationGraph, String> {
    let trees = [
        index(files[0], assets, host)?,
        index(files[1], assets, host)?,
    ];
    let boundaries = trees
        .iter()
        .flat_map(|t| t.values())
        .filter(|m| !m.barriers.is_empty())
        .count();
    let mut modules = BTreeMap::new();
    let private = leaf::owners(&trees);
    for (path, original) in &trees[0] {
        let Some(candidate) = trees[1].get(path) else {
            modules.insert(
                path.clone(),
                Evidence::Unsupported {
                    reason: "removed_module",
                },
            );
            continue;
        };
        let sources = files.map(|tree| tree[path].text.expect("indexed module"));
        let result = if original.requests == candidate.requests {
            if sources[0] != sources[1]
                && let (Some(a), Some(b)) = (&original.protocol, &candidate.protocol)
                && a.name == b.name
            {
                Evidence::AwaitConsumer
            } else {
                compare(sources)
            }
        } else if let Some(extraction) = leaf::check(path, sources, &private, &trees, files[1]) {
            Evidence::Extraction { leaf: extraction }
        } else {
            Evidence::Unsupported {
                reason: "changed_dependencies",
            }
        };
        modules.insert(path.clone(), result);
    }
    let consumption = consumption::analyze(files, &trees, intrinsic_promises, &mut modules);
    leaf::close(&mut modules, &private);
    for path in trees[1].keys() {
        if !modules.contains_key(path) {
            modules.insert(
                path.clone(),
                Evidence::Unsupported {
                    reason: "added_module",
                },
            );
        }
    }
    let unresolved = modules
        .values()
        .filter(|e| matches!(e, Evidence::Unsupported { .. }))
        .count();
    let patterns = patterns::classify(&modules, files, &trees, &consumption);
    Ok(ApplicationGraph {
        trees,
        modules,
        unresolved,
        boundaries,
        consumption,
        patterns,
    })
}

#[doc = "# Errors\nRejects invalid or oversized emitted ECMAScript graphs. The caller supplies identical non-module assets keyed by normalized path with SHA-256 digests."]
pub fn application_graph(
    files: [&BTreeMap<String, ProjectFile<'_>>; 2],
    fixed_assets: &BTreeMap<String, String>,
    bundler_urls: bool,
) -> Result<ApplicationGraph, String> {
    application_graph_with_host(
        files,
        fixed_assets,
        ApplicationHost {
            bundler_urls,
            bundler_json: false,
        },
    )
}

#[doc = "Checks the emitted graph under the specified host assumptions. Fixed assets must have identical bytes at the same normalized path.\n\n# Errors\nRejects invalid or oversized emitted ECMAScript graphs."]
pub fn application_graph_with_host(
    files: [&BTreeMap<String, ProjectFile<'_>>; 2],
    fixed_assets: &BTreeMap<String, String>,
    host: ApplicationHost,
) -> Result<ApplicationGraph, String> {
    checked_graph(files, fixed_assets, host, false)
}

#[doc = "Additionally assumes inert same-realm Promise intrinsics, global undefined and the FIFO host contract for discarded reactions described in docs/application-graph.md.

# Errors
Rejects invalid or oversized emitted ECMAScript graphs."]
pub fn application_graph_with_intrinsic_promises(
    files: [&BTreeMap<String, ProjectFile<'_>>; 2],
    fixed_assets: &BTreeMap<String, String>,
    host: ApplicationHost,
) -> Result<ApplicationGraph, String> {
    checked_graph(files, fixed_assets, host, true)
}

fn checked_graph(
    files: [&Files<'_>; 2],
    fixed_assets: &Assets,
    host: ApplicationHost,
    intrinsic_promises: bool,
) -> Result<ApplicationGraph, String> {
    std::thread::scope(|scope| {
        std::thread::Builder::new()
            .stack_size(256 * 1024 * 1024)
            .spawn_scoped(scope, move || {
                analyze(files, fixed_assets, host, intrinsic_promises)
            })
            .map_err(|e| e.to_string())?
            .join()
            .map_err(|_| "application graph analysis failed".to_owned())?
    })
}
