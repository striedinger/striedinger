mod paths;
use super::changes::paths::Atom;
use super::order::Partition;
use super::{Component, Scalar, Tag, Tree};
use crate::async_exit::{AsyncExit, Completion};
use crate::promise::Plan;
use serde::Serialize;
use serde_json::{Value, json};
use std::{collections::BTreeMap, fmt::Write};

#[derive(Default)]
struct Encoder {
    props: Vec<String>,
    atoms: Vec<Scalar>,
    tags: Vec<String>,
    keys: Vec<String>,
    state: Vec<String>,
}

fn intern(values: &mut Vec<String>, key: &str) -> usize {
    if let Some(i) = values.iter().position(|item| item == key) {
        return i;
    }
    values.push(key.to_owned());
    values.len() - 1
}

impl Encoder {
    fn scalar(&mut self, value: &Scalar) -> String {
        match value {
            Scalar::Local(i) => format!("l{i}"),
            Scalar::State(i) => self.state[*i].clone(),
            Scalar::Pending => unreachable!("updaters cannot appear in renders"),
            Scalar::Handler(i) => format!("(- {})", i + 1),
            Scalar::Choice(test, yes, no) => format!(
                "(ite (truth {}) {} {})",
                self.scalar(test),
                self.scalar(yes),
                self.scalar(no)
            ),
            Scalar::And(a, b) => format!(
                "(let ((v {})) (ite (truth v) {} v))",
                self.scalar(a),
                self.scalar(b)
            ),
            Scalar::Or(a, b) => format!(
                "(let ((v {})) (ite (truth v) v {}))",
                self.scalar(a),
                self.scalar(b)
            ),
            Scalar::Coalesce(a, b) => format!(
                "(let ((v {})) (ite (< v 2) {} v))",
                self.scalar(a),
                self.scalar(b)
            ),
            Scalar::Prop(name) => format!("p{}", intern(&mut self.props, name)),
            Scalar::Text(text) if text.is_empty() => "7".into(),
            Scalar::Integer(0) => "5".into(),
            Scalar::Text(_) | Scalar::Integer(_) => {
                let i = self
                    .atoms
                    .iter()
                    .position(|v| v == value)
                    .unwrap_or_else(|| {
                        self.atoms.push(value.clone());
                        self.atoms.len() - 1
                    });
                (8 + i).to_string()
            }
            Scalar::Boolean(true) => "3".into(),
            Scalar::Boolean(false) => "2".into(),
            Scalar::Null => "0".into(),
            Scalar::Undefined => "1".into(),
            Scalar::StringTest { value, nonempty } => format!(
                "(ite ({} {}) 3 2)",
                if *nonempty { "nonemptyText" } else { "isText" },
                self.scalar(value)
            ),
            Scalar::Not(child) => format!("(ite (truth {}) 2 3)", self.scalar(child)),
            Scalar::Equal(a, b) => {
                format!("(ite (strictEq {} {}) 3 2)", self.scalar(a), self.scalar(b))
            }
        }
    }

    fn render(&mut self, component: &Component, state: &[&Scalar]) -> String {
        self.state = state.iter().map(|value| self.scalar(value)).collect();
        let mut output = String::new();
        for (i, local) in component.locals.iter().enumerate() {
            write!(output, "(let ((l{i} {})) ", self.scalar(local)).unwrap();
        }
        output.push_str(&self.tree(&component.tree));
        output.push_str(&")".repeat(component.locals.len()));
        output
    }

    fn tree(&mut self, node: &Tree) -> String {
        match node {
            Tree::Leaf(value) => format!("(leaf {})", self.scalar(value)),
            Tree::Choice(test, yes, no) => format!(
                "(ite (truth {}) {} {})",
                self.scalar(test),
                self.tree(yes),
                self.tree(no)
            ),
            Tree::Element {
                tag,
                attributes,
                children,
            } => {
                let name = match tag {
                    Tag::Fragment => "fragment".to_owned(),
                    Tag::Host(host) => format!("host:{host}"),
                    Tag::Imported { module, export } => {
                        format!("import:{}:{module}{export}", module.len())
                    }
                };
                let tag = intern(&mut self.tags, &name);
                let mut output = format!("(element {tag} ");
                for (key, value) in attributes {
                    write!(
                        output,
                        "(attr {} {} ",
                        intern(&mut self.keys, key),
                        self.scalar(value)
                    )
                    .unwrap();
                }
                output.push_str("empty");
                output.push_str(&")".repeat(attributes.len()));
                output.push(' ');
                for child in children {
                    write!(output, "(child {} ", self.tree(child)).unwrap();
                }
                output.push_str("empty");
                output.push_str(&")".repeat(children.len() + 1));
                output
            }
        }
    }
}

fn fresh_texts(props: &[String], atoms: &mut Vec<Scalar>) {
    let mut fresh = 0;
    for _ in props {
        loop {
            fresh += 1;
            let s = Scalar::Text(format!("parity-{fresh}"));
            if !atoms.contains(&s) {
                atoms.push(s);
                break;
            }
        }
    }
}

