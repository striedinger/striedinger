mod helper;
mod model;
use super::{Bytes, Guard, Pending, ordinary, range};
use crate::frontend::emitted_jsx::{call, constant, read, stable};
use model::{Certificate, Loop, Model, Schedule};
pub use model::{RESOURCE_RULE, resource_proof};
use oxc_ast::ast::{
    AssignmentTarget, BindingPattern, ChainElement, Expression, Function, Statement,
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize)]
pub struct ResourceCheck<'a> {
    panel_pair: usize,
    sites: [&'a Evidence; 2],
    certificate: Certificate,
    schedules: Vec<Schedule>,
    first_difference: Option<usize>,
    first_incomplete: [Option<usize>; 2],
}

#[derive(Serialize)]
pub(super) struct Evidence {
    helper: helper::Helper,
    on_leave: Option<Bytes>,
    clear: Bytes,
    rejection: Bytes,
    on_reject: Option<Bytes>,
    #[serde(skip)]
    model: Model,
}

impl Pending {
    pub(in crate::frontend::choices::panels) fn resources(
        &self,
        panel_pair: usize,
    ) -> Option<ResourceCheck<'_>> {
        let sites = [
            self.sites[0].resource.as_ref()?,
            self.sites[1].resource.as_ref()?,
        ];
        let (certificate, schedules, first_difference) = model::explore(sites.map(|e| e.model));
        Some(ResourceCheck {
            panel_pair,
            sites,
            certificate,
            first_incomplete: [0, 1].map(|side| schedules.iter().position(|s| s.incomplete(side))),
            schedules,
            first_difference,
        })
    }
}

fn assignment<'a>(
    s: &Semantic<'_>,
    stmt: &'a Statement<'a>,
    op: &str,
) -> Option<(u32, &'a Expression<'a>)> {
    let Statement::ExpressionStatement(stmt) = stmt else {
        return None;
    };
    let Expression::AssignmentExpression(a) = stmt.expression.without_parentheses() else {
        return None;
    };
    let AssignmentTarget::StaticMemberExpression(m) = &a.left else {
        return None;
    };
    if a.operator.as_str() != op || m.property.name != "current" {
        return None;
    }
    Some((read(s.scoping(), &m.object)?, a.right.without_parentheses()))
}

fn current(s: &Semantic<'_>, e: &Expression<'_>) -> Option<u32> {
    let Expression::StaticMemberExpression(m) = e.without_parentheses() else {
        return None;
    };
    if m.optional || m.property.name != "current" {
        return None;
    }
    read(s.scoping(), &m.object)
}

struct Rejection {
    release: Option<Bytes>,
    clears: bool,
}

struct Slots<'a, 'b> {
    s: &'a Semantic<'b>,
    retained: u32,
    setter: u32,
    helper: u32,
}

