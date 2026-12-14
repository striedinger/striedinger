mod completion;
use crate::promise::Plan;
mod effects;
pub(super) use effects::COMPLETION;
pub use effects::{PreservedOperation, Receiver};
mod guards;
mod helpers;
pub use helpers::{HelperCall, HelperLibrary};
pub(super) mod paths;
mod sites;
mod swaps;
use super::{
    Bindings, Component, Context, Declaration, ExportDefaultDeclarationKind, Expression, Function,
    JsxComparison, Scalar, Scoping, Statement, Tree, grammar,
};
use crate::frontend::parse_bounded;
use oxc_ast::ast::{BindingPattern, VariableDeclarationKind};
pub(super) use sites::Environment;
use std::collections::BTreeMap;
pub use swaps::StrictSwap;

#[derive(Clone, Copy, serde::Serialize)]
pub struct SiteBinding {
    pub kind: &'static str,
    pub start_byte: u32,
    pub end_byte: u32,
    pub initialized_by_byte: u32,
}

#[derive(serde::Serialize)]
pub struct PreservedTest {
    pub operand_sha256: String,
    pub operand_ranges: [[u32; 2]; 2],
    pub negations: [u8; 2],
}

#[derive(PartialEq, Eq, serde::Serialize)]
pub struct PropBinding {
    pub key: String,
    pub binding: String,
}

pub struct Replacement {
    pub object_input: Option<Vec<PropBinding>>,
    pub strict_swap: Option<StrictSwap>,
    pub linked_helpers: [Option<HelperCall>; 2],
    pub preserved_operation: Option<PreservedOperation>,
    pub preserved_test: Option<PreservedTest>,
    pub site_bindings: Option<[BTreeMap<String, SiteBinding>; 2]>,
    pub kind: &'static str,
    pub name: String,
    pub parameters: Vec<String>,
    pub comparison: Result<JsxComparison, String>,
}

fn string_check<'a, 'b>(expr: &'b Expression<'a>) -> Option<(&'b Expression<'a>, bool)> {
    let Expression::BinaryExpression(b) = expr else {
        return None;
    };
    let (Expression::UnaryExpression(test), Expression::StringLiteral(kind)) = (&b.left, &b.right)
    else {
        return None;
    };
    if test.operator.as_str() != "typeof"
        || kind.value.as_str() != Some("string")
        || !matches!(test.argument, Expression::Identifier(_))
    {
        return None;
    }
    match b.operator.as_str() {
        "===" => Some((&test.argument, false)),
        "!==" => Some((&test.argument, true)),
        _ => None,
    }
}

pub(super) fn string_test<'a, 'b>(
    expr: &'b Expression<'a>,
) -> Option<(&'b Expression<'a>, bool, bool)> {
    if let Some((value, negative)) = string_check(expr) {
        return Some((value, false, negative));
    }
    let Expression::LogicalExpression(and) = expr else {
        return None;
    };
    let (value, false) = string_check(&and.left)? else {
        return None;
    };
    let (Expression::Identifier(id), Expression::BinaryExpression(test)) = (value, &and.right)
    else {
        return None;
    };
    let (Expression::StaticMemberExpression(access), Expression::NumericLiteral(zero)) =
        (&test.left, &test.right)
    else {
        return None;
    };
    if and.operator.as_str() == "&&"
        && test.operator.as_str() == ">"
        && zero.value.to_bits() == 0
        && !access.optional
        && access.property.name == "length"
        && matches!(&access.object,Expression::Identifier(other) if other.name==id.name)
    {
        Some((value, true, false))
    } else {
        None
    }
}

fn returned<'a, 'b>(statement: &'b Statement<'a>) -> Result<&'b Expression<'a>, String> {
    let Statement::ReturnStatement(r) = statement else {
        return Err("expected direct return".into());
    };
    r.argument.as_ref().ok_or_else(|| "empty return".into())
}

