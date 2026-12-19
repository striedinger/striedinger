use super::{Check, calls::dispatch::Write, framework::returned};
use crate::frontend::emitted_jsx::{read, stable};
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, BindingPattern, CallExpression, Expression, VariableDeclarationKind,
        VariableDeclarator,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;

#[derive(Serialize, Clone)]
pub(super) struct State {
    invariant: &'static str,
    initial_boolean: Option<bool>,
    transitions: Vec<Transition>,
}

#[derive(Serialize, Clone)]
struct Transition {
    span: [u32; 2],
    output: &'static str,
    boolean_successors: Option<[bool; 2]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    dispatch: Vec<Write>,
}

fn literal(e: &Expression<'_>) -> Option<(&'static str, Option<bool>)> {
    match e.without_parentheses() {
        Expression::BooleanLiteral(b) => Some(("boolean", Some(b.value))),
        Expression::NumericLiteral(_) => Some(("number", None)),
        Expression::UnaryExpression(u)
            if matches!(u.operator.as_str(), "-" | "+")
                && matches!(
                    u.argument.without_parentheses(),
                    Expression::NumericLiteral(_)
                ) =>
        {
            Some(("number", None))
        }
        Expression::StringLiteral(_) => Some(("string", None)),
        _ => None,
    }
}

fn constant(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<(&'static str, Option<bool>)> {
    let mut value = expr;
    for _ in 0..8 {
        if let Some(literal) = literal(value) {
            return Some(literal);
        }
        let Expression::Identifier(id) = value.without_parentheses() else {
            return None;
        };
        let scope = sem.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        let AstKind::VariableDeclarator(decl) = sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(binding) = &decl.id else {
            return None;
        };
        if !scope.symbol_flags(symbol).is_const_variable()
            || stable(scope, binding)? != scope.symbol_span(symbol).start
        {
            return None;
        }
        value = decl.init.as_ref()?;
    }
    None
}

fn binary(op: &str, left: &'static str, right: &'static str) -> &'static str {
    let scalar = |kind| matches!(kind, "boolean" | "number" | "null" | "undefined");
    match op {
        "+" if left == "string" || right == "string" => "string",
        "+" if scalar(left) && scalar(right) => "number",
        "-" | "*" | "/" | "%" | "**" | "<<" | ">>" | ">>>" | "|" | "&" | "^"
            if scalar(left) || scalar(right) || left == "string" || right == "string" =>
        {
            "number"
        }
        _ => "unknown",
    }
}

fn outcome(
    sem: &Semantic<'_>,
    expr: &Expression<'_>,
    previous: Option<u32>,
    kind: &'static str,
    depth: u8,
) -> (&'static str, Option<[bool; 2]>) {
    if depth >= 8 {
        return ("unknown", None);
    }
    let infer = |e: &Expression<'_>| outcome(sem, e, previous, kind, depth + 1).0;
    let same = |e: &Expression<'_>| previous.is_some() && read(sem.scoping(), e) == previous;
    if same(expr) {
        return (kind, (kind == "boolean").then_some([false, true]));
    }
    if let Some((ty, b)) = constant(sem, expr) {
        return (ty, b.map(|b| [b, b]));
    }
    match expr.without_parentheses() {
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => (
            "boolean",
            (kind == "boolean" && same(&u.argument)).then_some([true, false]),
        ),
        Expression::BinaryExpression(b)
            if matches!(
                b.operator.as_str(),
                "===" | "!==" | "==" | "!=" | "<" | ">" | "<=" | ">="
            ) =>
        {
            ("boolean", None)
        }
        Expression::BinaryExpression(b) => (
            binary(b.operator.as_str(), infer(&b.left), infer(&b.right)),
            None,
        ),
        Expression::ConditionalExpression(c) => {
            let yes = infer(&c.consequent);
            if yes == infer(&c.alternate) {
                (yes, None)
            } else {
                ("unknown", None)
            }
        }
        Expression::UnaryExpression(u) if u.operator.as_str() == "+" => ("number", None),
        Expression::UnaryExpression(u) if u.operator.as_str() == "typeof" => ("string", None),
        Expression::UnaryExpression(u)
            if matches!(u.operator.as_str(), "-" | "~") && infer(&u.argument) != "unknown" =>
        {
            ("number", None)
        }
        Expression::TemplateLiteral(_) => ("string", None),
        Expression::NullLiteral(_) => ("null", None),
        Expression::UnaryExpression(u) if u.operator.as_str() == "void" => ("undefined", None),
        _ => ("unknown", None),
    }
}

pub(super) fn primitive(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<&'static str> {
    let result = outcome(sem, expr, None, "unknown", 0).0;
    (result != "unknown").then_some(result)
}

fn update(
    sem: &Semantic<'_>,
    expr: &Expression<'_>,
    kind: &'static str,
) -> Option<(&'static str, Option<[bool; 2]>)> {
    let (params, body) = match expr.without_parentheses() {
        Expression::ArrowFunctionExpression(a) if !a.r#async => (
            &a.params,
            a.get_expression()
                .or_else(|| a.get_function_body().and_then(returned))?,
        ),
        Expression::FunctionExpression(f) if !f.r#async && !f.generator => {
            (&f.params, returned(f.body.as_deref()?)?)
        }
        _ => return Some(outcome(sem, expr, None, kind, 0)),
    };
    let [p] = params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    if params.rest.is_some() || p.initializer.is_some() {
        return None;
    }
    Some(outcome(
        sem,
        body,
        Some(stable(sem.scoping(), id)?),
        kind,
        0,
    ))
}

