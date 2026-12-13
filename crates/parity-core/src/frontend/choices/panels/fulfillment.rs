mod resources;
use super::super::{Bytes, Expr};
use super::{Files, Panel, Schedule};
use crate::frontend::{
    continuations::range,
    emitted_jsx::{call, constant, exported, imported, inspect, read, retain, stable, state},
    project,
};
use oxc_ast::ast::{AssignmentTarget, BindingPattern, Expression, Function, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
pub use resources::{RESOURCE_RULE, ResourceCheck, resource_proof};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub(super) struct Pending {
    sites: [Site; 2],
    outcomes: Vec<Outcome>,
}

#[derive(Serialize)]
struct Site {
    #[serde(skip)]
    resource: Option<resources::Evidence>,
    action: String,
    declaration: Bytes,
    request: Bytes,
    guard: Option<Guard>,
    retain: Bytes,
    commit: Bytes,
}

#[derive(Serialize)]
struct Guard {
    cell: Bytes,
    setup: Bytes,
    cleanup: Bytes,
    setup_value: bool,
    cleanup_value: bool,
    test: Bytes,
    branch_on: bool,
    extra: Option<Predicate>,
    release_call: Bytes,
    path: String,
    export: String,
    sha256: String,
}

#[derive(Serialize)]
struct Predicate {
    test: Bytes,
    branch_on_equal: bool,
}

#[derive(Serialize)]
struct Outcome {
    schedule: usize,
    equal: Option<bool>,
    early_return: [bool; 2],
}

fn write(s: &Semantic<'_>, stmt: &Statement<'_>, key: u32) -> Option<(Bytes, bool)> {
    let Statement::ExpressionStatement(stmt) = stmt else {
        return None;
    };
    let Expression::AssignmentExpression(e) = stmt.expression.without_parentheses() else {
        return None;
    };
    let AssignmentTarget::StaticMemberExpression(m) = &e.left else {
        return None;
    };
    let Expression::BooleanLiteral(value) = e.right.without_parentheses() else {
        return None;
    };
    (e.operator.as_str() == "="
        && m.property.name == "current"
        && read(s.scoping(), &m.object)? == key)
        .then_some((range(e.span), value.value))
}

fn ordinary(f: &Function<'_>) -> bool {
    !f.r#async && !f.generator && f.params.items.is_empty() && f.params.rest.is_none()
}

fn effect(s: &Semantic<'_>, stmt: &Statement<'_>, key: u32) -> Option<[(Bytes, bool); 2]> {
    let c = call(stmt)?;
    let [callback, deps] = c.arguments.as_slice() else {
        return None;
    };
    let Expression::ArrayExpression(list) = deps.as_expression()? else {
        return None;
    };
    let Expression::FunctionExpression(setup) = callback.as_expression()? else {
        return None;
    };
    let [set, Statement::ReturnStatement(ret)] = setup.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    let Expression::FunctionExpression(cleanup) = ret.argument.as_ref()?.without_parentheses()
    else {
        return None;
    };
    if !list.elements.is_empty()
        || imported(s, &c.callee)? != ("react", "useEffect")
        || !ordinary(setup)
        || !ordinary(cleanup)
    {
        return None;
    }
    Some([
        write(s, set, key)?,
        write(s, cleanup.body.as_ref()?.statements.first()?, key)?,
    ])
}

fn cell(s: &Semantic<'_>, stmt: &Statement<'_>, key: u32) -> Option<Bytes> {
    let decl = constant(stmt)?;
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses() else {
        return None;
    };
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    let scope = s.scoping();
    (!c.optional
        && stable(scope, id)? == key
        && scope.get_resolved_references(id.symbol_id.get()?).count() == 3
        && imported(s, &c.callee)? == ("react", "useRef")
        && matches!(arg.as_expression()?, Expression::BooleanLiteral(_)))
    .then_some(range(c.span))
}

fn condition(s: &Semantic<'_>, expr: Expr<'_>) -> Option<(u32, bool, Option<Predicate>)> {
    let (flag, extra) = match expr.without_parentheses() {
        Expression::LogicalExpression(e) if e.operator.as_str() == "||" => {
            let Expression::BinaryExpression(test) = e.right.without_parentheses() else {
                return None;
            };
            let Expression::StaticMemberExpression(m) = test.right.without_parentheses() else {
                return None;
            };
            if !matches!(test.operator.as_str(), "!==" | "===")
                || m.optional
                || m.property.name != "current"
            {
                return None;
            }
            read(s.scoping(), &test.left)?;
            read(s.scoping(), &m.object)?;
            (
                e.left.without_parentheses(),
                Some(Predicate {
                    test: range(test.span),
                    branch_on_equal: test.operator.as_str() == "===",
                }),
            )
        }
        e => (e, None),
    };
    let (obj, branch_on) = match flag {
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
            (u.argument.without_parentheses(), false)
        }
        e => (e, true),
    };
    let Expression::StaticMemberExpression(m) = obj else {
        return None;
    };
    if m.optional || m.property.name != "current" {
        return None;
    }
    Some((read(s.scoping(), &m.object)?, branch_on, extra))
}