impl Slots<'_, '_> {
    fn clear_state<'a>(&self, stmt: &'a Statement<'a>) -> Option<()> {
        let c = call(stmt)?;
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        (read(self.s.scoping(), &c.callee)? == self.setter
            && matches!(arg.as_expression()?, Expression::NullLiteral(_)))
        .then_some(())
    }

    fn release<'a>(&self, stmt: &'a Statement<'a>) -> Option<Bytes> {
        let c = call(stmt)?;
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        let Expression::ArrayExpression(list) = arg.as_expression()? else {
            return None;
        };
        let [item] = list.elements.as_slice() else {
            return None;
        };
        (read(self.s.scoping(), &c.callee)? == self.helper
            && current(self.s, item.as_expression()?)? == self.retained)
            .then_some(range(c.span))
    }

    fn disposal<'a>(&self, steps: &'a [Statement<'a>]) -> Option<(Option<Bytes>, Bytes)> {
        let (release, tail) = match steps {
            [invoke, clear, set] => (Some(self.release(invoke)?), [clear, set]),
            [clear, set] => (None, [clear, set]),
            _ => return None,
        };
        let [clear, set] = tail;
        let (ref_id, value) = assignment(self.s, clear, "=")?;
        if ref_id != self.retained || !matches!(value, Expression::NullLiteral(_)) {
            return None;
        }
        self.clear_state(set)?;
        Some((release, range(clear.span())))
    }

    fn cleanup<'a>(
        &self,
        body: &'a [Statement<'a>],
        guard: &Guard,
    ) -> Option<(Option<Bytes>, Bytes)> {
        let steps = body.iter().find_map(|stmt| {
            let c = call(stmt)?;
            let [arg, _] = c.arguments.as_slice() else {
                return None;
            };
            let Expression::FunctionExpression(setup) = arg.as_expression()? else {
                return None;
            };
            let [_, Statement::ReturnStatement(ret)] = setup.body.as_ref()?.statements.as_slice()
            else {
                return None;
            };
            let Expression::FunctionExpression(close) =
                ret.argument.as_ref()?.without_parentheses()
            else {
                return None;
            };
            let [Statement::ExpressionStatement(first), tail @ ..] =
                close.body.as_ref()?.statements.as_slice()
            else {
                return None;
            };
            (range(first.expression.without_parentheses().span()) == guard.cleanup).then_some(tail)
        })?;
        if let [Statement::ExpressionStatement(stmt), rest @ ..] = steps
            && let Expression::ChainExpression(chain) = &stmt.expression
            && let ChainElement::CallExpression(c) = &chain.expression
            && let Expression::StaticMemberExpression(m) = &c.callee
            && m.optional
            && m.property.name == "abort"
            && !c.optional
            && c.arguments.is_empty()
            && current(self.s, &m.object)? != self.retained
        {
            return self.disposal(rest);
        }
        self.disposal(steps)
    }

    fn rejection<'a>(
        &self,
        body: &'a [Statement<'a>],
        steps: &'a [Statement<'a>],
    ) -> Option<Rejection> {
        let Some(first) = steps.first() else {
            return Some(Rejection {
                release: None,
                clears: false,
            });
        };
        if let [_, tail @ ..] = steps
            && !tail.is_empty()
        {
            let [message, Statement::IfStatement(i)] = tail else {
                return None;
            };
            let BindingPattern::BindingIdentifier(id) = &constant(message)?.id else {
                return None;
            };
            if i.alternate.is_some()
                || read(self.s.scoping(), &i.test)? != stable(self.s.scoping(), id)?
            {
                return None;
            }
            let setter = read(self.s.scoping(), &call(&i.consequent)?.callee)?;
            if setter == self.setter
                || !body
                    .iter()
                    .filter_map(|stmt| super::state(self.s, stmt))
                    .any(|cell| cell.setter == setter)
            {
                return None;
            }
        }
        if self.clear_state(first).is_some() {
            return Some(Rejection {
                release: None,
                clears: false,
            });
        }
        let c = call(first)?;
        if !c.arguments.is_empty() {
            return None;
        }
        let target = read(self.s.scoping(), &c.callee)?;
        let local = body.iter().find_map(|stmt| {
            let Statement::FunctionDeclaration(f) = stmt else {
                return None;
            };
            (ordinary(f) && stable(self.s.scoping(), f.id.as_ref()?)? == target).then_some(f)
        })?;
        Some(Rejection {
            release: self.disposal(&local.body.as_ref()?.statements)?.0,
            clears: true,
        })
    }
}

fn ticket<'a>(
    s: &Semantic<'_>,
    body: &'a [Statement<'a>],
    prefix: &'a [Statement<'a>],
    test: &Expression<'_>,
    catch: &'a [Statement<'a>],
) -> Option<()> {
    let [.., inc, snapshot] = prefix else {
        return None;
    };
    let (key, one) = assignment(s, inc, "+=")?;
    if !matches!(one,Expression::NumericLiteral(n) if n.value.to_bits()==1.0f64.to_bits()) {
        return None;
    }
    let scope = s.scoping();
    body.iter().filter_map(constant).find_map(|decl| {
        let BindingPattern::BindingIdentifier(id) = &decl.id else {
            return None;
        };
        let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        (stable(scope, id)? == key
            && !c.optional
            && super::imported(s, &c.callee)? == ("react", "useRef")
            && scope.get_resolved_references(id.symbol_id.get()?).count() == 4
            && matches!(arg.as_expression()?,Expression::NumericLiteral(n) if n.value==0.))
        .then_some(())
    })?;
    let local = constant(snapshot)?;
    let BindingPattern::BindingIdentifier(id) = &local.id else {
        return None;
    };
    let saved = stable(scope, id)?;
    if current(s, local.init.as_ref()?)? != key {
        return None;
    }
    let Expression::LogicalExpression(or) = test.without_parentheses() else {
        return None;
    };
    let [Statement::IfStatement(exit), ..] = catch else {
        return None;
    };
    if exit.alternate.is_some()
        || !matches!(&exit.consequent,Statement::ReturnStatement(ret) if ret.argument.is_none())
    {
        return None;
    }
    for expr in [&or.right, &exit.test] {
        let Expression::BinaryExpression(e) = expr.without_parentheses() else {
            return None;
        };
        if read(scope, &e.left)? != saved
            || current(s, &e.right)? != key
            || !matches!(e.operator.as_str(), "!==" | "===")
        {
            return None;
        }
    }
    Some(())
}

