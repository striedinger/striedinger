use super::{ArrayCallback, Bytes, Files, Pending, compare, match_sites, parse_bounded};
use crate::{
    RegExpSite, binding_identity, regexp_intrinsic_equivalence, sha256,
    string_intrinsic_equivalence, unicode17_intrinsic_equivalence,
};
use oxc_ast::AstKind;
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;

#[derive(Clone, Copy)]
pub enum ArrayPatterns {
    Disabled,
    Regexp,
    Strings,
    Unicode17,
}

pub struct ArrayComparison {
    pub callbacks: Vec<ArrayCallback>,
    pub composition: Option<ArrayComposition>,
}

#[derive(Serialize)]
pub struct ArrayComposition {
    direct_sha256: [String; 2],
    removed: [Vec<Bytes>; 2],
    layout_sha256: [String; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    comma_bytes: Option<[Vec<u32>; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    regexp_sites: Option<Vec<RegExpSite>>,
    common_sha256: String,
}

#[doc = "# Errors\nRejects missing, malformed or over-budget strict modules and intermediates. Requires the Array dispatch assumptions and the selected pattern policy."]
pub fn compose_array_callbacks(
    path: &str,
    files: [&Files<'_>; 2],
    patterns: ArrayPatterns,
) -> Result<Option<ArrayComparison>, String> {
    compare(path, files, Some(patterns))
}

fn direct(source: &str, changes: &[Pending], side: usize) -> Option<String> {
    let mut result = String::with_capacity(source.len());
    let mut cursor = 0;
    for site in changes.iter().filter(|c| c.wrapped_side == side) {
        let [start, end] = site.arguments[side];
        let [a, b] = site.references[side];
        result.push_str(source.get(cursor..start as usize)?);
        result.push_str(source.get(a as usize..b as usize)?);
        cursor = end as usize;
    }
    result.push_str(source.get(cursor..)?);
    Some(result)
}

fn separator(src: &str, start: u32, end: u32, token: &str) -> Option<[Bytes; 2]> {
    let text = src.get(start as usize..end as usize)?;
    let suffix = text.trim_ascii_start();
    let after = suffix.strip_prefix(token)?;
    if !after.bytes().all(|b| b.is_ascii_whitespace()) {
        return None;
    }
    Some([
        [start, end - u32::try_from(suffix.len()).ok()?],
        [end - u32::try_from(after.len()).ok()?, end],
    ])
}

fn gaps(src: &str, sem: &Semantic<'_>) -> Option<Vec<Bytes>> {
    let mut edits = Vec::new();
    for node in sem.nodes().iter() {
        match node.kind() {
            AstKind::StaticMemberExpression(m) if !m.optional => {
                edits.extend(separator(
                    src,
                    m.object.span().end,
                    m.property.span.start,
                    ".",
                )?);
            }
            AstKind::LogicalExpression(l) => {
                edits.extend(separator(
                    src,
                    l.left.span().end,
                    l.right.span().start,
                    l.operator.as_str(),
                )?);
            }
            AstKind::ConditionalExpression(c) => {
                edits.extend(separator(
                    src,
                    c.test.span().end,
                    c.consequent.span().start,
                    "?",
                )?);
                edits.extend(separator(
                    src,
                    c.consequent.span().end,
                    c.alternate.span().start,
                    ":",
                )?);
            }
            AstKind::ObjectExpression(o) if !o.properties.is_empty() => {
                let mut cursor = o.span.start;
                for (i, p) in o.properties.iter().enumerate() {
                    edits.extend(separator(
                        src,
                        cursor,
                        p.span().start,
                        if i == 0 { "{" } else { "," },
                    )?);
                    cursor = p.span().end;
                }
                let end = o.span.end.checked_sub(1)?;
                let tail = src.get(cursor as usize..end as usize)?;
                if !tail
                    .strip_prefix(',')
                    .unwrap_or(tail)
                    .bytes()
                    .all(|b| b.is_ascii_whitespace())
                {
                    return None;
                }
                edits.push([cursor, end]);
            }
            _ => {}
        }
    }
    edits.sort_unstable();
    Some(edits)
}

fn strip(src: &str, edits: &[Bytes]) -> Option<String> {
    let mut value = String::with_capacity(src.len());
    let mut cursor = 0;
    for &[start, end] in edits {
        value.push_str(src.get(cursor..start as usize)?);
        cursor = end as usize;
    }
    value.push_str(src.get(cursor..)?);
    Some(value)
}

fn layout(sources: [&str; 2], sem: [&Semantic<'_>; 2]) -> Option<[Vec<Bytes>; 2]> {
    let a = gaps(sources[0], sem[0])?;
    let b = gaps(sources[1], sem[1])?;
    if a.len() != b.len() {
        return None;
    }
    let mut removed = <[Vec<Bytes>; 2]>::default();
    for (x, y) in a.into_iter().zip(b) {
        if sources[0].get(x[0] as usize..x[1] as usize)?
            != sources[1].get(y[0] as usize..y[1] as usize)?
        {
            for (list, span) in removed.iter_mut().zip([x, y]) {
                if span[0] != span[1] {
                    if list.len() >= 256 {
                        return None;
                    }
                    list.push(span);
                }
            }
        }
    }
    Some(removed)
}

fn residual(
    sources: [&str; 2],
    patterns: ArrayPatterns,
    mut steps: ArrayComposition,
) -> Result<Option<ArrayComposition>, String> {
    steps.layout_sha256 = sources.map(|s| sha256(s.as_bytes()));
    if sources[0] == sources[1] {
        steps.common_sha256.clone_from(&steps.layout_sha256[0]);
    } else if let Some(binding) = binding_identity(sources)? {
        steps.comma_bytes = Some(binding.comma_bytes);
        steps.common_sha256 = sha256(binding.canonical.as_bytes());
    } else {
        let rule = match patterns {
            ArrayPatterns::Disabled => return Ok(None),
            ArrayPatterns::Regexp => regexp_intrinsic_equivalence,
            ArrayPatterns::Strings => string_intrinsic_equivalence,
            ArrayPatterns::Unicode17 => unicode17_intrinsic_equivalence,
        };
        let Some(pattern) = rule(sources)? else {
            return Ok(None);
        };
        steps.comma_bytes = pattern.binding_commas;
        steps.regexp_sites = Some(pattern.sites);
        steps.common_sha256 = sha256(pattern.canonical.as_bytes());
    }
    Ok(Some(steps))
}

pub(super) fn check(
    sources: [&str; 2],
    changes: &[Pending],
    patterns: ArrayPatterns,
) -> Result<Option<ArrayComposition>, String> {
    let [Some(a), Some(b)] = [0, 1].map(|i| direct(sources[i], changes, i)) else {
        return Ok(None);
    };
    let pair = [a.as_str(), b.as_str()];
    for i in 0..2 {
        let expected = changes.iter().filter(|c| c.wrapped_side == i).count();
        if expected == 0 {
            continue;
        }
        let stage = [sources[i], pair[i]];
        if !parse_bounded(stage, SourceType::mjs(), false, 8192, true, |modules| {
            Ok(match_sites(stage, modules.map(|(_, s)| s))
                .is_some_and(|c| c.exact && c.changes.len() == expected))
        })? {
            return Ok(None);
        }
    }
    let steps = |removed| ArrayComposition {
        direct_sha256: pair.map(|s| sha256(s.as_bytes())),
        removed,
        layout_sha256: Default::default(),
        common_sha256: String::new(),
        comma_bytes: None,
        regexp_sites: None,
    };
    if let Some(proof) = residual(pair, patterns, steps(Default::default()))? {
        return Ok(Some(proof));
    }
    let Some(removed) = parse_bounded(pair, SourceType::mjs(), false, 8192, true, |modules| {
        Ok(layout(pair, modules.map(|(_, s)| s)))
    })?
    else {
        return Ok(None);
    };
    if removed.iter().all(Vec::is_empty) {
        return Ok(None);
    }
    let [Some(x), Some(y)] = [0, 1].map(|i| strip(pair[i], &removed[i])) else {
        return Ok(None);
    };
    let stripped = [x.as_str(), y.as_str()];
    for i in 0..2 {
        if !removed[i].is_empty()
            && !parse_bounded(
                [pair[i], stripped[i]],
                SourceType::mjs(),
                false,
                8192,
                true,
                |[(x, _), (y, _)]| Ok(x.content_eq(y)),
            )?
        {
            return Ok(None);
        }
    }
    residual(stripped, patterns, steps(removed))
}
