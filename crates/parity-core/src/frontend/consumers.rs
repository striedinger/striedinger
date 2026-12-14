mod branch;

use super::{
    ProjectFile,
    continuations::{dynamic, range},
    emitted_jsx::{constant, imported, read, stable},
    parse_bounded, project,
};
use oxc_ast::{
    AstKind,
    ast::{Argument, BindingPattern, CallExpression, Expression, Function, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, SourceType, Span};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Consumer {
    Equals {
        literal: String,
    },
    Conditional {
        guard: String,
    },
    Filter,
    Map,
    PushArgument,
    SwitchArgument {
        case: String,
        request: String,
        wrapper: String,
    },
    TaggedReturn {
        case: String,
        field: String,
        tag: String,
        present: String,
        empty: String,
        payload: String,
    },
}

#[derive(PartialEq, Eq, PartialOrd, Ord, Serialize)]
struct Context {
    owner: String,
    operand: String,
    operation: Consumer,
}

#[derive(Serialize)]
struct Site {
    binding: u32,
    reference: [u32; 2],
    expression: [u32; 2],
    forwarded: bool,
}

#[derive(Serialize)]
pub struct ConsumerPair {
    pub provider: String,
    pub export: String,
    context: Context,
    sites: [Site; 2],
}

impl ConsumerPair {
    #[must_use]
    pub fn operation(&self) -> &Consumer {
        &self.context.operation
    }
}

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Targets = BTreeMap<String, BTreeSet<String>>;
type Sites = BTreeMap<(String, String, Context), Option<Site>>;

fn bounded(text: &str) -> Option<String> {
    (text.len() <= 128).then(|| text.to_owned())
}

fn parameter<'a>(
    f: &'a Function<'a>,
    index: usize,
) -> Option<&'a oxc_ast::ast::BindingIdentifier<'a>> {
    let param = f.params.items.get(index)?;
    let BindingPattern::BindingIdentifier(id) = &param.pattern else {
        return None;
    };
    param.initializer.is_none().then_some(id)
}

fn forwarded<'a>(s: &Semantic<'_>, f: &'a Function<'a>) -> Option<&'a Expression<'a>> {
    let body = f.body.as_ref()?;
    let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
        return None;
    };
    let Expression::CallExpression(call) = ret.argument.as_ref()? else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    if f.generator
        || f.r#async
        || f.params.items.len() != 1
        || f.params.rest.is_some()
        || !body.directives.is_empty()
        || call.optional
    {
        return None;
    }
    let slot = stable(s.scoping(), parameter(f, 0)?)?;
    (read(s.scoping(), arg.as_expression()?)? == slot).then_some(&call.callee)
}

fn array<'a>(
    s: &Semantic<'_>,
    call: &'a CallExpression<'a>,
) -> Option<(&'a Expression<'a>, Consumer, bool)> {
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return None;
    };
    if member.optional || !matches!(member.object, Expression::Identifier(_)) {
        return None;
    }
    let op = match member.property.name.as_str() {
        "filter" => Consumer::Filter,
        "map" => Consumer::Map,
        _ => return None,
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    match arg {
        Argument::FunctionExpression(f) => Some((forwarded(s, f)?, op, true)),
        _ => Some((arg.as_expression()?, op, false)),
    }
}

fn push(s: &Semantic<'_>, call: &CallExpression<'_>) -> Option<Span> {
    let nodes = s.nodes();
    let AstKind::VariableDeclarator(local) = nodes.parent_kind(call.node_id.get()) else {
        return None;
    };
    let AstKind::VariableDeclaration(decl) = nodes.parent_kind(local.node_id.get()) else {
        return None;
    };
    let AstKind::BlockStatement(body) = nodes.parent_kind(decl.node_id.get()) else {
        return None;
    };
    let mut statements = body.body.iter().skip_while(|stmt| stmt.span() != decl.span);
    let entry = constant(statements.next()?)?;
    let BindingPattern::BindingIdentifier(id) = &entry.id else {
        return None;
    };
    if entry.init.as_ref()?.span() != call.span {
        return None;
    }
    let Statement::ExpressionStatement(next) = statements.next()? else {
        return None;
    };
    let Expression::CallExpression(append) = &next.expression else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &append.callee else {
        return None;
    };
    let [arg] = append.arguments.as_slice() else {
        return None;
    };
    if append.optional
        || member.optional
        || member.property.name != "push"
        || !matches!(member.object, Expression::Identifier(_))
        || read(s.scoping(), arg.as_expression()?)? != stable(s.scoping(), id)?
    {
        return None;
    }
    Some(Span::new(decl.span.start, next.span.end))
}

