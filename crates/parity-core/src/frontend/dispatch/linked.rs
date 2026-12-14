mod records;
use super::{BTreeMap, Serialize, exported, inspect, key};
use crate::frontend::array_callbacks::METHODS;
use crate::frontend::continuations::range;
use oxc_ast::{
    AstKind,
    ast::{Expression, Program},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

#[derive(Serialize)]
pub struct ExecTarget {
    pub export: String,
    pub arity: usize,
    pub declarations: [[u32; 2]; 2],
    #[serde(skip_serializing_if = "Vec::is_empty")]
    records: Vec<records::Candidate>,
}

type Exports = BTreeMap<String, (usize, oxc_span::Span)>;

fn inventory(text: &str) -> Option<([usize; 2], Exports, records::Inventory)> {
    inspect(text, |program, sem| {
        let mut flags = [0, 0];
        for node in sem.nodes().iter() {
            if let AstKind::RegExpLiteral(literal) = node.kind() {
                let (_, suffix) = literal.raw.as_ref()?.rsplit_once('/')?;
                flags[usize::from(suffix.contains('u'))] += 1;
            }
        }
        if flags == [0, 0] {
            return None;
        }
        Some((
            flags,
            entries(program),
            records::inventory(text, program, sem),
        ))
    })
    .ok()
    .flatten()
}

#[must_use]
pub fn exec_targets(sources: [&str; 2]) -> Vec<ExecTarget> {
    let [
        Some((before, original, mut left)),
        Some((after, candidate, mut right)),
    ] = sources.map(inventory)
    else {
        return vec![];
    };
    if before == after {
        return vec![];
    }
    let mut targets = paired(sources, original, &candidate);
    for t in &mut targets {
        records::attach(t, &mut left, &mut right);
    }
    targets
}

fn entries(program: &Program<'_>) -> Exports {
    exported(program)
        .filter(|f| !f.r#async && f.params.rest.is_none() && f.params.items.len() <= 6)
        .filter_map(|f| {
            let name = key(f.id.as_ref()?.name.as_str())?;
            Some((name, (f.params.items.len(), f.span)))
        })
        .collect()
}

fn paired(sources: [&str; 2], original: Exports, candidate: &Exports) -> Vec<ExecTarget> {
    let mut changed = Vec::new();
    let mut shared = Vec::new();
    for (export, (arity, a)) in original {
        let Some(&(n, b)) = candidate.get(&export) else {
            continue;
        };
        if n != arity {
            continue;
        }
        let target = ExecTarget {
            export,
            arity,
            declarations: [range(a), range(b)],
            records: vec![],
        };
        if a.source_text(sources[0]) != b.source_text(sources[1]) {
            changed.push(target);
            if changed.len() == 8 {
                break;
            }
        } else if shared.len() < 8 {
            shared.push(target);
        }
    }
    changed.extend(shared.into_iter().take(8 - changed.len()));
    changed
}

#[derive(Serialize)]
pub struct CallbackPlan {
    pub targets: Vec<ExecTarget>,
    pub callbacks: Vec<CallbackProbe>,
}

#[derive(Serialize)]
pub struct CallbackProbe {
    pub method: String,
    pub names: [String; 2],
    pub arguments: [[u32; 2]; 2],
}

type Arguments = BTreeMap<String, Vec<(String, [u32; 2])>>;

fn arguments(sem: &Semantic<'_>) -> Arguments {
    let mut found = Arguments::new();
    for node in sem.nodes().iter() {
        let AstKind::CallExpression(c) = node.kind() else {
            continue;
        };
        let Expression::StaticMemberExpression(m) = &c.callee else {
            continue;
        };
        let method = m.property.name.as_str();
        if !METHODS.contains(&method) {
            continue;
        }
        let Some(arg) = c.arguments.first().and_then(|a| a.as_expression()) else {
            continue;
        };
        let name = match arg.without_parentheses() {
            Expression::Identifier(id) => key(id.name.as_str()),
            Expression::FunctionExpression(f) => f.id.as_ref().and_then(|id| key(id.name.as_str())),
            _ => None,
        };
        if let Some(name) = name {
            found
                .entry(method.to_owned())
                .or_default()
                .push((name, range(arg.span())));
        }
    }
    found
}

#[must_use]
pub fn callback_plan(sources: [&str; 2]) -> Option<CallbackPlan> {
    let [Some((a, original)), Some((b, candidate))] = sources.map(|s| {
        if !METHODS.iter().any(|m| s.contains(m)) {
            return None;
        }
        inspect(s, |program, sem| Some((arguments(sem), entries(program))))
            .ok()
            .flatten()
    }) else {
        return None;
    };
    let mut callbacks = Vec::new();
    'methods: for (method, before) in a {
        let Some(after) = b.get(&method) else {
            continue;
        };
        for ((x, left), (y, right)) in before.into_iter().zip(after) {
            if x != *y {
                callbacks.push(CallbackProbe {
                    method: method.clone(),
                    names: [x, y.clone()],
                    arguments: [left, *right],
                });
                if callbacks.len() == 4 {
                    break 'methods;
                }
            }
        }
    }
    if callbacks.is_empty() {
        return None;
    }
    let targets = paired(sources, original, &candidate);
    (!targets.is_empty()).then_some(CallbackPlan { targets, callbacks })
}

#[cfg(test)]
mod tests {
    use super::{callback_plan, exec_targets};

    #[test]
    fn callback_candidates_preserve_names_and_offsets_in_both_orders() {
        let a = "export function run(x){return x.map(first).filter(keep)}";
        let b = "export function run(x){return x.map(function second(v){return first(v)}).filter(keep)}";
        for (left, right, expected) in [(a, b, ["first", "second"]), (b, a, ["second", "first"])] {
            let plan = callback_plan([left, right]).unwrap();
            assert_eq!(plan.targets.len(), 1);
            assert_eq!(plan.callbacks.len(), 1);
            let probe = &plan.callbacks[0];
            assert_eq!(probe.method, "map");
            assert_eq!(probe.names, expected);
            for ((text, [lo, hi]), name) in
                [left, right].into_iter().zip(probe.arguments).zip(expected)
            {
                assert!(text[lo as usize..hi as usize].contains(name));
            }
        }
    }

    #[test]
    fn callback_discovery_is_only_a_bounded_hint() {
        let a = "export function run(x){return x.map(a).map(b).map(c).map(d).map(e)}";
        let b = "export function run(x){return x.map(f).map(g).map(h).map(i).map(j)}";
        assert_eq!(callback_plan([a, b]).unwrap().callbacks.len(), 4);
        for other in [
            a,
            "export function run(x){return 'x.map(b)'}",
            "export function run(x){return x.map(function(v){return v})}",
            "export async function run(x){return x.map(b)}",
            "export function run(x){return x.f(b)}",
        ] {
            assert!(callback_plan([a, other]).is_none());
        }
    }

    #[test]
    fn only_shared_synchronous_exports_with_matching_arity_are_probed() {
        let a = "export function x(v){return /x/.test(v)} export function g(){} export function* z(){} export async function y(){}";
        let b = "export function g(a){} export function x(w){return /x/u.test(w)} export function z(){} export function y(){}";
        let plans = exec_targets([a, b]);
        assert_eq!(plans.len(), 1);
        let first = &plans[0];
        assert_eq!(first.export, "x");
        assert_eq!(first.arity, 1);
        let mut reverse = exec_targets([b, a])[0].declarations;
        reverse.reverse();
        assert_eq!(first.declarations, reverse);
        assert!(exec_targets([a, a]).is_empty());
    }

    #[test]
    fn changed_declarations_take_priority_in_either_direction() {
        use std::fmt::Write;
        let mut prefix = String::new();
        for i in 0..12 {
            write!(prefix, "export function a{i}(){{}}").unwrap();
        }
        let a = format!("{prefix}export function z(){{return /z/}}");
        let b = format!("{prefix}export function z(){{return /z/u}}");
        for pair in [[a.as_str(), b.as_str()], [b.as_str(), a.as_str()]] {
            let targets = exec_targets(pair);
            assert_eq!(targets.len(), 8);
            assert_eq!(targets[0].export, "z");
        }
    }

    #[test]
    fn regex_lookalikes_do_not_schedule_exec_trials() {
        let a = "export function x(){return '/x/u'}";
        let b = "export function x(){return /x/}";
        assert!(exec_targets([a, b]).is_empty());
        assert!(exec_targets([b, "export function x(){return /u/}"]).is_empty());
        assert!(exec_targets([b, "export function x(...args){return /x/u}"]).is_empty());
        assert!(exec_targets([b, "export function x({){return /x/u}"]).is_empty());
    }
}
