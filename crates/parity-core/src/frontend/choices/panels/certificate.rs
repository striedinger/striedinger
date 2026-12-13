use super::Comparison;
use super::fulfillment::Pending;
use serde::{Deserialize, Serialize};

pub const PANEL_RULE: &str = include_str!("../../../../proofs/Panels.lean");

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Certificate {
    models: [Model; 2],
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Model {
    initial: bool,
    selects: Vec<bool>,
    switches: bool,
    handler: Handler,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, tag = "kind", rename_all = "snake_case")]
pub(super) enum Handler {
    Unknown,
    Retain,
    Guarded {
        setup: bool,
        cleanup: bool,
        branch_on: bool,
        extra: Option<bool>,
    },
}

impl Certificate {
    pub(super) fn new(
        comparison: &Comparison,
        guards: [&str; 2],
        pending: Option<&Pending>,
    ) -> Self {
        let initial = comparison.present(comparison.initial(), guards);
        let models = [0, 1].map(|i| {
            let (selects, switches) = comparison.buttons(i, guards[i]);
            Model {
                initial: initial[i],
                selects,
                switches,
                handler: pending.map_or(Handler::Unknown, |p| p.handler(i)),
            }
        });
        Self { models }
    }
}

impl Model {
    fn term(&self) -> Result<String, String> {
        let selected = self.selects.iter().filter(|v| **v).count();
        if !(2..=16).contains(&self.selects.len())
            || selected > 1
            || (self.initial && selected == 0)
        {
            return Err("invalid panel selection slots".into());
        }
        let handler = match &self.handler {
            Handler::Unknown => ".unknown".into(),
            Handler::Retain => ".retain".into(),
            Handler::Guarded {
                setup,
                cleanup,
                branch_on,
                extra,
            } => {
                let other = extra.map_or_else(|| "none".into(), |value| format!("(some {value})"));
                format!(".guarded {setup} {cleanup} {branch_on} {other}")
            }
        };
        Ok(format!(
            "⟨{}, {:?}, {}, {handler}⟩",
            self.initial, self.selects, self.switches
        ))
    }
}

#[doc = "# Errors\nRejects malformed or oversized panel models. The generated script still requires checking in Lean."]
pub fn panel_proof(input: &str) -> Result<String, String> {
    if input.len() > 8192 {
        return Err("panel certificate exceeds 8 KiB".into());
    }
    let data: Certificate =
        serde_json::from_str(input).map_err(|e| format!("invalid panel certificate: {e}"))?;
    if serde_json::to_value(&data).ok() != serde_json::from_str(input).ok() {
        return Err("incomplete panel model".into());
    }
    let [left, right] = data.models;
    if left.selects.len() != right.selects.len()
        || matches!(left.handler, Handler::Unknown) != matches!(right.handler, Handler::Unknown)
    {
        return Err("incompatible panel models".into());
    }
    let (a, b) = (left.term()?, right.term()?);
    let digest = crate::sha256(input.as_bytes());
    Ok(format!(
        "{PANEL_RULE}
namespace Parity.Panels
def model_{digest} : Model × Model := ({a}, {b})
private def left := model_{digest}.1
private def right := model_{digest}.2
theorem instanceTraces (events : List Nat) (equal : Bool) :
    observe (compile left) events equal = observe (compile right) events equal :=
  traces left right rfl events equal
#print axioms instanceTraces
end Parity.Panels
"
    ))
}
