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
}

#[derive(Clone)]
pub(super) struct Iteration {
    span: Range,
    role: Role,
    receiver: Term,
    literal: Option<Kind>,
    binding: Option<u32>,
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

    pub(super) fn iteration(&mut self, sem: &Semantic<'_>, f: &ForOfStatement<'_>) {
        if let ForStatementLeft::VariableDeclaration(v) = &f.left
            && v.kind == VariableDeclarationKind::Const
            && let [d] = v.declarations.as_slice()
            && let BindingPattern::BindingIdentifier(id) = &d.id
        {
            self.iterated_binding(sem, id, &f.right, bytes(f.span), Role::Iterator);
        }
    }
}

impl Bindings {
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
        for (param, role) in params.items.iter().zip([Role::Value, Role::Index]) {
            if param.initializer.is_none()
                && let BindingPattern::BindingIdentifier(id) = &param.pattern
            {
                self.defs
                    .iterated_binding(sem, id, &m.object, bytes(call.span), role);
            }
        }
        Some(())
    }
}

impl Evaluation<'_> {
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
        if matches!(it.role, Role::Index) {
            let receiver = self.eval(path, &it.receiver, frame, depth + 1)?;
            return Ok(if receiver == "array" {
                "number"
            } else {
                UNKNOWN
            });
        }
        if let Some(kind) = it.literal {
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
        if matches!(it.role, Role::Iterator)
            && self.eval(path, &it.receiver, frame, depth + 1)? == "string"
        {
            return Ok("string");
        }
        Ok(UNKNOWN)
    }
}