fn direct(
    s: &Semantic<'_>,
    call: &CallExpression<'_>,
    owner: &Function<'_>,
) -> Option<(Consumer, Span)> {
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let input = arg.as_expression()?;
    match s.nodes().parent_kind(call.node_id.get()) {
        AstKind::BinaryExpression(expr)
            if expr.left.span() == call.span && expr.operator.as_str() == "===" =>
        {
            let Expression::StringLiteral(value) = &expr.right else {
                return None;
            };
            Some((
                Consumer::Equals {
                    literal: bounded(value.value.as_str()?)?,
                },
                expr.span,
            ))
        }
        AstKind::ConditionalExpression(expr) if expr.consequent.span() == call.span => {
            if read(s.scoping(), input)? != read(s.scoping(), &expr.alternate)? {
                return None;
            }
            let condition = match &expr.test {
                Expression::StaticMemberExpression(m) => &m.object,
                e => e,
            };
            if read(s.scoping(), condition)? == read(s.scoping(), input)? {
                return None;
            }
            let guard = match &expr.test {
                Expression::Identifier(id) => bounded(id.name.as_str())?,
                Expression::StaticMemberExpression(m) if !m.optional => {
                    let Expression::Identifier(obj) = &m.object else {
                        return None;
                    };
                    bounded(&format!("{}.{}", obj.name, m.property.name))?
                }
                _ => return None,
            };
            Some((Consumer::Conditional { guard }, expr.span))
        }
        AstKind::VariableDeclarator(_) => branch::tagged(s, owner, call, input)
            .or_else(|| Some((Consumer::PushArgument, push(s, call)?))),
        _ => branch::switch_argument(s, owner, call, input),
    }
}

fn operand(s: &Semantic<'_>, call: &CallExpression<'_>) -> Option<String> {
    let input = if let Expression::StaticMemberExpression(method) = &call.callee {
        &method.object
    } else {
        call.arguments.first()?.as_expression()?
    };
    let (object, field) = match input.without_parentheses() {
        Expression::StaticMemberExpression(m) if !m.optional => {
            (&m.object, Some(m.property.name.as_str()))
        }
        Expression::Identifier(_) => (input, None),
        _ => return None,
    };
    let Expression::Identifier(id) = object.without_parentheses() else {
        return None;
    };
    let binding = s
        .scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()?;
    match s.symbol_declaration(binding).kind() {
        AstKind::ImportSpecifier(_)
        | AstKind::ImportDefaultSpecifier(_)
        | AstKind::ImportNamespaceSpecifier(_)
        | AstKind::Function(_) => return None,
        AstKind::VariableDeclarator(d)
            if matches!(
                d.init,
                Some(
                    Expression::StringLiteral(_)
                        | Expression::NumericLiteral(_)
                        | Expression::NullLiteral(_)
                        | Expression::BooleanLiteral(_)
                )
            ) =>
        {
            return None;
        }
        _ => {}
    }
    match field {
        None => bounded(id.name.as_str()),
        Some(name) => bounded(&format!("{}.{}", id.name, name)),
    }
}

fn identify<'a>(
    s: &'a Semantic<'a>,
    call: &'a CallExpression<'a>,
) -> Option<(&'a str, &'a str, Context, Site)> {
    if call.optional || call.arguments.len() != 1 {
        return None;
    }
    let AstKind::Function(owner) = s.nodes().ancestor_kinds(call.node_id.get()).find(|node| {
        matches!(
            node,
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
        )
    })?
    else {
        return None;
    };
    let name = bounded(owner.id.as_ref()?.name.as_str())?;
    let (target, operation, span, forwarded) =
        if let Some((target, operation, wrapped)) = array(s, call) {
            (target, operation, call.span, wrapped)
        } else {
            let (op, span) = direct(s, call, owner)?;
            (&call.callee, op, span, false)
        };
    let (request, export) = imported(s, target)?;
    let site = Site {
        binding: read(s.scoping(), target)?,
        reference: range(target.span()),
        expression: range(span),
        forwarded,
    };
    Some((
        request,
        export,
        Context {
            owner: name,
            operand: operand(s, call)?,
            operation,
        },
        site,
    ))
}

fn sites(
    s: &Semantic<'_>,
    files: &Files<'_>,
    path: &str,
    targets: &Targets,
) -> Result<Sites, String> {
    let mut sites = Sites::new();
    if dynamic(s) {
        return Ok(sites);
    }
    for node in s.nodes().iter() {
        let AstKind::CallExpression(call) = node.kind() else {
            continue;
        };
        let Some((request, export, context, site)) = identify(s, call) else {
            continue;
        };
        let Ok(key) = project::resolve(files, &BTreeMap::new(), path, request, false) else {
            continue;
        };
        if key == path
            || !targets
                .get(&key)
                .is_some_and(|names| names.contains(export))
        {
            continue;
        }
        sites
            .entry((key, export.to_owned(), context))
            .and_modify(|v| *v = None)
            .or_insert(Some(site));
        if sites.len() > 64 {
            return Err("consumer site budget exceeded".into());
        }
    }
    Ok(sites)
}

#[doc = "# Errors\nRejects missing, malformed or over-budget caller modules."]
pub fn string_consumers<'a>(
    path: &str,
    [left, right]: [&Files<'a>; 2],
    targets: &Targets,
) -> Result<Vec<ConsumerPair>, String> {
    let source = |tree: &Files<'a>| {
        tree.get(path)
            .and_then(|file| file.text)
            .ok_or_else(|| "missing consumer".to_string())
    };
    let sources = [source(left)?, source(right)?];
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(_, a), (_, b)]| {
            let mut candidates = sites(b, right, path, targets)?;
            let mut pairs = Vec::new();
            for ((provider, export, context), site) in sites(a, left, path, targets)? {
                let key = (provider, export, context);
                if let (Some(before), Some(Some(after))) = (site, candidates.remove(&key)) {
                    let (provider, export, context) = key;
                    pairs.push(ConsumerPair {
                        provider,
                        export,
                        context,
                        sites: [before, after],
                    });
                }
            }
            Ok(pairs)
        },
    )
}
