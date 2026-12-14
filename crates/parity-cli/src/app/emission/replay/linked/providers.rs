use super::{BTreeMap, BTreeSet, Json, Snapshot, json, sha256};
use crate::app::emission::compiler;
use parity_core::{package_target, render_requests};

pub(super) const CN: &str = "04f9da6c9fa347ad918199a5f43a7894a1babf73c9d9a4ad61503f49cdd93ed1";

struct Package {
    sources: [Snapshot; 2],
    outputs: [Snapshot; 2],
}

impl Package {
    fn load(name: &str, commits: &[String; 2]) -> Option<Self> {
        if name.len() > 64
            || !name.starts_with(|c: char| c.is_ascii_alphanumeric())
            || !name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b))
        {
            return None;
        }
        let [a, b] = commits.each_ref().map(|id| {
            if !matches!(id.len(), 40 | 64) || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            let s = Snapshot::revision(".", &format!("{id}:packages/{name}")).ok()?;
            (s.package.is_some() && s.files.len() <= 256).then_some(s)
        });
        let sources = [a?, b?];
        let (outputs, _) = compiler::pair(&sources, &mut json!({}), false, None).ok()?;
        Some(Self { sources, outputs })
    }

    fn get(&self, side: usize, package: &str, key: &str) -> Option<Provider> {
        let manifest = self.sources[side].package.as_deref()?;
        let source = package_target(manifest, package, key)?;
        let (runtime, f) = self.sources[side]
            .files
            .iter()
            .find(|(_, f)| f.path == source)?;
        let file = self.outputs[side].files.get(runtime)?;
        let text = file.source().ok()?.text;
        let requests = render_requests(text)?;
        if requests
            .iter()
            .any(|k| k.starts_with('.') || k.len() > 1024)
        {
            return None;
        }
        let id = format!("{package}/{runtime}");
        let evidence = json!({"id":id,"manifest_sha256":sha256(manifest.as_bytes()),"source":source,
            "source_sha256":f.digest,"sha256":file.digest,"requests":requests});
        Some(Provider {
            id,
            text: text.to_owned(),
            requests,
            evidence,
        })
    }
}

pub(super) struct Provider {
    pub id: String,
    pub text: String,
    pub requests: BTreeSet<String>,
    pub evidence: Json,
}

pub(super) struct Providers {
    commits: [String; 2],
    packages: BTreeMap<String, Option<Package>>,
    cn: Option<String>,
}

impl Providers {
    pub fn new(origin: &Json) -> Self {
        Self {
            commits: ["commit", "candidate"]
                .map(|k| origin[k].as_str().unwrap_or_default().to_owned()),
            packages: BTreeMap::new(),
            cn: None,
        }
    }

    pub fn get(&mut self, side: usize, specifier: &str) -> Option<Provider> {
        if specifier == "cnfast" {
            if self.cn.is_none() {
                let path = super::super::workspace()
                    .ok()?
                    .join("node_modules/.pnpm/cnfast@0.2.0/node_modules/cnfast/dist/index.mjs");
                let text = std::fs::read_to_string(path).ok()?;
                if sha256(text.as_bytes()) != CN {
                    return None;
                }
                self.cn = Some(text);
            }
            return Some(Provider {
                id: specifier.to_owned(),
                text: self.cn.clone()?,
                requests: BTreeSet::new(),
                evidence: json!({"id":specifier,"sha256":CN,"requests":[]}),
            });
        }
        let tail = specifier.strip_prefix("@workspace/")?;
        let (name, key) = tail
            .split_once('/')
            .map_or((tail, ".".to_owned()), |(n, k)| (n, format!("./{k}")));
        if !self.packages.contains_key(name) && self.packages.len() >= 4 {
            return None;
        }
        let p = self
            .packages
            .entry(name.to_owned())
            .or_insert_with(|| Package::load(name, &self.commits))
            .as_ref()?;
        p.get(side, &format!("@workspace/{name}"), &key)
    }
}
