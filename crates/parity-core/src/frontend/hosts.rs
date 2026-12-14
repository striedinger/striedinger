mod suspension;
pub use suspension::{
    ENTRY_GUARD, GuardKind, GuardSite, GuardedBody, ParameterKind, ParameterSite, RenderModule,
};
mod components;
pub use components::{ComponentTarget, component_targets};
mod server;
pub use server::{StaticRender, static_renders};
mod linked;
pub use linked::{linked_renders, render_module, render_requests};
mod paths;
pub use paths::FramePaths;
mod obligation;
mod range;
mod render;
mod roles;
use super::{
    continuations::{dynamic, range},
    emitted_jsx::{Props, descriptor, exported, imported, stable},
    parse_bounded,
};
use oxc_ast::ast::{Argument, CallExpression, Expression, Function, Program, Statement};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, SourceType};
pub use range::RangeWrite;
pub use render::InitialRender;
pub use roles::{ListCheck, MappedReturn, RoleCheck, SubtreeCheck, VisitCheck};
use serde::Serialize;
use std::{collections::BTreeMap, sync::Arc};

type Bytes = [u32; 2];

#[derive(Serialize, Clone)]
#[serde(rename_all = "snake_case")]
enum Step {
    Children,
    Prop(String),
    Portal,
    MapReturn,
    Index(usize),
    Consequent,
    Alternate,
    Right,
}

#[derive(Serialize)]
struct Literal {
    span: Bytes,
    value: String,
}

impl Literal {
    fn read(e: &Expression<'_>) -> Option<Self> {
        let Expression::StringLiteral(s) = e.without_parentheses() else {
            return None;
        };
        let value = s.value.as_str()?;
        (value.len() <= 128).then(|| Self {
            span: range(s.span),
            value: value.into(),
        })
    }
}

#[derive(Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
enum Role {
    Absent,
    Literal(Literal),
    Unknown,
}

impl Role {
    fn differs(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Literal(a), Self::Literal(b)) => a.value != b.value,
            (Self::Literal(_), Self::Absent) | (Self::Absent, Self::Literal(_)) => true,
            _ => false,
        }
    }
}

#[derive(Serialize)]
struct Host {
    call: Bytes,
    tag: Literal,
    role: Role,
}

impl Host {
    fn read(
        call: &Expression<'_>,
        tag: &Expression<'_>,
        props: Option<&Props<'_>>,
    ) -> Option<Self> {
        let tag = Literal::read(tag)?;
        if tag.value.is_empty() {
            return None;
        }
        let role = match props {
            None => Role::Unknown,
            Some(plain) => match plain.get("role") {
                Some(e) => Literal::read(e).map_or(Role::Unknown, Role::Literal),
                None => Role::Absent,
            },
        };
        Some(Self {
            call: range(call.span()),
            tag,
            role,
        })
    }
}

#[derive(Serialize)]
pub struct HostChange {
    export: String,
    declarations: [Bytes; 2],
    path: Vec<Step>,
    hosts: [Host; 2],
    #[serde(skip)]
    configs: [obligation::Config; 2],
    #[serde(skip)]
    pub role_check: RoleCheck,
    #[serde(skip)]
    subtree: roles::Projection,
    #[serde(skip)]
    pub initial_render: Option<Arc<[InitialRender; 2]>>,
    #[serde(skip)]
    pub mapped_return: Option<MappedReturn>,
    #[serde(skip)]
    pub range_write: Option<RangeWrite>,
}

impl HostChange {
    #[must_use]
    pub fn list_check(&self) -> Option<&ListCheck> {
        self.subtree.list.as_ref()
    }

    #[must_use]
    pub fn subtree_check(&self) -> SubtreeCheck<'_> {
        self.subtree.compare(self.initial_render.as_deref())
    }
}

type Expr<'a> = &'a Expression<'a>;

