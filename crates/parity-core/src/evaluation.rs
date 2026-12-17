use serde::Serialize;

pub(crate) type Bytes = [u32; 2];

#[derive(Serialize, PartialEq, Clone)]
pub(crate) struct Named {
    pub(crate) specifier: String,
    pub(crate) export: String,
}

impl Named {
    pub(crate) fn factory(&self) -> bool {
        self.specifier == "react/jsx-runtime" && matches!(self.export.as_str(), "jsx" | "jsxs")
    }

    pub(crate) fn new((specifier, export): (&str, &str)) -> Option<Self> {
        (specifier.len() <= 1024 && export.len() <= 256).then(|| Self {
            specifier: specifier.to_owned(),
            export: export.to_owned(),
        })
    }
}

pub(crate) type Config = Vec<Part>;

#[derive(Clone, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Part {
    Field { key: String, value: Expr },
    Branch { test: Expr, yes: Config, no: Config },
}

#[derive(Clone, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Expr {
    Literal(String),
    Read(Bytes),
    Get {
        base: Box<Self>,
        key: String,
    },
    Negate(Box<Self>),
    OptionalGet {
        base: Box<Self>,
        key: String,
    },
    Binary {
        op: Binary,
        left: Box<Self>,
        right: Box<Self>,
    },
    Template {
        head: String,
        parts: Vec<Substitution>,
    },
    Method {
        receiver: Box<Self>,
        key: String,
        arguments: Vec<Self>,
    },
    Apply {
        callee: Box<Self>,
        arguments: Vec<Self>,
    },
    GlobalBoolean {},
    GlobalMath {},
    Allocation(Box<Allocation>),
    Choose {
        test: Box<Self>,
        yes: Box<Self>,
        no: Box<Self>,
    },
    Object(Config),
    Array(Vec<Self>),
    Logical {
        op: Logic,
        left: Box<Self>,
        right: Box<Self>,
    },
    Call(Box<Call>),
    Closure(Box<Closure>),
    Local(usize),
    Invoke {
        index: usize,
        arguments: Vec<Self>,
    },
    GlobalUndefined {},
}

#[derive(Clone, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Binary {
    StrictEqual,
    StrictNotEqual,
    GreaterThan,
    Add,
    Multiply,
    Divide,
    ComputedGet,
}

#[derive(Clone, PartialEq, Serialize)]
pub(crate) struct Substitution {
    pub(crate) value: Expr,
    pub(crate) tail: String,
}

#[derive(Clone, PartialEq, Serialize)]
pub(crate) struct Allocation {
    pub(crate) name: String,
    pub(crate) code_sha256: String,
    pub(crate) arity: usize,
    pub(crate) asynchronous: bool,
    pub(crate) method: bool,
    pub(crate) captures: Vec<Bytes>,
    pub(crate) globals: Vec<String>,
}

#[derive(Clone, PartialEq, Serialize)]
pub(crate) struct Closure {
    pub(crate) name: String,
    pub(crate) code_sha256: String,
    pub(crate) arity: usize,
    pub(crate) captures: Vec<Bytes>,
    pub(crate) returns: bool,
    pub(crate) body: Expr,
}

#[derive(Clone, PartialEq, Serialize)]
pub(crate) struct Call {
    pub(crate) slot: Bytes,
    pub(crate) binding: Named,
    pub(crate) arguments: Vec<Expr>,
}

#[derive(Clone, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Logic {
    And,
    Or,
    Nullish,
}

#[derive(Default, Serialize)]
pub(crate) struct Expressions {
    assumed_expression_calls: usize,
    closures: usize,
    deferred_calls: usize,
    allocation_only: usize,
    assumed_coercions: usize,
}

impl Expressions {
    pub(crate) fn config(&mut self, parts: &[Part]) {
        self.fields(parts, false);
    }
    fn fields(&mut self, parts: &[Part], deferred: bool) {
        for p in parts {
            match p {
                Part::Field { value, .. } => self.expression(value, deferred),
                Part::Branch { test, yes, no } => {
                    self.expression(test, deferred);
                    self.fields(yes, deferred);
                    self.fields(no, deferred);
                }
            }
        }
    }

    pub(crate) fn visit(&mut self, expr: &Expr) {
        self.expression(expr, false);
    }

    fn expression(&mut self, expr: &Expr, deferred: bool) {
        let items = match expr {
            Expr::Read(_)
            | Expr::Literal(_)
            | Expr::GlobalUndefined {}
            | Expr::Local(_)
            | Expr::GlobalMath {}
            | Expr::GlobalBoolean {} => return,
            Expr::Negate(base) | Expr::OptionalGet { base, .. } | Expr::Get { base, .. } => {
                return self.expression(base, deferred);
            }
            Expr::Allocation(_) => {
                self.allocation_only += 1;
                return;
            }
            Expr::Binary { op, left, right } => {
                self.assumed_coercions += usize::from(matches!(
                    op,
                    Binary::Add
                        | Binary::GreaterThan
                        | Binary::Multiply
                        | Binary::Divide
                        | Binary::ComputedGet
                ));
                self.expression(left, deferred);
                return self.expression(right, deferred);
            }
            Expr::Template { parts, .. } => {
                self.assumed_coercions += parts.len();
                for part in parts {
                    self.expression(&part.value, deferred);
                }
                return;
            }
            Expr::Method {
                receiver: callee,
                arguments,
                ..
            }
            | Expr::Apply { callee, arguments } => {
                if deferred {
                    self.deferred_calls += 1;
                } else {
                    self.assumed_expression_calls += 1;
                }
                self.expression(callee, deferred);
                arguments
            }
            Expr::Object(parts) => return self.fields(parts, deferred),
            Expr::Array(items) => items,
            Expr::Logical { left, right, .. } => {
                self.expression(left, deferred);
                return self.expression(right, deferred);
            }
            Expr::Choose { test, yes, no } => {
                self.expression(test, deferred);
                self.expression(yes, deferred);
                return self.expression(no, deferred);
            }
            Expr::Call(call) => {
                self.assumed_expression_calls += usize::from(!call.binding.factory());
                &call.arguments
            }
            Expr::Closure(c) => {
                self.closures += 1;
                return self.expression(&c.body, true);
            }
            Expr::Invoke { arguments, .. } => {
                self.deferred_calls += 1;
                arguments
            }
        };
        for e in items {
            self.expression(e, deferred);
        }
    }
}
