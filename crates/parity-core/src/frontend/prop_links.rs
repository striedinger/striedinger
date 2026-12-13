use super::{
    continuations::range,
    data_props::{DataProps, data_props},
    emitted_jsx::{exported, imported, inspect, name, stable},
    project::{self, ProjectFile},
};
use crate::sha256;
use oxc_ast::{
    AstKind,
    ast::{CallExpression, Expression, ObjectPropertyKind},
};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Bytes = [u32; 2];
type Providers = BTreeMap<String, Provider>;
type Uses = BTreeMap<(String, String), Vec<Site>>;

#[derive(Serialize, Default)]
pub struct PropLinks {
    providers_scanned: usize,
    callers_scanned: usize,
    skipped: usize,
    truncated: bool,
    matches: Vec<Link>,
}

#[derive(Serialize, Clone)]
struct Provider {
    emitted_sha256: [String; 2],
    binding: DataProps,
}

#[derive(Serialize)]
struct Link {
    caller: String,
    caller_sha256: [String; 2],
    provider: String,
    component: Provider,
    local: String,
    call_sha256: String,
    sites: [Site; 2],
}

#[derive(Serialize)]
struct Site {
    import: Bytes,
    specifier: String,
    factory: String,
    call: Bytes,
    config: Bytes,
    supplied: Vec<String>,
    #[serde(skip)]
    references: usize,
}

fn texts<'a>(files: [&Files<'a>; 2], path: &str) -> Option<[&'a str; 2]> {
    if path.len() > 1024 || !matches!(path.rsplit_once('.'), Some((_, "js" | "mjs"))) {
        return None;
    }
    Some([files[0].get(path)?.text?, files[1].get(path)?.text?])
}

