mod mapped;
pub use mapped::MappedReturn;
mod visits;
use super::{Bytes, Expr, Pass, ROLES, Tree, range};
use oxc_ast::ast::{
    ArrowFunctionBody, CallExpression, Expression, FunctionBody, Statement, VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
pub use visits::VisitCheck;

pub(super) fn is_map(call: &CallExpression<'_>) -> bool {
    matches!(&call.callee, Expression::StaticMemberExpression(method) if method.property.name == "map")
}

fn text_leaf(expr: &Expression<'_>) -> bool {
    matches!(
        expr.without_parentheses(),
        Expression::Identifier(_)
            | Expression::StaticMemberExpression(_)
            | Expression::ComputedMemberExpression(_)
            | Expression::StringLiteral(_)
            | Expression::TemplateLiteral(_)
            | Expression::BooleanLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::NullLiteral(_)
    )
}

pub(super) fn text_choice(expr: &Expression<'_>) -> bool {
    match expr {
        Expression::TemplateLiteral(_) => true,
        Expression::ConditionalExpression(e) => text_leaf(&e.consequent) && text_leaf(&e.alternate),
        Expression::LogicalExpression(e) => text_leaf(&e.left) && text_leaf(&e.right),
        _ => false,
    }
}

fn block<'a>(body: &'a FunctionBody<'a>) -> Option<Expr<'a>> {
    let (Statement::ReturnStatement(ret), prefix) = body.statements.split_last()? else {
        return None;
    };
    if prefix.len() > 16 || !body.directives.is_empty() {
        return None;
    }
    for statement in prefix {
        let Statement::VariableDeclaration(decl) = statement else {
            return None;
        };
        if decl.kind != VariableDeclarationKind::Const {
            return None;
        }
    }
    ret.argument.as_ref()
}

#[derive(Serialize)]
struct Mapping {
    call: Bytes,
    receiver: Bytes,
    callback: Bytes,
    returned: Bytes,
}

fn mapping(expr: Expr<'_>) -> Option<(Mapping, Expr<'_>)> {
    let Expression::CallExpression(call) = expr else {
        return None;
    };
    let Expression::StaticMemberExpression(method) = &call.callee else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    if call.optional || method.optional || method.property.name != "map" {
        return None;
    }
    let callback = arg.as_expression()?.without_parentheses();
    let returned = match callback {
        Expression::FunctionExpression(f) if !f.r#async && !f.generator => block(f.body.as_ref()?)?,
        Expression::ArrowFunctionExpression(f) if !f.r#async => match &f.body {
            ArrowFunctionBody::FunctionBody(body) => block(body)?,
            e => e.as_expression()?,
        },
        _ => return None,
    };
    Some((
        Mapping {
            call: range(call.span),
            receiver: range(method.object.span()),
            callback: range(callback.span()),
            returned: range(returned.span()),
        },
        returned,
    ))
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Reason {
    OuterTree,
    MissingMap,
    Callback,
    ItemTree,
    DynamicRole,
}

#[derive(Serialize)]
struct Failure {
    side: usize,
    reason: Reason,
    span: Bytes,
}

#[derive(Serialize)]
struct Pattern {
    fixed: Tree,
    mapping: Mapping,
    item: Tree,
    #[serde(skip)]
    origin: visits::Origin,
}

impl Pattern {
    fn read<'a>(expr: Expr<'a>, semantic: &'a Semantic<'a>, side: usize) -> Result<Self, Failure> {
        let fail = |reason, source: Expr| Failure {
            side,
            reason,
            span: range(source.span()),
        };
        let mut pass = Pass::Outer(None);
        let mut fixed = Tree::default();
        fixed
            .visit(expr, semantic, 0, &mut 128, &mut pass)
            .map_err(|_| fail(Reason::OuterTree, expr))?;
        let Pass::Outer(Some(invocation)) = pass else {
            return Err(fail(Reason::MissingMap, expr));
        };
        let (mapping, body) =
            mapping(invocation).ok_or_else(|| fail(Reason::Callback, invocation))?;
        let mut item = Tree::default();
        item.visit(body, semantic, 0, &mut 128, &mut Pass::Item)
            .map_err(|_| fail(Reason::ItemTree, body))?;
        if let Some(n) = fixed
            .nodes
            .iter()
            .chain(&item.nodes)
            .find(|n| n.mapping.possible.len() != 1)
        {
            return Err(Failure {
                side,
                reason: Reason::DynamicRole,
                span: n.call,
            });
        }
        Ok(Self {
            fixed,
            mapping,
            item,
            origin: visits::Origin::read(invocation, semantic),
        })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Visits {
    All,
    Finite(Vec<usize>),
}

#[derive(Serialize)]
struct Count {
    role: &'static str,
    fixed: [usize; 2],
    per_visit: [usize; 2],
    equal_at: Visits,
}

impl Count {
    fn agrees(&self, n: usize) -> bool {
        self.fixed[0] + n * self.per_visit[0] == self.fixed[1] + n * self.per_visit[1]
    }
}

fn counts(tree: &Tree) -> [usize; ROLES.len()] {
    let mut result = [0; ROLES.len()];
    for node in &tree.nodes {
        if let Some(role) = node.mapping.possible[0] {
            let index = ROLES.iter().position(|&r| r == role).expect("mapped role");
            result[index] += 1;
        }
    }
    result
}

fn solutions(counts: &[Count]) -> Visits {
    if counts
        .iter()
        .all(|c| c.fixed[0] == c.fixed[1] && c.per_visit[0] == c.per_visit[1])
    {
        return Visits::All;
    }
    Visits::Finite(
        (0..=super::MAX_HOSTS)
            .filter(|&n| counts.iter().all(|c| c.agrees(n)))
            .collect(),
    )
}

#[derive(Serialize)]
struct Checked {
    sides: [Pattern; 2],
    counts: Vec<Count>,
    equal_at: Visits,
}

impl Checked {
    fn read<'a>(pair: [Expr<'a>; 2], semantics: [&'a Semantic<'a>; 2]) -> Result<Self, Failure> {
        let sides = [
            Pattern::read(pair[0], semantics[0], 0)?,
            Pattern::read(pair[1], semantics[1], 1)?,
        ];
        let fixed = sides.each_ref().map(|p| counts(&p.fixed));
        let slopes = sides.each_ref().map(|p| counts(&p.item));
        let mut counts = Vec::new();
        for (i, role) in ROLES.iter().enumerate() {
            let fixed = [fixed[0][i], fixed[1][i]];
            let per_visit = [slopes[0][i], slopes[1][i]];
            if fixed == [0, 0] && per_visit == [0, 0] {
                continue;
            }
            let mut count = Count {
                role,
                fixed,
                per_visit,
                equal_at: Visits::All,
            };
            count.equal_at = solutions(std::slice::from_ref(&count));
            counts.push(count);
        }
        let equal_at = solutions(&counts);
        Ok(Self {
            sides,
            counts,
            equal_at,
        })
    }
}

#[derive(Serialize)]
#[serde(untagged)]
enum Outcome {
    Unsupported { unsupported: Failure },
    Checked(Box<Checked>),
}

#[derive(Serialize)]
pub struct ListCheck(Outcome);

impl ListCheck {
    pub(super) fn read<'a>(pair: [Expr<'a>; 2], semantics: [&'a Semantic<'a>; 2]) -> Self {
        Self(match Checked::read(pair, semantics) {
            Ok(check) => Outcome::Checked(Box::new(check)),
            Err(unsupported) => Outcome::Unsupported { unsupported },
        })
    }
}
