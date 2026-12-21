use super::{BTreeMap, BTreeSet, Dependency, Factory, Serialize};
use crate::frontend::emitted_jsx::{read, stable};
use num_traits::ToPrimitive;
use oxc_ast::ast::{
    ArrowFunctionExpression, AssignmentTarget, BindingPattern, CallExpression, Declaration,
    Expression, NewExpression, Statement, VariableDeclaration, VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use oxc_syntax::module_record::{ExportExportName, ExportLocalName, ModuleRecord};
mod repeat;

#[derive(Default, Clone, Serialize)]
pub(super) struct Work {
    expressions: usize,
    calls: usize,
    iterations: usize,
    elements: usize,
    writes: usize,
}

#[derive(Clone, Copy)]
enum Value {
    Opaque,
    Number(f64),
    Boolean,
    String,
    Array,
    Typed,
    Error,
    Fresh(usize),
}

type Env = BTreeMap<u32, Value>;
struct Engine<'a> {
    sem: &'a Semantic<'a>,
    globals: Env,
    functions: BTreeMap<u32, &'a ArrowFunctionExpression<'a>>,
    properties: Vec<BTreeSet<&'a str>>,
    work: Work,
    remaining: usize,
    blocked: Option<Span>,
}

fn span(s: Span) -> [u32; 2] {
    [s.start, s.end]
}

pub(super) fn check<'a>(sem: &'a Semantic<'a>, record: &ModuleRecord<'a>, out: &mut Dependency) {
    let mut engine = Engine {
        sem,
        globals: Env::new(),
        functions: BTreeMap::new(),
        properties: vec![],
        work: Work::default(),
        remaining: 65536,
        blocked: None,
    };
    for stmt in &sem.nodes().program().body {
        if engine.statement(stmt).is_none() {
            out.blocked = Some(span(engine.blocked.unwrap_or(stmt.span())));
            out.work = engine.work;
            return;
        }
    }
    out.work = std::mem::take(&mut engine.work);
    out.startup = "MODEL_CHECKED";
    engine.globals.retain(|_, v| {
        if !matches!(v, Value::Number(_) | Value::String | Value::Boolean) {
            *v = Value::Opaque;
        }
        true
    });
    for entry in &record.local_export_entries {
        let ExportLocalName::Name(local) = &entry.local_name else {
            continue;
        };
        let name = match &entry.export_name {
            ExportExportName::Name(id) => id.name.to_string(),
            ExportExportName::Default(_) => "default".to_owned(),
            ExportExportName::Null => continue,
        };
        let Some(symbol) = sem.scoping().get_root_binding(local.name.as_str().into()) else {
            continue;
        };
        let slot = sem.scoping().symbol_span(symbol).start;
        out.exports.insert(name.clone());
        let Some(&f) = engine.functions.get(&slot) else {
            continue;
        };
        engine.properties.clear();
        engine.work = Work::default();
        if let Some(Value::Fresh(_)) = engine.invoke(slot, &[Value::Opaque], 0) {
            out.factories.insert(
                name,
                Factory {
                    span: span(f.span),
                    work: engine.work.clone(),
                },
            );
        }
    }
}

impl<'a> Engine<'a> {
    fn global(&self, e: &Expression<'_>, name: &str) -> bool {
        matches!(e.without_parentheses(),Expression::Identifier(id) if id.name==name && id.reference_id.get().is_some_and(|r| self.sem.scoping().get_reference(r).symbol_id().is_none()))
    }

    fn lookup(&self, env: &Env, e: &Expression<'_>) -> Option<Value> {
        let slot = read(self.sem.scoping(), e)?;
        env.get(&slot).or_else(|| self.globals.get(&slot)).copied()
    }

    fn statement(&mut self, stmt: &'a Statement<'a>) -> Option<()> {
        let decl = match stmt {
            Statement::ExportNamedDeclaration(_) | Statement::EmptyStatement(_) => return Some(()),
            Statement::ExpressionStatement(s) => {
                self.expr(&Env::new(), &s.expression, 0)?;
                return Some(());
            }
            Statement::VariableDeclaration(d) => d.as_ref(),
            Statement::ExportDeclaration(e) => {
                let Declaration::VariableDeclaration(d) = &e.declaration else {
                    return None;
                };
                d
            }
            _ => return None,
        };
        self.declare(&mut Env::new(), decl, 0, true)
    }

    fn declare(
        &mut self,
        env: &mut Env,
        d: &'a VariableDeclaration<'a>,
        depth: u8,
        top: bool,
    ) -> Option<()> {
        if !matches!(
            d.kind,
            VariableDeclarationKind::Let | VariableDeclarationKind::Const
        ) {
            return None;
        }
        for item in &d.declarations {
            let BindingPattern::BindingIdentifier(id) = &item.id else {
                return None;
            };
            let init = item.init.as_ref()?;
            let value = self.expr(env, init, depth)?;
            if top {
                if d.kind == VariableDeclarationKind::Const
                    && let Some(slot) = stable(self.sem.scoping(), id)
                {
                    self.globals.insert(slot, value);
                    if let Expression::ArrowFunctionExpression(f) = init.without_parentheses() {
                        self.functions.insert(slot, f);
                    }
                }
            } else {
                env.insert(id.span.start, value);
            }
        }
        Some(())
    }

