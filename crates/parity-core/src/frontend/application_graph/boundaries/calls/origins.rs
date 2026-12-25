mod history;
mod keys;
mod records;

use super::{
    BTreeMap, Bindings, Index, Sites, bytes,
    dispatch::{collection, mapped},
    read, stable,
};
use crate::frontend::emitted_jsx::fields;
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, BindingPattern, CallExpression, Expression, Function, Statement,
        VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use std::collections::BTreeSet;

type Range = [u32; 2];
type Names = BTreeSet<String>;

#[derive(Default)]
pub(super) struct Facts {
    calls: BTreeMap<u32, records::Call>,
    returns: BTreeMap<u32, records::Record>,
    pending: Vec<keys::Lookup>,
    pub(super) selected: BTreeMap<u32, Range>,
    pub(super) filtered: BTreeMap<u32, Range>,
    pub(super) histories: BTreeMap<u32, history::History>,
}

pub(super) struct Field {
    pub(super) span: Range,
    value: Value,
}

enum Value {
    Strings(Names),
    String,
    Slot(u32),
    Array,
    Method,
    Unknown,
}

impl Field {
    pub(super) fn primitive(&self) -> Option<&'static str> {
        matches!(self.value, Value::Strings(_) | Value::String).then_some("string")
    }
}

fn binding<'a>(
    sem: &Semantic<'a>,
    e: &Expression<'_>,
) -> Option<(&'a BindingIdentifier<'a>, &'a Expression<'a>)> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let scope = sem.scoping();
    let sym = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    let node = sem.symbol_declaration(sym);
    let AstKind::VariableDeclarator(decl) = node.kind() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(b) = &decl.id else {
        return None;
    };
    if !matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        || stable(scope, b)? != scope.symbol_span(sym).start
    {
        return None;
    }
    Some((b, decl.init.as_ref()?.without_parentheses()))
}

pub(super) fn find_binding(sem: &Semantic<'_>, e: &Expression<'_>) -> bool {
    let Some((_, Expression::CallExpression(call))) = binding(sem, e) else {
        return false;
    };
    mapped::callee(sem, call, "find").is_some()
}

impl Bindings {
    pub(super) fn collect_origins(&mut self, sem: &Semantic<'_>) {
        if self.effects.dynamic
            || !self.profile.is_some_and(|p| {
                p.standard_globals && p.standard_collections && p.policy.closed_collections
            })
        {
            return;
        }
        let mut context = records::Context::default();
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::ThisExpression(e) => {
                    context.this.insert(e.span.start);
                }
                AstKind::ReturnStatement(_) => {
                    if let Some(AstKind::Function(f)) =
                        sem.nodes().ancestor_kinds(node.id()).find(|k| {
                            matches!(
                                k,
                                AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
                            )
                        })
                    {
                        *context.returns.entry(f.span.start).or_default() += 1;
                    }
                }
                _ => (),
            }
        }
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::Function(f) if f.is_declaration() && !f.generator => {
                    if let Some(slot) = f.id.as_ref().and_then(|id| stable(sem.scoping(), id))
                        && self.functions.contains_key(&slot)
                        && let Some(record) = context.returned(self, sem, f)
                    {
                        self.origins.returns.insert(slot, record);
                    }
                }
                AstKind::VariableDeclarator(decl) if matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) =>
                {
                    let BindingPattern::BindingIdentifier(id) = &decl.id else {
                        continue;
                    };
                    let Some(e) = decl.init.as_ref().map(Expression::without_parentheses) else {
                        continue;
                    };
                    if !matches!(
                        e,
                        Expression::CallExpression(_)
                            | Expression::AwaitExpression(_)
                            | Expression::LogicalExpression(_)
                    ) {
                        continue;
                    }
                    let Some(slot) = stable(sem.scoping(), id) else {
                        continue;
                    };
                    if self.effects.exports.contains(&slot) {
                        continue;
                    }
                    if let Some(history) = history::History::lower(self, sem, id, e) {
                        self.origins.histories.insert(slot, history);
                    }
                    if let Some(call) = records::Call::lower(self, sem, id, e) {
                        self.origins.calls.insert(slot, call);
                    }
                    if let Some(lookup) = keys::Lookup::lower(self, sem, id, e) {
                        self.origins.pending.push(lookup);
                    }
                }
                _ => (),
            }
        }
    }
}

impl Sites {
    pub(super) fn record_field<'a>(
        &'a self,
        path: &'a str,
        id: u32,
        key: &str,
        index: &'a Index,
        budget: &mut usize,
    ) -> Result<Option<(&'a str, Range, &'a Field)>, String> {
        let Some(call) = self.modules[path].origins.calls.get(&id) else {
            return Ok(None);
        };
        let Some((owner, slot)) = self.locate(path, call.target, index, budget)? else {
            return Ok(None);
        };
        let Some(record) = self.modules[owner].origins.returns.get(&slot) else {
            return Ok(None);
        };
        if !record.accepts(call) {
            return Ok(None);
        }
        Ok(record
            .fields
            .get(key)
            .map(|field| (owner, record.span, field)))
    }

    pub(super) fn record_array<'a>(
        &'a self,
        path: &'a str,
        id: u32,
        key: &str,
        index: &'a Index,
        budget: &mut usize,
    ) -> Result<Option<(&'a str, Range, Range)>, String> {
        let Some((provider, span, field)) = self.record_field(path, id, key, index, budget)? else {
            return Ok(None);
        };
        let origin = match field.value {
            Value::Array => field.span,
            Value::Slot(slot) => {
                let Some(range) = self.modules[provider].defs.array(slot) else {
                    return Ok(None);
                };
                range
            }
            _ => return Ok(None),
        };
        Ok(Some((provider, span, origin)))
    }
}
