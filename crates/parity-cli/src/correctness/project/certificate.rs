use crate::{Json, json, proof, sha256, write_new};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write;

const PRELUDE: &str = include_str!("../../../../parity-core/proofs/ApplicationSafety.lean");
const LIMIT: usize = 1024 * 1024;

pub(super) fn options<'a>(combined: bool, rest: &mut &'a [String]) -> Option<(&'a str, bool)> {
    if combined
        && let [flag, path, tail @ ..] = *rest
        && matches!(flag.as_str(), "--emit-lean" | "--check-lean")
        && !path.is_empty()
        && !path.starts_with("--")
    {
        *rest = tail;
        return Some((path, flag == "--check-lean"));
    }
    None
}

fn tag(value: &Json) -> Result<usize, String> {
    [
        "unknown",
        "undefined",
        "null",
        "number",
        "string",
        "boolean",
        "array",
        "record",
        "bigint",
        "typed_array",
        "set",
        "map",
        "date",
        "promise",
        "blob",
        "array_buffer",
        "url",
        "regexp",
        "worker",
        "weak_set",
        "weak_map",
        "function",
        "data_view",
        "audio_context",
        "offscreen_canvas",
        "image_bitmap",
        "media_stream",
        "dom_element",
        "intl_date_time_format",
        "intl_list_format",
        "intl_segmenter",
        "class_instance",
        "dom_node",
        "canvas_context_2d",
        "media_track",
        "fetch_response",
        "file",
        "oscillator_node",
        "stereo_panner_node",
        "gain_node",
        "audio_buffer_source",
    ]
    .iter()
    .position(|t| value == *t)
    .ok_or_else(|| "unsupported certificate tag".into())
}

type Row = (usize, usize, Vec<usize>);

#[derive(Default)]
struct Tables {
    parameters: BTreeSet<Row>,
    validated: BTreeSet<Row>,
    guarded: BTreeSet<Row>,
    setters: BTreeSet<Row>,
    proposals: BTreeSet<Row>,
    inputs: BTreeSet<(usize, Vec<usize>, Vec<&'static str>)>,
    guard_digest: Option<String>,
    sites: usize,
    cells: BTreeSet<Row>,
    open: BTreeSet<Row>,
    rejected: BTreeSet<Row>,
    open_sites: usize,
    rejected_sites: usize,
    modules: usize,
    host_edges: usize,
    dependency_edges: usize,
    edges: Vec<(u64, u64)>,
}

fn outputs(t: &Json, empty: usize, writes: &mut BTreeSet<usize>) -> Result<(), String> {
    writes.insert(tag(&t["output"])?);
    if let Some(value) = t.get("also_empty") {
        if !matches!(empty, 1 | 2) || tag(value)? != empty {
            return Err("invalid empty alternative".into());
        }
        writes.insert(empty);
    }
    if let Some(entries) = t.get("dispatch") {
        for w in entries.as_array().ok_or("invalid dispatch")? {
            writes.insert(tag(&w["output"])?);
        }
    }
    Ok(())
}

impl Tables {
    fn state(&mut self, s: &Json, status: &Json) -> Result<(), String> {
        let inv = tag(&s["invariant"])?;
        let empty = s.get("initial_empty").map(tag).transpose()?.unwrap_or(0);
        let mut writes = BTreeSet::new();
        for t in s["transitions"].as_array().ok_or("missing transitions")? {
            outputs(t, empty, &mut writes)?;
        }
        if status == "MODEL_CHECKED" {
            self.sites += 1;
            self.cells
                .insert((inv, empty, writes.into_iter().collect()));
        } else {
            writes.remove(&0);
            if status == "VIOLATED" {
                self.rejected_sites += 1;
                self.rejected
                    .insert((inv, empty, writes.into_iter().collect()));
            } else {
                self.open_sites += 1;
                let seed = if empty == 0 { inv } else { empty };
                self.open.insert((seed, inv, writes.into_iter().collect()));
            }
        }
        Ok(())
    }

