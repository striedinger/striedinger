use crate::{BinaryOp, Expr, Function, UnaryOp, Value};
use oxc_allocator::Allocator;
use oxc_ast::ast::{
    ArrowFunctionBody, BindingPattern, CallExpression, Declaration, Expression, FormalParameters,
    Statement, VariableDeclarationKind,
};
use oxc_parser::Parser;
use oxc_semantic::SemanticBuilder;
use oxc_span::{GetSpan, SourceType};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, rc::Rc};

/// Source grammar, independent of the strict-module execution mode.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    /// ECMAScript with no TypeScript grammar extensions.
    JavaScript,
    /// TypeScript with erasure restricted by the lowering whitelist.
    TypeScript,
}

/// Conservative pre-parser limit including punctuation in comments and annotations.
pub const SYNTAX_BUDGET: usize = 2048;

fn syntax_cost(source: &str) -> usize {
    let mut word = false;
    let mut cost = 0;
    for byte in source.bytes() {
        let next = byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$');
        if !(byte.is_ascii_whitespace() || word && next) {
            cost += 1;
        }
        word = next;
    }
    cost
}

struct Binding {
    expression: Expr,
    nodes: usize,
    depth: usize,
}
type Env = BTreeMap<String, Rc<Binding>>;

/// Explicit ambient assumptions for isolated declarations.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Intrinsics {
    /// No property reads or calls.
    None,
    /// Only pristine Math.max.
    MathMax,
    /// Pristine Math.max, Math.abs, Number.NaN, Number.isFinite and Number.isSafeInteger.
    Numeric,
}

impl Intrinsics {
    fn reserved(self) -> &'static [&'static str] {
        match self {
            Self::Numeric => &["Math", "Number", "undefined", "NaN", "Infinity"],
            Self::None | Self::MathMax => &["Math", "undefined", "NaN", "Infinity"],
        }
    }
}

/// An isolated declaration with a half-open byte range in the parsed module.
pub struct Lowered {
    /// Validated positional semantics.
    pub function: Function,
    /// Declaration start, excluding the export keyword.
    pub start: u32,
    /// Byte after the declaration.
    pub end: u32,
}

/// Parse a single isolated function. Reject every construct outside the semantic model.
///
/// # Errors
/// Reports unsupported syntax with a byte span, or parsing diagnostics.
pub fn lower(source: &str, language: Language, assume_math_max: bool) -> Result<Function, String> {
    let intrinsics = if assume_math_max {
        Intrinsics::MathMax
    } else {
        Intrinsics::None
    };
    Ok(lower_module(source, language, None, intrinsics)?.function)
}

/// Select a single top-level declaration by its local name, without evaluating the module.
///
/// # Errors
/// Rejects ambiguous selections, captures, unsupported control flow and over-budget input.
pub fn lower_module(
    source: &str,
    language: Language,
    name: Option<&str>,
    intrinsics: Intrinsics,
) -> Result<Lowered, String> {
    if source.len() > 65536 {
        return Err("source exceeds 64 KiB budget".into());
    }
    let cost = syntax_cost(source);
    if cost > SYNTAX_BUDGET {
        return Err("source exceeds pre-parser syntax budget".into());
    }
    let parse = || parse_module(source, language, name, intrinsics);
    if cost <= 96 {
        return parse();
    }
    std::thread::scope(|scope| {
        std::thread::Builder::new()
            .stack_size(64 * 1024 * 1024)
            .spawn_scoped(scope, parse)
            .map_err(|error| error.to_string())?
            .join()
            .map_err(|_| "frontend failed".to_owned())?
    })
}

fn parse_module(
    source: &str,
    language: Language,
    name: Option<&str>,
    intrinsics: Intrinsics,
) -> Result<Lowered, String> {
    let grammar = match language {
        Language::JavaScript => SourceType::mjs(),
        Language::TypeScript => SourceType::ts().with_module(true),
    };
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, grammar).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(format!("parse errors: {:?}", parsed.diagnostics));
    }
    let semantic = SemanticBuilder::new_compiler().build(&parsed.program);
    if !semantic.diagnostics.is_empty() {
        return Err(format!(
            "semantic syntax errors: {:?}",
            semantic.diagnostics
        ));
    }
    let declaration = if let Some(name) = name {
        let scoping = semantic.semantic.scoping();
        for &reserved in intrinsics.reserved() {
            if scoping.get_root_binding(reserved.into()).is_some() {
                return Err(format!("module shadows reserved name {reserved}"));
            }
        }
        select(&parsed.program.body, name)?
    } else {
        if parsed
            .program
            .directives
            .iter()
            .any(|d| d.directive != "use strict")
            || parsed.program.body.len() != 1
        {
            return Err("expected exactly one isolated function declaration".into());
        }
        parsed.program.body[0]
            .as_declaration()
            .ok_or("expected an isolated declaration")?
    };
    lower_declaration(declaration, intrinsics)
}

