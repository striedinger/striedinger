use super::{Plan, Value, global, read, stable};
use crate::frontend::emitted_jsx::fields;
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Expression, Function, NewExpression, Statement,
        VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;

pub(super) fn typed(sem: &Semantic<'_>, callee: &Expression<'_>) -> bool {
    matches!(callee.without_parentheses(),Expression::Identifier(id) if matches!(id.name.as_str(),"Uint8Array"|"Uint8ClampedArray"|"Int8Array"|"Uint16Array"|"Int16Array"|"Uint32Array"|"Int32Array"|"Float32Array"|"Float64Array") && global(sem,callee,id.name.as_str()))
}

fn length(e: &Expression<'_>) -> bool {
    matches!(e.without_parentheses(),Expression::NumericLiteral(n) if n.value.fract()==0. && (0.0..=65536.).contains(&n.value))
}

impl Plan {
    pub(super) fn construct(
        &mut self,
        sem: &Semantic<'_>,
        n: &NewExpression<'_>,
        next: u8,
    ) -> Option<Value> {
        let Expression::Identifier(id) = n.callee.without_parentheses() else {
            return None;
        };
        let name = id.name.as_str();
        if !self.standard || !global(sem, &n.callee, name) {
            return None;
        }
        let output = match (name, n.arguments.as_slice()) {
            ("TextEncoder", []) if self.browser => Value::Encoder,
            ("TextDecoder", args) if self.browser => {
                if let [label, options @ ..] = args {
                    if !matches!(label.as_expression()?,Expression::StringLiteral(s) if matches!(s.value.as_str(),Some("utf-8"|"utf8"|"latin1"|"windows-1252")))
                    {
                        return None;
                    }
                    if !options.is_empty() {
                        let [opt] = options else {
                            return None;
                        };
                        let Expression::ObjectExpression(o) = opt.as_expression()? else {
                            return None;
                        };
                        let options = fields(o)?;
                        if options.len() != o.properties.len() {
                            return None;
                        }
                        for (key, v) in options {
                            if !matches!(key, "fatal" | "ignoreBOM")
                                || !matches!(v, Expression::BooleanLiteral(_))
                            {
                                return None;
                            }
                        }
                        self.expr(sem, opt.as_expression()?, next)?;
                    }
                }
                Value::Data
            }
            ("Set" | "Map" | "WeakSet" | "WeakMap", []) => Value::Data,
            ("Set" | "Map", [arg]) => {
                let e = arg.as_expression()?;
                if !self.collections
                    && !matches!(e.without_parentheses(), Expression::ArrayExpression(_))
                {
                    return None;
                }
                match self.expr(sem, e, next)? {
                    Value::Dense(d) if name == "Set" || d.entries() => (),
                    Value::Text(_) if name == "Set" && self.collections => (),
                    _ => return None,
                }
                Value::Data
            }
            ("FinalizationRegistry", [arg])
                if self.expr(sem, arg.as_expression()?, next)? == Value::Function =>
            {
                Value::Data
            }
            ("Date", args) if (2..=7).contains(&args.len()) => {
                for arg in args {
                    if self.expr(sem, arg.as_expression()?, next)? != Value::Number {
                        return None;
                    }
                }
                Value::Date
            }
            (_, [arg]) if self.collections && typed(sem, &n.callee) => {
                let e = arg.as_expression()?;
                if !length(e) && !matches!(self.expr(sem,e,next)?,Value::Dense(d) if d.numeric()) {
                    return None;
                }
                Value::Typed
            }
            _ => return None,
        };
        self.allocations += 1;
        self.intrinsic(n.span)?;
        Some(output)
    }

