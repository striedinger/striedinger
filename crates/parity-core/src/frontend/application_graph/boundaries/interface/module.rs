use super::BTreeMap;
use crate::{
    frontend::{
        emitted_jsx::{imported, stable},
        parse_module,
    },
    sha256,
};
use oxc_allocator::Allocator;
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, Function, VariableDeclarationKind},
};
use oxc_semantic::{Semantic, SemanticBuilder};
use oxc_span::{GetSpan, SourceType};
use oxc_syntax::module_record::{ExportExportName, ExportImportName, ExportLocalName};

#[derive(Clone)]
pub(super) enum Export {
    Namespace(String),
    Forward(String, String),
    Component([u32; 2], &'static str),
}

pub(super) struct Module {
    pub exports: BTreeMap<String, Export>,
    pub digest: String,
}

fn ordinary(f: &Function<'_>) -> bool {
    !f.r#async
        && !f.generator
        && f.params.rest.is_none()
        && f.params.items.len() <= 2
        && f.params.items.iter().all(|p| {
            p.initializer.is_none() && matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
}

fn react_argument<'a>(
    sem: &Semantic<'_>,
    e: &'a Expression<'a>,
    method: &str,
) -> Option<&'a Expression<'a>> {
    let Expression::CallExpression(call) = e else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = call.callee.without_parentheses() else {
        return None;
    };
    if call.optional || m.optional || m.property.name != method || call.arguments.len() != 1 {
        return None;
    }
    let Expression::Identifier(id) = m.object.without_parentheses() else {
        return None;
    };
    let sym = sem
        .scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()?;
    let decl = sem.symbol_declaration(sym);
    let AstKind::ImportNamespaceSpecifier(namespace) = decl.kind() else {
        return None;
    };
    stable(sem.scoping(), &namespace.local)?;
    let AstKind::ImportDeclaration(import) = sem.nodes().parent_kind(decl.id()) else {
        return None;
    };
    if import.source.value.as_str() != Some("react")
        || import.with_clause.is_some()
        || import.phase.is_some()
    {
        return None;
    }
    call.arguments[0]
        .as_expression()
        .map(Expression::without_parentheses)
}

fn wrapper(sem: &Semantic<'_>, init: &Expression<'_>) -> Option<&'static str> {
    let memo = react_argument(sem, init, "memo");
    let Expression::FunctionExpression(f) =
        react_argument(sem, memo.unwrap_or(init), "forwardRef")?
    else {
        return None;
    };
    ordinary(f).then_some(if memo.is_some() {
        "memo_forward_ref"
    } else {
        "forward_ref"
    })
}

fn local(sem: &Semantic<'_>, name: &str) -> Option<Export> {
    let scope = sem.scoping();
    let sym = scope.get_root_binding(name.into())?;
    let node = sem.symbol_declaration(sym);
    let span = node.kind().span();
    let kind = match node.kind() {
        AstKind::Function(f) if f.is_declaration() && ordinary(f) => {
            stable(scope, f.id.as_ref()?)?;
            "function"
        }
        AstKind::VariableDeclarator(d) if matches!(sem.nodes().parent_kind(node.id()), AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) =>
        {
            let BindingPattern::BindingIdentifier(id) = &d.id else {
                return None;
            };
            stable(scope, id)?;
            let init = d.init.as_ref()?.without_parentheses();
            if let Some((source, original)) = imported(sem, init) {
                return Some(Export::Forward(source.to_owned(), original.to_owned()));
            }
            let kind = wrapper(sem, init)?;
            for r in scope.get_resolved_references(sym) {
                let AstKind::StaticMemberExpression(m) = sem.nodes().parent_kind(r.node_id())
                else {
                    return None;
                };
                if m.property.name != "displayName" {
                    return None;
                }
            }
            kind
        }
        _ => return None,
    };
    Some(Export::Component([span.start, span.end], kind))
}

impl Module {
    pub fn parse(text: &str) -> Result<Self, String> {
        if text.len() > 65536 || crate::frontend::syntax_cost(text) > 32768 {
            return Err("interface module exceeds budget".into());
        }
        let allocator = Allocator::default();
        let parsed = parse_module(&allocator, text, SourceType::mjs());
        if parsed.fatal_error || !parsed.diagnostics.is_empty() {
            return Err("invalid interface syntax".into());
        }
        let checked = SemanticBuilder::new_compiler()
            .with_build_nodes(true)
            .build(&parsed.program);
        if !checked.diagnostics.is_empty() {
            return Err("invalid interface bindings".into());
        }
        let sem = &checked.semantic;
        let mut exports = BTreeMap::new();
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::IdentifierReference(id) if id.name == "eval" => {
                    return Err("dynamic interface binding".into());
                }
                AstKind::ExportFromDeclaration(d) if d.with_clause.is_some() => {
                    return Err("interface export attributes".into());
                }
                AstKind::ExportAllDeclaration(d) if d.with_clause.is_some() => {
                    return Err("interface export attributes".into());
                }
                _ => (),
            }
        }
        let record = &parsed.module_record;
        let entries = record
            .local_export_entries
            .iter()
            .chain(&record.indirect_export_entries);
        for e in entries {
            let ExportExportName::Name(key) = &e.export_name else {
                continue;
            };
            let resolved = match (&e.import_name, &e.module_request, &e.local_name) {
                (ExportImportName::All, Some(request), _) => {
                    Some(Export::Namespace(request.name.to_string()))
                }
                (ExportImportName::Name(id), Some(request), _) => Some(Export::Forward(
                    request.name.to_string(),
                    id.name.to_string(),
                )),
                (ExportImportName::Null, None, ExportLocalName::Name(id)) => {
                    local(sem, id.name.as_str())
                }
                _ => None,
            };
            if let Some(target) = resolved {
                if exports.len() >= 128 || key.name.len() > 256 {
                    return Err("interface export budget exceeded".into());
                }
                exports.insert(key.name.to_string(), target);
            }
        }
        Ok(Self {
            exports,
            digest: sha256(text.as_bytes()),
        })
    }
}
