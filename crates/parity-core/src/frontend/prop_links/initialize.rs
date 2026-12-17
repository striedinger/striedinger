mod callee;
use super::{Bytes, Frame, Site, name, range};
use crate::evaluation::Named;
use crate::frontend::emitted_jsx::{constant, exported, stable};
use oxc_ast::ast::{BindingIdentifier, BindingPattern, Expression, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize, PartialEq)]
pub(super) struct Field {
    pub(super) key: String,
    pub(super) slot: Bytes,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) fallback: Option<String>,
}

#[derive(Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub(super) enum Pattern {
    Single(Bytes),
    Record(Vec<Field>),
}

impl Pattern {
    pub(super) fn slots(&self) -> impl Iterator<Item = Bytes> + '_ {
        let (single, fields): (_, &[Field]) = match self {
            Self::Single(slot) => (Some(*slot), &[]),
            Self::Record(fields) => (None, fields),
        };
        single.into_iter().chain(fields.iter().map(|f| f.slot))
    }
}

#[derive(Serialize, PartialEq)]
struct Declaration {
    link: Option<callee::Link>,
    source: Bytes,
    call: Named,
    pattern: Pattern,
}

#[derive(Serialize, PartialEq)]
pub(super) struct Live {
    pub(super) slot: Bytes,
    pub(super) binding: Named,
}

#[derive(Serialize, PartialEq)]
pub(super) struct Plan {
    parameters: Vec<Pattern>,
    declarations: Vec<Declaration>,
    imports: Vec<Live>,
    remainder: Bytes,
}

#[derive(Serialize)]
pub(super) struct Initialization {
    plans: [Plan; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    remaining_fragments: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    remaining_calls: Option<usize>,
}

struct Bindings<'a> {
    sem: &'a Semantic<'a>,
    slots: Vec<Bytes>,
}

impl Bindings<'_> {
    fn slot(&mut self, id: &BindingIdentifier<'_>) -> Option<Bytes> {
        stable(self.sem.scoping(), id)?;
        let slot = range(id.span);
        if self.slots.len() == 64 || self.slots.contains(&slot) {
            return None;
        }
        self.slots.push(slot);
        Some(slot)
    }

    fn pattern(&mut self, pat: &BindingPattern<'_>) -> Option<Pattern> {
        if let BindingPattern::BindingIdentifier(id) = pat {
            return self.slot(id).map(Pattern::Single);
        }
        let BindingPattern::ObjectPattern(obj) = pat else {
            return None;
        };
        if obj.rest.is_some() || obj.properties.len() > 32 {
            return None;
        }
        let mut fields = Vec::new();
        for prop in &obj.properties {
            let (target, fallback) = match &prop.value {
                BindingPattern::AssignmentPattern(a) => {
                    let value = a.right.without_parentheses();
                    if !matches!(
                        value,
                        Expression::StringLiteral(_)
                            | Expression::BooleanLiteral(_)
                            | Expression::NumericLiteral(_)
                            | Expression::NullLiteral(_)
                    ) || value.span().size() > 256
                    {
                        return None;
                    }
                    (
                        &a.left,
                        Some(value.span().source_text(self.sem.source_text()).to_owned()),
                    )
                }
                other => (other, None),
            };
            let BindingPattern::BindingIdentifier(id) = target else {
                return None;
            };
            fields.push(Field {
                key: name(&prop.key)?.to_owned(),
                slot: self.slot(id)?,
                fallback,
            });
        }
        Some(Pattern::Record(fields))
    }

    fn declaration(&mut self, stmt: &Statement<'_>) -> Option<Declaration> {
        let d = constant(stmt)?;
        let Expression::CallExpression(call) = d.init.as_ref()?.without_parentheses() else {
            return None;
        };
        if !call.arguments.is_empty() {
            return None;
        }
        Some(Declaration {
            link: None,
            source: range(stmt.span()),
            call: crate::frontend::evaluation::direct(self.sem, call)?,
            pattern: self.pattern(&d.id)?,
        })
    }
}

pub(super) fn parameters(
    sem: &Semantic<'_>,
    f: &oxc_ast::ast::Function<'_>,
) -> Option<Vec<Pattern>> {
    if f.params.rest.is_some() || f.params.items.len() > 16 {
        return None;
    }
    let mut bound = Bindings {
        sem,
        slots: Vec::new(),
    };
    let mut parameters = Vec::new();
    for p in &f.params.items {
        if p.initializer.is_some() || !p.decorators.is_empty() {
            return None;
        }
        parameters.push(bound.pattern(&p.pattern)?);
    }
    Some(parameters)
}

pub(super) fn lower(sem: &Semantic<'_>, frame: &Frame, boundary: u32) -> Option<Plan> {
    let f = exported(sem.nodes().program()).find(|f| f.span == frame.function)?;
    let parameters = parameters(sem, f)?;
    let mut bound = Bindings {
        sem,
        slots: parameters.iter().flat_map(Pattern::slots).collect(),
    };
    let body = f.body.as_ref()?;
    let mut declarations = Vec::new();
    let mut start = body.span.start + 1;
    for stmt in body.statements.iter().take(8) {
        let before = bound.slots.len();
        let Some(d) = bound.declaration(stmt) else {
            bound.slots.truncate(before);
            break;
        };
        start = d.source[1];
        declarations.push(d);
    }
    let mut used = false;
    let mut imports: Vec<Live> = Vec::new();
    for read in &frame.reads {
        if bound.slots.contains(&read.slot) {
            used = true;
        } else if !imports.iter().any(|i| i.slot == read.slot) {
            if imports.len() == 32 {
                return None;
            }
            imports.push(Live {
                slot: read.slot,
                binding: read.import.clone()?,
            });
        }
    }
    (used && start <= boundary).then_some(Plan {
        parameters,
        declarations,
        imports,
        remainder: [start, boundary],
    })
}

pub(super) fn pair(a: &mut Site, b: &mut Site, mapped: bool) -> Option<Initialization> {
    let x = a.initialization.take()?;
    let y = b.initialization.take()?;
    let (remaining_fragments, remaining_calls) = if mapped {
        if !x
            .declarations
            .iter()
            .map(|d| &d.call)
            .eq(y.declarations.iter().map(|d| &d.call))
            || !x
                .imports
                .iter()
                .map(|i| &i.binding)
                .eq(y.imports.iter().map(|i| &i.binding))
        {
            return None;
        }
        (None, None)
    } else {
        if x != y {
            return None;
        }
        let (fragments, calls) = a.entry.as_ref()?.remaining(x.declarations.len())?;
        (Some(fragments), Some(calls))
    };
    Some(Initialization {
        plans: [x, y],
        remaining_fragments,
        remaining_calls,
    })
}

impl Initialization {
    pub(super) fn resolve(
        &mut self,
        files: [&super::Files<'_>; 2],
        caller: &str,
        budget: &mut usize,
    ) {
        let [a, b] = &mut self.plans;
        for (x, y) in a.declarations.iter_mut().zip(&mut b.declarations) {
            let [left, right] = callee::resolve(files, caller, &x.call, budget);
            x.link = Some(left);
            y.link = Some(right);
        }
    }
}
