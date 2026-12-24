mod evaluate;
use super::{BTreeMap, BTreeSet, Serialize};
use crate::{frontend::parse_module, sha256};
use oxc_allocator::Allocator;
use oxc_semantic::SemanticBuilder;
use oxc_span::SourceType;
use serde_json::Value;

#[derive(Clone, Serialize)]
pub struct Dependency {
    name: String,
    version: String,
    entry: String,
    manifest_sha256: String,
    sha256: String,
    startup: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    blocked: Option<[u32; 2]>,
    work: evaluate::Work,
    exports: BTreeSet<String>,
    factories: BTreeMap<String, Factory>,
}

#[derive(Clone, Serialize)]
struct Factory {
    span: [u32; 2],
    work: evaluate::Work,
}

pub(super) fn component(s: &str) -> bool {
    !matches!(s, "" | "." | ".." | "node_modules")
        && !s.starts_with('.')
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

fn release(version: &str) -> bool {
    let mut parts = version.split('.');
    (0..3).all(|_| {
        parts.next().is_some_and(|v| {
            v == "0"
                || (!v.starts_with('0')
                    && v.bytes().all(|b| b.is_ascii_digit())
                    && v.parse::<u32>().is_ok())
        })
    }) && parts.next().is_none()
}

fn target(value: &Value) -> Option<&str> {
    let mut v = &value["exports"];
    if v.get(".").is_some() {
        if !v
            .as_object()?
            .keys()
            .all(|k| k == "." || k.starts_with("./"))
        {
            return None;
        }
        v = &v["."];
    }
    if let Some(m) = v.as_object() {
        if m.contains_key("import")
            && m.keys()
                .all(|k| matches!(k.as_str(), "types" | "require" | "import"))
        {
            v = &m["import"];
        }
        if let Some(map) = v.as_object() {
            if !map
                .keys()
                .all(|k| matches!(k.as_str(), "types" | "default"))
            {
                return None;
            }
            v = &map["default"];
        }
    }
    let path = v.as_str()?.strip_prefix("./")?;
    let extension = std::path::Path::new(path).extension()?.to_str();
    (path.len() <= 512
        && path.split('/').all(component)
        && (extension == Some("mjs") || (extension == Some("js") && value["type"] == "module")))
        .then_some(path)
}

impl Dependency {
    #[doc = "# Errors\nRequires a bounded package manifest with one unambiguous runtime ESM root under the import and default conditions."]
    pub fn entry(manifest: &str) -> Result<String, String> {
        if manifest.len() > 65536 {
            return Err("dependency manifest exceeds budget".into());
        }
        let value: Value = serde_json::from_str(manifest).map_err(|e| e.to_string())?;
        target(&value)
            .map(str::to_owned)
            .ok_or_else(|| "unsupported dependency ESM root export".into())
    }

    #[doc = "# Errors\nSupply the exact bytes at `Self::entry`. Rejects invalid modules and inputs outside the analysis limits. A parsed module may still have unsupported startup."]
    pub fn inspect(manifest: &str, source: &str) -> Result<Self, String> {
        let entry = Self::entry(manifest)?;
        let value: Value = serde_json::from_str(manifest).map_err(|e| e.to_string())?;
        let (name, version) = identity(&value)?;
        if source.len() > 65536 || crate::frontend::syntax_cost(source) > 32768 {
            return Err("dependency ESM entry exceeds budget".into());
        }
        let mut output = Self {
            name: name.into(),
            version: version.into(),
            entry,
            manifest_sha256: sha256(manifest.as_bytes()),
            sha256: sha256(source.as_bytes()),
            startup: "UNSUPPORTED",
            blocked: None,
            work: evaluate::Work::default(),
            exports: BTreeSet::new(),
            factories: BTreeMap::new(),
        };
        std::thread::scope(|scope| {
            std::thread::Builder::new()
                .stack_size(256 * 1024 * 1024)
                .spawn_scoped(scope, || {
                    let allocator = Allocator::default();
                    let parsed = parse_module(&allocator, source, SourceType::mjs());
                    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
                        return Err("invalid dependency ESM syntax".to_owned());
                    }
                    let checked = SemanticBuilder::new_compiler()
                        .with_build_nodes(true)
                        .build(&parsed.program);
                    if !checked.diagnostics.is_empty() {
                        return Err("invalid dependency ESM bindings".to_owned());
                    }
                    evaluate::check(&checked.semantic, &parsed.module_record, &mut output);
                    Ok(output)
                })
                .map_err(|e| e.to_string())?
                .join()
                .map_err(|_| "dependency analysis failed".to_owned())?
        })
    }
}

