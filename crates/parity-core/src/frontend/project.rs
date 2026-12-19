use super::{Allocator, Parser, SourceType, syntax_cost};
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, VecDeque};

mod routes;
pub use routes::{Inventory, RouteIndex};

pub struct ProjectFile<'a> {
    pub path: &'a str,
    pub text: Option<&'a str>,
}

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

#[derive(Serialize, PartialEq, Eq)]
struct Request {
    kind: &'static str,
    specifier: String,
    target: Option<String>,
    diagnostic: Option<String>,
}

#[derive(Default, Serialize)]
struct Dependencies {
    source: String,
    requests: Vec<Request>,
    diagnostic: Option<String>,
}

#[derive(Serialize)]
pub struct ProjectGraph {
    aliases: BTreeMap<String, String>,
    modules: BTreeMap<String, Dependencies>,
    indexed: usize,
    resolved: usize,
    unresolved: usize,
    test_files: usize,
    route_roots: BTreeSet<String>,
    reachable: BTreeSet<String>,
    pub inherited: bool,
    #[serde(skip)]
    pub(super) react_jsx: bool,
}

pub(super) fn safe(path: &str) -> bool {
    path.len() <= 1024
        && path
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"@./_()[]-".contains(&b))
}

pub(super) fn aliases(options: &Value) -> Result<BTreeMap<String, String>, String> {
    if options["moduleResolution"] != "bundler" {
        return Err("project requires explicit moduleResolution bundler".into());
    }
    for key in [
        "baseUrl",
        "moduleSuffixes",
        "rootDirs",
        "customConditions",
        "rewriteRelativeImportExtensions",
    ] {
        if options.get(key).is_some() {
            return Err(format!("unsupported resolution option {key}"));
        }
    }
    let mut aliases = BTreeMap::<String, String>::new();
    if let Some(paths) = options.get("paths") {
        for (pattern, targets) in paths.as_object().ok_or("invalid tsconfig paths")? {
            let [target] = targets.as_array().ok_or("expected paths array")?.as_slice() else {
                return Err("path fallbacks unsupported".into());
            };
            let prefix = pattern.strip_suffix('*').ok_or("expected wildcard alias")?;
            let base = target
                .as_str()
                .and_then(|t| t.strip_prefix("./"))
                .and_then(|t| t.strip_suffix('*'))
                .ok_or("expected a ./ wildcard alias target")?;
            if !prefix.ends_with('/')
                || prefix.starts_with(['.', '/'])
                || !safe(prefix)
                || !safe(base)
                || (!base.is_empty() && !base.ends_with('/'))
                || base.split('/').any(|part| matches!(part, "." | ".."))
                || aliases
                    .keys()
                    .any(|p| p.starts_with(prefix) || prefix.starts_with(p))
            {
                return Err("unsupported or overlapping path alias".into());
            }
            aliases.insert(prefix.to_owned(), base.to_owned());
        }
    }
    Ok(aliases)
}

pub(super) fn source_extensions(options: &Value) -> Result<bool, String> {
    match options.get("allowImportingTsExtensions") {
        None | Some(Value::Bool(false)) => Ok(false),
        Some(Value::Bool(true)) if options["noEmit"] == true => Ok(true),
        _ => Err("allowImportingTsExtensions requires noEmit".into()),
    }
}

pub(super) fn request_path(
    aliases: &BTreeMap<String, String>,
    path: &str,
    specifier: &str,
) -> Result<String, String> {
    if !safe(specifier) {
        return Err("unsupported specifier".into());
    }
    let mut parts: Vec<_> = path.split('/').collect();
    parts.pop();
    let alias;
    let request = if specifier.starts_with("./") || specifier.starts_with("../") {
        specifier
    } else {
        alias = aliases
            .iter()
            .find_map(|(key, base)| {
                specifier
                    .strip_prefix(key)
                    .map(|rest| format!("{base}{rest}"))
            })
            .ok_or("external or unknown alias")?;
        parts.clear();
        alias.as_str()
    };
    for part in request.split('/') {
        match part {
            "" => return Err("empty path segment".into()),
            "." => (),
            ".." => {
                parts.pop().ok_or("outside project")?;
            }
            other => parts.push(other),
        }
    }
    Ok(parts.join("/"))
}

