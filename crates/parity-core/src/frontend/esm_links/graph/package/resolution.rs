use super::{Files, relative};
use crate::sha256;
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{Error, MapAccess, Visitor},
};
use std::{collections::BTreeSet, fmt};

const LIMIT: usize = 128;

#[derive(Deserialize)]
struct Manifest {
    exports: Target,
}

enum Target {
    File(String),
    Map(Vec<(String, Target)>),
}

struct Decoder;

impl<'de> Deserialize<'de> for Target {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_any(Decoder)
    }
}

impl<'de> Visitor<'de> for Decoder {
    type Value = Target;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a literal ESM target, subpath map or ordered conditions")
    }

    fn visit_str<E: Error>(self, value: &str) -> Result<Target, E> {
        Ok(Target::File(value.to_owned()))
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Target, M::Error> {
        let mut seen = BTreeSet::new();
        let mut entries = vec![];
        while let Some((key, value)) = map.next_entry::<String, Target>()? {
            if entries.len() == LIMIT || !seen.insert(key.clone()) {
                return Err(Error::custom("duplicate or excessive export keys"));
            }
            entries.push((key, value));
        }
        if entries.is_empty() {
            return Err(Error::custom("empty export map"));
        }
        Ok(Target::Map(entries))
    }
}

#[derive(Serialize)]
pub struct PackageEntry {
    pub subpath: String,
    key: String,
    condition: Option<String>,
    target: String,
    pub(super) source: String,
    runtime: String,
    emitted_sha256: [String; 2],
}

type Branches<'a> = Vec<(Option<&'a str>, &'a str)>;

fn branches(target: &Target) -> Result<Branches<'_>, String> {
    match target {
        Target::File(s) => Ok(vec![(None, s)]),
        Target::Map(rows) => {
            if rows.last().is_none_or(|(name, _)| name != "default") {
                return Err("conditional exports require a final default".into());
            }
            rows.iter()
                .map(|(name, value)| {
                    let Target::File(path) = value else {
                        return Err("nested export conditions".into());
                    };
                    if !name.starts_with(|c: char| c.is_ascii_alphabetic())
                        || name.len() > 64
                        || !name
                            .bytes()
                            .all(|c| c.is_ascii_alphanumeric() || b"-_".contains(&c))
                    {
                        return Err(format!("invalid export condition {name}"));
                    }
                    Ok((Some(name.as_str()), path.as_str()))
                })
                .collect()
        }
    }
}

fn split(pattern: &str) -> Result<(&str, &str), String> {
    let (start, end) = pattern.split_once('*').ok_or("missing export wildcard")?;
    if !start.ends_with('/') || end.contains('*') || end.contains('/') {
        return Err(format!("unsupported package pattern {pattern}"));
    }
    relative(&pattern.replace('*', "entry"))?;
    Ok((start, end))
}

fn capture<'a>(path: &'a str, start: &str, end: &str) -> Option<&'a str> {
    path.strip_prefix(start)?
        .strip_suffix(end)
        .filter(|s| !s.is_empty())
}

struct Rule<'a> {
    key: &'a str,
    pattern: Option<(&'a str, &'a str)>,
    targets: Branches<'a>,
}

impl<'a> Rule<'a> {
    fn parse(key: &'a str, target: &'a Target) -> Result<Self, String> {
        let pattern = if key.contains('*') {
            Some(split(key)?)
        } else {
            if key != "." {
                relative(key)?;
            }
            None
        };
        let targets = branches(target)?;
        for (_, path) in &targets {
            if pattern.is_some() {
                let (_, tail) = split(path)?;
                if !matches!(tail, ".ts" | ".js" | ".mts" | ".mjs" | ".tsx" | ".jsx") {
                    return Err(format!("unsupported wildcard target {path}"));
                }
            } else {
                relative(path)?;
            }
        }
        Ok(Self {
            key,
            pattern,
            targets,
        })
    }

    fn enumerate(&self, files: [&Files<'_>; 2], keys: &mut BTreeSet<String>) -> Result<(), String> {
        if self.pattern.is_none() {
            keys.insert(self.key.to_owned());
        } else {
            for (_, target) in &self.targets {
                let (start, end) = split(target)?;
                for f in files.iter().flat_map(|tree| tree.values()) {
                    if let Some(part) = capture(f.path, &start[2..], end) {
                        relative(&format!("./{part}"))?;
                        let key = self.key.replace('*', part);
                        relative(&key)?;
                        keys.insert(key);
                        if keys.len() > LIMIT {
                            return Err("too many expanded subpaths".into());
                        }
                    }
                }
            }
        }
        Ok(())
    }

    fn matched<'s>(&self, key: &'s str) -> Option<((usize, usize), &'s str)> {
        if let Some((start, end)) = self.pattern {
            Some(((start.len(), self.key.len()), capture(key, start, end)?))
        } else {
            (self.key == key).then_some(((usize::MAX, 0), ""))
        }
    }
}

pub(super) struct Plan {
    pub extended: bool,
    pub entries: Vec<PackageEntry>,
}

fn rules(exports: &Target) -> Result<Vec<Rule<'_>>, String> {
    match exports {
        Target::Map(items) if items.iter().any(|(key, _)| key.starts_with('.')) => items
            .iter()
            .map(|(key, target)| Rule::parse(key, target))
            .collect(),
        root => Ok(vec![Rule::parse(".", root)?]),
    }
}

