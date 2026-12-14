use super::{Context, Scalar, Statement, Tree, selector};
use crate::frontend::{
    parse_bounded,
    project::{self, ProjectFile},
};
use oxc_ast::{
    AstKind,
    ast::{Declaration, Expression, ImportDeclarationSpecifier, ImportOrExportKind, Program},
};
use oxc_span::GetSpan;
use std::collections::BTreeMap;

#[derive(serde::Serialize)]
pub struct HelperCall {
    pub specifier: String,
    pub export: String,
    pub provider: String,
    pub provider_sha256: String,
    pub body: [u32; 2],
    pub call: [u32; 2],
    pub argument: [u32; 2],
}

struct Helper {
    body: [u32; 2],
    cost: usize,
    slots: Vec<Scalar>,
}

struct Provider {
    digest: String,
    exports: BTreeMap<String, Helper>,
}

fn provider(file: &ProjectFile<'_>) -> Option<Provider> {
    if file.path.ends_with(".d.ts")
        || file.path.ends_with(".d.mts")
        || !matches!(file.path.rsplit_once('.')?.1, "js" | "mjs" | "ts" | "mts")
    {
        return None;
    }
    let text = file.text?;
    let grammar = project::grammar(file.path).ok()?;
    parse_bounded(
        [text],
        grammar,
        false,
        8192,
        true,
        |[(program, semantic)]| {
            if !program.directives.is_empty()
                || semantic.nodes().iter().any(
                    |n| matches!(n.kind(), AstKind::IdentifierReference(id) if id.name == "eval"),
                )
            {
                return Err("directives or dynamic evaluation in helper module".into());
            }
            let mut exports = BTreeMap::new();
            let scope = semantic.scoping();
            for stmt in &program.body {
                let f = match stmt {
                    Statement::ExportDeclaration(d) => match &d.declaration {
                        Declaration::FunctionDeclaration(f) => f,
                        Declaration::TSTypeAliasDeclaration(_)
                        | Declaration::TSInterfaceDeclaration(_) => continue,
                        _ => return Err("non-function export in helper module".into()),
                    },
                    Statement::FunctionDeclaration(_)
                    | Statement::TSTypeAliasDeclaration(_)
                    | Statement::TSInterfaceDeclaration(_)
                    | Statement::EmptyStatement(_) => continue,
                    _ => return Err("unsupported helper module initialization".into()),
                };
                let (Some(id), Some(body)) = (&f.id, &f.body) else {
                    continue;
                };
                let Some(symbol) = scope.get_root_binding(id.name) else {
                    continue;
                };
                if f.params.items.len() != 1
                    || id.name.len() > 256
                    || id.symbol_id.get() != Some(symbol)
                    || !scope.symbol_redeclarations(symbol).is_empty()
                    || scope.get_resolved_references(symbol).next().is_some()
                    || body.span.size() > 2048
                    || program
                        .comments
                        .iter()
                        .any(|c| body.span.contains_inclusive(c.span))
                {
                    continue;
                }
                let Ok((component, None)) = selector(f, scope, true, None) else {
                    continue;
                };
                if component.cost > 64 || component.locals.len() > 9 {
                    continue;
                }
                let Tree::Leaf(result) = component.tree else {
                    continue;
                };
                let mut slots = component.locals;
                slots.push(result);
                exports.insert(
                    id.name.to_string(),
                    Helper {
                        body: [body.span.start, body.span.end],
                        cost: component.cost,
                        slots,
                    },
                );
            }
            Ok(Provider {
                digest: crate::sha256(text.as_bytes()),
                exports,
            })
        },
    )
    .ok()
}

#[derive(Default)]
pub struct HelperLibrary<'a> {
    files: BTreeMap<String, ProjectFile<'a>>,
    cache: BTreeMap<String, Option<Provider>>,
}

impl<'a> HelperLibrary<'a> {
    #[must_use]
    pub fn new(files: BTreeMap<String, ProjectFile<'a>>) -> Self {
        Self {
            files,
            cache: BTreeMap::new(),
        }
    }

