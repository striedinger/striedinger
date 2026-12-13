mod loader;
use super::{
    RegExpSite,
    continuations::range,
    emitted_jsx::{exported, inspect, read, stable},
    modules,
    project::{self, ProjectFile},
    string_intrinsic_equivalence,
};
use crate::sha256;
pub use loader::{QueryChain, QueryLoaders, QueryPages, query_analysis, query_chain};
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, BindingPattern, Expression, Function, ImportDeclarationSpecifier,
        Program, Statement,
    },
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::BTreeMap;

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Span = [u32; 2];

#[derive(Serialize)]
pub struct QueryProjections {
    providers: Vec<Provider>,
    candidates: usize,
    truncated: bool,
}

#[derive(Serialize)]
struct Provider {
    path: String,
    emitted_sha256: [String; 2],
    export: String,
    declarations: [Span; 2],
    array_side: usize,
    null_witness: Witness,
    consumers: Vec<Consumer>,
}

#[derive(Serialize)]
struct Witness {
    status: &'static str,
    input: &'static str,
    returns: [&'static str; 2],
}

#[derive(Serialize)]
struct Consumer {
    path: String,
    emitted_sha256: [String; 2],
    sides: [Client; 2],
    #[serde(skip_serializing_if = "Vec::is_empty")]
    regexp_sites: Vec<RegExpSite>,
}

#[derive(Serialize)]
struct Client {
    export: String,
    declaration: Span,
    parameter: Span,
    import: Span,
    calls: Vec<Call>,
    dependencies: BTreeMap<String, String>,
}

#[derive(Serialize)]
struct Call {
    key: String,
    span: Span,
}

fn parameter<'a>(f: &'a Function<'a>) -> Option<&'a BindingIdentifier<'a>> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    (!f.r#async && !f.generator && f.params.rest.is_none() && p.initializer.is_none()).then_some(id)
}

fn projection(text: &str) -> Option<(String, Span, bool)> {
    inspect(text, |program, sem| {
        if !program.directives.is_empty() || program.body.len() != 1 {
            return None;
        }
        let f = exported(program).next()?;
        let id = f.id.as_ref()?;
        let p = parameter(f)?;
        let v = p.name.as_str();
        let body = f.body.as_ref()?;
        let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
            return None;
        };
        if !body.directives.is_empty()
            || id.name == "Array"
            || v == "Array"
            || v.len() > 128
            || id.name.len() > 128
        {
            return None;
        }
        stable(sem.scoping(), p)?;
        let source = ret.span.source_text(text);
        let array = source == format!("return Array.isArray({v}) ? {v}[0] : {v};");
        if !array && source != format!("return typeof {v} === \"string\" ? {v} : {v}?.[0];") {
            return None;
        }
        Some((id.name.to_string(), range(f.span), array))
    })
    .ok()?
}

fn module(path: &str) -> bool {
    path.len() <= 1024 && matches!(path.rsplit_once('.'), Some((_, "js" | "mjs")))
}

fn leaf(text: &str) -> Option<String> {
    inspect(text, |program, sem| {
        if program.body.iter().any(|s| {
            matches!(
                s,
                Statement::ImportDeclaration(_)
                    | Statement::ExportAllDeclaration(_)
                    | Statement::ExportNamedDeclaration(_)
            )
        }) || sem
            .nodes()
            .iter()
            .any(|n| matches!(n.kind(), AstKind::ImportExpression(_)))
        {
            return None;
        }
        Some(sha256(text.as_bytes()))
    })
    .ok()?
}

struct Imports<'a> {
    local: &'a BindingIdentifier<'a>,
    span: Span,
    dependencies: BTreeMap<String, String>,
}

fn imports<'a>(
    files: &Files<'_>,
    path: &str,
    provider: &Provider,
    program: &'a Program<'a>,
) -> Option<Imports<'a>> {
    let mut dependencies = BTreeMap::new();
    let mut selected = None;
    let mut count = 0;
    for stmt in &program.body {
        let d = match stmt {
            Statement::ImportDeclaration(d) => d,
            Statement::ExportAllDeclaration(_) | Statement::ExportNamedDeclaration(_) => {
                return None;
            }
            _ => continue,
        };
        count += 1;
        if count > 16 || d.phase.is_some() || d.with_clause.is_some() {
            return None;
        }
        let target = project::resolve(
            files,
            &BTreeMap::new(),
            path,
            d.source.value.as_str()?,
            false,
        )
        .ok()?;
        if !module(&target) {
            return None;
        }
        if target != provider.path {
            let digest = leaf(files.get(&target)?.text?)?;
            dependencies.insert(target, digest);
            continue;
        }
        let [ImportDeclarationSpecifier::ImportSpecifier(s)] = d.specifiers.as_ref()?.as_slice()
        else {
            return None;
        };
        if selected.is_some() || modules::identifier(&s.imported).ok()? != provider.export {
            return None;
        }
        selected = Some((&s.local, range(d.span)));
    }
    let (local, span) = selected?;
    Some(Imports {
        local,
        span,
        dependencies,
    })
}

