mod module;

use super::{ApplicationRuntime, BTreeMap, BTreeSet, Serialize, dependency, project};
use crate::sha256;
use module::{Export, Module};
use serde_json::Value;

#[derive(Default, Clone, Copy)]
pub struct ApplicationLinks<'a> {
    pub runtime: ApplicationRuntime<'a>,
    pub interfaces: &'a [EsmInterface],
    pub bundler_urls: bool,
    pub node_builtins: bool,
    pub parameter_domains: Option<&'a BTreeMap<String, BTreeMap<String, String>>>,
}

#[derive(Clone, Serialize)]
pub struct EsmInterface {
    package: String,
    version: String,
    specifier: String,
    entry: String,
    manifest_sha256: String,
    files: BTreeMap<String, String>,
    namespaces: BTreeMap<String, BTreeMap<String, Leaf>>,
}

#[derive(Clone, Serialize)]
struct Leaf {
    path: String,
    span: [u32; 2],
    kind: &'static str,
}

fn target(manifest: &Value, subpath: &str) -> Option<String> {
    if !subpath.split('/').all(dependency::component) {
        return None;
    }
    let exports = manifest["exports"].as_object()?;
    if !exports.keys().all(|k| k == "." || k.starts_with("./")) {
        return None;
    }
    let export = exports.get(&format!("./{subpath}"))?;
    let import = if let Some(map) = export.as_object() {
        if !map
            .keys()
            .all(|k| matches!(k.as_str(), "types" | "import" | "require" | "default"))
        {
            return None;
        }
        if map.contains_key("default") && map.get("default") != map.get("import") {
            return None;
        }
        map.get("import")?
    } else {
        export
    };
    let path = if let Some(map) = import.as_object() {
        if !map
            .keys()
            .all(|k| matches!(k.as_str(), "types" | "default"))
        {
            return None;
        }
        map.get("default")?
    } else {
        import
    };
    let name = path.as_str()?.strip_prefix("./")?;
    (name.len() <= 512
        && std::path::Path::new(name)
            .extension()
            .is_some_and(|ext| ext == "mjs")
        && name.split('/').all(dependency::component))
    .then(|| name.to_owned())
}

fn relative(path: &str, request: &str) -> Option<String> {
    let file = project::request_path(&BTreeMap::new(), path, request).ok()?;
    (file.len() <= 512
        && std::path::Path::new(&file)
            .extension()
            .is_some_and(|ext| ext == "mjs")
        && file.split('/').all(dependency::component))
    .then_some(file)
}

struct Graph<F> {
    read: F,
    modules: BTreeMap<String, Module>,
    remaining: usize,
}

impl<F: FnMut(&str) -> Result<String, String>> Graph<F> {
    fn load(&mut self, path: &str) -> Result<&Module, String> {
        if !self.modules.contains_key(path) {
            if self.modules.len() >= 128 {
                return Err("ESM interface module limit exceeded".into());
            }
            let text = (self.read)(path)?;
            self.remaining = self
                .remaining
                .checked_sub(text.len())
                .ok_or("ESM interface byte limit exceeded")?;
            self.modules.insert(path.to_owned(), Module::parse(&text)?);
        }
        Ok(&self.modules[path])
    }

    fn leaf(&mut self, mut path: String, mut name: String) -> Result<Option<Leaf>, String> {
        for _ in 0..8 {
            match self.load(&path)?.exports.get(&name) {
                Some(Export::Component(span, kind)) => {
                    return Ok(Some(Leaf {
                        path,
                        span: *span,
                        kind,
                    }));
                }
                Some(Export::Forward(request, original)) => {
                    let Some(next) = relative(&path, request) else {
                        return Ok(None);
                    };
                    path = next;
                    name.clone_from(original);
                }
                _ => return Ok(None),
            }
        }
        Ok(None)
    }

    fn inspect(&mut self, result: &mut EsmInterface) -> Result<(), String> {
        let requests = self.load(&result.entry)?.exports.clone();
        for (key, export) in requests {
            let Export::Namespace(request) = export else {
                continue;
            };
            let Some(file) = relative(&result.entry, &request) else {
                continue;
            };
            let names = self
                .load(&file)?
                .exports
                .keys()
                .cloned()
                .collect::<Vec<_>>();
            let mut members = BTreeMap::new();
            for name in names {
                if let Some(leaf) = self.leaf(file.clone(), name.clone())? {
                    members.insert(name, leaf);
                }
            }
            if !members.is_empty() {
                result.namespaces.insert(key, members);
            }
        }
        if result.namespaces.is_empty() {
            return Err("no supported ESM component namespaces".into());
        }
        result.files = self
            .modules
            .iter()
            .map(|(p, m)| (p.clone(), m.digest.clone()))
            .collect();
        Ok(())
    }
}