pub(super) fn resolve(
    files: &Files<'_>,
    aliases: &BTreeMap<String, String>,
    path: &str,
    specifier: &str,
    source_extensions: bool,
) -> Result<String, String> {
    let base = request_path(aliases, path, specifier)?;
    if source_extensions && let Some((stem, ext @ ("mts" | "ts" | "tsx"))) = base.rsplit_once('.') {
        let suffix = if ext == "mts" { "mjs" } else { "js" };
        let key = format!("{stem}.{suffix}");
        return files
            .get(&key)
            .filter(|source| source.path == base)
            .map(|_| key)
            .ok_or_else(|| "missing exact TypeScript source".into());
    }
    resolve_runtime(files, base)
}

pub(super) fn resolve_runtime<T>(
    files: &BTreeMap<String, T>,
    base: String,
) -> Result<String, String> {
    if matches!(base.rsplit_once('.'), Some((_, "js" | "mjs"))) {
        return files
            .contains_key(&base)
            .then_some(base)
            .ok_or_else(|| "missing runtime module".into());
    }
    if matches!(
        base.rsplit_once('.'),
        Some((_, "ts" | "tsx" | "mts" | "jsx"))
    ) {
        return Err("source extension unsupported".into());
    }
    let direct = format!("{base}.js");
    let index = format!("{base}/index.js");
    match (files.contains_key(&direct), files.contains_key(&index)) {
        (true, false) => Ok(direct),
        (false, true) => Ok(index),
        (true, true) => Err("ambiguous file and index".into()),
        _ => Err("unresolved local import".into()),
    }
}

type Requests = Vec<(&'static str, String)>;

pub(super) fn grammar(path: &str) -> Result<SourceType, String> {
    Ok(match path.rsplit_once('.').map(|(_, ext)| ext) {
        Some("tsx") => SourceType::tsx(),
        Some("jsx") => SourceType::jsx(),
        Some("ts" | "mts") => SourceType::ts(),
        Some("js" | "mjs") => SourceType::mjs(),
        _ => return Err("expected a project source".into()),
    }
    .with_module(true))
}

fn requests(file: &ProjectFile<'_>) -> Result<Requests, String> {
    let text = file.text.ok_or("missing, oversized or invalid source")?;
    if text.len() > 65536 || syntax_cost(text) > 4096 {
        return Err("dependency scan syntax budget exceeded".into());
    }
    let grammar = grammar(file.path)?;
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, text, grammar).parse();
    if !parsed.diagnostics.is_empty() {
        return Err("dependency scan parse error".into());
    }
    Ok(dependencies(&parsed, text))
}

