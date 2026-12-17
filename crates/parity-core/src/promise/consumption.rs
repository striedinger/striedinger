use serde::Serialize;

#[derive(Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum Scenario {
    Fulfilled,
    Rejected,
    Recover,
    ThrowingHandler,
    ThrowingRejectHandler,
    OwnThenGetter,
    ThrowingGetter,
    SynchronousThenable,
}

#[derive(Serialize)]
pub struct Trial {
    input: Scenario,
    handlers: usize,
    then: Vec<Event>,
    consumer: Vec<Event>,
}

type Event = (&'static str, u8);

fn reaction(s: Scenario, recover: bool, consumer: bool) -> Vec<Event> {
    use Scenario::{
        Fulfilled, OwnThenGetter, Rejected, SynchronousThenable, ThrowingGetter, ThrowingHandler,
        ThrowingRejectHandler,
    };
    let mut trace = Vec::new();
    let mut tick = 0;
    let rejected = match s {
        ThrowingGetter | OwnThenGetter if !consumer => {
            return vec![("get_then", 0), ("throw_getter", 0)];
        }
        ThrowingGetter => {
            trace.push(("get_then", 0));
            true
        }
        SynchronousThenable => {
            trace.push(("get_then", 0));
            if !consumer {
                return vec![
                    ("get_then", 0),
                    ("then_call", 0),
                    ("consume_1", 0),
                    ("returned", 0),
                    ("fulfilled_7", 0),
                ];
            }
            false
        }
        Rejected | Scenario::Recover | ThrowingRejectHandler => true,
        Fulfilled | OwnThenGetter | ThrowingHandler => false,
    };
    trace.push(("returned", 0));
    if s == SynchronousThenable {
        trace.push(("then_call", 0));
        tick += 1;
    }
    let outcome = if rejected && !recover {
        if s == ThrowingGetter {
            "rejected_getter"
        } else {
            "rejected_2"
        }
    } else {
        trace.push((
            if !rejected {
                "consume_1"
            } else if s == ThrowingGetter {
                "reject_getter"
            } else {
                "reject_2"
            },
            tick,
        ));
        if matches!(s, ThrowingHandler | ThrowingRejectHandler) {
            "rejected_handler"
        } else if consumer {
            tick += u8::from(!rejected);
            "fulfilled_undefined"
        } else {
            "fulfilled_7"
        }
    };
    trace.push((outcome, tick + 1));
    trace
}

#[must_use]
pub fn trials() -> Vec<Trial> {
    let mut trials = Vec::new();
    for handlers in [1, 2] {
        for input in [
            Scenario::Fulfilled,
            Scenario::Rejected,
            Scenario::ThrowingHandler,
            Scenario::ThrowingRejectHandler,
            Scenario::OwnThenGetter,
            Scenario::ThrowingGetter,
            Scenario::SynchronousThenable,
        ] {
            if handlers == 1 && input == Scenario::ThrowingRejectHandler {
                continue;
            }
            trials.push(Trial {
                input,
                handlers,
                then: reaction(input, handlers == 2, false),
                consumer: reaction(input, handlers == 2, true),
            });
        }
    }
    trials
}
#[derive(Serialize)]
pub struct Schedule {
    input: Scenario,
    stop: u8,
    then: Vec<Event>,
    consumer: Vec<Event>,
}

#[must_use]
pub fn schedules() -> Vec<Schedule> {
    use Scenario::{Fulfilled, Rejected, ThrowingHandler, ThrowingRejectHandler};
    let mut schedules = Vec::new();
    for input in [
        Fulfilled,
        Rejected,
        Scenario::Recover,
        ThrowingHandler,
        ThrowingRejectHandler,
    ] {
        for stop in 0..=2 {
            let mut effects = Vec::new();
            if stop > 0 && input != Rejected {
                let phase = if matches!(input, Fulfilled | ThrowingHandler) {
                    "consume"
                } else {
                    "recover"
                };
                effects.push((phase, 0));
            }
            if stop == 2 && matches!(input, Rejected | ThrowingHandler | ThrowingRejectHandler) {
                effects.push(("catch", 1));
            }
            effects.push(("cancel", stop));
            schedules.push(Schedule {
                input,
                stop,
                then: effects.clone(),
                consumer: effects,
            });
        }
    }
    schedules
}
