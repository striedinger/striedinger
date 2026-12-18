mod batch;
pub use batch::{BATCH_PROVIDER, BatchEffect, BatchEntry, batch_effects, batch_entries};
mod join;
pub use join::JoinPath;
mod predicate;
pub use predicate::{KeyProbe, RenderPath};
pub(super) mod completion;
mod producer;
pub use producer::{ProducerEffects, ProducerProbe, producer_effects};
mod registration;
pub(super) mod wrapper;
use super::{
    bindings, modules, parse_bounded,
    project::{self, ProjectFile},
};
pub use completion::CallbackCheck;
use oxc_ast::{
    AstKind,
    ast::{Argument, CallExpression, Declaration, Expression, Function, Statement},
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{ContentEq, GetSpan, SourceType, Span};
pub use registration::Registration;
pub(super) use registration::exported_request;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Serialize, PartialEq)]
struct AsyncDeclaration {
    path: String,
    sha256: String,
    name: String,
    declaration: [u32; 2],
    declaration_sha256: String,
    #[serde(skip)]
    wrapper: bool,
}

#[derive(Serialize)]
pub struct Continuation {
    #[serde(skip)]
    caller: String,
    #[serde(skip)]
    caller_sha256: [String; 2],
    #[serde(skip)]
    pub checks: Vec<CallbackCheck>,
    #[serde(skip)]
    pub registration: Option<Registration>,
    #[serde(skip)]
    pub join: Option<JoinPath>,
    #[serde(skip)]
    pub fulfillment_guards: [Option<[u32; 2]>; 2],
    await_all: [Option<[u32; 2]>; 2],
    result_use: [&'static str; 2],
    handlers: usize,
    pub profile: &'static str,
    callback: String,
    pub calls: [[u32; 2]; 2],
    pending: [[u32; 2]; 2],
    pub callbacks: [Vec<[u32; 2]>; 2],
    helper: AsyncDeclaration,
    producers: [Option<AsyncDeclaration>; 2],
}

pub(super) fn range(span: Span) -> [u32; 2] {
    [span.start, span.end]
}

type Exports = BTreeMap<String, AsyncDeclaration>;

pub struct AsyncLibrary<'a> {
    files: BTreeMap<String, ProjectFile<'a>>,
    cache: BTreeMap<String, Exports>,
    truncated: bool,
}

fn declaration(
    f: &Function<'_>,
    scope: &Scoping,
    path: &str,
    text: &str,
) -> Option<AsyncDeclaration> {
    let id = f.id.as_ref()?;
    let symbol = id.symbol_id.get()?;
    if !f.r#async
        || f.generator
        || id.name.len() > 256
        || f.body.is_none()
        || !scope.symbol_redeclarations(symbol).is_empty()
        || scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
    {
        return None;
    }
    Some(AsyncDeclaration {
        path: path.to_owned(),
        sha256: crate::sha256(text.as_bytes()),
        name: id.name.to_string(),
        declaration: range(f.span),
        declaration_sha256: crate::sha256(f.span.source_text(text).as_bytes()),
        wrapper: false,
    })
}

pub(super) fn dynamic(semantic: &Semantic<'_>) -> bool {
    semantic
        .nodes()
        .iter()
        .any(|n| matches!(n.kind(), AstKind::IdentifierReference(id) if id.name == "eval"))
}

fn exports(path: &str, text: &str) -> Result<Exports, String> {
    parse_bounded(
        [text],
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(program, semantic)]| {
            let mut map = Exports::new();
            if !dynamic(semantic) {
                for stmt in &program.body {
                    if let Statement::ExportDeclaration(d) = stmt
                        && let Declaration::FunctionDeclaration(f) = &d.declaration
                        && let Some(mut item) = declaration(f, semantic.scoping(), path, text)
                    {
                        item.wrapper = program.directives.is_empty()
                            && program.body.len() == 1
                            && wrapper::classify(f).is_some();
                        map.insert(item.name.clone(), item);
                    }
                }
            }
            Ok(map)
        },
    )
}

