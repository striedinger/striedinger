use super::{Json, Snapshot, json};
use std::time::Instant;

const FILES: usize = 512;
const LIMIT: usize = 256;
const SECONDS: u64 = 10;

pub(super) fn run(
    outputs: &[Snapshot; 2],
    changes: &[Json],
    parent: &mut Json,
    mut sites: Option<&mut Vec<parity_core::HostChange>>,
) {
    let start = Instant::now();
    let mut files = Vec::new();
    let mut returns = Vec::new();
    let mut queries = Queries::default();
    let mut writes = Vec::new();
    let mut frames = Vec::new();
    let mut modules = None;
    let mut paths = Vec::new();
    let mut skipped = vec![];
    let mut scanned = 0;
    let mut count = 0;
    let mut truncated = false;
    for change in changes {
        if change["method"] != "static_render_replay"
            && change["method"] != "linked_render_replay"
            && change["method"] != "component_render_replay"
            && (change["status"] != "UNSUPPORTED" || change["method"] != "selector")
        {
            continue;
        }
        let path = change["runtime_path"].as_str().expect("runtime path");
        let texts = outputs
            .each_ref()
            .map(|output| output.files[path].source().expect("emitted module").text);
        if !texts.iter().all(|s| s.contains("react/jsx-runtime")) {
            continue;
        }
        if scanned == FILES || count == LIMIT || start.elapsed().as_secs() >= SECONDS {
            truncated = true;
            break;
        }
        scanned += 1;
        let Ok(mut rows) = parity_core::host_changes(texts) else {
            skipped.push(path);
            continue;
        };
        if rows.is_empty() {
            continue;
        }
        if rows.len() > LIMIT - count {
            rows.truncate(LIMIT - count);
            truncated = true;
        }
        for (index, row) in rows.iter().enumerate() {
            let visits = row.list_check().and_then(|list| {
                let files = modules.get_or_insert_with(|| {
                    outputs.each_ref().map(|tree| tree.module_files().collect())
                });
                list.visit_check(path, files)
            });
            queries.push(row, files.len(), index, returns.len(), visits);
            if let Some(renders) = row.initial_render.as_deref() {
                if let Some(link) = &row.range_write {
                    if let Some(replay) = &link.replay {
                        if frames.len() < 8 {
                            let files = modules.get_or_insert_with(|| {
                                outputs.each_ref().map(|tree| tree.module_files().collect())
                            });
                            if let Some(analysis) = row.frame_paths(path, files) {
                                paths.push(json!({"frame_pair":frames.len(),"analysis":analysis}));
                            }
                        }
                        frames.push(json!({"range_pair":writes.len(),"replay":replay}));
                    }
                    writes.push(json!({"return_pair":returns.len(),"transition":link}));
                }
                returns.push(json!({"file":files.len(), "site":index, "renders":renders}));
            }
        }
        count += rows.len();
        files.push(
            json!({"runtime_path":path,"emitted_sha256":change["emitted_sha256"],"sites":rows}),
        );
        if let Some(batch) = sites.as_mut() {
            batch.extend(rows);
        }
    }
    if scanned == 0 {
        return;
    }
    if !paths.is_empty() {
        parent["frame_paths"] = path_report(&paths, frames.len() > 8);
    }
    range_evidence(parent, &writes, &frames);
    queries.report(parent);
    if !returns.is_empty() {
        parent["host_returns"] = return_report(&returns);
    }
    parent["host_changes"] = json!({
        "schema_version":"parity.host-changes.v1","status":"INCONCLUSIVE",
        "scope":"Literal host differences at paired JSX call sites in unresolved emitted modules. No reachability, rendering, accessibility or application verdict.",
        "input_domain":"Any executions reaching both selected calls with their literal arguments intact.",
        "observable_equivalence":"Equality of the JSX tag string and, when known on both sides, the presence and exact string value of the explicit own role prop. Other props, keys, effects, DOM and implicit roles are outside this projection.",
        "assumptions":["Successful module initialization, stable imports and ordinary JSX runtime calls with completed argument evaluation.","Paths label corresponding syntax slots only. Matching conditions need not produce the same value."],
        "trusted_computing_base":["Pinned TypeScript emission","Oxc spans, syntax and bindings","Parity JSX path pairing and literal extraction"],
        "resource_budget":{"files":FILES,"sites":LIMIT,"sites_per_file":16,"path_steps":32,"syntax_units":8192,"scheduling_seconds":SECONDS},
        "scanned":scanned,"skipped":skipped,"truncated":truncated,"sites":count,"duration_ms":start.elapsed().as_secs_f64()*1000.,"files":files,
    });
}

