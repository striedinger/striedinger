use super::{BTreeMap, BTreeSet, Files, Serialize, project};
use serde_json::Value;
use std::path::Path;

#[derive(Serialize)]
struct Package {
    #[serde(skip)]
    react_peer: bool,
    name: String,
    dependencies: BTreeSet<String>,
    exports: BTreeMap<String, String>,
}

#[derive(Default, Serialize)]
pub(super) struct Packages(BTreeMap<String, Package>);

fn clean(path: &str) -> bool {
    !path.is_empty()
        && project::safe(path)
        && path
            .split('/')
            .all(|s| !matches!(s, "" | "." | ".." | "node_modules"))
}

impl Package {
    fn parse(source: &str, root: bool) -> Result<Self, String> {
        let value: Value = serde_json::from_str(source).map_err(|e| e.to_string())?;
        let name = value["name"]
            .as_str()
            .filter(|s| clean(s) && *s != "react")
            .ok_or("invalid or reserved workspace name")?
            .to_owned();
        let dependencies = value["dependencies"]
            .as_object()
            .into_iter()
            .flatten()
            .filter(|(_, v)| *v == "workspace:*")
            .map(|(k, _)| k.clone())
            .collect();
        let mut exports = BTreeMap::new();
        if !root {
            let map = value["exports"]
                .as_object()
                .ok_or("expected an explicit package exports map")?;
            if map.len() > 128 {
                return Err("workspace export budget exceeded".into());
            }
            for (key, v) in map {
                let target = v
                    .as_str()
                    .and_then(|s| s.strip_prefix("./"))
                    .ok_or("expected a relative workspace export string")?;
                let wildcard = key.ends_with("/*");
                if key != "." && !key.starts_with("./")
                    || key.matches('*').count() != usize::from(wildcard)
                    || target.matches('*').count() != usize::from(wildcard)
                    || !clean(&target.replace('*', "x"))
                    || key != "." && !clean(&key[2..].replace('*', "x"))
                {
                    return Err("unsupported workspace export pattern".into());
                }
                exports.insert(key.clone(), target.to_owned());
            }
        }
        Ok(Self {
            react_peer: !root
                && matches!(
                    value["peerDependencies"]["react"].as_str(),
                    Some("19.3.1" | "^19.3.1" | "^19.0.0")
                )
                && value["dependencies"].get("react").is_none()
                && value["optionalDependencies"].get("react").is_none()
                && value["peerDependenciesMeta"].get("react").is_none()
                && value["devDependencies"]
                    .get("react")
                    .is_none_or(|v| matches!(v.as_str(), Some("19.3.1" | "^19.3.1"))),
            name,
            dependencies,
            exports,
        })
    }

    fn target(&self, spec: &str) -> Option<String> {
        let path = if self.name == spec {
            ".".to_owned()
        } else {
            let suffix = spec.strip_prefix(&self.name)?.strip_prefix('/')?;
            if !clean(suffix) {
                return None;
            }
            format!("./{suffix}")
        };
        if let Some(target) = self.exports.get(&path) {
            return Some(target.clone());
        }
        let (prefix, pattern) = self
            .exports
            .iter()
            .filter_map(|(k, v)| Some((k.strip_suffix('*')?, v)))
            .filter(|(k, _)| path.starts_with(k))
            .max_by_key(|(k, _)| k.len())?;
        let segment = path.strip_prefix(prefix)?;
        clean(segment).then(|| pattern.replace('*', segment))
    }
}

impl Packages {
    pub fn new(manifests: &BTreeMap<String, &str>) -> Result<Self, String> {
        if manifests.len() > 128 || (!manifests.is_empty() && !manifests.contains_key("")) {
            return Err("expected a root and at most 127 workspace packages".into());
        }
        let mut packages = BTreeMap::new();
        let mut names = BTreeSet::new();
        for (dir, source) in manifests {
            if !dir.is_empty()
                && (!clean(dir)
                    || !dir.starts_with("__packages__/")
                    || dir.matches('/').count() != 1)
            {
                return Err("expected direct workspace directories".into());
            }
            let package = Package::parse(source, dir.is_empty())?;
            if !names.insert(package.name.clone()) {
                return Err("duplicate package name".into());
            }
            packages.insert(dir.clone(), package);
        }
        Ok(Self(packages))
    }

    pub fn react_peer(&self, path: &str) -> bool {
        self.owner(path)
            .and_then(|dir| self.0.get(dir))
            .is_some_and(|p| p.react_peer)
    }

    pub fn owner<'a>(&self, path: &'a str) -> Option<&'a str> {
        if self.0.is_empty() || !path.starts_with("__packages__/") {
            return Some("");
        }
        let end = path.match_indices('/').nth(1)?.0;
        let dir = &path[..end];
        self.0.contains_key(dir).then_some(dir)
    }

    pub fn resolve(&self, files: &Files<'_>, path: &str, spec: &str) -> Option<String> {
        let caller = self.0.get(self.owner(path)?)?;
        let mut targets = self
            .0
            .iter()
            .filter(|(dir, pkg)| {
                !dir.is_empty()
                    && (caller.name == pkg.name || caller.dependencies.contains(&pkg.name))
            })
            .filter_map(|(dir, pkg)| Some(format!("{dir}/{}", pkg.target(spec)?)));
        let target = targets.next()?;
        if targets.next().is_some() {
            return None;
        }
        let path = Path::new(&target);
        let ext = match path.extension()?.to_str()? {
            "ts" | "tsx" | "jsx" | "js" => "js",
            "mts" | "mjs" => "mjs",
            _ => return None,
        };
        let key = path.with_extension(ext).to_str()?.to_owned();
        (files.get(&key)?.path == target).then_some(key)
    }
}