fn dependencies(parsed: &oxc_parser::ParserReturn<'_>, text: &str) -> Requests {
    let mut edges = Vec::new();
    for (name, sites) in &parsed.module_record.requested_modules {
        for site in sites.iter().filter(|s| !s.is_type) {
            edges.push((
                if site.is_import { "import" } else { "reexport" },
                name.to_string(),
            ));
        }
    }
    for site in &parsed.module_record.dynamic_imports {
        let raw = site.module_request.source_text(text);
        let literal = raw
            .strip_prefix('"')
            .and_then(|v| v.strip_suffix('"'))
            .or_else(|| raw.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')))
            .filter(|s| safe(s));
        edges.push(("dynamic", literal.unwrap_or_default().to_owned()));
    }
    edges.sort_unstable();
    edges.dedup();
    edges
}

fn route(path: &str) -> bool {
    (path.starts_with("app/") || path.starts_with("src/app/"))
        && matches!(
            path.rsplit('/').next(),
            Some(
                "layout.js"
                    | "page.js"
                    | "route.js"
                    | "error.js"
                    | "loading.js"
                    | "not-found.js"
                    | "template.js"
                    | "default.js"
                    | "global-error.js"
            )
        )
}

fn closure(mut reached: BTreeSet<String>, edges: &BTreeMap<&str, Vec<&str>>) -> BTreeSet<String> {
    let mut queue: VecDeque<_> = reached.iter().cloned().collect();
    while let Some(key) = queue.pop_front() {
        if let Some(next) = edges.get(key.as_str()) {
            for &path in next {
                if reached.insert(path.to_owned()) {
                    queue.push_back(path.to_owned());
                }
            }
        }
    }
    reached
}

impl ProjectGraph {
    #[doc = "# Errors\nRejects unsupported configuration, excessive requests, or an indexing failure."]
    pub fn new(config: &str, files: &Files<'_>) -> Result<Self, String> {
        let config: Value = serde_json::from_str(config)
            .map_err(|e| format!("expected strict JSON tsconfig: {e}"))?;
        let aliases = aliases(&config["compilerOptions"])?;
        let options = &config["compilerOptions"];
        let source_extensions = source_extensions(options)?;
        let runtime_alias = aliases
            .keys()
            .any(|prefix| "react/jsx-runtime".starts_with(prefix));
        let mut graph = Self {
            aliases,
            modules: BTreeMap::new(),
            indexed: 0,
            resolved: 0,
            unresolved: 0,
            test_files: 0,
            route_roots: BTreeSet::new(),
            reachable: BTreeSet::new(),
            inherited: config.get("extends").is_some(),
            react_jsx: !runtime_alias
                && options["jsx"] == "react-jsx"
                && [
                    "jsxImportSource",
                    "jsxFactory",
                    "jsxFragmentFactory",
                    "plugins",
                    "outFile",
                ]
                .iter()
                .all(|key| options.get(key).is_none()),
        };
        std::thread::scope(|scope| {
            std::thread::Builder::new()
                .stack_size(128 * 1024 * 1024)
                .spawn_scoped(scope, || graph.index(files, source_extensions))
                .map_err(|e| e.to_string())?
                .join()
                .map_err(|_| "project scan failed")?
        })?;
        let mut forward = BTreeMap::new();
        for (path, module) in &graph.modules {
            forward.insert(
                path.as_str(),
                module
                    .requests
                    .iter()
                    .filter_map(|r| r.target.as_deref())
                    .collect(),
            );
        }
        graph.reachable = closure(graph.route_roots.clone(), &forward);
        Ok(graph)
    }

    fn index(&mut self, files: &Files<'_>, source_extensions: bool) -> Result<(), String> {
        for (path, file) in files {
            if route(path) {
                self.route_roots.insert(path.clone());
            }
            if path.ends_with(".test.js") || path.ends_with(".spec.js") {
                self.test_files += 1;
            }
            let mut deps = Dependencies {
                source: file.path.to_owned(),
                ..Dependencies::default()
            };
            match requests(file) {
                Ok(edges) => {
                    self.indexed += 1;
                    for (kind, specifier) in edges {
                        if self.resolved + self.unresolved >= 100_000 {
                            return Err("project exceeds 100000 import requests".into());
                        }
                        let result =
                            resolve(files, &self.aliases, path, &specifier, source_extensions);
                        let (target, diagnostic) = match result {
                            Ok(key) => {
                                self.resolved += 1;
                                (Some(key), None)
                            }
                            Err(e) => {
                                self.unresolved += 1;
                                (None, Some(e))
                            }
                        };
                        deps.requests.push(Request {
                            kind,
                            specifier,
                            target,
                            diagnostic,
                        });
                    }
                }
                Err(e) => deps.diagnostic = Some(e),
            }
            self.modules.insert(path.clone(), deps);
        }
        Ok(())
    }

    pub(super) fn import(&self, path: &str, specifier: &str) -> Result<String, String> {
        let edge = self
            .modules
            .get(path)
            .and_then(|m| {
                m.requests
                    .iter()
                    .find(|r| r.kind == "import" && r.specifier == specifier)
            })
            .ok_or("missing static import in project graph")?;
        edge.target.clone().ok_or_else(|| {
            format!(
                "{}: {specifier}",
                edge.diagnostic.as_deref().unwrap_or("unresolved import")
            )
        })
    }

    #[must_use]
    pub const fn route_roots(&self) -> &BTreeSet<String> {
        &self.route_roots
    }

    #[must_use]
    pub fn affected(&self, other: &Self, mut changed: BTreeSet<String>) -> BTreeSet<String> {
        let mut reverse = BTreeMap::<&str, Vec<&str>>::new();
        for (path, before) in &self.modules {
            if let Some(after) = other.modules.get(path)
                && before.requests != after.requests
            {
                changed.insert(path.clone());
            }
        }
        for graph in [self, other] {
            if changed.contains("tsconfig.json") {
                changed.extend(graph.modules.keys().cloned());
            }
            for (path, module) in &graph.modules {
                for target in module.requests.iter().filter_map(|r| r.target.as_deref()) {
                    reverse.entry(target).or_default().push(path);
                }
            }
        }
        closure(changed, &reverse)
    }
}
