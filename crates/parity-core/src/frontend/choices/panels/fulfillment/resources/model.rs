use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub(super) enum Loop {
    All,
    None,
    First,
    Twice,
}

#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(deny_unknown_fields)]
pub(super) struct Model {
    pub setup: bool,
    pub cleanup: bool,
    pub branch_on: bool,
    pub ticket_equal: Option<bool>,
    pub release_on_leave: bool,
    pub release_on_reject: bool,
    pub traversal: Loop,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Certificate {
    pub models: [Model; 2],
    pub complete: [bool; 2],
}

#[derive(Serialize)]
pub(super) struct Schedule {
    grants: Vec<bool>,
    order: Vec<usize>,
    leave_after: usize,
    traces: [Trace; 2],
}

#[derive(Serialize, Default)]
struct Trace {
    stops: Vec<[usize; 3]>,
    missing: Vec<[usize; 2]>,
    repeated: Vec<[usize; 2]>,
}

impl Schedule {
    pub(super) fn incomplete(&self, side: usize) -> bool {
        let trace = &self.traces[side];
        !trace.missing.is_empty() || !trace.repeated.is_empty()
    }
}

impl Trace {
    fn stop(&mut self, mode: Loop, step: usize, slot: usize) {
        let tracks: &[usize] = match mode {
            Loop::All => &[0, 1],
            Loop::First => &[0],
            Loop::None => &[],
            Loop::Twice => &[0, 0, 1, 1],
        };
        self.stops
            .extend(tracks.iter().map(|&track| [step, slot, track]));
    }
}

impl Model {
    fn replay(self, grants: &[bool], order: &[usize], leave: usize) -> Trace {
        let mut trace = Trace::default();
        let mut retained = None;
        for step in 0..=order.len() {
            if step == leave {
                if let Some(slot) = retained.take()
                    && self.release_on_leave
                {
                    trace.stop(self.traversal, step, slot);
                }
                continue;
            }
            let left = step > leave;
            let slot = order[step - usize::from(left)];
            if grants[slot] {
                let flag = if left { self.cleanup } else { self.setup };
                if flag == self.branch_on || self.ticket_equal == Some(slot + 1 == order.len()) {
                    trace.stop(self.traversal, step, slot);
                } else {
                    retained = Some(slot);
                }
            } else if self.release_on_reject
                && let Some(held) = retained.take()
            {
                trace.stop(self.traversal, step, held);
            }
        }
        for (slot, &granted) in grants.iter().enumerate() {
            if granted {
                for track in 0..2 {
                    match trace
                        .stops
                        .iter()
                        .filter(|&&[_, id, t]| id == slot && t == track)
                        .count()
                    {
                        0 => trace.missing.push([slot, track]),
                        1 => {}
                        _ => trace.repeated.push([slot, track]),
                    }
                }
            }
        }
        trace
    }
}

pub(super) fn explore(models: [Model; 2]) -> (Certificate, Vec<Schedule>, Option<usize>) {
    let mut schedules = Vec::with_capacity(28);

    let mut difference = None;
    for order in [&[0][..], &[0, 1], &[1, 0]] {
        for mask in 0..1usize << order.len() {
            let grants: Vec<_> = (0..order.len()).map(|i| mask & (1 << i) != 0).collect();
            for leave_after in 0..=order.len() {
                let traces = models.map(|m| m.replay(&grants, order, leave_after));
                if traces[0].stops != traces[1].stops {
                    difference.get_or_insert(schedules.len());
                }
                schedules.push(Schedule {
                    grants: grants.clone(),
                    order: order.to_vec(),
                    leave_after,
                    traces,
                });
            }
        }
    }
    let complete = [0, 1].map(|side| !schedules.iter().any(|s| s.incomplete(side)));
    (Certificate { models, complete }, schedules, difference)
}

impl Model {
    fn term(self) -> String {
        let ticket = self
            .ticket_equal
            .map_or_else(|| "none".into(), |v| format!("(some {v})"));
        let mode = match self.traversal {
            Loop::None => "none",
            Loop::First => "first",
            Loop::All => "all",
            Loop::Twice => "twice",
        };
        format!(
            "⟨{}, {}, {}, {ticket}, {}, {}, .{mode}⟩",
            self.setup, self.cleanup, self.branch_on, self.release_on_leave, self.release_on_reject
        )
    }
}

pub const RESOURCE_RULE: &str = include_str!("../../../../../../proofs/Resources.lean");

#[doc = "# Errors\nRejects malformed or over-budget models. Lean must still check the generated script."]
pub fn resource_proof(input: &str) -> Result<String, String> {
    if input.len() > 4096 {
        return Err("resource certificate exceeds 4 KiB".into());
    }
    let cert: Certificate =
        serde_json::from_str(input).map_err(|e| format!("invalid resource certificate: {e}"))?;
    if serde_json::to_value(&cert).ok() != serde_json::from_str(input).ok() {
        return Err("incomplete resource model".into());
    }
    let [left, right] = cert.models.map(Model::term);
    let [a, b] = cert.complete;
    let digest = crate::sha256(input.as_bytes());
    Ok(format!(
        "{RESOURCE_RULE}
namespace Parity.Resources
def model_{digest} : Model × Model := ({left}, {right})
private def left := model_{digest}.1
private def right := model_{digest}.2
theorem instanceTraces :
    (∀ s ∈ schedules, run left s = run right s) ∧ complete left = {a} ∧ complete right = {b} :=
  ⟨traces left right rfl, rfl, rfl⟩
#print axioms instanceTraces
end Parity.Resources
"
    ))
}
