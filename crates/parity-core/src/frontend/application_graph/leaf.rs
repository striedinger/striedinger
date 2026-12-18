use super::{Evidence, Files, Index, parse_bounded, range};
use crate::frontend::continuations::wrapper;
use crate::frontend::emitted_jsx::stable;
use oxc_ast::{
    AstKind,
    ast::{Declaration, Function, ImportDeclarationSpecifier, Program, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub(super) struct Extraction {
    pub(super) module: String,
    name: String,
    continuation: bool,
    declaration: [u32; 2],
    imported: [u32; 2],
    exported: [u32; 2],
}

pub(super) fn owners(trees: &[Index; 2]) -> BTreeMap<&str, usize> {
    let mut counts = BTreeMap::new();
    for item in trees[1].values().flat_map(|m| &m.requests) {
        if let Some(path) = &item.target
            && !trees[0].contains_key(path)
        {
            *counts.entry(path.as_str()).or_default() += 1;
        }
    }
    counts
}

fn isolated(sem: &Semantic<'_>, f: &Function<'_>) -> Option<()> {
    if f.generator {
        return None;
    }
    let id = f.id.as_ref()?;
    stable(sem.scoping(), id)?;
    let symbol = id.symbol_id.get()?;
    for r in sem.scoping().get_resolved_references(symbol) {
        let AstKind::CallExpression(call) = sem.nodes().parent_kind(r.node_id()) else {
            return None;
        };
        if call.optional || call.callee.span() != sem.nodes().kind(r.node_id()).span() {
            return None;
        }
    }
    for node in sem.nodes().iter() {
        if !f.span.contains_inclusive(node.kind().span()) {
            continue;
        }
        match node.kind() {
            AstKind::ImportExpression(_)
            | AstKind::ImportMeta(_)
            | AstKind::TaggedTemplateExpression(_) => return None,
            AstKind::IdentifierReference(id) => {
                let r = sem.scoping().get_reference(id.reference_id.get()?);
                if let Some(binding) = r.symbol_id()
                    && !f
                        .span
                        .contains_inclusive(sem.scoping().symbol_span(binding))
                {
                    return None;
                }
            }
            _ => (),
        }
    }
    Some(())
}

fn body<'a>(p: &'a Program<'a>, omit: usize) -> impl Iterator<Item = &'a Statement<'a>> {
    p.body
        .iter()
        .enumerate()
        .filter_map(move |(i, s)| (i != omit).then_some(s))
}

fn moved<'a>(
    module: &str,
    specifier: &str,
    [(left, sem), (right, after), (leaf, exported)]: [(&'a Program<'a>, &'a Semantic<'a>); 3],
) -> Option<Extraction> {
    if left.body.len() != right.body.len()
        || !leaf.directives.is_empty()
        || !left.directives.content_eq(&right.directives)
        || !left.directives.iter().zip(&right.directives).all(|(a, b)| {
            a.span.source_text(sem.source_text()) == b.span.source_text(after.source_text())
        })
        || [left, right, leaf].iter().any(|p| p.hashbang.is_some())
    {
        return None;
    }
    let [Statement::ExportDeclaration(export)] = leaf.body.as_slice() else {
        return None;
    };
    let Declaration::FunctionDeclaration(target) = &export.declaration else {
        return None;
    };
    let name = target.id.as_ref()?.name.as_str();
    let (original, f) = left.body.iter().enumerate().find_map(|(i, s)| match s {
        Statement::FunctionDeclaration(f) if f.id.as_ref()?.name == name => Some((i, f)),
        _ => None,
    })?;
    isolated(sem, f)?;
    for statement in &left.body {
        if let Statement::ExportNamedDeclaration(d) = statement {
            for spec in &d.specifiers {
                if crate::frontend::modules::identifier(&spec.local).ok()? == name {
                    return None;
                }
            }
        }
    }
    let continuation =
        wrapper::recognize(f, true).is_some() && wrapper::recognize(target, true).is_some();
    if !continuation
        && (!target.content_eq(f)
            || target.span.source_text(exported.source_text())
                != f.span.source_text(sem.source_text()))
    {
        return None;
    }
    let (index, decl) = right.body.iter().enumerate().find_map(|(i, s)| match s {
        Statement::ImportDeclaration(d) if d.source.value.as_str() == Some(specifier) => {
            Some((i, d))
        }
        _ => None,
    })?;
    let [ImportDeclarationSpecifier::ImportSpecifier(binding)] =
        decl.specifiers.as_ref()?.as_slice()
    else {
        return None;
    };
    if binding.local.name != name
        || binding.imported.identifier_name()? != name
        || decl.phase.is_some()
        || decl.with_clause.is_some()
    {
        return None;
    }
    stable(after.scoping(), &binding.local)?;
    if !body(left, original).zip(body(right, index)).all(|(a, b)| {
        a.content_eq(b)
            && a.span().source_text(sem.source_text()) == b.span().source_text(after.source_text())
    }) {
        return None;
    }
    Some(Extraction {
        module: module.to_owned(),
        continuation,
        name: name.to_owned(),
        declaration: range(f.span),
        imported: range(decl.span),
        exported: range(target.span),
    })
}

pub(super) fn check(
    path: &str,
    sources: [&str; 2],
    private: &BTreeMap<&str, usize>,
    trees: &[Index; 2],
    candidate: &Files<'_>,
) -> Option<Extraction> {
    let before = &trees[0][path].requests;
    let after = &trees[1][path].requests;
    if after.len() != before.len() + 1 {
        return None;
    }
    let i = after.iter().position(|r| {
        r.kind == "import" && r.target.as_deref().is_some_and(|p| private.contains_key(p))
    })?;
    if !before.iter().eq(after[..i].iter().chain(&after[i + 1..])) {
        return None;
    }
    let added = after[i].target.as_deref()?;
    if !trees[1][added].requests.is_empty() {
        return None;
    }
    let texts = [sources[0], sources[1], candidate[added].text?];
    parse_bounded(texts, SourceType::mjs(), true, 8192, true, |parsed| {
        Ok(moved(added, &after[i].specifier, parsed))
    })
    .ok()
    .flatten()
}

pub(super) fn close(modules: &mut BTreeMap<String, Evidence>, inbound: &BTreeMap<&str, usize>) {
    let mut groups = BTreeMap::<String, Vec<String>>::new();
    for (owner, evidence) in modules.iter() {
        let module = match evidence {
            Evidence::Extraction { leaf } => &leaf.module,
            Evidence::DiscardedReactions { plan } => &plan.helper,
            _ => continue,
        };
        groups
            .entry(module.clone())
            .or_default()
            .push(owner.clone());
    }
    for (path, owners) in groups {
        if inbound.get(path.as_str()) != Some(&owners.len()) {
            for owner in owners {
                modules.insert(
                    owner,
                    Evidence::Unsupported {
                        reason: "unaccounted_consumer",
                    },
                );
            }
        } else if let [owner] = owners.as_slice() {
            modules.insert(
                path,
                Evidence::Private {
                    owner: owner.clone(),
                },
            );
        } else {
            modules.insert(path, Evidence::Shared { owners });
        }
    }
}
