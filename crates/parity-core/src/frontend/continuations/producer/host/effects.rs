use super::{BTreeMap, BTreeSet, Event, Exit, Function, Host, Mode, Scoping, Value};
use crate::frontend::{
    continuations::{dynamic, range},
    emitted_jsx::exported,
    parse_bounded,
};
use oxc_ast::ast::{Program, Statement};
use oxc_span::SourceType;
use serde::Serialize;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Service {
    Fulfill,
    Reject,
    ThrowOnRead,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Backend {
    Clipboard(Mode),
    Service(Service),
}

#[derive(Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
enum Completion {
    FulfilledTrue,
    FulfilledFalse,
    FulfilledUndefined,
    RejectedToken,
}

#[derive(Serialize, PartialEq)]
struct Observation {
    events: Vec<Event>,
    completion: Completion,
}

#[derive(Serialize)]
struct Case {
    host: Backend,
    globals: BTreeSet<String>,
    original: Observation,
    candidate: Observation,
}

#[derive(Serialize)]
pub struct ProducerEffects {
    export: String,
    declarations: [[u32; 2]; 2],
    inputs: Vec<&'static str>,
    cases: Vec<Case>,
}

pub(super) fn simple_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'$'))
}

type Target<'a> = (&'a Function<'a>, &'a Scoping);

fn execute(
    (f, scope): Target<'_>,
    backend: Backend,
) -> Option<(Observation, BTreeSet<String>, bool)> {
    let mut host = Host::start(f, scope, backend)?;
    let completion = match host.block(&f.body.as_ref()?.statements, 0) {
        Ok(Some(Value::Boolean(true))) => Completion::FulfilledTrue,
        Ok(Some(Value::Boolean(false))) => Completion::FulfilledFalse,
        Ok(None | Some(Value::Undefined)) => Completion::FulfilledUndefined,
        Err(Exit::Rejected) => Completion::RejectedToken,
        _ => return None,
    };
    if host.events.len() > 32 {
        return None;
    }
    Some((
        Observation {
            events: host.events,
            completion,
        },
        host.globals,
        host.read_clipboard,
    ))
}

fn trial(pair: [Target<'_>; 2], host: Backend) -> Option<Case> {
    let [a, b] = pair.map(|p| execute(p, host));
    let (original, mut globals, left) = a?;
    let (candidate, other, right) = b?;
    globals.extend(other);
    if original == candidate || globals.len() > 4 {
        return None;
    }
    match host {
        Backend::Clipboard(_) if !(left || right) => return None,
        Backend::Service(_) if original.events.is_empty() && candidate.events.is_empty() => {
            return None;
        }
        _ => (),
    }
    Some(Case {
        host,
        globals,
        original,
        candidate,
    })
}

fn compare(name: &str, pair: [Target<'_>; 2]) -> Option<ProducerEffects> {
    let arity = pair[0].0.params.items.len();
    if arity != pair[1].0.params.items.len() || !simple_name(name) {
        return None;
    }
    let mut cases: Vec<_> = [Mode::Missing, Mode::Rejected, Mode::Success]
        .into_iter()
        .filter_map(|m| trial(pair, Backend::Clipboard(m)))
        .collect();
    if cases.is_empty() {
        cases = [Service::Fulfill, Service::Reject, Service::ThrowOnRead]
            .into_iter()
            .filter_map(|m| trial(pair, Backend::Service(m)))
            .collect();
    }
    (!cases.is_empty()).then(|| ProducerEffects {
        export: name.into(),
        declarations: pair.map(|(f, _)| range(f.span)),
        inputs: vec!["sample"; arity],
        cases,
    })
}

fn entries<'a>(p: &'a Program<'a>) -> Option<BTreeMap<&'a str, &'a Function<'a>>> {
    if p.hashbang.is_some()
        || p.body.len() > 16
        || !p.body.iter().all(|s| {
            matches!(
                s,
                Statement::FunctionDeclaration(_) | Statement::ExportDeclaration(_)
            )
        })
    {
        return None;
    }
    let mut out = BTreeMap::new();
    let mut count = 0;
    for f in exported(p) {
        count += 1;
        if f.r#async {
            out.insert(f.id.as_ref()?.name.as_str(), f);
        }
    }
    (count
        == p.body
            .iter()
            .filter(|s| matches!(s, Statement::ExportDeclaration(_)))
            .count())
    .then_some(out)
}

#[doc = "Forecasts one changed async export on concrete hosts. An empty result proves nothing. Confirm predictions on both emitted modules before reporting a counterexample.\n\n# Errors\nRejects invalid or over-budget strict JavaScript modules."]
pub fn producer_effects(sources: [&str; 2]) -> Result<Option<ProducerEffects>, String> {
    parse_bounded(
        sources,
        SourceType::mjs(),
        true,
        8192,
        true,
        |[(a, left), (b, right)]| {
            if dynamic(left) || dynamic(right) {
                return Ok(None);
            }
            let (Some(before), Some(after)) = (entries(a), entries(b)) else {
                return Ok(None);
            };
            Ok(before.into_iter().find_map(|(name, f)| {
                let g = after.get(name)?;
                compare(name, [(f, left.scoping()), (g, right.scoping())])
            }))
        },
    )
}