fn difference(a: &str, b: &str, exits: Option<[AsyncExit; 2]>) -> String {
    if let Some([left, right]) = exits {
        format!(
            "(or (distinct {a} {b}) (distinct {} {}) (distinct {} {}))",
            left.awaits,
            right.awaits,
            left.completion == Completion::Throw,
            right.completion == Completion::Throw
        )
    } else {
        format!("(distinct {a} {b})")
    }
}

#[derive(Serialize)]
pub struct JsxComparison {
    #[serde(skip_serializing_if = "Option::is_none")]
    promise_plans: Option<[Plan; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    async_exits: Option<[AsyncExit; 2]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    path_atoms: Vec<Atom>,
    #[serde(skip_serializing_if = "Option::is_none")]
    numeric_order: Option<Partition>,
    declarations: [Component; 2],
    reachable_pairs: usize,
    #[serde(skip)]
    traces: Vec<Vec<usize>>,
    props: Vec<String>,
    #[serde(skip)]
    atoms: Vec<Scalar>,
    #[serde(skip)]
    query: String,
    #[serde(skip)]
    extra: usize,
}

impl JsxComparison {
    pub(super) fn new(declarations: [Component; 2]) -> Result<Self, String> {
        Self::encode(declarations, false)
    }

    pub(super) fn encode(declarations: [Component; 2], universal: bool) -> Result<Self, String> {
        Self::encode_with_order(declarations, universal, None)
    }

    pub(super) fn encode_with_order(
        declarations: [Component; 2],
        universal: bool,
        numeric_order: Option<Partition>,
    ) -> Result<Self, String> {
        Self::encode_exits(declarations, universal, numeric_order, None)
    }

    pub(super) fn encode_async(
        declarations: [Component; 2],
        exits: [Plan; 2],
    ) -> Result<Self, String> {
        Self::encode_exits(declarations, true, None, Some(exits))
    }

    fn encode_exits(
        declarations: [Component; 2],
        universal: bool,
        numeric_order: Option<Partition>,
        plans: Option<[Plan; 2]>,
    ) -> Result<Self, String> {
        let async_exits = plans
            .as_ref()
            .map(|pair| pair.each_ref().map(|plan| plan.exit));
        let promise_plans = plans.filter(|pair| pair.iter().any(Plan::has_calls));
        let mut encoder = Encoder::default();
        let pairs = super::machine::reachable(&declarations)?;
        let reachable_pairs = pairs.len();
        let mut traces = Vec::new();
        let mut differences = Vec::new();
        for pair in pairs {
            let a = encoder.render(&declarations[0], &pair.states[0]);
            let b = encoder.render(&declarations[1], &pair.states[1]);
            let (a, b) = if let Some(order) = &numeric_order {
                (order.render(0, &a), order.render(1, &b))
            } else {
                (a, b)
            };
            let diff = difference(&a, &b, async_exits);
            differences.push(if let Some([left, right]) = &promise_plans {
                format!("(or {} {diff})", left != right)
            } else {
                diff
            });
            traces.push(pair.trace);
        }
        let Encoder {
            props, mut atoms, ..
        } = encoder;
        if props.len() > 8 {
            return Err("JSX prop budget exceeded".into());
        }
        if numeric_order.is_some()
            && (!universal || props != [super::changes::COMPLETION] || reachable_pairs != 1)
        {
            return Err("expected one shared numeric conversion".into());
        }
        fresh_texts(&props, &mut atoms);
        let mut query = String::from(
            "(set-option :timeout 5000)\n(set-option :rlimit 10000000)\n(set-option :memory_max_size 512)\n(declare-datatypes () ((Tree empty (leaf (val Int)) (element (tag Int) (attrs Tree) (kids Tree)) (attr (key Int) (field Int) (more Tree)) (child (firstChild Tree) (siblings Tree)))))\n",
        );
        query.push_str(
            "(define-fun isZero ((v Int)) Bool (or (= v 5) (= v 6)))\n(define-fun strictEq ((x Int) (y Int)) Bool (or (and (= x y) (distinct x 4)) (and (isZero x) (isZero y))))\n",
        );
        let extra = if universal { props.len() } else { 0 };
        let limit = 8 + atoms.len() + extra;
        writeln!(
            query,
            "(define-fun truth ((v Int)) Bool (or (= v 3) (and (>= v 8) (< v {limit}))))"
        )
        .unwrap();
        if universal {
            query.push_str("(define-fun nonemptyText ((v Int)) Bool (or false");
            for (i, atom) in atoms.iter().enumerate() {
                if matches!(atom, Scalar::Text(_)) {
                    write!(query, " (= v {})", 8 + i).unwrap();
                }
            }
            query
                .push_str("))\n(define-fun isText ((v Int)) Bool (or (= v 7) (nonemptyText v)))\n");
        }
        for i in 0..props.len() {
            writeln!(
                query,
                "(declare-const p{i} Int)\n(assert (and (<= 0 p{i}) (< p{i} {})))",
                numeric_order
                    .as_ref()
                    .map_or(limit + extra, Partition::size)
            )
            .unwrap();
        }
        let selector = props.len();
        let width = selector + usize::from(reachable_pairs > 1);
        if reachable_pairs > 1 {
            writeln!(query, "(declare-const p{selector} Int)\n(assert (or").unwrap();
            for (i, difference) in differences.iter().enumerate() {
                writeln!(query, "(and (= p{selector} {i}) {difference})").unwrap();
            }
            query.push_str("))\n");
        } else {
            writeln!(query, "(assert {})", differences[0]).unwrap();
        }
        finish(&mut query, width);
        Ok(Self {
            async_exits: if promise_plans.is_none() {
                async_exits
            } else {
                None
            },
            promise_plans,
            path_atoms: vec![],
            numeric_order,
            declarations,
            reachable_pairs,
            traces,
            props,
            atoms,
            query,
            extra,
        })
    }

