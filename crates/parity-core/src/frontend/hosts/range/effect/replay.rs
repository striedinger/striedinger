mod eval;
mod host;

use super::super::{Domain, Owner, Site, host as descriptor};
use super::{Bytes, Expr, Link, constant, range, read};
use crate::frontend::{emitted_jsx::name, hosts::InitialRender};
use host::{Device, Value};
use oxc_ast::ast::{BindingPattern, Expression, Function, Statement};
use oxc_semantic::{Scoping, Semantic};
use serde::Serialize;

#[derive(Serialize)]
pub struct Replay {
    prop: Option<String>,
    callbacks: [Bytes; 2],
    cases: Vec<Case>,
}

impl Replay {
    pub(in crate::frontend::hosts) fn stream_key(&self) -> Option<&str> {
        matches!(self.cases.first()?.input, Input::Audio { .. }).then_some(self.prop.as_deref()?)
    }
}

#[derive(Serialize)]
struct Case {
    input: Input,
    sides: [Trace; 2],
}

#[derive(Serialize, Clone, Copy)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Input {
    Number { value: u16 },
    Audio { samples: [u8; 3] },
    Empty,
}

#[derive(Serialize)]
struct Trace {
    steps: u32,
    frames: Vec<Frame>,
}

#[derive(Serialize)]
struct Frame {
    write: u16,
    observed: u16,
    rescheduled: Option<Bytes>,
    buffer_length: Option<u16>,
}

struct Program<'a> {
    scope: &'a Scoping,
    setup: &'a Function<'a>,
    callback: &'a Function<'a>,
    bar: u32,
    canvas: Option<u32>,
    prop: Option<(&'a str, u32)>,
}

fn plain(f: &Function<'_>) -> bool {
    !f.generator && !f.r#async && f.params.items.is_empty() && f.params.rest.is_none()
}

fn canvas_ref<'a>(s: &'a Semantic<'a>, root: Expr<'a>) -> Option<u32> {
    let (tag, fields) = descriptor(s, root)?;
    if !matches!(tag.as_str(), "div" | "span") {
        return None;
    }
    let Expression::ArrayExpression(a) = fields.get("children")?.without_parentheses() else {
        return None;
    };
    let mut canvas = None;
    for child in &a.elements {
        let Some((kind, props)) = descriptor(s, child.as_expression()?) else {
            continue;
        };
        if kind == "canvas" {
            let reference = props.get("ref")?;
            let Expression::Identifier(id) = reference.without_parentheses() else {
                return None;
            };
            let scope = s.scoping();
            let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
            if scope.get_resolved_references(symbol).count() != 2
                || canvas.replace(read(scope, reference)?).is_some()
            {
                return None;
            }
        }
    }
    canvas
}

impl<'a> Program<'a> {
    fn load(
        s: &'a Semantic<'a>,
        f: &'a Function<'a>,
        root: Expr<'a>,
        link: &Link,
        renders: &[InitialRender; 2],
    ) -> Option<Self> {
        link.frame?;
        let scope = s.scoping();
        let referenced = canvas_ref(s, root);
        let (mut bar, mut canvas, mut setup) = (None, None, None);
        for stmt in &f.body.as_ref()?.statements {
            if let Some((id, Expression::CallExpression(c))) = constant(stmt) {
                if range(c.span) == link.allocation {
                    bar = Some(id.span.start);
                }
                if Some(id.span.start) == referenced {
                    canvas = referenced;
                }
            }
            if let Statement::ExpressionStatement(e) = stmt {
                let Expression::CallExpression(c) = e.expression.without_parentheses() else {
                    return None;
                };
                let Expression::FunctionExpression(fun) =
                    c.arguments.first()?.as_expression()?.without_parentheses()
                else {
                    return None;
                };
                if range(fun.span) != link.setup
                    || !plain(fun)
                    || setup.replace(fun.as_ref()).is_some()
                {
                    return None;
                }
            }
        }
        let setup = setup?;
        let mut callback = None;
        for stmt in &setup.body.as_ref()?.statements {
            if let Statement::FunctionDeclaration(fun) = stmt
                && (!plain(fun) || callback.replace(fun.as_ref()).is_some())
            {
                return None;
            }
        }
        let mut prop = None;
        if let Some(p) = f.params.items.first() {
            let BindingPattern::ObjectPattern(obj) = &p.pattern else {
                return None;
            };
            for field in &obj.properties {
                let BindingPattern::BindingIdentifier(id) = &field.value else {
                    return None;
                };
                let key = name(&field.key)?;
                if !renders.iter().any(|r| r.record_props.contains(key))
                    && prop.replace((key, id.span.start)).is_some()
                {
                    return None;
                }
            }
        }
        Some(Self {
            scope,
            setup,
            callback: callback?,
            bar: bar?,
            canvas,
            prop,
        })
    }

