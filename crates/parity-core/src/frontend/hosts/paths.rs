mod handler;
mod view;

use super::{Bytes, Expr, HostChange, range};
use crate::frontend::{
    emitted_jsx::{
        binding, children, constant, element, exported, fields, imported, inspect, read, stable,
    },
    project::{self, ProjectFile},
};
use oxc_ast::ast::{BindingPattern, CallExpression, Expression, Function, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::BTreeMap;

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

#[derive(Serialize)]
pub struct FramePaths {
    examined: usize,
    skipped: usize,
    truncated: bool,
    paths: Vec<FramePath>,
}

#[derive(Serialize)]
struct FramePath {
    parent: Module,
    view: view::Gate,
    handler: handler::Action,
    button: Button,
    hook: Hook,
    projections: [Projection; 4],
}

#[derive(Serialize)]
struct Module {
    path: String,
    sha256: String,
    export: String,
    declaration: Bytes,
}

#[derive(Serialize)]
struct Button {
    module: Module,
    parameter: Bytes,
    host: Bytes,
    forwarded: Bytes,
}

#[derive(Serialize)]
struct Hook {
    module: Module,
    state: Bytes,
    field: String,
    initial: String,
    method: String,
    action: Bytes,
    commit: Bytes,
    next: String,
    returned: Bytes,
}

#[derive(Serialize)]
struct Projection {
    stream: bool,
    state: String,
    trigger: bool,
    child: bool,
}

struct Request {
    path: String,
    export: String,
}

struct Context<'a, 'b> {
    files: &'b [Files<'a>; 2],
    path: &'b str,
    child: &'b str,
    export: &'b str,
    prop: &'b str,
}

impl Context<'_, '_> {
    fn target(&self, s: &Semantic<'_>, expr: Expr<'_>) -> Option<Request> {
        let (specifier, export) = imported(s, expr)?;
        let resolve = |i: usize| {
            project::resolve(
                &self.files[i],
                &BTreeMap::new(),
                self.path,
                specifier,
                false,
            )
            .ok()
        };
        let path = resolve(0)?;
        (path != self.path && path == resolve(1)? && export.len() <= 256).then(|| Request {
            path,
            export: export.into(),
        })
    }

    fn same(&self, path: &str) -> Option<&str> {
        let text = self.files[0].get(path)?.text?;
        (text == self.files[1].get(path)?.text?).then_some(text)
    }

    fn provider<T: Send>(
        &self,
        req: &Request,
        check: impl for<'a> FnOnce(Module, &'a Semantic<'a>, &'a Function<'a>) -> Option<T> + Send,
    ) -> Option<T> {
        let text = self.same(&req.path)?;
        inspect(text, |p, s| {
            let f = exported(p).find(|f| {
                f.id.as_ref()
                    .is_some_and(|id| id.name == req.export.as_str())
            })?;
            let module = module(&req.path, text, s, f)?;
            check(module, s, f)
        })
        .ok()?
    }

    fn link(&self, text: &str, edge: view::Edge) -> Option<FramePath> {
        if edge.hook.path == edge.trigger.path
            || [edge.hook.path.as_str(), edge.trigger.path.as_str()].contains(&self.child)
        {
            return None;
        }
        let button = self.provider(&edge.trigger, button)?;
        let hook = self.provider(&edge.hook, |module, s, f| {
            handler::hook(module, s, f, &edge)
        })?;
        let project = |stream: bool, state: &str| {
            let active = state != edge.idle;
            Projection {
                stream,
                state: state.into(),
                trigger: !active,
                child: active && stream,
            }
        };
        let projections = [
            project(false, &hook.initial),
            project(true, &hook.initial),
            project(false, &hook.next),
            project(true, &hook.next),
        ];
        Some(FramePath {
            parent: Module {
                path: self.path.into(),
                sha256: crate::sha256(text.as_bytes()),
                export: edge.export,
                declaration: edge.declaration,
            },
            view: edge.gate,
            handler: edge.handler,
            button,
            hook,
            projections,
        })
    }
}

