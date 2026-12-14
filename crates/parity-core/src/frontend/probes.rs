use super::parse_bounded;
use oxc_ast::ast::{
    BindingPattern, CallExpression, Declaration, Expression, Function, MemberExpression, Program,
    RegExpLiteral, Statement, VariableDeclarationKind,
};
use oxc_semantic::Scoping;
use oxc_span::SourceType;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
pub(super) mod samples;
use samples::Samples;

#[derive(Serialize)]
pub struct StringProbe {
    modules: [Module; 2],
    exports: Vec<String>,
    inputs: Vec<String>,
    record_fields: BTreeMap<String, BTreeSet<String>>,
}

#[derive(Default, Serialize)]
struct Module {
    patterns: Vec<Pattern>,
    functions: BTreeMap<u32, Procedure>,
    exports: BTreeMap<String, u32>,
}

#[derive(Serialize)]
struct Pattern {
    text: String,
    flags: String,
    span: [u32; 2],
}

#[derive(Serialize)]
struct Procedure {
    parameter: u32,
    span: [u32; 2],
    body: Vec<Step>,
    #[serde(skip)]
    access: Access,
}

#[derive(Default)]
struct Access {
    fields: BTreeSet<String>,
    calls: BTreeSet<u32>,
}

fn fields(modules: &[Module; 2], name: &str) -> Option<BTreeSet<String>> {
    let mut result = BTreeSet::new();
    for module in modules {
        let mut pending = vec![*module.exports.get(name)?];
        let mut seen = BTreeSet::new();
        while let Some(id) = pending.pop() {
            if seen.insert(id)
                && let Some(procedure) = module.functions.get(&id)
            {
                for key in &procedure.access.fields {
                    result.insert(key.clone());
                    if result.len() > 4 {
                        return None;
                    }
                }
                pending.extend(&procedure.access.calls);
            }
        }
    }
    (!result.is_empty()).then_some(result)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
enum Search {
    StartsWith,
    EndsWith,
    Includes,
}

#[derive(Serialize)]
#[serde(tag = "op", content = "args", rename_all = "snake_case")]
enum Step {
    Stop,
    Bind(u32, Value),
    Return(Value),
    If(Value, Box<Self>, Option<Box<Self>>),
    Block(Vec<Self>),
}

#[derive(Serialize)]
#[serde(tag = "op", content = "args", rename_all = "snake_case")]
enum Value {
    Stop,
    Number(f64),
    CodePoint(Box<Self>, Box<Self>),
    FromCodePoint(Box<Self>),
    Subtract(Box<Self>, Box<Self>),
    Remainder(Box<Self>, Box<Self>),
    LessEqual(Box<Self>, Box<Self>),
    Coalesce(Box<Self>, Box<Self>),
    ReplaceAll(usize, Box<Self>, Box<Procedure>),
    Read(u32),
    String(String),
    Template(Vec<String>, Vec<Self>),
    Add(Box<Self>, Box<Self>),
    Boolean(bool),
    Null,
    Undefined,
    Nan,
    Trim(Box<Self>),
    Properties(Box<Self>, Vec<Property>),
    Search(Search, Box<Self>, Box<Self>),
    IsNan(Box<Self>),
    Not(Box<Self>),
    And(Box<Self>, Box<Self>),
    Or(Box<Self>, Box<Self>),
    Equal(Box<Self>, Box<Self>),
    Select(Box<Self>, Box<Self>, Box<Self>),
    Test(usize, Box<Self>),
    Exec(usize, Box<Self>),
    Call(u32, Box<Self>),
}

#[derive(Serialize)]
struct Property {
    key: String,
    optional: bool,
}

fn property(member: &MemberExpression<'_>) -> Option<Property> {
    let key = match member {
        MemberExpression::StaticMemberExpression(m) => m.property.name.to_string(),
        MemberExpression::ComputedMemberExpression(m) => match m.expression.without_parentheses() {
            Expression::StringLiteral(s) => s.value.as_str()?.to_owned(),
            Expression::NumericLiteral(n)
                if (0.0..=65535.0).contains(&n.value) && n.value.fract() == 0.0 =>
            {
                n.value.to_string()
            }
            _ => return None,
        },
        MemberExpression::PrivateFieldExpression(_) => return None,
    };
    (1..=128).contains(&key.len()).then(|| Property {
        key,
        optional: member.optional(),
    })
}

struct Lower<'a> {
    scope: &'a Scoping,
    module: Module,
    constants: BTreeMap<u32, usize>,
    samples: Samples,
    access: Access,
    eligible: bool,
    callback: bool,
}

