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
    #[serde(skip_serializing_if = "Option::is_none")]
    initial_empty: Option<&'static str>,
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

fn binary(op: &str, left: &'static str, right: &'static str) -> &'static str {
    let scalar = |kind| matches!(kind, "boolean" | "number" | "null" | "undefined");
    match op {
        "+" if left == "string" || right == "string" => "string",
        "+" if scalar(left) && scalar(right) => "number",
        ">>>" => "number",
        "-" | "*" | "/" | "%" | "**" | "<<" | ">>" | "|" | "&" | "^"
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
    budget: &mut u8,
) -> (&'static str, Option<[bool; 2]>) {
    if depth >= 10 || *budget == 0 {
        return ("unknown", None);
    }
    *budget -= 1;
    let mut infer = |e: &Expression<'_>| outcome(sem, e, previous, kind, depth + 1, budget).0;
    let same = |e: &Expression<'_>| previous.is_some() && read(sem.scoping(), e) == previous;
    if same(expr) {
        return (kind, (kind == "boolean").then_some([false, true]));
    }
    if let Some((ty, b)) = literal(expr) {
        return (ty, b.map(|b| [b, b]));
    }
    match expr.without_parentheses() {
        Expression::Identifier(id) => {
            let scope = sem.scoping();
            let Some(reference_id) = id.reference_id.get() else {
                return ("unknown", None);
            };
            let reference = scope.get_reference(reference_id);
            let Some(symbol) = reference.symbol_id() else {
                return match id.name.as_str() {
                    "undefined" => ("undefined", None),
                    "Infinity" | "NaN" => ("number", None),
                    _ => ("unknown", None),
                };
            };
            if scope.symbol_flags(symbol).is_const_variable()
                && scope.symbol_redeclarations(symbol).is_empty()
                && let AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind()
                && let BindingPattern::BindingIdentifier(binding) = &d.id
                && binding.symbol_id.get() == Some(symbol)
                && let Some(init) = &d.init
            {
                return outcome(sem, init, None, "unknown", depth + 1, budget);
            }
            ("unknown", None)
        }
        Expression::StaticMemberExpression(m)
            if !m.optional
                && m.property.name == "length"
                && matches!(infer(&m.object), "array" | "string") =>
        {
            ("number", None)
        }
        Expression::ObjectExpression(_) => ("record", None),
        Expression::ArrayExpression(_) => ("array", None),
        Expression::LogicalExpression(l) => {
            let left = infer(&l.left);
            if l.operator.as_str() == "??" && matches!(left, "null" | "undefined") {
                (infer(&l.right), None)
            } else if l.operator.as_str() == "??" && left != "unknown" || left == infer(&l.right) {
                (left, None)
            } else {
                ("unknown", None)
            }
        }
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
            if matches!(u.operator.as_str(), "-" | "~")
                && matches!(
                    infer(&u.argument),
                    "boolean" | "string" | "number" | "null" | "undefined"
                ) =>
        {
            ("number", None)
        }
        Expression::TemplateLiteral(_) => ("string", None),
        Expression::NullLiteral(_) => ("null", None),
        Expression::UnaryExpression(u) if u.operator.as_str() == "void" => ("undefined", None),
        _ => ("unknown", None),
    }
}

pub(super) fn known_kind(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<&'static str> {
    let result = outcome(sem, expr, None, "unknown", 0, &mut 128).0;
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
        _ => return Some(outcome(sem, expr, None, kind, 0, &mut 128)),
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
        &mut 128,
    ))
}

