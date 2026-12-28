mod trace;
use super::{
    Check,
    calls::dispatch::Write,
    calls::kinds::{Domain, Query, Source},
    framework::returned,
};
use crate::frontend::emitted_jsx::{read, stable};
use oxc_ast::{
    AstKind,
    ast::{
        ArrayAssignmentTarget, AssignmentTargetMaybeDefault, BindingIdentifier, BindingPattern,
        CallExpression, Expression, VariableDeclarationKind, VariableDeclarator,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use serde::Serialize;

#[derive(Serialize, Clone)]
pub(super) struct State {
    #[serde(skip)]
    seed: Option<Query>,
    #[serde(skip_serializing_if = "Option::is_none")]
    initial_payload: Option<bool>,
    #[serde(skip)]
    binding: Option<[u32; 2]>,
    #[serde(skip)]
    input: Option<[u32; 2]>,
    #[serde(skip)]
    shadowed: bool,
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
    #[serde(skip_serializing_if = "Option::is_none")]
    setter_use: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    shadowed_guard: Option<bool>,
    #[serde(skip)]
    query: Option<Query>,
    operation: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    input_span: Option<[u32; 2]>,
    status: &'static str,
    reason: &'static str,
    output: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    also_empty: Option<&'static str>,
    boolean_successors: Option<[bool; 2]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    dispatch: Vec<Write>,
}

impl Transition {
    fn classify(&mut self, payload: &'static str, empty: Option<&'static str>, seeded: bool) {
        if self.also_empty.is_some() && self.output != payload {
            self.output = "unknown";
            self.also_empty = None;
        }
        (self.status, self.reason) = if !seeded {
            ("UNSUPPORTED", "unknown_initializer")
        } else if self.output == "unknown" {
            (
                "UNSUPPORTED",
                match self.operation {
                    "escape" => "unresolved_consumer",
                    "update" => "unresolved_updater",
                    "+=" => "unresolved_addition",
                    "pattern" => "unresolved_pattern",
                    _ => "unresolved_value",
                },
            )
        } else if Some(self.output) == empty {
            ("PRESERVES", "initial_empty")
        } else if self.output == payload {
            ("PRESERVES", "payload")
        } else {
            ("VIOLATED", "incompatible_kind")
        };
    }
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
                "===" | "!==" | "==" | "!=" | "<" | ">" | "<=" | ">=" | "in" | "instanceof"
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
            initial_payload: None,
            binding: None,
            input: expr.map(|e| super::calls::bytes(e.span())),
            shadowed: false,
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
        operation: &'static str,
        input: Option<Span>,
        value: Option<(&'static str, Option<[bool; 2]>)>,
        query: Option<Query>,
    ) {
        let (output, boolean_successors) = value.unwrap_or(("unknown", None));
        self.transitions.push(Transition {
            setter_use: None,
            shadowed_guard: None,
            query,
            operation,
            input_span: input.map(|s| [s.start, s.end]),
            status: "UNSUPPORTED",
            reason: "unresolved_value",
            span: [span.start, span.end],
            output,
            boolean_successors,
            also_empty: None,
            dispatch: vec![],
        });
    }

    pub(super) fn proposal(
        &self,
        mut eval: impl FnMut(&Query, &mut Vec<Source>) -> Result<&'static str, String>,
    ) -> Result<Option<&'static str>, String> {
        if self.initial_empty.is_some() {
            if self.invariant != "unknown" {
                return Ok((self.invariant != "function").then_some(self.invariant));
            }
            for t in self.transitions.iter().take(16) {
                if let Some(query) = &t.query {
                    let kind = eval(query, &mut vec![])?;
                    if !matches!(kind, "unknown" | "function" | "undefined" | "null") {
                        return Ok(Some(kind));
                    }
                }
            }
            return Ok(self
                .transitions
                .iter()
                .take(16)
                .filter_map(|t| t.query.as_ref())
                .find_map(Query::collection_proposal));
        }
        let initial = if let Some(seed) = &self.seed {
            eval(seed, &mut vec![])?
        } else {
            self.invariant
        };
        Ok(match initial {
            "function" | "null" | "undefined" => None,
            "unknown" => self.transitions.iter().find_map(|t| match t.output {
                "function" | "null" | "undefined" => None,
                "unknown" => matches!(t.operation, "++" | "--" | "+=" | "-=" | "*=" | "/=" | "%=")
                    .then_some("number"),
                k => Some(k),
            }),
            k => Some(k),
        })
    }

    pub(super) fn refine(
        &mut self,
        mut eval: impl FnMut(&Query, &'static str, &mut Vec<Source>) -> Result<&'static str, String>,
    ) -> Result<(), String> {
        if let Some(seed) = &self.seed {
            let ty = eval(seed, "unknown", &mut self.sources)?;
            if ty != "unknown" {
                self.seed = None;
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
                t.output = if t.operation == "+="
                    && self.invariant == "number"
                    && let Some(empty) = self.initial_empty
                {
                    let numeric = eval(&query, "number", &mut self.sources)?;
                    if numeric == eval(&query, empty, &mut self.sources)? {
                        numeric
                    } else {
                        "unknown"
                    }
                } else {
                    eval(&query, prior, &mut self.sources)?
                };
                if t.output == "unknown" {
                    self.sources.truncate(count);
                } else {
                    continue;
                }
                t.query = Some(query);
            }
        }
        Ok(())
    }

    pub(super) fn resolve_paths(
        &mut self,
        mut eval: impl FnMut(&Query, &'static str, &mut Vec<Source>) -> Result<Domain, String>,
    ) -> Result<(), String> {
        if let Some(seed) = &self.seed {
            let mut sources = vec![];
            let possible = eval(seed, "unknown", &mut sources)?;
            if let (Some(payload), Some(empty)) = (possible.payload, possible.empty)
                && sources.len() + self.sources.len() <= 64
            {
                let mut candidate = self.clone();
                candidate.seed = None;
                candidate.invariant = payload;
                candidate.initial_empty = Some(empty);
                candidate.initial_payload = Some(true);
                for source in sources {
                    if !candidate.sources.contains(&source) {
                        candidate.sources.push(source);
                    }
                }
                candidate.nullable_writes(empty, &mut eval)?;
                if candidate
                    .transitions
                    .iter()
                    .all(|t| t.output == payload || t.output == empty)
                {
                    *self = candidate;
                }
            }
        } else if let Some(empty) = self.initial_empty {
            self.nullable_writes(empty, &mut eval)?;
        }
        Ok(())
    }

    fn nullable_writes(
        &mut self,
        empty: &'static str,
        eval: &mut impl FnMut(&Query, &'static str, &mut Vec<Source>) -> Result<Domain, String>,
    ) -> Result<(), String> {
        if self.invariant == "unknown"
            && let Some(payload) = self
                .transitions
                .iter()
                .map(|t| t.output)
                .find(|k| !matches!(*k, "unknown" | "null" | "undefined" | "function"))
        {
            self.invariant = payload;
        }
        let mut proposal = self.invariant;
        if proposal == "unknown" {
            for query in self
                .transitions
                .iter()
                .filter(|t| t.operation == "update")
                .filter_map(|t| t.query.as_ref())
            {
                if let Some(payload) = eval(query, empty, &mut vec![])?.payload {
                    proposal = payload;
                    break;
                }
            }
        }
        for t in &mut self.transitions {
            let Some(query) = t.query.take() else {
                continue;
            };
            let count = self.sources.len();
            let possible = if t.operation == "update" && proposal != "unknown" {
                let first = eval(&query, empty, &mut self.sources)?;
                let second = eval(&query, proposal, &mut self.sources)?;
                first.union(second)
            } else {
                eval(&query, "unknown", &mut self.sources)?
            };
            if possible.empty.is_some_and(|k| k != empty)
                || possible
                    .payload
                    .is_some_and(|k| proposal != "unknown" && k != proposal)
                || !possible.known()
            {
                self.sources.truncate(count);
                continue;
            }
            if let Some(payload) = possible.payload {
                proposal = payload;
                self.invariant = payload;
                t.output = payload;
                t.also_empty = possible.empty;
            } else {
                t.output = empty;
            }
        }
        Ok(())
    }

    pub(super) fn resolve_cache(&mut self, sources: Vec<Source>) {
        let Some(payload) = self
            .transitions
            .iter()
            .map(|t| t.output)
            .find(|k| *k != "undefined")
        else {
            return;
        };
        if self.seed.is_none()
            || matches!(payload, "unknown" | "null" | "function")
            || self
                .transitions
                .iter()
                .any(|t| t.operation != "=" || t.output != payload && t.output != "undefined")
            || self.sources.len() + sources.len() > 64
        {
            return;
        }
        for source in sources {
            if !self.sources.contains(&source) {
                self.sources.push(source);
            }
        }
        self.seed = None;
        self.initial_empty = Some("undefined");
        self.initial_payload = Some(true);
        self.invariant = payload;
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
                    } else if empty.is_some()
                        && self.invariant != "unknown"
                        && writes.iter().any(|w| w.output == self.invariant)
                        && writes
                            .iter()
                            .all(|w| w.output == self.invariant || Some(w.output) == empty)
                    {
                        transition.also_empty = empty;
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
            for t in &mut self.transitions {
                t.classify("unknown", None, false);
            }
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
        for t in &mut self.transitions {
            t.classify(self.invariant, self.initial_empty, true);
        }
        let structured =
            matches!(self.invariant, "record" | "array") || self.initial_empty.is_some();
        let mut result = if self.transitions.iter().any(|t| t.status == "VIOLATED") {
            Check::new(
                kind,
                "VIOLATED",
                if structured {
                    "state_kind_change"
                } else {
                    "primitive_kind_change"
                },
            )
        } else if self.invariant == "unknown" {
            Check::new(kind, "UNSUPPORTED", "unestablished_payload")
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

fn hook_seed(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<State> {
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
        if let Some(callback) = Query::callback(sem, expr, true) {
            *query = callback;
        } else {
            query.lazy_initializer();
        }
    }
    Some(model)
}

fn shadowed(sem: &Semantic<'_>, node: oxc_semantic::NodeId) -> bool {
    let scope = sem.nodes().get_node(node).scope_id();
    ["Array", "Map", "Set", "Blob", "Promise", "Uint8Array"]
        .iter()
        .any(|key| sem.scoping().find_binding(scope, (*key).into()).is_some())
}

fn hook_state(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<State> {
    let mut model = hook_seed(sem, call)?;
    model.shadowed = shadowed(sem, call.node_id.get());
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
    if p.rest.is_none()
        && let [Some(BindingPattern::BindingIdentifier(value))] = p.elements.as_slice()
    {
        model.binding = Some(super::calls::bytes(value.span));
        model.symbol = stable(sem.scoping(), value);
        return Some(model);
    }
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
        model.binding = Some(super::calls::bytes(value.span));
        model.symbol = stable(sem.scoping(), value);
    }
    setter_transitions(sem, id, &mut model)?;
    Some(model)
}

fn setter_transitions(
    sem: &Semantic<'_>,
    id: &oxc_ast::ast::BindingIdentifier<'_>,
    model: &mut State,
) -> Option<()> {
    let nodes = sem.nodes();
    for reference in sem.scoping().get_resolved_references(id.symbol_id.get()?) {
        let span = nodes.kind(reference.node_id()).span();
        let mut query = None;
        let mut operation = "escape";
        let mut input = None;
        let value = match nodes.parent_kind(reference.node_id()) {
            AstKind::CallExpression(c)
                if !c.optional && c.callee.span() == span && c.arguments.len() == 1 =>
            {
                let arg = c.arguments[0].as_expression();
                input = arg.map(GetSpan::span);
                operation = if matches!(
                    arg.map(Expression::without_parentheses),
                    Some(
                        Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_)
                    )
                ) {
                    "update"
                } else {
                    "dispatch"
                };
                let action = arg.and_then(|e| update(sem, e));
                let result =
                    action.map(|(e, prev)| outcome(sem, e, prev, model.invariant, 0, &mut 128));
                if result.is_none_or(|(ty, _)| ty == "unknown") {
                    query = if operation == "update"
                        && action.is_some_and(|(e, _)| input == Some(e.span()))
                    {
                        arg.and_then(|e| Query::callback(sem, e, false))
                    } else {
                        action.map(|(e, prev)| Query::new(sem, e, prev.or(model.symbol), "="))
                    };
                    if operation == "dispatch"
                        && let Some(q) = &mut query
                    {
                        q.action();
                    }
                }
                result
            }
            _ => None,
        };
        if operation == "escape" {
            if let AstKind::CallExpression(c) = nodes.parent_kind(reference.node_id()) {
                query = Query::fulfillment(sem, c, span);
            } else if model.initial_empty == Some("null") {
                query = Some(Query::nullable_ref(super::calls::bytes(span)));
            }
        }
        model.record(span, operation, input, value, query);
        if shadowed(sem, reference.node_id()) {
            model.transitions.last_mut()?.shadowed_guard = Some(true);
        } else if operation == "escape" {
            model.transitions.last_mut()?.setter_use = match nodes.parent_kind(reference.node_id())
            {
                AstKind::ObjectProperty(p) if p.value.span() == span => {
                    Some(if p.shorthand { "shorthand" } else { "value" })
                }
                AstKind::CallExpression(c) if c.arguments.iter().any(|a| a.span() == span) => {
                    Some("value")
                }
                _ => None,
            };
        }
    }
    Some(())
}

pub(super) fn hook(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Check {
    if let Some(model) = hook_state(sem, call) {
        model.check("hook_state", call.span)
    } else {
        Check::at("hook_state", "unmodeled_state_or_binding", call.span)
    }
}

fn pair_rhs(sem: &Semantic<'_>, target: &ArrayAssignmentTarget<'_>) -> Option<Span> {
    let [
        Some(AssignmentTargetMaybeDefault::AssignmentTargetIdentifier(a)),
        Some(AssignmentTargetMaybeDefault::AssignmentTargetIdentifier(b)),
    ] = target.elements.as_slice()
    else {
        return None;
    };
    let AstKind::AssignmentExpression(e) = sem.nodes().parent_kind(target.node_id.get()) else {
        return None;
    };
    (a.name != b.name && target.rest.is_none() && e.operator.as_str() == "=")
        .then_some(e.right.span())
}

fn function_literal(e: &Expression<'_>) -> bool {
    matches!(
        e.without_parentheses(),
        Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_)
    )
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
        if d.init.as_ref().is_some_and(function_literal) {
            m.seed = None;
            m.invariant = "function";
        }
        m.symbol = Some(id.span.start);
        m.shadowed = shadowed(sem, d.node_id.get());
        m.binding = Some(super::calls::bytes(id.span));
    }
    let mut seen = false;
    for r in writes {
        seen = true;
        let Some(m) = &mut model else { break };
        let span = sem.nodes().kind(r.node_id()).span();
        let value = match sem.nodes().parent_kind(r.node_id()) {
            AstKind::AssignmentExpression(a) if a.left.span() == span => {
                let rhs = outcome(sem, &a.right, Some(id.span.start), m.invariant, 0, &mut 128);
                if a.operator.as_str() == "=" && function_literal(&a.right) {
                    Some(("function", None))
                } else if a.operator.as_str() == "=" {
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
                            "store"
                        } else {
                            op.strip_suffix('=').unwrap_or("unknown")
                        },
                    ))
                }
                AstKind::UpdateExpression(u) if u.argument.span() == span => {
                    Some(Query::increment())
                }
                AstKind::ArrayAssignmentTarget(target) => {
                    Query::unpack(sem, target, span, id.span.start)
                }
                _ => None,
            }
        } else {
            None
        };
        let (operation, input) = match sem.nodes().parent_kind(r.node_id()) {
            AstKind::AssignmentExpression(a) if a.left.span() == span => {
                (a.operator.as_str(), Some(a.right.span()))
            }
            AstKind::UpdateExpression(u) if u.argument.span() == span => {
                (u.operator.as_str(), None)
            }
            AstKind::ArrayAssignmentTarget(target) => ("pattern", pair_rhs(sem, target)),
            _ => ("pattern", None),
        };
        m.record(span, operation, input, value, query);
        if shadowed(sem, r.node_id()) {
            m.transitions.last_mut()?.shadowed_guard = Some(true);
        }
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

pub(super) fn optimistic(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Check {
    let mut check = Check::at("hook_state", "unsupported_state_protocol", call.span);
    if let Some(mut state) = hook_state(sem, call) {
        state.invariant = "unknown";
        state.symbol = None;
        state.initial_empty = None;
        state.initial_boolean = None;
        state.seed = None;
        for t in &mut state.transitions {
            t.query = None;
            t.output = "unknown";
            t.boolean_successors = None;
            t.operation = "optimistic";
            t.reason = "unsupported_protocol";
        }
        state.record(
            call.span,
            "rebase",
            call.arguments.first().map(GetSpan::span),
            None,
            None,
        );
        state.transitions.rotate_right(1);
        state.transitions[0].reason = "unsupported_protocol";
        check.state = Some(state);
    }
    check
}

impl Check {
    #[must_use]
    pub fn state_binding(&self) -> Option<[u32; 2]> {
        self.state.as_ref()?.binding
    }

    #[must_use]
    pub fn state_initializer(&self) -> Option<([u32; 2], bool)> {
        let state = self.state.as_ref()?;
        state.seed.as_ref()?;
        Some((state.input?, state.shadowed))
    }

    #[must_use]
    pub const fn emitted_span(&self) -> Option<[u32; 2]> {
        self.span
    }
}
