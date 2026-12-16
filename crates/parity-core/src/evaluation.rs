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

#[derive(PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Part {
    Field { key: String, value: Expr },
    Branch { test: Expr, yes: Config, no: Config },
}

#[derive(PartialEq, Serialize)]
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
    GlobalUndefined {},
}

#[derive(PartialEq, Serialize)]
pub(crate) struct Call {
    pub(crate) slot: Bytes,
    pub(crate) binding: Named,
    pub(crate) arguments: Vec<Expr>,
}

#[derive(PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Logic {
    And,
    Or,
    Nullish,
}

pub(crate) fn assumed_calls(parts: &[Part]) -> usize {
    parts
        .iter()
        .map(|p| match p {
            Part::Field { value, .. } => value.assumed_calls(),
            Part::Branch { test, yes, no } => {
                test.assumed_calls() + assumed_calls(yes) + assumed_calls(no)
            }
        })
        .sum()
}

impl Expr {
    pub(crate) fn assumed_calls(&self) -> usize {
        let count = |items: &[Self]| items.iter().map(Self::assumed_calls).sum::<usize>();
        match self {
            Self::Read(_) | Self::Literal(_) | Self::GlobalUndefined {} => 0,
            Self::Negate(base) | Self::Get { base, .. } => base.assumed_calls(),
            Self::Object(parts) => assumed_calls(parts),
            Self::Array(items) => count(items),
            Self::Logical { left, right, .. } => left.assumed_calls() + right.assumed_calls(),
            Self::Choose { test, yes, no } => {
                test.assumed_calls() + yes.assumed_calls() + no.assumed_calls()
            }
            Self::Call(call) => usize::from(!call.binding.factory()) + count(&call.arguments),
        }
    }
}
