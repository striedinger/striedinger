use super::super::order::NumericOrder;
use super::{
    Component, Context, Expression, JsxComparison, Receiver, Replacement, Scalar, SiteBinding,
    Tree, effects,
};
use oxc_span::{ContentEq, GetSpan, Span};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Predicate {
    Truth,
    Equal(Scalar),
    Different(Scalar),
    Order(NumericOrder),
}

#[derive(PartialEq, Eq, Serialize)]
struct Probe {
    receiver: Receiver,
    predicate: Predicate,
}

#[derive(Serialize)]
pub(in super::super) struct Atom {
    ranges: [[u32; 2]; 2],
    sha256: String,
    probe: Option<Probe>,
}

fn constant(ctx: &mut Context<'_>, e: &Expression<'_>) -> Option<Scalar> {
    match e {
        Expression::BooleanLiteral(_)
        | Expression::StringLiteral(_)
        | Expression::NullLiteral(_)
        | Expression::NumericLiteral(_) => ctx.scalar(e, 0).ok(),
        Expression::Identifier(id)
            if id.name == "undefined" && ctx.identifier(id).ok()? == Scalar::Undefined =>
        {
            Some(Scalar::Undefined)
        }
        _ => None,
    }
}

fn probe(ctx: &mut Context<'_>, expr: &Expression<'_>) -> Option<Probe> {
    let (value, predicate) = if let Some((op, value)) = NumericOrder::extract(expr, None) {
        (value, Predicate::Order(op))
    } else if let Expression::BinaryExpression(b) = expr {
        let (value, literal) = if let Some(k) = constant(ctx, &b.right) {
            (&b.left, k)
        } else {
            (&b.right, constant(ctx, &b.left)?)
        };
        let test = match b.operator.as_str() {
            "===" => Predicate::Equal(literal),
            "!==" => Predicate::Different(literal),
            _ => return None,
        };
        (value, test)
    } else {
        (expr, Predicate::Truth)
    };
    Some(Probe {
        receiver: effects::receiver(ctx, value)?,
        predicate,
    })
}

#[derive(Default)]
struct Builder<'a> {
    operands: Vec<(&'a Expression<'a>, Option<Probe>)>,
    nodes: usize,
    logical: bool,
}

impl<'a> Builder<'a> {
    fn lower(
        &mut self,
        ctx: &mut Context<'_>,
        e: &'a Expression<'a>,
        depth: usize,
    ) -> Option<Scalar> {
        self.nodes += 1;
        if self.nodes > 48 || depth > 12 {
            return None;
        }
        let next = depth + 1;
        Some(match e {
            Expression::ParenthesizedExpression(p) => self.lower(ctx, &p.expression, next)?,
            Expression::BooleanLiteral(b) => Scalar::Boolean(b.value),
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                Scalar::Not(Box::new(self.lower(ctx, &u.argument, next)?))
            }
            Expression::LogicalExpression(l) if matches!(l.operator.as_str(), "&&" | "||") => {
                self.logical = true;
                let a = Box::new(self.lower(ctx, &l.left, next)?);
                let b = Box::new(self.lower(ctx, &l.right, next)?);
                if l.operator.as_str() == "&&" {
                    Scalar::And(a, b)
                } else {
                    Scalar::Or(a, b)
                }
            }
            Expression::ConditionalExpression(c) => Scalar::Choice(
                Box::new(self.lower(ctx, &c.test, next)?),
                Box::new(self.lower(ctx, &c.consequent, next)?),
                Box::new(self.lower(ctx, &c.alternate, next)?),
            ),
            _ => {
                if self.operands.len() == 8 {
                    return None;
                }
                let i = self.operands.len();
                self.operands.push((e, probe(ctx, e)));
                Scalar::Prop(i.to_string())
            }
        })
    }
}

pub(super) struct Plan<'a> {
    builder: Builder<'a>,
    decision: Scalar,
    bindings: BTreeMap<String, SiteBinding>,
}

pub(super) fn plan<'a>(ctx: &mut Context<'_>, expr: &'a Expression<'a>) -> Option<Plan<'a>> {
    let super::super::Mode::Site(env, _) = ctx.mode else {
        return None;
    };
    ctx.props.clear();
    ctx.mode = super::super::Mode::Site(env, None);
    ctx.nodes = 0;
    let mut builder = Builder::default();
    let decision = builder.lower(ctx, expr, 0)?;
    if builder.operands.len() < 2 {
        return None;
    }
    let bindings = ctx
        .props
        .keys()
        .map(|k| (k.clone(), *env.get(k).expect("validated site binding")))
        .collect();
    Some(Plan {
        builder,
        decision,
        bindings,
    })
}

fn component(span: Span, decision: Scalar, cost: usize) -> Component {
    Component {
        cost,
        locals: vec![],
        initial: vec![],
        events: vec![],
        start_byte: span.start,
        end_byte: span.end,
        tree: Tree::Leaf(decision),
    }
}

pub(super) fn pair(
    name: &str,
    spans: [Span; 2],
    sources: [&str; 2],
    plans: [Plan<'_>; 2],
) -> Option<Replacement> {
    let [a, b] = plans;
    if !(a.builder.logical || b.builder.logical)
        || a.builder.operands.len() != b.builder.operands.len()
    {
        return None;
    }
    let mut atoms = Vec::new();
    let mut parameters = BTreeSet::new();
    for ((x, first), (y, second)) in a.builder.operands.into_iter().zip(b.builder.operands) {
        let text = x.span().source_text(sources[0]);
        if !x.content_eq(y) || text != y.span().source_text(sources[1]) || first != second {
            return None;
        }
        if let Some(p) = &first {
            parameters.insert(p.receiver.binding.clone());
        }
        atoms.push(Atom {
            ranges: [x.span(), y.span()].map(|s| [s.start, s.end]),
            sha256: crate::sha256(text.as_bytes()),
            probe: first,
        });
    }
    let declarations = [
        component(spans[0], a.decision, a.builder.nodes),
        component(spans[1], b.decision, b.builder.nodes),
    ];
    Some(Replacement {
        object_input: None,
        strict_swap: None,
        linked_helpers: [None, None],
        preserved_operation: None,
        preserved_test: None,
        site_bindings: Some([a.bindings, b.bindings]),
        name: name.into(),
        parameters: parameters.into_iter().collect(),
        kind: "jsx_path_condition",
        comparison: JsxComparison::paths(declarations, atoms),
    })
}
