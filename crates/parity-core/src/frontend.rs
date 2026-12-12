use crate::{BinaryOp, Expr, Function, UnaryOp, Value};
use oxc_allocator::Allocator;
use oxc_ast::ast::{
    ArrowFunctionBody, BindingPattern, Expression, FormalParameters, FunctionBody, Statement,
    VariableDeclarationKind,
};
use oxc_parser::Parser;
use oxc_semantic::SemanticBuilder;
use oxc_span::{GetSpan, SourceType};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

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
type Env = BTreeMap<String, Binding>;

/// Parse a single isolated function. Reject every construct outside the semantic model.
///
/// # Errors
/// Reports unsupported syntax with a byte span, or parsing diagnostics.
pub fn lower(source: &str, language: Language, assume_math_max: bool) -> Result<Function, String> {
    if source.len() > 65536 {
        return Err("source exceeds 64 KiB budget".into());
    }
    let cost = syntax_cost(source);
    if cost > SYNTAX_BUDGET {
        return Err("source exceeds pre-parser syntax budget".into());
    }
    let parse = || parse_module(source, language, assume_math_max);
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
    assume_math_max: bool,
) -> Result<Function, String> {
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
    if parsed
        .program
        .directives
        .iter()
        .any(|directive| directive.directive != "use strict")
        || parsed.program.body.len() != 1
    {
        return Err("expected exactly one isolated function declaration".into());
    }
    let (params, body, expression) = match &parsed.program.body[0] {
        Statement::FunctionDeclaration(f) if !f.r#async && !f.generator && !f.declare => {
            if f.id.as_ref().is_some_and(|id| {
                matches!(id.name.as_str(), "Math" | "undefined" | "NaN" | "Infinity")
            }) {
                return Err("reserved function name".into());
            }
            (&f.params, f.body.as_deref(), None)
        }
        Statement::VariableDeclaration(v)
            if v.kind == VariableDeclarationKind::Const
                && !v.declare
                && v.declarations.len() == 1 =>
        {
            let decl = &v.declarations[0];
            if !matches!(&decl.id,BindingPattern::BindingIdentifier(id) if !matches!(id.name.as_str(),"Math"|"undefined"|"NaN"|"Infinity"))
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
    let mut env = parameters(params)?;
    let result = if let Some(expression) = expression {
        expr(expression, &env, assume_math_max, 0, &mut 0)?
    } else {
        statements(
            body.ok_or("missing function body")?,
            &mut env,
            assume_math_max,
        )?
    };
    Ok(Function {
        arity: params.items.len(),
        result,
    })
}
fn parameters(params: &FormalParameters<'_>) -> Result<Env, String> {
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
            || matches!(id.name.as_str(), "Math" | "undefined" | "NaN" | "Infinity")
            || env
                .insert(
                    id.name.to_string(),
                    Binding {
                        expression: Expr::Input(i),
                        nodes: 1,
                        depth: 1,
                    },
                )
                .is_some()
        {
            return Err("default, reserved, decorated or duplicate parameter".into());
        }
    }
    Ok(env)
}
fn statements(body: &FunctionBody<'_>, env: &mut Env, math: bool) -> Result<Expr, String> {
    if !body.directives.is_empty() {
        return Err("directives unsupported".into());
    }
    let mut retained_nodes: usize = env.values().map(|binding| binding.nodes).sum();
    for (i, s) in body.statements.iter().enumerate() {
        match s {
            Statement::VariableDeclaration(v)
                if v.kind == VariableDeclarationKind::Const && !v.declare =>
            {
                for d in &v.declarations {
                    let BindingPattern::BindingIdentifier(id) = &d.id else {
                        return Err("binding pattern unsupported".into());
                    };
                    let value = expr(
                        d.init.as_ref().ok_or("missing initializer")?,
                        env,
                        math,
                        0,
                        &mut 0,
                    )?;
                    let (nodes, depth) = metrics(&value);
                    if retained_nodes + nodes > 16_384 {
                        return Err("retained local IR exceeds 16384 nodes".into());
                    }
                    retained_nodes += nodes;
                    if matches!(id.name.as_str(), "Math" | "undefined" | "NaN" | "Infinity")
                        || env
                            .insert(
                                id.name.to_string(),
                                Binding {
                                    expression: value,
                                    nodes,
                                    depth,
                                },
                            )
                            .is_some()
                    {
                        return Err("shadowing or duplicate local unsupported".into());
                    }
                }
            }
            Statement::ReturnStatement(r) if i + 1 == body.statements.len() => {
                return r
                    .argument
                    .as_ref()
                    .map_or(Ok(Expr::Literal(Value::Undefined)), |expression| {
                        expr(expression, env, math, 0, &mut 0)
                    });
            }
            _ => return Err(format!("unsupported statement at {:?}", s.span())),
        }
    }
    Err("explicit final return required".into())
}
fn expr(
    expression: &Expression<'_>,
    env: &Env,
    math: bool,
    depth: usize,
    nodes: &mut usize,
) -> Result<Expr, String> {
    if depth >= 128 {
        return Err("expression depth exceeds 128".into());
    }
    if let Expression::ParenthesizedExpression(group) = expression {
        return expr(&group.expression, env, math, depth + 1, nodes);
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
    let mut child = |expression| expr(expression, env, math, depth + 1, nodes).map(Box::new);
    let result = match expression {
        Expression::NumericLiteral(n) => Expr::Literal(Value::Number(n.value.to_bits())),
        Expression::BooleanLiteral(right) => Expr::Literal(Value::Boolean(right.value)),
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
            if math
                && !call.optional
                && call.type_arguments.is_none()
                && call.arguments.len() == 2 =>
        {
            let Expression::StaticMemberExpression(member) = &call.callee else {
                return Err("calls unsupported".into());
            };
            if member.optional
                || member.property.name != "max"
                || !matches!(&member.object,Expression::Identifier(id) if id.name=="Math")
            {
                return Err("only assumed pristine Math.max supported".into());
            }
            let left = call.arguments[0]
                .as_expression()
                .ok_or("spread unsupported")?;
            let right = call.arguments[1]
                .as_expression()
                .ok_or("spread unsupported")?;
            Expr::Binary(BinaryOp::Max, child(left)?, child(right)?)
        }
        _ => return Err(format!("unsupported expression at {:?}", expression.span())),
    };
    Ok(result)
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
