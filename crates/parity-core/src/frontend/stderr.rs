use super::{continuations::range, emitted_jsx::inspect};
use oxc_ast::{
    AstKind,
    ast::{Expression, ExpressionStatement},
};
use oxc_semantic::Semantic;
use serde::Serialize;

#[derive(Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum Sink {
    Warn,
    Write,
}

#[derive(Serialize)]
pub struct StderrSite {
    sink: Sink,
    statement: [u32; 2],
    payload: [u32; 2],
    suffix: Vec<u16>,
    removed_comment: Option<[u32; 2]>,
}

fn global(sem: &Semantic<'_>, expr: &Expression<'_>, name: &str) -> bool {
    matches!(expr, Expression::Identifier(id) if id.name == name
        && id.reference_id.get().is_some_and(|r|sem.scoping().get_reference(r).symbol_id().is_none()))
}

fn site(sem: &Semantic<'_>, stmt: &ExpressionStatement<'_>, src: &str) -> Option<StderrSite> {
    let Expression::CallExpression(call) = &stmt.expression else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let arg = arg.as_expression()?;
    let (sink, payload, suffix) = match member.property.name.as_str() {
        "warn" if global(sem, &member.object, "console") => (Sink::Warn, arg, vec![]),
        "write" => {
            let Expression::StaticMemberExpression(stderr) = &member.object else {
                return None;
            };
            if stderr.property.name != "stderr" || !global(sem, &stderr.object, "process") {
                return None;
            }
            let Expression::TemplateLiteral(t) = arg else {
                return None;
            };
            let [body] = t.expressions.as_slice() else {
                return None;
            };
            let [a, b] = t.quasis.as_slice() else {
                return None;
            };
            if !a.value.raw.is_empty() || b.value.raw != r"\n" {
                return None;
            }
            (Sink::Write, body, vec![10])
        }
        _ => return None,
    };
    let Expression::CallExpression(json) = payload else {
        return None;
    };
    let Expression::StaticMemberExpression(method) = &json.callee else {
        return None;
    };
    let [record] = json.arguments.as_slice() else {
        return None;
    };
    if !global(sem, &method.object, "JSON")
        || method.property.name != "stringify"
        || json.optional
        || method.optional
        || !matches!(record.as_expression()?, Expression::ObjectExpression(_))
    {
        return None;
    }
    let text = json.span.source_text(src);
    let expected = match sink {
        Sink::Warn => format!("console.warn({text});"),
        Sink::Write => format!(r"process.stderr.write(`${{{text}}}\n`);"),
    };
    (stmt.span.source_text(src) == expected).then(|| StderrSite {
        sink,
        statement: range(stmt.span),
        payload: range(json.span),
        suffix,
        removed_comment: None,
    })
}

fn locate(src: &str) -> Result<Option<StderrSite>, String> {
    inspect(src, |p, sem| {
        let mut found = sem.nodes().iter().filter_map(|n| {
            let AstKind::ExpressionStatement(stmt) = n.kind() else {
                return None;
            };
            site(sem, stmt, src)
        });
        let mut hit = found.next()?;
        if found.next().is_some() || p.hashbang.is_some() {
            return None;
        }
        let before = src
            .get(..hit.statement[0] as usize)?
            .trim_end_matches([' ', '\t']);
        if let Some(line) = before.strip_suffix('\n')
            && let Some(c) = p
                .comments
                .iter()
                .find(|c| c.span.end as usize == line.len())
            && c.span.source_text(src).starts_with("//")
        {
            let prefix = line
                .get(..c.span.start as usize)?
                .trim_end_matches([' ', '\t']);
            if prefix.ends_with('\n') {
                hit.removed_comment = Some([
                    u32::try_from(prefix.len()).ok()?,
                    u32::try_from(before.len()).ok()?,
                ]);
            }
        }
        Some(hit)
    })
}

#[doc = "# Errors\nRejects malformed or oversized strict ESM while matching a single discarded stderr substitution."]
pub fn stderr_pair([a, b]: [&str; 2]) -> Result<Option<[StderrSite; 2]>, String> {
    let (Some(mut left), Some(mut right)) = (locate(a)?, locate(b)?) else {
        return Ok(None);
    };
    let slice = |[start, end]: [u32; 2]| start as usize..end as usize;
    if left.sink == right.sink
        || a[slice(left.payload)] != b[slice(right.payload)]
        || a[left.statement[1] as usize..] != b[right.statement[1] as usize..]
    {
        return Ok(None);
    }
    let prefix = &a[..left.statement[0] as usize];
    let other = &b[..right.statement[0] as usize];
    if prefix == other {
        left.removed_comment = None;
        right.removed_comment = None;
    } else {
        let (long, short, x, y) = if prefix.len() > other.len() {
            (prefix, other, &left, &mut right)
        } else {
            (other, prefix, &right, &mut left)
        };
        let Some([start, end]) = x.removed_comment else {
            return Ok(None);
        };
        if short
            .strip_prefix(&long[..start as usize])
            .is_none_or(|rest| rest != &long[end as usize..])
        {
            return Ok(None);
        }
        y.removed_comment = None;
    }
    Ok(Some([left, right]))
}