impl<'a> AsyncLibrary<'a> {
    #[must_use]
    pub fn new(files: BTreeMap<String, ProjectFile<'a>>) -> Self {
        Self {
            files,
            cache: BTreeMap::new(),
            truncated: false,
        }
    }

    pub const PROVIDERS: usize = 128;

    #[must_use]
    pub fn truncated(&self) -> bool {
        self.truncated
    }

    fn resolve(&mut self, path: &str, request: &str, name: &str) -> Option<AsyncDeclaration> {
        let key = project::resolve(&self.files, &BTreeMap::new(), path, request, false).ok()?;
        if key == path {
            return None;
        }
        if self.cache.len() >= Self::PROVIDERS && !self.cache.contains_key(&key) {
            self.truncated = true;
            return None;
        }
        let file = self.files.get(&key)?;
        let text = file.text?;
        self.cache
            .entry(key)
            .or_insert_with(|| {
                exports(file.path, text).unwrap_or_else(|_| {
                    self.truncated = true;
                    Exports::new()
                })
            })
            .get(name)
            .cloned()
    }
}

struct Bindings<'a, 'b, 'c> {
    library: &'a mut AsyncLibrary<'b>,
    semantic: &'a Semantic<'c>,
    text: &'a str,
    path: &'a str,
}

impl Bindings<'_, '_, '_> {
    fn lookup(&mut self, call: &CallExpression<'_>) -> Option<AsyncDeclaration> {
        let Expression::Identifier(id) = &call.callee else {
            return None;
        };
        if call.optional {
            return None;
        }
        let scope = self.semantic.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        if !scope.symbol_redeclarations(symbol).is_empty()
            || scope
                .get_resolved_references(symbol)
                .any(oxc_semantic::Reference::is_write)
        {
            return None;
        }
        let node = self.semantic.symbol_declaration(symbol);
        match node.kind() {
            AstKind::Function(f) if f.id.as_ref()?.symbol_id.get() == Some(symbol) => {
                declaration(f, scope, self.path, self.text)
            }
            AstKind::ImportSpecifier(spec) if spec.local.symbol_id.get() == Some(symbol) => {
                let AstKind::ImportDeclaration(import) =
                    self.semantic.nodes().parent_kind(node.id())
                else {
                    return None;
                };
                if import.phase.is_some() || import.with_clause.is_some() {
                    return None;
                }
                self.library.resolve(
                    self.path,
                    import.source.value.as_str()?,
                    modules::identifier(&spec.imported).ok()?,
                )
            }
            _ => None,
        }
    }
}

struct Site<'a> {
    pending: &'a Expression<'a>,
    callbacks: Vec<&'a Function<'a>>,
    call: &'a CallExpression<'a>,
    await_all: Option<[u32; 2]>,
    result_use: &'static str,
    helper: Option<AsyncDeclaration>,
}

fn split<'a>(
    call: &'a CallExpression<'a>,
    result_use: &'static str,
    helper: Option<AsyncDeclaration>,
) -> Option<(&'a str, Site<'a>)> {
    if call.optional {
        return None;
    }
    let (pending, callbacks) = if helper.is_some() {
        let (value, rest) = call.arguments.split_first()?;
        (value.as_expression()?, rest)
    } else {
        let Expression::StaticMemberExpression(m) = &call.callee else {
            return None;
        };
        if m.property.name != "then" || m.optional {
            return None;
        }
        (&m.object, call.arguments.as_slice())
    };
    if !(1..=2).contains(&callbacks.len()) {
        return None;
    }
    let callbacks = callbacks
        .iter()
        .map(|arg| match arg {
            Argument::FunctionExpression(f) if !f.generator && !f.r#async => Some(f.as_ref()),
            _ => None,
        })
        .collect::<Option<Vec<_>>>()?;
    let name = callbacks[0].id.as_ref()?.name.as_str();
    if name.len() > 256 {
        return None;
    }
    Some((
        name,
        Site {
            pending,
            callbacks,
            call,
            await_all: None,
            result_use,
            helper,
        },
    ))
}