    pub(super) fn invoke(
        &mut self,
        sem: &Semantic<'_>,
        c: &CallExpression<'_>,
        next: u8,
    ) -> Option<Value> {
        if self.standard && global(sem, &c.callee, "BigInt") {
            let [arg] = c.arguments.as_slice() else {
                return None;
            };
            match arg.as_expression()?.without_parentheses() {
                Expression::NumericLiteral(n) if n.value.fract() == 0. => (),
                Expression::StringLiteral(s)
                    if s.value.as_str().is_some_and(|s| {
                        !s.is_empty() && s.len() <= 256 && s.bytes().all(|b| b.is_ascii_digit())
                    }) => {}
                _ => return None,
            }
            self.intrinsic(c.span)?;
            return Some(Value::Data);
        }
        if self.standard
            && let Expression::StaticMemberExpression(m) = c.callee.without_parentheses()
            && !m.optional
        {
            let result = self.method(sem, c, m, next)?;
            self.intrinsic(c.span)?;
            return Some(result);
        }
        let slot = read(sem.scoping(), &c.callee)?;
        if !self.ready.contains(&slot) && !self.imports.contains(&slot) {
            return None;
        }
        if let Expression::Identifier(id) = c.callee.without_parentheses()
            && let Some(symbol) = sem
                .scoping()
                .get_reference(id.reference_id.get()?)
                .symbol_id()
            && let AstKind::Function(f) = sem.symbol_declaration(symbol).kind()
            && f.is_declaration()
            && f.id.as_ref()?.symbol_id.get() == Some(symbol)
            && !(c.arguments.len() == 1
                && f.body
                    .as_deref()
                    .and_then(super::super::framework::returned)
                    .is_some_and(|e| matches!(e.without_parentheses(), Expression::Identifier(_))))
        {
            if f.params.items.len() > 16 || f.params.items.len() < c.arguments.len() {
                return None;
            }
            let mut args = c
                .arguments
                .iter()
                .map(|arg| self.expr(sem, arg.as_expression()?, next))
                .collect::<Option<Vec<_>>>()?;
            args.resize(f.params.items.len(), Value::Data);
            let result = self.execute(sem, f, &args, next)?;
            if self.eager.len() >= 64 {
                return None;
            }
            self.eager
                .push((super::bytes(c.span), super::bytes(f.span)));
            return Some(result);
        }
        if self.helpers.contains_key(&slot) {
            return self.imported(sem, c, slot, next);
        }
        self.linked_call(sem, c, slot, next)
    }

    fn bind(&mut self, sem: &Semantic<'_>, p: &BindingPattern<'_>, value: Value) -> Option<()> {
        let BindingPattern::BindingIdentifier(id) = p else {
            return None;
        };
        let slot = stable(sem.scoping(), id)?;
        if !self.ready.insert(slot) {
            return None;
        }
        self.frames.push(slot);
        self.values.insert(slot, value);
        Some(())
    }

    pub(super) fn execute(
        &mut self,
        sem: &Semantic<'_>,
        f: &Function<'_>,
        args: &[Value],
        next: u8,
    ) -> Option<Value> {
        if f.r#async
            || f.generator
            || f.params.rest.is_some()
            || f.params.items.len() > args.len()
            || !self.active.insert(f.span.start)
        {
            return None;
        }
        let body = f.body.as_ref()?;
        if !body.directives.is_empty() {
            return None;
        }
        let base = self.frames.len();
        for (param, &value) in f.params.items.iter().zip(args) {
            if param.initializer.is_some() {
                return None;
            }
            if let BindingPattern::ArrayPattern(pair) = &param.pattern
                && self.collections
                && pair.rest.is_none()
                && pair.elements.len() <= 2
            {
                let Value::Dense(d) = value else {
                    return None;
                };
                let element = d.pair_text()?;
                for item in pair.elements.iter().flatten() {
                    self.bind(sem, item, element)?;
                }
            } else {
                self.bind(sem, &param.pattern, value)?;
            }
        }
        let (Statement::ReturnStatement(r), prefix) = body.statements.split_last()? else {
            return None;
        };
        for stmt in prefix {
            if matches!(stmt, Statement::FunctionDeclaration(_)) {
                continue;
            }
            let Statement::VariableDeclaration(d) = stmt else {
                return None;
            };
            if d.kind == VariableDeclarationKind::Let {
                for v in &d.declarations {
                    if !matches!(v.id, BindingPattern::BindingIdentifier(_)) {
                        return None;
                    }
                    if let Some(e) = &v.init {
                        self.expr(sem, e, next)?;
                    }
                }
                continue;
            }
            if d.kind != VariableDeclarationKind::Const {
                return None;
            }
            for v in &d.declarations {
                let value = self.expr(sem, v.init.as_ref()?, next)?;
                if let BindingPattern::ArrayPattern(pattern) = &v.id {
                    if !self.collections
                        || !matches!(value, Value::Dense(_))
                        || pattern.rest.is_some()
                    {
                        return None;
                    }
                    for item in pattern.elements.iter().flatten() {
                        let target = if let BindingPattern::AssignmentPattern(p) = item {
                            self.expr(sem, &p.right, next)?;
                            &p.left
                        } else {
                            item
                        };
                        self.bind(sem, target, Value::Other)?;
                    }
                } else {
                    self.bind(sem, &v.id, value)?;
                }
            }
        }
        let result = self.expr(sem, r.argument.as_ref()?, next)?;
        for slot in self.frames.drain(base..) {
            self.ready.remove(&slot);
            self.values.remove(&slot);
        }
        self.active.remove(&f.span.start);
        Some(result)
    }
}