struct Context<'a, 'b> {
    files: &'b Files<'a>,
    path: &'b str,
}

impl Context<'_, '_> {
    fn guard(
        &self,
        s: &Semantic<'_>,
        body: &[Statement<'_>],
        stmt: &Statement<'_>,
        value: u32,
    ) -> Option<Guard> {
        let Statement::IfStatement(i) = stmt else {
            return None;
        };
        if i.alternate.is_some() {
            return None;
        }
        let (key, branch_on, extra) = condition(s, &i.test)?;
        let cell = body.iter().find_map(|stmt| cell(s, stmt, key))?;
        let [(setup, setup_value), (cleanup, cleanup_value)] =
            body.iter().find_map(|stmt| effect(s, stmt, key))?;
        let Statement::BlockStatement(block) = &i.consequent else {
            return None;
        };
        let [invoke, Statement::ReturnStatement(ret)] = block.body.as_slice() else {
            return None;
        };
        let release = call(invoke)?;
        let [arg] = release.arguments.as_slice() else {
            return None;
        };
        let Expression::ArrayExpression(items) = arg.as_expression()? else {
            return None;
        };
        let [item] = items.elements.as_slice() else {
            return None;
        };
        let (spec, export) = imported(s, &release.callee)?;
        if read(s.scoping(), item.as_expression()?)? != value
            || ret.argument.is_some()
            || export.len() > 256
        {
            return None;
        }
        let path = project::resolve(self.files, &BTreeMap::new(), self.path, spec, false).ok()?;
        let sha256 = crate::sha256(self.files.get(&path)?.text?.as_bytes());
        Some(Guard {
            cell,
            setup,
            cleanup,
            setup_value,
            cleanup_value,
            test: range(i.test.span()),
            branch_on,
            extra,
            release_call: range(release.span),
            path,
            export: export.into(),
            sha256,
        })
    }

    fn action<'a>(
        &self,
        s: &Semantic<'_>,
        body: &'a [Statement<'a>],
        stmt: &'a Statement<'a>,
    ) -> Option<Site> {
        let Statement::FunctionDeclaration(f) = stmt else {
            return None;
        };
        let id = f.id.as_ref()?;
        let scope = s.scoping();
        stable(scope, id)?;
        if !f.r#async || f.generator || id.name.len() > 256 {
            return None;
        }
        let steps = f.body.as_ref()?.statements.as_slice();
        let steps = match steps.last()? {
            Statement::TryStatement(t) if t.finalizer.is_none() => t.block.body.as_slice(),
            _ => steps,
        };
        let (first, mut rest) = steps.split_first()?;
        let decl = constant(first)?;
        let BindingPattern::BindingIdentifier(binding) = &decl.id else {
            return None;
        };
        let value = stable(scope, binding)?;
        let Expression::AwaitExpression(wait) = decl.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let Expression::CallExpression(request) = wait.argument.without_parentheses() else {
            return None;
        };
        if request.optional {
            return None;
        }
        let guard = if let [stmt @ Statement::IfStatement(_), tail @ ..] = rest {
            rest = tail;
            Some(self.guard(s, body, stmt, value)?)
        } else {
            None
        };
        let [store, commit, ..] = rest else {
            return None;
        };
        let retain = retain(s, body, store, value)?;
        let commit = call(commit)?;
        let [arg] = commit.arguments.as_slice() else {
            return None;
        };
        let setter = read(scope, &commit.callee)?;
        if read(scope, arg.as_expression()?)? != value
            || !body
                .iter()
                .filter_map(|stmt| state(s, stmt))
                .any(|c| c.setter == setter && matches!(c.initial, Expression::NullLiteral(_)))
        {
            return None;
        }
        let resource = guard.as_ref().and_then(|g| {
            resources::extract(s, body, f, g, setter, self.files.get(&g.path)?.text?)
        });
        Some(Site {
            resource,
            action: id.name.to_string(),
            declaration: range(f.span),
            request: range(request.span),
            guard,
            retain,
            commit: range(commit.span),
        })
    }

    fn extract(&self, text: &str, export: &str) -> Option<Site> {
        if !text.contains("await") || !text.contains("useRef") {
            return None;
        }
        inspect(text, |p, s| {
            let f = exported(p).find(|f| f.id.as_ref().is_some_and(|id| id.name == export))?;
            stable(s.scoping(), f.id.as_ref()?)?;
            if f.r#async {
                return None;
            }
            let body = f.body.as_ref()?.statements.as_slice();
            let mut actions = body.iter().filter_map(|stmt| self.action(s, body, stmt));
            let site = actions.next()?;
            actions.next().is_none().then_some(site)
        })
        .ok()?
    }
}

