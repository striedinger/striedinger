use super::{
    Bindings, Component, Context, Expression, Function, JsxComparison, Replacement, Scalar,
    Scoping, Tree,
};
use oxc_ast::ast::{BindingPattern, IdentifierReference, JSXExpressionContainer, PropertyKey};
use oxc_ast_visit::Visit;
use oxc_span::{GetSpan, Span};
use std::collections::{BTreeMap, BTreeSet};

pub(super) struct Site {
    span: Span,
    test: bool,
    reads: BTreeSet<String>,
    ir: Result<Component, String>,
}

struct Reader<'s> {
    scope: &'s Scoping,
    params: BTreeMap<String, Span>,
    reads: BTreeSet<String>,
    sites: Vec<Site>,
    valid: bool,
    inspecting: bool,
}

impl Reader<'_> {
    fn lower(&mut self, e: &Expression<'_>, test: bool) -> Result<Component, String> {
        self.valid = true;
        self.reads.clear();
        self.inspecting = true;
        self.visit_expression(e);
        self.inspecting = false;
        if !self.valid || self.reads.len() > 8 {
            return Err("JSX replacement reads outside initialized function parameters".into());
        }
        let mut ctx = Context {
            scope: self.scope,
            imports: &BTreeMap::new(),
            bindings: Bindings::default(),
            props: self.reads.iter().map(|s| (s.clone(), s.clone())).collect(),
            root: None,
            nodes: 0,
            elements: 0,
            selector: true,
        };
        let mut value = ctx.scalar(e, 0)?;
        if test {
            value = Scalar::Not(Box::new(Scalar::Not(Box::new(value))));
        }
        Ok(Component {
            cost: ctx.nodes,
            locals: vec![],
            initial: vec![],
            events: vec![],
            start_byte: e.span().start,
            end_byte: e.span().end,
            tree: Tree::Leaf(value),
        })
    }
}

impl<'a> Visit<'a> for Reader<'_> {
    fn visit_identifier_reference(&mut self, id: &IdentifierReference<'a>) {
        if !self.inspecting {
            return;
        }
        let span = id
            .reference_id
            .get()
            .and_then(|r| self.scope.get_reference(r).symbol_id())
            .map(|s| self.scope.symbol_span(s));
        self.valid &= span.is_some() && self.params.get(id.name.as_str()) == span.as_ref();
        self.reads.insert(id.name.to_string());
    }

    fn visit_jsx_expression_container(&mut self, node: &JSXExpressionContainer<'a>) {
        if self.inspecting {
            self.valid = false;
            return;
        }
        let Some(expr) = node.expression.as_expression() else {
            return;
        };
        let (e, test) = match expr {
            Expression::ConditionalExpression(c) => (&c.test, true),
            _ => (expr, false),
        };
        let ir = self.lower(e, test);
        self.sites.push(Site {
            span: e.span(),
            test,
            reads: std::mem::take(&mut self.reads),
            ir,
        });
    }
}

pub(super) fn find(
    f: &Function<'_>,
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
    let mut reader = Reader {
        scope,
        params,
        sites: vec![],
        reads: BTreeSet::new(),
        valid: false,
        inspecting: false,
    };
    reader.visit_function_body(body);
    for site in &mut reader.sites {
        if comments
            .iter()
            .any(|c| c.span.start >= site.span.start && c.span.start < site.span.end)
        {
            site.ir = Err("comments inside changed JSX expressions".into());
        }
    }
    reader.sites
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
