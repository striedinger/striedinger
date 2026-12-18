pub(super) mod effects;
use effects::{Backend, Service};
use oxc_ast::ast::{
    AssignmentTarget, BindingPattern, CallExpression, ChainElement, Expression, Function,
    Statement, VariableDeclarationKind,
};
use oxc_semantic::Scoping;
use serde::Serialize;
use std::collections::BTreeMap;
use std::collections::BTreeSet;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Missing,
    Success,
    Rejected,
}

#[derive(Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
enum Event {
    Read {
        global: String,
        property: String,
    },
    Call {
        global: String,
        property: String,
        arguments: Vec<String>,
    },
    WriteText,
    Create,
    Append,
    Select,
    Copy,
    Remove,
}

#[derive(Serialize, PartialEq)]
struct Trace {
    events: Vec<Event>,
    result: bool,
}

#[derive(Serialize)]
pub struct Observation {
    scenario: Mode,
    original: Trace,
    candidate: Trace,
    different: bool,
}

#[derive(Clone, PartialEq)]
enum Value {
    Service(String),
    Method(String, String),
    Navigator,
    Clipboard,
    WriteText,
    Document,
    Body,
    Area,
    Style,
    ElementClass,
    Undefined,
    Null,
    Boolean(bool),
    Text(String),
    Number(f64),
}

impl Value {
    fn truthy(&self) -> bool {
        match self {
            Self::Undefined | Self::Null | Self::Boolean(false) => false,
            Self::Text(t) => !t.is_empty(),
            Self::Number(n) => *n != 0. && !n.is_nan(),
            _ => true,
        }
    }
}

enum Exit {
    Unsupported,
    Rejected,
}

type Outcome<T> = Result<T, Exit>;
use Exit::Unsupported;

struct Host<'a> {
    scope: &'a Scoping,
    backend: Backend,
    globals: BTreeSet<String>,
    locals: BTreeMap<u32, Value>,
    events: Vec<Event>,
    area_created: bool,
    read_clipboard: bool,
    steps: usize,
}

impl<'a> Host<'a> {
    fn start(f: &Function<'_>, scope: &'a Scoping, backend: Backend) -> Option<Self> {
        if f.params.rest.is_some() || f.params.items.len() > 4 {
            return None;
        }
        let mut locals = BTreeMap::new();
        for param in &f.params.items {
            let BindingPattern::BindingIdentifier(id) = &param.pattern else {
                return None;
            };
            if param.initializer.is_some() {
                return None;
            }
            locals.insert(id.span.start, Value::Text("sample".into()));
        }
        Some(Self {
            scope,
            backend,
            globals: BTreeSet::new(),
            locals,
            events: vec![],
            area_created: false,
            read_clipboard: false,
            steps: 0,
        })
    }

    fn tick(&mut self, depth: usize) -> Outcome<()> {
        self.steps += 1;
        if depth > 32 || self.steps > 512 {
            return Err(Unsupported);
        }
        Ok(())
    }

    fn method(&mut self, root: &str, key: &str) -> Outcome<Value> {
        if !effects::simple_name(key) {
            return Err(Unsupported);
        }
        self.events.push(Event::Read {
            global: root.into(),
            property: key.into(),
        });
        if matches!(self.backend, Backend::Service(Service::ThrowOnRead)) {
            return Err(Exit::Rejected);
        }
        Ok(Value::Method(root.into(), key.into()))
    }

    fn read(&mut self, object: Value, key: &str) -> Outcome<Value> {
        match (object, key) {
            (Value::Service(root), key) => self.method(&root, key),
            (Value::Navigator, "clipboard") => {
                let Backend::Clipboard(mode) = self.backend else {
                    return Err(Unsupported);
                };
                self.read_clipboard = true;
                Ok(match mode {
                    Mode::Missing => Value::Undefined,
                    _ => Value::Clipboard,
                })
            }
            (Value::Clipboard, "writeText") => Ok(Value::WriteText),
            (Value::Document, "activeElement") => Ok(Value::Null),
            (Value::Document, "body") => Ok(Value::Body),
            (Value::Area, "style") => Ok(Value::Style),
            _ => Err(Unsupported),
        }
    }

