pub(super) mod completion;
use super::{
    Expr, Function, Intrinsics, Language, Lowered, Target, Value, lower_completions,
    modules::{Binding, application::instantiate, exports, reassigned},
    select, with_module,
};
use crate::{BinaryOp, UnaryOp};
use std::collections::BTreeMap;

pub struct Routine {
    declaration: Lowered,
    normal: Option<Function>,
}

pub type Routines = BTreeMap<String, Result<Routine, String>>;

#[doc = "# Errors\nRejects invalid modules and unsupported export surfaces. Each export retains its own lowering errors."]
pub fn lower_exports(
    source: &str,
    language: Language,
    intrinsics: Intrinsics,
) -> Result<Routines, String> {
    lower_linked(source, language, intrinsics, None, None)
}

#[doc = "# Errors\nRejects invalid field names and modules outside the nullable receiver contract."]
pub fn lower_nullable(
    source: &str,
    language: Language,
    intrinsics: Intrinsics,
    field: &str,
) -> Result<Routines, String> {
    if field.is_empty() || field.len() > 64 || field == "__proto__" {
        return Err("invalid own field".into());
    }
    lower_linked(source, language, intrinsics, None, Some(field))
}

pub(super) fn lower_linked(
    source: &str,
    language: Language,
    intrinsics: Intrinsics,
    imports: Option<&super::Imports>,
    field: Option<&str>,
) -> Result<Routines, String> {
    with_module(source, language, false, |program, scope| {
        let names = exports(program)?;
        if names.is_empty() {
            return Err("correctness checks need at least one runtime export".into());
        }
        let lower = |binding| {
            if reassigned(&binding, scope) {
                return Err("unresolved or reassigned binding".into());
            }
            let (name, target) = match binding {
                Binding::Local(name) => (name, Target::Declaration(select(&program.body, name)?)),
                Binding::Default(target) => ("default", target),
            };
            let mut draft = lower_completions(
                program,
                scope,
                Some(name),
                intrinsics,
                super::Mode::Contract(field),
                target,
                imports,
            )?;
            let normal = draft
                .result
                .normal
                .take()
                .map(|result| checked(draft.arity, result))
                .transpose()?;
            Ok(Routine {
                declaration: draft.finish(None)?,
                normal,
            })
        };
        Ok(names
            .into_iter()
            .map(|(name, binding)| (name, lower(binding)))
            .collect())
    })
}

fn checked(arity: usize, result: Expr) -> Result<Function, String> {
    result.validate(arity, 1, &mut 4096, true)?;
    Ok(Function { arity, result })
}

fn boolean(b: bool) -> Expr {
    Expr::Literal(Value::Boolean(b))
}

fn conditional(test: Expr, yes: Expr, no: Expr) -> Expr {
    Expr::Select(Box::new(test), Box::new(yes), Box::new(no))
}

fn strict_true(value: Expr) -> Expr {
    Expr::Binary(
        BinaryOp::StrictEqual,
        Box::new(value),
        Box::new(boolean(true)),
    )
}

#[derive(Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Goal {
    BooleanPrecondition,
    PreconditionWitness,
    NormalReturn,
    NormalAndFinite,
    NormalAndEnsures,
    NormalFiniteAndEnsures,
    PreserveCompletion,
    PreserveValue,
}

pub struct Obligation {
    pub kind: Goal,
    pub observed: Function,
    pub expected: Function,
}

impl Routine {
    #[must_use]
    pub fn declaration(&self) -> &Lowered {
        &self.declaration
    }

    #[must_use]
    pub fn value(&self) -> &Function {
        &self.declaration.function
    }

    #[must_use]
    pub fn normal(&self) -> Option<&Function> {
        self.normal.as_ref()
    }

    #[doc = "# Errors\nRejects throwing contract declarations."]
    pub fn predicate(&self) -> Result<&Function, String> {
        if self.normal.is_some() {
            return Err("contract functions must not throw".into());
        }
        Ok(self.value())
    }

    fn completion(&self) -> Expr {
        self.normal
            .as_ref()
            .map_or_else(|| boolean(true), |f| f.result.clone())
    }

    fn satisfies(&self, ensures: Option<&Function>, finite: bool) -> Result<Expr, String> {
        let mut result = self.completion();
        if let Some(post) = ensures {
            let mut args = vec![self.value().result.clone()];
            if post.arity != 1 {
                args.extend((0..self.value().arity).map(Expr::Input));
            }
            if post.arity != args.len() {
                return Err(
                    "ensures expects the result alone or the result followed by all inputs".into(),
                );
            }
            let holds = strict_true(instantiate(post, &args, 0, &mut 1)?);
            result = conditional(result, holds, boolean(false));
        }
        if finite {
            let test = Expr::Unary(UnaryOp::IsFinite, Box::new(self.value().result.clone()));
            result = conditional(result, test, boolean(false));
        }
        Ok(result)
    }

    #[doc = "# Errors\nRejects incompatible signatures, throwing predicates and compositions outside the scalar IR budgets."]
    pub fn obligations(
        &self,
        requires: Option<&Routine>,
        ensures: Option<&Routine>,
        finite: bool,
        baseline: Option<&Routine>,
    ) -> Result<Vec<Obligation>, String> {
        let arity = self.value().arity;
        let mut obligations = vec![];
        let mut add = |kind, observed, expected| -> Result<(), String> {
            obligations.push(Obligation {
                kind,
                observed: checked(arity, observed)?,
                expected: checked(arity, expected)?,
            });
            Ok(())
        };
        let pre = if let Some(pre) = requires {
            let condition = pre.predicate()?;
            if condition.arity != arity {
                return Err("requires expects exactly the implementation inputs".into());
            }
            let guard = strict_true(condition.result.clone());
            add(
                Goal::BooleanPrecondition,
                condition.result.clone(),
                guard.clone(),
            )?;
            add(Goal::PreconditionWitness, guard.clone(), boolean(false))?;
            guard
        } else {
            boolean(true)
        };
        let post = ensures.map(Self::predicate).transpose()?;
        let satisfies = self.satisfies(post, finite)?;
        let kind = match (post.is_some(), finite) {
            (true, true) => Goal::NormalFiniteAndEnsures,
            (true, false) => Goal::NormalAndEnsures,
            (false, true) => Goal::NormalAndFinite,
            (false, false) => Goal::NormalReturn,
        };
        add(
            kind,
            conditional(pre.clone(), satisfies, boolean(true)),
            boolean(true),
        )?;
        if let Some(old) = baseline {
            if old.value().arity != arity || post.is_none() || finite {
                return Err("refinement requires matching arity and an explicit postcondition without additional policies".into());
            }
            let preserve = conditional(pre, old.satisfies(post, false)?, boolean(true));
            let guarded = |value| conditional(preserve.clone(), value, boolean(true));
            if old.normal.is_some() || self.normal.is_some() {
                add(
                    Goal::PreserveCompletion,
                    guarded(self.completion()),
                    guarded(old.completion()),
                )?;
            }
            add(
                Goal::PreserveValue,
                guarded(self.value().result.clone()),
                guarded(old.value().result.clone()),
            )?;
        }
        Ok(obligations)
    }
}

mod transition;
pub use transition::{Graph, MAX_STATES, Trace, explore};

mod machine;
pub use machine::{Configuration, Event, Machine, Program, StateGraph, programs};
