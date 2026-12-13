mod certificate;
pub use certificate::{PANEL_RULE, panel_proof};
mod fulfillment;
use super::{ChoiceChecks, Files, hashes, model::Comparison, owner::Panel, sources};
pub use fulfillment::{RESOURCE_RULE, ResourceCheck, resource_proof};
use serde::Serialize;
use std::collections::{BTreeSet, VecDeque};

#[derive(Serialize, Default)]
pub struct PanelChecks {
    skipped: usize,
    truncated: bool,
    pairs: Vec<Link>,
}

#[derive(Serialize)]
struct Link {
    choice_pair: usize,
    panel_indices: [usize; 2],
    sha256: [String; 2],
    presence: Presence,
    pending: Option<fulfillment::Pending>,
    certificate: certificate::Certificate,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Presence {
    Distinguished {
        clicks: Vec<usize>,
        present: [bool; 2],
    },
    Closed {
        relation: Vec<[usize; 2]>,
        schedules: Vec<Schedule>,
    },
}

#[derive(Serialize)]
struct Schedule {
    clicks: Vec<usize>,
    request_after: usize,
    cleanup_after: Option<usize>,
    remounted: bool,
}

fn search(model: &Comparison, guards: [&str; 2]) -> Presence {
    let mut seen = BTreeSet::new();
    let mut schedules = vec![];
    let mut pending = VecDeque::from([(model.initial(), Vec::new(), None, None)]);
    while let Some((states, clicks, mut entry, mut exit)) = pending.pop_front() {
        let present = model.present(states, guards);
        if present[0] != present[1] {
            return Presence::Distinguished { clicks, present };
        }
        if present[0] && entry.is_none() {
            entry = Some(clicks.len());
        } else if !present[0] && entry.is_some() && exit.is_none() {
            exit = Some(clicks.len());
        }
        let phase = (entry.is_some(), exit.is_some());
        if !seen.insert((states, phase)) {
            continue;
        }
        if let Some(request_after) = entry {
            let remounted = exit.is_some() && present[0];
            if !schedules.iter().any(|s: &Schedule| {
                s.cleanup_after.is_some() == exit.is_some() && s.remounted == remounted
            }) {
                schedules.push(Schedule {
                    clicks: clicks.clone(),
                    request_after,
                    cleanup_after: exit,
                    remounted,
                });
            }
        }
        for index in 0..model.arity() {
            let next = model.next(states, index);
            if !seen.contains(&(next, phase)) {
                let mut steps = clicks.clone();
                steps.push(index);
                pending.push_back((next, steps, entry, exit));
            }
        }
    }
    let relation = seen
        .into_iter()
        .map(|(states, _)| states)
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    Presence::Closed {
        relation,
        schedules,
    }
}

fn target(panels: &[Panel], panel: &Panel) -> Option<usize> {
    let mut positions = panels
        .iter()
        .enumerate()
        .filter(|(_, p)| p.path == panel.path && p.export == panel.export);
    let (index, _) = positions.next()?;
    positions.next().is_none().then_some(index)
}

impl ChoiceChecks {
    #[must_use]
    pub fn panel_checks(&self, files: &[Files<'_>; 2]) -> Option<PanelChecks> {
        let mut checks = PanelChecks {
            truncated: self.truncated,
            ..PanelChecks::default()
        };
        for (choice_pair, pair) in self.pairs.iter().enumerate() {
            let [a, b] = &pair.caller.sites;
            for (i, original) in a.panels.iter().enumerate() {
                if checks.pairs.len() >= 128 {
                    checks.truncated = true;
                    return Some(checks);
                }
                let (Some(_), Some(j), Some(texts)) = (
                    target(&a.panels, original),
                    target(&b.panels, original),
                    sources(files, &original.path),
                ) else {
                    checks.skipped += 1;
                    continue;
                };
                let guards = [original.value.as_str(), b.panels[j].value.as_str()];
                let presence = search(&pair.comparison, guards);
                let pending = if let Presence::Closed { schedules, .. } = &presence
                    && !schedules.is_empty()
                {
                    fulfillment::compare(files, texts, original, schedules)
                } else {
                    None
                };
                checks.pairs.push(Link {
                    choice_pair,
                    panel_indices: [i, j],
                    sha256: hashes(texts),
                    presence,
                    certificate: certificate::Certificate::new(
                        &pair.comparison,
                        guards,
                        pending.as_ref(),
                    ),
                    pending,
                });
            }
        }
        (!checks.pairs.is_empty() || checks.skipped > 0 || checks.truncated).then_some(checks)
    }
}

impl PanelChecks {
    #[must_use]
    pub fn resource_checks(&self) -> Vec<ResourceCheck<'_>> {
        self.pairs
            .iter()
            .enumerate()
            .filter_map(|(index, pair)| pair.pending.as_ref()?.resources(index))
            .collect()
    }
}
