use super::parse_bounded;
use oxc_ast::ast::{
    BindingPattern, CallExpression, Declaration, Expression, Function, Program, RegExpLiteral,
    Statement, VariableDeclarationKind,
};
use oxc_semantic::Scoping;
use oxc_span::SourceType;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Serialize)]
pub struct StringProbe {
    modules: [Module; 2],
    exports: Vec<String>,
    inputs: Vec<String>,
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
    Read(u32),
    String(String),
    Boolean(bool),
    Null,
    Undefined,
    Nan,
    Trim(Box<Self>),
    IsNan(Box<Self>),
    Not(Box<Self>),
    And(Box<Self>, Box<Self>),
    Or(Box<Self>, Box<Self>),
    Equal(Box<Self>, Box<Self>),
    Select(Box<Self>, Box<Self>, Box<Self>),
    Test(usize, Box<Self>),
    Call(u32, Box<Self>),
}

struct Lower<'a> {
    scope: &'a Scoping,
    module: Module,
    constants: BTreeMap<u32, usize>,
    tests: usize,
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

    fn pattern(&mut self, re: &RegExpLiteral<'_>) -> Option<usize> {
        let text = re.regex.pattern.text.as_str();
        let raw = re.raw?;
        let (_, flags) = raw.rsplit_once('/')?;
        if text.len() > 128
            || !text.is_ascii()
            || !flags.bytes().all(|b| b"imsu".contains(&b))
            || self.module.patterns.len() >= 32
        {
            return None;
        }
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
            ("trim", []) => Some(Value::Trim(Box::new(self.expr(target, depth)))),
            ("test", [arg]) => {
                let index = if let Expression::RegExpLiteral(re) = target {
                    self.pattern(re)?
                } else {
                    *self.constants.get(&self.symbol(target)?)?
                };
                self.tests += 1;
                Some(Value::Test(
                    index,
                    Box::new(self.expr(arg.as_expression()?, depth)),
                ))
            }
            ("isNaN", [arg]) if self.global(target, "Number") => Some(Value::IsNan(Box::new(
                self.expr(arg.as_expression()?, depth),
            ))),
            _ => None,
        }
    }

    fn expr(&mut self, expr: &Expression<'_>, depth: u8) -> Value {
        if depth >= 24 {
            return Value::Stop;
        }
        let next = depth + 1;
        match expr {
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
            Expression::BinaryExpression(e) if e.operator.as_str() == "===" => Value::Equal(
                Box::new(self.expr(&e.left, next)),
                Box::new(self.expr(&e.right, next)),
            ),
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

    fn function(&mut self, f: &Function<'_>, exported: bool) {
        let (Some(id), Some(body), [p]) = (&f.id, &f.body, f.params.items.as_slice()) else {
            return;
        };
        let BindingPattern::BindingIdentifier(arg) = &p.pattern else {
            return;
        };
        if f.r#async
            || f.generator
            || f.params.rest.is_some()
            || p.initializer.is_some()
            || !body.directives.is_empty()
            || id.name.len() > 128
        {
            return;
        }
        let procedure = Procedure {
            parameter: arg.span.start,
            span: [f.span.start, f.span.end],
            body: body.statements.iter().map(|s| self.step(s, 0)).collect(),
        };
        self.module.functions.insert(id.span.start, procedure);
        if exported {
            self.module
                .exports
                .insert(id.name.to_string(), id.span.start);
        }
    }
}

fn lower(program: &Program<'_>, scope: &Scoping) -> Option<Module> {
    let mut context = Lower {
        scope,
        module: Module::default(),
        constants: BTreeMap::new(),
        tests: 0,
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
                    let pattern = context.pattern(re)?;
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
    (context.tests > 0).then_some(context.module)
}

fn inputs(modules: &[Module; 2]) -> Vec<String> {
    let mut words = BTreeSet::new();
    for pattern in modules.iter().flat_map(|m| &m.patterns) {
        for word in pattern
            .text
            .split(|c: char| !c.is_ascii_alphanumeric())
            .filter(|s| !s.is_empty() && s.len() <= 24)
        {
            words.insert(word.to_owned());
            if pattern.flags.contains('i') {
                for (i, c) in word.bytes().enumerate() {
                    let replacement = match c.to_ascii_lowercase() {
                        b's' => "\u{017f}",
                        b'k' => "\u{212a}",
                        _ => continue,
                    };
                    let mut variant = word.to_owned();
                    variant.replace_range(i..=i, replacement);
                    words.insert(variant);
                }
            }
        }
    }
    for seed in [
        "", "a", "A", "\u{017f}", "\u{212a}", "😀", "a😀", "0", "1", " ", "\n",
    ] {
        words.insert(seed.into());
    }
    words.into_iter().take(256).collect()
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
            let (Some(left), Some(right)) = (lower(a, sa.scoping()), lower(b, sb.scoping())) else {
                return Ok(None);
            };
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
            let inputs = inputs(&modules);
            Ok(Some(StringProbe {
                modules,
                exports,
                inputs,
            }))
        },
    )
}
