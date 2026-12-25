use super::{Index, Plan, Sites, Span, Value, bytes, stable};
use crate::frontend::{application_graph::Files, parse_module};
use oxc_allocator::Allocator;
use oxc_ast::ast::{CallExpression, Declaration, Function, Statement};
use oxc_semantic::Semantic;
use oxc_semantic::SemanticBuilder;
use oxc_span::SourceType;
use std::collections::BTreeSet;

impl Sites {
    pub(super) fn refine(
        &mut self,
        path: &str,
        files: &Files<'_>,
        index: &Index,
        budget: &mut usize,
    ) -> Result<bool, String> {
        let mut plan = Plan::default();
        for &local in self.modules[path].imports.keys() {
            let Some((provider, slot)) = self.locate(path, local, index, budget)? else {
                continue;
            };
            if let Some(&summary) = self.modules[provider].plan.summaries.get(&slot) {
                if plan.helpers.len() >= 64 {
                    return Ok(false);
                }
                plan.helpers.insert(local, (provider.to_owned(), summary));
            }
            let Some(&value) = self.modules[provider].plan.values.get(&slot) else {
                continue;
            };
            if matches!(
                value,
                Value::Text(_) | Value::Number | Value::Record(_) | Value::Dense(_)
            ) {
                if plan.data.len() >= 64 {
                    return Ok(false);
                }
                plan.values.insert(local, value);
                plan.data.push((local, provider.to_owned(), slot));
            }
        }
        if plan.data.is_empty() && plan.helpers.is_empty() {
            return Ok(false);
        }
        let allocator = Allocator::default();
        let parsed = parse_module(
            &allocator,
            files[path].text.ok_or("missing emitted module")?,
            SourceType::mjs(),
        );
        let checked = SemanticBuilder::new_compiler()
            .with_build_nodes(true)
            .build(&parsed.program);
        if parsed.fatal_error || !parsed.diagnostics.is_empty() || !checked.diagnostics.is_empty() {
            return Err(format!("invalid module during startup refinement: {path}"));
        }
        let m = self.modules.get_mut(path).ok_or("missing importer")?;
        let old = std::mem::replace(&mut m.plan, plan);
        m.plan(&checked.semantic);
        if m.plan.failure.is_some() {
            m.plan = old;
            return Ok(false);
        }
        Ok(true)
    }
}

#[derive(Clone, Copy)]
pub(super) struct Summary {
    span: Span,
    arity: usize,
    record: bool,
    outcome: Value,
}

impl Plan {
    pub(super) fn summarize(&mut self, sem: &Semantic<'_>, exported: &BTreeSet<u32>) {
        if self.ready.len() > 128 {
            return;
        }
        let mut remaining = 8192;
        for stmt in &sem.nodes().program().body {
            let Statement::ExportDeclaration(export) = stmt else {
                continue;
            };
            let Declaration::FunctionDeclaration(f) = &export.declaration else {
                continue;
            };
            let Some(slot) = f.id.as_ref().and_then(|id| stable(sem.scoping(), id)) else {
                continue;
            };
            if remaining == 0 || !exported.contains(&slot) || f.params.items.len() > 16 {
                continue;
            }
            if let Some(summary) = self.summary(sem, f, false, &mut remaining).or_else(|| {
                if f.params.items.len() == 1 && remaining > 0 {
                    self.summary(sem, f, true, &mut remaining)
                } else {
                    None
                }
            }) {
                self.summaries.insert(slot, summary);
            }
        }
    }

    fn summary(
        &self,
        sem: &Semantic<'_>,
        f: &Function<'_>,
        record: bool,
        remaining: &mut usize,
    ) -> Option<Summary> {
        let mut frame = Self {
            ready: self.ready.clone(),
            standard: self.standard,
            collections: self.collections,
            browser: self.browser,
            nodes: 8192 - *remaining,
            ..Self::default()
        };
        let arity = f.params.items.len();
        let input = if record {
            Value::Record(65536)
        } else {
            Value::Other
        };
        let result = frame.execute(sem, f, &[input; 16][..arity], 0);
        *remaining = 8192 - frame.nodes;
        let outcome = result?;
        if matches!(
            outcome,
            Value::Other | Value::Function | Value::IfIdentity(_)
        ) {
            return None;
        }
        Some(Summary {
            span: bytes(f.span),
            arity,
            record,
            outcome,
        })
    }

    pub(super) fn imported(
        &mut self,
        sem: &Semantic<'_>,
        c: &CallExpression<'_>,
        slot: u32,
        next: u8,
    ) -> Option<Value> {
        let summary = self.helpers.get(&slot)?.1;
        if c.arguments.len() != summary.arity {
            return None;
        }
        for arg in &c.arguments {
            let value = self.expr(sem, arg.as_expression()?, next)?;
            if summary.record && !matches!(value, Value::Record(_)) {
                return None;
            }
        }
        if self.applications.len() >= 64 {
            return None;
        }
        self.applications.push((
            bytes(c.span),
            self.helpers.get(&slot)?.0.clone(),
            summary.span,
        ));
        Some(summary.outcome)
    }
}
