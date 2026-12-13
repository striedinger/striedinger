mod readiness;
mod task;
use super::{
    BATCH_PROVIDER, BatchEntry, BindingPattern, Expression, Function, ProjectFile, Semantic,
    Sequence, Statement, dynamic, exported, imported, parse_bounded, project, range, read, stable,
};
use crate::frontend::emitted_jsx::{binding, call, constant, fields, state};
use oxc_ast::ast::Program;
use oxc_span::{GetSpan, SourceType};
use serde::Serialize;
use std::collections::BTreeMap;

type Bytes = [u32; 2];
type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

#[derive(Serialize)]
struct Site {
    registration: Bytes,
    guard: Bytes,
    dependencies: Bytes,
    document_read: Bytes,
    controller: Bytes,
    launch: Bytes,
    reader_call: Bytes,
    cleanup: Bytes,
    page_request: Bytes,
    progress: Option<Progress>,
    document_hook: readiness::Mount,
}

#[derive(Serialize)]
struct Progress {
    state: Bytes,
    update: Bytes,
}

#[derive(PartialEq, Eq, Serialize, PartialOrd, Ord)]
struct Identity {
    batch_index: usize,
    component: String,
    effect: String,
    requires_enabled: bool,
    checks_cache: bool,
}

#[derive(Serialize)]
pub struct BatchEffect {
    #[serde(flatten)]
    id: Identity,
    sites: [Site; 2],
}

fn global(s: &Semantic<'_>, e: &Expression<'_>, name: &str) -> bool {
    matches!(e,Expression::Identifier(id) if id.name==name && id.reference_id.get().is_some_and(|r|s.scoping().get_reference(r).symbol_id().is_none()))
}

fn plain(f: &Function<'_>, arity: usize) -> bool {
    !f.r#async
        && !f.generator
        && f.params.rest.is_none()
        && f.params.items.len() == arity
        && f.params.items.iter().all(|p| p.initializer.is_none())
        && f.body.as_ref().is_some_and(|b| b.directives.is_empty())
}

struct Guard {
    document: u32,
    enabled: Option<u32>,
    cached: Option<u32>,
    span: Bytes,
}

fn negative(s: &Semantic<'_>, e: &Expression<'_>) -> Option<u32> {
    let Expression::UnaryExpression(n) = e else {
        return None;
    };
    if n.operator.as_str() != "!" {
        return None;
    }
    read(s.scoping(), &n.argument)
}

fn guard(s: &Semantic<'_>, stmt: &Statement<'_>) -> Option<Guard> {
    let Statement::IfStatement(i) = stmt else {
        return None;
    };
    let Statement::ReturnStatement(ret) = &i.consequent else {
        return None;
    };
    if i.alternate.is_some() || !global(s, ret.argument.as_ref()?, "undefined") {
        return None;
    }
    let mut gate = Guard {
        document: 0,
        enabled: None,
        cached: None,
        span: range(i.test.span()),
    };
    let mut test = &i.test;
    let mut same = None;
    if let Expression::LogicalExpression(l) = test {
        if l.operator.as_str() != "||" {
            return None;
        }
        let Expression::BinaryExpression(eq) = &l.right else {
            return None;
        };
        if eq.operator.as_str() != "===" {
            return None;
        }
        gate.cached = Some(task::member(s, &eq.left, "current")?);
        same = Some(read(s.scoping(), &eq.right)?);
        test = &l.left;
        if let Expression::LogicalExpression(or) = test {
            if or.operator.as_str() != "||" {
                return None;
            }
            gate.enabled = Some(negative(s, &or.right)?);
            test = &or.left;
        }
    }
    gate.document = negative(s, test)?;
    if same.is_some_and(|id| id != gate.document) {
        return None;
    }
    Some(gate)
}

fn prior_hook<'a>(
    s: &Semantic<'_>,
    prior: &'a [Statement<'a>],
    key: u32,
) -> Option<&'a Expression<'a>> {
    prior.iter().find_map(|stmt| {
        let d = constant(stmt)?;
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        (stable(s.scoping(), id)? == key).then_some(d.init.as_ref()?)
    })
}

