pub(super) mod records;
use super::{
    continuations::{dynamic, range},
    emitted_jsx::{constant, fields, name, read, stable},
    modules, parse_bounded,
};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Declaration, Expression, Function, ObjectPattern, Program, Statement},
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct DataProps {
    pub(super) export: String,
    #[serde(flatten)]
    pub(super) pattern: Binding,
}

#[derive(Clone, Serialize)]
pub(super) struct Binding {
    parameter_side: usize,
    pub(super) declarations: [[u32; 2]; 2],
    patterns: [[u32; 2]; 2],
    input: [u32; 2],
    initializer: [u32; 2],
    pub(super) properties: Vec<String>,
    pub(super) defaults: usize,
    rest: bool,
}

fn immutable(scope: &Scoping, binding: &BindingPattern<'_>) -> Option<()> {
    let BindingPattern::BindingIdentifier(id) = binding else {
        return None;
    };
    stable(scope, id)?;
    Some(())
}

fn pattern(scope: &Scoping, obj: &ObjectPattern<'_>) -> Option<(Vec<String>, usize)> {
    if !(1..=64).contains(&obj.properties.len()) {
        return None;
    }
    let mut keys = Vec::with_capacity(obj.properties.len());
    let mut defaults = 0;
    for p in &obj.properties {
        if !p.shorthand {
            return None;
        }
        keys.push(name(&p.key)?.to_owned());
        if let BindingPattern::AssignmentPattern(a) = &p.value {
            if !matches!(
                a.right,
                Expression::StringLiteral(_)
                    | Expression::BooleanLiteral(_)
                    | Expression::NumericLiteral(_)
                    | Expression::NullLiteral(_)
            ) {
                return None;
            }
            immutable(scope, &a.left)?;
            defaults += 1;
        } else {
            immutable(scope, &p.value)?;
        }
    }
    if let Some(rest) = &obj.rest {
        immutable(scope, &rest.argument)?;
    }
    Some((keys, defaults))
}

fn parameter<'a>(f: &'a Function<'a>) -> Option<&'a BindingPattern<'a>> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    (!f.generator
        && !f.r#async
        && f.params.rest.is_none()
        && p.initializer.is_none()
        && f.body.as_ref()?.directives.is_empty())
    .then_some(&p.pattern)
}

