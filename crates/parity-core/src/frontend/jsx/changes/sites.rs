use super::{
    Bindings, Component, Context, Expression, Function, JsxComparison, Replacement, Scalar,
    Scoping, Tree,
};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, JSXExpressionContainer, PropertyKey},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use std::collections::{BTreeMap, BTreeSet};

pub(super) struct Site {
    span: Span,
    test: bool,
    reads: BTreeSet<String>,
    ir: Result<Component, String>,
}

fn lower(scope: &Scoping, params: &BTreeMap<String, Span>, e: &Expression<'_>, test: bool) -> Site {
    let mut ctx = Context {
        scope,
        imports: &BTreeMap::new(),
        bindings: Bindings::default(),
        props: BTreeMap::new(),
        root: None,
        nodes: 0,
        elements: 0,
        mode: super::super::Mode::Site(params),
    };
    let ir = ctx.scalar(e, 0).map(|mut value| {
        if test {
            value = Scalar::Not(Box::new(Scalar::Not(Box::new(value))));
        }
        Component {
            cost: ctx.nodes,
            locals: vec![],
            initial: vec![],
            events: vec![],
            start_byte: e.span().start,
            end_byte: e.span().end,
            tree: Tree::Leaf(value),
        }
    });
    Site {
        span: e.span(),
        test,
        reads: ctx.props.into_keys().collect(),
        ir,
    }
}

pub(super) fn index<'a>(semantic: &Semantic<'a>) -> Vec<&'a JSXExpressionContainer<'a>> {
    let mut containers: Vec<_> = semantic
        .nodes()
        .iter()
        .filter_map(|node| match node.kind() {
            AstKind::JSXExpressionContainer(c) => Some(c),
            _ => None,
        })
        .collect();
    containers.sort_unstable_by_key(|c| c.span.start);
    containers
}

pub(super) fn find(
    f: &Function<'_>,
    containers: &[&JSXExpressionContainer<'_>],
    scope: &Scoping,
    comments: &[oxc_ast::ast::Comment],
) -> Vec<Site> {
    let Some(body) = &f.body else { return vec![] };
    let mut params = BTreeMap::new();
    for param in &f.params.items {
        match &param.pattern {
            BindingPattern::BindingIdentifier(id) => {
                params.insert(id.name.to_string(), id.span);
            }
            BindingPattern::ObjectPattern(obj) => {
                for prop in &obj.properties {
                    if let (
                        PropertyKey::StaticIdentifier(_),
                        BindingPattern::BindingIdentifier(id),
                    ) = (&prop.key, &prop.value)
                    {
                        params.insert(id.name.to_string(), id.span);
                    }
                }
            }
            _ => (),
        }
    }
    let start = containers.partition_point(|c| c.span.start < body.span.start);
    let mut sites = vec![];
    let mut end = body.span.start;
    for container in &containers[start..] {
        if !body.span.contains_inclusive(container.span) {
            break;
        }
        if container.span.start < end {
            continue;
        }
        end = container.span.end;
        let Some(expr) = container.expression.as_expression() else {
            continue;
        };
        let (e, test) = match expr {
            Expression::ConditionalExpression(c) => (&c.test, true),
            _ => (expr, false),
        };
        let mut site = lower(scope, &params, e, test);
        if comments
            .iter()
            .any(|c| c.span.start >= site.span.start && c.span.start < site.span.end)
        {
            site.ir = Err("comments inside changed JSX expressions".into());
        }
        sites.push(site);
    }
    sites
}

pub(super) fn pair(
    name: &str,
    spans: [(usize, usize); 2],
    sources: [&str; 2],
    sites: [Vec<Site>; 2],
) -> Result<Vec<Replacement>, String> {
    let [left, right] = sites;
    let [before, after] = sources;
    let [(mut previous_left, end_a), (mut previous_right, end_b)] = spans;
    let error = "source changed outside supported JSX expressions";
    if left.len() != right.len() {
        return Err(error.into());
    }
    let mut result = vec![];
    for (a, b) in left.into_iter().zip(right) {
        let start_left = a.span.start as usize;
        let start_right = b.span.start as usize;
        if a.test != b.test
            || previous_left > start_left
            || previous_right > start_right
            || before[previous_left..start_left] != after[previous_right..start_right]
        {
            return Err(error.into());
        }
        previous_left = a.span.end as usize;
        previous_right = b.span.end as usize;
        if before[start_left..previous_left] == after[start_right..previous_right] {
            continue;
        }
        let parameters = a.reads.union(&b.reads).cloned().collect::<Vec<_>>();
        let comparison = match (a.ir, b.ir) {
            (Ok(original), Ok(candidate)) => JsxComparison::encode([original, candidate], true),
            (Err(reason), _) | (_, Err(reason)) => Err(reason),
        };
        result.push(Replacement {
            name: name.to_owned(),
            parameters,
            comparison,
            kind: if a.test { "jsx_condition" } else { "jsx_value" },
        });
    }
    if result.is_empty()
        || previous_left > end_a
        || previous_right > end_b
        || before[previous_left..end_a] != after[previous_right..end_b]
    {
        return Err(error.into());
    }
    Ok(result)
}