    fn call(&mut self, call: &CallExpression<'_>, depth: usize, awaited: bool) -> Outcome<Value> {
        let Expression::StaticMemberExpression(m) = &call.callee else {
            return Err(Unsupported);
        };
        if call.optional || m.optional || call.arguments.len() > 2 {
            return Err(Unsupported);
        }
        let receiver = self.expr(&m.object, depth)?;
        if let Value::Service(root) = &receiver {
            self.method(root, m.property.name.as_str())?;
        }
        let args = call
            .arguments
            .iter()
            .map(|arg| self.expr(arg.as_expression().ok_or(Unsupported)?, depth))
            .collect::<Outcome<Vec<_>>>()?;
        let mut result = Value::Undefined;
        match (receiver, m.property.name.as_str(), args.as_slice()) {
            (Value::Service(global), property, _) if awaited => {
                let arguments = args
                    .into_iter()
                    .map(|value| match value {
                        Value::Text(text) => Ok(text),
                        _ => Err(Unsupported),
                    })
                    .collect::<Outcome<Vec<_>>>()?;
                self.events.push(Event::Call {
                    global,
                    property: property.into(),
                    arguments,
                });
                return match self.backend {
                    Backend::Service(Service::Fulfill) => Ok(Value::Boolean(true)),
                    Backend::Service(Service::Reject) => Err(Exit::Rejected),
                    _ => Err(Unsupported),
                };
            }
            (Value::Clipboard, "writeText", [Value::Text(text)]) if awaited && text == "sample" => {
                self.events.push(Event::WriteText);
                if matches!(self.backend, Backend::Clipboard(Mode::Rejected)) {
                    return Err(Exit::Rejected);
                }
            }
            (Value::Document, "createElement", [Value::Text(tag)])
                if tag == "textarea" && !self.area_created =>
            {
                self.area_created = true;
                self.events.push(Event::Create);
                result = Value::Area;
            }
            (Value::Document, "execCommand", [Value::Text(command)]) if command == "copy" => {
                self.events.push(Event::Copy);
                result = Value::Boolean(true);
            }
            (Value::Body, "append", [Value::Area]) => self.events.push(Event::Append),
            (Value::Area, "setAttribute", [Value::Text(_), Value::Text(_)]) => (),
            (Value::Area, "select", []) => self.events.push(Event::Select),
            (Value::Area, "remove", []) => self.events.push(Event::Remove),
            _ => return Err(Unsupported),
        }
        Ok(result)
    }

    fn expr(&mut self, e: &Expression<'_>, depth: usize) -> Outcome<Value> {
        self.tick(depth)?;
        let next = depth + 1;
        match e {
            Expression::Identifier(id) => {
                let r = self
                    .scope
                    .get_reference(id.reference_id.get().ok_or(Unsupported)?);
                if let Some(symbol) = r.symbol_id() {
                    return self
                        .locals
                        .get(&self.scope.symbol_span(symbol).start)
                        .cloned()
                        .ok_or(Unsupported);
                }
                if matches!(self.backend, Backend::Service(_)) && id.name != "undefined" {
                    if !effects::simple_name(id.name.as_str()) {
                        return Err(Unsupported);
                    }
                    self.globals.insert(id.name.to_string());
                    return Ok(Value::Service(id.name.to_string()));
                }
                match id.name.as_str() {
                    "navigator" => Ok(Value::Navigator),
                    "document" => Ok(Value::Document),
                    "HTMLElement" => Ok(Value::ElementClass),
                    "undefined" => Ok(Value::Undefined),
                    _ => Err(Unsupported),
                }
            }
            Expression::BooleanLiteral(b) => Ok(Value::Boolean(b.value)),
            Expression::NullLiteral(_) => Ok(Value::Null),
            Expression::NumericLiteral(n) => Ok(Value::Number(n.value)),
            Expression::StringLiteral(t) if t.value.len() <= 128 => {
                Ok(Value::Text(t.value.as_str().ok_or(Unsupported)?.to_owned()))
            }
            Expression::StaticMemberExpression(m) if !m.optional => {
                let value = self.expr(&m.object, next)?;
                self.read(value, m.property.name.as_str())
            }
            Expression::ChainExpression(c) => {
                let ChainElement::StaticMemberExpression(m) = &c.expression else {
                    return Err(Unsupported);
                };
                let value = self.expr(&m.object, next)?;
                if m.optional && matches!(value, Value::Null | Value::Undefined) {
                    return Ok(Value::Undefined);
                }
                self.read(value, m.property.name.as_str())
            }
            Expression::UnaryExpression(u) => {
                match (u.operator.as_str(), self.expr(&u.argument, next)?) {
                    ("!", v) => Ok(Value::Boolean(!v.truthy())),
                    ("-", Value::Number(n)) => Ok(Value::Number(-n)),
                    ("typeof", Value::WriteText | Value::ElementClass | Value::Method(..)) => {
                        Ok(Value::Text("function".into()))
                    }
                    ("typeof", Value::Undefined) => Ok(Value::Text("undefined".into())),
                    _ => Err(Unsupported),
                }
            }
            Expression::BinaryExpression(b) => {
                let lhs = self.expr(&b.left, next)?;
                let rhs = self.expr(&b.right, next)?;
                match b.operator.as_str() {
                    "===" => Ok(Value::Boolean(lhs == rhs)),
                    "instanceof" if lhs == Value::Null && rhs == Value::ElementClass => {
                        Ok(Value::Boolean(false))
                    }
                    _ => Err(Unsupported),
                }
            }
            Expression::AssignmentExpression(a) if a.operator.as_str() == "=" => {
                let AssignmentTarget::StaticMemberExpression(m) = &a.left else {
                    return Err(Unsupported);
                };
                let object = self.expr(&m.object, next)?;
                let value = self.expr(&a.right, next)?;
                match (object, m.property.name.as_str(), &value) {
                    (Value::Area, "value", Value::Text(_))
                    | (Value::Area, "readOnly", Value::Boolean(_))
                    | (Value::Area, "tabIndex", Value::Number(_))
                    | (Value::Style, "position" | "opacity", Value::Text(_)) => Ok(value),
                    _ => Err(Unsupported),
                }
            }
            Expression::AwaitExpression(wait) => {
                let Expression::CallExpression(c) = &wait.argument else {
                    return Err(Unsupported);
                };
                self.call(c, next, true)
            }
            Expression::CallExpression(c) => self.call(c, next, false),
            Expression::ParenthesizedExpression(p) => self.expr(&p.expression, next),
            _ => Err(Unsupported),
        }
    }