    fn input_contract(&mut self, check: &Json) -> Result<(), String> {
        let state = &check["state"];
        let initial = tag(&state["invariant"])?;
        if check["reason"] != "unresolved_transition" || state.get("initial_empty").is_some() {
            return Err("invalid input contract origin".into());
        }
        let mut known = BTreeSet::new();
        let mut pending = BTreeSet::new();
        for t in state["transitions"]
            .as_array()
            .ok_or("missing input contract writes")?
        {
            let kind = tag(&t["output"])?;
            if kind == 0 {
                pending.insert(match t["operation"].as_str() {
                    Some("=") => ".assign",
                    Some("dispatch") => ".dispatch",
                    Some("+=") => ".add",
                    _ => return Err("unsupported contract operation".into()),
                });
            } else {
                known.insert(kind);
            }
        }
        if pending.is_empty() {
            return Err("empty input contract".into());
        }
        self.inputs.insert((
            initial,
            known.into_iter().collect(),
            pending.into_iter().collect(),
        ));
        Ok(())
    }

    fn result_contract(
        &mut self,
        check: &Json,
        entry: &Json,
        requirements: &[Json],
    ) -> Result<(), String> {
        let state = &check["state"];
        let payload = entry.get("proposed").unwrap_or(&state["invariant"]);
        let inv = tag(payload)?;
        if inv <= 2 || payload != &entry["candidate"]["state"]["invariant"] {
            return Err("invalid result payload".into());
        }
        let seed = match check["reason"].as_str() {
            Some("unresolved_transition") if entry.get("proposed").is_none() => false,
            Some("unestablished_payload")
                if state["invariant"] == "unknown" && state.get("initial_empty").is_some() =>
            {
                false
            }
            Some("unmodeled_initializer" | "unmodeled_state_or_binding")
                if state["invariant"] == "unknown" && state.get("initial_empty").is_none() =>
            {
                true
            }
            _ => return Err("invalid result contract origin".into()),
        };
        if seed
            && !requirements
                .iter()
                .any(|r| r["initial"].is_array() && r["admitted"] == json!([payload]))
        {
            return Err("missing initializer contract".into());
        }
        let empty = state
            .get("initial_empty")
            .map(tag)
            .transpose()?
            .unwrap_or(0);
        let mut allowed = vec![payload];
        if empty != 0 {
            allowed.push(&state["initial_empty"]);
        }
        let mut known = BTreeSet::new();
        let mut pending = usize::from(seed);
        for t in state["transitions"]
            .as_array()
            .ok_or("missing setter writes")?
        {
            outputs(t, empty, &mut known)?;
            if t["output"] == "unknown" {
                pending += 1;
                if !matches!(
                    (check["kind"].as_str(), t["operation"].as_str()),
                    (Some("hook_state"), Some("escape" | "dispatch" | "update"))
                        | (
                            Some("binding_state"),
                            Some(
                                "=" | "pattern"
                                    | "+="
                                    | "??="
                                    | "&&="
                                    | "||="
                                    | "*="
                                    | "-="
                                    | "/="
                                    | "%="
                                    | "**="
                                    | "&="
                                    | "|="
                                    | "^="
                                    | "<<="
                                    | ">>="
                                    | "++"
                                    | "--"
                            )
                        )
                ) || !requirements
                    .iter()
                    .any(|r| r["result_of"] == t["span"] && r["admitted"] == json!(allowed))
                {
                    return Err("missing result postcondition".into());
                }
            }
        }
        known.remove(&0);
        if pending == 0 || pending != requirements.len() {
            return Err("invalid result contract".into());
        }
        let rows = if entry.get("proposed").is_some() {
            &mut self.proposals
        } else {
            &mut self.setters
        };
        rows.insert((inv, empty, known.into_iter().collect()));
        Ok(())
    }

    fn guarded_evidence(&mut self, report: &Json) -> Result<(), String> {
        if let Some(plan) = report.get("state_guards") {
            let mut guarded = Self::default();
            let modules = plan["modules"]
                .as_object()
                .ok_or("missing guarded modules")?;
            for (path, m) in modules {
                let original = report["project"]["modules"][path]["checks"]
                    .as_array()
                    .ok_or("missing guard baseline")?;
                for entry in m["sites"].as_array().ok_or("missing guarded sites")? {
                    let prior = original
                        .iter()
                        .find(|c| c.get("state").is_some() && c["span"] == entry["site"])
                        .ok_or("missing input contract site")?;
                    let req = entry["requires"]
                        .as_array()
                        .ok_or("missing guard contract")?;
                    if entry.get("proposed").is_some()
                        || req.iter().any(|r| r.get("result_of").is_some())
                    {
                        self.result_contract(prior, entry, req)?;
                    } else {
                        self.input_contract(prior)?;
                    }
                    let c = &entry["candidate"];
                    guarded.state(&c["state"], &c["status"])?;
                }
            }
            if plan["sites"] != guarded.sites
                || guarded.open_sites != 0
                || guarded.rejected_sites != 0
            {
                return Err("incomplete guarded candidate evidence".into());
            }
            self.guarded = guarded.cells;
            self.guard_digest = Some(sha256(
                &serde_json::to_vec(plan).map_err(|e| e.to_string())?,
            ));
        }
        Ok(())
    }

