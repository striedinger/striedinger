use super::{Bytes, exported, range, stable};
use crate::{
    evaluation::Named,
    frontend::emitted_jsx::{constant, named_import},
    sha256,
};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Function, IdentifierReference, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;

#[derive(Serialize, PartialEq, Clone)]
#[serde(rename_all = "snake_case")]
enum Target {
    Local(Bytes),
    Imported(Named),
    Module {
        declaration_sha256: String,
        offset: u32,
    },
    Global,
}

#[derive(Serialize, PartialEq, Clone)]
struct Capture {
    name: String,
    target: Target,
}

#[derive(Serialize, PartialEq, Clone)]
pub(super) struct Declaration {
    pub(super) slot: Bytes,
    pub(super) source: Bytes,
    name: String,
    code_sha256: String,
    arity: usize,
    asynchronous: bool,
    captures: Vec<Capture>,
}

#[derive(Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
enum Kind {
    Parameter,
    Constant,
    Function,
}

#[derive(Serialize)]
pub(super) struct Origin {
    pub(super) slot: Bytes,
    kind: Kind,
    index: usize,
    offset: u32,
    declaration_sha256: String,
}

#[derive(Serialize)]
pub(super) struct Layout {
    export: String,
    pub(super) locals: Vec<Origin>,
    pub(super) functions: Vec<Declaration>,
}

fn identifies(pattern: &BindingPattern<'_>, slot: Span) -> bool {
    pattern.span().contains_inclusive(slot)
        && pattern
            .get_binding_identifiers()
            .iter()
            .any(|b| b.span == slot)
}

fn origin(outer: &Function<'_>, slot: Span, text: &str) -> Option<Origin> {
    let build = |kind, index, span: Span| Origin {
        slot: range(slot),
        kind,
        index,
        offset: slot.start - span.start,
        declaration_sha256: sha256(span.source_text(text).as_bytes()),
    };
    for (i, p) in outer.params.items.iter().enumerate() {
        if identifies(&p.pattern, slot) {
            return Some(build(Kind::Parameter, i, p.span));
        }
    }
    for (i, stmt) in outer.body.as_ref()?.statements.iter().enumerate() {
        if stmt.span().contains_inclusive(slot) {
            if let Statement::FunctionDeclaration(f) = stmt {
                return (f.id.as_ref()?.span == slot).then(|| build(Kind::Function, i, f.span));
            }
            let d = constant(stmt)?;
            return identifies(&d.id, slot).then(|| build(Kind::Constant, i, d.span));
        }
    }
    None
}

enum Resolution {
    Internal,
    Free(Target),
}

fn resolve(
    sem: &Semantic<'_>,
    outer: &Function<'_>,
    function: &Declaration,
    locals: &mut Vec<Origin>,
    id: &IdentifierReference<'_>,
) -> Option<Resolution> {
    let scope = sem.scoping();
    let reference = scope.get_reference(id.reference_id.get()?);
    if id.name == "arguments" || id.name.len() > 256 {
        return None;
    }
    let Some(symbol) = reference.symbol_id() else {
        return (!reference.is_write()).then_some(Resolution::Free(Target::Global));
    };
    let span = scope.symbol_span(symbol);
    if function.source[0] <= span.start
        && span.end <= function.source[1]
        && range(span) != function.slot
    {
        return Some(Resolution::Internal);
    }
    if reference.is_write() || !scope.symbol_redeclarations(symbol).is_empty() {
        return None;
    }
    if !outer.span.contains_inclusive(span) {
        if let Some(binding) = named_import(sem, id) {
            return Some(Resolution::Free(Target::Imported(Named::new(binding)?)));
        }
        if scope.symbol_scope_id(symbol) != scope.root_scope_id()
            || scope
                .get_resolved_references(symbol)
                .any(oxc_semantic::Reference::is_write)
        {
            return None;
        }
        let node = sem.symbol_declaration(symbol);
        let declaration = match node.kind() {
            AstKind::Function(f) if f.id.as_ref()?.span == span => f.span,
            AstKind::VariableDeclarator(d) if identifies(&d.id, span) => {
                let AstKind::VariableDeclaration(group) = sem.nodes().parent_kind(node.id()) else {
                    return None;
                };
                if group.kind != oxc_ast::ast::VariableDeclarationKind::Const {
                    return None;
                }
                group.span
            }
            _ => return None,
        };
        return Some(Resolution::Free(Target::Module {
            declaration_sha256: sha256(declaration.source_text(sem.source_text()).as_bytes()),
            offset: span.start - declaration.start,
        }));
    }
    let slot = range(span);
    if !locals.iter().any(|x| x.slot == slot) {
        if scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
        {
            return None;
        }
        locals.push(origin(outer, span, sem.source_text())?);
    }
    Some(Resolution::Free(Target::Local(slot)))
}

