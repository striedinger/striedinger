use super::{
    ApplicationInput, ApplicationInputs, AstKind, BTreeMap, BindingPattern, CallExpression, DEPTH,
    Expression, Hints, Path, Semantic, Serialize, exported, paths, read,
};
use crate::frontend::emitted_jsx::stable;
use oxc_ast::ast::{ArrowFunctionBody, FormalParameters, Program, Statement};
use oxc_span::GetSpan;

const INPUTS: usize = 6;
const EDGES: usize = 6;
const CONTEXTS: usize = 32;
const VISITS: usize = 32768;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct CallInput {
    #[serde(flatten)]
    pub input: ApplicationInput,
    pub module_sha256: String,
    pub calls: Vec<[u32; 2]>,
}

struct FunctionInfo<'a> {
    params: &'a FormalParameters<'a>,
    body: (oxc_span::Span, &'a [Statement<'a>]),
    nodes: Vec<(AstKind<'a>, AstKind<'a>)>,
}

struct Index<'a> {
    sem: &'a Semantic<'a>,
    functions: BTreeMap<u32, FunctionInfo<'a>>,
    declarations: BTreeMap<u32, u32>,
    aliases: BTreeMap<u32, &'a Expression<'a>>,
    digest: String,
}

#[derive(Default, Clone)]
struct Frame {
    hints: Hints,
    callbacks: BTreeMap<u32, u32>,
    calls: Vec<[u32; 2]>,
    active: Vec<u32>,
}

fn function(kind: AstKind<'_>) -> Option<u32> {
    match kind {
        AstKind::Function(f) => Some(f.span.start),
        AstKind::ArrowFunctionExpression(f) => Some(f.span.start),
        _ => None,
    }
}

impl<'a> Index<'a> {
    fn new(sem: &'a Semantic<'a>) -> Self {
        let mut index = Self {
            sem,
            functions: BTreeMap::new(),
            declarations: BTreeMap::new(),
            aliases: BTreeMap::new(),
            digest: crate::sha256(sem.source_text().as_bytes()),
        };
        let scope = sem.scoping();
        for node in sem.nodes().iter() {
            let kind = node.kind();
            match kind {
                AstKind::Function(f) => {
                    if let Some(id) = f.id.as_ref().and_then(|i| stable(scope, i)) {
                        index.declarations.insert(id, f.span.start);
                    }
                    index.functions.insert(
                        f.span.start,
                        FunctionInfo {
                            params: &f.params,
                            body: f.body.as_ref().map_or((f.span, &[][..]), |body| {
                                (body.span, &body.statements[..])
                            }),
                            nodes: Vec::new(),
                        },
                    );
                }
                AstKind::ArrowFunctionExpression(f) => {
                    index.functions.insert(
                        f.span.start,
                        FunctionInfo {
                            params: &f.params,
                            body: match &f.body {
                                ArrowFunctionBody::FunctionBody(body) => {
                                    (body.span, &body.statements[..])
                                }
                                expr => (expr.span(), &[]),
                            },
                            nodes: Vec::new(),
                        },
                    );
                }
                _ => {
                    if let AstKind::VariableDeclarator(d) = kind
                        && let BindingPattern::BindingIdentifier(id) = &d.id
                        && let Some(value) = &d.init
                        && let Some(key) = stable(scope, id)
                    {
                        index.aliases.insert(key, value);
                    }
                    if matches!(
                        kind,
                        AstKind::ForOfStatement(_)
                            | AstKind::VariableDeclarator(_)
                            | AstKind::BinaryExpression(_)
                            | AstKind::SwitchStatement(_)
                            | AstKind::CallExpression(_)
                            | AstKind::StaticMemberExpression(_)
                            | AstKind::ComputedMemberExpression(_)
                    ) && let Some(owner) = sem
                        .nodes()
                        .ancestor_kinds(node.id())
                        .take(64)
                        .find_map(function)
                        && let Some(body) = index.functions.get_mut(&owner)
                    {
                        body.nodes.push((kind, sem.nodes().parent_kind(node.id())));
                    }
                }
            }
        }
        index
    }