impl Lower<'_> {
    fn symbol(&self, expr: &Expression<'_>) -> Option<u32> {
        let Expression::Identifier(id) = expr else {
            return None;
        };
        let symbol = self
            .scope
            .get_reference(id.reference_id.get()?)
            .symbol_id()?;
        Some(self.scope.symbol_span(symbol).start)
    }

    fn global(&self, expr: &Expression<'_>, name: &str) -> bool {
        matches!(expr,Expression::Identifier(id) if id.name == name
            && id.reference_id.get().is_some_and(|r| self.scope.get_reference(r).symbol_id().is_none()))
    }

    fn pattern(&mut self, re: &RegExpLiteral<'_>, global: bool) -> Option<usize> {
        let text = re.regex.pattern.text.as_str();
        let raw = re.raw?;
        let (_, flags) = raw.rsplit_once('/')?;
        if text.len() > 128
            || !text.is_ascii()
            || global != flags.contains('g')
            || !flags.bytes().all(|b| b"gimsu".contains(&b))
            || self.module.patterns.len() >= 32
        {
            return None;
        }
        self.samples.add(
            text,
            flags.contains('i'),
            re.regex.pattern.pattern.as_deref()?,
        );
        let index = self.module.patterns.len();
        self.module.patterns.push(Pattern {
            text: text.to_owned(),
            flags: flags.to_owned(),
            span: [re.span.start, re.span.end],
        });
        Some(index)
    }

    fn call(&mut self, call: &CallExpression<'_>, depth: u8) -> Option<Value> {
        let args = call.arguments.as_slice();
        let Expression::StaticMemberExpression(member) = &call.callee else {
            let symbol = self.symbol(&call.callee)?;
            let [arg] = args else { return None };
            self.access.calls.insert(symbol);
            return Some(Value::Call(
                symbol,
                Box::new(self.expr(arg.as_expression()?, depth)),
            ));
        };
        if member.optional {
            return None;
        }
        let target = &member.object;
        match (member.property.name.as_str(), args) {
            ("replaceAll", [pattern, mapper]) if !self.callback => {
                let Expression::RegExpLiteral(re) = pattern.as_expression()? else {
                    return None;
                };
                let Expression::FunctionExpression(f) = mapper.as_expression()? else {
                    return None;
                };
                let index = self.pattern(re, true)?;
                let receiver = self.expr(target, depth);
                self.callback = true;
                let body = self.procedure(f);
                self.callback = false;
                let mapper = body?;
                self.eligible = true;
                Some(Value::ReplaceAll(
                    index,
                    Box::new(receiver),
                    Box::new(mapper),
                ))
            }
            ("codePointAt", [index]) if self.callback => Some(Value::CodePoint(
                Box::new(self.expr(target, depth)),
                Box::new(self.expr(index.as_expression()?, depth)),
            )),
            ("fromCodePoint", [arg]) if self.callback && self.global(target, "String") => Some(
                Value::FromCodePoint(Box::new(self.expr(arg.as_expression()?, depth))),
            ),
            ("trim", []) => Some(Value::Trim(Box::new(self.expr(target, depth)))),
            (method @ ("startsWith" | "endsWith" | "includes"), [arg]) => {
                let operation = match method {
                    "startsWith" => Search::StartsWith,
                    "endsWith" => Search::EndsWith,
                    _ => Search::Includes,
                };
                let needle = self.expr(arg.as_expression()?, depth);
                if let Value::String(text) = &needle {
                    self.samples.literal(text);
                }
                self.eligible = true;
                Some(Value::Search(
                    operation,
                    Box::new(self.expr(target, depth)),
                    Box::new(needle),
                ))
            }
            (method @ ("test" | "exec"), [arg]) => {
                let index = if let Expression::RegExpLiteral(re) = target {
                    self.pattern(re, false)?
                } else {
                    *self.constants.get(&self.symbol(target)?)?
                };
                self.eligible = true;
                let value = Box::new(self.expr(arg.as_expression()?, depth));
                Some(if method == "test" {
                    Value::Test(index, value)
                } else {
                    Value::Exec(index, value)
                })
            }
            ("isNaN", [arg]) if self.global(target, "Number") => Some(Value::IsNan(Box::new(
                self.expr(arg.as_expression()?, depth),
            ))),
            _ => None,
        }
    }

    fn template(&mut self, t: &oxc_ast::ast::TemplateLiteral<'_>, depth: u8) -> Option<Value> {
        if t.expressions.len() > 16 || t.quasis.len() != t.expressions.len() + 1 {
            return None;
        }
        let parts = t
            .quasis
            .iter()
            .map(|part| {
                let cooked = part.value.cooked.as_ref()?.as_str()?;
                (cooked.len() <= 256).then(|| cooked.to_owned())
            })
            .collect::<Option<Vec<_>>>()?;
        self.eligible = true;
        let values = t
            .expressions
            .iter()
            .map(|expr| self.expr(expr, depth))
            .collect();
        Some(Value::Template(parts, values))
    }

    fn properties(&mut self, expr: &Expression<'_>, mut depth: u8) -> Option<Value> {
        let chain = matches!(expr, Expression::ChainExpression(_));
        let mut member = match expr {
            Expression::ChainExpression(c) => c.expression.as_member_expression()?,
            _ => expr.as_member_expression()?,
        };
        let mut steps = Vec::new();
        let base = loop {
            if depth >= 24 {
                return None;
            }
            steps.push(property(member)?);
            depth += 1;
            let object = member.object();
            let Some(parent) = object.as_member_expression() else {
                break object;
            };
            member = parent;
        };
        if chain != steps.iter().any(|p| p.optional) {
            return None;
        }
        steps.reverse();
        if matches!(base.without_parentheses(), Expression::Identifier(_)) {
            self.access.fields.insert(steps[0].key.clone());
        }
        self.eligible |= chain;
        Some(Value::Properties(Box::new(self.expr(base, depth)), steps))
    }

    fn expr(&mut self, expr: &Expression<'_>, depth: u8) -> Value {
        if depth >= 24 {
            return Value::Stop;
        }
        let next = depth + 1;
        match expr {
            Expression::NumericLiteral(n) if n.value.is_finite() => Value::Number(n.value),
            Expression::BinaryExpression(e)
                if self.callback && matches!(e.operator.as_str(), "-" | "%" | "<=") =>
            {
                let left = Box::new(self.expr(&e.left, next));
                let right = Box::new(self.expr(&e.right, next));
                match e.operator.as_str() {
                    "-" => Value::Subtract(left, right),
                    "%" => Value::Remainder(left, right),
                    _ => Value::LessEqual(left, right),
                }
            }
            Expression::LogicalExpression(e) if e.operator.as_str() == "??" => {
                self.eligible = true;
                Value::Coalesce(
                    Box::new(self.expr(&e.left, next)),
                    Box::new(self.expr(&e.right, next)),
                )
            }
            Expression::TemplateLiteral(t) => self.template(t, next).unwrap_or(Value::Stop),
            Expression::BinaryExpression(e) if e.operator.as_str() == "+" => Value::Add(
                Box::new(self.expr(&e.left, next)),
                Box::new(self.expr(&e.right, next)),
            ),
            Expression::StringLiteral(s) => s
                .value
                .as_str()
                .filter(|s| s.len() <= 128)
                .map_or(Value::Stop, |s| Value::String(s.to_owned())),
            Expression::BooleanLiteral(b) => Value::Boolean(b.value),
            Expression::NullLiteral(_) => Value::Null,
            Expression::Identifier(_) if self.global(expr, "undefined") => Value::Undefined,
            Expression::Identifier(_) => self.symbol(expr).map_or(Value::Stop, Value::Read),
            Expression::ParenthesizedExpression(p) => self.expr(&p.expression, next),
            Expression::StaticMemberExpression(m)
                if !m.optional && m.property.name == "NaN" && self.global(&m.object, "Number") =>
            {
                Value::Nan
            }
            Expression::ChainExpression(_)
            | Expression::StaticMemberExpression(_)
            | Expression::ComputedMemberExpression(_) => {
                self.properties(expr, depth).unwrap_or(Value::Stop)
            }
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                Value::Not(Box::new(self.expr(&u.argument, next)))
            }
            Expression::LogicalExpression(e) if e.operator.as_str() == "&&" => Value::And(
                Box::new(self.expr(&e.left, next)),
                Box::new(self.expr(&e.right, next)),
            ),
            Expression::LogicalExpression(e) if e.operator.as_str() == "||" => Value::Or(
                Box::new(self.expr(&e.left, next)),
                Box::new(self.expr(&e.right, next)),
            ),
            Expression::BinaryExpression(e) if matches!(e.operator.as_str(), "===" | "!==") => {
                let equal = Value::Equal(
                    Box::new(self.expr(&e.left, next)),
                    Box::new(self.expr(&e.right, next)),
                );
                if e.operator.as_str() == "!==" {
                    Value::Not(Box::new(equal))
                } else {
                    equal
                }
            }
            Expression::ConditionalExpression(e) => Value::Select(
                Box::new(self.expr(&e.test, next)),
                Box::new(self.expr(&e.consequent, next)),
                Box::new(self.expr(&e.alternate, next)),
            ),
            Expression::CallExpression(c) if !c.optional => {
                self.call(c, next).unwrap_or(Value::Stop)
            }
            _ => Value::Stop,
        }
    }

    fn step(&mut self, stmt: &Statement<'_>, depth: u8) -> Step {
        if depth >= 12 {
            return Step::Stop;
        }
        let next = depth + 1;
        match stmt {
            Statement::VariableDeclaration(d)
                if d.kind == VariableDeclarationKind::Const && d.declarations.len() == 1 =>
            {
                let variable = &d.declarations[0];
                let (BindingPattern::BindingIdentifier(id), Some(value)) =
                    (&variable.id, &variable.init)
                else {
                    return Step::Stop;
                };
                Step::Bind(id.span.start, self.expr(value, 0))
            }
            Statement::ReturnStatement(r) => Step::Return(
                r.argument
                    .as_ref()
                    .map_or(Value::Undefined, |v| self.expr(v, 0)),
            ),
            Statement::IfStatement(i) => Step::If(
                self.expr(&i.test, 0),
                Box::new(self.step(&i.consequent, next)),
                i.alternate.as_ref().map(|s| Box::new(self.step(s, next))),
            ),
            Statement::BlockStatement(b) => {
                Step::Block(b.body.iter().map(|s| self.step(s, next)).collect())
            }
            _ => Step::Stop,
        }
    }

    fn procedure(&mut self, f: &Function<'_>) -> Option<Procedure> {
        let [p] = f.params.items.as_slice() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(arg) = &p.pattern else {
            return None;
        };
        let body = f.body.as_ref()?;
        if f.r#async
            || f.generator
            || f.params.rest.is_some()
            || p.initializer.is_some()
            || !body.directives.is_empty()
        {
            return None;
        }
        Some(Procedure {
            parameter: arg.span.start,
            span: [f.span.start, f.span.end],
            body: body.statements.iter().map(|s| self.step(s, 0)).collect(),
            access: Access::default(),
        })
    }

    fn function(&mut self, f: &Function<'_>, exported: bool) {
        let Some(id) = &f.id else { return };
        if id.name.len() > 128 {
            return;
        }
        let Some(mut procedure) = self.procedure(f) else {
            return;
        };
        procedure.access = std::mem::take(&mut self.access);
        self.module.functions.insert(id.span.start, procedure);
        if exported {
            self.module
                .exports
                .insert(id.name.to_string(), id.span.start);
        }
    }
}

