use super::super::dispatch::{callback::callback_params, closed::literal_element};
use super::{
    Bindings, Definitions, Evaluation, Expression, Frame, Kind, Range, Semantic, Term, UNKNOWN,
    bytes, read, stable,
};
use oxc_ast::ast::{
    BindingIdentifier, BindingPattern, CallExpression, ForOfStatement, ForStatementLeft,
    VariableDeclarationKind,
};
use oxc_span::GetSpan;

#[derive(Clone, Copy)]
enum Role {
    Index,
    Value,
    Iterator,
    EntryIndex,
    EntryValue,
}

#[derive(Clone)]
pub(super) struct Iteration {
    span: Range,
    role: Role,
    receiver: Term,
    literal: Option<Kind>,
    binding: Option<u32>,
}

impl Iteration {
    pub(super) fn row(&self) -> Option<(Range, u32)> {
        (!matches!(self.role, Role::Index | Role::EntryIndex)).then_some((self.span, self.binding?))
    }
}

impl Definitions {
    fn iterated_binding(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        expr: &Expression<'_>,
        span: Range,
        role: Role,
    ) {
        let Some(slot) = stable(sem.scoping(), id) else {
            return;
        };
        let iteration = Iteration {
            role,
            span,
            receiver: Term::lower(sem, expr),
            literal: literal_element(sem, expr),
            binding: read(sem.scoping(), expr),
        };
        self.constants
            .insert(slot, (bytes(id.span), Term::Iterated(Box::new(iteration))));
    }

    fn columns(
        &mut self,
        sem: &Semantic<'_>,
        pattern: &BindingPattern<'_>,
        receiver: &Expression<'_>,
        span: Range,
    ) {
        let array = read(sem.scoping(), receiver);
        if matches!(
            pattern,
            BindingPattern::ObjectPattern(_) | BindingPattern::ArrayPattern(_)
        ) {
            self.flow.columns.insert(span, Term::lower(sem, receiver));
        }
        let mut column = |binding: &BindingPattern<'_>, key: String, tuple: bool| {
            if let BindingPattern::BindingIdentifier(id) = binding
                && let Some(slot) = stable(sem.scoping(), id)
            {
                self.constants.insert(
                    slot,
                    (bytes(id.span), Term::Column(span, array, key, tuple)),
                );
            }
        };
        match pattern {
            BindingPattern::ArrayPattern(a) => {
                for (i, item) in a.elements.iter().take(64).enumerate() {
                    if let Some(item) = item {
                        column(item, i.to_string(), true);
                    }
                }
            }
            BindingPattern::ObjectPattern(o) => {
                for p in o.properties.iter().take(64) {
                    if let Some(key) = crate::frontend::emitted_jsx::name(&p.key) {
                        column(&p.value, key.to_owned(), false);
                    }
                }
            }
            _ => (),
        }
    }

    pub(super) fn iteration(&mut self, sem: &Semantic<'_>, f: &ForOfStatement<'_>) {
        if let ForStatementLeft::VariableDeclaration(v) = &f.left
            && v.kind == VariableDeclarationKind::Const
            && let [d] = v.declarations.as_slice()
        {
            if let BindingPattern::BindingIdentifier(id) = &d.id {
                self.patterns.match_iteration(sem, id, &f.right);
                self.iterated_binding(sem, id, &f.right, bytes(f.span), Role::Iterator);
            } else if let BindingPattern::ArrayPattern(pattern) = &d.id
                && let Expression::CallExpression(c) = f.right.without_parentheses()
                && !c.optional
                && c.arguments.is_empty()
                && let Expression::StaticMemberExpression(m) = c.callee.without_parentheses()
                && !m.optional
                && m.property.name == "entries"
            {
                for (el, role) in pattern
                    .elements
                    .iter()
                    .zip([Role::EntryIndex, Role::EntryValue])
                {
                    if let Some(BindingPattern::BindingIdentifier(id)) = el {
                        self.iterated_binding(sem, id, &m.object, bytes(f.span), role);
                    }
                }
            } else {
                self.columns(sem, &d.id, &f.right, bytes(f.span));
            }
        }
    }
}

impl Bindings {
    pub(super) fn array_from_callback(
        &mut self,
        sem: &Semantic<'_>,
        call: &CallExpression<'_>,
        source: &Expression<'_>,
        mapper: &Expression<'_>,
    ) {
        if let Some(params) = callback_params(sem, mapper) {
            for (i, param) in params.items.iter().take(2).enumerate() {
                if param.initializer.is_none()
                    && let BindingPattern::BindingIdentifier(id) = &param.pattern
                    && let Some(slot) = stable(sem.scoping(), id)
                {
                    if i == 0 {
                        self.defs.iterated_binding(
                            sem,
                            id,
                            source,
                            bytes(call.span),
                            Role::Iterator,
                        );
                    } else {
                        self.defs.constants.insert(
                            slot,
                            (bytes(call.span), Term::Global(bytes(call.span), "number")),
                        );
                    }
                }
            }
        }
    }