    #[must_use]
    pub fn promise_plans(&self) -> Option<&[Plan; 2]> {
        self.promise_plans.as_ref()
    }

    #[must_use]
    pub fn promise_parameter(&self) -> Option<&str> {
        let [a, b] = self
            .declarations
            .each_ref()
            .map(|component| match &component.tree {
                Tree::Leaf(Scalar::Prop(name)) => Some(name.as_str()),
                _ => None,
            });
        a.filter(|_| a == b)
    }

    #[must_use]
    pub fn async_exits(&self) -> Option<[AsyncExit; 2]> {
        self.async_exits
    }

    #[must_use]
    pub fn lowering_cost(&self) -> usize {
        self.declarations.iter().map(|item| item.cost).sum()
    }

    #[must_use]
    pub fn props(&self) -> &[String] {
        &self.props
    }

    #[must_use]
    pub fn query(&self) -> &str {
        &self.query
    }

    #[must_use]
    pub fn model_width(&self) -> usize {
        self.props.len() + usize::from(self.reachable_pairs > 1)
    }

    #[must_use]
    pub fn trace(&self, model: &[usize]) -> Option<&[usize]> {
        if model.len() != self.model_width() {
            return None;
        }
        self.traces
            .get(model.get(self.props.len()).copied().unwrap_or(0))
            .map(Vec::as_slice)
    }

    #[must_use]
    pub fn witness(&self, model: &[usize]) -> Option<BTreeMap<&str, Value>> {
        self.trace(model)?;
        let mut props = BTreeMap::new();
        if !self.path_atoms.is_empty() {
            for (name, &value) in self.props.iter().zip(model) {
                if value > 1 {
                    return None;
                }
                props.insert(name.as_str(), json!({"kind":"boolean","payload":value==1}));
            }
            return Some(props);
        }
        if let Some(order) = &self.numeric_order {
            let value = order.representative(*model.first()?)?;
            props.insert(
                super::changes::COMPLETION,
                json!({"kind":"number","payload":format!("{:016x}",value.to_bits())}),
            );
            return Some(props);
        }
        for (key, index) in self.props.iter().zip(model) {
            let value = match *index {
                0 => json!({"kind":"null"}),
                1 => json!({"kind":"undefined"}),
                2 | 3 => json!({"kind":"boolean","payload":*index==3}),
                4 => json!({"kind":"number","payload":"7ff8000000000000"}),
                5 => json!({"kind":"number","payload":"0000000000000000"}),
                6 => json!({"kind":"number","payload":"8000000000000000"}),
                7 => json!({"kind":"string","payload":""}),
                n if n >= 8 + self.atoms.len() => {
                    let offset = n - 8 - self.atoms.len();
                    if offset < self.extra {
                        let number = -f64::from(u32::try_from(offset + 1).ok()?);
                        json!({"kind":"number","payload":format!("{:016x}",number.to_bits())})
                    } else if offset < 2 * self.extra {
                        json!({"kind":"bigint","payload":"0"})
                    } else {
                        return None;
                    }
                }
                n => match self.atoms.get(n - 8)? {
                    Scalar::Text(s) => json!({"kind":"string","payload":s}),
                    Scalar::Integer(i) => {
                        json!({"kind":"number","payload":format!("{:016x}", f64::from(*i).to_bits())})
                    }
                    _ => return None,
                },
            };
            props.insert(key.as_str(), value);
        }
        Some(props)
    }
}

fn finish(query: &mut String, width: usize) {
    query.push_str("(check-sat)\n(get-info :reason-unknown)\n");
    if width > 0 {
        query.push_str("(get-value (");
        for i in 0..width {
            write!(query, " p{i}").unwrap();
        }
        query.push_str("))\n");
    }
}
