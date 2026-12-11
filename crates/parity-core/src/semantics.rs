use serde::{Deserialize, Serialize};

/// Explicit runtime input restriction; never inferred from TypeScript annotations.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Domain {
    /// All primitive IEEE binary64 numbers, including NaN and signed zero.
    Number,
    /// Numbers and undefined.
    NumberUndefined,
    /// Primitive booleans.
    Boolean,
}

/// Lossless primitive encoding. Number payload is the IEEE binary64 bit pattern.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", content = "payload", rename_all = "snake_case")]
pub enum Value {
    /// IEEE binary64 bits; all NaNs are observationally equal.
    Number(#[serde(with = "bits")] u64),
    /// Primitive boolean.
    Boolean(bool),
    /// Undefined.
    Undefined,
    /// Null.
    Null,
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
        }
    }
    /// ECMA-262 `SameValue` for the supported primitive value universe.
    /// NaN payloads compare equal; positive and negative zero remain distinct.
    #[must_use]
    pub fn same_value(self, other: Self) -> bool {
        self == other
            || matches!((self,other),(Self::Number(left),Self::Number(right)) if f64::from_bits(left).is_nan() && f64::from_bits(right).is_nan())
    }
}

/// Syntax-independent, explicit ordered expression IR. Parameter identities are positional.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub enum Expr {
    /// Literal value.
    Literal(Value),
    /// Positional input.
    Input(usize),
    /// Ordered unary operation.
    Unary(String, Box<Self>),
    /// Ordered binary operation, including short circuit operators.
    Binary(String, Box<Self>, Box<Self>),
    /// Lazy conditional, with test, consequent and alternate.
    Select(Box<Self>, Box<Self>, Box<Self>),
}

/// Pure terminating function after substitution of immutable local bindings.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Function {
    /// Declared parameter count.
    pub arity: usize,
    /// Return expression.
    pub result: Expr,
}

#[expect(
    clippy::cast_possible_truncation,
    reason = "ECMAScript `ToInt32` truncates left reduced value"
)]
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
    signed as i32
}

/// Interpret validated IR with Object.is observable equality (NaN payloads unobservable).
#[must_use]
#[expect(
    clippy::float_cmp,
    reason = "ECMAScript strict equality requires exact IEEE comparison"
)]
pub fn evaluate(expression: &Expr, inputs: &[Value]) -> Value {
    match expression {
        Expr::Literal(v) => *v,
        Expr::Input(i) => inputs[*i],
        Expr::Select(t, left, right) => evaluate(
            if evaluate(t, inputs).truthy() {
                left
            } else {
                right
            },
            inputs,
        ),
        Expr::Unary(op, left) => {
            let left = evaluate(left, inputs);
            match op.as_str() {
                "!" => Value::Boolean(!left.truthy()),
                "-" => Value::number(-left.numeric()),
                "+" => Value::number(left.numeric()),
                "~" => Value::number(f64::from(!int32(left))),
                _ => unreachable!(),
            }
        }
        Expr::Binary(op, left, right) => {
            let left = evaluate(left, inputs);
            match op.as_str() {
                "&&" if !left.truthy() => return left,
                "||" if left.truthy() => return left,
                "??" if !matches!(left, Value::Undefined | Value::Null) => return left,
                _ => (),
            }
            let right = evaluate(right, inputs);
            let left_number = left.numeric();
            let right_number = right.numeric();
            match op.as_str() {
                "&&" | "||" | "??" => right,
                "+" => Value::number(left_number + right_number),
                "-" => Value::number(left_number - right_number),
                "*" => Value::number(left_number * right_number),
                "/" => Value::number(left_number / right_number),
                "&" => Value::number(f64::from(int32(left) & int32(right))),
                "|" => Value::number(f64::from(int32(left) | int32(right))),
                "^" => Value::number(f64::from(int32(left) ^ int32(right))),
                ">" => Value::Boolean(left_number > right_number),
                "<" => Value::Boolean(left_number < right_number),
                ">=" => Value::Boolean(left_number >= right_number),
                "<=" => Value::Boolean(left_number <= right_number),
                "===" | "!==" => {
                    let eq = match (left, right) {
                        (Value::Number(_), Value::Number(_)) => left_number == right_number,
                        _ => left == right,
                    };
                    Value::Boolean(if op == "===" { eq } else { !eq })
                }
                "max" => Value::number(if left_number.is_nan() || right_number.is_nan() {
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
                _ => unreachable!(),
            }
        }
    }
}

/// Deterministic edge corpus; discoveries are concrete evidence, never proofs of equivalence.
#[must_use]
pub fn counterexamples(left: &Function, right: &Function, domains: &[Domain]) -> Vec<Vec<Value>> {
    let numbers = [
        0.0,
        -0.0,
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
        1.0,
        -1.0,
        0.5,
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
    for index in 0..choices.iter().map(Vec::len).product::<usize>().min(4096) {
        let mut n = index;
        let inputs: Vec<_> = choices
            .iter()
            .map(|c| {
                let v = c[n % c.len()];
                n /= c.len();
                v
            })
            .collect();
        if !evaluate(&left.result, &inputs).same_value(evaluate(&right.result, &inputs)) {
            result.push(inputs);
            if result.len() == 8 {
                break;
            }
        }
    }
    result
}

mod bits {
    use serde::{Deserialize, Deserializer, Serializer};
    #[expect(
        clippy::trivially_copy_pass_by_ref,
        reason = "Serde with serializer callback requires a reference"
    )]
    pub fn serialize<S: Serializer>(bits: &u64, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&format!("{bits:016x}"))
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
        let text = String::deserialize(deserializer)?;
        if text.len() != 16 {
            return Err(serde::de::Error::custom("expected 16 hexadecimal digits"));
        }
        u64::from_str_radix(&text, 16).map_err(serde::de::Error::custom)
    }
}
