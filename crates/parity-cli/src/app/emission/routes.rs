use super::{BTreeMap, BTreeSet, Json, Snapshot, json, sha256};
use parity_core::{RouteIndex, RouteInventory};

pub(super) struct Indexed {
    trees: [RouteInventory; 2],
    closures: [BTreeMap<String, String>; 2],
}

fn hashes(tree: &RouteInventory, output: &Snapshot) -> Result<BTreeMap<String, String>, String> {
    let mut digests = BTreeMap::new();
    for (path, entry) in &tree.entries {
        let mut manifest = Vec::with_capacity(entry.modules.len());
        for name in &entry.modules {
            let file = output
                .files
                .get(name)
                .ok_or("missing emitted route dependency")?;
            manifest.push((name, &file.digest));
        }
        let bytes = serde_json::to_vec(&manifest).map_err(|e| e.to_string())?;
        digests.insert(path.clone(), sha256(&bytes));
    }
    Ok(digests)
}

pub(super) fn capture(
    [before, after]: [RouteIndex; 2],
    outputs: &[Snapshot; 2],
) -> Result<Indexed, String> {
    let trees = [before.inventory()?, after.inventory()?];
    let closures = [
        hashes(&trees[0], &outputs[0])?,
        hashes(&trees[1], &outputs[1])?,
    ];
    Ok(Indexed { trees, closures })
}

pub(super) fn report(
    Indexed { trees, closures }: Indexed,
    results: &[Json],
) -> Result<Json, String> {
    let mut remaining = BTreeSet::new();
    let mut statuses = BTreeMap::new();
    for change in results {
        let path = change["runtime_path"]
            .as_str()
            .ok_or("missing change path")?;
        remaining.insert(path);
        statuses.insert(
            path,
            change["status"].as_str().ok_or("missing change result")?,
        );
    }
    let entries: BTreeSet<_> = trees.iter().flat_map(|t| t.entries.keys()).collect();
    let mut rows = Vec::new();
    for path in entries {
        let sides = trees.each_ref().map(|t| t.entries.get(path));
        let modules: BTreeSet<_> = sides.iter().flatten().flat_map(|e| &e.modules).collect();
        let mut changed = Vec::new();
        let mut unresolved = Vec::new();
        let mut different = Vec::new();
        for &key in &modules {
            let Some(&status) = statuses.get(key.as_str()) else {
                continue;
            };
            remaining.remove(key.as_str());
            changed.push(key);
            match status {
                "PROVEN_EQUIVALENT" | "SOLVER_VERIFIED" => (),
                "NOT_EQUIVALENT" => different.push(key),
                _ => unresolved.push(key),
            }
        }
        rows.push(json!({
            "path":path,"present":sides.map(|s|s.is_some()),"modules":modules.len(),
            "emitted_closure_sha256":closures.each_ref().map(|side|side.get(path)),
            "changed":changed,"unresolved":unresolved,"different":different
        }));
    }
    Ok(json!({
        "schema_version":"parity.routes.v1",
        "scope":"Inventory only. Union of emitted page or route dependencies on both sides. Includes conventional ancestor shells for pages. Relative ESM imports, re-exports and literal dynamic imports only. No framework resolution, execution, reachability or route equivalence guarantee.",
        "trees":trees,"by_entry":rows,"unattributed":remaining
    }))
}