fn call(
    sem: &Semantic<'_>,
    reference: &oxc_semantic::Reference,
    owner: &Function<'_>,
    bound: u32,
) -> Option<Call> {
    let nodes = sem.nodes();
    let AstKind::CallExpression(c) = nodes.parent_kind(reference.node_id()) else {
        return None;
    };
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    let Expression::ComputedMemberExpression(m) = arg.as_expression()? else {
        return None;
    };
    let Expression::StringLiteral(key) = &m.expression else {
        return None;
    };
    let key = key.value.as_str()?;
    if key.is_empty()
        || key.len() > 128
        || matches!(
            key,
            "then"
                | "__proto__"
                | "constructor"
                | "hasOwnProperty"
                | "isPrototypeOf"
                | "propertyIsEnumerable"
                | "toString"
                | "toLocaleString"
                | "valueOf"
                | "__defineGetter__"
                | "__defineSetter__"
                | "__lookupGetter__"
                | "__lookupSetter__"
        )
        || c.optional
        || m.optional
        || c.callee.span() != nodes.kind(reference.node_id()).span()
        || read(sem.scoping(), &m.object)? != bound
    {
        return None;
    }
    let enclosing = nodes.ancestor_kinds(c.node_id.get()).find(|n| {
        matches!(
            n,
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
        )
    })?;
    if !matches!(enclosing, AstKind::Function(f) if f.span == owner.span) {
        return None;
    }
    Some(Call {
        key: key.to_owned(),
        span: range(c.span),
    })
}

fn client(files: &Files<'_>, path: &str, provider: &Provider, text: &str) -> Option<Client> {
    inspect(text, |program, sem| {
        if sem.nodes().iter().any(|n| {
            matches!(n.kind(), AstKind::ImportExpression(_))
                || matches!(n.kind(),AstKind::IdentifierReference(id) if id.name=="arguments")
        }) {
            return None;
        }
        let mut functions = exported(program);
        let f = functions.next()?;
        if functions.next().is_some() {
            return None;
        }
        let id = f.id.as_ref()?;
        let p = parameter(f)?;
        let scope = sem.scoping();
        let bound = stable(scope, p)?;
        stable(scope, id)?;
        if scope
            .get_resolved_references(id.symbol_id.get()?)
            .next()
            .is_some()
        {
            return None;
        }
        let imports = imports(files, path, provider, program)?;
        stable(scope, imports.local)?;
        let mut calls = Vec::new();
        for r in scope.get_resolved_references(imports.local.symbol_id.get()?) {
            if calls.len() >= 32 {
                return None;
            }
            calls.push(call(sem, r, f, bound)?);
        }
        if calls.is_empty()
            || scope.get_resolved_references(p.symbol_id.get()?).count() != calls.len()
        {
            return None;
        }
        calls.sort_unstable_by_key(|c| c.span);
        Some(Client {
            export: id.name.to_string(),
            declaration: range(f.span),
            parameter: range(p.span),
            import: imports.span,
            calls,
            dependencies: imports.dependencies,
        })
    })
    .ok()?
}

fn consumer(
    files: [&Files<'_>; 2],
    path: &str,
    provider: &Provider,
    texts: [&str; 2],
) -> Option<Consumer> {
    let regexp_sites = if texts[0] == texts[1] {
        vec![]
    } else {
        let proof = string_intrinsic_equivalence(texts).ok()??;
        if proof.binding_commas.is_some() {
            return None;
        }
        proof.sites
    };
    let sides = [
        client(files[0], path, provider, texts[0])?,
        client(files[1], path, provider, texts[1])?,
    ];
    if sides[0].export != sides[1].export
        || sides[0].dependencies != sides[1].dependencies
        || !sides[0]
            .calls
            .iter()
            .map(|x| &x.key)
            .eq(sides[1].calls.iter().map(|x| &x.key))
    {
        return None;
    }
    Some(Consumer {
        path: path.to_owned(),
        emitted_sha256: texts.map(|t| sha256(t.as_bytes())),
        sides,
        regexp_sites,
    })
}

fn sources<'a>(files: [&Files<'a>; 2], path: &str) -> Option<[&'a str; 2]> {
    Some([files[0].get(path)?.text?, files[1].get(path)?.text?])
}

fn provider(path: &str, texts: [&str; 2]) -> Option<Provider> {
    let (export, left, a) = projection(texts[0])?;
    let (other, right, b) = projection(texts[1])?;
    if export != other || a == b {
        return None;
    }
    let array_side = usize::from(b);
    let mut returns = ["undefined"; 2];
    returns[array_side] = "null";
    Some(Provider {
        path: path.to_owned(),
        emitted_sha256: texts.map(|t| sha256(t.as_bytes())),
        export,
        declarations: [left, right],
        array_side,
        null_witness: Witness {
            status: "NOT_EQUIVALENT",
            input: "null",
            returns,
        },
        consumers: vec![],
    })
}

#[must_use]
pub fn query_projections(files: [&Files<'_>; 2]) -> Option<QueryProjections> {
    let mut result = QueryProjections {
        providers: vec![],
        candidates: 0,
        truncated: false,
    };
    for path in files[0].keys().filter(|p| module(p)) {
        let Some(texts) = sources(files, path) else {
            continue;
        };
        if texts[0] == texts[1]
            || !texts.iter().any(|t| t.contains("Array.isArray("))
            || !texts.iter().any(|t| t.contains("?.[0]"))
        {
            continue;
        }
        if result.candidates >= 128 || result.providers.len() >= 8 {
            result.truncated = true;
            break;
        }
        result.candidates += 1;
        let Some(mut item) = provider(path, texts) else {
            continue;
        };
        for caller in files[0].keys().filter(|p| module(p)) {
            let Some(pair) = sources(files, caller) else {
                continue;
            };
            if !pair
                .iter()
                .all(|t| t.contains("import") && t.contains(&item.export))
            {
                continue;
            }
            if result.candidates >= 128 {
                result.truncated = true;
                break;
            }
            result.candidates += 1;
            if let Some(link) = consumer(files, caller, &item, pair) {
                item.consumers.push(link);
            }
        }
        result.providers.push(item);
        if result.truncated {
            break;
        }
    }
    (!result.providers.is_empty()).then_some(result)
}