fn dependencies(
    s: &Semantic<'_>,
    prior: &[Statement<'_>],
    gate: &Guard,
    expr: &Expression<'_>,
) -> Option<Bytes> {
    let Expression::ArrayExpression(a) = expr else {
        return None;
    };
    let mut reads = Vec::new();
    for e in &a.elements {
        reads.push(read(s.scoping(), e.as_expression()?)?);
    }
    if !reads.contains(&gate.document) {
        return None;
    }
    if let Some(key) = gate.enabled
        && (!reads.contains(&key)
            || !prior.iter().filter_map(|stmt| state(s, stmt)).any(|v| {
                v.key == key && matches!(v.initial,Expression::BooleanLiteral(b) if !b.value)
            }))
    {
        return None;
    }
    if let Some(key) = gate.cached {
        let Expression::CallExpression(c) = prior_hook(s, prior, key)? else {
            return None;
        };
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        if c.optional
            || imported(s, &c.callee)? != ("react", "useRef")
            || !global(s, arg.as_expression()?, "undefined")
        {
            return None;
        }
    }
    Some(range(a.span))
}

struct Context<'a, 'b> {
    path: &'b str,
    files: &'b Files<'b>,
    entries: &'b [BatchEntry],
    side: usize,
    sem: &'a Semantic<'a>,
}

impl Context<'_, '_> {
    fn resolve(&self, expr: &Expression<'_>) -> Option<(String, String)> {
        let (request, name) = imported(self.sem, expr)?;
        let path =
            project::resolve(self.files, &BTreeMap::new(), self.path, request, false).ok()?;
        (path != self.path && name.len() <= 256).then(|| (path, name.to_owned()))
    }

    fn document(&self, prior: &[Statement<'_>], key: u32) -> Option<(Bytes, readiness::Mount)> {
        prior.iter().find_map(|stmt| {
            let d = constant(stmt)?;
            if stable(self.sem.scoping(), binding(&d.id, "document")?)? != key {
                return None;
            }
            let Expression::CallExpression(c) = d.init.as_ref()? else {
                return None;
            };
            if c.optional {
                return None;
            }
            let (path, name) = self.resolve(&c.callee)?;
            let text = self.files.get(&path)?.text?;
            Some((range(c.span), readiness::mount(&path, text, &name)?))
        })
    }

    fn target(&self, callee: &Expression<'_>, updates: bool) -> Option<(usize, Bytes)> {
        let (path, name) = self.resolve(callee)?;
        let (index, e) = self
            .entries
            .iter()
            .enumerate()
            .find(|(_, e)| e.path == path && e.export == name)?;
        let input = &e.input;
        if input.sequence != Sequence::Pages
            || input.source_parameter != 0
            || input.arity != 2 + usize::from(updates)
            || input.signal_parameter != Some(input.arity - 1)
            || input.callback_parameter != updates.then_some(1)
            || (self.side == 1 && self.files.get(&e.provider)?.text? != BATCH_PROVIDER)
            || crate::sha256(self.files.get(&path)?.text?.as_bytes()) != e.hashes[self.side]
        {
            return None;
        }
        Some((index, e.prefixes[self.side].page_request?))
    }

    fn site(
        &self,
        component: &str,
        prior: &[Statement<'_>],
        stmt: &Statement<'_>,
    ) -> Option<(Identity, Site)> {
        let s = self.sem;
        let c = call(stmt)?;
        if imported(s, &c.callee)? != ("react", "useEffect") {
            return None;
        }
        let [handler, deps] = c.arguments.as_slice() else {
            return None;
        };
        let Expression::FunctionExpression(f) = handler.as_expression()? else {
            return None;
        };
        let effect = f.id.as_ref()?.name.as_str();
        if !plain(f, 0) || effect.len() > 256 {
            return None;
        }
        let [
            test,
            init,
            Statement::FunctionDeclaration(worker),
            start,
            end,
        ] = f.body.as_ref()?.statements.as_slice()
        else {
            return None;
        };
        let gate = guard(s, test)?;
        let dependencies = dependencies(s, prior, &gate, deps.as_expression()?)?;
        let local = constant(init)?;
        let BindingPattern::BindingIdentifier(id) = &local.id else {
            return None;
        };
        let controller = stable(s.scoping(), id)?;
        let Expression::NewExpression(new) = local.init.as_ref()? else {
            return None;
        };
        if !global(s, &new.callee, "AbortController") || !new.arguments.is_empty() {
            return None;
        }
        let cleanup = task::cleanup(s, end, controller)?;
        let key = stable(s.scoping(), worker.id.as_ref()?)?;
        let launch = task::launch(s, start, key, gate.document)?;
        let (invoke, param) = task::invocation(s, worker, controller)?;
        let updates = invoke.arguments.len() == 3;
        let (batch_index, page_request) = self.target(&invoke.callee, updates)?;
        let progress = if updates {
            let (setter, update) = task::progress(s, invoke.arguments[1].as_expression()?, param)?;
            let (_, _, state) = prior
                .iter()
                .filter_map(|stmt| readiness::empty_state(s, stmt))
                .find(|(_, set, _)| *set == setter)?;
            Some(Progress { state, update })
        } else {
            None
        };
        let (document_read, document_hook) = self.document(prior, gate.document)?;
        Some((
            Identity {
                component: component.into(),
                effect: effect.into(),
                batch_index,
                requires_enabled: gate.enabled.is_some(),
                checks_cache: gate.cached.is_some(),
            },
            Site {
                registration: range(c.span),
                guard: gate.span,
                dependencies,
                document_read,
                controller: range(new.span),
                launch,
                reader_call: range(invoke.span),
                cleanup,
                page_request,
                progress,
                document_hook,
            },
        ))
    }

    fn collect(&self, program: &Program<'_>) -> Result<BTreeMap<Identity, Site>, String> {
        let mut map = BTreeMap::new();
        if dynamic(self.sem) {
            return Ok(map);
        }
        let mut budget = 32;
        for f in exported(program) {
            let Some(id) = &f.id else { continue };
            if f.r#async || id.name.len() > 256 || stable(self.sem.scoping(), id).is_none() {
                continue;
            }
            let Some(body) = &f.body else { continue };
            for (i, stmt) in body.statements.iter().enumerate() {
                if !matches!(stmt, Statement::ExpressionStatement(_)) {
                    continue;
                }
                if budget == 0 {
                    return Err("effect statement budget exceeded".into());
                }
                budget -= 1;
                if let Some((key, site)) = self.site(id.name.as_str(), &body.statements[..i], stmt)
                    && map.insert(key, site).is_some()
                {
                    return Err("ambiguous effect pair".into());
                }
            }
        }
        Ok(map)
    }
}

#[doc = "# Errors\nRejects missing, invalid, ambiguous or over-budget effect callers."]
pub fn batch_effects(
    path: &str,
    files: [&Files<'_>; 2],
    entries: &[BatchEntry],
) -> Result<Vec<BatchEffect>, String> {
    let source = |i: usize| {
        files[i]
            .get(path)
            .and_then(|f| f.text)
            .ok_or("missing effect caller")
    };
    parse_bounded(
        [source(0)?, source(1)?],
        SourceType::mjs(),
        false,
        8192,
        true,
        |modules| {
            let [left, right] = [0, 1].map(|side| {
                let (program, sem) = modules[side];
                Context {
                    path,
                    files: files[side],
                    entries,
                    side,
                    sem,
                }
                .collect(program)
            });
            let mut targets = right?;
            Ok(left?
                .into_iter()
                .filter_map(|(id, a)| {
                    let b = targets.remove(&id)?;
                    if a.document_hook.path != b.document_hook.path
                        || a.document_hook.export != b.document_hook.export
                    {
                        return None;
                    }
                    Some(BatchEffect { id, sites: [a, b] })
                })
                .collect())
        },
    )
}
