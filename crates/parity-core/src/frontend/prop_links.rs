mod captures;
mod entry;
mod flow;
mod initialize;
mod slots;
use super::{
    continuations::range,
    data_props::{DataProps, data_props},
    emitted_jsx::{exported, imported, inspect, name, stable},
    evaluation::{self, Frame, Shape},
    modules,
    project::{self, ProjectFile},
};
use crate::{
    evaluation::{Bytes, Config, Expressions},
    sha256,
};
use oxc_ast::{
    AstKind,
    ast::{CallExpression, Expression},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Providers = BTreeMap<String, Provider>;
type Uses = BTreeMap<(String, String), Vec<Use>>;

struct Use {
    reference: Bytes,
    site: Option<Site>,
}

#[derive(Serialize)]
struct Gap {
    caller: String,
    provider: String,
    local: String,
    reference: Bytes,
    reason: &'static str,
}

#[derive(Serialize, Default)]
pub struct PropLinks {
    providers_scanned: usize,
    callers_scanned: usize,
    skipped: usize,
    truncated: bool,
    matches: Vec<Link>,
    gaps: [Vec<Gap>; 2],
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
    call_sha256: [String; 2],
    evaluation: &'static str,
    #[serde(flatten)]
    expressions: Option<Expressions>,
    #[serde(skip_serializing_if = "Option::is_none")]
    arguments: Option<[Config; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    entry: Option<[entry::Entry; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    flow: Option<[flow::Inputs; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    flow_blocker: Option<flow::Blocker>,
    #[serde(skip_serializing_if = "Option::is_none")]
    slot_map: Option<slots::Mapping>,
    #[serde(skip_serializing_if = "Option::is_none")]
    initialization: Option<initialize::Initialization>,
    #[serde(skip_serializing_if = "Option::is_none")]
    capture_layout: Option<[captures::Layout; 2]>,
    sites: [Site; 2],
}

#[derive(Serialize)]
struct Site {
    import: Bytes,
    specifier: String,
    factory: String,
    call: Bytes,
    config: Bytes,
    reference: Bytes,
    supplied: Shape,
    config_lowered: bool,
    entry_status: entry::Status,
    #[serde(skip)]
    plan: Option<Config>,
    #[serde(skip)]
    frame: Option<Frame>,
    #[serde(skip)]
    initialization: Option<initialize::Plan>,
    #[serde(skip)]
    entry: Option<entry::Entry>,
    #[serde(skip)]
    flow: Option<flow::Inputs>,
    #[serde(skip)]
    layout: Option<captures::Layout>,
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

fn site(
    sem: &Semantic<'_>,
    call: &CallExpression<'_>,
    reference: Bytes,
    import: Bytes,
    specifier: &str,
) -> Option<Site> {
    let [tag, config] = call.arguments.as_slice() else {
        return None;
    };
    let ("react/jsx-runtime", factory @ ("jsx" | "jsxs")) = imported(sem, &call.callee)? else {
        return None;
    };
    if call.optional || range(tag.as_expression()?.span()) != reference {
        return None;
    }
    let Expression::ObjectExpression(obj) = config.as_expression()? else {
        return None;
    };
    let supplied = Shape::supplied(obj)?;
    let layout = captures::Layout::lower(sem, call.span);
    let frame = Frame::new(sem, call.span);
    let (plan, frame) = evaluation::config(sem, obj, frame).unzip();
    let (entry_status, entry, path) = match plan
        .as_ref()
        .ok_or(entry::Status::ConfigUnavailable)
        .and_then(|_| entry::entry(sem, call, obj.span.start, layout.as_ref()))
    {
        Ok((entry, path)) => (entry::Status::Planned, Some(entry), path),
        Err(reason) => (reason, None, None),
    };
    let frame = frame.flatten();
    let flow = path
        .as_ref()
        .and_then(|p| flow::lower(sem, p, frame.as_ref()?));
    let initialization = entry
        .as_ref()
        .filter(|e| !e.has_hoists())
        .and_then(|_| initialize::lower(sem, frame.as_ref()?, obj.span.start));
    Some(Site {
        import,
        specifier: specifier.to_owned(),
        factory: factory.to_owned(),
        call: range(call.span),
        config: range(obj.span),
        supplied,
        config_lowered: plan.is_some(),
        entry_status,
        plan,
        frame,
        initialization,
        entry,
        flow,
        layout,
        reference,
    })
}

fn uses(
    files: &Files<'_>,
    caller: &str,
    text: &str,
    providers: &Providers,
    remaining: &mut usize,
) -> Option<Uses> {
    inspect(text, |_, sem| {
        let mut uses = Uses::new();
        let nodes = sem.nodes();
        let scope = sem.scoping();
        for node in nodes.iter() {
            let AstKind::ImportSpecifier(spec) = node.kind() else {
                continue;
            };
            let AstKind::ImportDeclaration(decl) = nodes.parent_kind(node.id()) else {
                continue;
            };
            let Some(request) = decl.source.value.as_str().filter(|s| s.starts_with('.')) else {
                continue;
            };
            let Ok(provider) = project::resolve(files, &BTreeMap::new(), caller, request, false)
            else {
                continue;
            };
            let Some(target) = providers.get(&provider) else {
                continue;
            };
            if modules::identifier(&spec.imported).ok() != Some(&target.binding.export) {
                continue;
            }
            let symbol = spec.local.symbol_id.get()?;
            if spec.local.name.len() > 256 || request.len() > 1024 || caller.len() > 1024 {
                return None;
            }
            let valid = caller != provider
                && decl.phase.is_none()
                && decl.with_clause.is_none()
                && stable(scope, &spec.local).is_some();
            let mut group = Vec::new();
            for r in scope.get_resolved_references(symbol) {
                *remaining = remaining.checked_sub(1)?;
                let reference = range(nodes.kind(r.node_id()).span());
                let site = match nodes.parent_kind(r.node_id()) {
                    AstKind::CallExpression(call) if valid => site(
                        sem,
                        call,
                        reference,
                        range(scope.symbol_span(symbol)),
                        request,
                    ),
                    _ => None,
                };
                group.push(Use { reference, site });
            }
            group.sort_unstable_by_key(|entry| entry.reference);
            if !group.is_empty()
                && uses
                    .insert((provider, spec.local.name.to_string()), group)
                    .is_some()
            {
                return None;
            }
        }
        Some(uses)
    })
    .ok()?
}

fn paired_arguments(sources: [&str; 2], a: &Site, b: &Site) -> bool {
    let outside = |i: usize, [start, end]: Bytes| {
        (&sources[i][..start as usize], &sources[i][end as usize..])
    };
    a.plan.is_some() && a.plan == b.plan && outside(0, a.config) == outside(1, b.config)
}

fn group_gap(left: &[Use], right: &[Use]) -> Option<&'static str> {
    if left.len().max(right.len()) > 32 {
        Some("binding_budget")
    } else if left.iter().chain(right).any(|u| u.site.is_none()) {
        Some("unsupported_sibling")
    } else if left.len() != right.len() {
        Some("unpaired_binding")
    } else {
        None
    }
}

fn expression_counts(
    arguments: Option<&[Config; 2]>,
    entry: Option<&[entry::Entry; 2]>,
) -> Option<Expressions> {
    let [config, _] = arguments?;
    let mut counts = Expressions::default();
    counts.config(config);
    if let Some([path, _]) = entry {
        path.count(&mut counts);
    }
    Some(counts)
}

fn evidence(
    before: &mut Site,
    after: &mut Site,
    direct: bool,
    mapped: bool,
    flow: bool,
) -> (
    Option<[entry::Entry; 2]>,
    Option<initialize::Initialization>,
) {
    let shared = direct && before.entry.is_some() && before.entry == after.entry;
    let initialization = if shared || mapped {
        initialize::pair(before, after, mapped)
    } else {
        None
    };
    let entry = if shared || flow {
        before
            .entry
            .take()
            .zip(after.entry.take())
            .map(|(a, b)| [a, b])
    } else {
        None
    };
    (entry, initialization)
}

fn pair_sites(
    out: &mut PropLinks,
    caller: &str,
    sources: [&str; 2],
    providers: &Providers,
    [mut a, mut b]: [Uses; 2],
) {
    let mut hashes = None;
    let keys: BTreeSet<_> = a.keys().chain(b.keys()).cloned().collect();
    for key in keys {
        let left = a.remove(&key).unwrap_or_default();
        let right = b.remove(&key).unwrap_or_default();
        let (provider, local) = key;
        let mut gap = |i: usize, reference, reason| {
            out.gaps[i].push(Gap {
                caller: caller.to_owned(),
                provider: provider.clone(),
                local: local.clone(),
                reference,
                reason,
            });
        };
        if let Some(reason) = group_gap(&left, &right) {
            for (i, group) in [left, right].into_iter().enumerate() {
                for u in group {
                    gap(
                        i,
                        u.reference,
                        if u.site.is_none() {
                            "unsupported_use"
                        } else {
                            reason
                        },
                    );
                }
            }
            continue;
        }
        for (x, y) in left.into_iter().zip(right) {
            let [Some(mut x), Some(mut y)] = [x.site, y.site] else {
                unreachable!()
            };
            let raw = |i: usize, [start, end]: Bytes| &sources[i][start as usize..end as usize];
            let calls = [raw(0, x.call), raw(1, y.call)];
            let direct = paired_arguments(sources, &x, &y);
            if x.specifier != y.specifier
                || x.factory != y.factory
                || x.supplied != y.supplied
                || (calls[0] != calls[1] && !direct)
            {
                gap(0, x.reference, "changed_call_or_import");
                gap(1, y.reference, "changed_call_or_import");
                continue;
            }
            if out.matches.len() == 256 {
                out.truncated = true;
                return;
            }
            let slot_map = if !direct && x.plan.is_some() && y.plan.is_some() {
                slots::Mapping::between(sources, &x, &y)
            } else {
                None
            };
            let capture_layout = captures::Layout::pair(x.layout.take(), y.layout.take(), sources);
            let (flow, flow_blocker) = match flow::pair(&mut x, &mut y, capture_layout.as_ref()) {
                Ok(inputs) => (Some(inputs), None),
                Err(reason) => (None, Some(reason)),
            };
            let arguments = if direct || flow.is_some() || slot_map.is_some() {
                x.plan.take().zip(y.plan.take()).map(|(a, b)| [a, b])
            } else {
                None
            };
            x.frame = None;
            y.frame = None;
            let (entry, initialization) =
                evidence(&mut x, &mut y, direct, slot_map.is_some(), flow.is_some());
            out.matches.push(Link {
                caller: caller.to_owned(),
                caller_sha256: hashes
                    .get_or_insert_with(|| sources.map(|s| sha256(s.as_bytes())))
                    .clone(),
                component: providers[&provider].clone(),
                provider: provider.clone(),
                local: local.clone(),
                call_sha256: calls.map(|s| sha256(s.as_bytes())),
                evaluation: if slot_map.is_some() {
                    "mapped_bindings"
                } else if direct {
                    "from_bindings"
                } else if flow.is_some() {
                    "caller_flow"
                } else {
                    "paired_values"
                },
                expressions: expression_counts(arguments.as_ref(), entry.as_ref()),
                arguments,
                slot_map,
                flow,
                flow_blocker,
                initialization,
                entry,
                capture_layout,
                sites: [x, y],
            });
        }
    }
}

#[must_use]
pub fn prop_links(files: [&Files<'_>; 2]) -> Option<PropLinks> {
    let mut out = PropLinks::default();
    let providers = providers(files, &mut out);
    if providers.is_empty() {
        return out.truncated.then_some(out);
    }
    let mut remaining = [512usize; 2];
    let callers: BTreeSet<_> = files.iter().flat_map(|f| f.keys()).collect();
    for caller in callers {
        if out.truncated {
            break;
        }
        if !matches!(caller.rsplit_once('.'), Some((_, "js" | "mjs"))) {
            continue;
        }
        let pair = files.map(|f| f.get(caller).and_then(|x| x.text).unwrap_or_default());
        let candidates = pair.map(|s| {
            s.contains("import")
                && (s.contains(r"\u") || providers.values().any(|p| s.contains(&p.binding.export)))
        });
        if !candidates.contains(&true) {
            continue;
        }
        if out.callers_scanned == 512 {
            out.truncated = true;
            break;
        }
        out.callers_scanned += 1;
        let groups = [0, 1].map(|i| {
            if !candidates[i] {
                return Uses::new();
            }
            uses(files[i], caller, pair[i], &providers, &mut remaining[i]).unwrap_or_else(|| {
                if remaining[i] == 0 {
                    out.truncated = true;
                }
                out.skipped += 1;
                Uses::new()
            })
        });
        pair_sites(&mut out, caller, pair, &providers, groups);
    }
    let mut budget = 128;
    for site in &mut out.matches {
        if let Some(init) = &mut site.initialization {
            init.resolve(files, &site.caller, &mut budget);
        }
    }
    (out.truncated || !out.matches.is_empty() || out.gaps.iter().any(|v| !v.is_empty()))
        .then_some(out)
}
