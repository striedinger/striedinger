use super::{BTreeMap, BTreeSet, Json, json};
use parity_core::RouteIndex;

pub(super) fn report([before, after]: [RouteIndex; 2], results: &[Json]) -> Result<Json, String> {
    let trees = [before.inventory()?, after.inventory()?];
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
            "changed":changed,"unresolved":unresolved,"different":different
        }));
    }
    Ok(json!({
        "schema_version":"parity.routes.v1",
        "scope":"Inventory only. Union of emitted page or route dependencies on both sides. Includes conventional ancestor shells for pages. Relative ESM imports, re-exports and literal dynamic imports only. No framework resolution, execution, reachability or route equivalence guarantee.",
        "trees":trees,"by_entry":rows,"unattributed":remaining
    }))
}