    fn target(&self, frame: &Frame, expr: &Expression<'_>, depth: usize) -> Option<u32> {
        match expr.without_parentheses() {
            Expression::ArrowFunctionExpression(f) => Some(f.span.start),
            Expression::FunctionExpression(f) => Some(f.span.start),
            _ => {
                let id = read(self.sem.scoping(), expr)?;
                if let Some(target) = frame
                    .callbacks
                    .get(&id)
                    .or_else(|| self.declarations.get(&id))
                {
                    return Some(*target);
                }
                self.target(frame, self.aliases.get(&id)?, depth.checked_sub(1)?)
            }
        }
    }

    fn prefer_guards(&self, hints: &mut Hints, call: &CallExpression<'_>) {
        let scope = self.sem.scoping();
        let mut limit = 6;
        for ancestor in self.sem.nodes().ancestor_kinds(call.node_id.get()).take(24) {
            if limit == 0 {
                break;
            }
            let (expr, value) = match ancestor {
                AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) => break,
                AstKind::SwitchCase(case) => {
                    let AstKind::SwitchStatement(s) =
                        self.sem.nodes().parent_kind(case.node_id.get())
                    else {
                        continue;
                    };
                    (&s.discriminant, case.test.as_ref().and_then(super::literal))
                }
                other => {
                    let (test, yes) = match other {
                        AstKind::IfStatement(s) if !s.test.span().contains_inclusive(call.span) => {
                            (&s.test, s.consequent.span().contains_inclusive(call.span))
                        }
                        AstKind::ConditionalExpression(s)
                            if !s.test.span().contains_inclusive(call.span) =>
                        {
                            (&s.test, s.consequent.span().contains_inclusive(call.span))
                        }
                        AstKind::LogicalExpression(s)
                            if s.right.span().contains_inclusive(call.span)
                                && matches!(s.operator.as_str(), "&&" | "||") =>
                        {
                            (&s.left, s.operator.as_str() == "&&")
                        }
                        _ => continue,
                    };
                    match test.without_parentheses() {
                        Expression::BinaryExpression(b)
                            if matches!(
                                (b.operator.as_str(), yes),
                                ("===" | "==", true) | ("!==" | "!=", false)
                            ) =>
                        {
                            if let Some(value) = super::literal(&b.left) {
                                (&b.right, Some(value))
                            } else {
                                (&b.left, super::literal(&b.right))
                            }
                        }
                        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                            (&u.argument, Some(serde_json::json!(!yes)))
                        }
                        e => (e, Some(serde_json::json!(yes))),
                    }
                }
            };
            if let Some(value) = value
                && let Some(path) = hints.resolve(scope, expr, DEPTH)
                && let Some(domain) = hints.domain(path)
            {
                domain.examples.retain(|v| v != &value);
                domain.examples.insert(0, value);
                domain.examples.truncate(super::TRIALS);
                limit -= 1;
            }
        }
    }

    fn follow(&self, frame: &Frame, call: &CallExpression<'_>) -> Option<(u32, Frame)> {
        let scope = self.sem.scoping();
        let (target, element) = if let Some(id) =
            self.target(frame, &call.callee, super::ALIAS_LIMIT)
        {
            (id, None)
        } else {
            let method = call.callee.as_member_expression()?;
            if !matches!(
                method.static_property_name()?.as_str()?,
                "map" | "some" | "every" | "filter" | "forEach" | "find" | "flatMap" | "findIndex"
            ) {
                return None;
            }
            let callback = call.arguments.first()?.as_expression()?;
            let source = method.object();
            let element = if let Expression::CallExpression(c) = source.without_parentheses()
                && let Some(m) = c.callee.as_member_expression()
                && m.static_property_name()?.as_str()? == "split"
            {
                frame.hints.resolve(scope, m.object(), DEPTH)?
            } else {
                frame.hints.resolve(scope, source, DEPTH)?.child("0")?
            };
            (
                self.target(frame, callback, super::ALIAS_LIMIT)?,
                Some(element),
            )
        };
        let body = self.functions.get(&target)?;
        if frame.active.contains(&target)
            || body.params.rest.is_some()
            || body.params.items.len() > 8
        {
            return None;
        }
        let mut next = frame.clone();
        self.prefer_guards(&mut next.hints, call);
        next.calls.push([call.span.start, call.span.end]);
        if let Some(path) = element {
            next.hints.bind(&body.params.items.first()?.pattern, path);
        } else {
            for (param, arg) in body.params.items.iter().zip(&call.arguments) {
                let arg = arg.as_expression()?;
                if let Some(path) = frame.hints.resolve(scope, arg, DEPTH) {
                    next.hints.bind(&param.pattern, path);
                } else if let BindingPattern::BindingIdentifier(id) = &param.pattern
                    && let Some(key) = stable(scope, id)
                    && let Some(value) = self.target(frame, arg, super::ALIAS_LIMIT)
                {
                    next.callbacks.insert(key, value);
                }
            }
        }
        Some((target, next))
    }
}

