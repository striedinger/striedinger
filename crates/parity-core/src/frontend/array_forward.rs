use super::{
    continuations::{dynamic, range},
    emitted_jsx::{exported, imported, inspect, read, stable},
    parse_bounded,
    project::{self, ProjectFile},
};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Expression, ImportDeclarationSpecifier, Program, Statement,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, SourceType, Span};
use serde::Serialize;
use std::collections::BTreeMap;

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Bytes = [u32; 2];

#[derive(Serialize)]
pub struct ArrayForward {
    helper_side: usize,
    provider: String,
    provider_sha256: String,
    declaration: Bytes,
    specifier: String,
    export: String,
    local: String,
    import: Bytes,
    sites: Vec<Site>,
}

#[derive(Serialize)]
struct Site {
    direct_call: Bytes,
    helper_call: Bytes,
    direct_parameter: Bytes,
    helper_parameter: Bytes,
    argument: String,
}

fn global_method(semantic: &Semantic<'_>, call: &CallExpression<'_>) -> bool {
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return false;
    };
    let Expression::Identifier(id) = &m.object else {
        return false;
    };
    !call.optional
        && !m.optional
        && id.name == "Array"
        && m.property.name == "isArray"
        && id
            .reference_id
            .get()
            .is_some_and(|r| semantic.scoping().get_reference(r).symbol_id().is_none())
}

fn provider(text: &str, name: &str) -> Option<Bytes> {
    inspect(text, |program, sem| {
        if !program.directives.is_empty() || program.body.len() != 1 {
            return None;
        }
        let f = exported(program).next()?;
        let id = f.id.as_ref()?;
        let [param] = f.params.items.as_slice() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(p) = &param.pattern else {
            return None;
        };
        let body = f.body.as_ref()?;
        let [Statement::ReturnStatement(r)] = body.statements.as_slice() else {
            return None;
        };
        let Expression::CallExpression(call) = r.argument.as_ref()? else {
            return None;
        };
        let [arg] = call.arguments.as_slice() else {
            return None;
        };
        let Expression::Identifier(_) = arg.as_expression()? else {
            return None;
        };
        (id.name == name
            && !f.r#async
            && f.params.rest.is_none()
            && param.initializer.is_none()
            && body.directives.is_empty()
            && global_method(sem, call)
            && read(sem.scoping(), arg.as_expression()?)? == stable(sem.scoping(), p)?)
        .then(|| range(f.span))
    })
    .ok()?
}

struct Use<'a> {
    call: Span,
    callee: Span,
    param: Span,
    arg: &'a str,
}

fn site<'a>(sem: &'a Semantic<'a>, call: &'a CallExpression<'a>) -> Option<Use<'a>> {
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let Expression::Identifier(id) = arg.as_expression()? else {
        return None;
    };
    if call.optional || id.name.len() > 256 {
        return None;
    }
    let owner = sem
        .nodes()
        .ancestor_kinds(call.node_id.get())
        .find(|node| {
            matches!(
                node,
                AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
            )
        })?;
    let AstKind::Function(f) = owner else {
        return None;
    };
    if !f.body.as_ref()?.span.contains_inclusive(call.span) {
        return None;
    }
    let bound = read(sem.scoping(), arg.as_expression()?)?;
    let binding = f
        .params
        .items
        .iter()
        .flat_map(|p| p.pattern.get_binding_identifiers())
        .find(|b| b.span.start == bound)?;
    stable(sem.scoping(), binding)?;
    Some(Use {
        call: call.span,
        callee: call.callee.span(),
        param: binding.span,
        arg: id.name.as_str(),
    })
}

fn uses<'a>(sem: &'a Semantic<'a>, link: Option<(&str, &str, &str)>) -> Option<Vec<Use<'a>>> {
    let mut result = vec![];
    for node in sem.nodes().iter() {
        let call = if let Some((local, specifier, name)) = link {
            let AstKind::IdentifierReference(id) = node.kind() else {
                continue;
            };
            if id.name != local {
                continue;
            }
            let AstKind::CallExpression(call) = sem.nodes().parent_kind(node.id()) else {
                return None;
            };
            if call.callee.span() != id.span || imported(sem, &call.callee)? != (specifier, name) {
                return None;
            }
            call
        } else {
            let AstKind::CallExpression(call) = node.kind() else {
                continue;
            };
            if !global_method(sem, call) {
                continue;
            }
            call
        };
        if result.len() >= 32 {
            return None;
        }
        result.push(site(sem, call)?);
    }
    result.sort_unstable_by_key(|u| u.call.start);
    Some(result)
}

