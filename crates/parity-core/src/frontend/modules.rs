pub(super) mod application;
use super::{
    Draft, Intrinsics, Language, Layout, Lowered, Shape, Target, draft, lower_target, with_module,
};
use application::Imports;
use oxc_ast::ast::{
    BindingPattern, Declaration, ExportDefaultDeclarationKind as DefaultExport, ImportOrExportKind,
    ModuleExportName, Program, Statement,
};
use oxc_span::GetSpan;
use std::collections::{BTreeMap, BTreeSet};

/// Matched positional functions, sharing a single input contract for all observations.
pub struct Entry {
    /// Return observations in order.
    pub shape: Shape,
    /// Original and candidate for each primitive component.
    pub components: Vec<[Lowered; 2]>,
    /// Projection from source arguments, if required.
    pub layout: Option<Layout>,
}

/// One isolated comparison or the union of named runtime exports.
pub enum Comparison {
    /// Explicit local selection or isolated declaration.
    Single(Entry),
    /// Sorted by decoded public name. Any error represents a coverage gap.
    Exports(BTreeMap<String, Result<Entry, String>>),
}

enum Parsed {
    Single(Box<Draft>),
    Exports(BTreeMap<String, Result<Draft, String>>),
}

fn identifier<'a>(name: &'a ModuleExportName<'_>) -> Result<&'a str, String> {
    match name {
        ModuleExportName::IdentifierName(id) => Ok(id.name.as_str()),
        ModuleExportName::IdentifierReference(id) => Ok(id.name.as_str()),
        ModuleExportName::StringLiteral(_) => Err("string export names unsupported".into()),
    }
}

enum Binding<'a> {
    Local(&'a str),
    Default(Target<'a>),
}

fn exports<'a>(program: &'a Program<'a>) -> Result<BTreeMap<String, Binding<'a>>, String> {
    let mut names = BTreeMap::new();
    let mut insert = |public: &str, local: Binding<'a>| {
        if names.insert(public.to_owned(), local).is_some() {
            return Err(format!("ambiguous export {public}"));
        }
        if names.len() > 32 {
            return Err("module exceeds 32 exports".into());
        }
        Ok(())
    };
    for stmt in &program.body {
        match stmt {
            Statement::ExportDeclaration(export) => match &export.declaration {
                Declaration::TSTypeAliasDeclaration(_) | Declaration::TSInterfaceDeclaration(_) => {
                }
                Declaration::FunctionDeclaration(f) => {
                    let name = f.id.as_ref().ok_or("missing function name")?.name.as_str();
                    insert(name, Binding::Local(name))?;
                }
                Declaration::VariableDeclaration(v) => {
                    for d in &v.declarations {
                        let BindingPattern::BindingIdentifier(id) = &d.id else {
                            return Err("destructured exports unsupported".into());
                        };
                        insert(id.name.as_str(), Binding::Local(id.name.as_str()))?;
                    }
                }
                other => return Err(format!("unsupported export at {:?}", other.span())),
            },
            Statement::ExportNamedDeclaration(export) => {
                if export.export_kind == ImportOrExportKind::Value {
                    for spec in &export.specifiers {
                        if spec.export_kind == ImportOrExportKind::Value {
                            insert(
                                identifier(&spec.exported)?,
                                Binding::Local(identifier(&spec.local)?),
                            )?;
                        }
                    }
                }
            }
            Statement::ExportAllDeclaration(export)
                if export.export_kind == ImportOrExportKind::Type => {}
            Statement::ExportFromDeclaration(export)
                if export.export_kind == ImportOrExportKind::Type => {}
            Statement::ExportDefaultDeclaration(export) => match &export.declaration {
                DefaultExport::TSInterfaceDeclaration(_) => (),
                DefaultExport::FunctionDeclaration(f) => {
                    insert("default", Binding::Default(Target::Function(f)))?;
                }
                DefaultExport::ArrowFunctionExpression(f) => {
                    insert("default", Binding::Default(Target::Arrow(f)))?;
                }
                DefaultExport::Identifier(id) => {
                    insert("default", Binding::Local(id.name.as_str()))?;
                }
                _ => return Err("unsupported default export".into()),
            },
            Statement::ExportAllDeclaration(_)
            | Statement::ExportFromDeclaration(_)
            | Statement::TSExportAssignment(_)
            | Statement::TSNamespaceExportDeclaration(_) => {
                return Err(format!("unsupported export form at {:?}", stmt.span()));
            }
            _ => (),
        }
    }
    Ok(names)
}

