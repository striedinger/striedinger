use super::{Bindings, Evaluation, Frame, Kind, Range, Term, UNKNOWN, bytes, stable};
use crate::frontend::emitted_jsx::{fields, name};
use oxc_ast::ast::{BindingPattern, CallExpression, Expression, FormalParameters};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

pub(super) fn ordinary(key: &str) -> bool {
    !matches!(
        key,
        "children"
            | "key"
            | "ref"
            | "__self"
            | "__source"
            | "__proto__"
            | "constructor"
            | "toString"
            | "valueOf"
            | "hasOwnProperty"
            | "propertyIsEnumerable"
            | "isPrototypeOf"
            | "toLocaleString"
            | "__defineGetter__"
            | "__defineSetter__"
            | "__lookupGetter__"
            | "__lookupSetter__"
    )
}

#[derive(Clone, Copy)]
pub(super) enum Read<'a> {
    Field(&'a str, &'a std::collections::BTreeSet<String>),
    Path(&'a [super::origins::Part]),
    Default(Range, &'a Term),
}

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
        if let BindingPattern::BindingIdentifier(id) = &param.pattern
            && let Some(dest) = stable(sem.scoping(), id)
        {
            self.defs.prop_objects.insert(dest, slot);
            return;
        }
        let BindingPattern::ObjectPattern(pattern) = &param.pattern else {
            return;
        };
        if pattern.properties.len() > 64 {
            return;
        }
        for prop in &pattern.properties {
            if let BindingPattern::AssignmentPattern(a) = &prop.value
                && let BindingPattern::BindingIdentifier(id) = &a.left
                && let Some(dest) = stable(sem.scoping(), id)
                && let Some(key) = name(&prop.key)
                && ordinary(key)
            {
                self.defs.prop_defaults.insert(
                    dest,
                    (
                        slot,
                        key.to_owned(),
                        bytes(a.right.span()),
                        Term::lower(sem, &a.right),
                    ),
                );
            }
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
            for (&key, expr) in &values {
                if self.profile.is_some_and(|p| p.policy.closed_collections)
                    && ordinary(key)
                    && let Expression::Identifier(id) = expr.without_parentheses()
                    && let Some(reference) = id.reference_id.get()
                    && let Some(sym) = sem.scoping().get_reference(reference).symbol_id()
                    && sem.scoping().get_resolved_references(sym).take(2).count() == 1
                {
                    let slot = sem.scoping().symbol_span(sym).start;
                    self.defs
                        .flow
                        .prop_uses
                        .insert(slot, (bytes(call.span), key.to_owned()));
                }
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
        field: Option<Read<'_>>,
        depth: u8,
    ) -> Result<Kind, String> {
        let m = &self.sites.modules[path];
        let Some((callers, rule)) = m.prop_inputs(component) else {
            return Ok(UNKNOWN);
        };
        let mut result = None;
        for (caller, call) in callers {
            let Some(config) = self.sites.modules[caller].defs.configs.get(call) else {
                return Ok(UNKNOWN);
            };
            let missing = (*call, Term::Value("undefined"));
            let (span, term) = match config.get(key) {
                Some(value) => value,
                None if matches!(field, Some(Read::Default(..)))
                    && m.profile.is_some_and(|p| p.policy.immutable_data)
                    && self.record(caller, *call, "immutable_data")? =>
                {
                    &missing
                }
                None => return Ok(UNKNOWN),
            };
            if self.index[caller]
                .barriers
                .contains("noncanonical_jsx_runtime")
                || !self.record(caller, *span, rule)?
            {
                return Ok(UNKNOWN);
            }
            let ty = if let Some(Read::Path(parts)) = field {
                if !self.record(caller, *span, "immutable_data")? {
                    return Ok(UNKNOWN);
                }
                self.trace_value(caller, term, parts, &Frame::default(), depth + 1)?
            } else if let Some(Read::Field(name, keys)) = field {
                if !self.record(caller, *span, "immutable_data")? {
                    return Ok(UNKNOWN);
                }
                self.project_result(caller, term, name, Some(keys), &Frame::default(), depth + 1)?
            } else {
                self.eval(caller, term, &Frame::default(), depth + 1)?
            };
            let ty = if ty == "undefined"
                && let Some(Read::Default(at, value)) = field
            {
                if !self.record(path, at, "binding")? {
                    return Ok(UNKNOWN);
                }
                self.eval(path, value, &Frame::default(), depth + 1)?
            } else {
                ty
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
impl super::Definitions {
    pub(in super::super) fn default_components(&self) -> impl Iterator<Item = &u32> {
        self.prop_defaults.values().map(|(slot, ..)| slot)
    }
}

type Deliveries<'a> = (&'a [(String, Range)], Kind);

impl Bindings {
    pub(super) fn prop_inputs(&self, component: u32) -> Option<Deliveries<'_>> {
        let direct = self.forwarded.callers(component);
        if self.profile.is_some_and(|p| p.policy.immutable_data) {
            let inputs = self.forwarded.immutable_callers(component);
            let rule = if inputs == direct {
                "prop"
            } else {
                "immutable_data"
            };
            return Some((inputs?, rule));
        }
        Some((direct?, "prop"))
    }
}