fn select<'a>(body: &'a [Statement<'a>], name: &str) -> Result<&'a Declaration<'a>, String> {
    let mut selected = None;
    for statement in body {
        let declaration = if let Statement::ExportDeclaration(export) = statement {
            &export.declaration
        } else {
            let Some(declaration) = statement.as_declaration() else {
                continue;
            };
            declaration
        };
        let found = match declaration {
            Declaration::FunctionDeclaration(f) => f.id.as_ref().is_some_and(|id| id.name == name),
            Declaration::VariableDeclaration(v) => v
                .declarations
                .iter()
                .any(|d| matches!(&d.id, BindingPattern::BindingIdentifier(id) if id.name == name)),
            _ => false,
        };
        if found && selected.replace(declaration).is_some() {
            return Err(format!("ambiguous top-level declaration {name}"));
        }
    }
    selected.ok_or_else(|| format!("no top-level function or variable named {name}"))
}

fn lower_declaration(
    declaration: &Declaration<'_>,
    intrinsics: Intrinsics,
) -> Result<Lowered, String> {
    let (params, body, expression) = match declaration {
        Declaration::FunctionDeclaration(f) if !f.r#async && !f.generator && !f.declare => {
            if f.id
                .as_ref()
                .is_some_and(|id| intrinsics.reserved().contains(&id.name.as_str()))
            {
                return Err("reserved function name".into());
            }
            (&f.params, f.body.as_deref(), None)
        }
        Declaration::VariableDeclaration(v)
            if v.kind == VariableDeclarationKind::Const
                && !v.declare
                && v.declarations.len() == 1 =>
        {
            let decl = &v.declarations[0];
            if !matches!(&decl.id,BindingPattern::BindingIdentifier(id) if !intrinsics.reserved().contains(&id.name.as_str()))
            {
                return Err("function binding must be an identifier".into());
            }
            match &decl.init {
                Some(Expression::ArrowFunctionExpression(f)) if !f.r#async => match &f.body {
                    ArrowFunctionBody::FunctionBody(body) => (&f.params, Some(body.as_ref()), None),
                    other => (&f.params, None, other.as_expression()),
                },
                _ => return Err("expected synchronous arrow function".into()),
            }
        }
        s => return Err(format!("unsupported top-level syntax at {:?}", s.span())),
    };
    let env = parameters(params, intrinsics)?;
    let result = if let Some(expression) = expression {
        expr(expression, &env, intrinsics, 0, &mut 0)?
    } else {
        let body = body.ok_or("missing function body")?;
        if !body.directives.is_empty() {
            return Err("directives unsupported".into());
        }
        Control {
            intrinsics,
            nodes: 0,
            retained: env.len(),
            arity: env.len(),
        }
        .block(&body.statements, env, 0)?
    };
    let arity = params.items.len();
    result.validate(arity, 1, &mut 4096, true)?;
    let span = declaration.span();
    Ok(Lowered {
        function: Function { arity, result },
        start: span.start,
        end: span.end,
    })
}
fn parameters(params: &FormalParameters<'_>, intrinsics: Intrinsics) -> Result<Env, String> {
    if params.rest.is_some() || params.items.len() > 4 {
        return Err("rest parameters or more than four inputs unsupported".into());
    }
    let mut env = Env::new();
    for (i, p) in params.items.iter().enumerate() {
        let BindingPattern::BindingIdentifier(id) = &p.pattern else {
            return Err("parameter patterns unsupported".into());
        };
        if p.initializer.is_some()
            || !p.decorators.is_empty()
            || intrinsics.reserved().contains(&id.name.as_str())
            || env
                .insert(
                    id.name.to_string(),
                    Rc::new(Binding {
                        expression: Expr::Input(i),
                        nodes: 1,
                        depth: 1,
                    }),
                )
                .is_some()
        {
            return Err("default, reserved, decorated or duplicate parameter".into());
        }
    }
    Ok(env)
}
struct Control {
    arity: usize,
    intrinsics: Intrinsics,
    nodes: usize,
    retained: usize,
}