fn providers(files: [&Files<'_>; 2], result: &mut PropLinks) -> Providers {
    let mut found = BTreeMap::new();
    for path in files[0].keys() {
        let Some(pair) = texts(files, path) else {
            continue;
        };
        if pair[0] == pair[1]
            || !pair.iter().all(|s| s.contains("export function "))
            || !pair.iter().any(|s| s.contains("const {"))
            || !pair.iter().any(|s| s.contains("({"))
        {
            continue;
        }
        if result.providers_scanned == 512 {
            result.truncated = true;
            break;
        }
        result.providers_scanned += 1;
        let binding = match data_props(pair) {
            Ok(Some(b)) => b,
            Ok(None) => continue,
            Err(_) => {
                result.skipped += 1;
                continue;
            }
        };
        if !pair.iter().all(|s| {
            matches!(
                inspect(s, |p, sem| {
                    let f = exported(p).find(|f| {
                        f.id.as_ref()
                            .is_some_and(|id| id.name == binding.export.as_str())
                    })?;
                    stable(sem.scoping(), f.id.as_ref()?)
                }),
                Ok(Some(_))
            )
        }) {
            continue;
        }
        if found.len() == 32 {
            result.truncated = true;
            break;
        }
        found.insert(
            path.clone(),
            Provider {
                binding,
                emitted_sha256: pair.map(|s| sha256(s.as_bytes())),
            },
        );
    }
    found
}

fn field_names(obj: &oxc_ast::ast::ObjectExpression<'_>) -> Option<Vec<String>> {
    if obj.properties.len() > 32 {
        return None;
    }
    let mut seen = BTreeSet::new();
    let mut supplied = vec![];
    for item in &obj.properties {
        let ObjectPropertyKind::ObjectProperty(p) = item else {
            return None;
        };
        let key = name(&p.key)?;
        if key.starts_with(|c: char| c.is_ascii_digit())
            || matches!(key, "key" | "ref" | "__self" | "__source")
            || !seen.insert(key)
        {
            return None;
        }
        supplied.push(key.to_owned());
    }
    Some(supplied)
}

fn site(
    sem: &Semantic<'_>,
    call: &CallExpression<'_>,
    files: &Files<'_>,
    caller: &str,
    providers: &Providers,
) -> Option<((String, String), Site)> {
    let [tag, config] = call.arguments.as_slice() else {
        return None;
    };
    let ("react/jsx-runtime", factory @ ("jsx" | "jsxs")) = imported(sem, &call.callee)? else {
        return None;
    };
    let tag = tag.as_expression()?;
    let Expression::Identifier(id) = tag else {
        return None;
    };
    let (specifier, export) = imported(sem, tag)?;
    if call.optional || !specifier.starts_with('.') || id.name.len() > 256 {
        return None;
    }
    let provider = project::resolve(files, &BTreeMap::new(), caller, specifier, false).ok()?;
    if caller == provider || providers.get(&provider)?.binding.export != export {
        return None;
    }
    let Expression::ObjectExpression(obj) = config.as_expression()? else {
        return None;
    };
    let scope = sem.scoping();
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    Some((
        (provider, id.name.to_string()),
        Site {
            import: range(scope.symbol_span(symbol)),
            specifier: specifier.to_owned(),
            factory: factory.to_owned(),
            call: range(call.span),
            config: range(obj.span),
            supplied: field_names(obj)?,
            references: scope.get_resolved_references(symbol).take(33).count(),
        },
    ))
}

fn uses(files: &Files<'_>, caller: &str, text: &str, providers: &Providers) -> Option<Uses> {
    inspect(text, |_, sem| {
        let mut uses = Uses::new();
        for node in sem.nodes().iter() {
            if let AstKind::CallExpression(call) = node.kind()
                && let Some((key, site)) = site(sem, call, files, caller, providers)
            {
                let list = uses.entry(key).or_default();
                if list.len() == 32 {
                    return None;
                }
                list.push(site);
            }
        }
        uses.retain(|_, v| v.len() == v[0].references);
        for group in uses.values_mut() {
            group.sort_unstable_by_key(|s| s.call);
        }
        Some(uses)
    })
    .ok()?
}

fn pair_sites(
    out: &mut PropLinks,
    caller: &str,
    sources: [&str; 2],
    providers: &Providers,
    [a, mut b]: [Uses; 2],
) {
    let mut hashes = None;
    for ((provider, local), left) in a {
        let Some(right) = b.remove(&(provider.clone(), local.clone())) else {
            continue;
        };
        if left.len() != right.len() {
            continue;
        }
        for (x, y) in left.into_iter().zip(right) {
            let raw = |i: usize, [start, end]: Bytes| &sources[i][start as usize..end as usize];
            let call = raw(0, x.call);
            if x.specifier != y.specifier
                || x.factory != y.factory
                || x.supplied != y.supplied
                || call != raw(1, y.call)
            {
                continue;
            }
            if out.matches.len() == 256 {
                out.truncated = true;
                return;
            }
            out.matches.push(Link {
                caller: caller.to_owned(),
                caller_sha256: hashes
                    .get_or_insert_with(|| sources.map(|s| sha256(s.as_bytes())))
                    .clone(),
                component: providers[&provider].clone(),
                provider: provider.clone(),
                local: local.clone(),
                call_sha256: sha256(call.as_bytes()),
                sites: [x, y],
            });
        }
    }
}

#[must_use]
pub fn prop_links(files: [&Files<'_>; 2]) -> Option<PropLinks> {
    let mut out = PropLinks::default();
    let providers = providers(files, &mut out);
    if !providers.is_empty() && !out.truncated {
        for caller in files[0].keys() {
            let Some(pair) = texts(files, caller) else {
                continue;
            };
            if !pair.iter().all(|s| s.contains("react/jsx-runtime"))
                || !providers
                    .values()
                    .any(|p| pair[0].contains(&p.binding.export))
            {
                continue;
            }
            if out.callers_scanned == 512 {
                out.truncated = true;
                break;
            }
            out.callers_scanned += 1;
            let [Some(a), Some(b)] = [0, 1].map(|i| uses(files[i], caller, pair[i], &providers))
            else {
                out.skipped += 1;
                continue;
            };
            pair_sites(&mut out, caller, pair, &providers, [a, b]);
            if out.truncated {
                break;
            }
        }
    }
    (out.truncated || !out.matches.is_empty()).then_some(out)
}