fn module(path: &str, text: &str, s: &Semantic<'_>, f: &Function<'_>) -> Option<Module> {
    let id = f.id.as_ref()?;
    stable(s.scoping(), id)?;
    (!f.r#async).then(|| Module {
        path: path.into(),
        sha256: crate::sha256(text.as_bytes()),
        export: id.name.to_string(),
        declaration: range(f.span),
    })
}

fn button<'a>(module: Module, s: &'a Semantic<'a>, f: &'a Function<'a>) -> Option<Button> {
    let [prop] = f.params.items.as_slice() else {
        return None;
    };
    let parameter = binding(&prop.pattern, "onClick")?;
    let key = stable(s.scoping(), parameter)?;
    let mut matches = vec![];
    children(f, s, |e| {
        if let Some((Expression::StringLiteral(tag), props)) = element(s, e)
            && tag.value == "button"
            && let Some(forwarded) = props.get("onClick")
            && read(s.scoping(), forwarded) == Some(key)
        {
            matches.push((range(e.span()), range(forwarded.span())));
        }
    })?;
    let [(host, forwarded)] = matches.as_slice() else {
        return None;
    };
    Some(Button {
        module,
        parameter: range(parameter.span),
        host: *host,
        forwarded: *forwarded,
    })
}

struct Cell<'a> {
    key: u32,
    setter: u32,
    site: Bytes,
    initial: Expr<'a>,
}

fn state<'a>(s: &'a Semantic<'a>, stmt: &'a Statement<'a>) -> Option<Cell<'a>> {
    let decl = constant(stmt)?;
    let BindingPattern::ArrayPattern(pair) = &decl.id else {
        return None;
    };
    let [
        Some(BindingPattern::BindingIdentifier(key)),
        Some(BindingPattern::BindingIdentifier(setter)),
    ] = pair.elements.as_slice()
    else {
        return None;
    };
    let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses() else {
        return None;
    };
    let [initial] = c.arguments.as_slice() else {
        return None;
    };
    if pair.rest.is_some() || c.optional || imported(s, &c.callee)? != ("react", "useState") {
        return None;
    }
    Some(Cell {
        key: stable(s.scoping(), key)?,
        setter: stable(s.scoping(), setter)?,
        site: range(c.span),
        initial: initial.as_expression()?.without_parentheses(),
    })
}

fn call<'a>(stmt: &'a Statement<'a>) -> Option<&'a CallExpression<'a>> {
    let Statement::ExpressionStatement(e) = stmt else {
        return None;
    };
    let Expression::CallExpression(c) = e.expression.without_parentheses() else {
        return None;
    };
    (!c.optional).then_some(c)
}

impl HostChange {
    #[must_use]
    pub fn frame_paths(&self, child: &str, files: &[Files<'_>; 2]) -> Option<FramePaths> {
        let write = self.range_write.as_ref()?;
        let prop = write.replay.as_ref()?.stream_key()?;
        for (side, digest) in files.iter().zip(&write.source_hashes) {
            if crate::sha256(side.get(child)?.text?.as_bytes()) != *digest {
                return None;
            }
        }
        let mut result = FramePaths {
            examined: 0,
            skipped: 0,
            truncated: false,
            paths: vec![],
        };
        for (path, file) in &files[0] {
            let Some(text) = file.text else { continue };
            if path == child || !text.contains(&self.export) || !text.contains("getUserMedia") {
                continue;
            }
            if result.examined >= 32 || result.paths.len() >= 8 {
                result.truncated = true;
                break;
            }
            result.examined += 1;
            let ctx = Context {
                files,
                path,
                child,
                export: &self.export,
                prop,
            };
            if ctx.same(path).is_none() {
                result.skipped += 1;
                continue;
            }
            let edges = inspect(text, |p, s| {
                let mut edges = exported(p).filter_map(|f| view::edge(&ctx, s, f));
                let only = edges.next()?;
                edges.next().is_none().then_some(only)
            });
            match edges {
                Ok(Some(edge)) => {
                    if let Some(link) = ctx.link(text, edge) {
                        result.paths.push(link);
                    } else {
                        result.skipped += 1;
                    }
                }
                _ => result.skipped += 1,
            }
        }
        Some(result)
    }
}
