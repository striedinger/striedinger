use super::suspension::Guards;
use super::{BTreeMap, BTreeSet, Context, Json, Snapshot, json, providers::Providers};
use parity_core::render_module;

pub(super) struct World {
    pub input: Json,
    pub evidence: Json,
    pub direct: BTreeMap<String, String>,
}

fn bare(request: &str) -> Option<&'static str> {
    match request {
        "react" => Some("react"),
        "react/jsx-runtime" => Some("react/jsx-runtime"),
        _ => None,
    }
}

#[derive(Default)]
struct Registry {
    files: BTreeMap<String, String>,
    edges: BTreeMap<String, BTreeMap<String, String>>,
    external: BTreeSet<String>,
}

impl Registry {
    fn dependencies(&mut self, side: usize, providers: &mut Providers) -> Option<Json> {
        let mut names = BTreeMap::new();
        let mut extra = json!({});
        let mut imports = BTreeMap::new();
        while let Some(request) = self.external.pop_first() {
            if names.contains_key(&request) {
                continue;
            }
            if let Some(target) = bare(&request) {
                names.insert(request, target.to_owned());
                continue;
            }
            if names.len() >= 16 {
                return None;
            }
            let p = providers.get(side, &request)?;
            let id = format!("provider:{}", p.id);
            self.external.extend(p.requests.iter().cloned());
            imports.insert(id.clone(), p.requests);
            self.files.insert(id.clone(), p.text);
            extra[&request] = p.evidence;
            names.insert(request, id);
        }
        for (id, requests) in imports {
            self.edges
                .insert(id, requests.into_iter().map(|r| (r.clone(), r)).collect());
        }
        for links in self.edges.values_mut() {
            for (request, target) in links {
                if !request.starts_with('.') {
                    target.clone_from(names.get(request)?);
                }
            }
        }
        Some(extra)
    }
}

pub(super) fn world(
    cx: &Context,
    outputs: &[Snapshot; 2],
    side: usize,
    path: &str,
    providers: Option<&mut Providers>,
) -> Option<World> {
    let graph = cx.indices[side].render_graph(path)?;
    let mut modules = json!(graph);
    let mut registry = Registry::default();
    let mut guards = Guards::default();
    for (i, m) in graph.iter().enumerate() {
        let (digest, source) = cx.emitted(outputs, &m.path, side)?;
        if source.contains('\0') {
            return None;
        }
        let module = render_module(source)?;
        if !module.entries.is_empty() {
            providers.as_ref()?;
            guards.add(&m.path, source, &module.entries)?;
        }
        let expected = module.requests;
        modules[i]["sha256"] = json!(digest);
        let mut edges = BTreeMap::new();
        for edge in modules[i]["requests"].as_array()? {
            let key = edge["specifier"].as_str()?;
            let target = if let Some(local) = edge["target"].as_str() {
                format!("web:{local}")
            } else {
                registry.external.insert(key.to_owned());
                key.to_owned()
            };
            edges.insert(key.to_owned(), target);
        }
        if !expected.iter().eq(edges.keys()) {
            return None;
        }
        let id = format!("web:{}", m.path);
        registry.files.insert(id.clone(), source.to_owned());
        registry.edges.insert(id, edges);
    }
    let extra = if let Some(providers) = providers {
        if graph.len() == 1 && registry.external.iter().all(|k| bare(k).is_some()) {
            return None;
        }
        registry.dependencies(side, providers)?
    } else if registry.external.is_empty() {
        json!({})
    } else {
        return None;
    };
    let root = format!("web:{path}");
    let direct = registry.edges.get(&root)?.clone();
    let mut input = json!({"root":root,"edges":registry.edges,"files":registry.files});
    let mut evidence = json!({"modules":modules,"providers":extra});
    guards.attach(&mut input, &mut evidence);
    Some(World {
        input,
        evidence,
        direct,
    })
}
