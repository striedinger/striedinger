use super::{Context, Scalar, Tree, Update};
use oxc_ast::ast::{
    ArrowFunctionBody, ArrowFunctionExpression, BindingPattern, CallExpression, Expression,
    Statement, VariableDeclaration, VariableDeclarationKind,
};

impl Tree {
    pub(super) fn static_events(&self, conditional: bool) -> bool {
        match self {
            Self::Leaf(_) => true,
            Self::Choice(_, a, b) => a.static_events(true) && b.static_events(true),
            Self::Element {
                attributes,
                children,
                ..
            } => {
                (!conditional
                    || !attributes
                        .iter()
                        .any(|(_, v)| matches!(v, Scalar::Handler(_))))
                    && children
                        .iter()
                        .all(|child| child.static_events(conditional))
            }
        }
    }
}

impl Scalar {
    fn covered_by(&self, dependencies: &[Self]) -> bool {
        match self {
            Self::Local(_) | Self::State(_) | Self::Prop(_) => dependencies.contains(self),
            Self::Choice(test, a, b) => {
                test.covered_by(dependencies)
                    && a.covered_by(dependencies)
                    && b.covered_by(dependencies)
            }
            Self::Not(a) | Self::StringTest { value: a, .. } => a.covered_by(dependencies),
            Self::And(a, b) | Self::Or(a, b) | Self::Coalesce(a, b) | Self::Equal(a, b) => {
                a.covered_by(dependencies) && b.covered_by(dependencies)
            }
            Self::Null | Self::Undefined | Self::Integer(_) | Self::Boolean(_) | Self::Text(_) => {
                true
            }
            Self::Handler(_) | Self::Pending => false,
        }
    }
}

fn arrow<'a, 'b>(
    expr: &'b Expression<'a>,
    arity: usize,
) -> Result<&'b ArrowFunctionExpression<'a>, String> {
    let Expression::ArrowFunctionExpression(f) = expr else {
        return Err("expected inline arrow".into());
    };
    if f.r#async
        || f.params.rest.is_some()
        || f.params.items.len() != arity
        || f.params
            .items
            .iter()
            .any(|p| p.initializer.is_some() || !p.decorators.is_empty())
    {
        return Err("unsupported hook callback signature".into());
    }
    Ok(f)
}

fn returned<'a, 'b>(f: &'b ArrowFunctionExpression<'a>) -> Result<&'b Expression<'a>, String> {
    if let ArrowFunctionBody::FunctionBody(body) = &f.body {
        if body.directives.is_empty()
            && let [Statement::ReturnStatement(r)] = &body.statements[..]
            && let Some(value) = &r.argument
        {
            return Ok(value);
        }
        return Err("expected single pure return".into());
    }
    f.body
        .as_expression()
        .ok_or_else(|| "expected expression body".into())
}

