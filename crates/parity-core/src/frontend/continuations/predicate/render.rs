mod component;
mod view;

use super::{
    AsyncLibrary, Continuation, KeyProbe, dynamic, modules, parse_bounded, project, range,
};
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, BindingPattern, Declaration, Expression, Function, ObjectExpression,
        ObjectMethodKind, ObjectPropertyKind, Program, PropertyKey, Statement,
        VariableDeclarationKind, VariableDeclarator,
    },
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{GetSpan, SourceType};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Bytes = [u32; 2];

#[derive(Serialize)]
pub struct RenderPath {
    output: Output,
    owner: component::Owner,
    view: view::View,
}

impl RenderPath {
    #[must_use]
    pub fn includes_element(&self, flag: bool) -> bool {
        flag == self.view.when
    }
}

#[derive(Serialize)]
struct Output {
    flag: String,
    field: Bytes,
    record: String,
    returned: Bytes,
}

fn stable(scope: &Scoping, b: &BindingIdentifier<'_>) -> Option<u32> {
    let id = b.symbol_id.get()?;
    (scope.symbol_redeclarations(id).is_empty()
        && !scope
            .get_resolved_references(id)
            .any(oxc_semantic::Reference::is_write))
    .then(|| scope.symbol_span(id).start)
}

fn record_slot(semantic: &Semantic<'_>, binding: &BindingIdentifier<'_>) -> Option<u32> {
    let scope = semantic.scoping();
    let slot = stable(scope, binding)?;
    let nodes = semantic.nodes();
    for reference in scope.get_resolved_references(binding.symbol_id.get()?) {
        let id = reference.node_id();
        let span = nodes.kind(id).span();
        if nodes.ancestor_kinds(id).any(|node| match node {
            AstKind::AssignmentExpression(e) => e.left.span().contains_inclusive(span),
            AstKind::ForOfStatement(e) => e.left.span().contains_inclusive(span),
            AstKind::ForInStatement(e) => e.left.span().contains_inclusive(span),
            AstKind::UpdateExpression(_) => true,
            AstKind::UnaryExpression(e) => e.operator.as_str() == "delete",
            _ => false,
        }) {
            return None;
        }
    }
    Some(slot)
}

fn read(scope: &Scoping, e: &Expression<'_>) -> Option<u32> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    Some(scope.symbol_span(symbol).start)
}

fn imported<'a>(semantic: &'a Semantic<'a>, e: &Expression<'_>) -> Option<(&'a str, &'a str)> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let symbol = semantic
        .scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()?;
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
    stable(semantic.scoping(), &spec.local)?;
    Some((
        import.source.value.as_str()?,
        modules::identifier(&spec.imported).ok()?,
    ))
}

fn name<'a>(key: &'a PropertyKey<'a>) -> Option<&'a str> {
    let text = match key {
        PropertyKey::StaticIdentifier(id) => id.name.as_str(),
        PropertyKey::StaticStringLiteral(s) => s.value.as_str()?,
        _ => return None,
    };
    (!text.is_empty() && text.len() <= 256 && text != "__proto__").then_some(text)
}

fn fields<'a>(obj: &'a ObjectExpression<'a>) -> Option<BTreeMap<&'a str, &'a Expression<'a>>> {
    let mut seen = BTreeSet::new();
    let mut map = BTreeMap::new();
    for property in &obj.properties {
        let key = match property {
            ObjectPropertyKind::ObjectProperty(p) => {
                let key = name(&p.key)?;
                map.insert(key, &p.value);
                key
            }
            ObjectPropertyKind::MethodProperty(m) if m.kind == ObjectMethodKind::Method => {
                name(&m.key)?
            }
            _ => return None,
        };
        if !seen.insert(key) {
            return None;
        }
    }
    Some(map)
}

fn binding<'a>(pattern: &'a BindingPattern<'a>, key: &str) -> Option<&'a BindingIdentifier<'a>> {
    let BindingPattern::ObjectPattern(obj) = pattern else {
        return None;
    };
    let mut found = None;
    for p in &obj.properties {
        if name(&p.key)? == key {
            let BindingPattern::BindingIdentifier(id) = &p.value else {
                return None;
            };
            if found.replace(id.as_ref()).is_some() {
                return None;
            }
        }
    }
    found
}

fn constant<'a>(stmt: &'a Statement<'a>) -> Option<&'a VariableDeclarator<'a>> {
    let Statement::VariableDeclaration(d) = stmt else {
        return None;
    };
    let [local] = d.declarations.as_slice() else {
        return None;
    };
    (d.kind == VariableDeclarationKind::Const).then_some(local)
}