#[derive(Default)]
struct Queries {
    roles: Vec<Json>,
    subtrees: Vec<Json>,
    lists: Vec<Json>,
    visits: Vec<Json>,
    mapped: Vec<Json>,
}

impl Queries {
    fn push(
        &mut self,
        row: &parity_core::HostChange,
        file: usize,
        site: usize,
        next_return: usize,
        visits: Option<parity_core::VisitCheck<'_>>,
    ) {
        if let Some(check) = visits {
            if let Some(witness) = &row.mapped_return {
                self.mapped.push(json!({"file":file,"site":site,"visit_pair":self.visits.len(),"witness":witness}));
            }
            self.visits
                .push(json!({"list_pair":self.lists.len(),"check":check}));
        }
        if let Some(check) = row.list_check() {
            self.lists
                .push(json!({"subtree_pair":self.subtrees.len(),"check":check}));
        }
        self.subtrees
            .push(json!({"role_pair":self.roles.len(),"check":row.subtree_check()}));
        self.roles.push(json!({
            "file":file,"site":site,
            "return_pair":row.initial_render.as_ref().map(|_|next_return),
            "check":row.role_check,
        }));
    }

    fn report(self, parent: &mut Json) {
        if !self.roles.is_empty() {
            parent["role_checks"] = role_report(&self.roles);
            parent["subtree_checks"] = subtree_report(&self.subtrees);
        }
        if !self.mapped.is_empty() {
            parent["mapped_returns"] = mapped_report(&self.mapped);
        }
        if !self.visits.is_empty() {
            parent["visit_checks"] = visit_report(&self.visits);
        }
        if !self.lists.is_empty() {
            parent["list_checks"] = list_report(&self.lists);
        }
    }
}

fn mapped_report(pairs: &[Json]) -> Json {
    json!({
        "schema_version":"parity.mapped-returns.v1","status":"NOT_EQUIVALENT",
        "scope":"Only direct invocation of each indexed export with the recorded props and the returned descriptor tree. No route, browser, assistive technology or application verdict.",
        "input_domain":"The witness props are own string data fields of an ordinary null-prototype record, equal on both sides.",
        "observable_equivalence":"Number of occurrences of the queried role in the returned host descriptors, including the root. For a DOM interpretation use Testing Library DOM 10.4.2 and aria-query 5.3.0 with hidden true and no other filters.",
        "assumptions":[
            "Strict modules have completed initialization with stable imports. Standard Array.prototype.map, species and prototype chains throughout the private array lifetime. No interference or resource exhaustion.",
            "jsx and jsxs are inert total constructors preserving the host tag, fields and children with ordinary numeric keys. No defaults, instrumentation or user callbacks.",
            "Only for a DOM interpretation, each descriptor mounts once below an HTML query container, preserving attributes and structure with no other elements or mutations."
        ],
        "trusted_computing_base":["Pinned TypeScript emission and Oxc syntax, binding and reference resolution","Parity direct return, private receiver, key, callback and host role extraction","Parity count arithmetic. Lean checks the extracted witness only when prove-hosts succeeds."],
        "resource_budget":{"sites":LIMIT,"props_per_side":16,"keys":32,"hosts_per_item":32,"mapped_hosts":128},
        "rule":{"model":"jsx-mapped-returns-v1","sha256":super::sha256(crate::proof::hosts::MAPPED.as_bytes()),"checked_during_emission":false},
        "pairs":pairs
    })
}

