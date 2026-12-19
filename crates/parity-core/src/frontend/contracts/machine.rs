use super::{
    Binding, Function, Graph, Intrinsics, Language, Target, Value, checked, exports,
    lower_completions, reassigned, select, transition::enumerate, with_module,
};
use crate::frontend::{Draft, Mode};
use crate::{Layout, Shape, evaluate};
use serde::Serialize;
use std::collections::BTreeMap;

pub type StateGraph = Graph<Configuration, Event>;

pub struct Program(Draft);

#[derive(Serialize)]
pub struct Action {
    pub name: String,
    pub start: Vec<Function>,
    pub resume: Option<Vec<Function>>,
}

#[derive(Serialize)]
pub struct Machine {
    pub shape: Shape,
    pub initial: Vec<Function>,
    pub actions: Vec<Action>,
    pub invariant: Option<Function>,
    pub eventually: Option<Function>,
    events: Vec<Event>,
}

#[derive(Serialize, Clone)]
pub struct Event {
    pub task: usize,
    pub inputs: Vec<Value>,
}

#[derive(Serialize)]
pub struct Configuration {
    pub values: Vec<Value>,
    pub pending: u8,
}

#[doc = "# Errors\nRejects incomplete, throwing or unlowerable state modules."]
pub fn programs(
    source: &str,
    language: Language,
    intrinsics: Intrinsics,
) -> Result<BTreeMap<String, Program>, String> {
    with_module(source, language, false, |program, scope| {
        let bindings = exports(program)?;
        if bindings.is_empty() {
            return Err("no state exports".into());
        }
        bindings
            .into_iter()
            .map(|(name, binding)| {
                if reassigned(&binding, scope) {
                    return Err(format!("reassigned state binding {name}"));
                }
                let (local, target) = match binding {
                    Binding::Local(id) => (id, Target::Declaration(select(&program.body, id)?)),
                    Binding::Default(target) => ("default", target),
                };
                let draft = lower_completions(
                    program,
                    scope,
                    Some(local),
                    intrinsics,
                    Mode::Standard(true),
                    target,
                    None,
                )
                .map_err(|e| format!("{name}: {e}"))?;
                if draft.result.normal.is_some() {
                    return Err(format!("state function {name} can throw"));
                }
                Ok((name, Program(draft)))
            })
            .collect()
    })
}

impl Program {
    #[must_use]
    pub const fn span(&self) -> [u32; 2] {
        self.0.range
    }

    #[must_use]
    pub fn helpers(&self) -> &BTreeMap<String, [u32; 2]> {
        &self.0.state.helpers
    }

    fn project(
        &self,
        shape: &Shape,
        output: &Shape,
        arity: usize,
    ) -> Result<Vec<Function>, String> {
        let draft = &self.0;
        if draft.arity != arity || &draft.result.shape != output {
            return Err("inconsistent state shape or signature".into());
        }
        let reads = &draft.state.reads;
        let layout = Layout::state(shape, arity, reads)?;
        draft
            .result
            .values
            .iter()
            .map(|expr| checked(layout.slots().len(), layout.project(expr, reads)?))
            .collect()
    }
}

fn evaluate_all(functions: &[Function], args: &[Value]) -> Result<Vec<Value>, String> {
    functions
        .iter()
        .map(|f| {
            let value = evaluate(f, args)?;
            if matches!(value, Value::String(_)) {
                return Err("return labels cannot be states".into());
            }
            Ok(value)
        })
        .collect()
}

impl Machine {
    #[doc = "# Errors\nRequires matching state and event signatures and an initializer. Each task has one start and one resume step."]
    pub fn build(
        actions: &[(&str, &Program, Option<&Program>)],
        initial: &Program,
        invariant: Option<&Program>,
        eventually: Option<&Program>,
    ) -> Result<Self, String> {
        let shape = initial.0.result.shape.clone();
        let initial = initial.project(&shape, &shape, 0)?;
        if actions.is_empty() || actions.len() > 8 {
            return Err("expected one to eight tasks".into());
        }
        let mut events = vec![];
        let mut steps = vec![];
        for (task, &(name, start, resume)) in actions.iter().enumerate() {
            let arity = start.0.arity;
            if arity == 0 {
                return Err("expected state as first argument".into());
            }
            steps.push(Action {
                name: name.to_owned(),
                start: start.project(&shape, &shape, arity)?,
                resume: resume
                    .map(|r| r.project(&shape, &shape, arity))
                    .transpose()?,
            });
            for mask in 0..1usize << (arity - 1) {
                let inputs = (0..arity - 1)
                    .map(|i| Value::Boolean(mask & (1 << i) != 0))
                    .collect();
                events.push(Event { task, inputs });
            }
        }
        let predicate = |p: &Program| {
            p.project(&shape, &Shape::Scalar, 1)?
                .pop()
                .ok_or_else(|| "empty predicate".to_string())
        };
        let invariant = invariant.map(predicate).transpose()?;
        let eventually = eventually.map(predicate).transpose()?;
        Ok(Self {
            shape,
            initial,
            actions: steps,
            invariant,
            eventually,
            events,
        })
    }

    fn advance(&self, state: &Configuration, event: &Event) -> Result<Configuration, String> {
        let action = self.actions.get(event.task).ok_or("unknown task")?;
        let bit = 1 << event.task;
        let mut pending = state.pending;
        let functions = if let Some(resume) = &action.resume {
            pending ^= bit;
            if state.pending & bit != 0 {
                resume
            } else {
                &action.start
            }
        } else {
            &action.start
        };
        let mut inputs = state.values.clone();
        inputs.extend_from_slice(&event.inputs);
        Ok(Configuration {
            values: evaluate_all(functions, &inputs)?,
            pending,
        })
    }

    #[doc = "# Errors\nRejects non-Boolean predicates, non-scalar fields and paths without concrete semantics."]
    pub fn explore(&self) -> Result<StateGraph, String> {
        let initial = Configuration {
            values: evaluate_all(&self.initial, &[])?,
            pending: 0,
        };
        enumerate(
            initial,
            self.events.clone(),
            |s, e| self.advance(s, e),
            |s| {
                let test = |f: &Function| match evaluate(f, &s.values)? {
                    Value::Boolean(b) => Ok(b),
                    _ => Err("state predicate must be Boolean".to_string()),
                };
                Ok((
                    self.invariant.as_ref().map(test).transpose()?,
                    self.eventually.as_ref().map(test).transpose()?,
                ))
            },
            |a, b| {
                a.pending == b.pending
                    && a.values
                        .iter()
                        .zip(&b.values)
                        .all(|(x, y)| x.same_value(*y))
            },
        )
    }
}