fn exported<'a>(program: &'a Program<'a>) -> impl Iterator<Item = &'a Function<'a>> {
    program.body.iter().filter_map(|s| {
        let Statement::ExportDeclaration(d) = s else {
            return None;
        };
        let Declaration::FunctionDeclaration(f) = &d.declaration else {
            return None;
        };
        (!f.generator && f.id.is_some()).then_some(f.as_ref())
    })
}

fn output(body: &[Statement<'_>], semantic: &Semantic<'_>, call: Bytes) -> Option<Output> {
    let (Statement::ReturnStatement(ret), prefix) = body.split_last()? else {
        return None;
    };
    let Expression::ObjectExpression(result) = ret.argument.as_ref()?.without_parentheses() else {
        return None;
    };
    let returned = fields(result)?;
    for stmt in prefix {
        let Some(local) = constant(stmt) else {
            continue;
        };
        let (BindingPattern::BindingIdentifier(id), Some(Expression::ObjectExpression(obj))) =
            (&local.id, &local.init)
        else {
            continue;
        };
        if obj.span.start > call[0] || obj.span.end < call[1] {
            continue;
        }
        let (flag, expr) = fields(obj)?
            .into_iter()
            .find(|(_, v)| range(v.without_parentheses().span()) == call)?;
        let slot = record_slot(semantic, id)?;
        let mut refs = returned
            .iter()
            .filter(|(_, v)| read(semantic.scoping(), v) == Some(slot));
        let (record, reference) = refs.next()?;
        if refs.next().is_some() || *record == "then" {
            return None;
        }
        return Some(Output {
            flag: flag.into(),
            field: range(expr.span()),
            record: (*record).into(),
            returned: range(reference.span()),
        });
    }
    None
}

fn projection(
    program: &Program<'_>,
    semantic: &Semantic<'_>,
    producer: Bytes,
    call: Bytes,
) -> Option<Output> {
    let f = exported(program).find(|f| f.r#async && range(f.span) == producer)?;
    let body = &f.body.as_ref()?.statements;
    if let Some(value) = output(body, semantic, call) {
        return Some(value);
    }
    body.iter().find_map(|s| {
        let Statement::TryStatement(t) = s else {
            return None;
        };
        if t.finalizer.is_some() {
            return None;
        }
        output(&t.block.body, semantic, call)
    })
}

fn inspect<T: Send>(
    text: &str,
    check: impl for<'a> FnOnce(&'a Program<'a>, &'a Semantic<'a>) -> Option<T> + Send,
) -> Result<Option<T>, String> {
    parse_bounded(
        [text],
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(program, semantic)]| {
            Ok(if dynamic(semantic) {
                None
            } else {
                check(program, semantic)
            })
        },
    )
}

impl KeyProbe {
    #[doc = "# Errors\nRejects malformed or over-budget comparison modules."]
    pub fn render_path(
        &self,
        site: &Continuation,
        libraries: &[AsyncLibrary<'_>; 2],
    ) -> Result<Option<[RenderPath; 2]>, String> {
        let mut paths = Vec::with_capacity(2);
        for (index, lib) in libraries.iter().enumerate() {
            let Some(provider) = &site.producers[index] else {
                return Ok(None);
            };
            if provider != &self.origins[index] {
                return Ok(None);
            }
            let source = |path: &str| {
                lib.files
                    .get(path)
                    .and_then(|v| v.text)
                    .ok_or_else(|| "missing comparison module".to_owned())
            };
            let text = source(&provider.path)?;
            if crate::sha256(text.as_bytes()) != provider.sha256 {
                return Ok(None);
            }
            let Some(output) = inspect(text, |program, semantic| {
                projection(
                    program,
                    semantic,
                    provider.declaration,
                    self.sites[index].call,
                )
            })?
            else {
                return Ok(None);
            };
            let caller = source(&site.caller)?;
            if crate::sha256(caller.as_bytes()) != site.caller_sha256[index]
                || crate::sha256(source(&self.providers[index].path)?.as_bytes())
                    != self.providers[index].sha256
            {
                return Ok(None);
            }
            let Some(owner) = inspect(caller, |program, semantic| {
                component::link(program, semantic, site, index, &output, lib, caller)
            })?
            else {
                return Ok(None);
            };
            let view_text = source(&owner.target.path)?;
            let Some(view) = inspect(view_text, |program, semantic| {
                view::branch(program, semantic, &owner, &output, lib, view_text)
            })?
            else {
                return Ok(None);
            };
            paths.push(RenderPath {
                output,
                owner,
                view,
            });
        }
        let [before, after]: [RenderPath; 2] =
            paths.try_into().map_err(|_| "unpaired render path")?;
        if before.owner.name != after.owner.name
            || before.owner.target != after.owner.target
            || before.view.element != after.view.element
        {
            return Ok(None);
        }
        Ok(Some([before, after]))
    }
}
