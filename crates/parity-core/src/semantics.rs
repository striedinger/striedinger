use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Domain {
    #[serde(rename = "number-boolean-null-undefined")]
    Modeled,
    Number,
    NumberUndefined,
    Boolean,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(try_from = "String", into = "String")]
pub struct Label([u8; 16]);

impl TryFrom<String> for Label {
    type Error = String;
    fn try_from(text: String) -> Result<Self, Self::Error> {
        if text.len() > 16 || !text.bytes().all(|b| (32..=126).contains(&b)) {
            return Err("return labels require at most 16 printable ASCII characters".into());
        }
        let mut bytes = [0; 16];
        bytes[..text.len()].copy_from_slice(text.as_bytes());
        Ok(Self(bytes))
    }
}
impl From<Label> for String {
    fn from(label: Label) -> Self {
        label
            .0
            .into_iter()
            .take_while(|b| *b != 0)
            .map(char::from)
            .collect()
    }
}
impl Label {
    pub(crate) const fn encoding(self) -> u128 {
        u128::from_be_bytes(self.0)
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", content = "payload", rename_all = "snake_case")]
pub enum Value {
    Number(#[serde(with = "bits")] u64),
    Boolean(bool),
    Undefined,
    Null,
    String(Label),
}
impl Value {
    pub(crate) fn number(left_number: f64) -> Self {
        Self::Number(left_number.to_bits())
    }
    pub(crate) fn numeric(self) -> f64 {
        match self {
            Self::Number(right) => f64::from_bits(right),
            Self::Boolean(right) => f64::from(u8::from(right)),
            Self::Undefined => f64::NAN,
            Self::Null => 0.0,
            Self::String(_) => unreachable!("validated terminal label"),
        }
    }
    pub(crate) fn truthy(self) -> bool {
        match self {
            Self::Number(right) => {
                let n = f64::from_bits(right);
                n != 0.0 && !n.is_nan()
            }
            Self::Boolean(right) => right,
            Self::Undefined | Self::Null => false,
            Self::String(_) => unreachable!("validated terminal label"),
        }
    }
    #[must_use]
    pub fn same_value(self, other: Self) -> bool {
        self == other
            || matches!((self,other),(Self::Number(left),Self::Number(right)) if f64::from_bits(left).is_nan() && f64::from_bits(right).is_nan())
    }
}

macro_rules! operators {
    ($name:ident { $($variant:ident => $token:literal),+ $(,)? }) => {
        #[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
        pub enum $name {
            $(#[serde(rename=$token)]
              $variant),+
        }
        impl $name {
            #[must_use]
            pub const fn as_str(self) -> &'static str {
                match self { $(Self::$variant => $token),+ }
            }
            pub(crate) fn parse(token: &str) -> Result<Self, String> {
                match token {
                    $($token => Ok(Self::$variant),)+
                    _ => Err(format!("unsupported operator {token}")),
                }
            }
        }
    }
}

operators! { UnaryOp {
    Not => "!",
    Negate => "-",
    ToNumber => "+",
    BitNot => "~",
    Absolute => "Math.abs",
    Floor => "Math.floor",
    Round => "Math.round",
    PowerTen => "power-ten",
    IsFinite => "Number.isFinite",
    IsSafeInteger => "Number.isSafeInteger",
    IsNumber => "typeof-number",
}}
operators! { BinaryOp {
    Add => "+",
    Subtract => "-",
    Multiply => "*",
    Divide => "/",
    BitAnd => "&",
    BitOr => "|",
    BitXor => "^",
    Greater => ">",
    Less => "<",
    GreaterEqual => ">=",
    LessEqual => "<=",
    StrictEqual => "===",
    StrictUnequal => "!==",
    And => "&&",
    Or => "||",
    Coalesce => "??",
    Max => "max",
    Hypot => "Math.hypot",
    SameValue => "Object.is",
}}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub enum Expr {
    Literal(Value),
    Input(usize),
    Unary(UnaryOp, Box<Self>),
    Binary(BinaryOp, Box<Self>, Box<Self>),
    Select(Box<Self>, Box<Self>, Box<Self>),
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(try_from = "RawFunction")]
pub struct Function {
    pub(crate) arity: usize,
    pub(crate) result: Expr,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawFunction {
    arity: usize,
    result: Expr,
}

impl TryFrom<RawFunction> for Function {
    type Error = String;
    fn try_from(raw: RawFunction) -> Result<Self, String> {
        if raw.arity > 4 {
            return Err("invalid IR arity".into());
        }
        raw.result.validate(raw.arity, 1, &mut 4096, true)?;
        Ok(Self {
            arity: raw.arity,
            result: raw.result,
        })
    }
}

impl Expr {
    pub(crate) fn validate(
        &self,
        arity: usize,
        depth: usize,
        remaining: &mut usize,
        terminal: bool,
    ) -> Result<(), String> {
        if *remaining == 0 || depth > 128 {
            return Err("IR budget exceeded".into());
        }
        *remaining -= 1;
        let mut check = |child: &Self, tail| child.validate(arity, depth + 1, remaining, tail);
        match self {
            Self::Literal(Value::String(_)) if !terminal => {
                Err("string literals supported only as return labels".into())
            }
            Self::Input(index) if *index >= arity => Err("input index outside arity".into()),
            Self::Input(_) | Self::Literal(_) => Ok(()),
            Self::Unary(_, a) => check(a, false),
            Self::Binary(_, a, b) => {
                check(a, false)?;
                check(b, false)
            }
            Self::Select(t, a, b) => {
                check(t, false)?;
                check(a, terminal)?;
                check(b, terminal)
            }
        }
    }
}

impl Function {
    #[must_use]
    pub const fn arity(&self) -> usize {
        self.arity
    }
    #[must_use]
    pub const fn result(&self) -> &Expr {
        &self.result
    }
}

fn int32(v: Value) -> i32 {
    let n = v.numeric();
    if !n.is_finite() || n == 0.0 {
        return 0;
    }
    let r = n.trunc().rem_euclid(4_294_967_296.0);
    let signed = if r >= 2_147_483_648.0 {
        r - 4_294_967_296.0
    } else {
        r
    };
    num_traits::ToPrimitive::to_i32(&signed).unwrap_or_default()
}

#[doc = "# Errors\nRejects arity mismatches, string inputs and paths requiring implementation-approximated math."]
pub fn evaluate(function: &Function, inputs: &[Value]) -> Result<Value, String> {
    if inputs.len() != function.arity {
        return Err("inputs must match function arity".into());
    }
    if inputs.iter().any(|input| matches!(input, Value::String(_))) {
        return Err("return labels cannot be inputs".into());
    }
    interpret(&function.result, inputs)
        .ok_or_else(|| "implementation-approximated result is symbolic only".into())
}

fn round(n: f64) -> Value {
    let z = n.trunc();
    let residual = n - z;
    Value::number(if residual >= 0.5 {
        z + 1.0
    } else if residual < -0.5 {
        z - 1.0
    } else {
        z
    })
}

fn interpret(expression: &Expr, inputs: &[Value]) -> Option<Value> {
    Some(match expression {
        Expr::Literal(v) => *v,
        Expr::Input(i) => inputs[*i],
        Expr::Select(t, left, right) => interpret(
            if interpret(t, inputs)?.truthy() {
                left
            } else {
                right
            },
            inputs,
        )?,
        Expr::Unary(op, left) => {
            let left = interpret(left, inputs)?;
            match op {
                UnaryOp::PowerTen => return None,
                UnaryOp::IsNumber => Value::Boolean(matches!(left, Value::Number(_))),
                UnaryOp::IsSafeInteger => Value::Boolean(matches!(left, Value::Number(bits) if {
                    let n = f64::from_bits(bits);
                    n.abs() < 9_007_199_254_740_992.0 && n.fract() == 0.0
                })),
                UnaryOp::Absolute => Value::number(left.numeric().abs()),
                UnaryOp::Floor => Value::number(left.numeric().floor()),
                UnaryOp::Round => round(left.numeric()),
                UnaryOp::IsFinite => Value::Boolean(
                    matches!(left, Value::Number(bits) if f64::from_bits(bits).is_finite()),
                ),
                UnaryOp::Not => Value::Boolean(!left.truthy()),
                UnaryOp::Negate => Value::number(-left.numeric()),
                UnaryOp::ToNumber => Value::number(left.numeric()),
                UnaryOp::BitNot => Value::number(f64::from(!int32(left))),
            }
        }
        Expr::Binary(op, left, right) => {
            let left = interpret(left, inputs)?;
            match op {
                BinaryOp::And if !left.truthy() => return Some(left),
                BinaryOp::Or if left.truthy() => return Some(left),
                BinaryOp::Coalesce if !matches!(left, Value::Undefined | Value::Null) => {
                    return Some(left);
                }
                _ => (),
            }
            let right = interpret(right, inputs)?;
            let left_number = left.numeric();
            let right_number = right.numeric();
            match op {
                BinaryOp::And | BinaryOp::Or | BinaryOp::Coalesce => right,
                BinaryOp::Add => Value::number(left_number + right_number),
                BinaryOp::Subtract => Value::number(left_number - right_number),
                BinaryOp::Multiply => Value::number(left_number * right_number),
                BinaryOp::Divide => Value::number(left_number / right_number),
                BinaryOp::BitAnd => Value::number(f64::from(int32(left) & int32(right))),
                BinaryOp::BitOr => Value::number(f64::from(int32(left) | int32(right))),
                BinaryOp::BitXor => Value::number(f64::from(int32(left) ^ int32(right))),
                BinaryOp::Greater => Value::Boolean(left_number > right_number),
                BinaryOp::Less => Value::Boolean(left_number < right_number),
                BinaryOp::GreaterEqual => Value::Boolean(left_number >= right_number),
                BinaryOp::LessEqual => Value::Boolean(left_number <= right_number),
                BinaryOp::StrictEqual | BinaryOp::StrictUnequal => {
                    let eq = match (left, right) {
                        (Value::Number(_), Value::Number(_)) => {
                            left_number.partial_cmp(&right_number)
                                == Some(std::cmp::Ordering::Equal)
                        }
                        _ => left == right,
                    };
                    Value::Boolean(if *op == BinaryOp::StrictEqual {
                        eq
                    } else {
                        !eq
                    })
                }
                BinaryOp::Hypot => return None,
                BinaryOp::SameValue => Value::Boolean(left.same_value(right)),
                BinaryOp::Max => Value::number(if left_number.is_nan() || right_number.is_nan() {
                    f64::NAN
                } else if left_number == 0.0 && right_number == 0.0 {
                    if left_number.is_sign_positive() || right_number.is_sign_positive() {
                        0.0
                    } else {
                        -0.0
                    }
                } else if left_number > right_number {
                    left_number
                } else {
                    right_number
                }),
            }
        }
    })
}

#[doc = "# Errors\nRejects mismatched arities. Skips probes requiring implementation-approximated math."]
pub fn counterexamples(
    left: &Function,
    right: &Function,
    domains: &[Domain],
) -> Result<Vec<Vec<Value>>, String> {
    if left.arity != right.arity || domains.len() != left.arity {
        return Err("domains must match both function arities".into());
    }
    let numbers = [
        0.0,
        -0.0,
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
        1.0,
        -1.0,
        0.5,
        10.0,
        100.0,
        f64::EPSILON,
        9_007_199_254_740_992.0,
        4_294_967_295.0,
        2_147_483_648.0,
        f64::MIN_POSITIVE,
        f64::MAX,
    ];
    let choices: Vec<Vec<Value>> = domains
        .iter()
        .map(|d| match d {
            Domain::Modeled => numbers
                .iter()
                .map(|n| Value::number(*n))
                .chain([
                    Value::Boolean(false),
                    Value::Boolean(true),
                    Value::Null,
                    Value::Undefined,
                ])
                .collect(),
            Domain::Boolean => vec![Value::Boolean(false), Value::Boolean(true)],
            Domain::Number => numbers.iter().map(|n| Value::number(*n)).collect(),
            Domain::NumberUndefined => numbers
                .iter()
                .map(|n| Value::number(*n))
                .chain([Value::Undefined])
                .collect(),
        })
        .collect();
    let mut result = Vec::new();
    let mut axes = vec![0];
    let mut size = 1;
    for choice in &choices {
        axes.extend((1..choice.len()).map(|i| i * size));
        size *= choice.len();
    }
    let mixed = (1..size).filter(|index| {
        let mut n = *index;
        choices
            .iter()
            .filter(|c| {
                let varies = n % c.len() != 0;
                n /= c.len();
                varies
            })
            .take(2)
            .count()
            == 2
    });
    for index in axes.into_iter().chain(mixed).take(4096) {
        let mut n = index;
        let inputs: Vec<_> = choices
            .iter()
            .map(|c| {
                let v = c[n % c.len()];
                n /= c.len();
                v
            })
            .collect();
        if let Some(a) = interpret(&left.result, &inputs)
            && let Some(b) = interpret(&right.result, &inputs)
            && !a.same_value(b)
        {
            result.push(inputs);
            if result.len() == 8 {
                break;
            }
        }
    }
    Ok(result)
}

mod bits {
    use serde::{Deserialize, Deserializer, Serializer};
    pub fn serialize<S: Serializer>(
        bits: impl std::fmt::LowerHex,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&format!("{bits:016x}"))
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
        let text = String::deserialize(deserializer)?;
        if text.len() != 16
            || !text
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
        {
            return Err(serde::de::Error::custom("expected 16 hexadecimal digits"));
        }
        u64::from_str_radix(&text, 16).map_err(serde::de::Error::custom)
    }
}