    fn parameter_evidence(&mut self, report: &Json, key: &str) -> Result<(), String> {
        let guarded = key == "input_guards";
        let Some(analysis) = report.get(key) else {
            return Ok(());
        };
        let mut conditional = Self::default();
        for (module, entries) in analysis["modules"]
            .as_object()
            .ok_or("missing parameter modules")?
        {
            for entry in entries.as_array().ok_or("invalid parameter entries")? {
                let index = entry["index"]
                    .as_u64()
                    .and_then(|v| usize::try_from(v).ok())
                    .ok_or("invalid parameter site")?;
                let base = &report["project"]["modules"][module]["checks"][index];
                let check = &entry["check"];
                if base["status"] != "UNSUPPORTED"
                    || (!guarded && check["span"] != base["span"])
                    || check["kind"] != base["kind"]
                {
                    return Err("parameter site differs from original".into());
                }
                if check["status"] == "MODEL_CHECKED"
                    && let Some(state) = check.get("state")
                {
                    conditional.state(state, &check["status"])?;
                }
            }
        }
        if guarded {
            self.validated = conditional.cells;
        } else {
            self.parameters = conditional.cells;
        }
        Ok(())
    }
    fn extract(report: &Json) -> Result<Self, String> {
        let mut tables = Self::default();
        let modules = report["project"]["modules"]
            .as_object()
            .ok_or("missing project")?;
        let mut ranks = BTreeMap::new();
        let mut seen = BTreeSet::new();
        for (name, m) in modules {
            let startup = &m["initialization"];
            if startup["closure"] == "MODEL_CHECKED" {
                let order = startup["order"]
                    .as_u64()
                    .ok_or("missing initialization rank")?;
                if !seen.insert(order) {
                    return Err("duplicate initialization rank".into());
                }
                ranks.insert(
                    name.as_str(),
                    order + 1 + u64::from(report["policy"]["dependency_startup"] == true),
                );
            }
            for c in m["checks"].as_array().ok_or("missing checks")? {
                if let Some(state) = c.get("state") {
                    tables.state(state, &c["status"])?;
                }
            }
        }
        tables.modules = ranks.len();
        for (&name, &i) in &ranks {
            let hosts = &modules[name]["initialization"]["host_requests"];
            let mut dependencies = modules[name]["initialization"]["dependency_requests"]
                .as_array()
                .into_iter()
                .flatten()
                .peekable();
            let mut external = hosts.as_array().into_iter().flatten().peekable();
            for (n, r) in modules[name]["requests"]
                .as_array()
                .ok_or("missing requests")?
                .iter()
                .enumerate()
            {
                if matches!(r["kind"].as_str(), Some("dynamic" | "module_url")) {
                    continue;
                }
                if external.next_if(|id| **id == n).is_some() {
                    if report["policy"]["framework_startup"] != true
                        || r["kind"] != "import"
                        || !r["target"].is_null()
                    {
                        return Err("invalid external startup edge".into());
                    }
                    tables.host_edges += 1;
                    tables.edges.push((i, 0));
                    continue;
                }
                if dependencies.next_if(|id| **id == n).is_some() {
                    let spec = r["specifier"].as_str().ok_or("missing dependency name")?;
                    if report["policy"]["dependency_startup"] != true
                        || r["kind"] != "import"
                        || !r["target"].is_null()
                        || report["project"]["dependencies"]["modules"][spec]["startup"]
                            != "MODEL_CHECKED"
                    {
                        return Err("invalid checked dependency edge".into());
                    }
                    tables.dependency_edges += 1;
                    tables.edges.push((i, 1));
                    continue;
                }
                let target = r["target"].as_str().ok_or("unresolved dependency")?;
                tables
                    .edges
                    .push((i, *ranks.get(target).ok_or("uncertified provider")?));
            }
            if external.next().is_some() || dependencies.next().is_some() {
                return Err("unmatched external edge".into());
            }
        }
        tables.guarded_evidence(report)?;
        tables.parameter_evidence(report, "parameter_analysis")?;
        tables.parameter_evidence(report, "input_guards")?;
        if tables.edges.len() > 8192
            || tables.cells.len()
                + tables.rejected.len()
                + tables.open.len()
                + tables.parameters.len()
                + tables.validated.len()
                + tables.guarded.len()
                + tables.inputs.len()
                + tables.setters.len()
                + tables.proposals.len()
                > 1024
        {
            return Err("application certificate table limit exceeded".into());
        }
        Ok(tables)
    }

