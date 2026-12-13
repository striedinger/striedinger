use super::super::order::{Limits, NumericOrder, Partition};
use super::{
    Bindings, Component, Context, Expression, Function, JsxComparison, Replacement, Scalar,
    Scoping, SiteBinding, Statement, Tree, effects, helpers, paths,
};
use crate::frontend::emitted_jsx;
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, FormalParameters, FunctionBody, JSXExpressionContainer,
        VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use std::collections::{BTreeMap, BTreeSet};

pub(super) struct Site<'a> {
    plan: Option<paths::Plan<'a>>,
    order: Option<NumericOrder>,
    helper: Option<helpers::HelperCall>,
    operand: Option<&'a Expression<'a>>,
    receiver: Option<effects::Receiver>,
    span: Span,
    test: bool,
    reads: BTreeMap<String, SiteBinding>,
    ir: Result<Component, String>,
}

fn lower<'a>(
    scope: &Scoping,
    limits: Option<&Limits>,
    available: &Environment<'_>,
    e: &'a Expression<'a>,
    test: bool,
    calls: &mut helpers::Calls<'_, '_>,
) -> Site<'a> {
    let operation = test.then(|| effects::operand(e, 0)).flatten();
    let mut ctx = Context {
        scope,
        imports: &BTreeMap::new(),
        bindings: Bindings::default(),
        props: BTreeMap::new(),
        root: None,
        nodes: 0,
        elements: 0,
        mode: super::super::Mode::Site(available, None),
    };
    let ordered =
        operation.and_then(|expr| NumericOrder::extract(expr, limits.map(|l| (l, scope))));
    let linked = operation.and_then(|op| calls.link(&mut ctx, op));
    let (helper, operand, substitution) = if let Some((helper, arg)) = linked {
        (
            Some(helper),
            arg,
            Scalar::Local(ctx.bindings.locals.len() - 1),
        )
    } else if let Some((_, dynamic)) = &ordered {
        (
            None,
            Some(*dynamic),
            Scalar::Prop(effects::COMPLETION.into()),
        )
    } else {
        (None, operation, Scalar::Prop(effects::COMPLETION.into()))
    };
    ctx.mode = super::super::Mode::Site(available, operation.map(|v| (v.span(), substitution)));
    let ir = ctx.scalar(e, 0).and_then(|mut value| {
        if ordered.is_none() && matches!(operation, Some(Expression::BinaryExpression(_))) {
            return Err("expected one dynamic operand and an unsigned integer threshold".into());
        }
        if !matches!(ctx.mode, super::super::Mode::Site(_, None))
            || (operand.is_some() && !ctx.props.is_empty())
        {
            return Err("expected a closed continuation of one operation".into());
        }
        if test {
            value = Scalar::Not(Box::new(Scalar::Not(Box::new(value))));
        }
        Ok(Component {
            cost: ctx.nodes,
            locals: std::mem::take(&mut ctx.bindings.locals),
            initial: vec![],
            events: vec![],
            start_byte: e.span().start,
            end_byte: e.span().end,
            tree: Tree::Leaf(value),
        })
    });
    let receiver = operand.and_then(|e| effects::receiver(&mut ctx, e));
    let reads = std::mem::take(&mut ctx.props);
    let plan = if test && ir.is_err() {
        paths::plan(&mut ctx, e)
    } else {
        None
    };
    Site {
        plan,
        order: ordered.map(|(order, _)| order),
        helper,
        operand,
        receiver,
        span: e.span(),
        test,
        reads: reads
            .into_keys()
            .map(|name| {
                let binding = *available.get(&name).expect("validated site binding");
                (name, binding)
            })
            .collect(),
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

fn bind(
    available: &mut BTreeMap<String, SiteBinding>,
    pattern: &BindingPattern<'_>,
    kind: &'static str,
    initialized_by_byte: u32,
) {
    for id in pattern.get_binding_identifiers() {
        available.insert(
            id.name.to_string(),
            SiteBinding {
                kind,
                start_byte: id.span.start,
                end_byte: id.span.end,
                initialized_by_byte,
            },
        );
    }
}

fn after_statement(available: &mut BTreeMap<String, SiteBinding>, statement: &Statement<'_>) {
    let Statement::VariableDeclaration(decl) = statement else {
        return;
    };
    if decl.declare {
        return;
    }
    let kind = match decl.kind {
        VariableDeclarationKind::Const => "const",
        VariableDeclarationKind::Let => "let",
        _ => return,
    };
    for item in &decl.declarations {
        if item.init.is_some() {
            bind(available, &item.id, kind, decl.span.end);
        }
    }
}

type Frame = BTreeMap<String, SiteBinding>;

pub(super) struct Frames {
    bindings: BTreeMap<u32, Frame>,
    limits: Limits,
}

impl Frames {
    pub(super) fn index(program: &super::super::Program<'_>, semantic: &Semantic<'_>) -> Self {
        let mut frames = BTreeMap::new();
        for node in semantic.nodes().iter() {
            let (params, start, body) = match node.kind() {
                AstKind::Function(f) => {
                    let Some(body) = f.body.as_deref() else {
                        continue;
                    };
                    (&*f.params, body.span.start, Some(body))
                }
                AstKind::ArrowFunctionExpression(f) => {
                    (&*f.params, f.body.span().start, f.body.as_function_body())
                }
                _ => continue,
            };
            frames.insert(start, frame(params, start, body));
        }
        Self {
            bindings: frames,
            limits: Limits::index(program, semantic.scoping()),
        }
    }

    fn visible<'a>(
        &'a self,
        semantic: &Semantic<'_>,
        container: &JSXExpressionContainer<'_>,
    ) -> Environment<'a> {
        let mut scopes = Vec::new();
        for kind in semantic.nodes().ancestor_kinds(container.node_id.get()) {
            if let AstKind::ArrowFunctionExpression(f) = kind
                && !f.body.is_function_body()
                && f.body.span().contains_inclusive(container.span)
                && let Some(bindings) = self.bindings.get(&f.body.span().start)
            {
                scopes.push((bindings, false));
            }
            let AstKind::FunctionBody(body) = kind else {
                continue;
            };
            let Some(bindings) = self.bindings.get(&body.span.start) else {
                continue;
            };
            let index = body
                .statements
                .partition_point(|s| s.span().end <= container.span.start);
            let locals = body.statements.get(index).is_some_and(|statement| {
                !matches!(statement, Statement::FunctionDeclaration(_))
                    && statement.span().contains_inclusive(container.span)
            });
            scopes.push((bindings, locals));
        }
        Environment {
            scopes,
            position: container.span.start,
        }
    }
}

