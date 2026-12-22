use super::{Bindings, Data, Index, Sites, read, stable};
use oxc_ast::ast::{BindingPattern, Expression, FormalParameters};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

pub(super) enum Summary {
    Identity(usize),
    Fresh(Data, usize),
    Forward(u32),
}

impl Bindings {
    pub(super) fn summary(
        &mut self,
        sem: &Semantic<'_>,
        slot: u32,
        params: &FormalParameters<'_>,
        output: Option<&Expression<'_>>,
    ) {
        let Some(output) = output else { return };
        if self.effects.dynamic
            || self.profile.is_none()
            || params.rest.is_some()
            || params.items.len() > 16
        {
            return;
        }
        self.effects.adapter(sem, slot, output);
        self.effects.producer(sem, slot, output);
        if params.items.is_empty()
            && let Some(from) = super::framework::request(output)
        {
            self.imports_returned.insert(slot, from);
        }
        let Some(parameters) = params
            .items
            .iter()
            .map(|p| {
                let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                    return None;
                };
                if p.initializer.is_some() {
                    return None;
                }
                stable(sem.scoping(), id)
            })
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        self.effects.key_result(sem, slot, output);
        let rule = if let Some(id) = read(sem.scoping(), output) {
            let Some(i) = parameters.iter().position(|&p| p == id) else {
                return;
            };
            Summary::Identity(i)
        } else if let Expression::CallExpression(call) = output.without_parentheses() {
            let Some(callee) = read(sem.scoping(), &call.callee) else {
                return;
            };
            if call.optional
                || parameters.len() != call.arguments.len()
                || !call.arguments.iter().zip(parameters).all(|(arg, slot)| {
                    arg.as_expression().and_then(|a| read(sem.scoping(), a)) == Some(slot)
                })
            {
                return;
            }
            Summary::Forward(callee)
        } else {
            let data = Data::lower(sem, output, 0);
            if matches!(data, Data::Guarded(_) | Data::Unknown) {
                return;
            }
            Summary::Fresh(data, output.span().size() as usize)
        };
        self.returns.insert(slot, (params.items.len(), rule));
    }
}

type Evidence = Vec<(String, [u32; 2])>;

impl Sites {
    fn substitute(
        &self,
        path: &str,
        data: &mut Data,
        index: &Index,
        budget: &mut usize,
        trace: &mut Evidence,
    ) -> Result<(), String> {
        let Data::Invocation(slot, args) = data else {
            return Ok(());
        };
        let mut slot = *slot;
        let mut path = path;
        let mut arity = args.len();
        for _ in 0..12 {
            *budget = budget.checked_sub(1).ok_or("return flow budget exceeded")?;
            let Some((provider, id)) = self.locate(path, slot, index, budget)? else {
                break;
            };
            let m = &self.modules[provider];
            let Some((params, rule)) = m.returns.get(&id) else {
                break;
            };
            let Some((span, _)) = m.functions.get(&id) else {
                break;
            };
            trace.push((provider.to_owned(), *span));
            match rule {
                Summary::Identity(i) => {
                    *data = if *i < arity {
                        std::mem::replace(&mut args[*i], Data::Unknown)
                    } else {
                        Data::Missing
                    };
                    return Ok(());
                }
                Summary::Fresh(value, cost) => {
                    *budget = budget
                        .checked_sub(*cost)
                        .ok_or("return size budget exceeded")?;
                    *data = value.clone();
                    return Ok(());
                }
                Summary::Forward(next) => {
                    arity = arity.min(*params);
                    slot = *next;
                    path = provider;
                }
            }
        }
        *data = Data::Unknown;
        Ok(())
    }

    pub(super) fn propagate(
        &self,
        path: &str,
        data: &mut Data,
        index: &Index,
        budget: &mut usize,
        trace: &mut Evidence,
    ) -> Result<(), String> {
        match data {
            Data::Invocation(_, args) => {
                for arg in args {
                    self.propagate(path, arg, index, budget, trace)?;
                }
                self.substitute(path, data, index, budget, trace)?;
            }
            Data::Object(fields) => {
                for value in fields.values_mut() {
                    self.propagate(path, value, index, budget, trace)?;
                }
            }
            _ => (),
        }
        Ok(())
    }
}