fn visit_report(pairs: &[Json]) -> Json {
    json!({
        "schema_version":"parity.visit-checks.v1","status":"INCONCLUSIVE",
        "scope":"Visit counts and resulting role counts for supported literal and module-private array receivers at selected JSX maps. Imports supply initializer evidence only. No reachability, effects or application verdict.",
        "input_domain":"Every completed invocation under the linked list_checks contract with the indicated receiver shape. Each side has its own visit count. Null observation means at least one shape remains unresolved.",
        "observable_equivalence":"Per-role queryAllByRole counts after substituting independent numbers of present indices. Omitted roles have zero matches. Equal compares counts only.",
        "assumptions":[
            "Standard strict modules with completed initialization and standard Array.prototype.map, array species and prototype chains for the entire lifetime of each receiver. No inherited indices, instrumentation, caller inspection or interference.",
            "All recorded uses execute with standard dispatch if reached. The linked list, subtree and role contracts apply to the selected hosts. Shared visit counts are not required.",
            "Provider links use direct relative emitted-module resolution only. Exported arrays can escape and are never used to derive visit counts."
        ],
        "trusted_computing_base":["Linked JSX list rules","Oxc reference resolution, AST spans, private use checks and Rust arithmetic","Parity relative resolver and provider parsing for initializer diagnostics"],
        "resource_budget":{"sites":LIMIT,"max_length":256,"max_uses":16,"provider_bytes":65536,"provider_syntax_units":8192},
        "rule":{"model":"list-visits-v1","theorem":"Parity.ListVisits.sound","sha256":super::sha256(crate::proof::LIST_VISITS.as_bytes()),"checked_during_emission":false},
        "pairs":pairs
    })
}

fn list_report(pairs: &[Json]) -> Json {
    json!({
        "schema_version":"parity.list-checks.v1","status":"INCONCLUSIVE",
        "scope":"Conditional role counts for a single mapped child in each selected JSX subtree. No proof of shared visit count, callback effects, page reachability or application behavior.",
        "input_domain":"Fixed hosts plus one item tree per completed callback. Each role count is fixed + visits * per_visit on that side. Omitted roles have zero matches.",
        "observable_equivalence":"Equal counts under the linked role_checks queries, including hidden elements. Each equal_at assumes both maps have the same number of visits. All means every such count. Finite lists the exact natural numbers giving equality.",
        "assumptions":[
            "Both calls use standard Array.prototype.map on ordinary arrays with standard species, stable indexed data and no inherited indices or interference. Count present indices, skipping holes.",
            "Both evaluations and every callback complete normally. Fixed markup mounts once and each returned item mounts once, under the linked subtree contract. Every text_inputs expression contributes only primitive text or no element on every visit.",
            "Equality sets describe a shared visit parameter only. Receiver identity, lengths and sparsity can differ. Source text does not establish the shared count."
        ],
        "trusted_computing_base":["Linked JSX subtree and role mappings","Oxc callback and return extraction, Rust coefficient construction and finite enumeration"],
        "resource_budget":{"sites":LIMIT,"hosts_per_part":32,"expressions_per_part":128,"depth":16,"prefix_statements":16},
        "rule":{"model":"list-queries-v1","theorem":"Parity.ListQueries.sound","sha256":super::sha256(crate::proof::LIST_QUERIES.as_bytes()),"checked_during_emission":false},
        "pairs":pairs
    })
}

fn return_report(returns: &[Json]) -> Json {
    json!({
        "schema_version":"parity.host-returns.v1","status":"NOT_EQUIVALENT",
        "scope":"Only the listed descriptor paths on direct initial invocation of each paired export. No application, effect, DOM or accessibility verdict.",
        "input_domain":"Same ordinary null-prototype data record as props on both sides. Each key in either record_props list must hold another such record. Other data values are unrestricted.",
        "observable_equivalence":"Equal tag and explicit own role at the indexed host_changes path in the returned descriptor tree. Every listed pair differs.",
        "assumptions":[
            "Both modules and imported bindings are initialized and stable. Direct invocation uses a fresh hook dispatcher with sufficient resources.",
            "useRef(null) returns a fresh ref. useEffect registers its setup without invoking it. Neither operation throws or runs user code.",
            "jsx and jsxs are total, inert constructors preserving tag and own config fields, including children. Imported element types are opaque. No defaults, rendering, commit or ref callbacks."
        ],
        "trusted_computing_base":["Pinned TypeScript emission","Oxc spans, syntax and binding resolution","Parity initial render rules, descriptor path matching and literal extraction"],
        "resource_budget":{"props":32,"hooks":16,"depth":32,"expressions":256},
        "pairs":returns
    })
}

