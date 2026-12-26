use super::{Effects, Input, Range, Use, Write, bytes, stable};
use oxc_ast::ast::{BindingIdentifier, BindingPattern, Expression, FormalParameters};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

fn parameter<'a>(params: &'a FormalParameters<'a>) -> Option<&'a BindingIdentifier<'a>> {
    let [p] = params.items.as_slice() else {
        return None;
    };
    if params.rest.is_some() || p.initializer.is_some() {
        return None;
    }
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    Some(id)
}

pub(in super::super) fn callback_params<'a>(
    sem: &Semantic<'_>,
    expr: &'a Expression<'a>,
) -> Option<&'a FormalParameters<'a>> {
    match expr.without_parentheses() {
        Expression::ArrowFunctionExpression(f) => Some(&f.params),
        Expression::FunctionExpression(f) if !f.generator => {
            if let Some(id) = &f.id
                && sem
                    .scoping()
                    .get_resolved_references(id.symbol_id.get()?)
                    .next()
                    .is_some()
            {
                return None;
            }
            Some(&f.params)
        }
        _ => None,
    }
}

impl Effects {
    pub(in super::super) fn adapter(
        &mut self,
        sem: &Semantic<'_>,
        slot: u32,
        expr: &Expression<'_>,
    ) -> Option<()> {
        let params = callback_params(sem, expr)?;
        let value = stable(sem.scoping(), parameter(params)?)?;
        let inputs = self.inputs.get(&slot)?;
        let [reference] = inputs.get(&Input::Argument(0))?.as_slice() else {
            return None;
        };
        let span = expr.without_parentheses().span();
        if reference[0] < span.start || reference[1] > span.end {
            return None;
        }
        self.adapters.insert(*reference, value);
        Some(())
    }

    pub(in super::super) fn alias(
        &mut self,
        sem: &Semantic<'_>,
        d: &oxc_ast::ast::VariableDeclarator<'_>,
        id: &BindingIdentifier<'_>,
    ) -> Option<()> {
        let init = d.init.as_ref()?.without_parentheses();
        let value = if let Expression::CallExpression(c) = init
            && self.react_events
            && !c.optional
            && let Expression::Identifier(hook) = c.callee.without_parentheses()
            && crate::frontend::emitted_jsx::named_import(sem, hook)
                == Some(("react", "useEffectEvent"))
            && let [a] = c.arguments.as_slice()
        {
            a.as_expression()?.without_parentheses()
        } else {
            init
        };
        let original = super::read(sem.scoping(), value)?;
        let (decl, input) = self
            .formals
            .get(&original)
            .or_else(|| self.aliases.get(&original))?
            .clone();
        let refs = super::references(sem, id)?;
        self.aliases.insert(id.span.start, (decl, input.clone()));
        self.uses.insert(
            bytes(value.span()),
            Use::Project(bytes(d.span), decl, input, refs),
        );
        Some(())
    }

    pub(in super::super) fn sent(&self, span: Range) -> bool {
        matches!(self.uses.get(&span), Some(Use::Send(..)))
    }

    pub(super) fn forwarded_result(&self, reference: Range, call: Range) -> bool {
        self.adapters.get(&reference).is_some_and(|value| {
            matches!(self.uses.get(&reference), Some(Use::Copy(arg)) if arg == value)
                && self.sent(call)
        })
    }

    pub(super) fn register_callback(
        &mut self,
        sem: &Semantic<'_>,
        expr: &Expression<'_>,
        slot: u32,
        input: Input,
        span: Range,
    ) {
        let expr = expr.without_parentheses();
        if let Expression::ConditionalExpression(c) = expr {
            for arm in [&c.consequent, &c.alternate] {
                let arm = arm.without_parentheses();
                if matches!(arm, Expression::Identifier(_)) {
                    self.uses
                        .insert(bytes(arm.span()), Use::Send(slot, input.clone(), span));
                }
            }
            return;
        }
        let pos = bytes(expr.span());
        if let Some(params) = callback_params(sem, expr)
            && let Some(id) = parameter(params)
            && let Some(param) = stable(sem.scoping(), id)
        {
            self.callbacks.insert(param, pos);
        } else if !matches!(
            expr,
            Expression::Identifier(_) | Expression::CallExpression(_)
        ) {
            return;
        }
        self.uses.entry(pos).or_insert(Use::Send(slot, input, span));
    }
}

impl Write {
    pub(in super::super) fn origins(&self) -> impl Iterator<Item = (&str, Range, &'static str)> {
        self.via.iter().map(|hop| {
            let rule = match hop.input {
                Input::Argument(_) => "callback",
                Input::Prop(_) | Input::Result(_) => "handler",
            };
            (hop.provider.as_str(), hop.reference, rule)
        })
    }
}
