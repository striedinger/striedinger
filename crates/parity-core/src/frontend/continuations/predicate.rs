mod render;
use super::{
    AsyncLibrary, Continuation, dynamic, modules, parse_bounded, producer::parameter, project,
    range,
};
use crate::frontend::probes::samples::Samples;
use oxc_ast::{
    AstKind,
    ast::{Argument, CallExpression, Declaration, Expression, Function, Program, Statement},
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{ContentEq, SourceType};
pub use render::RenderPath;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct KeyProbe {
    #[serde(skip)]
    origins: [super::AsyncDeclaration; 2],
    sites: [Site; 2],
    providers: [Provider; 2],
    pub inputs: Vec<String>,
}

#[derive(Serialize)]
struct Site {
    call: [u32; 2],
    reference: [u32; 2],
    forwarded: bool,
    import: [u32; 2],
    request: String,
    export: String,
}

#[derive(Serialize)]
struct Provider {
    path: String,
    sha256: String,
    declaration: [u32; 2],
    pattern: [u32; 2],
    text: String,
    flags: String,
}

fn unary_return<'a>(function: &'a Function<'a>) -> Option<&'a CallExpression<'a>> {
    let body = function.body.as_ref()?;
    if function.r#async
        || function.generator
        || function.params.items.len() != 1
        || function.params.rest.is_some()
        || !body.directives.is_empty()
    {
        return None;
    }
    let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
        return None;
    };
    let Expression::CallExpression(call) = ret.argument.as_ref()? else {
        return None;
    };
    (!call.optional && call.arguments.len() == 1).then_some(call)
}

fn on_parameter<'a>(function: &'a Function<'a>, scope: &Scoping) -> Option<&'a Expression<'a>> {
    let call = unary_return(function)?;
    let arg = call.arguments[0].as_expression()?;
    (parameter(function, scope, arg) == Some(0)).then_some(&call.callee)
}

fn site<'a>(
    call: &'a CallExpression<'a>,
    semantic: &Semantic<'a>,
) -> Option<(Site, &'a Expression<'a>)> {
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return None;
    };
    let Expression::CallExpression(keys) = &m.object else {
        return None;
    };
    let Expression::StaticMemberExpression(get) = &keys.callee else {
        return None;
    };
    let Expression::Identifier(object) = &get.object else {
        return None;
    };
    let scope = semantic.scoping();
    if call.optional
        || m.optional
        || m.property.name != "some"
        || keys.optional
        || get.optional
        || get.property.name != "keys"
        || object.name != "Object"
        || scope
            .get_reference(object.reference_id.get()?)
            .symbol_id()
            .is_some()
        || keys.arguments.len() != 1
    {
        return None;
    }
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let (target, forwarded) = if let Argument::FunctionExpression(f) = arg {
        (on_parameter(f, scope)?, true)
    } else {
        (arg.as_expression()?, false)
    };
    let Expression::Identifier(id) = target else {
        return None;
    };
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    if !scope.symbol_redeclarations(symbol).is_empty()
        || scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
    {
        return None;
    }
    let node = semantic.symbol_declaration(symbol);
    let AstKind::ImportSpecifier(spec) = node.kind() else {
        return None;
    };
    let AstKind::ImportDeclaration(import) = semantic.nodes().parent_kind(node.id()) else {
        return None;
    };
    if spec.local.symbol_id.get() != Some(symbol)
        || import.phase.is_some()
        || import.with_clause.is_some()
    {
        return None;
    }
    let export = modules::identifier(&spec.imported).ok()?;
    if export.len() > 256 {
        return None;
    }
    Some((
        Site {
            call: range(call.span),
            reference: range(id.span),
            forwarded,
            import: range(spec.span),
            request: import.source.value.as_str()?.to_owned(),
            export: export.to_owned(),
        },
        keys.arguments[0].as_expression()?,
    ))
}

fn locate<'a>(semantic: &Semantic<'a>, producer: [u32; 2]) -> Option<(Site, &'a Expression<'a>)> {
    if dynamic(semantic) {
        return None;
    }
    let mut found = None;
    for node in semantic.nodes().iter() {
        let AstKind::CallExpression(call) = node.kind() else {
            continue;
        };
        if call.span.start < producer[0] || call.span.end > producer[1] {
            continue;
        }
        if let Some(item) = site(call, semantic) {
            let Some(AstKind::Function(owner)) =
                semantic.nodes().ancestor_kinds(node.id()).find(|n| {
                    matches!(
                        n,
                        AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
                    )
                })
            else {
                continue;
            };
            if range(owner.span) == producer && found.replace(item).is_some() {
                return None;
            }
        }
    }
    found
}