fn parse_side(
    source: &str,
    language: Language,
    name: Option<&str>,
    intrinsics: Intrinsics,
    records: bool,
    imports: Option<&Imports>,
) -> Result<Parsed, String> {
    with_module(source, language, false, |program, scoping| {
        let names = if name.is_none() {
            exports(program)?
        } else {
            BTreeMap::new()
        };
        if names.is_empty() {
            return draft(program, scoping, name, intrinsics, records, imports)
                .map(Box::new)
                .map(Parsed::Single);
        }
        lower_bindings(program, scoping, names, intrinsics, records, imports)
    })
}

fn lower_bindings<'a>(
    program: &'a Program<'a>,
    scoping: &super::Scoping,
    names: BTreeMap<String, Binding<'a>>,
    intrinsics: Intrinsics,
    records: bool,
    imports: Option<&Imports>,
) -> Result<Parsed, String> {
    if names.len() > 32 {
        return Err("over 32 bindings".into());
    }
    let mut entries = BTreeMap::new();
    for (public, binding) in names {
        let local = match &binding {
            Binding::Local(name) => Some(*name),
            Binding::Default(Target::Function(f)) => f.id.as_ref().map(|id| id.name.as_str()),
            Binding::Default(_) => None,
        };
        let reassigned = local.is_some_and(|name| {
            scoping.get_root_binding(name.into()).is_none_or(|symbol| {
                scoping
                    .get_resolved_references(symbol)
                    .any(oxc_semantic::Reference::is_write)
            })
        });
        let result = if reassigned {
            Err(format!("unresolved or reassigned binding {public}"))
        } else {
            match binding {
                Binding::Default(target) => lower_target(
                    program,
                    scoping,
                    Some("default"),
                    intrinsics,
                    records,
                    target,
                    imports,
                ),
                Binding::Local(local) => {
                    draft(program, scoping, Some(local), intrinsics, records, imports)
                }
            }
        };
        entries.insert(public, result);
    }
    Ok(Parsed::Exports(entries))
}

fn local_side(
    path: &str,
    text: &str,
    intrinsics: Intrinsics,
    records: bool,
) -> Result<Parsed, String> {
    use oxc_ast::ast::{Expression, VariableDeclarationKind};
    super::with_grammar(
        text,
        super::project::grammar(path)?,
        false,
        |program, scope| {
            let mut names = BTreeMap::new();
            for statement in &program.body {
                let declaration = match statement {
                    Statement::ExportDeclaration(d) => &d.declaration,
                    Statement::ExportDefaultDeclaration(d) => {
                        if let DefaultExport::FunctionDeclaration(f) = &d.declaration
                            && let Some(id) = &f.id
                            && names
                                .insert(id.name.to_string(), Binding::Default(Target::Function(f)))
                                .is_some()
                        {
                            return Err("duplicate default function name".into());
                        }
                        continue;
                    }
                    other => {
                        let Some(d) = other.as_declaration() else {
                            continue;
                        };
                        d
                    }
                };
                let id = match declaration {
                    Declaration::FunctionDeclaration(f) if f.body.is_some() => f.id.as_ref(),
                    Declaration::VariableDeclaration(v)
                        if v.kind == VariableDeclarationKind::Const
                            && v.declarations.len() == 1 =>
                    {
                        let item = &v.declarations[0];
                        if let BindingPattern::BindingIdentifier(id) = &item.id
                            && matches!(item.init, Some(Expression::ArrowFunctionExpression(_)))
                        {
                            Some(id.as_ref())
                        } else {
                            None
                        }
                    }
                    _ => None,
                };
                if let Some(id) = id
                    && names
                        .insert(id.name.to_string(), Binding::Local(id.name.as_str()))
                        .is_some()
                {
                    return Err("duplicate local function name".into());
                }
            }
            lower_bindings(
                program,
                scope,
                names,
                intrinsics,
                records,
                Some(&application::local_constants(program, scope)),
            )
        },
    )
}

