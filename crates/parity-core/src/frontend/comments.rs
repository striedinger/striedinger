use super::parse_bounded;
use oxc_ast::ast::Program;
use oxc_span::{ContentEq, SourceType};

pub struct CommentIdentity {
    pub removed_lines: [Vec<[u32; 2]>; 2],
    pub canonical: String,
}

fn erase(source: &str, program: &Program<'_>) -> Option<(String, Vec<[u32; 2]>)> {
    let mut result = String::with_capacity(source.len());
    let mut ranges = Vec::new();
    let mut cursor = 0;
    for comment in &program.comments {
        let span = comment.span;
        let before = source
            .get(..span.start as usize)?
            .trim_end_matches([' ', '\t']);
        if !before.is_empty() && !before.ends_with('\n') {
            continue;
        }
        let after = source
            .get(span.end as usize..)?
            .trim_start_matches([' ', '\t']);
        let Some(rest) = after.strip_prefix('\n') else {
            continue;
        };
        let raw = source.get(span.start as usize..span.end as usize)?;
        if !(raw.starts_with("//") || (raw.starts_with("/*") && raw.ends_with("*/"))) {
            return None;
        }
        result.push_str(source.get(cursor..before.len())?);
        cursor = source.len() - rest.len();
        ranges.push([
            u32::try_from(before.len()).ok()?,
            u32::try_from(cursor).ok()?,
        ]);
    }
    result.push_str(source.get(cursor..)?);
    Some((result, ranges))
}

#[doc = "# Errors\nRejects invalid or over-budget strict ESM inputs when checking standalone comments."]
pub fn comment_identity(sources: [&str; 2]) -> Result<Option<CommentIdentity>, String> {
    let [left, right] = sources;
    if left == right || !sources.iter().any(|s| s.contains("//") || s.contains("/*")) {
        return Ok(None);
    }
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        false,
        |[(a, _), (b, _)]| {
            if a.hashbang.is_some() || b.hashbang.is_some() || !a.content_eq(b) {
                return Ok(None);
            }
            let (Some((canonical, x)), Some((other, y))) = (erase(left, a), erase(right, b)) else {
                return Ok(None);
            };
            Ok((canonical == other).then_some(CommentIdentity {
                removed_lines: [x, y],
                canonical,
            }))
        },
    )
}