    fn execute(&self, site: &Site, domain: &Domain, input: Input, fuel: &mut u32) -> Option<Trace> {
        let start = *fuel;
        let mut vm = Machine {
            scope: self.scope,
            link: &site.effect,
            fuel,
            locals: vec![],
            device: Device::default(),
        };
        vm.bind(self.bar, false, Value::BarRef)?;
        vm.bind(
            self.callback.id.as_ref()?.span.start,
            false,
            Value::Callback,
        )?;
        if let Some(id) = self.canvas {
            vm.bind(id, false, Value::CanvasRef)?;
        }
        if let Some((_, id)) = self.prop {
            vm.bind(
                id,
                false,
                match input {
                    Input::Number { value } => Value::Num(f64::from(value)),
                    Input::Audio { .. } => Value::Stream,
                    Input::Empty => return None,
                },
            )?;
        }
        let body = &self.setup.body.as_ref()?.statements;
        for (index, s) in body.iter().enumerate() {
            match s {
                Statement::FunctionDeclaration(_) => (),
                Statement::ReturnStatement(r)
                    if index + 1 == body.len()
                        && matches!(
                            r.argument.as_ref()?.without_parentheses(),
                            Expression::FunctionExpression(_)
                        ) => {}
                _ => vm.statement(s, 0)?,
            }
        }
        if vm.device.pending != site.effect.frame || vm.device.write.is_some() || vm.device.filled {
            return None;
        }
        let mut frames = vec![];
        let samples = match &input {
            Input::Audio { samples } => samples.as_slice(),
            _ => &[0],
        };
        for &sample in samples {
            vm.device.pending.take()?;
            vm.device.sample = sample;
            vm.device.filled = false;
            vm.block(&self.callback.body.as_ref()?.statements, 0)?;
            let write = vm.device.write.take()?;
            if write > domain.maximum || matches!(input, Input::Audio { .. }) != vm.device.filled {
                return None;
            }
            frames.push(Frame {
                write,
                observed: if site.owner == Owner::Parent {
                    write
                } else {
                    domain.initial
                },
                rescheduled: vm.device.pending,
                buffer_length: vm.device.buffer,
            });
        }
        Some(Trace {
            steps: start - *vm.fuel,
            frames,
        })
    }
}

struct Machine<'a> {
    scope: &'a Scoping,
    link: &'a Link,
    fuel: &'a mut u32,
    locals: Vec<(u32, bool, Value)>,
    device: Device,
}

pub(in super::super) fn run<'a>(
    sites: &[Site; 2],
    domain: &Domain,
    functions: [&'a Function<'a>; 2],
    roots: [Expr<'a>; 2],
    semantics: [&'a Semantic<'a>; 2],
    renders: &[InitialRender; 2],
    fuel: &mut u32,
) -> Option<Replay> {
    let load = |i: usize| {
        Program::load(
            semantics[i],
            functions[i],
            roots[i],
            &sites[i].effect,
            renders,
        )
    };
    let programs = [load(0)?, load(1)?];
    let keys = programs.each_ref().map(|p| p.prop.map(|(name, _)| name));
    let canvases = programs.each_ref().map(|p| p.canvas.is_some());
    if keys[0] != keys[1] || canvases[0] != canvases[1] {
        return None;
    }
    let inputs = match (keys[0], canvases[0]) {
        (None, _) => vec![Input::Empty],
        (Some(_), true) => vec![Input::Audio { samples: [0, 1, 0] }],
        (Some(_), false) => vec![
            Input::Number { value: 0 },
            Input::Number {
                value: domain.maximum,
            },
        ],
    };
    let mut cases = vec![];
    for input in inputs {
        let mut side = |i: usize| programs[i].execute(&sites[i], domain, input, fuel);
        cases.push(Case {
            input,
            sides: [side(0)?, side(1)?],
        });
    }
    Some(Replay {
        prop: keys[0].map(str::to_owned),
        callbacks: programs.map(|p| range(p.callback.span)),
        cases,
    })
}
