use super::{
    Bytes, Frame, Site,
    captures::Layout,
    entry::{Action, Entry, Operation},
    exported,
    initialize::{Live, Pattern, parameters},
};
use crate::evaluation::{Expr, Part};
use oxc_semantic::Semantic;
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Inputs {
    parameters: Vec<Pattern>,
    imports: Vec<Live>,
}

pub(super) fn lower(sem: &Semantic<'_>, path: &Frame, config: &Frame) -> Option<Inputs> {
    let f = exported(sem.nodes().program()).find(|f| f.span == path.function)?;
    let mut imports: Vec<Live> = Vec::new();
    for read in path.reads.iter().chain(&config.reads) {
        if let Some(binding) = &read.import
            && !imports.iter().any(|i| i.slot == read.slot)
        {
            if imports.len() == 32 {
                return None;
            }
            imports.push(Live {
                slot: read.slot,
                binding: binding.clone(),
            });
        }
    }
    Some(Inputs {
        parameters: parameters(sem, f)?,
        imports,
    })
}

struct Definitions(Vec<(Bytes, Bytes)>);

impl Definitions {
    fn bind(&mut self, left: Bytes, right: Bytes) -> Option<()> {
        if self.0.len() >= 128 || self.0.iter().any(|&(x, y)| x == left || y == right) {
            return None;
        }
        self.0.push((left, right));
        Some(())
    }

    fn inputs(a: &Inputs, b: &Inputs) -> Option<Self> {
        if a.parameters.len() != b.parameters.len() || a.imports.len() != b.imports.len() {
            return None;
        }
        let mut defs = Self(Vec::new());
        for (x, y) in a.parameters.iter().zip(&b.parameters) {
            match (x, y) {
                (Pattern::Single(_), Pattern::Single(_)) => {}
                (Pattern::Record(l), Pattern::Record(r))
                    if l.len() == r.len()
                        && l.iter()
                            .zip(r)
                            .all(|(p, q)| p.key == q.key && p.fallback == q.fallback) => {}
                _ => return None,
            }
            for (p, q) in x.slots().zip(y.slots()) {
                defs.bind(p, q)?;
            }
        }
        for (x, y) in a.imports.iter().zip(&b.imports) {
            if x.binding != y.binding {
                return None;
            }
            defs.bind(x.slot, y.slot)?;
        }
        Some(defs)
    }

    fn resolve(&self, slot: &mut Bytes) -> Option<()> {
        *slot = self.0.iter().find(|(_, y)| y == slot)?.0;
        Some(())
    }

    fn fields(&self, parts: &mut [Part]) -> Option<()> {
        for p in parts {
            match p {
                Part::Field { value, .. } => self.rename(value)?,
                Part::Branch { test, yes, no } => {
                    self.rename(test)?;
                    self.fields(yes)?;
                    self.fields(no)?;
                }
            }
        }
        Some(())
    }

    fn rename(&self, expr: &mut Expr) -> Option<()> {
        match expr {
            Expr::Read(slot) => self.resolve(slot)?,
            Expr::Literal(_)
            | Expr::GlobalMath {}
            | Expr::GlobalBoolean {}
            | Expr::GlobalUndefined {} => {}
            Expr::Negate(e) | Expr::OptionalGet { base: e, .. } | Expr::Get { base: e, .. } => {
                self.rename(e)?;
            }
            Expr::Binary { left, right, .. } | Expr::Logical { left, right, .. } => {
                self.rename(left)?;
                self.rename(right)?;
            }
            Expr::Choose { test, yes, no } => {
                self.rename(test)?;
                self.rename(yes)?;
                self.rename(no)?;
            }
            Expr::Object(fields) => self.fields(fields)?,
            Expr::Array(items) => items.iter_mut().try_for_each(|e| self.rename(e))?,
            Expr::Template { parts, .. } => parts
                .iter_mut()
                .try_for_each(|p| self.rename(&mut p.value))?,
            Expr::Method {
                receiver: callee,
                arguments,
                ..
            }
            | Expr::Apply { callee, arguments } => {
                self.rename(callee)?;
                arguments.iter_mut().try_for_each(|e| self.rename(e))?;
            }
            Expr::Allocation(c) => c.captures.iter_mut().try_for_each(|s| self.resolve(s))?,
            Expr::Call(c) => {
                self.resolve(&mut c.slot)?;
                c.arguments.iter_mut().try_for_each(|e| self.rename(e))?;
            }
            Expr::Closure(c) => c.captures.iter_mut().try_for_each(|s| self.resolve(s))?,
            Expr::Invoke { .. } | Expr::Local(_) => return None,
        }
        Some(())
    }

