use super::{Instant, Json, ProjectGraph, Snapshot, json};
use crate::jsx;
use parity_core::{JsxProject, ProjectFile};

fn views<'a>(tree: &'a Snapshot, graph: &'a ProjectGraph) -> Option<JsxProject<'a>> {
    let files = tree
        .files
        .iter()
        .filter(|(_, f)| jsx::supported(&f.path))
        .map(|(key, f)| {
            (
                key.clone(),
                ProjectFile {
                    path: &f.path,
                    text: f.declaration_source().map(|s| s.text),
                },
            )
        });
    JsxProject::new(graph, files)
}

pub(super) fn check(
    files: &mut [Json],
    trees: [&Snapshot; 2],
    graphs: &[ProjectGraph; 2],
    remaining: &mut usize,
    started: Instant,
) {
    let (Some(mut left), Some(mut right)) =
        (views(trees[0], &graphs[0]), views(trees[1], &graphs[1]))
    else {
        return;
    };
    for file in files.iter_mut().filter(|f| f["status"] == "UNSUPPORTED") {
        let key = file["path"].as_str().expect("file path");
        let [Some(a), Some(b)] = trees.map(|tree| tree.files.get(key)) else {
            continue;
        };
        let paths = [a.path.as_str(), b.path.as_str()];
        if !paths.into_iter().all(jsx::supported) {
            continue;
        }
        let [Some(x), Some(y)] = [a, b].map(super::File::declaration_source) else {
            continue;
        };
        let start = Instant::now();
        if started.elapsed().as_secs() >= 120 || *remaining == 0 {
            file["status"] = json!("TIMEOUT");
            file["diagnostic"] = json!("linked JSX scheduling budget exhausted");
            continue;
        }
        let components = match left.compare(&mut right, key) {
            Err(error) => {
                file["diagnostic"] = json!(error);
                continue;
            }
            Ok(components) => components,
        };
        if components.len() > *remaining {
            file["status"] = json!("TIMEOUT");
            file["diagnostic"] = json!("linked JSX observation budget exceeded");
            continue;
        }
        *remaining -= components.len();
        let mut queries = components.len();
        let mut report = jsx::verify(
            paths,
            [x.text, y.text],
            components,
            &mut queries,
            started,
            start,
        );
        report["linkage"] = json!("closed-react-jsx-v1");
        report["scope"] = json!(
            "All component exports paired by public name. Independently mount each root. Expand all local JSX dependencies to host descriptors. No DOM, event delivery or React runtime guarantee."
        );
        report["observable_equivalence"] = json!(
            "Ordered expanded host and fragment trees with Object.is on primitive leaves and positional handler tokens, at mount and after every finite sequence of indexed button invocations."
        );
        report["assumptions"][0] = json!(
            "Pure acyclic ESM initialization. Standard automatic React JSX transform, stable hook runtime, fixed positions for stateful children, immutable data props and pristine Object.prototype."
        );
        report["trusted_computing_base"].as_array_mut().expect("TCB").push(json!("Parity JSX module validation, project resolution, prop substitution and instance mapping"));
        report["resource_budget"]["expanded_source_bytes"] = json!(262_144);
        file["imports"] = json!([left.imports(key), right.imports(key)]);
        file["status"] = report["status"].clone();
        file["linked_jsx"] = report;
        file.as_object_mut().expect("file").remove("diagnostic");
    }
}

pub(super) fn contract(r: &mut Json) {
    r["scope"] = json!(
        "All runtime files and public exports in closed acyclic ESM graphs. Pure operations use their exact-arity contracts. JSX component exports use independent mounts and fully expanded host descriptors. Excludes bundlers, browser event delivery, DOM effects, reflection and identity."
    );
    r["observable_equivalence"] = json!(
        "Effect-free initialization, Object.is on primitive exports and matching shapes and result components for pure calls. For linked JSX, compare every exported component at mount and after all finite sequences of supported actions."
    );
    r["assumptions"][0] = json!(
        "Stable snapshots with recorded case-sensitive local resolution, root bundler configuration, standard React automatic JSX transform and pristine React hooks. No other external runtime imports, inherited settings, transforms or caller reflection."
    );
    r["assumptions"][1] = json!(
        "All pure operation inputs and component props satisfy their respective contracts. Isolated declarations have no application credit."
    );
}
