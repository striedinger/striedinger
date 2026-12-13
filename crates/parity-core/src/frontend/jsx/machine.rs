use super::{Component, Scalar, Update};
use std::collections::BTreeSet;

type State<'a> = Vec<&'a Scalar>;

pub(super) struct Pair<'a> {
    pub states: [State<'a>; 2],
    pub trace: Vec<usize>,
}

fn truth(value: &Scalar) -> bool {
    match value {
        Scalar::Boolean(v) => *v,
        Scalar::Text(s) => !s.is_empty(),
        Scalar::Null | Scalar::Undefined => false,
        Scalar::Integer(v) => *v != 0,
        _ => unreachable!("only closed primitive states"),
    }
}

fn boolean(value: bool) -> &'static Scalar {
    if value {
        &Scalar::Boolean(true)
    } else {
        &Scalar::Boolean(false)
    }
}

struct Snapshot<'a, 's> {
    state: &'s [&'a Scalar],
    locals: Vec<Option<&'a Scalar>>,
}

impl<'a> Snapshot<'a, '_> {
    fn evaluate(&self, expr: &'a Scalar, pending: Option<&'a Scalar>) -> Option<&'a Scalar> {
        let eval = |child| self.evaluate(child, pending);
        Some(match expr {
            Scalar::Prop(_) | Scalar::Handler(_) => return None,
            Scalar::Boolean(_)
            | Scalar::Integer(_)
            | Scalar::Text(_)
            | Scalar::Null
            | Scalar::Undefined => expr,
            Scalar::State(slot) => self.state[*slot],
            Scalar::Pending => pending?,
            Scalar::Local(index) => self.locals[*index]?,
            Scalar::StringTest { value, nonempty } => {
                boolean(matches!(eval(value)?,Scalar::Text(text) if !nonempty || !text.is_empty()))
            }
            Scalar::Not(child) => boolean(!truth(eval(child)?)),
            Scalar::Equal(a, b) => boolean(eval(a)? == eval(b)?),
            Scalar::Choice(test, yes, no) => eval(if truth(eval(test)?) { yes } else { no })?,
            Scalar::And(a, b) => {
                let left = eval(a)?;
                if truth(left) { eval(b)? } else { left }
            }
            Scalar::Or(a, b) => {
                let left = eval(a)?;
                if truth(left) { left } else { eval(b)? }
            }
            Scalar::Coalesce(a, b) => {
                let left = eval(a)?;
                if matches!(left, Scalar::Null | Scalar::Undefined) {
                    eval(b)?
                } else {
                    left
                }
            }
        })
    }

    fn step(mut self, component: &'a Component, event: usize) -> Result<State<'a>, String> {
        for local in &component.locals {
            self.locals.push(self.evaluate(local, None));
        }
        let mut next = self.state.to_vec();
        for Update { slot, value } in &component.events[event] {
            next[*slot] = self
                .evaluate(value, Some(next[*slot]))
                .ok_or("click update depends on props")?;
        }
        Ok(next)
    }
}

pub(super) fn reachable(components: &[Component; 2]) -> Result<Vec<Pair<'_>>, String> {
    let [a, b] = components;
    if a.events.len() != b.events.len() {
        return Err("click target counts differ".into());
    }
    let states = components
        .each_ref()
        .map(|c| c.initial.iter().collect::<Vec<_>>());
    let mut seen = BTreeSet::from([states.clone()]);
    let mut pairs = vec![Pair {
        states,
        trace: Vec::new(),
    }];
    let mut cursor = 0;
    while cursor < pairs.len() {
        for event in 0..a.events.len() {
            let advance = |side: usize| {
                Snapshot {
                    state: &pairs[cursor].states[side],
                    locals: Vec::new(),
                }
                .step(&components[side], event)
            };
            let states = [advance(0)?, advance(1)?];
            if seen.insert(states.clone()) {
                if pairs.len() >= 64 {
                    return Err("reachable pair budget exceeded before closure".into());
                }
                let mut trace = pairs[cursor].trace.clone();
                trace.push(event);
                pairs.push(Pair { states, trace });
            }
        }
        cursor += 1;
    }
    Ok(pairs)
}