fn uses<'a>(s: &Semantic<'_>, first: &'a Statement<'a>, tail: &'a [Statement<'a>]) -> Option<()> {
    let BindingPattern::BindingIdentifier(id) = &constant(first)?.id else {
        return None;
    };
    let scope = s.scoping();
    let mut expected = 3;
    if !tail.is_empty() {
        let (Statement::ExpressionStatement(last), prefix) = tail.split_last()? else {
            return None;
        };
        let Expression::AwaitExpression(wait) = last.expression.without_parentheses() else {
            return None;
        };
        if !matches!(wait.argument.without_parentheses(), Expression::CallExpression(c) if !c.optional)
        {
            return None;
        }
        if !prefix.is_empty() {
            let [begin] = prefix else { return None };
            let start = call(begin)?;
            let Expression::StaticMemberExpression(method) = &start.callee else {
                return None;
            };
            let [arg] = start.arguments.as_slice() else {
                return None;
            };
            if method.optional
                || method.property.name != "start"
                || read(scope, arg.as_expression()?)? != stable(scope, id)?
            {
                return None;
            }
            expected += 1;
        }
    }
    (scope.get_resolved_references(id.symbol_id.get()?).count() == expected).then_some(())
}

pub(super) fn extract<'a>(
    s: &Semantic<'_>,
    body: &'a [Statement<'a>],
    f: &'a Function<'a>,
    guard: &Guard,
    setter: u32,
    text: &str,
) -> Option<Evidence> {
    let (Statement::TryStatement(t), prefix) = f.body.as_ref()?.statements.split_last()? else {
        return None;
    };
    let [first, Statement::IfStatement(branch), store, _, tail @ ..] = t.block.body.as_slice()
    else {
        return None;
    };
    uses(s, first, tail)?;
    let Statement::BlockStatement(block) = &branch.consequent else {
        return None;
    };
    let helper = read(s.scoping(), &call(block.body.first()?)?.callee)?;
    let retained = assignment(s, store, "=")?.0;
    let slots = Slots {
        s,
        retained,
        setter,
        helper,
    };
    let (on_leave, clear) = slots.cleanup(body, guard)?;
    let catch = &t.handler.as_ref()?.body;
    let mut steps = catch.body.as_slice();
    if guard.extra.is_some() {
        ticket(s, body, prefix, &branch.test, steps)?;
        steps = &steps[1..];
        slots.clear_state(steps.first()?)?;
    }
    let rejected = slots.rejection(body, steps)?;
    let on_reject = rejected.release;
    let mut references = 2
        + usize::from(on_leave.is_some())
        + usize::from(rejected.clears)
        + usize::from(on_reject.is_some());
    if guard.extra.is_some() {
        let [.., invoke, reset, _, _] = prefix else {
            return None;
        };
        slots.release(invoke)?;
        let (key, value) = assignment(s, reset, "=")?;
        if key != retained || !matches!(value, Expression::NullLiteral(_)) {
            return None;
        }
        references += 2;
    }
    body.iter().filter_map(constant).find_map(|decl| {
        let BindingPattern::BindingIdentifier(id) = &decl.id else {
            return None;
        };
        let scope = s.scoping();
        (stable(scope, id)? == retained
            && scope.get_resolved_references(id.symbol_id.get()?).count() == references)
            .then_some(())
    })?;
    let helper = helper::extract(text, &guard.export)?;
    let model = Model {
        setup: guard.setup_value,
        cleanup: guard.cleanup_value,
        branch_on: guard.branch_on,
        ticket_equal: guard.extra.as_ref().map(|p| p.branch_on_equal),
        release_on_leave: on_leave.is_some(),
        release_on_reject: on_reject.is_some(),
        traversal: helper.mode,
    };
    Some(Evidence {
        helper,
        on_leave,
        clear,
        rejection: range(catch.span),
        on_reject,
        model,
    })
}
