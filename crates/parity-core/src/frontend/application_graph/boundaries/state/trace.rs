use super::super::CompiledProject;
use super::{State, Transition};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

type Span = [u32; 2];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Trace {
    binding: String,
    runs: Vec<Run>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Run {
    module: String,
    site: Span,
    initial: String,
    writes: Vec<Observation>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Observation {
    span: Span,
    output: String,
}

fn tag(kind: &str) -> Result<&str, String> {
    if matches!(
        kind,
        "undefined"
            | "null"
            | "number"
            | "string"
            | "boolean"
            | "array"
            | "record"
            | "bigint"
            | "typed_array"
            | "set"
            | "map"
            | "date"
            | "promise"
            | "blob"
            | "array_buffer"
            | "url"
            | "regexp"
            | "worker"
            | "weak_set"
            | "weak_map"
            | "function"
            | "data_view"
            | "audio_context"
            | "offscreen_canvas"
            | "image_bitmap"
            | "media_stream"
            | "dom_element"
            | "intl_date_time_format"
            | "intl_list_format"
            | "intl_segmenter"
            | "class_instance"
            | "dom_node"
            | "canvas_context_2d"
            | "media_track"
            | "oscillator_node"
            | "stereo_panner_node"
            | "gain_node"
            | "audio_buffer_source"
            | "fetch_response"
            | "file"
    ) {
        Ok(kind)
    } else {
        Err("unknown state observation kind".into())
    }
}

struct Cell<'a> {
    initial: &'a str,
    payload: Option<&'a str>,
    transitions: BTreeMap<Span, &'a Transition>,
}

impl<'a> Cell<'a> {
    fn new(state: &'a State) -> Result<Self, String> {
        let mut transitions = BTreeMap::new();
        for t in &state.transitions {
            if transitions.insert(t.span, t).is_some() {
                return Err("ambiguous state write".into());
            }
        }
        Ok(Self {
            initial: state.initial_empty.unwrap_or(state.invariant),
            payload: (state.invariant != "unknown").then_some(state.invariant),
            transitions,
        })
    }

    fn accepts(&mut self, value: &'a str) -> bool {
        if value == self.initial {
            return true;
        }
        if matches!(value, "null" | "undefined") {
            return false;
        }
        *self.payload.get_or_insert(value) == value
    }
}

impl CompiledProject<'_> {
    #[must_use]
    pub fn transition_coverage(&self) -> Value {
        let (mut sites, mut unmapped, mut preserves, mut violated, mut unresolved) =
            (0, 0, 0, 0, 0);
        let mut reasons = BTreeMap::new();
        for module in self.modules.values() {
            for check in &module.checks {
                if !matches!(check.kind, "binding_state" | "hook_state") {
                    continue;
                }
                sites += 1;
                let Some(state) = &check.state else {
                    unmapped += 1;
                    continue;
                };
                for t in &state.transitions {
                    *reasons.entry(t.reason).or_insert(0usize) += 1;
                    match t.status {
                        "PRESERVES" => preserves += 1,
                        "VIOLATED" => violated += 1,
                        _ => unresolved += 1,
                    }
                }
            }
        }
        json!({"sites":sites,"unmapped_sites":unmapped,"total":preserves+violated+unresolved,"preserves":preserves,"violated":violated,"unresolved":unresolved,"by_reason":reasons})
    }

    #[doc = "# Errors\nRejects unbound or malformed observations, unindexed cells and writes, and exhausted budgets. A passing trace covers only the supplied normal writes."]
    pub fn check_state_trace(&self, text: &str, binding: &str) -> Result<Value, String> {
        if text.len() > 8 * 1024 * 1024 {
            return Err("state trace exceeds byte limit".into());
        }
        let trace: Trace = serde_json::from_str(text).map_err(|e| e.to_string())?;
        if binding.len() != 64
            || !binding.bytes().all(|c| c.is_ascii_hexdigit())
            || trace.binding != binding
        {
            return Err("state trace binding mismatch".into());
        }
        if trace.runs.is_empty() || trace.runs.len() > 8192 {
            return Err("expected 1 to 8192 state runs".into());
        }
        let mut inventory = BTreeMap::new();
        for (path, m) in &self.modules {
            for check in &m.checks {
                if let (Some(s), Some(span)) = (&check.state, check.span)
                    && inventory.insert((path.as_str(), span), s).is_some()
                {
                    return Err("ambiguous state site".into());
                }
            }
        }
        let mut cells = BTreeMap::new();
        let mut seen = BTreeSet::new();
        let mut count = 0usize;
        let mut first = None;
        let mut conflicts = 0;
        let mut violations = 0;
        for (i, run) in trace.runs.iter().enumerate() {
            let key = (run.module.as_str(), run.site);
            let s = inventory.get(&key).ok_or("unknown state site")?;
            let cell = match cells.entry(key) {
                std::collections::btree_map::Entry::Occupied(e) => e.into_mut(),
                std::collections::btree_map::Entry::Vacant(e) => e.insert(Cell::new(s)?),
            };
            let initial = tag(&run.initial)?;
            if cell.initial == "unknown" {
                cell.initial = initial;
                if !matches!(initial, "null" | "undefined") {
                    cell.payload = Some(initial);
                }
            }
            if cell.initial != initial
                && !(s.initial_payload == Some(true) && initial == s.invariant)
            {
                return Err("inconsistent initial state observation".into());
            }
            count += run.writes.len();
            if run.writes.is_empty() || count > 65536 {
                return Err("empty state run or over 65536 writes".into());
            }
            for (j, w) in run.writes.iter().enumerate() {
                let &t = cell
                    .transitions
                    .get(&w.span)
                    .ok_or("unknown write for state site")?;
                let value = tag(&w.output)?;
                seen.insert((key, w.span));
                let conflict = t.output != "unknown"
                    && t.output != value
                    && t.also_empty != Some(value)
                    && (t.dispatch.is_empty()
                        || !t
                            .dispatch
                            .iter()
                            .any(|d| d.output == value || d.output == "unknown"));
                let expected = cell.payload;
                let violates = !cell.accepts(value);
                conflicts += usize::from(conflict);
                violations += usize::from(violates);
                if first.is_none() && (conflict || violates) {
                    first = Some(
                        json!({"run":i,"write":j,"module":run.module,"site":run.site,"span":w.span,"initial":initial,"payload":expected,"observed":value,"static_output":t.output,"conflict":conflict,"violates":violates}),
                    );
                }
            }
        }
        let status =
            if conflicts > 0 || (violations == 0 && cells.values().any(|c| c.payload.is_none())) {
                "INCONCLUSIVE"
            } else if violations > 0 {
                "VIOLATED"
            } else {
                "TESTED_ONLY"
            };
        Ok(
            json!({"status":status,"binding":binding,"sha256":crate::sha256(text.as_bytes()),"runs":trace.runs.len(),"sites":cells.len(),"writes":count,"distinct_writes":seen.len(),"violations":violations,"conflicts":conflicts,"first_failure":first}),
        )
    }
}
