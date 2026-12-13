use crate::{BinaryOp, Domain, Expr, Function, UnaryOp, Value};
use std::collections::BTreeMap;
use std::fmt::Write;

const PRELUDE: &str = r"
(declare-datatypes () ((V (N (number (_ FloatingPoint 11 53))) (B (boolean Bool)) U L (S (label (_ BitVec 128))))))
(define-fun nan () (_ FloatingPoint 11 53) (_ NaN 11 53))
(define-fun zero () (_ FloatingPoint 11 53) (_ +zero 11 53))
(define-fun one () (_ FloatingPoint 11 53) ((_ to_fp 11 53) #x3ff0000000000000))
(define-fun num ((v V)) (_ FloatingPoint 11 53) (ite ((_ is N) v) (number v) (ite ((_ is B) v) (ite (boolean v) one zero) (ite (= v L) zero nan))))
(define-fun truth ((v V)) Bool (ite ((_ is N) v) (and (not (fp.isNaN (number v))) (not (fp.isZero (number v)))) (ite ((_ is B) v) (boolean v) false)))
(define-fun nullish ((v V)) Bool (or (= v U) (= v L)))
(declare-fun powerTen ((_ FloatingPoint 11 53)) (_ FloatingPoint 11 53))
(declare-fun hypot ((_ FloatingPoint 11 53) (_ FloatingPoint 11 53)) (_ FloatingPoint 11 53))
(declare-fun int32 ((_ FloatingPoint 11 53)) (_ BitVec 32))
(define-fun from32 ((v (_ BitVec 32))) V (N ((_ to_fp 11 53) RNE v)))
(define-fun strict ((left V) (right V)) Bool (ite (and ((_ is N) left) ((_ is N) right)) (fp.eq (number left) (number right)) (= left right)))
(define-fun maximum ((left V) (right V)) V (N (ite (or (fp.isNaN (num left)) (fp.isNaN (num right))) nan (ite (and (fp.isZero (num left)) (fp.isZero (num right))) (ite (and (fp.isNegative (num left)) (fp.isNegative (num right))) (_ -zero 11 53) zero) (ite (fp.gt (num left) (num right)) (num left) (num right))))))
";

#[doc = "# Errors\nReturns an error if the functions or input domains cannot be encoded in the selected model."]
pub fn obligation(
    left: &Function,
    right: &Function,
    domains: &[Domain],
    timeout_ms: u32,
) -> Result<String, String> {
    if left.arity != right.arity || domains.len() != left.arity {
        return Err("domains must match both function arities".into());
    }
    let mut output = format!(
        "(set-option :timeout {timeout_ms})\n(set-option :rlimit 10000000)\n(set-option :memory_max_size 512)\n{PRELUDE}"
    );
    for (i, d) in domains.iter().enumerate() {
        let width = d.selector_width();
        let _ = write!(
            output,
            "(declare-const r{i} (_ BitVec 64))\n(declare-const test{i} (_ BitVec {width}))\n"
        );
        let v = match d {
            Domain::Modeled => format!(
                "(ite (= test{i} #b00) (N ((_ to_fp 11 53) r{i})) (ite (= test{i} #b01) (B (= ((_ extract 0 0) r{i}) #b1)) (ite (= test{i} #b10) L U)))"
            ),
            Domain::Number => format!("(N ((_ to_fp 11 53) r{i}))"),
            Domain::NumberUndefined => {
                format!("(ite (= test{i} #b1) U (N ((_ to_fp 11 53) r{i})))")
            }
            Domain::Boolean => format!("(B (= test{i} #b1))"),
        };
        let _ = writeln!(output, "(define-fun p{i} () V {v})");
    }
    let mut nodes = BTreeMap::new();
    let (left, right) = if is_integer(&left.result) && is_integer(&right.result) {
        (
            emit_integer(&left.result, &mut output, &mut nodes),
            emit_integer(&right.result, &mut output, &mut nodes),
        )
    } else {
        (
            emit(&left.result, &mut output, &mut nodes),
            emit(&right.result, &mut output, &mut nodes),
        )
    };
    let _ = write!(
        output,
        "(assert (not (= {left} {right})))\n(check-sat)\n(get-info :reason-unknown)\n"
    );
    if !domains.is_empty() {
        output.push_str("(get-value (");
        for i in 0..domains.len() {
            let _ = write!(output, "r{i} test{i} ");
        }
        output.push_str("))\n");
    }
    Ok(output)
}
fn emit(expression: &Expr, output: &mut String, nodes: &mut BTreeMap<String, String>) -> String {
    let value = match expression {
        Expr::Input(i) => return format!("p{i}"),
        Expr::Literal(Value::Number(right)) => format!("(N ((_ to_fp 11 53) #x{right:016x}))"),
        Expr::Literal(Value::Boolean(right)) => format!("(B {right})"),
        Expr::Literal(Value::Undefined) => "U".into(),
        Expr::Literal(Value::String(label)) => format!("(S #x{:032x})", label.encoding()),
        Expr::Literal(Value::Null) => "L".into(),
        Expr::Select(test, left, right) => {
            let test = emit(test, output, nodes);
            let left = emit(left, output, nodes);
            let right = emit(right, output, nodes);
            format!("(ite (truth {test}) {left} {right})")
        }
        Expr::Unary(op, left) => {
            let left = emit(left, output, nodes);
            match op {
                UnaryOp::PowerTen => format!("(N (powerTen (num {left})))"),
                UnaryOp::IsNumber => format!("(B ((_ is N) {left}))"),
                UnaryOp::IsSafeInteger => format!(
                    "(B (and ((_ is N) {left}) (fp.lt (fp.abs (number {left})) ((_ to_fp 11 53) #x4340000000000000)) (fp.eq (number {left}) (fp.roundToIntegral RTZ (number {left})))))"
                ),
                UnaryOp::Absolute => format!("(N (fp.abs (num {left})))"),
                UnaryOp::Floor => format!("(N (fp.roundToIntegral RTN (num {left})))"),
                UnaryOp::Round => format!(
                    "(let ((x (num {left})))
                      (let ((bits (fp.to_ieee_bv x)))
                        (let ((sig (concat #b1 ((_ extract 51 0) bits)))
                              (shift ((_ zero_extend 42) (bvsub ((_ extract 62 52) bits) (_ bv1022 11)))))
                          (N (ite (and (fp.isNegative x) (= (bvshl sig shift) (_ bv4503599627370496 53)))
                             (fp.roundToIntegral RTP x) (fp.roundToIntegral RNA x))))))"
                ),
                UnaryOp::IsFinite => format!(
                    "(B (and ((_ is N) {left}) (not (fp.isNaN (number {left}))) (not (fp.isInfinite (number {left})))))"
                ),
                UnaryOp::Not => format!("(B (not (truth {left})))"),
                UnaryOp::Negate => format!("(N (fp.neg (num {left})))"),
                UnaryOp::ToNumber => format!("(N (num {left}))"),
                UnaryOp::BitNot => format!("(from32 (bvnot (int32 (num {left}))))"),
            }
        }
        Expr::Binary(op, left, right) => {
            let left = emit(left, output, nodes);
            let right = emit(right, output, nodes);
            match op {
                BinaryOp::And => format!("(ite (truth {left}) {right} {left})"),
                BinaryOp::Or => format!("(ite (truth {left}) {left} {right})"),
                BinaryOp::Coalesce => format!("(ite (nullish {left}) {right} {left})"),
                BinaryOp::Add | BinaryOp::Subtract | BinaryOp::Multiply | BinaryOp::Divide => {
                    let (left, right) = if *op == BinaryOp::Multiply && left > right {
                        (right, left)
                    } else {
                        (left, right)
                    };
                    let op = match op {
                        BinaryOp::Add => "add",
                        BinaryOp::Subtract => "sub",
                        BinaryOp::Multiply => "mul",
                        _ => "div",
                    };
                    format!("(N (fp.{op} RNE (num {left}) (num {right})))")
                }
                BinaryOp::BitAnd | BinaryOp::BitOr | BinaryOp::BitXor => {
                    let op = match op {
                        BinaryOp::BitAnd => "and",
                        BinaryOp::BitOr => "or",
                        _ => "xor",
                    };
                    format!("(from32 (bv{op} (int32 (num {left})) (int32 (num {right}))))")
                }
                BinaryOp::Greater
                | BinaryOp::Less
                | BinaryOp::GreaterEqual
                | BinaryOp::LessEqual => {
                    let op = match op {
                        BinaryOp::Greater => "gt",
                        BinaryOp::Less => "lt",
                        BinaryOp::GreaterEqual => "geq",
                        _ => "leq",
                    };
                    format!("(B (fp.{op} (num {left}) (num {right})))")
                }
                BinaryOp::StrictEqual => format!("(B (strict {left} {right}))"),
                BinaryOp::StrictUnequal => format!("(B (not (strict {left} {right})))"),
                BinaryOp::Hypot => format!("(N (hypot (num {left}) (num {right})))"),
                BinaryOp::SameValue => format!("(B (= {left} {right}))"),
                BinaryOp::Max => format!("(maximum {left} {right})"),
            }
        }
    };
    if let Some(name) = nodes.get(&value) {
        return name.clone();
    }
    let name = format!("expression{}", nodes.len());
    let _ = writeln!(output, "(define-fun {name} () V {value})");
    nodes.insert(value, name.clone());
    name
}

fn is_integer(expression: &Expr) -> bool {
    matches!(
        expression,
        Expr::Unary(UnaryOp::BitNot, _)
            | Expr::Binary(BinaryOp::BitAnd | BinaryOp::BitOr | BinaryOp::BitXor, _, _)
    )
}
fn emit_integer(
    expression: &Expr,
    output: &mut String,
    nodes: &mut BTreeMap<String, String>,
) -> String {
    match expression {
        Expr::Unary(UnaryOp::BitNot, operand) => {
            format!("(bvnot {})", emit_integer(operand, output, nodes))
        }
        Expr::Binary(op @ (BinaryOp::BitAnd | BinaryOp::BitOr | BinaryOp::BitXor), left, right) => {
            let operator = match op {
                BinaryOp::BitAnd => "bvand",
                BinaryOp::BitOr => "bvor",
                _ => "bvxor",
            };
            let left = emit_integer(left, output, nodes);
            let right = emit_integer(right, output, nodes);
            format!("({operator} {left} {right})")
        }
        _ => format!("(int32 (num {}))", emit(expression, output, nodes)),
    }
}

impl Domain {
    #[must_use]
    pub const fn selector_width(self) -> usize {
        match self {
            Self::Modeled => 2,
            Self::Number | Self::NumberUndefined | Self::Boolean => 1,
        }
    }

    #[must_use]
    pub fn decode_model(self, bits: u64, selector: u64) -> Option<Value> {
        match (self, selector) {
            (Self::Modeled | Self::NumberUndefined, 0) | (Self::Number, 0..=1) => {
                Some(Value::Number(bits))
            }
            (Self::Modeled, 1) => Some(Value::Boolean(bits & 1 != 0)),
            (Self::Modeled, 2) => Some(Value::Null),
            (Self::Modeled, 3) | (Self::NumberUndefined, 1) => Some(Value::Undefined),
            (Self::Boolean, 0..=1) => Some(Value::Boolean(selector == 1)),
            _ => None,
        }
    }
}
