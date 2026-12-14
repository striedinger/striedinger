use super::{
    AstFunction, BindingPattern, Declaration, Expression, Statement, continuations::range,
    parse_bounded,
};
use oxc_ast::ast::Program;
use oxc_semantic::Semantic;
use oxc_span::SourceType;
use serde::Serialize;

#[derive(Serialize)]
pub struct AsyncExport {
    #[serde(skip)]
    pub name: String,
    #[serde(skip)]
    pub parameters: Vec<String>,
    pub async_side: usize,
    declarations: [[u32; 2]; 2],
    pub null_read: Option<NullRead>,
}

#[derive(Serialize, PartialEq, Eq)]
pub struct NullRead {
    receiver: String,
    property: String,
    parameter: Option<usize>,
}

fn first_read(f: &AstFunction<'_>, sem: &Semantic<'_>) -> Option<NullRead> {
    let [Statement::ReturnStatement(ret)] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    let mut expr = ret.argument.as_ref()?;
    if let Expression::CallExpression(call) = expr {
        if call.optional {
            return None;
        }
        expr = &call.callee;
    }
    while let Expression::StaticMemberExpression(member) = expr {
        if member.optional {
            return None;
        }
        expr = &member.object;
        if let Expression::Identifier(id) = expr {
            let symbol = sem
                .scoping()
                .get_reference(id.reference_id.get()?)
                .symbol_id();
            let parameter = if let Some(s) = symbol {
                Some(f.params.items.iter().position(|p| {
                    matches!(&p.pattern,
                    BindingPattern::BindingIdentifier(b) if b.symbol_id.get() == Some(s))
                })?)
            } else {
                if matches!(
                    id.name.as_str(),
                    "arguments" | "eval" | "undefined" | "NaN" | "Infinity" | "globalThis"
                ) {
                    return None;
                }
                None
            };
            return Some(NullRead {
                receiver: id.name.to_string(),
                property: member.property.name.to_string(),
                parameter,
            });
        }
    }
    None
}

fn declaration<'a>(program: &'a Program<'a>, at: usize) -> Option<&'a AstFunction<'a>> {
    let mut found = None;
    for stmt in &program.body {
        match stmt {
            Statement::FunctionDeclaration(_) => {}
            Statement::ExportDeclaration(export) => {
                let Declaration::FunctionDeclaration(f) = &export.declaration else {
                    return None;
                };
                if f.span.start as usize == at && !f.generator && f.body.is_some() {
                    found = Some(f.as_ref());
                }
            }
            _ => return None,
        }
    }
    found
}

fn paired(
    sources: [&str; 2],
    at: usize,
    side: usize,
    programs: [(&Program<'_>, &Semantic<'_>); 2],
) -> Option<AsyncExport> {
    let [a, b] = programs.map(|(p, _)| declaration(p, at));
    let pair = [a?, b?];
    let f = pair[side];
    let g = pair[1 - side];
    if !f.r#async
        || g.r#async
        || f.id.as_ref()?.name != g.id.as_ref()?.name
        || f.span.source_text(sources[side]).strip_prefix("async ")?
            != g.span.source_text(sources[1 - side])
        || f.params.rest.is_some()
        || f.params.items.len() > 16
    {
        return None;
    }
    let mut parameters = Vec::new();
    for p in &f.params.items {
        let BindingPattern::BindingIdentifier(binding) = &p.pattern else {
            return None;
        };
        if p.initializer.is_some() {
            return None;
        }
        parameters.push(binding.name.to_string());
    }
    let [left, right] = [0, 1].map(|i| first_read(pair[i], programs[i].1));
    Some(AsyncExport {
        name: f.id.as_ref()?.name.to_string(),
        parameters,
        async_side: side,
        declarations: pair.map(|fun| range(fun.span)),
        null_read: if left == right { left } else { None },
    })
}

#[doc = "# Errors\nRejects invalid or over-budget strict JavaScript modules."]
pub fn async_export(sources: [&str; 2]) -> Result<Option<AsyncExport>, String> {
    let side = usize::from(sources[1].len() > sources[0].len());
    let (long, short) = (sources[side], sources[1 - side]);
    if long.len().abs_diff(short.len()) != 6 {
        return Ok(None);
    }
    let at = long
        .bytes()
        .zip(short.bytes())
        .take_while(|(a, b)| a == b)
        .count();
    if !long.as_bytes()[at..].starts_with(b"async function")
        || long.as_bytes()[at + 6..] != short.as_bytes()[at..]
    {
        return Ok(None);
    }
    parse_bounded(sources, SourceType::mjs(), true, 8192, true, |programs| {
        Ok(paired(sources, at, side, programs))
    })
}