pub(in super::super) struct Environment<'a> {
    scopes: Vec<(&'a Frame, bool)>,
    position: u32,
}

impl Environment<'_> {
    pub(in super::super) fn get(&self, name: &str) -> Option<&SiteBinding> {
        let mut matching = self.scopes.iter().filter_map(|(frame, locals)| {
            let binding = frame.get(name)?;
            (binding.initialized_by_byte <= self.position
                && (*locals || binding.kind == "parameter"))
                .then_some(binding)
        });
        let first = matching.next()?;
        matching.next().is_none().then_some(first)
    }
}

fn frame(params: &FormalParameters<'_>, start: u32, body: Option<&FunctionBody<'_>>) -> Frame {
    let mut available = BTreeMap::new();
    for param in &params.items {
        bind(&mut available, &param.pattern, "parameter", start);
    }
    if let Some(rest) = &params.rest {
        bind(&mut available, &rest.rest.argument, "parameter", start);
    }
    if let Some(body) = body {
        for statement in &body.statements {
            after_statement(&mut available, statement);
        }
    }
    available
}

pub(super) fn branch<'a>(
    f: &'a Function<'a>,
    scope: &Scoping,
    comments: &[oxc_ast::ast::Comment],
    calls: &mut helpers::Calls<'_, '_>,
) -> Option<Site<'a>> {
    let body = f.body.as_ref()?;
    if !calls.has_imports() || f.declare || f.generator || !body.directives.is_empty() {
        return None;
    }
    let statement = body
        .statements
        .iter()
        .find(|s| !matches!(s, Statement::VariableDeclaration(_)))?;
    let test = match statement {
        Statement::IfStatement(branch) => &branch.test,
        Statement::ReturnStatement(r) => {
            let Expression::ConditionalExpression(c) = r.argument.as_ref()? else {
                return None;
            };
            &c.test
        }
        _ => return None,
    };
    if comments
        .iter()
        .any(|c| test.span().contains_inclusive(c.span))
    {
        return None;
    }
    let bindings = frame(&f.params, body.span.start, Some(body));
    let available = Environment {
        scopes: vec![(&bindings, true)],
        position: test.span().start,
    };
    let site = lower(scope, None, &available, test, true, calls);
    (site.ir.is_ok() && site.operand.is_none() && site.order.is_none()).then_some(site)
}

