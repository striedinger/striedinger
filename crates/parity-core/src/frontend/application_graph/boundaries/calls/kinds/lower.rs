use super::{Expression, Kind, Range, Semantic, Statement, UNKNOWN, bytes, read, state};
use oxc_ast::ast::CallExpression;

#[derive(Clone)]
pub(in crate::frontend::application_graph::boundaries) struct Query {
    pub(super) previous: Option<u32>,
    pub(super) op: Kind,
    pub(super) term: Term,
}

#[derive(Clone)]
pub(super) enum Term {
    Value(Kind),
    Reference(u32),
    Initializer(u32),
    Call(u32, Vec<Self>),
    Operator(Kind, Box<(Self, Self)>),
    Global(Range, Kind),
}

impl Query {
    pub(in crate::frontend::application_graph::boundaries) fn new(
        sem: &Semantic<'_>,
        e: &Expression<'_>,
        slot: Option<u32>,
        op: Kind,
    ) -> Self {
        Self {
            previous: slot,
            op,
            term: Term::lower(sem, e),
        }
    }

    pub(in crate::frontend::application_graph::boundaries) fn increment() -> Self {
        Self {
            previous: None,
            op: "increment",
            term: Term::Value(UNKNOWN),
        }
    }

    pub(in crate::frontend::application_graph::boundaries) fn lazy_initializer(&mut self) {
        if let Term::Reference(slot) = self.term {
            self.term = Term::Initializer(slot);
        }
    }
}

