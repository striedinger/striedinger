pub(super) mod graph;
mod host;
mod manifest;

use super::super::Edge;
use super::{
    BTreeMap, BTreeSet, BoundaryModule, CompiledProject, Serialize, Value, dependency,
    framework::Profile, project,
};
use graph::Graph;
use manifest::Manifest;

#[derive(Serialize, Clone)]
pub(super) struct Receipt {
    rule: &'static str,
    entry: String,
    bindings: BTreeMap<String, String>,
}
impl Receipt {
    fn new(rule: &'static str, entry: &str) -> Self {
        Self {
            rule,
            entry: entry.to_owned(),
            bindings: BTreeMap::new(),
        }
    }
}

fn extension(path: &str) -> Option<&str> {
    std::path::Path::new(path).extension()?.to_str()
}

fn clean(path: &str) -> bool {
    path.len() <= 1024
        && path
            .split('/')
            .all(|s| dependency::component(s.strip_prefix('@').unwrap_or(s)))
}

fn package(spec: &str) -> Option<(&str, &str)> {
    if !clean(spec) {
        return None;
    }
    let mut parts = spec.split('/');
    let first = parts.next()?;
    let size = if first.starts_with('@') {
        first.len() + 1 + parts.next()?.len()
    } else {
        first.len()
    };
    let name = &spec[..size];
    (size <= 214).then_some((name, spec.get(size + 1..).unwrap_or("")))
}

struct Linker<'a, F> {
    graph: Graph<F>,
    owners: BTreeMap<String, Value>,
    aliases: &'a BTreeMap<String, String>,
    assets: &'a BTreeMap<String, String>,
    layout: Option<(String, String)>,
    profile: Profile,
    urls: bool,
    reserved: BTreeSet<String>,
}

impl<F: FnMut(&str) -> Result<Option<String>, String>> Linker<'_, F> {
    fn declared(&mut self, owner: &str, name: &str) -> Option<()> {
        if self.reserved.contains(name) {
            return None;
        }
        let manifest = self.graph.manifest(name)?;
        let value = self.owners.get(owner)?;
        let bound = value["dependencies"]
            .get(name)
            .or_else(|| value["devDependencies"].get(name))
            .or_else(|| value["peerDependencies"].get(name));
        if let Some(spec) = bound {
            return manifest::accepts(spec.as_str()?, &manifest.version).then_some(());
        }
        let workspace = self.graph.source("package.json")?;
        let root: Value = serde_json::from_str(&workspace).ok()?;
        manifest::accepts(root["devDependencies"][name].as_str()?, &manifest.version).then_some(())
    }

    fn asset(&self, path: &str, owner: &str, edge: &Edge, names: &[String]) -> Option<Receipt> {
        let target = project::request_path(&BTreeMap::new(), path, &edge.specifier).ok()?;
        if owner.is_empty() && target.starts_with("__packages__/")
            || !owner.is_empty() && !target.strip_prefix(owner)?.starts_with('/')
        {
            return None;
        }
        let digest = self.assets.get(&target)?;
        let rule = match edge.kind {
            "import"
                if edge.side_effect_only
                    && extension(&target) == Some("css")
                    && names.is_empty() =>
            {
                "css_effect"
            }
            "import" | "json" if extension(&target) == Some("json") && names == ["default"] => {
                "json_default"
            }
            "module_url" if self.urls && extension(&target) == Some("txt") => "asset_url",
            _ => return None,
        };
        let mut receipt = Receipt::new(rule, &target);
        receipt.bindings.insert("sha256".into(), digest.clone());
        Some(receipt)
    }

    fn link(&mut self, path: &str, owner: &str, edge: &Edge, names: &[String]) -> Option<Receipt> {
        let spec = &edge.specifier;
        if edge.target.is_some() || self.aliases.keys().any(|a| spec.starts_with(a)) {
            return None;
        }
        if spec.starts_with('.') {
            return self.asset(path, owner, edge, names);
        }
        let (name, _) = package(spec)?;
        self.declared(owner, name)?;
        let file = self.graph.entry(spec, false)?;
        if edge.kind == "json" && extension(&file) == Some("json") && names == ["default"] {
            serde_json::from_str::<Value>(&self.graph.source(&file)?).ok()?;
            return Some(Receipt::new("package_json", &file));
        }
        if edge.kind == "module_url"
            && self.urls
            && file == *spec
            && extension(&file) == Some("mjs")
        {
            return Some(Receipt::new("package_url", &file));
        }
        if !matches!(edge.kind, "dynamic" | "import") || !self.graph.script(&file) {
            return None;
        }
        if matches!(
            file.as_str(),
            "next/root-params.js" | "next/font/google/index.js"
        ) || matches!(spec.as_str(), "next/root-params" | "next/font/google")
        {
            if !matches!(
                (spec.as_str(), file.as_str()),
                ("next/root-params", "next/root-params.js")
                    | ("next/font/google", "next/font/google/index.js")
            ) {
                return None;
            }
            if edge.kind != "import" || !self.profile.next || !owner.is_empty() {
                return None;
            }
            return host::virtual_export(&mut self.graph, &file, names, self.layout.as_ref());
        }
        let mut proof = Receipt::new(
            if edge.kind == "dynamic" {
                "dynamic_entry"
            } else {
                "package_import"
            },
            &file,
        );
        for key in names {
            let graph::Resolution::Found(provider, _) = self.graph.binding(&file, key, 0)? else {
                return None;
            };
            proof.bindings.insert(key.clone(), provider);
        }
        Some(proof)
    }

    fn module(&mut self, path: &str, owner: &str, module: &mut BoundaryModule, source: &str) {
        let mut urls = vec![];
        let required: BTreeMap<_, _> = module
            .requests
            .iter()
            .filter(|r| !r.names.is_empty())
            .map(|r| (r.specifier.as_str(), r.names.as_slice()))
            .collect();
        for c in &mut module.checks {
            if c.status != "UNSUPPORTED" || c.kind != "module" {
                continue;
            }
            let receipt = match c.reason {
                "unresolved_or_external" | "module_url" => {
                    let Some(edge) = c.request.and_then(|i| module.requests.get(i)) else {
                        continue;
                    };
                    if edge.kind == "module_url"
                        && module.barriers.contains("dynamic_code_or_commonjs")
                    {
                        continue;
                    }
                    let names = if matches!(edge.kind, "dynamic" | "module_url") {
                        &[][..]
                    } else {
                        required
                            .get(edge.specifier.as_str())
                            .copied()
                            .unwrap_or_default()
                    };
                    self.link(path, owner, edge, names)
                }
                "import_meta"
                    if self.profile.node_builtins
                        && extension(path) == Some("mjs")
                        && !module.barriers.contains("dynamic_code_or_commonjs") =>
                {
                    host::metadata(source, |spec| {
                        let (name, _) = package(spec)?;
                        if self.aliases.keys().any(|a| spec.starts_with(a)) {
                            return None;
                        }
                        self.declared(owner, name)?;
                        self.graph.entry(spec, true)
                    })
                }
                _ => None,
            };
            if let Some(receipt) = receipt {
                if receipt.rule == "asset_url" {
                    urls.push(receipt.entry.clone());
                }
                c.status = "MODEL_CHECKED";
                c.reason = "snapshot_link";
                c.link = Some(receipt);
            }
        }
        if !urls.is_empty() && !module.checks.iter().any(|c| c.reason == "module_url") {
            for c in &mut module.checks {
                if c.kind == "module" && c.reason == "unresolved_module_url" {
                    let mut receipt = Receipt::new("asset_set", path);
                    for url in &urls {
                        receipt
                            .bindings
                            .insert(url.clone(), self.assets[url].clone());
                    }
                    c.status = "MODEL_CHECKED";
                    c.reason = "snapshot_link";
                    c.link = Some(receipt);
                }
            }
        }
    }
}