impl Context<'_> {
    fn decision(&mut self, statements: &[Statement<'_>], depth: usize) -> Result<Scalar, String> {
        self.budget(depth)?;
        match statements {
            [Statement::IfStatement(branch), rest @ ..] if branch.alternate.is_none() => {
                Ok(Scalar::Choice(
                    Box::new(self.scalar(&branch.test, depth + 1)?),
                    Box::new(self.scalar(returned(&branch.consequent)?, depth + 1)?),
                    Box::new(self.decision(rest, depth + 1)?),
                ))
            }
            [only] => self.scalar(returned(only)?, depth + 1),
            _ => Err("expected pure decisions and a final return".into()),
        }
    }
}

fn object_input(f: &Function<'_>, scope: &Scoping) -> Option<Vec<PropBinding>> {
    use crate::frontend::emitted_jsx::{name, stable};
    let [param] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::ObjectPattern(obj) = &param.pattern else {
        return None;
    };
    if f.params.rest.is_some()
        || param.initializer.is_some()
        || !param.decorators.is_empty()
        || obj.rest.is_some()
        || !(1..=8).contains(&obj.properties.len())
    {
        return None;
    }
    let mut fields: Vec<PropBinding> = Vec::new();
    for field in &obj.properties {
        let BindingPattern::BindingIdentifier(id) = &field.value else {
            return None;
        };
        stable(scope, id)?;
        let key = name(&field.key)?;
        let binding = id.name.as_str();
        if binding.len() > 256
            || binding == "__proto__"
            || fields.iter().any(|f| f.key == key || f.binding == binding)
        {
            return None;
        }
        fields.push(PropBinding {
            key: key.to_owned(),
            binding: binding.to_owned(),
        });
    }
    Some(fields)
}

fn selector(
    f: &Function<'_>,
    scope: &Scoping,
    linked: bool,
    fields: Option<&[PropBinding]>,
) -> Result<(Component, Option<Plan>), String> {
    let body = f.body.as_ref().ok_or("missing function body")?;
    if (f.r#async && (linked || fields.is_some()))
        || f.generator
        || f.declare
        || f.this_param.is_some()
        || f.params.rest.is_some()
        || f.params.items.len() > 8
        || !body.directives.is_empty()
    {
        return Err("expected plain parameters and no directives, synchronous for linked helpers and patterns".into());
    }
    let mut ctx = Context {
        scope,
        imports: &BTreeMap::new(),
        bindings: Bindings::default(),
        props: BTreeMap::new(),
        root: None,
        nodes: 0,
        elements: 0,
        mode: super::Mode::Selector,
    };
    if let Some(fields) = fields {
        for field in fields {
            ctx.props
                .insert(field.binding.clone(), field.binding.clone());
        }
    } else {
        for param in &f.params.items {
            let BindingPattern::BindingIdentifier(id) = &param.pattern else {
                return Err("destructured input".into());
            };
            let name = id.name.to_string();
            if param.initializer.is_some()
                || !param.decorators.is_empty()
                || name.len() > 256
                || ctx.props.insert(name.clone(), name).is_some()
            {
                return Err("expected unique simple parameters".into());
            }
        }
    }
    if linked {
        let parameter = ctx.props.keys().next().ok_or("expected unary helper")?;
        ctx.bindings
            .values
            .insert(parameter.clone(), Scalar::Local(0));
        ctx.bindings.locals.push(Scalar::Undefined);
    }
    let mut statements = body.statements.as_slice();
    while let [Statement::VariableDeclaration(decl), rest @ ..] = statements {
        if decl.declare || decl.kind != VariableDeclarationKind::Const {
            return Err("expected initialized local constants".into());
        }
        for item in &decl.declarations {
            let BindingPattern::BindingIdentifier(id) = &item.id else {
                return Err("expected scalar local".into());
            };
            let name = id.name.to_string();
            if item.type_annotation.is_some()
                || name.len() > 256
                || ctx.props.contains_key(&name)
                || ctx.bindings.values.contains_key(&name)
            {
                return Err("unsupported or shadowed constant".into());
            }
            let value = ctx.scalar(item.init.as_ref().ok_or("missing initializer")?, 1)?;
            ctx.bindings
                .values
                .insert(name, Scalar::Local(ctx.bindings.locals.len()));
            ctx.bindings.locals.push(value);
        }
        statements = rest;
    }
    let (value, exit) = if f.r#async {
        let (value, exit) = completion::lower(&mut ctx, f, statements)?;
        (value, Some(exit))
    } else {
        (ctx.decision(statements, 0)?, None)
    };
    Ok((
        Component {
            cost: ctx.nodes,
            locals: ctx.bindings.locals,
            initial: vec![],
            events: vec![],
            start_byte: body.span.start,
            end_byte: body.span.end,
            tree: Tree::Leaf(value),
        },
        exit,
    ))
}

