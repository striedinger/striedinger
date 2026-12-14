use super::{Bindings, Node, analyze, evaluation};
use crate::ProjectFile;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

mod resolution;
pub use resolution::{PackageEntry, package_target};

pub enum PackageComparison<'a> {
    Literal(PackageInitialization<'a>),
    Resolved {
        entries: Vec<PackageEntry>,
        graph: Option<PackageInitialization<'a>>,
    },
}

#[derive(Serialize)]
struct Entry {
    subpath: String,
    source: String,
    roots: [usize; 2],
    evaluation: [Vec<usize>; 2],
}

#[derive(Serialize)]
pub struct PackageInitialization<'a> {
    modules: [Vec<Node<'a>>; 2],
    bodies: BTreeSet<[usize; 2]>,
    entries: Vec<Entry>,
}

fn relative(path: &str) -> Result<&str, String> {
    path.strip_prefix("./")
        .filter(|s| {
            s.len() <= 512
                && s.bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"./_-".contains(&c))
                && s.split('/').all(|p| {
                    !matches!(p, "" | "." | "..") && !p.eq_ignore_ascii_case("node_modules")
                })
        })
        .ok_or_else(|| format!("expected explicit package path: {path}"))
}

fn pair_bodies([left, right]: &[Vec<Node<'_>>; 2]) -> Result<BTreeMap<usize, usize>, String> {
    let mut result = BTreeMap::new();
    let mut available: BTreeSet<_> = right
        .iter()
        .enumerate()
        .filter_map(|(i, node)| (!node.body.is_empty()).then_some(i))
        .collect();
    let mut moved = Vec::new();
    for (i, node) in left
        .iter()
        .enumerate()
        .filter(|(_, node)| !node.body.is_empty())
    {
        if let Ok(j) = right.binary_search_by(|b| b.path.cmp(&node.path))
            && right[j].body == node.body
        {
            result.insert(i, j);
            available.remove(&j);
        } else {
            moved.push(i);
        }
    }
    for i in moved {
        let mut matches = available
            .iter()
            .copied()
            .filter(|&j| right[j].body == left[i].body);
        let Some(j) = matches.next() else {
            return Err(format!("{}: no identical body", left[i].path));
        };
        if matches.next().is_some() {
            return Err(format!("{}: ambiguous body relocation", left[i].path));
        }
        available.remove(&j);
        result.insert(i, j);
    }
    if !available.is_empty() {
        return Err("additional executable body".into());
    }
    Ok(result)
}

fn named(left: &Bindings, right: &Bindings, bodies: &BTreeMap<usize, usize>) -> bool {
    left.len() == right.len()
        && left.iter().all(|(key, a)| {
            right.get(key).is_some_and(|b| {
                a.binding.is_some()
                    && a.binding == b.binding
                    && bodies.get(&a.module) == Some(&b.module)
            })
        })
}

fn environments(
    [left, right]: &[Vec<Node<'_>>; 2],
    bodies: &BTreeMap<usize, usize>,
) -> Result<(), String> {
    for (&i, &j) in bodies {
        let a = &left[i];
        let b = &right[j];
        if a.inert != b.inert || a.record.imports.len() != b.record.imports.len() {
            return Err(format!("{}: different module environment", a.path));
        }
        for (name, x) in &a.record.imports {
            let same = b.record.imports.get(name).is_some_and(|y| {
                if x.binding != y.binding {
                    return false;
                }
                if x.binding.is_some() {
                    return bodies.get(&x.module) == Some(&y.module);
                }
                let p = &left[x.module];
                let q = &right[y.module];
                p.path == q.path && named(&p.record.exports, &q.record.exports, bodies)
            });
            if !same {
                return Err(format!("{}: binding {name} changed", a.path));
            }
        }
    }
    Ok(())
}

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

fn runtime_path(source: &str) -> Result<String, String> {
    if source.ends_with(".d.ts") || source.ends_with(".d.mts") {
        return Err("declaration files have no emitted target".into());
    }
    let (base, ext) = source
        .rsplit_once('.')
        .ok_or("entry requires an extension")?;
    let suffix = match ext {
        "ts" | "js" | "tsx" | "jsx" => "js",
        "mts" | "mjs" => "mjs",
        _ => return Err("unsupported entry extension".into()),
    };
    Ok(format!("{base}.{suffix}"))
}

fn entry(graph: &[Node<'_>], source: &str) -> Result<usize, String> {
    let path = runtime_path(source)?;
    graph
        .binary_search_by(|m| m.path.cmp(&path))
        .map_err(|_| format!("missing emission for {source}"))
}

fn tree<'a>(files: &Files<'a>, remaining: &mut usize) -> Result<Vec<Node<'a>>, String> {
    let sources = files
        .iter()
        .map(|(path, file)| Ok((path.clone(), file.text.ok_or("missing module")?)))
        .collect::<Result<BTreeMap<_, _>, String>>()?;
    analyze(&sources, remaining)
}

#[doc = "# Errors\nRequires a frozen literal package export map and two fully linked, compatible emitted graphs."]
pub fn package_initialization<'a>(
    manifest: &str,
    files: [&Files<'a>; 2],
) -> Result<PackageInitialization<'a>, String> {
    let plan = resolution::plan(manifest, files)?;
    if plan.extended {
        return Err("expected a literal package export map".into());
    }
    initialize(&plan.entries, files)
}