fn roots<'a>(
    program: &'a Program<'a>,
    semantic: &Semantic<'a>,
) -> BTreeMap<&'a str, (&'a Function<'a>, Expr<'a>)> {
    exported(program)
        .filter_map(|f| {
            let id = f.id.as_ref()?;
            if f.r#async || id.name.len() > 256 {
                return None;
            }
            stable(semantic.scoping(), id)?;
            let Statement::ReturnStatement(ret) = f.body.as_ref()?.statements.last()? else {
                return None;
            };
            Some((id.name.as_str(), (f, ret.argument.as_ref()?)))
        })
        .collect()
}

fn portal<'a>(semantic: &'a Semantic<'a>, call: &'a CallExpression<'a>) -> Option<Expr<'a>> {
    if call.optional
        || !(2..=3).contains(&call.arguments.len())
        || imported(semantic, &call.callee) != Some(("react-dom", "createPortal"))
        || !call
            .arguments
            .iter()
            .all(|arg| arg.as_expression().is_some())
    {
        return None;
    }
    call.arguments.first()?.as_expression()
}

fn mapping<'a>(call: &'a CallExpression<'a>) -> Option<(Expr<'a>, &'a str, Expr<'a>)> {
    let Expression::StaticMemberExpression(method) = &call.callee else {
        return None;
    };
    let [Argument::FunctionExpression(callback)] = call.arguments.as_slice() else {
        return None;
    };
    if call.optional
        || method.optional
        || method.property.name != "map"
        || callback.r#async
        || callback.generator
    {
        return None;
    }
    let Statement::ReturnStatement(ret) = callback.body.as_ref()?.statements.last()? else {
        return None;
    };
    Some((
        &method.object,
        callback.id.as_ref()?.name.as_str(),
        ret.argument.as_ref()?,
    ))
}

