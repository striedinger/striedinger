use super::{
    ApplicationInput, Expression, Function, Hints, Path, Scoping, Statement, Value, json, literal,
};
use oxc_ast::AstKind;
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use std::fmt::Write;

const WIDTH: usize = 6;
const LIMIT: usize = 4;
const OFFSET: i64 = 1_000_000;

#[derive(Clone, Debug, PartialEq)]
enum Sort {
    Integer,
    Length,
    Choice(Vec<Value>),
}

impl Sort {
    fn maximum(&self) -> usize {
        match self {
            Self::Integer => 2_000_000,
            Self::Length => 64,
            Self::Choice(values) => values.len() - 1,
        }
    }

    fn value(&self, n: usize) -> Option<Value> {
        if n > self.maximum() {
            return None;
        }
        Some(match self {
            Self::Integer => json!(i64::try_from(n).ok()? - OFFSET),
            Self::Length => json!("a".repeat(n)),
            Self::Choice(values) => values.get(n)?.clone(),
        })
    }
}

#[derive(PartialEq)]
pub struct PathQuery {
    text: String,
    fields: Vec<(Path, Sort)>,
    seed: ApplicationInput,
}

impl PathQuery {
    #[must_use]
    pub fn smt(&self) -> &str {
        &self.text
    }

    #[must_use]
    pub fn width(&self) -> usize {
        self.fields.len()
    }

    #[must_use]
    pub fn materialize(&self, values: &[usize]) -> Option<ApplicationInput> {
        if values.len() != self.width() {
            return None;
        }
        let mut input = self.seed.clone();
        for ((path, sort), &n) in self.fields.iter().zip(values) {
            path.write(&mut input.arguments, sort.value(n)?);
        }
        (serde_json::to_vec(&input).ok()?.len() <= 2048).then_some(input)
    }
}

struct Formula<'a> {
    hints: &'a Hints,
    scope: &'a Scoping,
    fields: Vec<(Path, Sort)>,
    fuel: usize,
}