#[doc = "# Errors
Requires a frozen package manifest, exact source-to-output paths and complete emitted module inventories. All other package inputs must be unchanged."]
pub fn compare_package<'a>(
    manifest: &str,
    files: [&Files<'a>; 2],
) -> Result<PackageComparison<'a>, String> {
    let plan = resolution::plan(manifest, files)?;
    if !plan.extended {
        return initialize(&plan.entries, files).map(PackageComparison::Literal);
    }
    let [left, right] = files;
    let identical = left.len() == right.len()
        && left.iter().zip(right).all(|((x, a), (y, b))| {
            x == y && a.path == b.path && a.text.is_some() && a.text == b.text
        });
    let graph = if identical {
        None
    } else {
        Some(initialize(&plan.entries, files)?)
    };
    Ok(PackageComparison::Resolved {
        entries: plan.entries,
        graph,
    })
}

fn initialize<'a>(
    public: &[PackageEntry],
    files: [&Files<'a>; 2],
) -> Result<PackageInitialization<'a>, String> {
    let mut remaining = 4096;
    let modules = [
        tree(files[0], &mut remaining)?,
        tree(files[1], &mut remaining)?,
    ];
    let bodies = pair_bodies(&modules)?;
    environments(&modules, &bodies)?;
    let mut entries = Vec::new();
    let unique: BTreeSet<_> = public
        .iter()
        .map(|item| (&item.subpath, &item.source))
        .collect();
    for (subpath, source) in unique {
        let [a, b] = [0, 1].map(|i| entry(&modules[i], source));
        let roots = [a?, b?];
        if !named(
            &modules[0][roots[0]].record.exports,
            &modules[1][roots[1]].record.exports,
            &bodies,
        ) {
            return Err(format!("{subpath}: public bindings changed"));
        }
        let evaluation = [0, 1].map(|i| evaluation(&modules[i], roots[i]));
        if !evaluation[0]
            .iter()
            .map(|k| bodies.get(k))
            .eq(evaluation[1].iter().map(Some))
        {
            return Err(format!("{subpath}: public execution order changed"));
        }
        entries.push(Entry {
            subpath: subpath.clone(),
            source: source.clone(),
            roots,
            evaluation,
        });
    }
    Ok(PackageInitialization {
        modules,
        bodies: bodies.into_iter().map(|(i, j)| [i, j]).collect(),
        entries,
    })
}

impl PackageInitialization<'_> {
    #[must_use]
    pub fn entry_count(&self) -> usize {
        self.entries.len()
    }
}