impl CompiledProject<'_> {
    #[doc = "# Errors\nConsumes a compiled application and immutable package-relative UTF-8 reads. Supply the original package manifests and only validated local JSON, CSS and text asset hashes. Rejects I/O failures, repeated linking and exhausted package budgets."]
    pub fn link_packages(
        mut self,
        manifests: &BTreeMap<String, &str>,
        assets: &BTreeMap<String, String>,
        read: impl FnMut(&str) -> Result<Option<String>, String> + Send,
    ) -> Result<Self, String> {
        if self.package_files.is_some() {
            return Err("already linked".into());
        }
        let profile = self.host.ok_or("requires application mode")?;
        let owners = manifests
            .iter()
            .map(|(k, s)| serde_json::from_str(s).map(|v: Value| (k.clone(), v)))
            .collect::<Result<BTreeMap<_, _>, _>>()
            .map_err(|e| e.to_string())?;
        let mut reserved = owners
            .values()
            .filter_map(|m| m["name"].as_str().map(str::to_owned))
            .collect::<BTreeSet<_>>();
        reserved.extend(
            self.dependencies
                .names()
                .chain(self.interfaces.names())
                .map(str::to_owned),
        );
        std::thread::scope(|scope| {
            std::thread::Builder::new()
                .stack_size(256 * 1024 * 1024)
                .spawn_scoped(scope, move || {
                    let mut linker = Linker {
                        graph: Graph::new(read),
                        owners,
                        aliases: &self.aliases,
                        assets,
                        layout: host::root_param(&self.sources),
                        profile,
                        urls: self.urls,
                        reserved,
                    };
                    for (path, module) in &mut self.modules {
                        let owner = self.packages.owner(path).ok_or("missing package owner")?;
                        linker.module(path, owner, module, self.sources[path].text);
                        if let Some(error) = linker.graph.failed {
                            return Err(error);
                        }
                    }
                    self.package_files = Some(linker.graph.files);
                    Ok(self)
                })
                .map_err(|e| e.to_string())?
                .join()
                .map_err(|_| "package analysis failed".to_owned())?
        })
    }
}