pub(super) fn result_use(sem: &Semantic<'_>, call: &CallExpression<'_>) -> &'static str {
    match sem.nodes().parent_kind(call.node_id.get()) {
        AstKind::ReturnStatement(_) => "return",
        AstKind::UnaryExpression(e) if e.operator.as_str() == "void" => "void",
        AstKind::ExpressionStatement(_) => "statement",
        AstKind::AwaitExpression(_) => "await",
        AstKind::StaticMemberExpression(m) if !m.optional => match m.property.name.as_str() {
            "catch" => "catch_property",
            "then" => "then_property",
            "finally" => "finally_property",
            _ => "other",
        },
        AstKind::CallExpression(parent) if parent.callee.span() != call.span => "argument",
        _ => "other",
    }
}

fn sites<'a>(
    bindings: &mut Bindings<'_, '_, 'a>,
    linked: bool,
) -> BTreeMap<&'a str, Option<Site<'a>>> {
    let mut map = BTreeMap::new();
    for node in bindings.semantic.nodes().iter() {
        let AstKind::CallExpression(call) = node.kind() else {
            continue;
        };
        let helper = if linked {
            if !matches!(call.arguments.get(1), Some(Argument::FunctionExpression(f)) if f.id.is_some())
                || call.arguments.len() > 3
            {
                continue;
            }
            let Some(item) = bindings.lookup(call).filter(|i| i.wrapper) else {
                continue;
            };
            Some(item)
        } else {
            None
        };
        let result_use = result_use(bindings.semantic, call);
        if let Some((name, mut site)) = split(call, result_use, helper) {
            site.await_all = join::locate(bindings.semantic, call);
            map.entry(name)
                .and_modify(|v| *v = None)
                .or_insert(Some(site));
        }
    }
    map
}

#[doc = "# Errors\nRejects invalid or over-budget emitted modules. Matches registration sites only."]
pub fn continuations(
    path: &str,
    sources: [&str; 2],
    libraries: &mut [AsyncLibrary<'_>; 2],
) -> Result<Vec<Continuation>, String> {
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        if modules.iter().any(|(_, s)| dynamic(s)) {
            return Ok(vec![]);
        }
        let [left, right] = libraries;
        let [mut original, mut candidate] = [
            (left, modules[0], sources[0]),
            (right, modules[1], sources[1]),
        ]
        .map(|(library, (_, semantic), text)| Bindings {
            library,
            semantic,
            text,
            path,
        });
        let mut after = sites(&mut candidate, true);
        let digests = sources.map(|s| crate::sha256(s.as_bytes()));
        let mut result = Vec::new();
        for (callback, before) in sites(&mut original, false) {
            let (Some(x), Some(Some(y))) = (before, after.remove(callback)) else {
                continue;
            };
            if x.callbacks.len() != y.callbacks.len() || !x.pending.content_eq(y.pending) {
                continue;
            }
            let producers =
                [(&mut original, x.pending), (&mut candidate, y.pending)].map(|(env, e)| {
                    let Expression::CallExpression(c) = e else {
                        return None;
                    };
                    env.lookup(c)
                });
            let checks: Vec<_> = x
                .callbacks
                .iter()
                .zip(&y.callbacks)
                .map(|(left, right)| {
                    completion::check(
                        left,
                        right,
                        sources,
                        [original.semantic.scoping(), candidate.semantic.scoping()],
                    )
                })
                .collect();
            let registration =
                registration::pair([&original, &candidate], [&x, &y], &producers, &checks);
            result.push(Continuation {
                registration,
                caller: path.to_owned(),
                caller_sha256: digests.clone(),
                fulfillment_guards: [
                    producer::guard(x.callbacks[0], original.semantic.scoping()),
                    producer::guard(y.callbacks[0], candidate.semantic.scoping()),
                ],
                handlers: x.callbacks.len(),
                result_use: [x.result_use, y.result_use],
                await_all: [x.await_all, y.await_all],
                profile: match (producers.iter().any(Option::is_some), x.callbacks.len()) {
                    (true, 1) => "native_1",
                    (true, _) => "native_2",
                    (false, 1) => "unknown_1",
                    (false, _) => "unknown_2",
                },
                callback: callback.into(),
                calls: [range(x.call.span), range(y.call.span)],
                pending: [range(x.pending.span()), range(y.pending.span())],
                join: join::pair(
                    [&x, &y],
                    [original.semantic, candidate.semantic],
                    sources,
                    &checks,
                ),
                checks,
                callbacks: [&x.callbacks, &y.callbacks]
                    .map(|args| args.iter().map(|f| range(f.span)).collect()),
                helper: y.helper.ok_or("missing wrapper")?,
                producers,
            });
        }
        result.sort_unstable_by_key(|r| r.calls[0][0]);
        Ok(result)
    })
}