fn compare(
    sources: [&str; 2],
    scopes: [&Scoping; 2],
    functions: [&Function<'_>; 2],
    side: usize,
) -> Option<Binding> {
    let [a, b] = [side, 1 - side];
    let [left, right] = [functions[a], functions[b]];
    let BindingPattern::ObjectPattern(formal) = parameter(left)? else {
        return None;
    };
    let BindingPattern::BindingIdentifier(input) = parameter(right)? else {
        return None;
    };
    let (body, changed) = (left.body.as_ref()?, right.body.as_ref()?);
    let (first, tail) = changed.statements.split_first()?;
    let local = constant(first)?;
    let BindingPattern::ObjectPattern(obj) = &local.id else {
        return None;
    };
    let init = local.init.as_ref()?;
    if !matches!(init, Expression::Identifier(_))
        || read(scopes[b], init)? != stable(scopes[b], input)?
        || scopes[b]
            .get_resolved_references(input.symbol_id.get()?)
            .count()
            != 1
        || !formal.content_eq(obj)
        || body.statements.len() != tail.len()
        || !body
            .statements
            .iter()
            .zip(tail)
            .all(|(a, b)| a.content_eq(b))
    {
        return None;
    }
    let (properties, defaults) = pattern(scopes[a], formal)?;
    pattern(scopes[b], obj)?;
    let (s, t) = (sources[a], sources[b]);
    if s.get(..formal.span.start as usize)? != t.get(..input.span.start as usize)?
        || formal.span.source_text(s) != obj.span.source_text(t)
        || s.get(formal.span.end as usize..=body.span.start as usize)?
            != t.get(input.span.end as usize..=changed.span.start as usize)?
        || !t
            .get(changed.span.start as usize + 1..first.span().start as usize)?
            .trim_ascii()
            .is_empty()
        || s.get(body.span.start as usize + 1..)?.trim_ascii_start()
            != t.get(first.span().end as usize..)?.trim_ascii_start()
    {
        return None;
    }
    let mut patterns = [range(formal.span); 2];
    patterns[b] = range(obj.span);
    Some(Binding {
        parameter_side: side,
        declarations: functions.map(|f| range(f.span)),
        patterns,
        input: range(input.span),
        initializer: range(first.span()),
        properties,
        defaults,
        rest: formal.rest.is_some(),
    })
}

#[derive(Serialize)]
struct Site {
    call: [u32; 2],
    argument: [u32; 2],
    keys: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    producer: Option<records::Producer>,
}

#[derive(Serialize)]
pub struct ClosedBinding {
    helper: String,
    #[serde(flatten)]
    binding: Binding,
    sites: [Vec<Site>; 2],
}

pub enum BindingChange {
    Export(DataProps),
    Private(ClosedBinding),
}

fn calls(
    program: &Program<'_>,
    sem: &Semantic<'_>,
    imports: &records::Imports<'_>,
    f: &Function<'_>,
    binding: &Binding,
) -> Option<Vec<Site>> {
    let name = f.id.as_ref()?;
    let scope = sem.scoping();
    stable(scope, name)?;
    let mut sites = Vec::new();
    let mut local = records::Local::default();
    for reference in scope.get_resolved_references(name.symbol_id.get()?) {
        let nodes = sem.nodes();
        let AstKind::CallExpression(call) = nodes.parent_kind(reference.node_id()) else {
            return None;
        };
        if sites.len() == 64
            || call.optional
            || call.callee.span() != nodes.kind(reference.node_id()).span()
            || f.span.contains_inclusive(call.span)
        {
            return None;
        }
        let [argument] = call.arguments.as_slice() else {
            return None;
        };
        let argument = argument.as_expression()?;
        let (keys, producer) = local.argument(argument, program, sem, imports)?;
        if !binding
            .properties
            .iter()
            .all(|k| keys.binary_search(k).is_ok())
            || (!binding.rest && binding.properties.len() != keys.len())
        {
            return None;
        }
        sites.push(Site {
            call: range(call.span),
            argument: range(argument.span()),
            keys,
            producer,
        });
    }
    sites.sort_unstable_by_key(|s| s.call);
    (!sites.is_empty()).then_some(sites)
}

fn declared<'a>(
    stmt: &'a Statement<'a>,
    program: &Program<'_>,
) -> Option<(&'a Function<'a>, bool)> {
    match stmt {
        Statement::ExportDeclaration(d) => {
            let Declaration::FunctionDeclaration(f) = &d.declaration else {
                return None;
            };
            Some((f, true))
        }
        Statement::FunctionDeclaration(f) => {
            let name = f.id.as_ref()?.name.as_str();
            let mut exported = false;
            for item in &program.body {
                if let Statement::ExportNamedDeclaration(d) = item {
                    for spec in &d.specifiers {
                        if modules::identifier(&spec.local).ok()? == name {
                            if modules::identifier(&spec.exported).ok()? != name {
                                return None;
                            }
                            exported = true;
                        }
                    }
                }
            }
            Some((f, exported))
        }
        _ => None,
    }
}

fn locate<'a>(
    sources: [&str; 2],
    imports: &records::Imports<'_>,
    [(a, sa), (b, sb)]: [(&'a Program<'a>, &'a Semantic<'a>); 2],
) -> Option<BindingChange> {
    if a.body.len() != b.body.len() || dynamic(sa) || dynamic(sb) {
        return None;
    }
    let mut edits = a.body.iter().zip(&b.body).filter(|(x, y)| !x.content_eq(y));
    let (left, right) = edits.next()?;
    if edits.next().is_some() {
        return None;
    }
    let (f, public) = declared(left, a)?;
    let (g, other) = declared(right, b)?;
    if public != other {
        return None;
    }
    let scopes = [sa.scoping(), sb.scoping()];
    let binding = (0..2).find_map(|side| compare(sources, scopes, [f, g], side))?;
    let helper = f.id.as_ref()?.name.to_string();
    if public {
        return Some(BindingChange::Export(DataProps {
            export: helper,
            pattern: binding,
        }));
    }
    let sites = [
        calls(a, sa, imports, f, &binding)?,
        calls(b, sb, imports, g, &binding)?,
    ];
    Some(BindingChange::Private(ClosedBinding {
        helper,
        binding,
        sites,
    }))
}

#[doc = "# Errors
Rejects malformed or over-budget strict modules. Exported patterns require an external data props contract."]
pub fn binding_change(sources: [&str; 2]) -> Result<Option<BindingChange>, String> {
    linked_binding(sources, &records::Imports::new())
}

pub(super) fn linked_binding(
    sources: [&str; 2],
    imports: &records::Imports<'_>,
) -> Result<Option<BindingChange>, String> {
    if sources[0] == sources[1]
        || !sources.iter().any(|s| s.contains("const {"))
        || !sources.iter().any(|s| s.contains("({"))
    {
        return Ok(None);
    }
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        Ok(locate(sources, imports, modules))
    })
}

#[doc = "# Errors
Rejects malformed or over-budget strict modules. A match requires plain data props at every invocation."]
pub fn data_props(sources: [&str; 2]) -> Result<Option<DataProps>, String> {
    Ok(match binding_change(sources)? {
        Some(BindingChange::Export(proof)) => Some(proof),
        _ => None,
    })
}