fn provider(
    program: &Program<'_>,
    semantic: &Semantic<'_>,
    name: &str,
    path: String,
    source: &str,
) -> Option<(Provider, Samples)> {
    if dynamic(semantic) {
        return None;
    }
    let scope = semantic.scoping();
    for stmt in &program.body {
        let Statement::ExportDeclaration(d) = stmt else {
            continue;
        };
        let Declaration::FunctionDeclaration(f) = &d.declaration else {
            continue;
        };
        let Some(id) = &f.id else { continue };
        if id.name != name {
            continue;
        }
        let symbol = id.symbol_id.get()?;
        if !scope.symbol_redeclarations(symbol).is_empty()
            || scope
                .get_resolved_references(symbol)
                .any(oxc_semantic::Reference::is_write)
        {
            return None;
        }
        let Expression::StaticMemberExpression(member) = on_parameter(f, scope)? else {
            return None;
        };
        if member.optional || member.property.name != "test" {
            return None;
        }
        let Expression::RegExpLiteral(regex) = &member.object else {
            return None;
        };
        let text = regex.regex.pattern.text.as_str();
        let raw = regex.raw?;
        let (_, flags) = raw.rsplit_once('/')?;
        if text.len() > 128 || !text.is_ascii() || !flags.bytes().all(|b| b"imsu".contains(&b)) {
            return None;
        }
        let mut samples = Samples::default();
        samples.add(
            text,
            flags.contains('i'),
            regex.regex.pattern.pattern.as_deref()?,
        );
        return Some((
            Provider {
                path,
                sha256: crate::sha256(source.as_bytes()),
                declaration: range(f.span),
                pattern: range(regex.span),
                text: text.to_owned(),
                flags: flags.to_owned(),
            },
            samples,
        ));
    }
    None
}

impl Continuation {
    #[doc = "# Errors\nRejects malformed or over-budget strict ECMAScript modules."]
    pub fn key_probe(&self, libraries: &[AsyncLibrary<'_>; 2]) -> Result<Option<KeyProbe>, String> {
        let Some([(left, a), (right, b)]) = self.changed_producers() else {
            return Ok(None);
        };
        let [before, after] = libraries;
        let (Some(x), Some(y)) = (
            before.files.get(left).and_then(|f| f.text),
            after.files.get(right).and_then(|f| f.text),
        ) else {
            return Ok(None);
        };
        let [Some(old), Some(new)] = &self.producers else {
            return Ok(None);
        };
        if !x.contains(".some(")
            || !y.contains(".some(")
            || crate::sha256(x.as_bytes()) != old.sha256
            || crate::sha256(y.as_bytes()) != new.sha256
        {
            return Ok(None);
        }
        let Some(sites) = parse_bounded(
            [x, y],
            SourceType::mjs(),
            false,
            8192,
            true,
            |[(_, first), (_, second)]| {
                let (Some((original, arg)), Some((candidate, other))) =
                    (locate(first, a), locate(second, b))
                else {
                    return Ok(None);
                };
                Ok(
                    (arg.content_eq(other) && original.export == candidate.export)
                        .then_some([original, candidate]),
                )
            },
        )?
        else {
            return Ok(None);
        };
        let [Some(path), Some(other)] = [(before, left, &sites[0]), (after, right, &sites[1])].map(
            |(library, caller, use_site)| {
                project::resolve(
                    &library.files,
                    &BTreeMap::new(),
                    caller,
                    &use_site.request,
                    false,
                )
                .ok()
            },
        ) else {
            return Ok(None);
        };
        if path != other || path == left || path == right {
            return Ok(None);
        }
        let (Some(old_text), Some(new_text)) = (
            before.files.get(&path).and_then(|f| f.text),
            after.files.get(&other).and_then(|f| f.text),
        ) else {
            return Ok(None);
        };
        if old_text == new_text {
            return Ok(None);
        }
        parse_bounded(
            [old_text, new_text],
            SourceType::mjs(),
            false,
            8192,
            true,
            |[(p, s), (q, t)]| {
                let (Some((original, first)), Some((candidate, second))) = (
                    provider(p, s, &sites[0].export, path, old_text),
                    provider(q, t, &sites[1].export, other, new_text),
                ) else {
                    return Ok(None);
                };
                if original.text == candidate.text && original.flags == candidate.flags {
                    return Ok(None);
                }
                Ok(Some(KeyProbe {
                    origins: [old.clone(), new.clone()],
                    sites,
                    providers: [original, candidate],
                    inputs: first.finish(second),
                }))
            },
        )
    }
}
