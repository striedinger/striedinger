use super::{Expression, bindings, parse_bounded};
use oxc_ast::AstKind;
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Kind {
    ObjectComma,
    ArrayComma,
    MemberBreak,
    PropertyComment,
}

#[derive(Serialize)]
pub struct LayoutEdit {
    kind: Kind,
    span: [u32; 2],
}

pub struct LayoutIdentity {
    pub model: &'static str,
    pub canonical: String,
    pub edits: [Vec<LayoutEdit>; 2],
}

fn edit(source: &str, node: AstKind<'_>) -> Option<LayoutEdit> {
    match node {
        AstKind::ArrayPattern(pattern)
            if pattern.rest.is_none() && pattern.elements.iter().all(Option::is_some) =>
        {
            let start = pattern.elements.last()?.as_ref()?.span().end;
            let suffix = source.get(start as usize..pattern.span.end as usize)?;
            let space = suffix.strip_prefix(',')?.strip_suffix(']')?;
            space
                .bytes()
                .all(|b| b.is_ascii_whitespace())
                .then_some(LayoutEdit {
                    kind: Kind::ArrayComma,
                    span: [start, start + 1],
                })
        }
        AstKind::StaticMemberExpression(member) if !member.optional => {
            let Expression::Identifier(receiver) = &member.object else {
                return None;
            };
            let start = receiver.span.end;
            let end = member.property.span.start.checked_sub(1)?;
            let gap = source.get(start as usize..member.property.span.start as usize)?;
            let indent = gap.strip_suffix('.')?.strip_prefix('\n')?;
            indent
                .bytes()
                .all(|b| matches!(b, b' ' | b'\t'))
                .then_some(LayoutEdit {
                    kind: Kind::MemberBreak,
                    span: [start, end],
                })
        }
        _ => None,
    }
}

fn edits(source: &str, sem: &Semantic<'_>) -> Vec<LayoutEdit> {
    let mut result: Vec<_> = sem
        .nodes()
        .iter()
        .filter_map(|n| edit(source, n.kind()))
        .collect();
    result.extend(
        bindings::offsets(source, sem)
            .into_iter()
            .map(|start| LayoutEdit {
                kind: Kind::ObjectComma,
                span: [start, start + 1],
            }),
    );
    result.sort_unstable_by_key(|e| e.span[0]);
    result
}

fn erase(source: &str, edits: &[LayoutEdit]) -> Option<String> {
    let mut text = String::with_capacity(source.len());
    let mut cursor = 0;
    for e in edits {
        text.push_str(source.get(cursor..e.span[0] as usize)?);
        cursor = e.span[1] as usize;
    }
    text.push_str(source.get(cursor..)?);
    Some(text)
}

fn property_gap(source: &str, start: u32, end: u32) -> Option<LayoutEdit> {
    let gap = source.get(start as usize..end as usize)?;
    let line = gap
        .strip_prefix(", \n")?
        .trim_start_matches([' ', '\t'])
        .strip_prefix("//")?;
    let (comment, indent) = line.split_once('\n')?;
    if comment.contains(['\r', '\u{2028}', '\u{2029}'])
        || !indent.trim_matches([' ', '\t']).is_empty()
    {
        return None;
    }
    Some(LayoutEdit {
        kind: Kind::PropertyComment,
        span: [start + 2, end],
    })
}

fn property_comments(src: &str, sem: &Semantic<'_>) -> Vec<LayoutEdit> {
    let mut gaps = Vec::new();
    for node in sem.nodes().iter() {
        if let AstKind::ObjectExpression(obj) = node.kind() {
            for fields in obj.properties.windows(2) {
                let start = fields[0].span().end;
                let end = fields[1].span().start;
                gaps.extend(property_gap(src, start, end));
            }
        }
    }
    gaps.sort_unstable_by_key(|e| e.span[0]);
    gaps
}

fn significant(source: &str) -> impl Iterator<Item = u8> + '_ {
    source
        .bytes()
        .filter(|b| !matches!(b, b',' | b'\n' | b' ' | b'\t'))
}

#[doc = "# Errors\nRejects invalid or oversized strict modules when checking array binding commas and line breaks before member access."]
pub fn layout_identity(sources: [&str; 2]) -> Result<Option<LayoutIdentity>, String> {
    let [a, b] = sources;
    let comments = sources
        .iter()
        .any(|s| s.contains(", \n") && s.contains("//"));
    if a == b || (!comments && !significant(a).eq(significant(b))) {
        return Ok(None);
    }
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(left, sa), (right, sb)]| {
            if !left.content_eq(right) {
                return Ok(None);
            }
            if comments && left.hashbang.is_none() && right.hashbang.is_none() {
                let changes = [property_comments(a, sa), property_comments(b, sb)];
                if changes.iter().any(|edits| !edits.is_empty())
                    && let Some(canonical) = erase(a, &changes[0])
                    && erase(b, &changes[1]).as_ref() == Some(&canonical)
                {
                    return Ok(Some(LayoutIdentity {
                        model: "esm-property-comment-v1",
                        canonical,
                        edits: changes,
                    }));
                }
            }
            let changes = [edits(a, sa), edits(b, sb)];
            if changes
                .iter()
                .flatten()
                .all(|e| matches!(e.kind, Kind::ObjectComma))
            {
                return Ok(None);
            }
            Ok(erase(a, &changes[0])
                .filter(|canonical| erase(b, &changes[1]).as_ref() == Some(canonical))
                .map(|canonical| LayoutIdentity {
                    model: "esm-layout-v1",
                    canonical,
                    edits: changes,
                }))
        },
    )
}