impl Control {
    fn arm(&mut self, statement: &Statement<'_>, env: Env, depth: usize) -> Result<Expr, String> {
        let statements = match statement {
            Statement::BlockStatement(block) => &block.body[..],
            _ => std::slice::from_ref(statement),
        };
        self.block(statements, env, depth)
    }

    fn block(
        &mut self,
        statements: &[Statement<'_>],
        mut env: Env,
        depth: usize,
    ) -> Result<Expr, String> {
        if depth >= 128 {
            return Err("control flow depth exceeds 128".into());
        }
        for (i, statement) in statements.iter().enumerate() {
            let rest = &statements[i + 1..];
            match statement {
                Statement::VariableDeclaration(v)
                    if v.kind == VariableDeclarationKind::Const && !v.declare =>
                {
                    for d in &v.declarations {
                        let BindingPattern::BindingIdentifier(id) = &d.id else {
                            return Err("binding pattern unsupported".into());
                        };
                        if self.intrinsics.reserved().contains(&id.name.as_str())
                            || env.contains_key(id.name.as_str())
                        {
                            return Err("shadowing or duplicate local unsupported".into());
                        }
                        let value = expr(
                            d.init.as_ref().ok_or("missing initializer")?,
                            &env,
                            self.intrinsics,
                            0,
                            &mut 0,
                        )?;
                        value.validate(self.arity, 1, &mut 4096, false)?;
                        let (nodes, depth) = metrics(&value);
                        self.retained += nodes;
                        if self.retained > 16_384 {
                            return Err("retained local IR exceeds 16384 nodes".into());
                        }
                        env.insert(
                            id.name.to_string(),
                            Rc::new(Binding {
                                expression: value,
                                nodes,
                                depth,
                            }),
                        );
                    }
                }
                Statement::ReturnStatement(r) if rest.is_empty() => {
                    if let Some(expression) = &r.argument {
                        return expr(expression, &env, self.intrinsics, depth, &mut self.nodes);
                    }
                    self.nodes += 1;
                    return Ok(Expr::Literal(Value::Undefined));
                }
                Statement::IfStatement(branch) if branch.alternate.is_none() || rest.is_empty() => {
                    self.nodes += 1;
                    let test = expr(
                        &branch.test,
                        &env,
                        self.intrinsics,
                        depth + 1,
                        &mut self.nodes,
                    )?;
                    let yes = self.arm(&branch.consequent, env.clone(), depth + 1)?;
                    let no = if let Some(other) = &branch.alternate {
                        self.arm(other, env, depth + 1)?
                    } else {
                        self.block(rest, env, depth + 1)?
                    };
                    return Ok(Expr::Select(Box::new(test), Box::new(yes), Box::new(no)));
                }
                _ => return Err(format!("unsupported statement at {:?}", statement.span())),
            }
        }
        Err("explicit return required on every path".into())
    }
}

fn expr(
    expression: &Expression<'_>,
    env: &Env,
    intrinsics: Intrinsics,
    depth: usize,
    nodes: &mut usize,
) -> Result<Expr, String> {
    if depth >= 128 {
        return Err("expression depth exceeds 128".into());
    }
    if let Expression::ParenthesizedExpression(group) = expression {
        return expr(&group.expression, env, intrinsics, depth + 1, nodes);
    }
    let binding = if let Expression::Identifier(identifier) = expression {
        env.get(identifier.name.as_str())
    } else {
        None
    };
    let added_nodes = binding.map_or(1, |binding| binding.nodes);
    if *nodes + added_nodes > 4096 {
        return Err("expanded IR exceeds 4096 nodes".into());
    }
    if binding.is_some_and(|binding| depth + binding.depth > 128) {
        return Err("expanded IR depth exceeds 128".into());
    }
    *nodes += added_nodes;
    let mut child = |expression| expr(expression, env, intrinsics, depth + 1, nodes).map(Box::new);
    let result = match expression {
        Expression::NumericLiteral(n) => Expr::Literal(Value::Number(n.value.to_bits())),
        Expression::BooleanLiteral(right) => Expr::Literal(Value::Boolean(right.value)),
        Expression::StringLiteral(literal) => {
            let text = literal
                .value
                .as_str()
                .ok_or("unpaired surrogate in label")?;
            Expr::Literal(Value::String(text.to_owned().try_into()?))
        }
        Expression::StaticMemberExpression(member)
            if intrinsics == Intrinsics::Numeric
                && !member.optional
                && member.property.name == "NaN"
                && matches!(&member.object, Expression::Identifier(id) if id.name == "Number") =>
        {
            Expr::Literal(Value::number(f64::NAN))
        }
        Expression::NullLiteral(_) => Expr::Literal(Value::Null),
        Expression::Identifier(id) => match env.get(id.name.as_str()) {
            Some(binding) => binding.expression.clone(),
            None => match id.name.as_str() {
                "undefined" => Expr::Literal(Value::Undefined),
                "NaN" => Expr::Literal(Value::Number(f64::NAN.to_bits())),
                "Infinity" => Expr::Literal(Value::Number(f64::INFINITY.to_bits())),
                _ => return Err(format!("unbound identifier at {:?}", id.span)),
            },
        },
        Expression::UnaryExpression(u) => {
            Expr::Unary(UnaryOp::parse(u.operator.as_str())?, child(&u.argument)?)
        }
        Expression::BinaryExpression(binary)
            if binary.operator.as_str() == "==="
                && let Expression::UnaryExpression(test) = &binary.left
                && test.operator.as_str() == "typeof"
                && matches!(&binary.right, Expression::StringLiteral(kind) if kind.value.as_str() == Some("number")) =>
        {
            Expr::Unary(UnaryOp::IsNumber, child(&test.argument)?)
        }
        Expression::BinaryExpression(right) => Expr::Binary(
            BinaryOp::parse(right.operator.as_str())?,
            child(&right.left)?,
            child(&right.right)?,
        ),
        Expression::LogicalExpression(right) => Expr::Binary(
            BinaryOp::parse(right.operator.as_str())?,
            child(&right.left)?,
            child(&right.right)?,
        ),
        Expression::ConditionalExpression(call) => Expr::Select(
            child(&call.test)?,
            child(&call.consequent)?,
            child(&call.alternate)?,
        ),
        Expression::CallExpression(call)
            if intrinsics != Intrinsics::None
                && !call.optional
                && call.type_arguments.is_none() =>
        {
            intrinsic(call, intrinsics, child)?
        }
        _ => return Err(format!("unsupported expression at {:?}", expression.span())),
    };
    Ok(result)
}
fn intrinsic<'a>(
    call: &'a CallExpression<'a>,
    intrinsics: Intrinsics,
    mut child: impl FnMut(&'a Expression<'a>) -> Result<Box<Expr>, String>,
) -> Result<Expr, String> {
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return Err("calls unsupported".into());
    };
    let Expression::Identifier(id) = &member.object else {
        return Err("unsupported callee".into());
    };
    if member.optional {
        return Err("optional access unsupported".into());
    }
    let mut arg = |i: usize| {
        child(
            call.arguments[i]
                .as_expression()
                .ok_or("spread unsupported")?,
        )
    };
    Ok(
        match (
            id.name.as_str(),
            member.property.name.as_str(),
            call.arguments.len(),
        ) {
            ("Math", "max", 2) => Expr::Binary(BinaryOp::Max, arg(0)?, arg(1)?),
            ("Math", "abs", 1) if intrinsics == Intrinsics::Numeric => {
                Expr::Unary(UnaryOp::Absolute, arg(0)?)
            }
            ("Number", "isSafeInteger", 1) if intrinsics == Intrinsics::Numeric => {
                Expr::Unary(UnaryOp::IsSafeInteger, arg(0)?)
            }
            ("Number", "isFinite", 1) if intrinsics == Intrinsics::Numeric => {
                Expr::Unary(UnaryOp::IsFinite, arg(0)?)
            }
            _ => return Err("unsupported intrinsic or argument count".into()),
        },
    )
}

fn metrics(expression: &Expr) -> (usize, usize) {
    match expression {
        Expr::Literal(_) | Expr::Input(_) => (1, 1),
        Expr::Unary(_, operand) => {
            let (nodes, depth) = metrics(operand);
            (1 + nodes, 1 + depth)
        }
        Expr::Binary(_, left, right) => {
            let (left_nodes, left_depth) = metrics(left);
            let (right_nodes, right_depth) = metrics(right);
            (
                1 + left_nodes + right_nodes,
                1 + left_depth.max(right_depth),
            )
        }
        Expr::Select(test, left, right) => {
            let (test_nodes, test_depth) = metrics(test);
            let (left_nodes, left_depth) = metrics(left);
            let (right_nodes, right_depth) = metrics(right);
            (
                1 + test_nodes + left_nodes + right_nodes,
                1 + test_depth.max(left_depth).max(right_depth),
            )
        }
    }
}