struct Walk<'a, 'b> {
    name: &'a str,
    declarations: [Bytes; 2],
    texts: [&'b str; 2],
    semantics: [&'a Semantic<'a>; 2],
    path: Vec<Step>,
    changes: &'b mut Vec<HostChange>,
}

impl<'a> Walk<'a, '_> {
    fn step(&mut self, step: Step, pair: [Expr<'a>; 2]) -> Result<(), String> {
        if self.path.len() == 32 {
            return Err("JSX path exceeds depth budget".into());
        }
        self.path.push(step);
        self.visit(pair)?;
        self.path.pop();
        Ok(())
    }

    fn same_test(&self, a: Expr<'a>, b: Expr<'a>) -> bool {
        a.span().source_text(self.texts[0]) == b.span().source_text(self.texts[1])
    }

    fn visit(&mut self, pair: [Expr<'a>; 2]) -> Result<(), String> {
        let [x, y] = pair.map(Expression::without_parentheses);
        match (x, y) {
            (Expression::ArrayExpression(a), Expression::ArrayExpression(b)) => {
                if a.elements.len() == b.elements.len()
                    && a.elements
                        .iter()
                        .chain(&b.elements)
                        .all(|e| e.as_expression().is_some())
                {
                    for (index, (p, q)) in a.elements.iter().zip(&b.elements).enumerate() {
                        if let (Some(l), Some(r)) = (p.as_expression(), q.as_expression()) {
                            self.step(Step::Index(index), [l, r])?;
                        }
                    }
                }
            }
            (Expression::ConditionalExpression(a), Expression::ConditionalExpression(b))
                if self.same_test(&a.test, &b.test) =>
            {
                self.step(Step::Consequent, [&a.consequent, &b.consequent])?;
                self.step(Step::Alternate, [&a.alternate, &b.alternate])?;
            }
            (Expression::LogicalExpression(a), Expression::LogicalExpression(b))
                if a.operator == b.operator && self.same_test(&a.left, &b.left) =>
            {
                self.step(Step::Right, [&a.right, &b.right])?;
            }
            (Expression::CallExpression(a), Expression::CallExpression(b)) => {
                if let (Some(original), Some(candidate)) =
                    (portal(self.semantics[0], a), portal(self.semantics[1], b))
                {
                    self.step(Step::Portal, [original, candidate])?;
                } else if let (Some((source, name, original)), Some((other, alias, candidate))) =
                    (mapping(a), mapping(b))
                {
                    if name == alias && self.same_test(source, other) {
                        self.step(Step::MapReturn, [original, candidate])?;
                    }
                } else {
                    self.calls(x, y)?;
                }
            }
            _ => (),
        }
        Ok(())
    }

    fn calls(&mut self, x: Expr<'a>, y: Expr<'a>) -> Result<(), String> {
        let [left, right] = self.semantics;
        let (Some((original_tag, original_props)), Some((candidate_tag, candidate_props))) =
            (descriptor(left, x), descriptor(right, y))
        else {
            return Ok(());
        };
        let component = if let (Some(before), Some(after)) = (
            Host::read(x, original_tag, original_props.as_ref()),
            Host::read(y, candidate_tag, candidate_props.as_ref()),
        ) {
            let same_tag = before.tag.value == after.tag.value;
            if !same_tag || before.role.differs(&after.role) {
                if self.changes.len() == 16 {
                    return Err("JSX changes exceed module budget".into());
                }
                self.changes.push(HostChange {
                    export: self.name.to_owned(),
                    declarations: self.declarations,
                    path: self.path.clone(),
                    role_check: roles::compare(
                        [&before, &after],
                        [original_props.as_ref(), candidate_props.as_ref()],
                    ),
                    subtree: roles::Projection::read([x, y], self.semantics),
                    hosts: [before, after],
                    initial_render: None,
                    mapped_return: None,
                    range_write: None,
                    configs: [original_props.as_ref(), candidate_props.as_ref()]
                        .map(obligation::Config::from_props),
                });
            }
            if !same_tag {
                return Ok(());
            }
            false
        } else {
            let Some(import) = imported(left, original_tag) else {
                return Ok(());
            };
            if imported(right, candidate_tag) != Some(import) {
                return Ok(());
            }
            true
        };
        let (Some(original_props), Some(candidate_props)) = (original_props, candidate_props)
        else {
            return Ok(());
        };
        if component {
            for (key, original) in &original_props {
                if !matches!(*key, "children" | "ref" | "key")
                    && let Some(candidate) = candidate_props.get(key)
                {
                    self.step(Step::Prop((*key).to_owned()), [original, candidate])?;
                }
            }
        }
        if let (Some(original_child), Some(candidate_child)) = (
            original_props.get("children"),
            candidate_props.get("children"),
        ) {
            self.step(Step::Children, [original_child, candidate_child])?;
        }
        Ok(())
    }
}

#[doc = "# Errors\nRejects malformed or over-budget emitted modules."]
pub fn host_changes(sources: [&str; 2]) -> Result<Vec<HostChange>, String> {
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(a, left), (b, right)]| {
            if dynamic(left) || dynamic(right) {
                return Ok(vec![]);
            }
            let mut changes = vec![];
            let mut fuel = 1_000_000;
            let after = roots(b, right);
            for (name, (original, x)) in roots(a, left) {
                let Some(&(candidate, y)) = after.get(name) else {
                    continue;
                };
                let start = changes.len();
                Walk {
                    name,
                    declarations: [range(original.span), range(candidate.span)],
                    texts: sources,
                    semantics: [left, right],
                    path: Vec::new(),
                    changes: &mut changes,
                }
                .visit([x, y])?;
                if let Some(change) = changes.get_mut(start)
                    && change.path.is_empty()
                    && let Some(list) = change.list_check()
                {
                    change.mapped_return = list.mapped_return([original, candidate], [left, right]);
                }
                if changes.len() > start
                    && let Some(a) = render::check(original, left)
                    && let Some(b) = render::check(candidate, right)
                {
                    let renders = Arc::new([a, b]);
                    for change in &mut changes[start..] {
                        if renders[0].contains(change.hosts[0].call)
                            && renders[1].contains(change.hosts[1].call)
                        {
                            change.initial_render = Some(Arc::clone(&renders));
                            change.range_write = range::compare(
                                change,
                                [original, candidate],
                                [x, y],
                                [left, right],
                                sources,
                                &mut fuel,
                            );
                        }
                    }
                }
            }
            Ok(changes)
        },
    )
}