struct Body<'a> {
    object_input: Option<Vec<PropBinding>>,
    branch: Option<sites::Site<'a>>,
    sites: Vec<sites::Site<'a>>,
    name: String,
    parameters: Vec<String>,
    start: usize,
    end: usize,
    ir: Result<(Component, Option<Plan>), String>,
}

fn bodies<'a>(
    source: &str,
    program: &'a oxc_ast::ast::Program<'a>,
    semantic: &'a oxc_semantic::Semantic<'a>,
    runtime: bool,
    containers: &[&'a oxc_ast::ast::JSXExpressionContainer<'a>],
    calls: &mut helpers::Calls<'_, '_>,
) -> Result<Vec<Body<'a>>, String> {
    let runtime = runtime && !crate::frontend::continuations::dynamic(semantic);
    let mut bodies = Vec::new();
    let frames = (!containers.is_empty()).then(|| sites::Frames::index(program, semantic));
    for statement in &program.body {
        let f = match statement {
            Statement::FunctionDeclaration(f) => f,
            Statement::ExportDeclaration(export) => match &export.declaration {
                Declaration::FunctionDeclaration(f) => f,
                _ => continue,
            },
            Statement::ExportDefaultDeclaration(export) => match &export.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(f) => f,
                _ => continue,
            },
            _ => continue,
        };
        let (Some(id), Some(body)) = (&f.id, &f.body) else {
            continue;
        };
        let start = body.span.start as usize;
        let end = body.span.end as usize;
        if bodies.len() >= 128
            || id.name.len() > 256
            || source
                .get(start..end)
                .is_none_or(|text| !text.starts_with('{') || !text.ends_with('}'))
        {
            return Err("invalid or excessive function body ranges".into());
        }
        let parameters = f
            .params
            .items
            .iter()
            .filter_map(|p| match &p.pattern {
                BindingPattern::BindingIdentifier(name) => Some(name.name.to_string()),
                _ => None,
            })
            .collect();
        let sites = if let Some(frames) = &frames {
            sites::find(f, containers, semantic, frames, &program.comments, calls)
        } else if runtime {
            sites::emitted(f, semantic, &program.comments, calls)
        } else {
            vec![]
        };
        let object_input = object_input(f, semantic.scoping());
        bodies.push(Body {
            branch: sites::branch(f, semantic.scoping(), &program.comments, calls),
            sites,
            name: id.name.to_string(),
            parameters,
            start,
            end,
            ir: if program
                .comments
                .iter()
                .any(|c| c.span.start >= body.span.start && c.span.start < body.span.end)
            {
                Err("comments inside replacement bodies are unsupported".into())
            } else {
                selector(f, semantic.scoping(), false, object_input.as_deref())
                    .map_err(|e| e.replace("JSX", "selector"))
            },
            object_input,
        });
    }
    Ok(bodies)
}

#[doc = "# Errors\nRejects edits outside named function bodies, invalid source and unsupported file kinds."]
pub fn lower_changes(path: &str, sources: [&str; 2]) -> Result<Vec<Replacement>, String> {
    lower_changes_with_helpers(
        path,
        sources,
        &mut [HelperLibrary::default(), HelperLibrary::default()],
    )
}