pub(super) fn compare(
    files: &[Files<'_>; 2],
    texts: [&str; 2],
    panel: &Panel,
    schedules: &[Schedule],
) -> Option<Pending> {
    let site = |i: usize| {
        Context {
            files: &files[i],
            path: &panel.path,
        }
        .extract(texts[i], &panel.export)
    };
    let sites = [site(0)?, site(1)?];
    if sites[0].action != sites[1].action || sites.iter().all(|s| s.guard.is_none()) {
        return None;
    }
    let secondary = sites
        .iter()
        .any(|s| s.guard.as_ref().is_some_and(|g| g.extra.is_some()));
    let mut outcomes = vec![];
    for (schedule, trace) in schedules.iter().enumerate() {
        for &equal in if secondary {
            &[Some(false), Some(true)][..]
        } else {
            &[None][..]
        } {
            let early_return = sites.each_ref().map(|s| {
                s.guard.as_ref().is_some_and(|g| {
                    let flag = if trace.cleanup_after.is_some() {
                        g.cleanup_value
                    } else {
                        g.setup_value
                    };
                    flag == g.branch_on
                        || g.extra
                            .as_ref()
                            .is_some_and(|p| Some(p.branch_on_equal) == equal)
                })
            });
            outcomes.push(Outcome {
                schedule,
                equal,
                early_return,
            });
        }
    }
    Some(Pending { sites, outcomes })
}

impl Pending {
    pub(super) fn handler(&self, index: usize) -> super::certificate::Handler {
        use super::certificate::Handler;
        self.sites[index]
            .guard
            .as_ref()
            .map_or(Handler::Retain, |g| Handler::Guarded {
                setup: g.setup_value,
                cleanup: g.cleanup_value,
                branch_on: g.branch_on,
                extra: g.extra.as_ref().map(|p| p.branch_on_equal),
            })
    }
}