fn subtree_report(pairs: &[Json]) -> Json {
    json!({
        "schema_version":"parity.subtree-checks.v1","status":"INCONCLUSIVE",
        "scope":"Root-inclusive role counts for the selected JSX subtree only. No page, identity, ordering, visibility, effect or accessibility verdict.",
        "input_domain":"Every bit assignment to switches. Each [side,node] uses possible[0] for a clear bit and possible[1] for a set bit. Omitted roles have zero matches on both sides.",
        "observable_equivalence":"Equal queryAllByRole counts per modeled role with hidden true and no filters. Each witness mask indexes an abstract assignment, with switch zero at the least significant bit.",
        "assumptions":[
            "The linked role_checks contract applies at every host. Both subtrees mount exactly once as listed below separate containers, with no added, removed or moved elements.",
            "Every listed text_inputs expression produces only primitive text or no element. Static arrays flatten in order. No raw HTML, portals, interference or failed renders.",
            "A named switch additionally requires the linked host_returns contract. The same direct prop supplies a string or nullish alt on all listed images with identical attribute conversion. Other switches vary independently."
        ],
        "trusted_computing_base":["Linked role and initial render rules","Oxc child extraction, prop resolution, switch enumeration and Rust counting"],
        "rule":{"model":"subtree-queries-v1","theorem":"Parity.SubtreeQueries.sound","sha256":super::sha256(crate::proof::SUBTREE_QUERIES.as_bytes()),"checked_during_emission":false},
        "resource_budget":{"sites":LIMIT,"hosts_per_side":32,"expressions_per_side":128,"depth":16,"switches":8},
        "pairs":pairs
    })
}

fn role_report(pairs: &[Json]) -> Json {
    json!({
        "schema_version":"parity.role-checks.v1","status":"INCONCLUSIVE",
        "scope":"Only the selected HTML element in each host_changes slot. No reachability, mounting, browser accessibility, name, visibility or application verdict.",
        "input_domain":"Every independent combination of recorded role alternatives. Dynamic alt and label attributes may be absent, empty or nonempty.",
        "observable_equivalence":"Membership of this element in queryAllByRole for each modeled role, with hidden true and no other filters. Null denotes no matching role.",
        "assumptions":[
            "Both calls are reached and each host exists in the HTML namespace below the query container. Standard HTML and selector behavior. The element is queried directly, without shadow boundaries.",
            "Literal role, alt, aria-label, aria-labelledby and range type attributes are preserved as recorded. Absent attributes stay absent. No unmodeled overrides or mutations.",
            "Testing Library defaults except hidden true. No role fallbacks, name, description, state or value filters."
        ],
        "trusted_computing_base":["Pinned TypeScript emission and Oxc JSX extraction","Parity role mapping, literal attribute checks and finite comparison","Testing Library DOM and aria-query selector semantics"],
        "versions":{"@testing-library/dom":"10.4.2","aria-query":"5.3.0"},
        "rule":{"model":"role-queries-v1","theorem":"Parity.RoleQueries.sound","sha256":super::sha256(crate::proof::ROLE_QUERIES.as_bytes()),"checked_during_emission":false},
        "resource_budget":{"sites":LIMIT,"alternatives_per_side":2},
        "pairs":pairs
    })
}

