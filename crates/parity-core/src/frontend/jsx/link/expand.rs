use super::super::{Component, Scalar, Tag, Tree, Update};
use super::JsxProject;
use std::collections::BTreeMap;

type Slots = BTreeMap<String, usize>;

struct Frame<'a> {
    path: &'a str,
    props: Option<Slots>,
    locals: usize,
    states: usize,
    events: &'a [Vec<Update>],
}

impl Frame<'_> {
    fn bind(&self, scalar: &mut Scalar) -> Result<(), String> {
        match scalar {
            Scalar::Prop(name) => {
                if matches!(
                    name.as_str(),
                    "key"
                        | "ref"
                        | "__proto__"
                        | "constructor"
                        | "toString"
                        | "valueOf"
                        | "toLocaleString"
                        | "isPrototypeOf"
                        | "hasOwnProperty"
                        | "propertyIsEnumerable"
                        | "__lookupGetter__"
                        | "__lookupSetter__"
                        | "__defineGetter__"
                        | "__defineSetter__"
                ) {
                    return Err(format!("reserved or inherited JSX prop {name}"));
                }
                if let Some(props) = &self.props {
                    *scalar = props
                        .get(name)
                        .copied()
                        .map_or(Scalar::Undefined, Scalar::Local);
                }
            }
            Scalar::State(i) => *i += self.states,
            Scalar::Local(i) => *i += self.locals,
            Scalar::Not(a) | Scalar::StringTest { value: a, .. } => self.bind(a)?,
            Scalar::Choice(test, a, b) => {
                self.bind(test)?;
                self.bind(a)?;
                self.bind(b)?;
            }
            Scalar::Equal(a, b) | Scalar::And(a, b) | Scalar::Or(a, b) | Scalar::Coalesce(a, b) => {
                self.bind(a)?;
                self.bind(b)?;
            }
            Scalar::Handler(_) => return Err("unexpected handler value".into()),
            Scalar::Boolean(_)
            | Scalar::Text(_)
            | Scalar::Integer(_)
            | Scalar::Null
            | Scalar::Undefined
            | Scalar::Pending => {}
        }
        Ok(())
    }
}

#[derive(Default)]
struct Output {
    locals: Vec<Scalar>,
    initial: Vec<Scalar>,
    events: Vec<Vec<Update>>,
    cost: usize,
    bytes: usize,
}

impl Output {
    fn instantiate(
        &mut self,
        project: &JsxProject<'_>,
        path: &str,
        source: &Component,
        props: Option<Slots>,
        depth: usize,
        conditional: bool,
    ) -> Result<Tree, String> {
        self.cost += source.cost;
        self.bytes += (source.end_byte - source.start_byte) as usize;
        if self.cost > 256 || self.bytes > 262_144 || self.initial.len() + source.initial.len() > 4
        {
            return Err("expanded component budget exceeded".into());
        }
        if conditional && !source.initial.is_empty() {
            return Err("conditional stateful component unsupported".into());
        }
        let frame = Frame {
            path,
            props,
            locals: self.locals.len(),
            states: self.initial.len(),
            events: &source.events,
        };
        self.initial.extend_from_slice(&source.initial);
        for mut local in source.locals.iter().cloned() {
            frame.bind(&mut local)?;
            self.locals.push(local);
        }
        self.expand(project, &frame, source.tree.clone(), depth, conditional)
    }

    fn event(&mut self, frame: &Frame<'_>, index: &mut usize) -> Result<(), String> {
        if self.events.len() >= 8 {
            return Err("expanded click target budget exceeded".into());
        }
        let mut updates = frame.events[*index].clone();
        for update in &mut updates {
            update.slot += frame.states;
            frame.bind(&mut update.value)?;
        }
        *index = self.events.len();
        self.events.push(updates);
        Ok(())
    }

    fn expand(
        &mut self,
        project: &JsxProject<'_>,
        frame: &Frame<'_>,
        mut node: Tree,
        depth: usize,
        conditional: bool,
    ) -> Result<Tree, String> {
        if depth > 32 {
            return Err("expanded JSX depth exceeded".into());
        }
        match &mut node {
            Tree::Leaf(value) => frame.bind(value)?,
            Tree::Choice(test, yes, no) => {
                frame.bind(test)?;
                for branch in [yes, no] {
                    let tree = std::mem::replace(branch.as_mut(), Tree::Leaf(Scalar::Null));
                    **branch = self.expand(project, frame, tree, depth + 1, true)?;
                }
            }
            Tree::Element {
                tag: Tag::Imported { module, export },
                attributes,
                children,
            } => {
                let target = project.graph.import(frame.path, module)?;
                let child = project
                    .module(&target)?
                    .exports
                    .get(export)
                    .ok_or("missing component")?;
                if !children.is_empty() {
                    let [Tree::Leaf(value)] = &children[..] else {
                        return Err("expected at most one primitive component child".into());
                    };
                    attributes.push(("children".to_owned(), value.clone()));
                }
                let mut props = Slots::new();
                for (key, mut scalar) in attributes.drain(..) {
                    frame.bind(&mut scalar)?;
                    props.insert(key, self.locals.len());
                    self.locals.push(scalar);
                }
                return self.instantiate(
                    project,
                    &target,
                    child,
                    Some(props),
                    depth + 1,
                    conditional,
                );
            }
            Tree::Element {
                attributes,
                children,
                ..
            } => {
                for (_, value) in attributes {
                    if let Scalar::Handler(index) = value {
                        self.event(frame, index)?;
                    } else {
                        frame.bind(value)?;
                    }
                }
                for child in children {
                    let tree = std::mem::replace(child, Tree::Leaf(Scalar::Null));
                    *child = self.expand(project, frame, tree, depth + 1, conditional)?;
                }
            }
        }
        Ok(node)
    }
}

pub(super) fn component(
    project: &JsxProject<'_>,
    path: &str,
    source: &Component,
) -> Result<Component, String> {
    let mut output = Output::default();
    let tree = output.instantiate(project, path, source, None, 0, false)?;
    Ok(Component {
        cost: output.cost,
        locals: output.locals,
        initial: output.initial,
        events: output.events,
        start_byte: source.start_byte,
        end_byte: source.end_byte,
        tree,
    })
}
