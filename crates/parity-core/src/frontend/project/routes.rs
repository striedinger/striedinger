use super::{BTreeMap, BTreeSet, ProjectFile, Requests, VecDeque, dependencies, resolve};
use serde::Serialize;

#[derive(Default)]
pub struct RouteIndex {
    modules: BTreeMap<String, Requests>,
    requests: usize,
}

#[derive(Serialize)]
pub struct Reach {
    roots: BTreeSet<String>,
    pub modules: BTreeSet<String>,
}

#[derive(Serialize)]
struct Boundary {
    kind: &'static str,
    specifier: String,
    diagnostic: String,
}

#[derive(Serialize)]
pub struct Inventory {
    pub entries: BTreeMap<String, Reach>,
    boundaries: BTreeMap<String, Vec<Boundary>>,
}

const SHELL: [&str; 9] = [
    "layout",
    "error",
    "loading",
    "template",
    "not-found",
    "default",
    "global-error",
    "forbidden",
    "unauthorized",
];

fn entry(path: &str) -> Option<bool> {
    if !(path.starts_with("app/") || path.starts_with("src/app/")) {
        return None;
    }
    match path.rsplit('/').next()? {
        "page.js" | "page.mjs" => Some(true),
        "route.js" | "route.mjs" => Some(false),
        _ => None,
    }
}

impl RouteIndex {
    pub(in crate::frontend) fn add(
        &mut self,
        path: &str,
        source: &str,
        parsed: &oxc_parser::ParserReturn<'_>,
    ) -> Result<(), String> {
        let requests = dependencies(parsed, source);
        self.requests += requests.len();
        if self.requests > 100_000 || self.modules.len() >= 20_000 || path.len() > 1024 {
            return Err("route module or request budget exceeded".into());
        }
        if self.modules.insert(path.to_owned(), requests).is_some() {
            return Err("duplicate route index path".into());
        }
        Ok(())
    }

    fn roots(&self, path: &str, page: bool) -> BTreeSet<String> {
        let mut roots = BTreeSet::from([path.to_owned()]);
        if page {
            let mut current = path;
            while let Some((parent, _)) = current.rsplit_once('/') {
                for name in SHELL {
                    for ext in ["js", "mjs"] {
                        let key = format!("{parent}/{name}.{ext}");
                        if self.modules.contains_key(&key) {
                            roots.insert(key);
                        }
                    }
                }
                if matches!(parent, "app" | "src/app") {
                    break;
                }
                current = parent;
            }
        }
        roots
    }

    #[doc = "# Errors\nRejects excessive route sets or combined graph traversals."]
    pub fn inventory(self) -> Result<Inventory, String> {
        let files = self
            .modules
            .keys()
            .map(|path| (path.clone(), ProjectFile { path, text: None }))
            .collect();
        let mut edges = BTreeMap::new();
        let mut boundaries = BTreeMap::<String, Vec<Boundary>>::new();
        let aliases = BTreeMap::new();
        for (path, requests) in &self.modules {
            let mut targets = BTreeSet::new();
            for (kind, name) in requests {
                match resolve(&files, &aliases, path, name, false) {
                    Ok(key) => {
                        targets.insert(key);
                    }
                    Err(diagnostic) => boundaries.entry(path.clone()).or_default().push(Boundary {
                        kind,
                        specifier: name.clone(),
                        diagnostic,
                    }),
                }
            }
            edges.insert(path.as_str(), targets);
        }
        let mut entries = BTreeMap::new();
        let mut visits = 0;
        let mut bytes = 0;
        let mut traversals = 0;
        for path in self.modules.keys() {
            let Some(page) = entry(path) else { continue };
            if entries.len() >= 512 {
                return Err("route entry budget exceeded".into());
            }
            let roots = self.roots(path, page);
            let mut modules = roots.clone();
            let mut queue: VecDeque<_> = roots.iter().cloned().collect();
            while let Some(key) = queue.pop_front() {
                let targets = &edges[key.as_str()];
                visits += 1;
                bytes += key.len();
                traversals += targets.len();
                if visits > 100_000 || bytes > 4_194_304 || traversals > 1_000_000 {
                    return Err("route traversal budget exceeded".into());
                }
                for target in targets {
                    if modules.insert(target.clone()) {
                        queue.push_back(target.clone());
                    }
                }
            }
            entries.insert(path.clone(), Reach { roots, modules });
        }
        Ok(Inventory {
            entries,
            boundaries,
        })
    }
}