impl EsmInterface {
    #[doc = "# Errors\nRequires a bounded exact ESM subpath and immutable package-relative source reads. Rejects malformed, unresolvable or unsupported interfaces."]
    pub fn inspect(
        manifest: &str,
        subpath: &str,
        read: impl FnMut(&str) -> Result<String, String> + Send,
    ) -> Result<Self, String> {
        if manifest.len() > 65536 || subpath.len() > 256 {
            return Err("interface manifest or subpath too large".into());
        }
        let json: Value = serde_json::from_str(manifest).map_err(|e| e.to_string())?;
        let (package, version) = dependency::identity(&json)?;
        let mut result = Self {
            package: package.to_owned(),
            version: version.to_owned(),
            specifier: format!("{package}/{subpath}"),
            entry: target(&json, subpath).ok_or("expected exact ESM import subpath")?,
            manifest_sha256: sha256(manifest.as_bytes()),
            files: BTreeMap::new(),
            namespaces: BTreeMap::new(),
        };
        let mut graph = Graph {
            read,
            modules: BTreeMap::new(),
            remaining: 4 * 1024 * 1024,
        };
        std::thread::scope(|scope| {
            std::thread::Builder::new()
                .stack_size(64 * 1024 * 1024)
                .spawn_scoped(scope, || graph.inspect(&mut result))
                .map_err(|e| e.to_string())?
                .join()
                .map_err(|_| "ESM interface analysis failed".to_owned())?
        })?;
        Ok(result)
    }
}

#[derive(Default, Serialize)]
pub(super) struct Interfaces {
    modules: BTreeMap<String, EsmInterface>,
    owners: BTreeMap<String, BTreeSet<String>>,
}

impl Interfaces {
    pub(super) fn names(&self) -> impl Iterator<Item = &str> {
        self.modules.values().map(|m| m.package.as_str())
    }
    pub fn empty(&self) -> bool {
        self.modules.is_empty()
    }

    pub fn build(
        inputs: &[EsmInterface],
        manifests: &BTreeMap<String, &str>,
        root: Option<&str>,
        aliases: &BTreeMap<String, String>,
        dependencies: &dependency::Registry,
    ) -> Result<Self, String> {
        let mut result = Self::default();
        if inputs.is_empty() {
            return Ok(result);
        }
        if inputs.len() > 16 {
            return Err("too many ESM interfaces".into());
        }
        let mut owners = manifests.clone();
        owners.insert(
            String::new(),
            root.ok_or("interfaces require a package manifest")?,
        );
        let mut snapshots = BTreeMap::new();
        let manifest = String::from("package.json");
        for input in inputs {
            let spec = &input.specifier;
            if dependencies.contains(&input.package)
                || aliases.keys().any(|a| spec.starts_with(a))
                || result.modules.insert(spec.clone(), input.clone()).is_some()
            {
                return Err("ambiguous interface binding".into());
            }
            for (path, digest) in input
                .files
                .iter()
                .chain(std::iter::once((&manifest, &input.manifest_sha256)))
            {
                if snapshots
                    .insert((&input.package, path.clone()), digest)
                    .is_some_and(|old| old != digest)
                {
                    return Err("conflicting package snapshots".into());
                }
            }
        }
        for (owner, text) in owners {
            let value: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
            for (spec, input) in &result.modules {
                if value["name"] == input.package {
                    return Err("interface shadows workspace".into());
                }
                if let Some(v) = value["dependencies"][&input.package].as_str() {
                    if v.strip_prefix(['^', '~']).unwrap_or(v) != input.version {
                        return Err("interface version mismatch".into());
                    }
                    result
                        .owners
                        .entry(owner.clone())
                        .or_default()
                        .insert(spec.clone());
                }
            }
        }
        if result
            .modules
            .keys()
            .any(|spec| !result.owners.values().any(|set| set.contains(spec)))
        {
            return Err("undeclared interface".into());
        }
        Ok(result)
    }

    fn find(&self, path: &str, spec: &str) -> Option<&EsmInterface> {
        let owner = if path.starts_with("__packages__/") {
            &path[..path.match_indices('/').nth(1)?.0]
        } else {
            ""
        };
        self.owners
            .get(owner)?
            .contains(spec)
            .then(|| self.modules.get(spec))?
    }

    pub fn linked(&self, path: &str, edge: &super::super::Edge) -> bool {
        edge.kind == "import"
            && edge.target.is_none()
            && !edge.names.is_empty()
            && self
                .find(path, &edge.specifier)
                .is_some_and(|m| edge.names.iter().all(|n| m.namespaces.contains_key(n)))
    }

    pub fn component(
        &self,
        path: &str,
        spec: &str,
        name: &str,
        key: &str,
    ) -> Option<(String, [u32; 2])> {
        let m = self.find(path, spec)?;
        let leaf = m.namespaces.get(name)?.get(key)?;
        Some((format!("{}/{}", m.package, leaf.path), leaf.span))
    }
}