fn range_evidence(parent: &mut Json, writes: &[Json], frames: &[Json]) {
    if !frames.is_empty() {
        parent["frame_replays"] = json!({
            "schema_version":"parity.frame-replays.v1",
            "status":"TESTED_ONLY",
            "scope":"Concrete executions of linked effect setups and delivered animation frames in the Parity host model. No route, browser, accessibility or application verdict.",
            "input_domain":"Fresh setup per case. The named prop is the indicated number or an opaque media stream. Other required record props are empty. Audio frames fill every sample with the indicated value.",
            "observable_equivalence":"Compare range readings after each delivered frame. The write is computed by interpreting the linked call argument. The native child retains its initial value.",
            "assumptions":[
                "Initial render assumptions apply. Descriptors mount directly with stable refs and parents. Run the one effect once, then deliver pending callbacks in order without other work or cleanup.",
                "Standard globals and prototypes. Frame IDs start at 1. Canvas is initially 300 by 150 with zero client dimensions, device pixel ratio 1, inert drawing and style operations.",
                "Audio setup succeeds. A connected analyser copies the prescribed samples synchronously. The only range mutation is the recorded parent attribute write. No exceptions or interference."
            ],
            "trusted_computing_base":["Pinned TypeScript emission", "Oxc syntax, spans and lexical references", "Parity initial render, range linkage, concrete interpreter and host model"],
            "resource_budget":{"steps_per_module": 1_000_000, "depth": 48, "locals": 64, "buffer_length": 2048, "frames_per_case": 3},
            "pairs":frames
        });
    }
    if !writes.is_empty() {
        parent["range_writes"] = json!({
            "schema_version":"parity.range-writes.v1","status":"INCONCLUSIVE",
            "scope":"Potential stale meter or progress value after moving the control from a parent to a native child or conversely. No claim about execution, accessibility or application behavior.",
            "input_domain":"Synthetic writes of 0 and maximum to the parent aria-valuenow attribute. Values and bounds are nonnegative 16-bit integers. These probes do not evaluate the source argument.",
            "observable_equivalence":"After each write, compare the parent aria-valuenow for an explicit range role with the native child value for the other layout.",
            "assumptions":[
                "Initial render assumptions apply. The indicated hosts mount directly with the detected initial attributes and stable parent relationships.",
                "The captured ref points at the indicated host. The selected setAttribute operation completes with the same decimal value on each side and only changes the parent attribute.",
                "No other writes, remounts or user code intervene. The effect and any frame callback may be unreachable."
            ],
            "trusted_computing_base":["Pinned TypeScript emission","Oxc syntax, spans and bindings","Parity descriptor, hook and write linkage and two-location range model"],
            "rule":{"model":"range-write-v1","sha256":super::sha256(crate::proof::RANGE_WRITE.as_bytes()),"theorem":"Parity.RangeWrite.traceCorrect","checked_in_this_run":false},
            "pairs":writes
        });
    }
}

fn path_report(paths: &[Json], truncated: bool) -> Json {
    json!({
        "schema_version":"parity.frame-paths.v1",
        "status":"INCONCLUSIVE",
        "scope":"Conditional links from a button handler to an audio frame replay in unchanged parent, trigger and hook modules. No event delivery, permission, route, DOM or application verdict.",
        "input_domain":"All four combinations of null or fulfilled stream and initial or selected hook state. Each projection is independent. No render ordering is inferred.",
        "observable_equivalence":"Presence of the trigger and child JSX descriptors at the two selected conditional slots. The child receives the stream used by the referenced frame replay.",
        "assumptions":[
            "Successful initialization, stable relative imports, ordinary JSX and React hooks. The selected returns are reached and the button forwards the indicated handler unchanged.",
            "Assume an enabled click reaches the listener, all recorded early exit tests are false and getUserMedia fulfills with a truthy stream. Other statements, errors and rejection paths are not interpreted.",
            "The identified action and setters are reached. Each projection assumes the indicated committed values without interference. Running the child additionally requires the frame_replays assumptions."
        ],
        "trusted_computing_base":["Pinned TypeScript emission", "Oxc syntax, spans and bindings", "Parity relative resolution, callback linkage and conditional projection"],
        "resource_budget":{"frame_pairs": 8, "parent_candidates": 32, "paths_per_pair": 8, "early_exits": 8, "syntax_units": 8192},
        "truncated":truncated,"pairs":paths
    })
}