#[derive(Default, Serialize)]
pub(super) struct Registry {
    modules: BTreeMap<String, Dependency>,
    owners: BTreeMap<String, BTreeSet<String>>,
}

impl Registry {
    pub(super) fn names(&self) -> impl Iterator<Item = &str> {
        self.modules.keys().map(String::as_str)
    }
    pub(super) fn contains(&self, name: &str) -> bool {
        self.modules.contains_key(name)
    }

    pub(super) fn empty(&self) -> bool {
        self.modules.is_empty()
    }

    pub(super) fn build(
        deps: &[Dependency],
        manifests: &BTreeMap<String, &str>,
        root: Option<&str>,
        aliases: &BTreeMap<String, String>,
    ) -> Result<Self, String> {
        let mut r = Self::default();
        if deps.is_empty() {
            return Ok(r);
        }
        if deps.len() > 16 {
            return Err("dependency count exceeds 16".into());
        }
        for dep in deps {
            if aliases.keys().any(|a| dep.name.starts_with(a))
                || r.modules.insert(dep.name.clone(), dep.clone()).is_some()
            {
                return Err("ambiguous dependency binding".into());
            }
        }
        let mut inputs = manifests.clone();
        inputs.insert(
            String::new(),
            root.ok_or("dependency checks require a root package.json")?,
        );
        for (owner, raw) in inputs {
            let value: Value = serde_json::from_str(raw).map_err(|e| e.to_string())?;
            for name in r.modules.keys() {
                if value["name"] == *name {
                    return Err("dependency shadows a workspace".into());
                }
                if let Some(v) = value["dependencies"][name]
                    .as_str()
                    .filter(|v| !v.is_empty() && !v.starts_with("workspace:"))
                {
                    if v.strip_prefix(['^', '~']).unwrap_or(v) != r.modules[name].version {
                        return Err("dependency version must equal the declared exact release or range base".into());
                    }
                    r.owners
                        .entry(owner.clone())
                        .or_default()
                        .insert(name.clone());
                }
            }
        }
        if r.modules
            .keys()
            .any(|k| !r.owners.values().any(|set| set.contains(k)))
        {
            return Err("undeclared dependency binding".into());
        }
        Ok(r)
    }

    fn find(&self, path: &str, name: &str) -> Option<&Dependency> {
        let owner = if path.starts_with("__packages__/") {
            &path[..path.match_indices('/').nth(1)?.0]
        } else {
            ""
        };
        let dep = self.modules.get(name)?;
        (self.owners.get(owner)?.contains(name) && dep.startup == "MODEL_CHECKED").then_some(dep)
    }

    pub(super) fn linked(&self, path: &str, e: &super::super::Edge) -> bool {
        e.kind == "import"
            && e.target.is_none()
            && self
                .find(path, &e.specifier)
                .is_some_and(|d| e.names.iter().all(|n| d.exports.contains(n)))
    }

    pub(super) fn factory(&self, path: &str, name: &str, export: &str) -> bool {
        self.find(path, name)
            .is_some_and(|d| d.factories.contains_key(export))
    }
}

pub(super) fn identity(value: &Value) -> Result<(&str, &str), String> {
    let name = value["name"]
        .as_str()
        .filter(|s| {
            s.len() <= 214
                && !matches!(*s, "react" | "react-dom" | "next")
                && (component(s)
                    || s.strip_prefix('@')
                        .and_then(|s| s.split_once('/'))
                        .is_some_and(|(a, b)| component(a) && component(b)))
        })
        .ok_or("invalid or reserved dependency name")?;
    let version = value["version"]
        .as_str()
        .filter(|s| release(s))
        .ok_or("expected a numeric dependency release")?;
    Ok((name, version))
}
