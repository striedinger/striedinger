use super::{
    Check,
    calls::dispatch::Write,
    calls::kinds::{Query, Source},
    framework::returned,
};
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
    #[serde(skip)]
    seed: Option<Query>,
    #[serde(skip)]
    pub(super) symbol: Option<u32>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    sources: Vec<Source>,
    pub(super) invariant: &'static str,
    initial_boolean: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) initial_empty: Option<&'static str>,
    transitions: Vec<Transition>,
}

#[derive(Serialize, Clone)]
struct Transition {
    span: [u32; 2],
    #[serde(skip)]
    query: Option<Query>,
    output: &'static str,
    boolean_successors: Option<[bool; 2]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    dispatch: Vec<Write>,
}

fn literal(e: &Expression<'_>) -> Option<(&'static str, Option<bool>)> {
    match e.without_parentheses() {
        Expression::BooleanLiteral(b) => Some(("boolean", Some(b.value))),
        Expression::BigIntLiteral(_) => Some(("bigint", None)),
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

pub(super) fn binary(op: &str, left: &'static str, right: &'static str) -> &'static str {
    let scalar = |kind| matches!(kind, "boolean" | "number" | "null" | "undefined");
    match op {
        "+" if left == "string" || right == "string" => "string",
        "+" if scalar(left) && scalar(right) => "number",
        "+" if left == "bigint" && right == "bigint" => "bigint",
        ">>>" => "number",
        "-" | "*" | "/" | "%" | "**" | "<<" | ">>" | "|" | "&" | "^"
            if (left == "bigint" && matches!(right, "bigint" | "unknown" | "array" | "record"))
                || (right == "bigint" && matches!(left, "unknown" | "array" | "record")) =>
        {
            "bigint"
        }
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
        Expression::UnaryExpression(u) if matches!(u.operator.as_str(), "-" | "~") => (
            match infer(&u.argument) {
                "boolean" | "string" | "number" | "null" | "undefined" => "number",
                "bigint" => "bigint",
                _ => "unknown",
            },
            None,
        ),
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

fn updater<'a>(
    expr: &'a Expression<'a>,
) -> Option<(&'a oxc_ast::ast::FormalParameters<'a>, &'a Expression<'a>)> {
    match expr.without_parentheses() {
        Expression::ArrowFunctionExpression(a) if !a.r#async => Some((
            &a.params,
            a.get_expression()
                .or_else(|| a.get_function_body().and_then(returned))?,
        )),
        Expression::FunctionExpression(f) if !f.r#async && !f.generator => {
            Some((&f.params, returned(f.body.as_deref()?)?))
        }
        _ => None,
    }
}

fn update<'a>(
    sem: &Semantic<'_>,
    expr: &'a Expression<'a>,
) -> Option<(&'a Expression<'a>, Option<u32>)> {
    let Some((params, body)) = updater(expr) else {
        return Some((expr, None));
    };
    if params.rest.is_some() {
        return None;
    }
    match params.items.as_slice() {
        [] => Some((body, None)),
        [p] if p.initializer.is_none() => {
            let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                return None;
            };
            Some((body, Some(stable(sem.scoping(), id)?)))
        }
        _ => None,
    }
}