pub(super) fn pair_branch(
    name: &str,
    spans: [(usize, usize); 2],
    sources: [&str; 2],
    [a, b]: [Site<'_>; 2],
) -> Option<Replacement> {
    if a.helper.is_none() && b.helper.is_none() {
        return None;
    }
    let mut edit = pair(name, spans, sources, [vec![a], vec![b]]).ok()?.pop()?;
    edit.kind = "branch_condition";
    Some(edit)
}

fn member_test(test: &Expression<'_>) -> bool {
    let Expression::BinaryExpression(b) = test else {
        return false;
    };
    if !matches!(b.operator.as_str(), "===" | "!==" | "<" | "<=" | ">" | ">=") {
        return false;
    }
    let ((Expression::StaticMemberExpression(member), literal)
    | (literal, Expression::StaticMemberExpression(member))) = (&b.left, &b.right)
    else {
        return false;
    };
    !member.optional
        && matches!(member.object, Expression::Identifier(_))
        && (matches!(literal, Expression::NumericLiteral(_))
            || (matches!(b.operator.as_str(), "===" | "!==")
                && matches!(
                    literal,
                    Expression::NullLiteral(_)
                        | Expression::BooleanLiteral(_)
                        | Expression::StringLiteral(_)
                )))
}

pub(super) fn emitted<'a>(
    f: &'a Function<'a>,
    semantic: &'a Semantic<'a>,
    comments: &[oxc_ast::ast::Comment],
    calls: &mut helpers::Calls<'_, '_>,
) -> Vec<Site<'a>> {
    let Some(body) = &f.body else { return vec![] };
    let Some(Statement::ReturnStatement(ret)) = body.statements.last() else {
        return vec![];
    };
    if f.r#async
        || f.generator
        || ret
            .argument
            .as_ref()
            .and_then(|arg| emitted_jsx::element(semantic, arg))
            .is_none()
    {
        return vec![];
    }
    let bindings = frame(&f.params, body.span.start, Some(body));
    let mut sites = vec![];
    emitted_jsx::children(f, semantic, |child| {
        let Expression::ConditionalExpression(c) = child else {
            return;
        };
        let span = c.test.span();
        if !member_test(&c.test)
            || comments
                .iter()
                .any(|comment| span.contains_inclusive(comment.span))
        {
            return;
        }
        let available = Environment {
            scopes: vec![(&bindings, true)],
            position: span.start,
        };
        let site = lower(semantic.scoping(), None, &available, &c.test, true, calls);
        if site.ir.is_ok() && site.receiver.is_some() {
            sites.push(site);
        }
    });
    sites.sort_unstable_by_key(|s| s.span.start);
    sites
}

pub(super) fn find<'a>(
    f: &Function<'_>,
    containers: &[&'a JSXExpressionContainer<'a>],
    semantic: &Semantic<'_>,
    frames: &Frames,
    comments: &[oxc_ast::ast::Comment],
    calls: &mut helpers::Calls<'_, '_>,
) -> Vec<Site<'a>> {
    let Some(body) = &f.body else { return vec![] };
    let start = containers.partition_point(|c| c.span.start < body.span.start);
    let mut sites = vec![];
    let mut nested = containers[start..].iter().peekable();
    while let Some(container) = nested.next() {
        if !body.span.contains_inclusive(container.span) {
            break;
        }
        let Some(expr) = container.expression.as_expression() else {
            continue;
        };
        let (e, test) = match expr {
            Expression::ConditionalExpression(c) => (&c.test, true),
            _ => (expr, false),
        };
        if nested
            .peek()
            .is_some_and(|next| next.span.start < e.span().end)
        {
            continue;
        }
        let visible = frames.visible(semantic, container);
        let mut site = lower(
            semantic.scoping(),
            Some(&frames.limits),
            &visible,
            e,
            test,
            calls,
        );
        if comments
            .iter()
            .any(|c| c.span.start >= site.span.start && c.span.start < site.span.end)
        {
            site.plan = None;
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
    sites: [Vec<Site<'_>>; 2],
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
        if let (Some(x), Some(y)) = (a.plan, b.plan)
            && let Some(path) = paths::pair(name, [a.span, b.span], sources, [x, y])
        {
            result.push(path);
            continue;
        }
        let preserved_operation = match (a.operand, b.operand) {
            (Some(x), Some(y))
                if a.ir.is_ok()
                    && b.ir.is_ok()
                    && NumericOrder::compatible(a.order.as_ref(), b.order.as_ref()) =>
            {
                effects::pair([x, y], [a.receiver, b.receiver], sources)
            }
            _ => None,
        };
        let effect = preserved_operation.is_some();
        let unmatched = !effect && (a.operand.is_some() || b.operand.is_some());
        let parameters = if effect {
            vec![effects::COMPLETION.to_owned()]
        } else {
            a.reads
                .keys()
                .chain(b.reads.keys())
                .collect::<BTreeSet<_>>()
                .into_iter()
                .cloned()
                .collect::<Vec<_>>()
        };
        let module = effect && a.order.as_ref().is_some_and(NumericOrder::reads_module);
        let order = a.order.zip(b.order).map(|(x, y)| Partition([x, y]));
        let ordered = effect && order.is_some();
        let comparison = match (a.ir, b.ir) {
            (Ok(_), Ok(_)) if unmatched => Err("changed or conditional JSX operation".into()),
            (Ok(original), Ok(candidate)) => {
                JsxComparison::encode_with_order([original, candidate], true, order)
            }
            (Err(reason), _) | (_, Err(reason)) => Err(reason),
        };
        result.push(Replacement {
            object_input: None,
            strict_swap: None,
            linked_helpers: [a.helper, b.helper],
            preserved_test: None,
            preserved_operation,
            site_bindings: Some([a.reads, b.reads]),
            name: name.to_owned(),
            parameters,
            comparison,
            kind: if module {
                "jsx_module_order_condition"
            } else if ordered {
                "jsx_order_condition"
            } else if effect {
                "jsx_effect_condition"
            } else if a.test {
                "jsx_condition"
            } else {
                "jsx_value"
            },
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