    fn same(&self, left: &Expr, right: &Expr) -> Option<()> {
        let mut copy = right.clone();
        self.rename(&mut copy)?;
        (left == &copy).then_some(())
    }

    fn step(&mut self, left: &Action, right: &Action) -> Option<()> {
        if left.role != right.role {
            return None;
        }
        match (&left.operation, &right.operation) {
            (Operation::Evaluate(p), Operation::Evaluate(q)) => self.same(p, q)?,
            (Operation::Call { slot: i, callee: p }, Operation::Call { slot: j, callee: q })
            | (Operation::Store { slot: i, value: p }, Operation::Store { slot: j, value: q }) => {
                self.same(p, q)?;
                self.bind(*i, *j)?;
            }
            (Operation::Hoist(a), Operation::Hoist(b)) => {
                self.bind(a.slot, b.slot)?;
            }
            (
                Operation::Iterate {
                    slots: first,
                    value: p,
                },
                Operation::Iterate {
                    slots: second,
                    value: q,
                },
            ) if first.len() == second.len() => {
                self.same(p, q)?;
                for (i, j) in first.iter().zip(second) {
                    match (i, j) {
                        (Some(i), Some(j)) => self.bind(*i, *j)?,
                        (None, None) => {}
                        _ => return None,
                    }
                }
            }
            _ => return None,
        }
        Some(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Blocker {
    MissingEntry,
    CaptureMismatch,
    PathShape,
    MissingInputs,
    InputMismatch,
    Fragment,
    ActionMismatch,
    CaptureSlots,
    ConfigMismatch,
}

pub(super) fn pair(
    before: &mut Site,
    after: &mut Site,
    layouts: Option<&[Layout; 2]>,
) -> Result<[Inputs; 2], Blocker> {
    let missing = before.entry.is_none() || after.entry.is_none();
    if layouts.is_none()
        && [&before, &after]
            .iter()
            .any(|s| s.entry.as_ref().is_some_and(Entry::has_hoists))
    {
        before.entry = None;
        after.entry = None;
        return Err(if missing {
            Blocker::MissingEntry
        } else {
            Blocker::CaptureMismatch
        });
    }
    let left = before.entry.as_ref().ok_or(Blocker::MissingEntry)?;
    let right = after.entry.as_ref().ok_or(Blocker::MissingEntry)?;
    if left.export != right.export || left.actions.len() != right.actions.len() {
        return Err(Blocker::PathShape);
    }
    let inputs = [
        before.flow.take().ok_or(Blocker::MissingInputs)?,
        after.flow.take().ok_or(Blocker::MissingInputs)?,
    ];
    let mut defs = Definitions::inputs(&inputs[0], &inputs[1]).ok_or(Blocker::InputMismatch)?;
    for (x, y) in left.actions.iter().zip(&right.actions) {
        let problem = match (&x.operation, &y.operation) {
            (Operation::Fragment, _) | (_, Operation::Fragment) => Blocker::Fragment,
            _ => Blocker::ActionMismatch,
        };
        defs.step(x, y).ok_or(problem)?;
    }
    if let Some([a, b]) = layouts {
        for (p, q) in a.locals.iter().zip(&b.locals) {
            if !defs.0.contains(&(p.slot, q.slot)) {
                return Err(Blocker::CaptureSlots);
            }
        }
    }
    let mut copy = after.plan.as_ref().ok_or(Blocker::ConfigMismatch)?.clone();
    defs.fields(&mut copy).ok_or(Blocker::ConfigMismatch)?;
    if before.plan.as_ref() != Some(&copy) {
        return Err(Blocker::ConfigMismatch);
    }
    Ok(inputs)
}