fn declaration(sem: &Semantic<'_>, f: &Function<'_>) -> Option<Declaration> {
    let id = f.id.as_ref()?;
    stable(sem.scoping(), id)?;
    if f.generator
        || f.body.is_none()
        || f.span.size() > 8192
        || id.name.len() > 256
        || f.params.rest.is_some()
        || f.params.items.len() > 8
        || f.params.items.iter().any(|p| {
            p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
    {
        return None;
    }
    Some(Declaration {
        slot: range(id.span),
        source: range(f.span),
        name: id.name.to_string(),
        code_sha256: sha256(f.span.source_text(sem.source_text()).as_bytes()),
        arity: f.params.items.len(),
        asynchronous: f.r#async,
        captures: Vec::new(),
    })
}

impl Layout {
    pub(super) fn lower(sem: &Semantic<'_>, call: Span) -> Option<Self> {
        let outer = exported(sem.nodes().program()).find(|f| f.span.contains_inclusive(call))?;
        let id = outer.id.as_ref()?;
        if outer.r#async || id.name.len() > 256 {
            return None;
        }
        stable(sem.scoping(), id)?;
        let mut functions = Vec::new();
        for stmt in &outer.body.as_ref()?.statements {
            if let Statement::FunctionDeclaration(f) = stmt {
                if functions.len() == 16 {
                    return None;
                }
                functions.push(declaration(sem, f)?);
            }
        }
        if functions.is_empty() {
            return None;
        }
        let mut locals = Vec::new();
        let mut remaining = 64usize;
        for node in sem.nodes().iter() {
            let AstKind::IdentifierReference(id) = node.kind() else {
                continue;
            };
            let i = functions.partition_point(|f| f.source[1] <= id.span.start);
            let Some(f) = functions
                .get_mut(i)
                .filter(|f| f.source[0] <= id.span.start)
            else {
                continue;
            };
            let Resolution::Free(target) = resolve(sem, outer, f, &mut locals, id)? else {
                continue;
            };
            if let Some(prev) = f.captures.iter().find(|c| c.name == id.name.as_str()) {
                if prev.target != target {
                    return None;
                }
            } else {
                remaining = remaining.checked_sub(1)?;
                f.captures.push(Capture {
                    name: id.name.to_string(),
                    target,
                });
            }
        }
        Some(Self {
            export: id.name.to_string(),
            locals,
            functions,
        })
    }

    fn same(&self, other: &Self, sources: [&str; 2]) -> bool {
        if self.export != other.export
            || self.functions.len() != other.functions.len()
            || self.locals.len() != other.locals.len()
        {
            return false;
        }
        let pairs = || self.locals.iter().zip(&other.locals);
        if !pairs().all(|(a, b)| {
            a.kind == b.kind
                && a.index == b.index
                && a.offset == b.offset
                && a.declaration_sha256 == b.declaration_sha256
        }) {
            return false;
        }
        let text = |i: usize, [start, end]: Bytes| &sources[i][start as usize..end as usize];
        self.functions.iter().zip(&other.functions).all(|(a, b)| {
            text(0, a.source) == text(1, b.source)
                && a.captures.len() == b.captures.len()
                && a.captures.iter().zip(&b.captures).all(|(x, y)| {
                    x.name == y.name
                        && match (&x.target, &y.target) {
                            (Target::Local(i), Target::Local(j)) => {
                                pairs().any(|(p, q)| p.slot == *i && q.slot == *j)
                            }
                            _ => x.target == y.target,
                        }
                })
        })
    }

    pub(super) fn pair(a: Option<Self>, b: Option<Self>, sources: [&str; 2]) -> Option<[Self; 2]> {
        let (x, y) = (a?, b?);
        x.same(&y, sources).then_some([x, y])
    }
}