impl State {
    fn new(sem: &Semantic<'_>, expr: Option<&Expression<'_>>) -> Option<Self> {
        let (ty, booleans) = expr.map_or(("undefined", None), |e| {
            outcome(sem, e, None, "unknown", 0, &mut 128)
        });
        let seed = if ty == "unknown" {
            Some(Query::new(sem, expr?, None, "="))
        } else {
            None
        };
        let initial_empty = matches!(ty, "null" | "undefined").then_some(ty);
        Some(Self {
            seed,
            symbol: None,
            sources: vec![],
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

    fn record(
        &mut self,
        span: Span,
        value: Option<(&'static str, Option<[bool; 2]>)>,
        query: Option<Query>,
    ) {
        let (output, boolean_successors) = value.unwrap_or(("unknown", None));
        self.transitions.push(Transition {
            query,
            span: [span.start, span.end],
            output,
            boolean_successors,
            dispatch: vec![],
        });
    }

    pub(super) fn refine(
        &mut self,
        mut eval: impl FnMut(&Query, &'static str, &mut Vec<Source>) -> Result<&'static str, String>,
    ) -> Result<bool, String> {
        if let Some(seed) = self.seed.take() {
            let ty = eval(&seed, "unknown", &mut self.sources)?;
            if ty == "unknown" {
                return Ok(false);
            }
            if matches!(ty, "null" | "undefined") {
                self.initial_empty = Some(ty);
            } else {
                self.invariant = ty;
            }
        }
        let prior = if self.initial_empty.is_some() {
            "unknown"
        } else {
            self.invariant
        };
        for t in &mut self.transitions {
            if let Some(query) = t.query.take() {
                let count = self.sources.len();
                t.output = eval(&query, prior, &mut self.sources)?;
                if t.output == "unknown" {
                    self.sources.truncate(count);
                }
            }
        }
        Ok(true)
    }

    pub(super) fn link(
        mut self,
        check: &Check,
        mut resolve: impl FnMut([u32; 2], &mut Vec<Source>) -> Result<Vec<Write>, String>,
    ) -> Result<Check, String> {
        for transition in &mut self.transitions {
            if transition.output != "unknown" {
                continue;
            }
            let writes = resolve(transition.span, &mut self.sources)?;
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

    pub(super) fn check(mut self, kind: &'static str, span: Span) -> Check {
        if self.seed.is_some() {
            let mut check = Check::at(
                kind,
                if kind == "hook_state" {
                    "unmodeled_state_or_binding"
                } else {
                    "unmodeled_initializer"
                },
                span,
            );
            check.state = Some(self);
            return check;
        }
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
    let seed = initial.map(|expr| match updater(expr) {
        Some((p, body)) if p.items.is_empty() && p.rest.is_none() => body,
        _ => expr,
    });
    let mut model = State::new(sem, seed)?;
    if let (Some(expr), Some(query)) = (initial, model.seed.as_mut())
        && seed.is_some_and(|s| s.span() == expr.span())
    {
        query.lazy_initializer();
    }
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
    if let Some(BindingPattern::BindingIdentifier(value)) = &p.elements[0] {
        model.symbol = stable(sem.scoping(), value);
    }
    for reference in sem.scoping().get_resolved_references(id.symbol_id.get()?) {
        let span = nodes.kind(reference.node_id()).span();
        let mut query = None;
        let value = match nodes.parent_kind(reference.node_id()) {
            AstKind::CallExpression(c)
                if !c.optional && c.callee.span() == span && c.arguments.len() == 1 =>
            {
                let action = c.arguments[0].as_expression().and_then(|e| update(sem, e));
                let result =
                    action.map(|(e, prev)| outcome(sem, e, prev, model.invariant, 0, &mut 128));
                if result.is_none_or(|(ty, _)| ty == "unknown") {
                    query = action.map(|(e, prev)| Query::new(sem, e, prev.or(model.symbol), "="));
                }
                result
            }
            _ => None,
        };
        model.record(span, value, query);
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
    if let Some(m) = &mut model {
        m.symbol = Some(id.span.start);
    }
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
        let query = if value.is_none_or(|(ty, _)| ty == "unknown") {
            match sem.nodes().parent_kind(r.node_id()) {
                AstKind::AssignmentExpression(a) if a.left.span() == span => {
                    let op = a.operator.as_str();
                    Some(Query::new(
                        sem,
                        &a.right,
                        Some(id.span.start),
                        if op == "=" {
                            "="
                        } else {
                            op.strip_suffix('=').unwrap_or("unknown")
                        },
                    ))
                }
                AstKind::UpdateExpression(u) if u.argument.span() == span => {
                    Some(Query::increment())
                }
                _ => None,
            }
        } else {
            None
        };
        m.record(span, value, query);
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