    fn invoke(&mut self, slot: u32, args: &[Value], depth: u8) -> Option<Value> {
        let f = *self.functions.get(&slot)?;
        if depth >= 32 || f.r#async || f.params.rest.is_some() || f.params.items.len() != args.len()
        {
            return None;
        }
        self.work.calls += 1;
        let mut env = Env::new();
        for (p, v) in f.params.items.iter().zip(args) {
            let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                return None;
            };
            if p.initializer.is_some() {
                return None;
            }
            env.insert(id.span.start, *v);
        }
        if let Some(e) = f.get_expression() {
            return self.expr(&env, e, depth + 1);
        }
        let body = &f.get_function_body()?.statements;
        if let Some(count) = repeat::bound(self.sem, body, &env) {
            self.work.iterations += count;
            return (self.work.iterations <= 65536).then_some(Value::Array);
        }
        for stmt in body {
            match stmt {
                Statement::VariableDeclaration(d) => self.declare(&mut env, d, depth + 1, false)?,
                Statement::ReturnStatement(r) => {
                    return self.expr(&env, r.argument.as_ref()?, depth + 1);
                }
                Statement::ExpressionStatement(e) => {
                    self.expr(&env, &e.expression, depth + 1)?;
                }
                _ => return None,
            }
        }
        None
    }

    fn fresh(&mut self) -> Value {
        self.properties.push(BTreeSet::new());
        Value::Fresh(self.properties.len() - 1)
    }

    fn expr(&mut self, env: &Env, e: &'a Expression<'a>, depth: u8) -> Option<Value> {
        let value = self.evaluate(env, e, depth);
        if value.is_none() && self.blocked.is_none() {
            self.blocked = Some(e.span());
        }
        value
    }

    fn evaluate(&mut self, env: &Env, expr: &'a Expression<'a>, depth: u8) -> Option<Value> {
        self.remaining = self.remaining.checked_sub(1)?;
        if depth >= 32 {
            return None;
        }
        self.work.expressions += 1;
        let next = depth + 1;
        match expr.without_parentheses() {
            Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_) => {
                Some(self.fresh())
            }
            Expression::ObjectExpression(o) => {
                let fields = crate::frontend::emitted_jsx::fields(o)?;
                if fields.len() != o.properties.len() {
                    return None;
                }
                for property in &o.properties {
                    let oxc_ast::ast::ObjectPropertyKind::ObjectProperty(p) = property else {
                        return None;
                    };
                    self.expr(env, &p.value, next)?;
                }
                Some(Value::Opaque)
            }
            Expression::Identifier(_) if self.global(expr, "Number") => Some(Value::Opaque),
            Expression::Identifier(_) => self.lookup(env, expr),
            Expression::NullLiteral(_) | Expression::RegExpLiteral(_) => Some(Value::Opaque),
            Expression::BooleanLiteral(_) => Some(Value::Boolean),
            Expression::NumericLiteral(n) => Some(Value::Number(n.value)),
            Expression::StringLiteral(_) => Some(Value::String),
            Expression::TemplateLiteral(t) if t.expressions.is_empty() => Some(Value::String),
            Expression::ArrayExpression(a) => {
                for item in &a.elements {
                    self.expr(env, item.as_expression()?, next)?;
                }
                Some(Value::Array)
            }
            Expression::UnaryExpression(u) => {
                let value = self.expr(env, &u.argument, next)?;
                match (u.operator.as_str(), value) {
                    ("-", Value::Number(v)) => Some(Value::Number(-v)),
                    ("typeof", _) => Some(Value::String),
                    _ => None,
                }
            }
            Expression::BinaryExpression(binary) => {
                let left = self.expr(env, &binary.left, next)?;
                let right = self.expr(env, &binary.right, next)?;
                match (binary.operator.as_str(), left, right) {
                    ("*", Value::Number(lhs), Value::Number(rhs)) => Some(Value::Number(lhs * rhs)),
                    ("-", Value::Number(lhs), Value::Number(rhs)) => Some(Value::Number(lhs - rhs)),
                    ("in", Value::String, Value::Error)
                    | ("==" | "===", Value::String, Value::String) => Some(Value::Boolean),
                    _ => None,
                }
            }
            Expression::ConditionalExpression(c) => {
                self.expr(env, &c.test, next)?;
                for branch in [&c.consequent, &c.alternate] {
                    if !matches!(
                        branch.without_parentheses(),
                        Expression::Identifier(_) | Expression::ArrowFunctionExpression(_)
                    ) {
                        return None;
                    }
                    self.expr(env, branch, next)?;
                }
                Some(Value::Opaque)
            }
            Expression::NewExpression(n) => self.construct(env, n, next),
            Expression::CallExpression(c) if !c.optional => self.call(env, c, next),
            Expression::StaticMemberExpression(m) if !m.optional => {
                let key = m.property.name.as_str();
                if self.global(&m.object, "Array") && key == "isArray"
                    || self.global(&m.object, "Number") && matches!(key, "isNaN" | "isInteger")
                    || key == "hasOwnProperty"
                        && matches!(m.object.without_parentheses(),Expression::StaticMemberExpression(p) if !p.optional && p.property.name=="prototype" && self.global(&p.object,"Object"))
                {
                    return Some(Value::Opaque);
                }
                let Value::Fresh(i) = self.lookup(env, &m.object)? else {
                    return None;
                };
                self.properties
                    .get(i)?
                    .contains(key)
                    .then_some(Value::Opaque)
            }
            Expression::SequenceExpression(seq) => {
                let mut value = None;
                for expr in &seq.expressions {
                    value = Some(self.expr(env, expr, next)?);
                }
                value
            }
            Expression::AssignmentExpression(a) if a.operator.as_str() == "=" => {
                self.assign(env, a, next)
            }
            _ => None,
        }
    }

    fn assign(
        &mut self,
        env: &Env,
        a: &'a oxc_ast::ast::AssignmentExpression<'a>,
        depth: u8,
    ) -> Option<Value> {
        let AssignmentTarget::StaticMemberExpression(m) = &a.left else {
            return None;
        };
        let Value::Fresh(i) = self.lookup(env, &m.object)? else {
            return None;
        };
        let name = m.property.name.as_str();
        if matches!(
            name,
            "name" | "length" | "__proto__" | "arguments" | "caller" | "prototype" | "constructor"
        ) {
            return None;
        }
        let rhs = self.expr(env, &a.right, depth)?;
        self.properties.get_mut(i)?.insert(name);
        self.work.writes += 1;
        Some(rhs)
    }

    fn construct(&mut self, env: &Env, n: &'a NewExpression<'a>, depth: u8) -> Option<Value> {
        match n.arguments.as_slice() {
            [] if self.global(&n.callee, "Map") || self.global(&n.callee, "Set") => {
                Some(Value::Opaque)
            }
            [arg] if self.global(&n.callee, "Map") => {
                let e = arg.as_expression()?;
                let Expression::ArrayExpression(a) = e.without_parentheses() else {
                    return None;
                };
                if !a.elements.iter().all(|item|matches!(item.as_expression().map(Expression::without_parentheses),Some(Expression::ArrayExpression(pair)) if pair.elements.len()==2)){return None;}
                self.expr(env, e, depth)?;
                Some(Value::Opaque)
            }
            [arg]
                if self.global(&n.callee, "Uint8Array") || self.global(&n.callee, "Int32Array") =>
            {
                let Value::Number(size) = self.expr(env, arg.as_expression()?, depth)? else {
                    return None;
                };
                if !(0.0..=65536.0).contains(&size) || size.fract() != 0.0 {
                    return None;
                }
                self.work.elements += size.to_usize()?;
                (self.work.elements <= 65536).then_some(Value::Typed)
            }
            _ => None,
        }
    }

    fn call(&mut self, env: &Env, c: &'a CallExpression<'a>, depth: u8) -> Option<Value> {
        if self.global(&c.callee, "Error") && c.arguments.is_empty() {
            return Some(Value::Error);
        }
        if let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() {
            let [arg] = c.arguments.as_slice() else {
                return None;
            };
            let e = arg.as_expression()?;
            if m.optional {
                return None;
            }
            match m.property.name.as_str() {
                "create"
                    if self.global(&m.object, "Object")
                        && matches!(e.without_parentheses(), Expression::NullLiteral(_)) =>
                {
                    return Some(Value::Opaque);
                }
                "freeze"
                    if self.global(&m.object, "Object")
                        && matches!(self.expr(env, e, depth)?, Value::Array) =>
                {
                    return Some(Value::Opaque);
                }
                "fill"
                    if matches!(m.object.without_parentheses(), Expression::NewExpression(_))
                        && matches!(self.expr(env, &m.object, depth)?, Value::Typed)
                        && matches!(self.expr(env, e, depth)?, Value::Number(_)) =>
                {
                    return Some(Value::Typed);
                }
                _ => return None,
            }
        }
        let slot = read(self.sem.scoping(), &c.callee)?;
        if c.arguments.len() > 8 {
            return None;
        }
        let mut args = Vec::new();
        for a in &c.arguments {
            args.push(self.expr(env, a.as_expression()?, depth)?);
        }
        self.invoke(slot, &args, depth)
    }
}