    fn links(&self, script: &mut String) {
        if self.edges.len() <= 1024 {
            let _ = writeln!(script, "def links : List Edge := {:?}", self.edges);
            script.push_str(
                "theorem initialization : ∀ i, ¬ Path links i i := acyclic links (by decide)\n",
            );
            return;
        }
        script.push_str("theorem joined {xs ys : List Edge} (a : checked descends xs = true) (b : checked descends ys = true) : checked descends (xs ++ ys) = true := by
  induction xs with
  | nil => exact b
  | cons x xs ih =>
    have parts := both a
    change (descends x && checked descends (xs ++ ys)) = true
    rw [parts.1, ih parts.2]
    rfl
");
        let mut names = vec![];
        let mut proof = "(by decide)".to_owned();
        for (index, chunk) in self.edges.chunks(512).enumerate() {
            let name = format!("links{index}");
            let _ = writeln!(script, "def {name} : List Edge := {chunk:?}");
            names.push(name);
            if index > 0 {
                proof = format!("(joined {proof} (by decide))");
            }
        }
        let _ = writeln!(script, "def links := {}", names.join(" ++ "));
        let _ = writeln!(
            script,
            "theorem initialization : ∀ i, ¬ Path links i i := acyclic links {proof}"
        );
    }

    fn partial(&self, script: &mut String, expected: &mut String) {
        if !self.open.is_empty() {
            let rows = self
                .open
                .iter()
                .map(|(seed, inv, writes)| format!("⟨{seed},{inv},{writes:?}⟩"))
                .collect::<Vec<_>>()
                .join(",");
            let _ = writeln!(script, "def partialSlots : List OpenCell := [{rows}]");
            script.push_str("theorem conditionalDomains : ∀ o ∈ partialSlots, o.indexed = true ∧ ∀ i p more,
    let s := o.fill i p more
    s.valid = true ↔ (s.payload > 2 ∧ s.empty < 3 ∧ ∀ x, Reached s x → s.accepts x = true) := domains partialSlots (by decide)
#print axioms conditionalDomains
");
            expected.push_str("'conditionalDomains' does not depend on any axioms\n");
        }
        if !self.rejected.is_empty() {
            let rows = Self::rows(&self.rejected);
            let _ = writeln!(script, "def rejectedSlots : List Cell := [{rows}]");
            script.push_str("theorem incompatible : ∀ s ∈ rejectedSlots, s.noCompletion := noCompletion rejectedSlots (by decide)\n#print axioms incompatible\n");
            expected.push_str("'incompatible' does not depend on any axioms\n");
        }
    }

    fn rows(rows: &BTreeSet<Row>) -> String {
        rows.iter()
            .map(|(inv, empty, writes)| {
                let payload = format!("⟨{inv},{empty},{inv},{writes:?}⟩");
                if *empty == 0 {
                    payload
                } else {
                    format!("⟨{inv},{empty},{empty},{writes:?}⟩,{payload}")
                }
            })
            .collect::<Vec<_>>()
            .join(",")
    }

    fn script(&self, digest: &str) -> (String, String) {
        let mut script = format!(
            "{PRELUDE}\nopen ParityApplication\ndef sourceDigest : String := \"{digest}\"\n"
        );
        let mut expected = String::new();
        if !self.cells.is_empty() {
            let cells = Self::rows(&self.cells);
            let _ = writeln!(script, "def slots : List Cell := [{cells}]");
            script.push_str("theorem preservation : ∀ s ∈ slots, ∀ x, Reached s x → s.accepts x = true := invariant slots (by decide)\n#print axioms preservation\n");
            expected.push_str("'preservation' does not depend on any axioms\n");
            script.push_str("theorem interleavedPreservation {n : Nat} (table : Fin n → Cell) (listed : ∀ i, table i ∈ slots) (after : Fin n → Nat) (run : Interleaved table after) : ∀ i, (table i).accepts (after i) = true := productInvariant slots preservation table listed after run\n#print axioms interleavedPreservation\n");
            expected.push_str("'interleavedPreservation' does not depend on any axioms\n");
        }
        if !self.validated.is_empty() {
            let slots = Self::rows(&self.validated);
            let _ = writeln!(script, "def validatedSlots : List Cell := [{slots}]");
            script.push_str("theorem inputGuardPreservation : ∀ s ∈ validatedSlots, ∀ x, Reached s x → s.accepts x = true := invariant validatedSlots (by decide)\n#print axioms inputGuardPreservation\n");
            expected.push_str("'inputGuardPreservation' does not depend on any axioms\n");
        }
        if !self.parameters.is_empty() {
            let slots = Self::rows(&self.parameters);
            let _ = writeln!(script, "def parameterSlots : List Cell := [{slots}]");
            script.push_str("theorem parameterPreservation : ∀ s ∈ parameterSlots, ∀ x, Reached s x → s.accepts x = true := invariant parameterSlots (by decide)\n#print axioms parameterPreservation\n");
            expected.push_str("'parameterPreservation' does not depend on any axioms\n");
        }
        if let Some(binding) = &self.guard_digest {
            let _ = writeln!(script, "def guardDigest : String := \"{binding}\"");
            if !self.inputs.is_empty() {
                let inputs = self
                    .inputs
                    .iter()
                    .map(|(initial, known, pending)| {
                        format!("⟨{initial},{known:?},[{}]⟩", pending.join(","))
                    })
                    .collect::<Vec<_>>()
                    .join(",");
                let _ = writeln!(script, "def inputSlots : List InputCell := [{inputs}]");
                script.push_str("theorem sourceUnderInputs : ∀ c ∈ inputSlots, ∀ x, InputReached c x → x = c.initial := inputInvariant inputSlots (by decide)\n#print axioms sourceUnderInputs\n");
                expected.push_str("'sourceUnderInputs' does not depend on any axioms\n");
            }
            if !self.setters.is_empty() {
                let cells = Self::rows(&self.setters);
                let _ = writeln!(script, "def setterSlots : List Cell := [{cells}]");
                script.push_str("theorem sourceUnderActions : ∀ s ∈ setterSlots, ∀ actions : SetterAction → Prop, (∀ a, actions a → a.preserves s) → ∀ k, SetterReached s actions k → s.accepts k = true := setterInvariant setterSlots (by decide)\n#print axioms sourceUnderActions\n");
                expected.push_str("'sourceUnderActions' does not depend on any axioms\n");
            }
            if !self.guarded.is_empty() {
                let guarded = Self::rows(&self.guarded);
                let _ = writeln!(script, "def guardedSlots : List Cell := [{guarded}]");
                script.push_str("theorem guardedPreservation : ∀ s ∈ guardedSlots, ∀ x, Reached s x → s.accepts x = true := invariant guardedSlots (by decide)\n#print axioms guardedPreservation\n");
                expected.push_str("'guardedPreservation' does not depend on any axioms\n");
            }
        }
        self.partial(&mut script, &mut expected);
        if !self.proposals.is_empty() {
            let proposals = self
                .proposals
                .iter()
                .map(|(kind, seed, known)| format!("(⟨{seed},0,{known:?}⟩,{kind})"))
                .collect::<Vec<_>>()
                .join(",");
            let _ = writeln!(script, "def proposedSlots : List Proposal := [{proposals}]");
            script.push_str("theorem sourceUnderProposals : ∀ p ∈ proposedSlots, p.1 ∈ partialSlots ∧ p.1.payload = 0 ∧ ∀ actions : SetterAction → Prop, (∀ a, actions a → a.preserves (complete p)) → ∀ k, SetterReached (complete p) actions k → (complete p).accepts k = true := proposalInvariant partialSlots proposedSlots (by decide)\n#print axioms sourceUnderProposals\n");
            expected.push_str("'sourceUnderProposals' does not depend on any axioms\n");
        }
        if !self.edges.is_empty() {
            self.links(&mut script);
            script.push_str("#print axioms initialization\n");
            expected.push_str("'initialization' does not depend on any axioms\n");
        }
        (script, expected)
    }
}

pub(super) fn binding(report: &Json) -> Result<String, String> {
    let binding = [
        "semantic_model",
        "policy",
        "assumptions",
        "snapshot",
        "packages",
        "emitted_snapshot",
        "compiler",
        "project",
        "parameter_analysis",
        "input_guards",
    ]
    .map(|key| &report[key]);
    let digest = sha256(&serde_json::to_vec(&binding).map_err(|e| e.to_string())?);
    Ok(digest)
}

pub(super) fn audit(path: &str, recheck: bool, report: &mut Json) -> Result<(), String> {
    let status = report["status"].take();
    report["status"] = if status == "VIOLATED" {
        json!("VIOLATED")
    } else {
        json!("INCONCLUSIVE")
    };
    let tables = Tables::extract(report)?;
    let digest = report["state_binding"]
        .as_str()
        .ok_or("missing state binding")?
        .to_owned();
    let (script, expected) = tables.script(&digest);
    if script.len() > LIMIT || expected.is_empty() {
        return Err("empty or oversized application proof".into());
    }
    if recheck && proof::read_bounded(path, LIMIT as u64)? != script {
        return Err("artifact does not match regenerated project, policy and tables".into());
    }
    let version = proof::pinned_lean()?;
    let output = proof::run_lean(&script)?;
    if output.status.code() == Some(124) && status != "VIOLATED" {
        report["status"] = json!("TIMEOUT");
    }
    proof::audit(&output, &expected)?;
    if !recheck {
        write_new(path, script.as_bytes())?;
    }
    report["status"] = status;
    report["tool_versions"]["lean"] = json!(version);
    report["proof_artifacts"] = json!([{"path":path,"sha256":sha256(script.as_bytes()),"binding":digest,"axioms":[],"theorems":expected.lines().count(),"state_sites":tables.sites,"conditional_sites":tables.open_sites,"incompatible_sites":tables.rejected_sites,"distinct_cells":tables.cells.len(),"modules":tables.modules,"edges":tables.edges.len(),"host_edges":tables.host_edges,"scope":"Kind preservation and acyclic static edges for nonempty accepted tables only. Rank zero represents assumed initialized host imports. Source translation, table extraction and completeness remain trusted."}]);
    if report["policy"]["dependency_startup"] == true {
        report["proof_artifacts"][0]["dependency_edges"] = json!(tables.dependency_edges);
        report["proof_artifacts"][0]["scope"] = json!(
            "Accepted kind preservation and acyclic static edges. Rank zero represents host assumptions and rank one checked ESM leaves. Source translation, dependency evaluation, table extraction and completeness remain trusted."
        );
    }
    if !tables.validated.is_empty() {
        let proof = &mut report["proof_artifacts"][0];
        let scope = proof["scope"].as_str().unwrap_or_default();
        proof["scope"] = json!(format!(
            "{scope} inputGuardPreservation covers accepted state tables for the rechecked input guard candidate only. Lean does not prove the edits, caller compliance or preservation of behavior."
        ));
    }
    if !tables.parameters.is_empty() {
        let proof = &mut report["proof_artifacts"][0];
        let scope = proof["scope"].as_str().unwrap_or_default();
        proof["scope"] = json!(format!(
            "{scope} The separate parameterPreservation table assumes the supplied input domains. Neither domain compliance nor destructuring is proved in Lean."
        ));
    }
    if let Some(binding) = tables.guard_digest {
        let proof = &mut report["proof_artifacts"][0];
        proof["guard_digest"] = json!(binding);
        let scope = proof["scope"].as_str().unwrap_or_default();
        proof["scope"] = json!(format!(
            "{scope} Proposed payloads require the specified initial kind or the recorded empty seed. Input contracts require admitted arguments. Result contracts require every pending assignment, data action or normally completing updater to preserve the declared domain for each admitted previous kind. Guarded cells refer only to the regenerated candidate. Guard insertion and input rejection can change behavior. Destructuring checks are bound by the plan digest but are not proved by these Lean state theorems."
        ));
    }
    if tables.open_sites > 0 || tables.rejected_sites > 0 {
        let scope = report["proof_artifacts"][0]["scope"]
            .as_str()
            .unwrap_or_default();
        report["proof_artifacts"][0]["scope"] = json!(format!(
            "{scope} Conditional sites characterize allowed completions only. Incompatible sites remain invalid for every extension retaining known writes, seed, empty kind and any established payload. Neither establishes runtime reachability."
        ));
    }
    Ok(())
}
