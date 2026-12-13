use super::Expression;
use serde::Serialize;

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
pub(super) struct NumericOrder {
    operator: &'static str,
    threshold: u32,
    constant_left: bool,
}

impl NumericOrder {
    pub(super) fn extract<'a>(expr: &'a Expression<'a>) -> Option<(Self, &'a Expression<'a>)> {
        let Expression::BinaryExpression(b) = expr else {
            return None;
        };
        let operator = b.operator.as_str();
        if !matches!(operator, "<" | "<=" | ">" | ">=") {
            return None;
        }
        let (literal, dynamic, constant_left) = match (&b.left, &b.right) {
            (Expression::NumericLiteral(n), value) => (n, value, true),
            (value, Expression::NumericLiteral(n)) => (n, value, false),
            _ => return None,
        };
        if !matches!(
            dynamic,
            Expression::Identifier(_)
                | Expression::StaticMemberExpression(_)
                | Expression::ComputedMemberExpression(_)
                | Expression::ChainExpression(_)
                | Expression::CallExpression(_)
        ) {
            return None;
        }
        let threshold = literal.raw?.parse::<u32>().ok()?;
        if f64::from(threshold).to_bits() != literal.value.to_bits() {
            return None;
        }
        Some((
            Self {
                operator,
                threshold,
                constant_left,
            },
            dynamic,
        ))
    }
}

#[derive(Serialize)]
#[serde(transparent)]
pub(super) struct Partition(pub(super) [NumericOrder; 2]);

impl Partition {
    fn bounds(&self) -> (u32, u32) {
        let [a, b] = self.0.map(|op| op.threshold);
        (a.min(b), a.max(b))
    }

    pub(super) fn size(&self) -> usize {
        let (a, b) = self.bounds();
        if a == b { 4 } else { 6 }
    }

    pub(super) fn render(&self, side: usize, continuation: &str) -> String {
        let op = self.0[side];
        let threshold = if op.threshold == self.bounds().0 {
            "2"
        } else {
            "4"
        };
        let (a, b) = if op.constant_left {
            (threshold, "p0")
        } else {
            ("p0", threshold)
        };
        let operator = op.operator;
        format!("(let ((p0 (ite (and (distinct p0 0) ({operator} {a} {b})) 3 2))) {continuation})")
    }

    pub(super) fn representative(&self, rank: usize) -> Option<f64> {
        if rank >= self.size() {
            return None;
        }
        let (a, b) = self.bounds();
        let (low, high) = (f64::from(a), f64::from(b));
        Some(match rank {
            0 => f64::NAN,
            1 => low - 0.5,
            2 => low,
            3 if a != b => low.midpoint(high),
            3 | 5 => high + 0.5,
            4 => high,
            _ => return None,
        })
    }
}