fn lower(program: &Program<'_>, scope: &Scoping) -> Option<(Module, Samples, bool)> {
    let mut context = Lower {
        scope,
        module: Module::default(),
        constants: BTreeMap::new(),
        samples: Samples::default(),
        access: Access::default(),
        eligible: false,
        callback: false,
    };
    let mut functions = Vec::new();
    for stmt in &program.body {
        match stmt {
            Statement::ExportDeclaration(export) => {
                let Declaration::FunctionDeclaration(f) = &export.declaration else {
                    return None;
                };
                functions.push((f, true));
            }
            Statement::FunctionDeclaration(f) => functions.push((f, false)),
            Statement::VariableDeclaration(decl) if decl.kind == VariableDeclarationKind::Const => {
                for d in &decl.declarations {
                    let (
                        BindingPattern::BindingIdentifier(id),
                        Some(Expression::RegExpLiteral(re)),
                    ) = (&d.id, &d.init)
                    else {
                        return None;
                    };
                    let pattern = context.pattern(re, false)?;
                    context.constants.insert(id.span.start, pattern);
                }
            }
            Statement::EmptyStatement(_) => (),
            _ => return None,
        }
    }
    if functions.len() > 32 || !program.directives.is_empty() {
        return None;
    }
    for (f, exported) in functions {
        context.function(f, exported);
    }
    Some((context.module, context.samples, context.eligible))
}

#[doc = "# Errors\nReturns a diagnostic for malformed or oversized strict JavaScript modules."]
pub fn string_probe(sources: [&str; 2]) -> Result<Option<StringProbe>, String> {
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        false,
        |[(a, sa), (b, sb)]| {
            let (Some((left, x, before)), Some((right, y, after))) =
                (lower(a, sa.scoping()), lower(b, sb.scoping()))
            else {
                return Ok(None);
            };
            if !before && !after {
                return Ok(None);
            }
            let exports: Vec<_> = left
                .exports
                .keys()
                .filter(|n| right.exports.contains_key(*n))
                .cloned()
                .collect();
            if exports.is_empty() {
                return Ok(None);
            }
            let modules = [left, right];
            let inputs = x.finish(y);
            let record_fields = exports
                .iter()
                .filter_map(|name| Some((name.clone(), fields(&modules, name)?)))
                .collect();
            Ok(Some(StringProbe {
                modules,
                exports,
                inputs,
                record_fields,
            }))
        },
    )
}
