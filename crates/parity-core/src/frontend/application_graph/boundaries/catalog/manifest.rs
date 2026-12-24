use super::{BTreeMap, clean};
use serde::{
    Deserialize, Deserializer,
    de::{MapAccess, Visitor},
};
use std::fmt;

#[derive(Debug)]
enum Target {
    Path(String),
    Map(Vec<(String, Target)>),
    Blocked,
    Absent,
}

struct Ordered;
impl<'de> Visitor<'de> for Ordered {
    type Value = Target;
    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a package export path, condition map or null")
    }
    fn visit_str<E>(self, s: &str) -> Result<Target, E> {
        Ok(Target::Path(s.to_owned()))
    }
    fn visit_unit<E>(self) -> Result<Target, E> {
        Ok(Target::Blocked)
    }
    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Target, M::Error> {
        let mut entries = Vec::new();
        let mut seen = std::collections::BTreeSet::new();
        while let Some((k, v)) = map.next_entry::<String, Target>()? {
            if !seen.insert(k.clone()) || seen.len() > 1024 || k.len() > 512 {
                return Err(serde::de::Error::custom("ambiguous or oversized exports"));
            }
            entries.push((k, v));
        }
        Ok(Target::Map(entries))
    }
}
impl<'de> Deserialize<'de> for Target {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_any(Ordered)
    }
}

#[derive(Deserialize)]
pub(super) struct Manifest {
    pub name: String,
    pub version: String,
    #[serde(default)]
    dependencies: BTreeMap<String, String>,

    #[serde(default, rename = "peerDependencies")]
    peers: BTreeMap<String, String>,
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    main: Option<String>,
    #[serde(default)]
    module: Option<String>,
    #[serde(default = "absent")]
    exports: Target,
}

fn absent() -> Target {
    Target::Absent
}

fn subpath<'a>(map: &'a [(String, Target)], key: &str) -> Option<(&'a Target, Option<String>)> {
    if !map.iter().all(|(k, _)| k == "." || k.starts_with("./")) {
        return None;
    }
    if let Some((_, t)) = map.iter().find(|(k, _)| k == key) {
        return Some((t, None));
    }
    map.iter()
        .filter_map(|(k, t)| {
            let (prefix, suffix) = k.split_once('*')?;
            let part = key.strip_prefix(prefix)?.strip_suffix(suffix)?;
            (!part.is_empty() && !suffix.contains('*'))
                .then_some(((prefix.len(), k.len()), (t, Some(part.to_owned()))))
        })
        .max_by_key(|(rank, _)| *rank)
        .map(|(_, v)| v)
}

fn path(target: &Target, conditions: &[&str]) -> Option<String> {
    match target {
        Target::Path(p) => Some(p.strip_prefix("./")?.to_owned()),
        Target::Map(entries) => {
            if entries
                .iter()
                .any(|(k, _)| k.starts_with('.') || k.parse::<u32>().is_ok())
            {
                return None;
            }
            let (_, value) = entries
                .iter()
                .find(|(k, _)| k == "default" || conditions.contains(&k.as_str()))?;
            path(value, conditions)
        }
        Target::Blocked | Target::Absent => None,
    }
}

fn version(text: &str) -> Option<[u32; 3]> {
    let mut v = text.split('.');
    let nums = [
        v.next()?.parse().ok()?,
        v.next()?.parse().ok()?,
        v.next()?.parse().ok()?,
    ];
    (v.next().is_none() && format!("{}.{}.{}", nums[0], nums[1], nums[2]) == text).then_some(nums)
}

pub(super) fn accepts(spec: &str, release: &str) -> bool {
    let Some(v) = version(release) else {
        return false;
    };
    if spec == release {
        return true;
    }
    let Some(base) = spec.strip_prefix(['^', '~']).and_then(version) else {
        return false;
    };
    v >= base
        && v[0] == base[0]
        && (if spec.starts_with('~') {
            v[1] == base[1]
        } else {
            v[0] != 0 || v[1] == base[1] && (v[1] != 0 || v[2] == base[2])
        })
}

impl Manifest {
    pub fn valid(&self, name: &str) -> bool {
        self.name == name && version(&self.version).is_some()
    }
    pub fn allows(&self, other: &Self) -> bool {
        self.dependencies
            .get(&other.name)
            .or_else(|| self.peers.get(&other.name))
            .is_some_and(|s| accepts(s, &other.version))
    }

    pub fn esm(&self) -> bool {
        self.kind.as_deref() == Some("module")
    }
    pub fn resolve(&self, sub: &str, node: bool) -> Option<(String, bool)> {
        if matches!(&self.exports, Target::Absent) {
            let field = if !sub.is_empty() {
                sub
            } else if node {
                self.main.as_deref().unwrap_or("index.js")
            } else {
                self.module
                    .as_deref()
                    .or(self.main.as_deref())
                    .unwrap_or("index.js")
            };
            let p = field.strip_prefix("./").unwrap_or(field);
            return clean(p).then(|| (p.to_owned(), true));
        }
        let (target, part) = match &self.exports {
            Target::Map(m) if m.iter().any(|(k, _)| k.starts_with('.')) => {
                let key = if sub.is_empty() {
                    ".".to_owned()
                } else {
                    format!("./{sub}")
                };
                subpath(m, &key)?
            }
            t if sub.is_empty() => (t, None),
            _ => return None,
        };
        let conditions: &[&str] = if node {
            &["node", "import", "node-addons"]
        } else {
            &["import"]
        };
        let mut p = path(target, conditions)?;
        if let Some(part) = part {
            p = p.replace('*', &part);
        }
        clean(&p).then_some((p, false))
    }
}
