use super::{BTreeMap, BTreeSet, Json, json, sha256};
use std::{fs, io::Read, path::Path};

const LIMIT: u64 = 8 * 1024 * 1024 * 1024;
const FILE: u64 = 128 * 1024 * 1024;
const ITEMS: usize = 250_000;
const DEPTH: usize = 64;
const REPORTED: usize = 128;

pub(super) fn limits() -> Json {
    json!({"bytes":LIMIT,"file_bytes":FILE,"entries":ITEMS,"depth":DEPTH,"reported_paths":REPORTED})
}

#[derive(Default)]
struct Tree {
    bytes: u64,
    files: usize,
    entries: BTreeMap<String, Option<String>>,
}

impl Tree {
    fn walk(&mut self, root: &Path, here: &Path, depth: usize) -> Result<(), String> {
        if depth > DEPTH {
            return Err("artifact depth budget exceeded".into());
        }
        for item in fs::read_dir(here).map_err(|e| e.to_string())? {
            if self.entries.len() >= ITEMS {
                return Err("artifact entry budget exceeded".into());
            }
            let item = item.map_err(|e| e.to_string())?;
            let path = item.path();
            let key = path
                .strip_prefix(root)
                .ok()
                .and_then(Path::to_str)
                .filter(|s| s.len() <= 1024)
                .ok_or("unsupported artifact path")?;
            let kind = item.file_type().map_err(|e| e.to_string())?;
            if kind.is_dir() {
                self.entries.insert(key.to_owned(), None);
                self.walk(root, &path, depth + 1)?;
            } else if kind.is_file() {
                let mut bytes = Vec::new();
                let limit = FILE.min(LIMIT - self.bytes);
                fs::File::open(&path)
                    .map_err(|e| e.to_string())?
                    .take(limit + 1)
                    .read_to_end(&mut bytes)
                    .map_err(|e| e.to_string())?;
                if bytes.len() as u64 > limit {
                    return Err(format!("artifact bytes exceed budget at {key}"));
                }
                self.bytes += bytes.len() as u64;
                self.files += 1;
                self.entries.insert(key.to_owned(), Some(sha256(&bytes)));
            } else {
                return Err(format!("unsupported symlink or special artifact at {key}"));
            }
        }
        Ok(())
    }

    fn read(root: &str) -> Result<Self, String> {
        let path = Path::new(root);
        if !fs::symlink_metadata(path).is_ok_and(|m| m.is_dir()) {
            return Err(format!("expected regular artifact directory {root}"));
        }
        let mut tree = Self::default();
        tree.walk(path, path, 0)?;
        if tree.files == 0 {
            return Err("empty artifact tree".into());
        }
        Ok(tree)
    }

    fn summary(&self) -> Json {
        let manifest = serde_json::to_vec(&self.entries).expect("manifest");
        json!({"files":self.files,"entries":self.entries.len(),"bytes":self.bytes,"sha256":sha256(&manifest)})
    }
}

pub(super) fn check(roots: [&str; 2], report: &mut Json) -> Result<bool, String> {
    report["artifact_roots"] = json!(roots);
    let trees = [Tree::read(roots[0])?, Tree::read(roots[1])?];
    let paths: BTreeSet<_> = trees.iter().flat_map(|tree| tree.entries.keys()).collect();
    let mut count = 0;
    let mut differences = Vec::new();
    for path in paths {
        let found = trees.each_ref().map(|t| t.entries.get(path));
        if found[0] != found[1] {
            count += 1;
            if differences.len() < REPORTED {
                differences.push(
                    json!({"path":path,"present":found.map(|item|item.is_some()),"sha256":found}),
                );
            }
        }
    }
    report["artifacts"] = json!({
        "scope":"Same relative directory entries and regular file bytes under stable trusted roots. Caller authenticates build provenance, deployment inputs, external dependencies, file metadata and host configuration. No builds or candidate code are executed.",
        "trees":trees.each_ref().map(Tree::summary),"changed":count,"differences":differences
    });
    Ok(count == 0)
}