    fn resolve(
        &mut self,
        path: &str,
        specifier: &str,
        export: &str,
    ) -> Option<(&str, &str, &Helper)> {
        if matches!(specifier.rsplit('/').next()?, "." | "..") {
            return None;
        }
        let key = project::resolve(&self.files, &BTreeMap::new(), path, specifier, true).ok()?;
        let file = self.files.get(&key)?;
        if file.path == path {
            return None;
        }
        if !matches!(
            specifier.rsplit_once('.'),
            Some((_, "js" | "mjs" | "ts" | "mts"))
        ) {
            let base = key.strip_suffix(".js")?;
            if [
                "",
                ".json",
                ".mjs",
                ".cjs",
                "/package.json",
                "/index.mjs",
                "/index.cjs",
                "/index.json",
            ]
            .iter()
            .any(|s| self.files.contains_key(&format!("{base}{s}")))
                || base.ends_with("/index")
            {
                return None;
            }
        }
        if self.cache.len() >= 128 && !self.cache.contains_key(&key) {
            return None;
        }
        let module = self
            .cache
            .entry(key)
            .or_insert_with(|| provider(file))
            .as_ref()?;
        Some((file.path, &module.digest, module.exports.get(export)?))
    }
}

pub(super) struct Calls<'a, 'b> {
    path: &'a str,
    library: &'a mut HelperLibrary<'b>,
    named: BTreeMap<u32, (String, String)>,
}

impl<'a, 'b> Calls<'a, 'b> {
    pub(super) fn new(
        path: &'a str,
        library: &'a mut HelperLibrary<'b>,
        program: &Program<'_>,
    ) -> Self {
        let mut named = BTreeMap::new();
        for stmt in &program.body {
            let Statement::ImportDeclaration(d) = stmt else {
                continue;
            };
            let Some(source) = d.source.value.as_str() else {
                continue;
            };
            if d.import_kind == ImportOrExportKind::Type
                || d.phase.is_some()
                || d.with_clause.is_some()
                || source.len() > 1024
                || !(source.starts_with("./") || source.starts_with("../"))
            {
                continue;
            }
            for spec in d.specifiers.iter().flatten() {
                let ImportDeclarationSpecifier::ImportSpecifier(s) = spec else {
                    continue;
                };
                let Ok(export) = crate::frontend::modules::identifier(&s.imported) else {
                    continue;
                };
                if s.import_kind != ImportOrExportKind::Type && export.len() <= 256 {
                    named.insert(s.local.span.start, (source.to_string(), export.to_string()));
                }
            }
        }
        Self {
            path,
            library,
            named,
        }
    }

    pub(super) fn has_imports(&self) -> bool {
        !self.named.is_empty()
    }

    pub(super) fn link<'e>(
        &mut self,
        ctx: &mut Context<'_>,
        expr: &'e Expression<'e>,
    ) -> Option<(HelperCall, Option<&'e Expression<'e>>)> {
        let Expression::CallExpression(call) = expr else {
            return None;
        };
        let Expression::Identifier(callee) = &call.callee else {
            return None;
        };
        let [arg] = call.arguments.as_slice() else {
            return None;
        };
        if call.optional || call.type_arguments.is_some() {
            return None;
        }
        let symbol = ctx
            .scope
            .get_reference(callee.reference_id.get()?)
            .symbol_id()?;
        if !ctx.scope.symbol_flags(symbol).is_import()
            || Some(symbol) != ctx.scope.get_root_binding(callee.name)
            || !ctx.scope.symbol_redeclarations(symbol).is_empty()
        {
            return None;
        }
        let (specifier, export) = self.named.get(&ctx.scope.symbol_span(symbol).start)?;
        let arg = arg.as_expression()?;
        let (path, digest, helper) = self.library.resolve(self.path, specifier, export)?;
        let (value, operation) = match arg {
            Expression::Identifier(id) => (ctx.identifier(id).ok()?, None),
            Expression::StaticMemberExpression(_)
            | Expression::ComputedMemberExpression(_)
            | Expression::ChainExpression(_) => {
                (Scalar::Prop(super::COMPLETION.to_owned()), Some(arg))
            }
            _ => return None,
        };
        ctx.nodes += helper.cost + 1;
        ctx.bindings.locals.push(value);
        ctx.bindings.locals.extend_from_slice(&helper.slots[1..]);
        Some((
            HelperCall {
                specifier: specifier.clone(),
                export: export.clone(),
                provider: path.into(),
                provider_sha256: digest.into(),
                body: helper.body,
                call: [call.span.start, call.span.end],
                argument: [arg.span().start, arg.span().end],
            },
            operation,
        ))
    }
}
