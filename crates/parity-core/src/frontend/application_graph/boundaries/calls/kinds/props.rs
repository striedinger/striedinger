use super::{Bindings, Evaluation, Frame, Kind, Range, Term, UNKNOWN, bytes, stable};
use crate::frontend::emitted_jsx::{fields, name};
use oxc_ast::ast::{BindingPattern, CallExpression, Expression, FormalParameters};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

impl Bindings {
    pub(in super::super) fn prop_parameters(
        &mut self,
        sem: &Semantic<'_>,
        slot: u32,
        params: &FormalParameters<'_>,
    ) {
        if self.effects.dynamic || !self.profile.is_some_and(|p| p.closed_jsx) {
            return;
        }
        let [param] = params.items.as_slice() else {
            return;
        };
        if param.initializer.is_some() || params.rest.is_some() {
            return;
        }
        let BindingPattern::ObjectPattern(pattern) = &param.pattern else {
            return;
        };
        if pattern.properties.len() > 64 {
            return;
        }
        for prop in &pattern.properties {
            if let BindingPattern::BindingIdentifier(id) = &prop.value
                && let Some(key) = name(&prop.key)
                && !matches!(key, "children" | "key" | "ref" | "__self" | "__source")
                && let Some(dest) = stable(sem.scoping(), id)
            {
                self.defs.props.insert(dest, (slot, key.to_owned()));
            }
        }
    }

    pub(in super::super) fn prop_values(&mut self, sem: &Semantic<'_>, call: &CallExpression<'_>) {
        if self.effects.dynamic || !self.profile.is_some_and(|p| p.closed_jsx) {
            return;
        }
        let Some(Expression::ObjectExpression(obj)) = call
            .arguments
            .get(1)
            .and_then(|v| v.as_expression())
            .map(Expression::without_parentheses)
        else {
            return;
        };
        if obj.properties.len() > 64 {
            return;
        }
        let Some(values) = fields(obj).filter(|m| m.len() == obj.properties.len()) else {
            return;
        };
        if self.profile.is_some_and(|p| p.policy.immutable_data) {
            for expr in values.values() {
                self.defs.dictionaries.prop(sem, expr);
            }
        }
        let terms = values
            .into_iter()
            .map(|(key, v)| (key.to_owned(), (bytes(v.span()), Term::lower(sem, v))))
            .collect();
        self.defs.configs.insert(bytes(call.span), terms);
    }
}

impl Evaluation<'_> {
    pub(super) fn prop(
        &mut self,
        path: &str,
        component: u32,
        key: &str,
        field: Option<(&str, &std::collections::BTreeSet<String>)>,
        depth: u8,
    ) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        let (callers, rule) = if m.profile.is_some_and(|p| p.policy.immutable_data) {
            let inputs = m.forwarded.immutable_callers(component);
            let rule = if inputs == m.forwarded.callers(component) {
                "prop"
            } else {
                "immutable_data"
            };
            (inputs, rule)
        } else {
            (m.forwarded.callers(component), "prop")
        };
        let Some(callers) = callers else {
            return Ok(UNKNOWN);
        };
        let mut result = None;
        for (caller, call) in callers {
            let Some((span, term)) = self.sites.modules[caller]
                .defs
                .configs
                .get(call)
                .and_then(|props| props.get(key))
            else {
                return Ok(UNKNOWN);
            };
            if self.index[caller]
                .barriers
                .contains("noncanonical_jsx_runtime")
                || !self.record(caller, *span, rule)?
            {
                return Ok(UNKNOWN);
            }
            let ty = if let Some((name, keys)) = field {
                if !self.record(caller, *span, "immutable_data")? {
                    return Ok(UNKNOWN);
                }
                self.project_result(caller, term, name, Some(keys), &Frame::default(), depth + 1)?
            } else {
                self.eval(caller, term, &Frame::default(), depth + 1)?
            };
            if ty == UNKNOWN || result.is_some_and(|prior| prior != ty) {
                return Ok(UNKNOWN);
            }
            result = Some(ty);
        }
        Ok(result.unwrap_or(UNKNOWN))
    }
}

pub(super) type Config = super::BTreeMap<String, (Range, Term)>;
