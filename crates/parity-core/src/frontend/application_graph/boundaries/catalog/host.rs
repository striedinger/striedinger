use super::{BTreeMap, Graph, Receipt, clean};
use crate::frontend::parse_module;
use oxc_allocator::Allocator;
use oxc_ast::{AstKind, ast::Expression};
use oxc_semantic::SemanticBuilder;
use oxc_span::SourceType;

pub(super) fn builtin(spec: &str) -> bool {
    include_str!("node.txt")
        .split_ascii_whitespace()
        .any(|s| s == spec)
}

pub(super) fn metadata(
    source: &str,
    mut resolve: impl FnMut(&str) -> Option<String>,
) -> Option<Receipt> {
    let allocator = Allocator::default();
    let parsed = parse_module(&allocator, source, SourceType::mjs());
    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
        return None;
    }
    let built = SemanticBuilder::new_compiler()
        .with_build_nodes(true)
        .build(&parsed.program);
    if !built.diagnostics.is_empty() {
        return None;
    }
    let nodes = built.semantic.nodes();
    let mut proof = Receipt::new("node_metadata", "import.meta");
    for node in nodes.iter() {
        let AstKind::ImportMeta(meta) = node.kind() else {
            continue;
        };
        let AstKind::StaticMemberExpression(member) = nodes.parent_kind(node.id()) else {
            return None;
        };
        if member.optional {
            return None;
        }
        let parent = nodes.parent_kind(member.node_id.get());
        match member.property.name.as_str() {
            "filename" if matches!(parent, AstKind::BinaryExpression(_)) => {
                proof.bindings.insert("filename".into(), "node".into());
            }
            "resolve" => {
                let AstKind::CallExpression(c) = parent else {
                    return None;
                };
                if c.optional
                    || c.arguments.len() != 1
                    || !matches!(&c.callee,Expression::StaticMemberExpression(m) if m.span==member.span)
                {
                    return None;
                }
                let Expression::StringLiteral(text) = c.arguments[0].as_expression()? else {
                    return None;
                };
                let spec = text.value.as_str()?;
                let target = resolve(spec)?;
                proof.bindings.insert(format!("resolve:{spec}"), target);
            }
            "url" => {
                if super::super::super::urls::literal(&built.semantic, meta).is_some() {
                    continue;
                }
                let AstKind::NewExpression(c) = parent else {
                    return None;
                };
                let Expression::Identifier(id) = &c.callee else {
                    return None;
                };
                let [first, last] = c.arguments.as_slice() else {
                    return None;
                };
                let Expression::TemplateLiteral(t) = first.as_expression()? else {
                    return None;
                };
                if id.name != "URL"
                    || built
                        .semantic
                        .scoping()
                        .get_reference(id.reference_id.get()?)
                        .symbol_id()
                        .is_some()
                    || !matches!(last.as_expression()?,Expression::StaticMemberExpression(m) if m.span==member.span)
                    || t.expressions.len() != 1
                    || t.quasis.len() != 2
                    || t.quasis[1].value.raw != "/"
                    || !matches!(t.expressions[0], Expression::Identifier(_))
                {
                    return None;
                }
                let prefix = t.quasis[0].value.raw.as_str();
                if !prefix.ends_with('/')
                    || !prefix.starts_with("../")
                    || !clean(prefix.strip_prefix("../")?.strip_suffix('/')?)
                {
                    return None;
                }
                proof.bindings.insert("url".into(), "node".into());
            }
            _ => return None,
        }
    }
    (!proof.bindings.is_empty()).then_some(proof)
}

pub(super) fn root_param(
    sources: &BTreeMap<String, crate::ModuleSource<'_>>,
) -> Option<(String, String)> {
    if sources
        .keys()
        .any(|p| p.starts_with("src/app/") || p.starts_with("app/") && p.ends_with("/layout.mjs"))
    {
        return None;
    }
    let layouts = sources
        .keys()
        .filter(|p| p.starts_with("app/") && p.ends_with("/layout.js"))
        .collect::<Vec<_>>();
    let path = layouts.iter().find(|p| p.matches('/').count() == 2)?;
    let dir = path.strip_suffix("/layout.js")?;
    if !layouts
        .iter()
        .all(|p| p.strip_prefix(dir).is_some_and(|s| s.starts_with('/')))
    {
        return None;
    }
    let key = dir.strip_prefix("app/[")?.strip_suffix(']')?;
    if key.is_empty() || !key.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_') {
        return None;
    }
    let alloc = Allocator::default();
    let parsed = parse_module(&alloc, sources[*path].text, SourceType::mjs());
    if parsed.fatal_error
        || !parsed.diagnostics.is_empty()
        || !parsed
            .program
            .body
            .iter()
            .any(|s| matches!(s, oxc_ast::ast::Statement::ExportDefaultDeclaration(_)))
    {
        return None;
    }
    Some((key.to_owned(), (*path).clone()))
}

pub(super) fn virtual_export<F: FnMut(&str) -> Result<Option<String>, String>>(
    g: &mut Graph<F>,
    file: &str,
    keys: &[String],
    layout: Option<&(String, String)>,
) -> Option<Receipt> {
    let mut receipt = Receipt::new("next_compiler", file);
    match file {
        "next/root-params.js"
            if g.files.hashes[file]
                == "7236b847a09f55d9cb9cb7693041f2b152c7b4eacc4378c6d82833bafec8c726" =>
        {
            let (name, path) = layout?;
            if keys != [name.as_str()] {
                return None;
            }
            receipt.bindings.insert(name.clone(), path.clone());
        }
        "next/font/google/index.js"
            if g.files.hashes[file]
                == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" =>
        {
            let catalog = "next/dist/compiled/@next/font/dist/google/font-data.json";
            let text = g.source(catalog)?;
            if g.files.hashes[catalog]
                != "a6c4bad97e269bc1e66426bdc2b70282a4124836488ed7bba9e714b81c38864e"
                || keys.is_empty()
            {
                return None;
            }
            let fonts: serde_json::Value = serde_json::from_str(&text).ok()?;
            for key in keys {
                if !fonts.get(key.replace('_', " "))?.is_object() {
                    return None;
                }
                receipt.bindings.insert(key.clone(), catalog.into());
            }
        }
        _ => return None,
    }
    Some(receipt)
}