impl Formula<'_> {
    fn slot(&mut self, path: Path, sort: Sort) -> Option<usize> {
        if let Some(i) = self.fields.iter().position(|(other, _)| *other == path) {
            return (std::mem::discriminant(&sort) == std::mem::discriminant(&self.fields[i].1))
                .then_some(i);
        }
        if self.fields.len() == WIDTH {
            return None;
        }
        let i = self.fields.len();
        self.fields.push((path, sort));
        Some(i)
    }

    fn choice(&mut self, expr: &Expression<'_>, value: Value) -> Option<String> {
        let path = self.hints.resolve(self.scope, expr, super::DEPTH)?;
        let i = self.slot(
            path,
            Sort::Choice(vec![
                Value::Null,
                json!(false),
                json!(""),
                json!(true),
                json!("a"),
            ]),
        )?;
        let Sort::Choice(values) = &mut self.fields[i].1 else {
            return None;
        };
        let index = values.iter().position(|v| *v == value).unwrap_or_else(|| {
            values.push(value);
            values.len() - 1
        });
        Some(format!("(= p{i} {index})"))
    }

    fn integer(&mut self, expr: &Expression<'_>) -> Option<String> {
        self.fuel = self.fuel.checked_sub(1)?;
        let expr = expr.without_parentheses();
        if let Some(n) = literal(expr).and_then(|v| v.as_i64()) {
            return Some(if n < 0 {
                format!("(- {})", -n)
            } else {
                n.to_string()
            });
        }
        if let Expression::BinaryExpression(b) = expr {
            let op = match b.operator.as_str() {
                "+" => "+",
                "-" => "-",
                "*" if literal(&b.left).is_some() || literal(&b.right).is_some() => "*",
                _ => return None,
            };
            let left = self.integer(&b.left)?;
            let right = self.integer(&b.right)?;
            return Some(format!("({op} {left} {right})"));
        }
        let mut path = self.hints.resolve(self.scope, expr, super::DEPTH)?;
        if path.keys.last().is_some_and(|s| s == "length") {
            path.keys.pop();
            let i = self.slot(path, Sort::Length)?;
            return Some(format!("p{i}"));
        }
        let i = self.slot(path, Sort::Integer)?;
        Some(format!("(- p{i} {OFFSET})"))
    }

    fn test(&mut self, expr: &Expression<'_>) -> Option<String> {
        self.fuel = self.fuel.checked_sub(1)?;
        match expr.without_parentheses() {
            Expression::LogicalExpression(b) => {
                let op = match b.operator.as_str() {
                    "&&" => "and",
                    "||" => "or",
                    _ => return None,
                };
                let a = self.test(&b.left)?;
                let b = self.test(&b.right)?;
                Some(format!("({op} {a} {b})"))
            }
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                Some(format!("(not {})", self.test(&u.argument)?))
            }
            Expression::BinaryExpression(b) => {
                let op = match b.operator.as_str() {
                    "==" | "===" => "=",
                    "!=" | "!==" => "distinct",
                    "<" => "<",
                    "<=" => "<=",
                    ">" => ">",
                    ">=" => ">=",
                    _ => return None,
                };
                if matches!(op, "=" | "distinct") {
                    for (a, c) in [(&b.left, &b.right), (&b.right, &b.left)] {
                        if let Some(v) = literal(c)
                            && !v.is_number()
                        {
                            let equality = self.choice(a, v)?;
                            return Some(if op == "=" {
                                equality
                            } else {
                                format!("(not {equality})")
                            });
                        }
                    }
                }
                let left = self.integer(&b.left)?;
                let right = self.integer(&b.right)?;
                Some(format!("({op} {left} {right})"))
            }
            e => {
                let path = self.hints.resolve(self.scope, e, super::DEPTH)?;
                let i = self.slot(
                    path,
                    Sort::Choice(vec![
                        Value::Null,
                        json!(false),
                        json!(""),
                        json!(true),
                        json!("a"),
                    ]),
                )?;
                Some(format!("(>= p{i} 3)"))
            }
        }
    }

    fn query(
        mut self,
        conditions: &[(&Expression<'_>, bool)],
        seed: &ApplicationInput,
    ) -> Option<PathQuery> {
        let mut assertions = String::new();
        for &(expr, positive) in conditions {
            let test = self.test(expr)?;
            if positive {
                writeln!(assertions, "(assert {test})").ok()?;
            } else {
                writeln!(assertions, "(assert (not {test}))").ok()?;
            }
        }
        if self.fields.is_empty() {
            return None;
        }
        let mut text = String::new();
        let mut names = Vec::new();
        for (i, (_, sort)) in self.fields.iter().enumerate() {
            names.push(format!("p{i}"));
            writeln!(
                text,
                "(declare-const p{i} Int)\n(assert (and (<= 0 p{i}) (<= p{i} {})))",
                sort.maximum()
            )
            .ok()?;
        }
        write!(
            text,
            "{assertions}(check-sat)\n(get-value ({}))\n",
            names.join(" ")
        )
        .ok()?;
        (text.len() <= 4096).then(|| PathQuery {
            text,
            fields: self.fields,
            seed: seed.clone(),
        })
    }
}

fn exits(s: &Statement<'_>) -> bool {
    match s {
        Statement::BlockStatement(b) => matches!(
            b.body.last(),
            Some(Statement::ReturnStatement(_) | Statement::ThrowStatement(_))
        ),
        Statement::ReturnStatement(_) | Statement::ThrowStatement(_) => true,
        _ => false,
    }
}

pub(super) fn collect(
    sem: &Semantic<'_>,
    f: &Function<'_>,
    hints: &Hints,
    seed: &ApplicationInput,
    queries: &mut Vec<PathQuery>,
) {
    let Some(body) = &f.body else { return };
    let mut candidates = Vec::new();
    for node in sem
        .nodes()
        .iter()
        .filter(|n| body.span.contains_inclusive(n.kind().span()))
    {
        let test = match node.kind() {
            AstKind::IfStatement(s) => &s.test,
            AstKind::ConditionalExpression(s) => &s.test,
            AstKind::LogicalExpression(s) if matches!(s.operator.as_str(), "&&" | "||") => &s.left,
            _ => continue,
        };
        let mut prefix = Vec::new();
        for s in body.statements.iter().take(32) {
            if s.span().start >= test.span().start {
                break;
            }
            if let Statement::IfStatement(branch) = s
                && branch.span.end <= test.span().start
                && exits(&branch.consequent)
            {
                prefix.push((&branch.test, false));
            }
        }
        for ancestor in sem.nodes().ancestor_kinds(node.id()).take(16) {
            let (outer, yes) = match ancestor {
                AstKind::IfStatement(s) if !s.test.span().contains_inclusive(test.span()) => {
                    (&s.test, s.consequent.span().contains_inclusive(test.span()))
                }
                AstKind::ConditionalExpression(s)
                    if !s.test.span().contains_inclusive(test.span()) =>
                {
                    (&s.test, s.consequent.span().contains_inclusive(test.span()))
                }
                AstKind::LogicalExpression(s)
                    if s.right.span().contains_inclusive(test.span())
                        && matches!(s.operator.as_str(), "&&" | "||") =>
                {
                    (&s.left, s.operator.as_str() == "&&")
                }
                AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) => break,
                _ => continue,
            };
            prefix.push((outer, yes));
        }
        if prefix.len() <= 6 {
            candidates.push((prefix, test));
        }
        if candidates.len() >= 16 {
            break;
        }
    }
    candidates.sort_by_key(|(p, t)| std::cmp::Reverse((p.len(), t.span().size())));
    for include_prefix in [true, false] {
        for (prefix, test) in &candidates {
            if !include_prefix && prefix.is_empty() {
                continue;
            }
            for positive in [true, false] {
                let mut terms = if include_prefix {
                    prefix.clone()
                } else {
                    Vec::new()
                };
                terms.push((*test, positive));
                let formula = Formula {
                    scope: sem.scoping(),
                    hints,
                    fields: Vec::new(),
                    fuel: 48,
                };
                if let Some(q) = formula.query(&terms, seed)
                    && !queries.contains(&q)
                {
                    queries.push(q);
                    if queries.len() == LIMIT {
                        return;
                    }
                }
            }
        }
    }
}
