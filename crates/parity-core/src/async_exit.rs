use serde::Serialize;

pub const MAX_AWAITS: u8 = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Completion {
    Return,
    Throw,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct AsyncExit {
    pub awaits: u8,
    pub completion: Completion,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Reply<V> {
    Normal(V),
    Abrupt(V),
    Suspended,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Action<V> {
    Resolve(V),
    Reject(V),
    Pending,
}

impl AsyncExit {
    pub fn run<V>(self, mut value: V, mut wait: impl FnMut(V) -> Reply<V>) -> Action<V> {
        for _ in 0..self.awaits {
            match wait(value) {
                Reply::Normal(next) => value = next,
                Reply::Abrupt(reason) => return Action::Reject(reason),
                Reply::Suspended => return Action::Pending,
            }
        }
        match self.completion {
            Completion::Return => Action::Resolve(value),
            Completion::Throw => Action::Reject(value),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_resumption_uses_the_previous_result_and_stops_on_non_normal_replies() {
        for completion in [Completion::Return, Completion::Throw] {
            for awaits in 0..=MAX_AWAITS {
                let exit = AsyncExit { awaits, completion };
                for stop in 0..=awaits {
                    for abrupt in [false, true] {
                        let mut calls = 0;
                        let action = exit.run(0, |v| {
                            assert_eq!(v, calls);
                            calls += 1;
                            if v < stop {
                                Reply::Normal(v + 1)
                            } else if abrupt {
                                Reply::Abrupt(42)
                            } else {
                                Reply::Suspended
                            }
                        });
                        assert_eq!(calls, awaits.min(stop + 1));
                        let expected = match (stop < awaits, abrupt, completion) {
                            (true, true, _) => Action::Reject(42),
                            (true, false, _) => Action::Pending,
                            (false, _, Completion::Return) => Action::Resolve(awaits),
                            (false, _, Completion::Throw) => Action::Reject(awaits),
                        };
                        assert_eq!(action, expected);
                    }
                }
            }
        }
    }
}
