use super::{Function, Value};
use crate::evaluate;
use serde::Serialize;

pub const MAX_STATES: usize = 128;

#[derive(Serialize)]
pub struct Trace {
    pub states: Vec<usize>,
    pub events: Vec<usize>,
    pub repeat_from: Option<usize>,
}

#[derive(Serialize)]
pub struct Graph<S = Value, E = Vec<Value>> {
    pub states: Vec<S>,
    pub events: Vec<E>,
    pub successors: Vec<Vec<usize>>,
    pub invariant: Vec<bool>,
    pub eventually: Vec<bool>,
    pub violation: Option<Trace>,
    pub closed: bool,
}

fn predicate(test: &Function, state: Value) -> Result<bool, String> {
    match evaluate(test, &[state])? {
        Value::Boolean(b) => Ok(b),
        _ => Err("model predicates must return booleans in every reachable state".into()),
    }
}

impl<S, E> Graph<S, E> {
    fn avoiding_cycle(&self) -> Option<Trace> {
        let mut forced = self.eventually.clone();
        loop {
            let mut changed = false;
            for (i, next) in self.successors.iter().enumerate() {
                if !forced[i] && next.iter().all(|&j| forced[j]) {
                    forced[i] = true;
                    changed = true;
                }
            }
            if !changed {
                break;
            }
        }
        if forced[0] {
            return None;
        }
        let mut states = vec![0];
        let mut events = vec![];
        let mut current = 0;
        loop {
            let (event, &next) = self.successors[current]
                .iter()
                .enumerate()
                .find(|&(_, &j)| !forced[j])
                .expect("unforced successor");
            events.push(event);
            let repeat_from = states.iter().position(|&i| i == next);
            states.push(next);
            if repeat_from.is_some() {
                return Some(Trace {
                    states,
                    events,
                    repeat_from,
                });
            }
            current = next;
        }
    }
}

fn path(mut current: usize, parents: &[(usize, usize)]) -> Trace {
    let mut states = vec![current];
    let mut events = vec![];
    while current != 0 {
        let (prev, event) = parents[current - 1];
        states.push(prev);
        events.push(event);
        current = prev;
    }
    states.reverse();
    events.reverse();
    Trace {
        states,
        events,
        repeat_from: None,
    }
}

#[doc = "# Errors\nRejects mismatched signatures, non-Boolean predicates and transitions outside concrete scalar semantics."]
pub fn explore(
    step: &Function,
    initial: &Function,
    invariant: Option<&Function>,
    eventually: Option<&Function>,
) -> Result<Graph, String> {
    if !(1..=4).contains(&step.arity())
        || initial.arity() != 0
        || [invariant, eventually]
            .into_iter()
            .flatten()
            .any(|f| f.arity() != 1)
        || invariant.is_none() && eventually.is_none()
    {
        return Err(
            "expected step(state, ...events), initial(), and invariant(state) or eventually(state)"
                .into(),
        );
    }
    let events = (0..1usize << (step.arity() - 1))
        .map(|mask| {
            (0..step.arity() - 1)
                .map(|i| Value::Boolean(mask & (1 << i) != 0))
                .collect()
        })
        .collect();
    enumerate(
        evaluate(initial, &[])?,
        events,
        |state: &Value, inputs: &Vec<Value>| {
            let mut args = vec![*state];
            args.extend(inputs);
            evaluate(step, &args)
        },
        |state| {
            Ok((
                invariant.map(|test| predicate(test, *state)).transpose()?,
                eventually.map(|goal| predicate(goal, *state)).transpose()?,
            ))
        },
        |a, b| a.same_value(*b),
    )
}

pub(super) fn enumerate<S, E>(
    initial: S,
    events: Vec<E>,
    step: impl Fn(&S, &E) -> Result<S, String>,
    tests: impl Fn(&S) -> Result<(Option<bool>, Option<bool>), String>,
    same: impl Fn(&S, &S) -> bool,
) -> Result<Graph<S, E>, String> {
    let mut graph = Graph {
        states: vec![initial],
        events,
        successors: vec![],
        invariant: vec![],
        eventually: vec![],
        violation: None,
        closed: false,
    };
    let mut parents = vec![];
    while graph.successors.len() < graph.states.len() {
        let current = graph.successors.len();
        let (invariant, eventually) = tests(&graph.states[current])?;
        if let Some(valid) = invariant {
            graph.invariant.push(valid);
            if !valid {
                graph.violation = Some(path(current, &parents));
                return Ok(graph);
            }
        }
        if let Some(goal) = eventually {
            graph.eventually.push(goal);
        }
        let mut row = vec![];
        for (event, inputs) in graph.events.iter().enumerate() {
            let result = step(&graph.states[current], inputs)?;
            let index =
                if let Some(index) = graph.states.iter().position(|value| same(value, &result)) {
                    index
                } else {
                    if graph.states.len() == MAX_STATES {
                        return Ok(graph);
                    }
                    let index = graph.states.len();
                    graph.states.push(result);
                    parents.push((current, event));
                    index
                };
            row.push(index);
        }
        graph.successors.push(row);
    }
    graph.closed = true;
    if !graph.eventually.is_empty() {
        graph.violation = graph.avoiding_cycle();
    }
    Ok(graph)
}
