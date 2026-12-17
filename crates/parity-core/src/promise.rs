pub mod consumption;
use crate::async_exit::{AsyncExit, Completion, MAX_AWAITS};
use serde::Serialize;

pub const MAX_LINKS: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case", tag = "method")]
pub enum Link {
    Then {
        fulfill: Option<u8>,
        reject: Option<u8>,
    },
    Catch {
        reject: u8,
    },
}

impl Link {
    fn handler(self, rejected: bool) -> Option<u8> {
        match self {
            Self::Then { fulfill, reject } => {
                if rejected {
                    reject
                } else {
                    fulfill
                }
            }
            Self::Catch { reject } => rejected.then_some(reject),
        }
    }
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Plan {
    pub links: Vec<Link>,
    pub after_await: Option<u8>,
    pub exit: AsyncExit,
}

impl Plan {
    #[must_use]
    pub fn has_calls(&self) -> bool {
        !self.links.is_empty() || self.after_await.is_some()
    }

    #[must_use]
    pub fn predict(&self, input: u8, arity: usize, scenario: Scenario) -> Option<Observation> {
        let handler = |slot| slot != input && usize::from(slot) < arity;
        if arity > 8
            || usize::from(input) >= arity
            || self.exit.completion != Completion::Return
            || self.exit.awaits > MAX_AWAITS - u8::from(self.after_await.is_some())
            || self.links.len() > MAX_LINKS
            || !self.after_await.is_none_or(handler)
            || self.links.iter().any(|link| {
                matches!(
                    link,
                    Link::Then {
                        fulfill: None,
                        reject: Some(_)
                    }
                ) || !link.handler(false).is_none_or(handler)
                    || !link.handler(true).is_none_or(handler)
            })
        {
            return None;
        }
        Some(observe(self, scenario))
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Source {
    Fulfilled,
    Rejected,
    ThrowingThen,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Scenario {
    pub source: Source,
    pub handlers_throw: bool,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Call {
    pub slot: u8,
    pub argument: i32,
    pub checkpoints: usize,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Observation {
    pub calls: Vec<Call>,
    pub then_gets: u8,
    pub rejected: bool,
    pub value: i32,
    pub checkpoints: usize,
}

impl Observation {
    fn call(&mut self, slot: u8, throws: bool) {
        self.calls.push(Call {
            slot,
            argument: self.value,
            checkpoints: self.checkpoints,
        });
        self.rejected = throws;
        self.value = if throws {
            -10 - i32::from(slot)
        } else {
            self.value + 1 + i32::from(slot)
        };
    }
}

fn observe(plan: &Plan, scenario: Scenario) -> Observation {
    let rejected = matches!(scenario.source, Source::Rejected);
    let mut result = Observation {
        calls: Vec::new(),
        then_gets: 0,
        rejected,
        value: if rejected { 2 } else { 1 },
        checkpoints: 0,
    };
    let awaits = usize::from(plan.exit.awaits);
    if matches!(scenario.source, Source::ThrowingThen)
        && (!plan.links.is_empty() || plan.after_await.is_none() && awaits == 0)
    {
        result.then_gets = 1;
        result.rejected = true;
        result.value = -1;
        return result;
    }
    for link in &plan.links {
        if let Some(slot) = link.handler(result.rejected) {
            result.call(slot, scenario.handlers_throw);
        }
        result.checkpoints += 1;
    }
    if let Some(slot) = plan.after_await {
        if !result.rejected {
            result.call(slot, scenario.handlers_throw);
        }
        result.checkpoints += 1;
        if !result.rejected {
            result.checkpoints += awaits;
        }
    } else if awaits == 0 {
        result.checkpoints = result.checkpoints.max(1) + 1;
    } else {
        result.checkpoints += if result.rejected { 1 } else { awaits };
    }
    result
}

#[derive(Serialize)]
pub struct Difference {
    pub scenario: Scenario,
    pub observations: [Observation; 2],
}

#[must_use]
pub fn distinguish(plans: &[Plan; 2], input: u8, arity: usize) -> Option<Difference> {
    for handlers_throw in [false, true] {
        for source in [Source::Fulfilled, Source::ThrowingThen, Source::Rejected] {
            let scenario = Scenario {
                source,
                handlers_throw,
            };
            let observations = [
                plans[0].predict(input, arity, scenario)?,
                plans[1].predict(input, arity, scenario)?,
            ];
            if observations[0] != observations[1] {
                return Some(Difference {
                    scenario,
                    observations,
                });
            }
        }
    }
    None
}
