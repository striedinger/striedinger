use super::emitted_jsx::{element, exported, fields, imported, inspect, name, read, stable};
use oxc_ast::ast::{BindingPattern, Expression, Function, Program, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Channel {
    Raw,
    Children,
}

#[derive(Serialize)]
pub struct ScriptSite {
    export: String,
    prop: String,
    channel: Channel,
    function: [u32; 2],
    payload: [u32; 2],
    replacement: Vec<u16>,
}

fn literal<'a>(value: &'a Expression<'a>) -> Option<&'a str> {
    let Expression::StringLiteral(text) = value.without_parentheses() else {
        return None;
    };
    text.value.as_str()
}

fn parameter(f: &Function<'_>, sem: &Semantic<'_>) -> Option<(String, u32)> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::ObjectPattern(obj) = &p.pattern else {
        return None;
    };
    let [entry] = obj.properties.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(binding) = &entry.value else {
        return None;
    };
    if f.params.rest.is_some() || p.initializer.is_some() || obj.rest.is_some() {
        return None;
    }
    Some((
        name(&entry.key)?.to_owned(),
        stable(sem.scoping(), binding)?,
    ))
}

fn method<'a>(
    expr: &'a Expression<'a>,
    key: &str,
    arity: usize,
) -> Option<(&'a Expression<'a>, &'a oxc_ast::ast::CallExpression<'a>)> {
    let Expression::CallExpression(call) = expr.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = call.callee.without_parentheses() else {
        return None;
    };
    if member.optional
        || call.optional
        || member.property.name != key
        || call.arguments.len() != arity
    {
        return None;
    }
    Some((member.object.without_parentheses(), call))
}

fn replacement(expr: &Expression<'_>, sem: &Semantic<'_>, slot: u32) -> Option<Vec<u16>> {
    let (receiver, call) = method(expr, "replaceAll", 2)?;
    let (Expression::Identifier(global), stringify) = method(receiver, "stringify", 1)? else {
        return None;
    };
    if global.name != "JSON"
        || sem
            .scoping()
            .get_reference(global.reference_id.get()?)
            .symbol_id()
            .is_some()
        || read(sem.scoping(), stringify.arguments[0].as_expression()?)? != slot
        || literal(call.arguments[0].as_expression()?)? != "<"
    {
        return None;
    }
    let replacement = literal(call.arguments[1].as_expression()?)?;
    (replacement == r"\u003c").then(|| replacement.encode_utf16().collect())
}

fn site<'a>(program: &'a Program<'a>, sem: &'a Semantic<'a>) -> Option<ScriptSite> {
    let [
        Statement::ImportDeclaration(import),
        Statement::ExportDeclaration(_),
    ] = program.body.as_slice()
    else {
        return None;
    };
    let f = exported(program).next()?;
    let body = f.body.as_ref()?;
    if program.hashbang.is_some()
        || !program.directives.is_empty()
        || !body.directives.is_empty()
        || import.specifiers.as_ref()?.len() != 1
        || f.r#async
    {
        return None;
    }
    let (prop, slot) = parameter(f, sem)?;
    let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
        return None;
    };
    let result = ret.argument.as_ref()?.without_parentheses();
    let Expression::CallExpression(call) = result else {
        return None;
    };
    let (tag, props) = element(sem, result)?;
    if call.arguments.len() != 2
        || imported(sem, &call.callee)? != ("react/jsx-runtime", "jsx")
        || literal(tag)? != "script"
        || props.len() != 2
        || literal(props.get("type")?)? != "application/ld+json"
    {
        return None;
    }
    let (channel, value) = if let Some(child) = props.get("children") {
        (Channel::Children, *child)
    } else {
        let Expression::ObjectExpression(obj) =
            props.get("dangerouslySetInnerHTML")?.without_parentheses()
        else {
            return None;
        };
        if obj.properties.len() != 1 {
            return None;
        }
        (Channel::Raw, *fields(obj)?.get("__html")?)
    };
    Some(ScriptSite {
        export: f.id.as_ref()?.name.to_string(),
        prop,
        channel,
        function: [f.span.start, f.span.end],
        payload: [value.span().start, value.span().end],
        replacement: replacement(value, sem, slot)?,
    })
}

#[doc = "# Errors\nRejects invalid or oversized strict emitted modules while matching paired JSON-LD renderers."]
pub fn script_pair(sources: [&str; 2]) -> Result<Option<[ScriptSite; 2]>, String> {
    let Some(a) = inspect(sources[0], site)? else {
        return Ok(None);
    };
    let Some(b) = inspect(sources[1], site)? else {
        return Ok(None);
    };
    Ok((a.export == b.export && a.prop == b.prop && a.channel != b.channel).then_some([a, b]))
}