#[doc = "# Errors\nRejects invalid sources and edits outside the supported substitution rules."]
pub fn lower_changes_with_helpers(
    path: &str,
    sources: [&str; 2],
    libraries: &mut [HelperLibrary<'_>; 2],
) -> Result<Vec<Replacement>, String> {
    if path.ends_with(".d.ts") || path.ends_with(".d.mts") {
        return Err("declaration file change".into());
    }
    let language = grammar(path)?;
    let swap = swaps::offset(sources);
    let runtime = language.is_javascript()
        && !language.is_jsx()
        && sources
            .iter()
            .all(|s| s.contains("react/jsx-runtime") && s.contains('?'));
    parse_bounded(
        sources,
        language,
        false,
        8192,
        language.is_jsx() || swap.is_some() || runtime,
        |modules| {
            if let Some(offset) = swap
                && let Some(edit) = swaps::compare(sources, modules.map(|(_, s)| s), offset)
            {
                return Ok(vec![edit]);
            }
            let containers = modules.map(|(_, semantic)| {
                if language.is_jsx() {
                    sites::index(semantic)
                } else {
                    vec![]
                }
            });
            if let Some(edits) = guards::compare(sources, &containers) {
                return Ok(edits);
            }
            let [left, right] = [0, 1].map(|i| {
                let mut calls = helpers::Calls::new(path, &mut libraries[i], modules[i].0);
                bodies(
                    sources[i],
                    modules[i].0,
                    modules[i].1,
                    runtime,
                    &containers[i],
                    &mut calls,
                )
            });
            pair_bodies(sources, left?, right?, runtime)
        },
    )
}

fn pair_bodies(
    sources: [&str; 2],
    left: Vec<Body<'_>>,
    right: Vec<Body<'_>>,
    runtime: bool,
) -> Result<Vec<Replacement>, String> {
    let error = "source differs outside paired function bodies";
    if left.len() != right.len() {
        return Err(error.into());
    }
    let mut changes = Vec::new();
    let [original, candidate] = sources;
    let (mut i, mut j) = (0, 0);
    for (a, b) in left.into_iter().zip(right) {
        if a.name != b.name
            || a.parameters != b.parameters
            || original[i..a.start] != candidate[j..b.start]
        {
            return Err(error.into());
        }
        i = a.end;
        j = b.end;
        if original[a.start..i] == candidate[b.start..j] {
            continue;
        }
        if (a.ir.is_err() || b.ir.is_err())
            && let (Some(x), Some(y)) = (a.branch, b.branch)
            && let Some(edit) =
                sites::pair_branch(&a.name, [(a.start, i), (b.start, j)], sources, [x, y])
        {
            changes.push(edit);
            continue;
        }
        if (!a.sites.is_empty() || !b.sites.is_empty()) && (a.ir.is_err() || b.ir.is_err()) {
            let edits = sites::pair(
                &a.name,
                [(a.start, i), (b.start, j)],
                sources,
                [a.sites, b.sites],
            );
            if !runtime || edits.is_ok() {
                changes.extend(edits?);
                continue;
            }
        }
        let input = if a.ir.is_ok() && b.ir.is_ok() {
            if a.object_input != b.object_input {
                return Err(error.into());
            }
            a.object_input
        } else {
            None
        };
        let mut kind = if input.is_some() {
            "object_function"
        } else {
            "function"
        };
        let comparison = match (a.ir, b.ir) {
            (Ok((x, None)), Ok((y, None))) => JsxComparison::encode([x, y], true),
            (Ok((x, Some(left))), Ok((y, Some(right)))) => {
                kind = if left.has_calls() || right.has_calls() {
                    "promise_function"
                } else {
                    "async_function"
                };
                JsxComparison::encode_async([x, y], [left, right])
            }
            (Ok(_), Ok(_)) => return Err("function kind changed".into()),
            (Err(reason), _) => Err(format!("original: {reason}")),
            (_, Err(reason)) => Err(format!("candidate: {reason}")),
        };
        changes.push(Replacement {
            linked_helpers: [None, None],
            kind,
            parameters: input.as_ref().map_or(a.parameters, |fields| {
                fields.iter().map(|f| f.binding.clone()).collect()
            }),
            object_input: input,
            strict_swap: None,
            site_bindings: None,
            preserved_test: None,
            preserved_operation: None,
            name: a.name,

            comparison,
        });
    }
    if original[i..] != candidate[j..] || changes.is_empty() {
        return Err(error.into());
    }
    Ok(changes)
}