fn matched<'a, 'b>(rules: &'a [Rule<'b>], key: &str) -> Result<(&'a Rule<'b>, String), String> {
    let (_, rule, part) = rules
        .iter()
        .filter_map(|rule| {
            let (rank, part) = rule.matched(key)?;
            Some((rank, rule, part))
        })
        .max_by_key(|(rank, _, _)| *rank)
        .ok_or("no matching export")?;
    if !part.is_empty() {
        relative(&format!("./{part}"))?;
    }
    Ok((rule, part.to_owned()))
}

#[must_use]
pub fn package_target(manifest: &str, package: &str, key: &str) -> Option<String> {
    resolve_target(manifest, package, key).ok()
}

fn resolve_target(manifest: &str, package: &str, key: &str) -> Result<String, String> {
    #[derive(Deserialize)]
    struct Named {
        name: String,
        exports: Target,
    }
    if manifest.len() > 65536 || !manifest.trim_start().starts_with('{') {
        return Err("invalid package manifest".into());
    }
    if key != "." {
        relative(key)?;
    }
    let named: Named = serde_json::from_str(manifest).map_err(|e| e.to_string())?;
    if named.name != package {
        return Err("package name mismatch".into());
    }
    let rules = rules(&named.exports)?;
    let (rule, part) = matched(&rules, key)?;
    let [(None, path)] = rule.targets.as_slice() else {
        return Err("conditional render entry".into());
    };
    let target = path.replace('*', &part);
    let name = relative(&target)?;
    super::runtime_path(name)?;
    Ok(name.into())
}

fn resolve(
    key: &str,
    rules: &[Rule<'_>],
    files: [&Files<'_>; 2],
    entries: &mut Vec<PackageEntry>,
) -> Result<(), String> {
    let (rule, part) = matched(rules, key)?;
    for &(condition, target) in &rule.targets {
        if entries.len() == LIMIT {
            return Err("more than 128 package export cases".into());
        }
        let path = target.replace('*', &part);
        let source = relative(&path)?;
        let runtime = super::runtime_path(source)?;
        let [a, b] = files.map(|tree| {
            tree.get(&runtime)
                .filter(|f| f.path == source)
                .and_then(|f| f.text)
                .ok_or_else(|| format!("missing package target {path} for {key}"))
        });
        entries.push(PackageEntry {
            subpath: key.into(),
            key: rule.key.into(),
            condition: condition.map(str::to_owned),
            target: target.into(),
            source: source.into(),
            runtime,
            emitted_sha256: [sha256(a?.as_bytes()), sha256(b?.as_bytes())],
        });
    }
    Ok(())
}

pub(super) fn plan(manifest: &str, files: [&Files<'_>; 2]) -> Result<Plan, String> {
    if manifest.len() > 65536 || !manifest.trim_start().starts_with('{') {
        return Err("expected a package object up to 64 KiB".into());
    }
    if files.iter().any(|m| m.is_empty() || m.len() > 256) {
        return Err("expected 1 to 256 package modules".into());
    }
    let manifest: Manifest =
        serde_json::from_str(manifest).map_err(|e| format!("invalid package export map: {e}"))?;
    let rules = rules(&manifest.exports)?;
    if rules.iter().map(|rule| rule.targets.len()).sum::<usize>() > LIMIT {
        return Err("more than 128 declared export targets".into());
    }
    let mut keys = BTreeSet::new();
    let mut extended = false;
    for rule in &rules {
        extended |= rule.pattern.is_some()
            || rule
                .targets
                .iter()
                .any(|(condition, _)| condition.is_some());
        rule.enumerate(files, &mut keys)?;
    }
    if keys.is_empty() {
        return Err("no public package entries".into());
    }
    let mut entries = vec![];
    for key in &keys {
        resolve(key, &rules, files, &mut entries)?;
    }
    Ok(Plan { extended, entries })
}

#[cfg(test)]
mod tests {
    use super::package_target;

    #[test]
    fn public_render_request_uses_exact_keys_before_patterns() {
        let manifest = r#"{"name":"@workspace/views","exports":{"./*":"./src/*.tsx","./title":"./title.tsx","./small/*":"./lib/*.tsx"}}"#;
        let get = |key| package_target(manifest, "@workspace/views", key);
        assert_eq!(get("./title").as_deref(), Some("title.tsx"));
        assert_eq!(get("./large/title").as_deref(), Some("src/large/title.tsx"));
        assert_eq!(get("./small/title").as_deref(), Some("lib/title.tsx"));
        assert!(package_target(manifest, "other", "./title").is_none());
        for bad in [
            "./../title",
            "./node_modules/a",
            "./%2e",
            "./small/",
            "./a\\b",
            "./*",
        ] {
            assert!(get(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn render_request_rejects_ambiguous_or_conditional_manifests() {
        for m in [
            r#"{"name":"x","name":"x","exports":"./a.js"}"#,
            r#"{"name":"x","exports":{".":"./a.ts",".":"./b.ts"}}"#,
            r#"{"name":"x","exports":{"default":"./index.js"}}"#,
            r#"{"name":"x","exports":"./x.d.ts"}"#,
            r#"{"name":"x","exports":"../escape.js"}"#,
        ] {
            assert!(package_target(m, "x", ".").is_none());
        }
    }
}
