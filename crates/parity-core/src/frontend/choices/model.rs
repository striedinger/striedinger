use super::{Control, Owner};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Comparison {
    labels: Vec<String>,
    pub(super) machines: [Machine; 2],
    outcome: Outcome,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Machine {
    labels: Vec<usize>,
    initial: usize,
    pressed_eq: bool,
    notify_eq: bool,
    notify_other: bool,
    use_current: bool,
}

type Pair = [usize; 2];

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Outcome {
    Closed {
        relation: Vec<Pair>,
    },
    Distinguished {
        clicks: Vec<usize>,
        pressed: [Vec<bool>; 2],
        last_notice: [Option<usize>; 2],
    },
}

impl Machine {
    fn pressed(&self, state: usize) -> Vec<bool> {
        self.labels
            .iter()
            .map(|&value| (value == state) == self.pressed_eq)
            .collect()
    }

    fn notice(&self, state: usize, index: usize) -> Option<usize> {
        let value = self.labels[index];
        let send = if value == state {
            self.notify_eq
        } else {
            self.notify_other
        };
        send.then_some(if self.use_current { state } else { value })
    }
}

fn check(machines: &[Machine; 2]) -> Outcome {
    let initial = machines.each_ref().map(|m| m.initial);
    let mut pending = VecDeque::from([initial]);
    let mut seen = BTreeMap::from([(initial, Vec::new())]);
    let pressed = |pair: Pair| [0, 1].map(|i| machines[i].pressed(pair[i]));
    let first = pressed(initial);
    if first[0] != first[1] {
        return Outcome::Distinguished {
            clicks: vec![],
            pressed: first,
            last_notice: [None, None],
        };
    }
    while let Some(pair) = pending.pop_front() {
        for index in 0..machines[0].labels.len() {
            let notice = [0, 1].map(|i| machines[i].notice(pair[i], index));
            let next = [0, 1].map(|i| notice[i].unwrap_or(pair[i]));
            if notice[0] == notice[1] && seen.contains_key(&next) {
                continue;
            }
            let mut clicks = seen[&pair].clone();
            clicks.push(index);
            let after = pressed(next);
            if notice[0] != notice[1] || after[0] != after[1] {
                return Outcome::Distinguished {
                    clicks,
                    pressed: after,
                    last_notice: notice,
                };
            }
            seen.insert(next, clicks);
            pending.push_back(next);
        }
    }
    Outcome::Closed {
        relation: seen.into_keys().collect(),
    }
}

pub(super) fn compare(controls: &[Control; 2], owners: &[Owner; 2]) -> Option<Comparison> {
    if owners[0].values.len() != owners[1].values.len() {
        return None;
    }
    let labels: Vec<_> = owners
        .iter()
        .flat_map(|owner| owner.values.iter())
        .cloned()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    let id = |value: &String| labels.binary_search(value).expect("interned option");
    let machines = [0, 1].map(|i| Machine {
        labels: owners[i].values.iter().map(id).collect(),
        initial: id(&owners[i].initial),
        pressed_eq: controls[i].pressed_eq,
        notify_eq: controls[i].notify_eq,
        notify_other: controls[i].notify_other,
        use_current: controls[i].use_current,
    });
    let outcome = check(&machines);
    Some(Comparison {
        labels,
        machines,
        outcome,
    })
}

pub const CHOICE_RULE: &str = include_str!("../../../proofs/Choices.lean");

impl Machine {
    pub(super) fn term(&self, count: usize) -> Option<String> {
        if !(2..=16).contains(&self.labels.len())
            || self.labels.iter().any(|&id| id >= count)
            || !self.labels.contains(&self.initial)
            || self.labels.iter().collect::<BTreeSet<_>>().len() != self.labels.len()
        {
            return None;
        }
        Some(format!(
            "⟨{:?}, {}, {}, {}, {}, {}⟩",
            self.labels,
            self.initial,
            self.pressed_eq,
            self.notify_eq,
            self.notify_other,
            self.use_current
        ))
    }
}

#[doc = "# Errors\nRejects malformed or over-budget choice relations. The returned Lean script still requires checking."]
pub fn choice_instance(input: &str) -> Result<String, String> {
    if input.len() > 65_536 {
        return Err("choice certificate exceeds 64 KiB".into());
    }
    let Comparison {
        labels,
        machines: [left, right],
        outcome,
    } = serde_json::from_str(input).map_err(|e| format!("invalid choice certificate: {e}"))?;
    let Outcome::Closed { relation } = outcome else {
        return Err("choice proof requires a closed relation".into());
    };
    if labels.len() > 32
        || labels.iter().any(|v| v.len() > 128)
        || !labels.windows(2).all(|pair| pair[0] < pair[1])
        || left.labels.len() != right.labels.len()
        || !(1..=256).contains(&relation.len())
        || relation
            .iter()
            .any(|[a, b]| !left.labels.contains(a) || !right.labels.contains(b))
        || !relation.windows(2).all(|pair| pair[0] < pair[1])
    {
        return Err("invalid choice labels, arity or state pairs".into());
    }
    let a = left
        .term(labels.len())
        .ok_or("invalid left choice machine")?;
    let b = right
        .term(labels.len())
        .ok_or("invalid right choice machine")?;
    Ok(format!(
        "({a}, {b}, {:?})",
        relation.iter().map(|[a, b]| (*a, *b)).collect::<Vec<_>>()
    ))
}

#[doc = "# Errors\nRejects malformed or over-budget choice relations. The returned Lean script still requires checking."]
pub fn choice_proof(input: &str) -> Result<String, String> {
    let instance = choice_instance(input)?;
    let digest = crate::sha256(input.as_bytes());
    Ok(format!("{CHOICE_RULE}
namespace Parity.Choices
def model_{digest} : Control × Control × Relation := {instance}
private def left := model_{digest}.1
private def right := model_{digest}.2.1
theorem instanceTraces (events : List Nat) (valid : ∀ i ∈ events, i ∈ List.range left.labels.length) :
    run left left.initial events = run right right.initial events :=
  traces left right model_{digest}.2.2 rfl events valid
#print axioms instanceTraces
end Parity.Choices
"))
}

impl Comparison {
    pub(super) fn initial(&self) -> Pair {
        self.machines.each_ref().map(|m| m.initial)
    }

    pub(super) fn guard_id(&self, guard: &str) -> usize {
        self.labels.iter().position(|s| s == guard).unwrap_or(32)
    }

    pub(super) fn buttons(&self, index: usize, guard: &str) -> (Vec<bool>, bool) {
        let m = &self.machines[index];
        let selects = m
            .labels
            .iter()
            .map(|id| self.labels[*id] == guard)
            .collect();
        (selects, m.notify_other && !m.use_current)
    }

    pub(super) fn arity(&self) -> usize {
        self.machines[0].labels.len()
    }

    pub(super) fn next(&self, states: Pair, index: usize) -> Pair {
        [0, 1].map(|i| {
            self.machines[i]
                .notice(states[i], index)
                .unwrap_or(states[i])
        })
    }

    pub(super) fn present(&self, states: Pair, guards: [&str; 2]) -> [bool; 2] {
        [0, 1].map(|i| self.labels[states[i]] == guards[i])
    }
}