    fn block(&mut self, body: &[Statement<'_>], depth: usize) -> Outcome<Option<Value>> {
        for stmt in body {
            if let Some(v) = self.step(stmt, depth)? {
                return Ok(Some(v));
            }
        }
        Ok(None)
    }

    fn step(&mut self, s: &Statement<'_>, depth: usize) -> Outcome<Option<Value>> {
        self.tick(depth)?;
        let next = depth + 1;
        match s {
            Statement::BlockStatement(b) => self.block(&b.body, next),
            Statement::VariableDeclaration(d) if d.kind == VariableDeclarationKind::Const => {
                for decl in &d.declarations {
                    let BindingPattern::BindingIdentifier(id) = &decl.id else {
                        return Err(Unsupported);
                    };
                    let value = self.expr(decl.init.as_ref().ok_or(Unsupported)?, next)?;
                    self.locals.insert(id.span.start, value);
                }
                Ok(None)
            }
            Statement::ExpressionStatement(e) => self.expr(&e.expression, next).map(|_| None),
            Statement::IfStatement(i) => {
                if self.expr(&i.test, next)?.truthy() {
                    self.step(&i.consequent, next)
                } else if let Some(other) = &i.alternate {
                    self.step(other, next)
                } else {
                    Ok(None)
                }
            }
            Statement::ReturnStatement(r) => self
                .expr(r.argument.as_ref().ok_or(Unsupported)?, next)
                .map(Some),
            Statement::TryStatement(t) => {
                let mut completion = self.block(&t.block.body, next);
                if matches!(completion, Err(Exit::Rejected))
                    && let Some(handler) = &t.handler
                {
                    if handler.param.as_ref().is_some_and(|p| {
                        matches!(self.backend, Backend::Clipboard(_))
                            || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
                    }) {
                        return Err(Unsupported);
                    }
                    completion = self.block(&handler.body.body, next);
                }
                if matches!(completion, Err(Unsupported)) {
                    return Err(Unsupported);
                }
                if let Some(cleanup) = &t.finalizer
                    && let Some(v) = self.block(&cleanup.body, next)?
                {
                    return Ok(Some(v));
                }
                completion
            }
            _ => Err(Unsupported),
        }
    }
}

fn trace((f, scope): (&Function<'_>, &Scoping), mode: Mode) -> Option<(Trace, bool)> {
    if f.params.items.len() != 1 {
        return None;
    }
    let mut host = Host::start(f, scope, Backend::Clipboard(mode))?;
    let Value::Boolean(result) = host.block(&f.body.as_ref()?.statements, 0).ok()?? else {
        return None;
    };
    Some((
        Trace {
            events: host.events,
            result,
        },
        host.read_clipboard,
    ))
}

pub(super) fn scenarios(pair: [(&Function<'_>, &Scoping); 2]) -> Option<super::ProducerProbe> {
    let mut cases = vec![];
    let mut unsupported_scenarios = vec![];
    let mut touched = false;
    for scenario in [Mode::Missing, Mode::Success, Mode::Rejected] {
        let [Some((original, first)), Some((candidate, second))] = pair.map(|p| trace(p, scenario))
        else {
            unsupported_scenarios.push(scenario);
            continue;
        };
        touched |= first || second;
        let different = original != candidate;
        cases.push(Observation {
            scenario,
            original,
            candidate,
            different,
        });
    }
    touched.then_some(super::ProducerProbe::Clipboard {
        cases,
        unsupported_scenarios,
    })
}