struct Search<'a> {
    result: &'a mut ApplicationInputs,
    remaining: usize,
    visits: usize,
    alternates: Vec<CallInput>,
}

impl Search<'_> {
    fn walk(&mut self, index: &Index<'_>, name: &str, arity: usize, key: u32, mut frame: Frame) {
        let Some(body) = index.functions.get(&key) else {
            return;
        };
        if self.remaining == 0 || self.visits < body.nodes.len() {
            self.remaining = 0;
            return;
        }
        self.remaining -= 1;
        self.visits -= body.nodes.len();
        frame.active.push(key);
        for &(kind, parent) in &body.nodes {
            frame.hints.visit(index.sem.scoping(), kind, parent);
        }
        if !frame.calls.is_empty() {
            self.record(index, name, arity, &frame, body.body);
        }
        if frame.calls.len() == EDGES {
            return;
        }
        for &(kind, _) in &body.nodes {
            if self.remaining == 0 || self.result.calls.len() == INPUTS {
                return;
            }
            if let AstKind::CallExpression(call) = kind
                && let Some((child, next)) = index.follow(&frame, call)
            {
                self.walk(index, name, arity, child, next);
            }
        }
    }

    fn record(
        &mut self,
        index: &Index<'_>,
        name: &str,
        arity: usize,
        frame: &Frame,
        body: (oxc_span::Span, &[Statement<'_>]),
    ) {
        for variant in 0..2 {
            let mut arguments = vec![serde_json::json!("a"); arity];
            for (path, domain) in &frame.hints.domains {
                path.write(&mut arguments, domain.sample(variant));
            }
            let input = ApplicationInput {
                name: name.to_owned(),
                arguments,
            };
            if variant == 0 && self.result.queries.len() < 4 {
                paths::collect(
                    index.sem,
                    body,
                    &frame.hints,
                    &input,
                    &mut self.result.queries,
                );
            }
            if !self.result.vectors.contains(&input)
                && !self.result.calls.iter().any(|v| v.input == input)
                && serde_json::to_vec(&input).is_ok_and(|b| b.len() <= 2048)
            {
                let hint = CallInput {
                    input,
                    module_sha256: index.digest.clone(),
                    calls: frame.calls.clone(),
                };
                if variant == 0 {
                    self.result.calls.push(hint);
                } else if self.alternates.len() < INPUTS
                    && !self.alternates.iter().any(|x| x.input == hint.input)
                {
                    self.alternates.push(hint);
                }
                if self.result.calls.len() == INPUTS {
                    return;
                }
            }
        }
    }
}

pub(super) fn collect<'a>(
    modules: [(&'a Program<'a>, &'a Semantic<'a>); 2],
    names: &[&str],
    result: &mut ApplicationInputs,
) {
    let indices = modules.map(|(program, sem)| (program, Index::new(sem)));
    let mut search = Search {
        result,
        remaining: CONTEXTS,
        visits: VISITS,
        alternates: Vec::new(),
    };
    'exports: for &name in names.iter().take(8) {
        for (program, index) in &indices {
            if search.remaining == 0 || search.result.calls.len() == INPUTS {
                break 'exports;
            }
            if let Some(f) =
                exported(program).find(|f| f.id.as_ref().is_some_and(|id| id.name == name))
                && (1..=6).contains(&f.params.items.len())
                && f.params.rest.is_none()
            {
                let mut frame = Frame::default();
                for (slot, param) in f.params.items.iter().enumerate() {
                    frame
                        .hints
                        .bind(&param.pattern, Path { slot, keys: vec![] });
                }
                search.walk(index, name, f.params.items.len(), f.span.start, frame);
            }
        }
    }
    for hint in search.alternates {
        if result.calls.len() == INPUTS {
            break;
        }
        if !result.calls.iter().any(|x| x.input == hint.input) {
            result.calls.push(hint);
        }
    }
}