#[derive(Serialize)]
pub struct CallbackReplacement {
    comma_bytes: [Vec<u32>; 2],
    intermediate_sha256: [String; 2],
    callbacks: [[u32; 2]; 2],
    check: CallbackCheck,
}

fn enclosing_handler<'a>(semantic: &Semantic<'a>, offset: u32) -> Option<&'a Function<'a>> {
    semantic
        .nodes()
        .iter()
        .filter_map(|node| {
            let AstKind::CallExpression(call) = node.kind() else {
                return None;
            };
            call.arguments.iter().find_map(|arg| {
                let Argument::FunctionExpression(f) = arg else {
                    return None;
                };
                (!f.r#async && !f.generator && (f.span.start..f.span.end).contains(&offset))
                    .then_some(f.as_ref())
            })
        })
        .min_by_key(|f| f.span.size())
}

fn locate(
    [original, candidate]: [&str; 2],
    [a, b]: [&Semantic<'_>; 2],
) -> Option<CallbackReplacement> {
    if dynamic(a) || dynamic(b) {
        return None;
    }
    let diff = original
        .bytes()
        .zip(candidate.bytes())
        .position(|(x, y)| x != y)?;
    let offset = u32::try_from(diff).ok()?;
    let left = enclosing_handler(a, offset)?;
    let right = enclosing_handler(b, offset)?;
    if left.span.start != right.span.start
        || original[left.span.end as usize..] != candidate[right.span.end as usize..]
    {
        return None;
    }
    let check = completion::check(
        left,
        right,
        [original, candidate],
        [a.scoping(), b.scoping()],
    );
    if !matches!(
        check,
        CallbackCheck::ProvenEquivalent {
            method: "tail_completion",
            ..
        }
    ) {
        return None;
    }
    Some(CallbackReplacement {
        callbacks: [range(left.span), range(right.span)],
        comma_bytes: Default::default(),
        intermediate_sha256: [original, candidate].map(|s| crate::sha256(s.as_bytes())),
        check,
    })
}

#[doc = "Assumes standard effect-free global undefined lookup and no source reflection.\n# Errors\nRejects malformed or over-budget emitted modules."]
pub fn callback_equivalence(sources: [&str; 2]) -> Result<Option<CallbackReplacement>, String> {
    let [original, candidate] = sources;
    if !sources
        .iter()
        .any(|s| s.contains("return undefined;") || s.contains("return;"))
    {
        return Ok(None);
    }
    if original == candidate {
        return Ok(None);
    }
    bindings::with_binding_identity(sources, locate, |proof, positions| {
        proof.comma_bytes = positions;
    })
}
