use super::{Declaration, Expression, Program, Scoping, Statement};
use oxc_ast::ast::{BindingPattern, NumericLiteral, VariableDeclarationKind};
use serde::Serialize;
use std::collections::BTreeMap;

fn integer(n: &NumericLiteral<'_>) -> Option<u32> {
    let value = n.raw?.parse::<u32>().ok()?;
    (f64::from(value).to_bits() == n.value.to_bits()).then_some(value)
}

#[derive(PartialEq, Eq, Serialize)]
struct ModuleRead {
    name: String,
    declaration: [u32; 2],
    initializer: [u32; 2],
    reference: [u32; 2],
}

struct Limit {
    threshold: u32,
    initializer: [u32; 2],
}

pub(super) struct Limits(BTreeMap<u32, Limit>);

impl Limits {
    pub(super) fn index(program: &Program<'_>, scope: &Scoping) -> Self {
        let mut limits = BTreeMap::new();
        for statement in &program.body {
            let decl = match statement {
                Statement::VariableDeclaration(d) => d,
                Statement::ExportDeclaration(d) => {
                    let Declaration::VariableDeclaration(d) = &d.declaration else {
                        continue;
                    };
                    d
                }
                _ => continue,
            };
            if decl.declare || decl.kind != VariableDeclarationKind::Const {
                continue;
            }
            for item in &decl.declarations {
                let (BindingPattern::BindingIdentifier(id), Some(Expression::NumericLiteral(n))) =
                    (&item.id, &item.init)
                else {
                    continue;
                };
                let (Some(value), Some(symbol)) = (integer(n), id.symbol_id.get()) else {
                    continue;
                };
                if id.name.len() <= 256
                    && scope.get_root_binding(id.name) == Some(symbol)
                    && scope.symbol_redeclarations(symbol).is_empty()
                    && scope.symbol_span(symbol) == id.span
                {
                    limits.insert(
                        id.span.start,
                        Limit {
                            threshold: value,
                            initializer: [n.span.start, n.span.end],
                        },
                    );
                }
            }
        }
        Self(limits)
    }

    fn read(&self, scope: &Scoping, expr: &Expression<'_>) -> Option<(u32, ModuleRead)> {
        let Expression::Identifier(id) = expr else {
            return None;
        };
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        if scope.get_root_binding(id.name) != Some(symbol) {
            return None;
        }
        let span = scope.symbol_span(symbol);
        let limit = self.0.get(&span.start)?;
        Some((
            limit.threshold,
            ModuleRead {
                name: id.name.to_string(),
                declaration: [span.start, span.end],
                initializer: limit.initializer,
                reference: [id.span.start, id.span.end],
            },
        ))
    }
}

#[derive(PartialEq, Eq, Serialize)]
pub(super) struct NumericOrder {
    operator: &'static str,
    threshold: u32,
    constant_left: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    module_read: Option<ModuleRead>,
}

impl NumericOrder {
    pub(super) fn extract<'a>(
        expr: &'a Expression<'a>,
        context: Option<(&Limits, &Scoping)>,
    ) -> Option<(Self, &'a Expression<'a>)> {
        let Expression::BinaryExpression(b) = expr else {
            return None;
        };
        let operator = b.operator.as_str();
        if !matches!(operator, "<" | "<=" | ">" | ">=") {
            return None;
        }
        let (threshold, module_read, dynamic, constant_left) = match (&b.left, &b.right) {
            (Expression::NumericLiteral(n), value) => (integer(n)?, None, value, true),
            (value, Expression::NumericLiteral(n)) => (integer(n)?, None, value, false),
            (left, right) => {
                let (limits, scope) = context?;
                match (limits.read(scope, left), limits.read(scope, right)) {
                    (Some((n, read)), None) => (n, Some(read), right, true),
                    (None, Some((n, read))) => (n, Some(read), left, false),
                    _ => return None,
                }
            }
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
        Some((
            Self {
                operator,
                threshold,
                constant_left,
                module_read,
            },
            dynamic,
        ))
    }

    pub(super) fn compatible(a: Option<&Self>, b: Option<&Self>) -> bool {
        match (a, b) {
            (None, None) => true,
            (Some(x), Some(y)) => match (&x.module_read, &y.module_read) {
                (None, None) => true,
                (Some(left), Some(right)) => {
                    left.name == right.name
                        && x.threshold == y.threshold
                        && x.constant_left == y.constant_left
                }
                _ => false,
            },
            _ => false,
        }
    }

    pub(super) fn reads_module(&self) -> bool {
        self.module_read.is_some()
    }
}

#[derive(Serialize)]
#[serde(transparent)]
pub(super) struct Partition(pub(super) [NumericOrder; 2]);

impl Partition {
    fn bounds(&self) -> (u32, u32) {
        let [a, b] = self.0.each_ref().map(|op| op.threshold);
        (a.min(b), a.max(b))
    }

    pub(super) fn size(&self) -> usize {
        let (a, b) = self.bounds();
        if a == b { 4 } else { 6 }
    }

    pub(super) fn render(&self, side: usize, continuation: &str) -> String {
        let op = &self.0[side];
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
