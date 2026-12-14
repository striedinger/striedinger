use super::{BTreeMap, Serialize, exported, inspect, key};
use crate::frontend::continuations::range;
use oxc_ast::AstKind;

#[derive(Serialize)]
pub struct ExecTarget {
    pub export: String,
    pub arity: usize,
    pub declarations: [[u32; 2]; 2],
}

type Exports = BTreeMap<String, (usize, oxc_span::Span)>;

fn inventory(text: &str) -> Option<([usize; 2], Exports)> {
    inspect(text, |program, sem| {
        let mut flags = [0, 0];
        for node in sem.nodes().iter() {
            if let AstKind::RegExpLiteral(literal) = node.kind() {
                let (_, suffix) = literal.raw.as_ref()?.rsplit_once('/')?;
                flags[usize::from(suffix.contains('u'))] += 1;
            }
        }
        let items = exported(program)
            .filter(|f| !f.r#async && f.params.rest.is_none() && f.params.items.len() <= 6)
            .filter_map(|f| {
                let name = key(f.id.as_ref()?.name.as_str())?;
                Some((name, (f.params.items.len(), f.span)))
            })
            .collect();
        Some((flags, items))
    })
    .ok()
    .flatten()
}

#[must_use]
pub fn exec_targets(sources: [&str; 2]) -> Vec<ExecTarget> {
    let [Some((before, original)), Some((after, candidate))] = sources.map(inventory) else {
        return vec![];
    };
    if before == after || before.iter().sum::<usize>() == 0 || after.iter().sum::<usize>() == 0 {
        return vec![];
    }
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

#[cfg(test)]
mod tests {
    use super::exec_targets;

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