impl State {
    fn new(sem: &Semantic<'_>, expr: Option<&Expression<'_>>) -> Option<Self> {
        let (ty, booleans) = expr.map_or(("undefined", None), |e| {
            outcome(sem, e, None, "unknown", 0, &mut 128)
        });
        if ty == "unknown" {
            return None;
        }
        let initial_empty = matches!(ty, "null" | "undefined").then_some(ty);
        Some(Self {
            invariant: if initial_empty.is_some() {
                "unknown"
            } else {
                ty
            },
            initial_boolean: booleans.map(|pair| pair[0]),
            initial_empty,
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
            let empty = self.initial_empty;
            if empty.is_some()
                && self.invariant == "unknown"
                && let Some(payload) = writes
                    .iter()
                    .map(|w| w.output)
                    .find(|t| !matches!(*t, "unknown" | "null" | "undefined"))
            {
                self.invariant = payload;
            }
            transition.output = writes
                .iter()
                .map(|w| w.output)
                .find(|&ty| ty != "unknown" && ty != self.invariant && Some(ty) != empty)
                .unwrap_or_else(|| {
                    if writes.iter().all(|w| w.output == self.invariant) {
                        self.invariant
                    } else if writes.iter().all(|w| Some(w.output) == empty) {
                        writes[0].output
                    } else {
                        "unknown"
                    }
                });
            transition.dispatch = writes;
        }
        let [start, end] = check.span.ok_or("missing hook span")?;
        Ok(self.check(check.kind, Span::new(start, end)))
    }

    fn check(mut self, kind: &'static str, span: Span) -> Check {
        if self.invariant == "unknown"
            && let Some(payload) = self
                .transitions
                .iter()
                .map(|t| t.output)
                .find(|ty| !matches!(*ty, "unknown" | "null" | "undefined"))
        {
            self.invariant = payload;
        }
        let structured =
            matches!(self.invariant, "record" | "array") || self.initial_empty.is_some();
        let mut result = if self.invariant == "unknown" {
            Check::new(kind, "UNSUPPORTED", "unestablished_payload")
        } else if self.transitions.iter().any(|t| {
            t.output != "unknown"
                && t.output != self.invariant
                && Some(t.output) != self.initial_empty
        }) {
            Check::new(
                kind,
                "VIOLATED",
                if structured {
                    "state_kind_change"
                } else {
                    "primitive_kind_change"
                },
            )
        } else if self.transitions.iter().any(|t| t.output == "unknown") {
            Check::new(kind, "UNSUPPORTED", "unresolved_transition")
        } else {
            Check::new(
                kind,
                "MODEL_CHECKED",
                if structured {
                    "inductive_state_kind"
                } else {
                    "inductive_primitive_kind"
                },
            )
        };
        result.state = Some(self);
        result.span = Some([span.start, span.end]);
        result
    }
}

fn hook_state(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<State> {
    let initial = match call.arguments.as_slice() {
        [] => None,
        [arg] => Some(arg.as_expression()?),
        _ => return None,
    };
    let mut model = State::new(sem, initial)?;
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
    let mut model = State::new(sem, d.init.as_ref());
    let mut seen = false;
    for r in writes {
        seen = true;
        let Some(m) = &mut model else { break };
        let span = sem.nodes().kind(r.node_id()).span();
        let value = match sem.nodes().parent_kind(r.node_id()) {
            AstKind::AssignmentExpression(a) if a.left.span() == span => {
                let rhs = outcome(sem, &a.right, Some(id.span.start), m.invariant, 0, &mut 128);
                if a.operator.as_str() == "=" {
                    Some(rhs)
                } else {
                    a.operator
                        .as_str()
                        .strip_suffix('=')
                        .map(|op| (binary(op, m.invariant, rhs.0), None))
                }
            }
            AstKind::UpdateExpression(u)
                if u.argument.span() == span
                    && matches!(m.invariant, "number" | "boolean" | "string") =>
            {
                Some(("number", None))
            }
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
    if d.init.is_none()
        && matches!(
            sem.nodes().parent_kind(v.node_id.get()),
            AstKind::ForOfStatement(_) | AstKind::ForInStatement(_)
        )
    {
        return sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .any(oxc_semantic::Reference::is_write)
            .then(|| Check::at("binding_state", "unmodeled_initializer", d.span));
    }
    mutable(sem, id, d)
}
