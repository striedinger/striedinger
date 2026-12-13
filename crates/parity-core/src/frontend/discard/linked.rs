use super::{DiscardedReturns, Visibility, calls, compare, dynamic, modules, parse_bounded, range};
use crate::frontend::project::{self, ProjectFile};
use oxc_ast::ast::{ImportDeclarationSpecifier, Program, Statement};
use oxc_semantic::Semantic;
use oxc_span::SourceType;
use serde::Serialize;
use std::collections::BTreeMap;

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Bytes = [u32; 2];

#[derive(Serialize)]
pub struct LinkedReturns {
    providers: Vec<Provider>,
    candidate_bindings: usize,
    skipped: usize,
    truncated: bool,
}

#[derive(Serialize)]
struct Provider {
    path: String,
    emitted_sha256: [String; 2],
    change: DiscardedReturns,
    links: Vec<Link>,
}

#[derive(Serialize)]
struct Link {
    status: &'static str,
    caller: String,
    emitted_sha256: [String; 2],
    export: String,
    sides: [Binding; 2],
}

#[derive(Serialize)]
struct Binding {
    specifier: String,
    local: String,
    import: Bytes,
    calls: Vec<Bytes>,
}

fn binding(
    files: &Files<'_>,
    path: &str,
    provider: &str,
    name: &str,
    program: &Program<'_>,
    sem: &Semantic<'_>,
) -> Option<Binding> {
    if dynamic(sem) {
        return None;
    }
    let mut result = None;
    for stmt in &program.body {
        let Statement::ImportDeclaration(d) = stmt else {
            continue;
        };
        let Some(specs) = &d.specifiers else { continue };
        for spec in specs {
            let ImportDeclarationSpecifier::ImportSpecifier(s) = spec else {
                continue;
            };
            if modules::identifier(&s.imported).ok()? != name {
                continue;
            }
            let specifier = d.source.value.as_str()?;
            if project::resolve(files, &BTreeMap::new(), path, specifier, false).ok()? != provider {
                continue;
            }
            if result.is_some()
                || d.phase.is_some()
                || d.with_clause.is_some()
                || s.local.name.len() > 256
            {
                return None;
            }
            let uses = calls(program, sem, &s.local)?;
            if uses.is_empty() {
                return None;
            }
            result = Some(Binding {
                specifier: specifier.to_owned(),
                local: s.local.name.to_string(),
                import: range(d.span),
                calls: uses,
            });
        }
    }
    result
}

fn paired(
    files: [&Files<'_>; 2],
    texts: [&str; 2],
    path: &str,
    provider: &str,
    name: &str,
) -> Result<Option<Link>, String> {
    parse_bounded(
        texts,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(a, sa), (b, sb)]| {
            let (Some(left), Some(right)) = (
                binding(files[0], path, provider, name, a, sa),
                binding(files[1], path, provider, name, b, sb),
            ) else {
                return Ok(None);
            };
            if left.calls.len() != right.calls.len()
                || !left.calls.iter().zip(&right.calls).all(|([s, e], [t, f])| {
                    texts[0]
                        .get(*s as usize..*e as usize)
                        .is_some_and(|call| Some(call) == texts[1].get(*t as usize..*f as usize))
                })
            {
                return Ok(None);
            }
            Ok(Some(Link {
                status: "PROVEN_EQUIVALENT",
                caller: path.to_owned(),
                emitted_sha256: texts.map(|s| crate::sha256(s.as_bytes())),
                export: name.to_owned(),
                sides: [left, right],
            }))
        },
    )
}

fn sources<'a>(files: [&Files<'a>; 2], path: &str) -> Option<[&'a str; 2]> {
    let [a, b] = files.map(|tree| tree.get(path));
    Some([a?.text?, b?.text?])
}

impl LinkedReturns {
    fn links(
        &mut self,
        files: [&Files<'_>; 2],
        provider: &str,
        change: &DiscardedReturns,
    ) -> Vec<Link> {
        let mut links = Vec::new();
        for helper in &change.helpers {
            for path in files[0].keys() {
                if path == provider || !module(path) {
                    continue;
                }
                let Some(texts) = sources(files, path) else {
                    continue;
                };
                if !texts
                    .iter()
                    .all(|text| text.contains(&helper.name) && text.contains("import"))
                {
                    continue;
                }
                if self.candidate_bindings >= 256 {
                    self.truncated = true;
                    return links;
                }
                self.candidate_bindings += 1;
                match paired(files, texts, path, provider, &helper.name) {
                    Ok(Some(link)) => links.push(link),
                    Ok(None) => (),
                    Err(_) => self.skipped += 1,
                }
            }
        }
        links
    }
}

fn module(path: &str) -> bool {
    path.len() <= 1024 && matches!(path.rsplit_once('.'), Some((_, "js" | "mjs")))
}

#[must_use]
pub fn linked_returns(files: [&Files<'_>; 2]) -> Option<LinkedReturns> {
    let mut result = LinkedReturns {
        providers: vec![],
        candidate_bindings: 0,
        skipped: 0,
        truncated: false,
    };
    let mut candidates = 0;
    for path in files[0].keys() {
        if !module(path) {
            continue;
        }
        let Some(texts) = sources(files, path) else {
            continue;
        };
        if texts[0].len() == texts[1].len() || !texts.iter().all(|s| s.contains("export function "))
        {
            continue;
        }
        let Ok(Some(change)) = compare(texts, Visibility::Exported) else {
            continue;
        };
        if change
            .helpers
            .iter()
            .any(|h| h.name.len() > 256 || h.parameter.len() > 256)
        {
            continue;
        }
        candidates += 1;
        if candidates > 16 {
            result.truncated = true;
            break;
        }
        let links = result.links(files, path, &change);
        if !links.is_empty() || change.helpers.iter().any(|h| h.api_witness.is_some()) {
            result.providers.push(Provider {
                path: path.clone(),
                emitted_sha256: texts.map(|s| crate::sha256(s.as_bytes())),
                change,
                links,
            });
        }
        if result.truncated {
            break;
        }
    }
    (!result.providers.is_empty()).then_some(result)
}
