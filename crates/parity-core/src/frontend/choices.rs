pub use model::{CHOICE_RULE, choice_instance, choice_proof};
mod control;
mod model;
mod panels;
pub use panels::{
    PANEL_RULE, PanelChecks, RESOURCE_RULE, ResourceCheck, panel_proof, resource_proof,
};
mod owner;
use super::{
    continuations::range,
    emitted_jsx::{exported, inspect, stable},
    project::ProjectFile,
};
use control::Control;
use owner::Owner;
use oxc_ast::ast::{Expression, Function, Program};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::BTreeMap;

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Expr<'a> = &'a Expression<'a>;
type Bytes = [u32; 2];

#[derive(Default, Serialize)]
pub struct ChoiceChecks {
    controls_scanned: usize,
    callers_scanned: usize,
    skipped: usize,
    truncated: bool,
    pairs: Vec<Pair>,
}

#[derive(Serialize)]
struct Source<T> {
    path: String,
    export: String,
    sha256: [String; 2],
    sites: [T; 2],
}

#[derive(Serialize)]
struct Pair {
    control: Source<Control>,
    caller: Source<Owner>,
    comparison: model::Comparison,
}

fn sources<'a>(files: &[Files<'a>; 2], path: &str) -> Option<[&'a str; 2]> {
    Some([files[0].get(path)?.text?, files[1].get(path)?.text?])
}

fn paired<T: Send>(
    texts: [&str; 2],
    extract: impl for<'a> Fn(usize, &'a Program<'a>, &'a Semantic<'a>, &'a Function<'a>) -> Option<T>
    + Sync,
) -> Option<BTreeMap<String, [T; 2]>> {
    let side = |i: usize| {
        inspect(texts[i], |p, s| {
            Some(
                exported(p)
                    .filter_map(|f| {
                        let id = f.id.as_ref()?;
                        if f.r#async || id.name.len() > 256 {
                            return None;
                        }
                        stable(s.scoping(), id)?;
                        Some((id.name.to_string(), extract(i, p, s, f)?))
                    })
                    .collect::<BTreeMap<_, _>>(),
            )
        })
        .ok()
        .flatten()
    };
    let mut right = side(1)?;
    Some(
        side(0)?
            .into_iter()
            .filter_map(|(key, a)| {
                let b = right.remove(&key)?;
                Some((key, [a, b]))
            })
            .collect(),
    )
}

fn hashes(texts: [&str; 2]) -> [String; 2] {
    texts.map(|s| crate::sha256(s.as_bytes()))
}

impl ChoiceChecks {
    fn callers(
        &mut self,
        files: &[Files<'_>; 2],
        widget: &str,
        name: &str,
        controls: &[Control; 2],
        digests: &[String; 2],
    ) {
        for (path, file) in &files[0] {
            let Some(text) = file.text else { continue };
            if path == widget || !text.contains(name) || !text.contains("useState") {
                continue;
            }
            if self.callers_scanned >= 256 || self.pairs.len() >= 128 {
                self.truncated = true;
                return;
            }
            self.callers_scanned += 1;
            let Some(texts) = sources(files, path) else {
                self.skipped += 1;
                continue;
            };
            let unchanged = digests[0] == digests[1] && texts[0] == texts[1];
            let owners = paired(texts, |i, p, s, f| {
                owner::Context {
                    files: &files[i],
                    path,
                    widget,
                    export: name,
                }
                .extract(p, s, f)
            });
            let mut matched = false;
            for (export, sites) in owners.into_iter().flatten() {
                if unchanged
                    && sites[0].provider == sites[1].provider
                    && !sites[0].panels.iter().any(|panel| {
                        sources(files, &panel.path).is_some_and(|[a, b]| {
                            a != b
                                || ["await", "useRef", "useEffect"]
                                    .iter()
                                    .all(|needle| a.contains(needle))
                        })
                    })
                {
                    continue;
                }
                let Some(comparison) = model::compare(controls, &sites) else {
                    continue;
                };
                if self.pairs.len() >= 128 {
                    self.truncated = true;
                    return;
                }
                matched = true;
                self.pairs.push(Pair {
                    control: Source {
                        path: widget.into(),
                        export: name.into(),
                        sha256: digests.clone(),
                        sites: controls.clone(),
                    },
                    caller: Source {
                        path: path.clone(),
                        export,
                        sha256: hashes(texts),
                        sites,
                    },
                    comparison,
                });
            }
            if !matched && !unchanged {
                self.skipped += 1;
            }
        }
    }
}

#[must_use]
pub fn choice_checks(files: &[Files<'_>; 2]) -> Option<ChoiceChecks> {
    let mut checks = ChoiceChecks::default();
    let mut providers = 0;
    for (path, file) in &files[0] {
        let Some(text) = file.text else { continue };
        if !["aria-pressed", "onClick", "map", "react/jsx-runtime"]
            .iter()
            .all(|key| text.contains(key))
        {
            continue;
        }
        if checks.controls_scanned >= 128 {
            checks.truncated = true;
            break;
        }
        checks.controls_scanned += 1;
        let Some(texts) = sources(files, path) else {
            continue;
        };
        let Some(matches) = paired(texts, |_, _, s, f| control::extract(s, f)) else {
            continue;
        };
        for (name, controls) in matches {
            if providers >= 4 {
                checks.truncated = true;
                return Some(checks);
            }
            providers += 1;
            checks.callers(files, path, &name, &controls, &hashes(texts));
            if checks.truncated {
                return Some(checks);
            }
        }
    }
    (!checks.pairs.is_empty() || checks.truncated).then_some(checks)
}
