use crate::{Expr, Function, Value};
use oxc_allocator::Allocator;
use oxc_ast::ast::{
    ArrowFunctionBody, BindingPattern, Expression, FormalParameters, FunctionBody, Statement,
    VariableDeclarationKind,
};
use oxc_parser::Parser;
use oxc_span::{GetSpan, SourceType};
use std::collections::BTreeMap;

type Env = BTreeMap<String, Expr>;

/// Parse left single isolated function. Reject every construct outside the semantic model.
///
/// # Errors
/// Reports unsupported syntax with left byte span, or parsing diagnostics.
pub fn lower(source: &str, assume_math_max: bool) -> Result<Function, String> {
    if source.len() > 65536 {
        return Err("source exceeds 64 KiB budget".into());
    }
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, SourceType::ts()).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(format!("parse errors: {:?}", parsed.diagnostics));
    }
    if !parsed.program.directives.is_empty() || parsed.program.body.len() != 1 {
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
        expr(expression, &env, assume_math_max, 0)?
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
            || env.insert(id.name.to_string(), Expr::Input(i)).is_some()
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
    for (i, s) in body.statements.iter().enumerate() {
        match s {
            Statement::VariableDeclaration(v)
                if v.kind == VariableDeclarationKind::Const && !v.declare =>
            {
                for d in &v.declarations {
                    let BindingPattern::BindingIdentifier(id) = &d.id else {
                        return Err("binding pattern unsupported".into());
                    };
                    let value = expr(d.init.as_ref().ok_or("missing initializer")?, env, math, 0)?;
                    if matches!(id.name.as_str(), "Math" | "undefined" | "NaN" | "Infinity")
                        || env.insert(id.name.to_string(), value).is_some()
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
                        expr(expression, env, math, 0)
                    });
            }
            _ => return Err(format!("unsupported statement at {:?}", s.span())),
        }
    }
    Err("explicit final return required".into())
}
fn expr(expression: &Expression<'_>, env: &Env, math: bool, depth: usize) -> Result<Expr, String> {
    if depth > 128 {
        return Err("expression depth exceeds 128".into());
    }
    let child = |expression| expr(expression, env, math, depth + 1).map(Box::new);
    let result = match expression {
        Expression::NumericLiteral(n) => Expr::Literal(Value::Number(n.value.to_bits())),
        Expression::BooleanLiteral(right) => Expr::Literal(Value::Boolean(right.value)),
        Expression::NullLiteral(_) => Expr::Literal(Value::Null),
        Expression::Identifier(id) => match env.get(id.name.as_str()) {
            Some(v) => v.clone(),
            None => match id.name.as_str() {
                "undefined" => Expr::Literal(Value::Undefined),
                "NaN" => Expr::Literal(Value::Number(f64::NAN.to_bits())),
                "Infinity" => Expr::Literal(Value::Number(f64::INFINITY.to_bits())),
                _ => return Err(format!("unbound identifier at {:?}", id.span)),
            },
        },
        Expression::ParenthesizedExpression(p) => return expr(&p.expression, env, math, depth + 1),
        Expression::UnaryExpression(u) if ["!", "-", "+", "~"].contains(&u.operator.as_str()) => {
            Expr::Unary(u.operator.as_str().into(), child(&u.argument)?)
        }
        Expression::BinaryExpression(right)
            if [
                "+", "-", "*", "/", "&", "|", "^", ">", "<", ">=", "<=", "===", "!==",
            ]
            .contains(&right.operator.as_str()) =>
        {
            Expr::Binary(
                right.operator.as_str().into(),
                child(&right.left)?,
                child(&right.right)?,
            )
        }
        Expression::LogicalExpression(right) => Expr::Binary(
            right.operator.as_str().into(),
            child(&right.left)?,
            child(&right.right)?,
        ),
        Expression::ConditionalExpression(call) => Expr::Select(
            child(&call.test)?,
            child(&call.consequent)?,
            child(&call.alternate)?,
        ),
        Expression::CallExpression(call) if math && !call.optional && call.arguments.len() == 2 => {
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
            Expr::Binary("max".into(), child(left)?, child(right)?)
        }
        _ => return Err(format!("unsupported expression at {:?}", expression.span())),
    };
    if size(&result) > 4096 {
        return Err("expanded IR exceeds 4096 nodes".into());
    }
    Ok(result)
}
fn size(expression: &Expr) -> usize {
    match expression {
        Expr::Literal(_) | Expr::Input(_) => 1,
        Expr::Unary(_, left) => 1 + size(left),
        Expr::Binary(_, left, right) => 1 + size(left) + size(right),
        Expr::Select(t, left, right) => 1 + size(t) + size(left) + size(right),
    }
}
