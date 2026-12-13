use super::parse_bounded;
use oxc_ast::AstKind;
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, SourceType};

pub struct BindingIdentity {
    pub comma_bytes: [Vec<u32>; 2],
    pub canonical: String,
}

pub(super) fn offsets(source: &str, semantic: &Semantic<'_>) -> Vec<u32> {
    let mut positions = Vec::new();
    for node in semantic.nodes().iter() {
        let AstKind::ObjectPattern(pattern) = node.kind() else {
            continue;
        };
        let Some(property) = pattern.properties.last() else {
            continue;
        };
        if pattern.rest.is_some() {
            continue;
        }
        let start = property.span.end;
        if let Some(suffix) = source.get(start as usize..pattern.span.end as usize)
            && let Some(space) = suffix.strip_prefix(',').and_then(|s| s.strip_suffix('}'))
            && space.bytes().all(|b| b.is_ascii_whitespace())
        {
            positions.push(start);
        }
    }
    positions.sort_unstable();
    positions
}

fn erase(source: &str, positions: &[u32]) -> Option<String> {
    let mut text = String::with_capacity(source.len());
    let mut cursor = 0;
    for &position in positions {
        let end = position as usize;
        text.push_str(source.get(cursor..end)?);
        cursor = end + 1;
    }
    text.push_str(source.get(cursor..)?);
    Some(text)
}

fn without_binding_commas(source: &str, semantic: &Semantic<'_>) -> Option<String> {
    let positions = offsets(source, semantic);
    if positions.is_empty() {
        return None;
    }
    erase(source, &positions)
}

#[doc = "# Errors\nRejects invalid or over-budget strict ESM inputs when checking object binding punctuation."]
pub fn binding_identity(sources: [&str; 2]) -> Result<Option<BindingIdentity>, String> {
    let [left, right] = sources;
    if left == right
        || !left
            .bytes()
            .filter(|&b| b != b',')
            .eq(right.bytes().filter(|&b| b != b','))
    {
        return Ok(None);
    }
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(a, sa), (b, sb)]| {
            if !a.content_eq(b) {
                return Ok(None);
            }
            let comma_bytes = [offsets(left, sa), offsets(right, sb)];
            if let Some(canonical) = erase(left, &comma_bytes[0])
                && erase(right, &comma_bytes[1]).as_ref() == Some(&canonical)
            {
                return Ok(Some(BindingIdentity {
                    comma_bytes,
                    canonical,
                }));
            }
            Ok(None)
        },
    )
}

pub(super) fn with_binding_identity<T: Send>(
    sources: [&str; 2],
    locate: impl Fn([&str; 2], [&Semantic<'_>; 2]) -> Option<T> + Sync,
    record: impl FnOnce(&mut T, [Vec<u32>; 2]),
) -> Result<Option<T>, String> {
    let [original, candidate] = sources;
    let (direct, forms) = parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(_, a), (_, b)]| {
            if let Some(proof) = locate(sources, [a, b]) {
                return Ok((Some(proof), [None, None]));
            }
            Ok((
                None,
                [
                    without_binding_commas(original, a),
                    without_binding_commas(candidate, b),
                ],
            ))
        },
    )?;
    if direct.is_some() || forms.iter().all(Option::is_none) {
        return Ok(direct);
    }
    let normalized = [
        forms[0].as_deref().unwrap_or(original),
        forms[1].as_deref().unwrap_or(candidate),
    ];
    let Some(mut proof) = parse_bounded(
        normalized,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(_, a), (_, b)]| Ok(locate(normalized, [a, b])),
    )?
    else {
        return Ok(None);
    };
    let mut commas = <[Vec<u32>; 2]>::default();
    for (side, form) in forms.iter().enumerate() {
        if let Some(text) = form {
            let Some(identity) = binding_identity([sources[side], text])? else {
                return Ok(None);
            };
            if identity.canonical != *text || !identity.comma_bytes[1].is_empty() {
                return Ok(None);
            }
            let [positions, _] = identity.comma_bytes;
            commas[side] = positions;
        }
    }
    record(&mut proof, commas);
    Ok(Some(proof))
}