fn pair(
    direct: &Semantic<'_>,
    helper: &Semantic<'_>,
    import: Span,
    link: (&str, &str, &str),
) -> Option<Vec<Site>> {
    let (a, b) = (direct.source_text(), helper.source_text());
    let end = import.end as usize;
    let prefix = import.start as usize;
    if b.as_bytes().get(end) != Some(&b'\n')
        || a.get(..prefix)? != b.get(..prefix)?
        || !b.get(..prefix)?.ends_with(['\n', '\r']) && prefix != 0
    {
        return None;
    }
    let original = uses(direct, None)?;
    let forwarded = uses(helper, Some(link))?;
    if original.is_empty() || original.len() != forwarded.len() {
        return None;
    }
    let (mut i, mut j) = (prefix, end + 1);
    let mut sites = vec![];
    for (x, y) in original.into_iter().zip(forwarded) {
        if a.get(i..x.callee.start as usize)? != b.get(j..y.callee.start as usize)?
            || x.callee.source_text(a) != "Array.isArray"
            || x.arg != y.arg
        {
            return None;
        }
        sites.push(Site {
            direct_call: range(x.call),
            helper_call: range(y.call),
            direct_parameter: range(x.param),
            helper_parameter: range(y.param),
            argument: x.arg.into(),
        });
        i = x.callee.end as usize;
        j = y.callee.end as usize;
    }
    (a.get(i..)? == b.get(j..)?).then_some(sites)
}

fn compare<'a>(
    path: &str,
    files: [&Files<'_>; 2],
    modules: [(&'a Program<'a>, &'a Semantic<'a>); 2],
) -> Option<ArrayForward> {
    let side = usize::from(modules[1].0.body.len() > modules[0].0.body.len());
    let (program, helper) = modules[side];
    let (before, direct) = modules[1 - side];
    if before.body.len() + 1 != program.body.len() || dynamic(direct) || dynamic(helper) {
        return None;
    }
    let index = before.body.iter().zip(&program.body).position(|(a, b)| {
        a.span().source_text(direct.source_text()) != b.span().source_text(helper.source_text())
    })?;
    if !before.body[..index]
        .iter()
        .all(|s| matches!(s, Statement::ImportDeclaration(_)))
        || before.body[index].span().start != program.body[index].span().start
    {
        return None;
    }
    let Statement::ImportDeclaration(import) = &program.body[index] else {
        return None;
    };
    let [ImportDeclarationSpecifier::ImportSpecifier(binding)] =
        import.specifiers.as_ref()?.as_slice()
    else {
        return None;
    };
    let local = binding.local.name.as_str();
    let name = super::modules::identifier(&binding.imported).ok()?;
    let specifier = import.source.value.as_str()?;
    if local.len() > 256
        || name.len() > 256
        || specifier.len() > 1024
        || local == "Array"
        || direct
            .nodes()
            .iter()
            .any(|n| matches!(n.kind(),AstKind::IdentifierReference(id) if id.name==local))
    {
        return None;
    }
    let target = project::resolve(files[side], &BTreeMap::new(), path, specifier, false).ok()?;
    let text = files[side].get(&target)?.text?;
    let declaration = provider(text, name)?;
    let sites = pair(direct, helper, import.span, (local, specifier, name))?;
    Some(ArrayForward {
        helper_side: side,
        provider: target,
        provider_sha256: crate::sha256(text.as_bytes()),
        declaration,
        specifier: specifier.into(),
        export: name.into(),
        local: local.into(),
        import: range(import.span),
        sites,
    })
}

#[doc = "# Errors\nRejects invalid or oversized caller modules. Unresolved imports and unsafe substitutions supply no evidence."]
pub fn array_forward(path: &str, files: [&Files<'_>; 2]) -> Result<Option<ArrayForward>, String> {
    let [Some(a), Some(b)] = files.map(|tree| tree.get(path)?.text) else {
        return Ok(None);
    };
    parse_bounded([a, b], SourceType::mjs(), false, 8192, true, |modules| {
        Ok(compare(path, files, modules))
    })
}