    pub(super) fn iteration_callback(
        &mut self,
        sem: &Semantic<'_>,
        call: &CallExpression<'_>,
    ) -> Option<()> {
        let Expression::StaticMemberExpression(m) = call.callee.without_parentheses() else {
            return None;
        };
        if call.optional
            || m.optional
            || !super::super::dispatch::closed::iterates(m.property.name.as_str())
        {
            return None;
        }
        let [arg] = call.arguments.as_slice() else {
            return None;
        };
        let f = arg.as_expression()?;
        let params = callback_params(sem, f)?;
        if params.items.len() > 2
            || params.rest.is_some()
            || self
                .effects
                .arguments
                .range(f.span().start..f.span().end)
                .next()
                .is_some()
        {
            return None;
        }
        self.defs.flow.traversals.insert(bytes(m.span));
        if self.profile.is_some_and(|p| p.policy.immutable_data)
            && matches!(
                m.property.name.as_str(),
                "map" | "filter" | "find" | "findLast" | "flatMap"
            )
            && let Some(exits) = super::provenance::transform(sem, f)
        {
            self.defs.flow.transforms.insert(bytes(call.span), exits);
        }
        for (param, role) in params.items.iter().zip([Role::Value, Role::Index]) {
            if param.initializer.is_none()
                && let BindingPattern::BindingIdentifier(id) = &param.pattern
            {
                self.defs
                    .iterated_binding(sem, id, &m.object, bytes(call.span), role);
            } else if matches!(role, Role::Value) && param.initializer.is_none() {
                self.defs
                    .columns(sem, &param.pattern, &m.object, bytes(call.span));
            }
        }
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn item_path(
        &mut self,
        path: &str,
        it: &Iteration,
        parts: &[super::origins::Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if matches!(it.role, Role::Index | Role::EntryIndex)
            || !self.record(path, it.span, "collection")?
        {
            return Ok(UNKNOWN);
        }
        let mut chain = vec![super::origins::Part::Each];
        chain.extend_from_slice(parts);
        self.trace_value(path, &it.receiver, &chain, frame, depth + 1)
    }

    pub(super) fn iterated(
        &mut self,
        path: &str,
        it: &Iteration,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let module = &self.sites.modules[path];
        if !module.profile.is_some_and(|p| p.standard_collections)
            || !self.record(path, it.span, "collection")?
        {
            return Ok(UNKNOWN);
        }
        if let Some(slot) = it.binding {
            let key = if matches!(it.role, Role::Index | Role::EntryIndex) {
                "key"
            } else {
                "value"
            };
            if !matches!(it.role, Role::Iterator)
                && let Some(v) = self.stored(path, slot, "map", key, depth)?
            {
                return Ok(v.domain().only().unwrap_or(UNKNOWN));
            }
            if let Some(v) = self.stored(path, slot, "set", "value", depth)? {
                return Ok(v.domain().only().unwrap_or(UNKNOWN));
            }
        }
        if matches!(it.role, Role::Iterator)
            && let Term::Method(m) = &it.receiver
            && matches!(m.name.as_str(), "values" | "keys")
            && let Term::Reference(slot) = m.receiver
        {
            let key = if m.name == "values" { "value" } else { "key" };
            if let Some(v) = self.stored(path, slot, "map", key, depth)? {
                return Ok(v.domain().only().unwrap_or(UNKNOWN));
            }
            return self.stored_kind(path, slot, "set", "value", depth);
        }
        if matches!(it.role, Role::Index | Role::EntryIndex) {
            let receiver = self.eval(path, &it.receiver, frame, depth + 1)?;
            return Ok(if matches!(receiver, "array" | "typed_array") {
                "number"
            } else {
                UNKNOWN
            });
        }
        if let Some(slot) = it.binding
            && matches!(it.role, Role::Iterator | Role::EntryValue)
            && let Some(&(origin, kind)) = module.defs.flow.typed.get(&slot)
            && module.profile.is_some_and(|p| p.standard_globals)
            && self.record(path, origin, "global")?
        {
            return Ok(kind);
        }
        if let Some(kind) = it.literal {
            return Ok(kind);
        }
        if let Some(slot) = it.binding
            && let Some(kind) = self.row_element(path, slot)?
        {
            return Ok(kind);
        }
        if let Some(slot) = it.binding
            && module.profile.is_some_and(|p| p.policy.closed_collections)
        {
            let target = if module.imports.contains_key(&slot) {
                self.sites.locate(path, slot, self.index, self.budget)?
            } else {
                Some((path, slot))
            };
            if let Some((owner, id)) = target
                && let Some((span, kind)) = self.sites.modules[owner].effects.element(id)
                && self.record(owner, span, "closed_element")?
            {
                return Ok(kind);
            }
        }
        if let Some(slot) = it.binding
            && module.defs.parameters.contains_key(&slot)
        {
            let kind = self.parameter(path, slot, "[]")?;
            if kind != UNKNOWN {
                return Ok(kind);
            }
        }
        if matches!(it.role, Role::Iterator)
            && self.eval(path, &it.receiver, frame, depth + 1)? == "string"
        {
            return Ok("string");
        }
        self.trace_value(
            path,
            &it.receiver,
            &[super::origins::Part::Each],
            frame,
            depth + 1,
        )
    }
}

impl Evaluation<'_> {
    pub(super) fn column_path(
        &mut self,
        path: &str,
        term: &Term,
        parts: &[super::origins::Part],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        use super::origins::Part;
        let Term::Column(span, slot, key, tuple) = term else {
            return Ok(UNKNOWN);
        };
        if parts.is_empty()
            && let Some(s) = slot
            && let Some(k) = self.row_column(path, *span, *s, key, *tuple)?
        {
            return Ok(k);
        }
        let Some(receiver) = self.sites.modules[path].defs.flow.columns.get(span) else {
            return Ok(UNKNOWN);
        };
        if !self.record(path, *span, "collection")? {
            return Ok(UNKNOWN);
        }
        if *tuple
            && parts.is_empty()
            && matches!(key.as_str(), "0" | "1")
            && let Some(id) = slot
            && let Some(v) = self.stored(
                path,
                *id,
                "map",
                if key == "0" { "key" } else { "value" },
                depth,
            )?
        {
            return Ok(v.domain().only().unwrap_or(UNKNOWN));
        }
        let column = if *tuple {
            let Ok(i) = key.parse() else {
                return Ok(UNKNOWN);
            };
            Part::Index(i)
        } else {
            Part::Field(key.clone())
        };
        let mut chain = vec![Part::Each, column];
        chain.extend_from_slice(parts);
        self.trace_value(path, receiver, &chain, frame, depth + 1)
    }
}

pub(super) struct Fold {
    accumulator: u32,
    exits: Vec<Term>,
}

impl Bindings {
    pub(super) fn fold_callback(
        &mut self,
        sem: &Semantic<'_>,
        call: &CallExpression<'_>,
    ) -> Option<()> {
        let Expression::StaticMemberExpression(m) = call.callee.without_parentheses() else {
            return None;
        };
        if !matches!(m.property.name.as_str(), "reduce" | "reduceRight")
            || m.optional
            || call.optional
        {
            return None;
        }
        let [arg, initial] = call.arguments.as_slice() else {
            return None;
        };
        initial.as_expression()?;
        let f = arg.as_expression()?;
        let params = callback_params(sem, f)?;
        if params.rest.is_some()
            || params.items.len() > 3
            || self
                .effects
                .arguments
                .range(f.span().start..f.span().end)
                .next()
                .is_some()
        {
            return None;
        }
        let first = params.items.first()?;
        let BindingPattern::BindingIdentifier(id) = &first.pattern else {
            return None;
        };
        let accumulator = stable(sem.scoping(), id)?;
        if first.initializer.is_some() {
            return None;
        }
        let exits = super::provenance::transform(sem, f)?;
        for (param, role) in params.items.iter().skip(1).zip([Role::Value, Role::Index]) {
            if param.initializer.is_none()
                && let BindingPattern::BindingIdentifier(id) = &param.pattern
            {
                self.defs
                    .iterated_binding(sem, id, &m.object, bytes(call.span), role);
            }
        }
        self.defs.flow.traversals.insert(bytes(m.span));
        self.defs
            .flow
            .folds
            .insert(bytes(call.span), Fold { accumulator, exits });
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn fold_values(
        &mut self,
        path: &str,
        m: &super::lower::Method,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<super::values::Values, String> {
        use super::values::Values;
        let Some(fold) = self.sites.modules[path].defs.flow.folds.get(&m.span) else {
            return Ok(Values::Top);
        };
        let Some([_, initial]) = m.arguments.as_deref() else {
            return Ok(Values::Top);
        };
        if !matches!(
            self.eval(path, &m.receiver, frame, depth + 1)?,
            "array" | "typed_array"
        ) || !self.record(path, m.span, "collection")?
            || !self.record(path, m.span, "return")?
        {
            return Ok(Values::Top);
        }
        let mut result = self.values(path, initial, frame, depth + 1)?;
        let mut i = 0;
        while let Values::Set(items, n) = result {
            if i >= n {
                return Ok(result);
            }
            let step = Frame {
                previous: Some((fold.accumulator, items[i])),
                ..Frame::default()
            };
            for t in &fold.exits {
                result = result.join(self.values(path, t, &step, depth + 1)?);
            }
            i += 1;
        }
        Ok(result)
    }
}
