use super::{Expression, parse_bounded};
use oxc_ast::AstKind;
use oxc_semantic::Semantic;
use oxc_span::{SourceType, Span};

pub struct CallGroupIdentity {
    pub group_bytes: [Vec<[u32; 2]>; 2],
    pub canonical: String,
}

#[derive(PartialEq, Eq)]
enum Position {
    Argument(usize),
    ConstructorArgument(usize),
    Property,
    Consequent,
    Alternate,
}

struct Site {
    position: Position,
    call: Span,
    group: Option<[u32; 2]>,
}

fn site(expr: &Expression<'_>, position: Position) -> Option<Site> {
    let (expr, span) = match expr {
        Expression::ParenthesizedExpression(p) => (&p.expression, Some(p.span)),
        _ => (expr, None),
    };
    let Expression::CallExpression(call) = expr else {
        return None;
    };
    if call.optional || !matches!(&call.callee, Expression::Identifier(id) if id.name != "eval") {
        return None;
    }
    let group = match span {
        Some(s) if s.start + 1 == call.span.start && s.end == call.span.end + 1 => {
            Some([s.start, s.end - 1])
        }
        Some(_) => return None,
        None => None,
    };
    Some(Site {
        position,
        call: call.span,
        group,
    })
}

fn sites(semantic: &Semantic<'_>) -> Vec<Site> {
    let mut found = Vec::new();
    for node in semantic.nodes().iter() {
        match node.kind() {
            AstKind::CallExpression(c) => {
                for (i, arg) in c.arguments.iter().enumerate() {
                    found.extend(
                        arg.as_expression()
                            .and_then(|e| site(e, Position::Argument(i))),
                    );
                }
            }
            AstKind::NewExpression(c) => {
                for (i, arg) in c.arguments.iter().enumerate() {
                    found.extend(
                        arg.as_expression()
                            .and_then(|e| site(e, Position::ConstructorArgument(i))),
                    );
                }
            }
            AstKind::ObjectProperty(p) if !p.shorthand => {
                found.extend(site(&p.value, Position::Property));
            }
            AstKind::ConditionalExpression(c) => {
                found.extend(site(&c.consequent, Position::Consequent));
                found.extend(site(&c.alternate, Position::Alternate));
            }
            _ => (),
        }
    }
    found.sort_unstable_by_key(|s| s.call.start);
    found
}

fn erase(source: &str, groups: &[[u32; 2]], sites: &[Site]) -> Option<(String, Vec<[usize; 2]>)> {
    let mut offsets = Vec::with_capacity(groups.len() * 2);
    for &[open, close] in groups {
        if source.as_bytes().get(open as usize) != Some(&b'(')
            || source.as_bytes().get(close as usize) != Some(&b')')
        {
            return None;
        }
        offsets.extend([open, close]);
    }
    offsets.sort_unstable();
    let mut cursor = 0;
    let mut canonical = String::with_capacity(source.len());
    for &offset in &offsets {
        canonical.push_str(source.get(cursor..offset as usize)?);
        cursor = offset as usize + 1;
    }
    canonical.push_str(source.get(cursor..)?);
    let mapped = sites
        .iter()
        .map(|s| {
            [s.call.start, s.call.end]
                .map(|byte| byte as usize - offsets.partition_point(|&p| p < byte))
        })
        .collect();
    Some((canonical, mapped))
}

fn compare(sources: [&str; 2], [a, b]: [Vec<Site>; 2]) -> Option<CallGroupIdentity> {
    if a.len() != b.len() {
        return None;
    }
    let mut groups = [vec![], vec![]];
    for (x, y) in a.iter().zip(&b) {
        if x.position != y.position {
            return None;
        }
        match (x.group, y.group) {
            (Some(g), None) => groups[0].push(g),
            (None, Some(g)) => groups[1].push(g),
            _ => (),
        }
    }
    if groups.iter().all(Vec::is_empty) {
        return None;
    }
    let (canonical, spans) = erase(sources[0], &groups[0], &a)?;
    let (right, other) = erase(sources[1], &groups[1], &b)?;
    (canonical == right && spans == other).then_some(CallGroupIdentity {
        canonical,
        group_bytes: groups,
    })
}

#[doc = "# Errors\nRejects invalid or over-budget strict ESM inputs when pairing grouped calls."]
pub fn call_group_identity(sources: [&str; 2]) -> Result<Option<CallGroupIdentity>, String> {
    let [left, right] = sources;
    let keep = |b: &u8| !matches!(b, b'(' | b')');
    if left == right || !left.bytes().filter(keep).eq(right.bytes().filter(keep)) {
        return Ok(None);
    }
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        Ok(compare(sources, modules.map(|(_, s)| sites(s))))
    })
}
