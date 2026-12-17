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
}

impl Expressions {
    pub(crate) fn config(&mut self, parts: &[Part]) {
        for p in parts {
            match p {
                Part::Field { value, .. } => self.visit(value),
                Part::Branch { test, yes, no } => {
                    self.visit(test);
                    self.config(yes);
                    self.config(no);
                }
            }
        }
    }

    pub(crate) fn visit(&mut self, expr: &Expr) {
        let items = match expr {
            Expr::Read(_) | Expr::Literal(_) | Expr::GlobalUndefined {} | Expr::Local(_) => return,
            Expr::Negate(base) | Expr::Get { base, .. } => return self.visit(base),
            Expr::Object(parts) => return self.config(parts),
            Expr::Array(items) => items,
            Expr::Logical { left, right, .. } => {
                self.visit(left);
                return self.visit(right);
            }
            Expr::Choose { test, yes, no } => {
                self.visit(test);
                self.visit(yes);
                return self.visit(no);
            }
            Expr::Call(call) => {
                self.assumed_expression_calls += usize::from(!call.binding.factory());
                &call.arguments
            }
            Expr::Closure(c) => {
                self.closures += 1;
                return self.visit(&c.body);
            }
            Expr::Invoke { arguments, .. } => {
                self.deferred_calls += 1;
                arguments
            }
        };
        for e in items {
            self.visit(e);
        }
    }
}