/// Pair named top-level functions by local binding, including in JSX and TSX.
/// These isolated calls assume initialized, stable bindings. They cannot certify a module.
///
/// # Errors
/// Rejects parse errors, ambiguous bindings and budgets. Individual failures remain per name.
pub fn lower_locals(
    paths: [&str; 2],
    sources: [&str; 2],
    intrinsics: Intrinsics,
    records: bool,
) -> Result<BTreeMap<String, Result<Entry, String>>, String> {
    let side = |i: usize| local_side(paths[i], sources[i], intrinsics, records);
    let a = side(0).map_err(|e| format!("original: {e}"))?;
    let b = side(1).map_err(|e| format!("candidate: {e}"))?;
    let Comparison::Exports(entries) = compare_named(a, b, false, "local function")? else {
        return Err("expected local declarations".into());
    };
    Ok(entries)
}

fn pair(left: Draft, right: Draft, require_records: bool) -> Result<Entry, String> {
    if left.arity != right.arity {
        return Err("matching source arities required".into());
    }
    if left.result.shape != right.result.shape {
        return Err("return shapes differ in kind, length or ordered keys".into());
    }
    let layout = if require_records
        || left.state.reads.len() > left.arity
        || right.state.reads.len() > right.arity
    {
        Some(Layout::new(
            left.arity,
            &left.state.reads,
            &right.state.reads,
        )?)
    } else {
        None
    };
    let mut components = Vec::new();
    for (a, b) in left.result.values.into_iter().zip(right.result.values) {
        components.push([
            Draft::component(left.arity, left.range, &left.state, a, layout.as_ref())
                .map_err(|e| format!("original: {e}"))?,
            Draft::component(right.arity, right.range, &right.state, b, layout.as_ref())
                .map_err(|e| format!("candidate: {e}"))?,
        ]);
    }
    Ok(Entry {
        shape: left.result.shape,
        components,
        layout,
    })
}

/// Parse each module once and match its public declarations without evaluating it.
///
/// # Errors
/// Rejects unsupported export surfaces, invalid source or oversized comparison sets.
pub fn lower_comparison(
    sources: [&str; 2],
    languages: [Language; 2],
    name: Option<&str>,
    intrinsics: Intrinsics,
    records: bool,
) -> Result<Comparison, String> {
    let side = |i: usize| parse_side(sources[i], languages[i], name, intrinsics, records, None);
    let a = side(0).map_err(|e| format!("original: {e}"))?;
    let b = side(1).map_err(|e| format!("candidate: {e}"))?;
    compare(a, b, records)
}

fn compare(a: Parsed, b: Parsed, records: bool) -> Result<Comparison, String> {
    compare_named(a, b, records, "export")
}

fn compare_named(a: Parsed, b: Parsed, records: bool, kind: &str) -> Result<Comparison, String> {
    match (a, b) {
        (Parsed::Single(left), Parsed::Single(right)) => {
            pair(*left, *right, records).map(Comparison::Single)
        }
        (Parsed::Exports(mut left), Parsed::Exports(mut right)) => {
            let names: BTreeSet<_> = left.keys().chain(right.keys()).cloned().collect();
            let mut results = BTreeMap::new();
            let mut count = 0;
            for name in names {
                let entry = match (left.remove(&name), right.remove(&name)) {
                    (None, _) => Err(format!("candidate-only {kind}")),
                    (_, None) => Err(format!("missing candidate {kind}")),
                    (Some(Err(e)), _) => Err(format!("original: {e}")),
                    (_, Some(Err(e))) => Err(format!("candidate: {e}")),
                    (Some(Ok(a)), Some(Ok(b))) => pair(a, b, false),
                };
                if let Ok(e) = &entry {
                    count += e.components.len();
                }
                if count > 64 {
                    return Err("module exceeds 64 observations".into());
                }
                results.insert(name, entry);
            }
            Ok(Comparison::Exports(results))
        }
        _ => Err("runtime exports on only one side".into()),
    }
}