impl State {
    fn new(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<Self> {
        let (invariant, initial_boolean) = constant(sem, expr)?;
        Some(Self {
            invariant,
            initial_boolean,
            transitions: vec![],
        })
    }

    fn record(&mut self, span: Span, value: Option<(&'static str, Option<[bool; 2]>)>) {
        let (output, boolean_successors) = value.unwrap_or(("unknown", None));
        self.transitions.push(Transition {
            span: [span.start, span.end],
            output,
            boolean_successors,
            dispatch: vec![],
        });
    }

    pub(super) fn link(
        mut self,
        check: &Check,
        mut resolve: impl FnMut([u32; 2]) -> Result<Vec<Write>, String>,
    ) -> Result<Check, String> {
        for transition in &mut self.transitions {
            if transition.output != "unknown" {
                continue;
            }
            let writes = resolve(transition.span)?;
            if writes.is_empty() || writes.iter().all(|w| w.via.is_empty() && w.event.is_none()) {
                continue;
            }
            transition.output = writes
                .iter()
                .map(|w| w.output)
                .find(|&ty| ty != "unknown" && ty != self.invariant)
                .unwrap_or_else(|| {
                    if writes.iter().all(|w| w.output == self.invariant) {
                        self.invariant
                    } else {
                        "unknown"
                    }
                });
            transition.dispatch = writes;
        }
        let [start, end] = check.span.ok_or("missing hook span")?;
        Ok(self.check(check.kind, Span::new(start, end)))
    }

    fn check(self, kind: &'static str, span: Span) -> Check {
        let mut result = if self
            .transitions
            .iter()
            .any(|t| t.output != "unknown" && t.output != self.invariant)
        {
            Check::new(kind, "VIOLATED", "primitive_kind_change")
        } else if self.transitions.iter().any(|t| t.output == "unknown") {
            Check::new(kind, "UNSUPPORTED", "unresolved_transition")
        } else {
            Check::new(kind, "MODEL_CHECKED", "inductive_primitive_kind")
        };
        result.state = Some(self);
        result.span = Some([span.start, span.end]);
        result
    }
}

fn hook_state(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<State> {
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let mut model = State::new(sem, arg.as_expression()?)?;
    let nodes = sem.nodes();
    let AstKind::VariableDeclarator(d) = nodes.parent_kind(call.node_id.get()) else {
        return None;
    };
    let AstKind::VariableDeclaration(v) = nodes.parent_kind(d.node_id.get()) else {
        return None;
    };
    if !matches!(nodes.parent_kind(v.node_id.get()), AstKind::FunctionBody(_))
        || call.optional
        || v.kind != VariableDeclarationKind::Const
        || !matches!(&d.init,Some(Expression::CallExpression(c)) if c.span==call.span)
    {
        return None;
    }
    let BindingPattern::ArrayPattern(p) = &d.id else {
        return None;
    };
    let [
        None | Some(BindingPattern::BindingIdentifier(_)),
        Some(BindingPattern::BindingIdentifier(id)),
    ] = p.elements.as_slice()
    else {
        return None;
    };
    if p.rest.is_some() {
        return None;
    }
    stable(sem.scoping(), id)?;
    for reference in sem.scoping().get_resolved_references(id.symbol_id.get()?) {
        let span = nodes.kind(reference.node_id()).span();
        let value = match nodes.parent_kind(reference.node_id()) {
            AstKind::CallExpression(c)
                if !c.optional && c.callee.span() == span && c.arguments.len() == 1 =>
            {
                c.arguments[0]
                    .as_expression()
                    .and_then(|e| update(sem, e, model.invariant))
            }
            _ => None,
        };
        model.record(span, value);
    }
    Some(model)
}

pub(super) fn hook(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Check {
    if let Some(model) = hook_state(sem, call) {
        model.check("hook_state", call.span)
    } else {
        Check::at("hook_state", "unmodeled_state_or_binding", call.span)
    }
}

fn mutable(
    sem: &Semantic<'_>,
    id: &BindingIdentifier<'_>,
    d: &VariableDeclarator<'_>,
) -> Option<Check> {
    let scope = sem.scoping();
    let symbol = id.symbol_id.get()?;
    let writes = scope
        .get_resolved_references(symbol)
        .filter(|r| r.is_write());
    let mut model = d.init.as_ref().and_then(|init| State::new(sem, init));
    let mut seen = false;
    for r in writes {
        seen = true;
        let Some(m) = &mut model else { break };
        let span = sem.nodes().kind(r.node_id()).span();
        let value = match sem.nodes().parent_kind(r.node_id()) {
            AstKind::AssignmentExpression(a) if a.left.span() == span => {
                let rhs = outcome(sem, &a.right, Some(id.span.start), m.invariant, 0);
                if a.operator.as_str() == "=" {
                    Some(rhs)
                } else {
                    a.operator
                        .as_str()
                        .strip_suffix('=')
                        .map(|op| (binary(op, m.invariant, rhs.0), None))
                }
            }
            AstKind::UpdateExpression(u) if u.argument.span() == span => Some(("number", None)),
            _ => None,
        };
        m.record(span, value);
    }
    if !seen {
        return None;
    }
    Some(model.map_or_else(
        || Check::at("binding_state", "unmodeled_initializer", d.span),
        |m| m.check("binding_state", d.span),
    ))
}

pub(super) fn binding(sem: &Semantic<'_>, d: &VariableDeclarator<'_>) -> Option<Check> {
    let BindingPattern::BindingIdentifier(id) = &d.id else {
        return None;
    };
    let AstKind::VariableDeclaration(v) = sem.nodes().parent_kind(d.node_id.get()) else {
        return None;
    };
    if v.kind != VariableDeclarationKind::Let {
        return None;
    }
    mutable(sem, id, d)
}