impl Context<'_> {
    fn hook(&self, call: &CallExpression<'_>, expected: &str) -> Result<(), String> {
        let Expression::Identifier(id) = &call.callee else {
            return Err("expected a direct hook import".into());
        };
        if !call.optional
            && let Some((module, export)) = self.imports.get(id.name.as_str())
            && module == "react"
            && export == expected
            && let Some(symbol) = self.scope.get_root_binding(id.name)
            && self.scope.symbol_flags(symbol).is_import()
            && let Some(reference) = id.reference_id.get()
            && self.scope.get_reference(reference).symbol_id() == Some(symbol)
            && !self
                .scope
                .get_resolved_references(symbol)
                .any(oxc_semantic::Reference::is_write)
        {
            return Ok(());
        }
        Err(format!("expected unshadowed React {expected}"))
    }

    pub(super) fn declaration(&mut self, decl: &VariableDeclaration<'_>) -> Result<(), String> {
        if decl.kind != VariableDeclarationKind::Const || decl.declare {
            return Err("only initialized JSX constants supported".into());
        }
        for item in &decl.declarations {
            self.budget(1)?;
            let init = item.init.as_ref().ok_or("missing JSX initializer")?;
            match &item.id {
                BindingPattern::BindingIdentifier(id) if id.name.len() <= 256 => {
                    if matches!(init, Expression::ArrowFunctionExpression(_)) {
                        let updates = self.handler(init)?;
                        self.bindings.handlers.insert(id.name.to_string(), updates);
                        continue;
                    }
                    let value = if let Expression::CallExpression(call) = init {
                        self.memo(call)?
                    } else {
                        self.scalar(init, 1)?
                    };
                    let index = self.bindings.locals.len();
                    self.bindings.locals.push(value);
                    self.bindings
                        .values
                        .insert(id.name.to_string(), Scalar::Local(index));
                }
                BindingPattern::ArrayPattern(pattern) if pattern.rest.is_none() => {
                    let [
                        Some(BindingPattern::BindingIdentifier(value)),
                        Some(BindingPattern::BindingIdentifier(setter)),
                    ] = &pattern.elements[..]
                    else {
                        return Err("expected state and setter bindings".into());
                    };
                    let Expression::CallExpression(call) = init else {
                        return Err("expected useState initializer".into());
                    };
                    self.hook(call, "useState")?;
                    let [argument] = &call.arguments[..] else {
                        return Err("expected one state initializer".into());
                    };
                    let expr = argument.as_expression().ok_or("state spread unsupported")?;
                    let expr = if matches!(expr, Expression::ArrowFunctionExpression(_)) {
                        returned(arrow(expr, 0)?)?
                    } else {
                        expr
                    };
                    let initial = self.scalar(expr, 1)?;
                    if !matches!(
                        initial,
                        Scalar::Boolean(_) | Scalar::Integer(_) | Scalar::Null | Scalar::Text(_)
                    ) {
                        return Err("state must start with a primitive literal".into());
                    }
                    let slot = self.bindings.initial.len();
                    if slot >= 4 || value.name.len() > 256 || setter.name.len() > 256 {
                        return Err("JSX state budget exceeded".into());
                    }
                    self.bindings.initial.push(initial);
                    self.bindings
                        .values
                        .insert(value.name.to_string(), Scalar::State(slot));
                    self.bindings.setters.insert(setter.name.to_string(), slot);
                }
                _ => return Err("unsupported JSX binding".into()),
            }
        }
        Ok(())
    }

    fn memo(&mut self, call: &CallExpression<'_>) -> Result<Scalar, String> {
        self.hook(call, "useMemo")?;
        let [compute, deps] = &call.arguments[..] else {
            return Err("expected memo calculation and dependencies".into());
        };
        let f = arrow(compute.as_expression().ok_or("invalid memo callback")?, 0)?;
        let value = self.scalar(returned(f)?, 1)?;
        let Some(Expression::ArrayExpression(array)) = deps.as_expression() else {
            return Err("expected explicit memo dependencies".into());
        };
        let mut dependencies = Vec::new();
        for item in &array.elements {
            let dep = self.scalar(item.as_expression().ok_or("invalid memo dependency")?, 1)?;
            if !matches!(dep, Scalar::Prop(_) | Scalar::Local(_) | Scalar::State(_)) {
                return Err("memo requires direct scalar dependencies".into());
            }
            dependencies.push(dep);
        }
        if !value.covered_by(&dependencies) {
            return Err("incomplete useMemo dependencies".into());
        }
        Ok(value)
    }

    pub(super) fn event(&mut self, expr: &Expression<'_>) -> Result<Scalar, String> {
        let index = self.bindings.events.len();
        if index >= 8 {
            return Err("click target budget exceeded".into());
        }
        let updates = if let Expression::Identifier(id) = expr {
            self.bindings
                .handlers
                .get(id.name.as_str())
                .ok_or("unknown click handler")?
                .clone()
        } else {
            self.handler(expr)?
        };
        self.bindings.events.push(updates);
        Ok(Scalar::Handler(index))
    }

    fn handler(&mut self, expr: &Expression<'_>) -> Result<Vec<Update>, String> {
        let f = arrow(expr, 0)?;
        if let ArrowFunctionBody::FunctionBody(body) = &f.body {
            if !body.directives.is_empty() || !(1..=8).contains(&body.statements.len()) {
                return Err("expected one to eight updates per event".into());
            }
            body.statements
                .iter()
                .map(|s| match s {
                    Statement::ExpressionStatement(statement) => self.update(&statement.expression),
                    _ => Err("expected setter statement".into()),
                })
                .collect()
        } else {
            Ok(vec![self.update(returned(f)?)?])
        }
    }

    fn update(&mut self, expr: &Expression<'_>) -> Result<Update, String> {
        let Expression::CallExpression(call) = expr else {
            return Err("expected direct setter call".into());
        };
        let (Expression::Identifier(id), [argument], false) =
            (&call.callee, &call.arguments[..], call.optional)
        else {
            return Err("unsupported setter arguments".into());
        };
        let slot = *self
            .bindings
            .setters
            .get(id.name.as_str())
            .ok_or("unknown setter")?;
        let argument = argument
            .as_expression()
            .ok_or("setter spread unsupported")?;
        let value = if matches!(argument, Expression::ArrowFunctionExpression(_)) {
            let f = arrow(argument, 1)?;
            let BindingPattern::BindingIdentifier(param) = &f.params.items[0].pattern else {
                return Err("expected pending state binding".into());
            };
            if self.root.as_deref() == Some(param.name.as_str()) || param.name.len() > 256 {
                return Err("unsupported updater binding".into());
            }
            self.bindings.pending = Some(param.name.to_string());
            let result = self.scalar(returned(f)?, 1)?;
            self.bindings.pending = None;
            result
        } else {
            self.scalar(argument, 1)?
        };
        Ok(Update { slot, value })
    }
}