fn global(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<Kind> {
    let (base, key) = match call.callee.without_parentheses() {
        Expression::Identifier(id) => (id.as_ref(), None),
        Expression::StaticMemberExpression(m) if !m.optional => {
            let Expression::Identifier(id) = m.object.without_parentheses() else {
                return None;
            };
            (id.as_ref(), Some(m.property.name.as_str()))
        }
        _ => return None,
    };
    if sem
        .scoping()
        .get_reference(base.reference_id.get()?)
        .symbol_id()
        .is_some()
    {
        return None;
    }
    match (base.name.as_str(), key) {
        (
            "Math",
            Some(
                "abs" | "acos" | "acosh" | "asin" | "asinh" | "atan" | "atanh" | "atan2" | "ceil"
                | "cbrt" | "clz32" | "cos" | "cosh" | "exp" | "expm1" | "floor" | "fround"
                | "hypot" | "imul" | "log" | "log10" | "log1p" | "log2" | "max" | "min" | "pow"
                | "random" | "round" | "sign" | "sin" | "sinh" | "sqrt" | "tan" | "tanh" | "trunc",
            ),
        )
        | ("Date", Some("now" | "parse" | "UTC"))
        | ("Number" | "parseFloat" | "parseInt", None)
        | ("Number", Some("parseFloat" | "parseInt")) => Some("number"),
        ("BigInt", None | Some("asIntN" | "asUintN")) => Some("bigint"),
        ("Boolean" | "isFinite" | "isNaN", None)
        | ("Number", Some("isFinite" | "isSafeInteger" | "isNaN" | "isInteger"))
        | ("Array", Some("isArray"))
        | ("Object", Some("is" | "hasOwn")) => Some("boolean"),
        (
            "String" | "Date" | "decodeURI" | "encodeURI" | "decodeURIComponent"
            | "encodeURIComponent",
            None,
        )
        | ("String", Some("fromCharCode" | "fromCodePoint" | "raw")) => Some("string"),
        ("Array", None | Some("from" | "of"))
        | (
            "Object",
            Some("keys" | "values" | "entries" | "getOwnPropertyNames" | "getOwnPropertySymbols"),
        ) => Some("array"),
        ("Object", Some("fromEntries")) => Some("record"),
        _ => None,
    }
}

impl Term {
    pub(super) fn lower(sem: &Semantic<'_>, e: &Expression<'_>) -> Self {
        Self::build(sem, e, 0, &mut 128)
    }

    fn build(sem: &Semantic<'_>, e: &Expression<'_>, depth: u8, left: &mut usize) -> Self {
        if depth >= 10 || *left == 0 {
            return Self::Value(UNKNOWN);
        }
        *left -= 1;
        if let Some(kind) = state::known_kind(sem, e) {
            return Self::Value(kind);
        }
        let mut sub = |e: &Expression<'_>| Self::build(sem, e, depth + 1, left);
        match e.without_parentheses() {
            Expression::Identifier(_) => {
                read(sem.scoping(), e).map_or(Self::Value(UNKNOWN), Self::Reference)
            }
            Expression::CallExpression(c) if !c.optional => {
                if let Some(ty) = global(sem, c) {
                    return Self::Global(bytes(c.span), ty);
                }
                if let Some(slot) = read(sem.scoping(), &c.callee)
                    && c.arguments.len() <= 16
                    && let Some(args) = c
                        .arguments
                        .iter()
                        .map(|a| a.as_expression().map(&mut sub))
                        .collect::<Option<Vec<_>>>()
                {
                    return Self::Call(slot, args);
                }
                if let Expression::StaticMemberExpression(m) = c.callee.without_parentheses()
                    && !m.optional
                {
                    let op = match m.property.name.as_str() {
                        "toString" => "stringify",
                        "charAt" | "concat" | "normalize" | "padEnd" | "padStart" | "repeat"
                        | "slice" | "substring" | "toLowerCase" | "toUpperCase" | "trim"
                        | "trimEnd" | "trimStart" => "string_result",
                        "charCodeAt" | "indexOf" | "lastIndexOf" => "number_result",
                        "includes" | "endsWith" | "startsWith" => "boolean_result",
                        _ => return Self::Value(UNKNOWN),
                    };
                    return Self::Operator(op, Box::new((sub(&m.object), Self::Value(UNKNOWN))));
                }
                Self::Value(UNKNOWN)
            }
            Expression::ConditionalExpression(c) => {
                Self::Operator("join", Box::new((sub(&c.consequent), sub(&c.alternate))))
            }
            Expression::LogicalExpression(l) => Self::Operator(
                if l.operator.as_str() == "??" {
                    "??"
                } else {
                    "join"
                },
                Box::new((sub(&l.left), sub(&l.right))),
            ),
            Expression::BinaryExpression(b) => {
                Self::Operator(b.operator.as_str(), Box::new((sub(&b.left), sub(&b.right))))
            }
            Expression::UnaryExpression(u) if matches!(u.operator.as_str(), "-" | "~") => {
                Self::Operator(
                    "numeric",
                    Box::new((sub(&u.argument), Self::Value(UNKNOWN))),
                )
            }
            Expression::StaticMemberExpression(m) if !m.optional && m.property.name == "length" => {
                Self::Operator("length", Box::new((sub(&m.object), Self::Value(UNKNOWN))))
            }
            Expression::StaticMemberExpression(m) if !m.optional => {
                if let Expression::Identifier(id) = m.object.without_parentheses()
                    && id
                        .reference_id
                        .get()
                        .is_some_and(|r| sem.scoping().get_reference(r).symbol_id().is_none())
                    && matches!(
                        (id.name.as_str(), m.property.name.as_str()),
                        (
                            "Number",
                            "EPSILON"
                                | "MAX_VALUE"
                                | "MIN_VALUE"
                                | "MAX_SAFE_INTEGER"
                                | "MIN_SAFE_INTEGER"
                                | "NaN"
                                | "POSITIVE_INFINITY"
                                | "NEGATIVE_INFINITY"
                        ) | (
                            "Math",
                            "E" | "LN10" | "LN2" | "LOG10E" | "LOG2E" | "PI" | "SQRT1_2" | "SQRT2"
                        )
                    )
                {
                    Self::Global(bytes(m.span), "number")
                } else {
                    Self::Value(UNKNOWN)
                }
            }
            _ => Self::Value(UNKNOWN),
        }
    }
}

pub(super) fn block(
    sem: &Semantic<'_>,
    statements: &[Statement<'_>],
    exits: &mut Vec<Term>,
    depth: u8,
    budget: &mut usize,
) -> Option<bool> {
    if depth >= 16 {
        return None;
    }
    for stmt in statements {
        *budget = budget.checked_sub(1)?;
        match stmt {
            Statement::ReturnStatement(r) => {
                if exits.len() >= 16 {
                    return None;
                }
                exits.push(
                    r.argument
                        .as_ref()
                        .map_or(Term::Value("undefined"), |e| Term::lower(sem, e)),
                );
                return Some(true);
            }
            Statement::ThrowStatement(_) => return Some(true),
            Statement::BlockStatement(b) => {
                if block(sem, &b.body, exits, depth + 1, budget)? {
                    return Some(true);
                }
            }
            Statement::IfStatement(i) => {
                let yes = block(
                    sem,
                    std::slice::from_ref(&i.consequent),
                    exits,
                    depth + 1,
                    budget,
                )?;
                if let Some(other) = &i.alternate
                    && block(sem, std::slice::from_ref(other), exits, depth + 1, budget)?
                    && yes
                {
                    return Some(true);
                }
            }
            Statement::VariableDeclaration(_)
            | Statement::ExpressionStatement(_)
            | Statement::FunctionDeclaration(_)
            | Statement::EmptyStatement(_) => (),
            _ => return None,
        }
    }
    Some(false)
}
