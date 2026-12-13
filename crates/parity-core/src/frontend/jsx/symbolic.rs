use super::{Component, Scalar, Tag, Tree};
use serde::Serialize;
use serde_json::{Value, json};
use std::{collections::BTreeMap, fmt::Write};

#[derive(Default)]
struct Encoder {
    props: Vec<String>,
    texts: Vec<String>,
    tags: Vec<String>,
    keys: Vec<String>,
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
            Scalar::Prop(name) => format!("p{}", intern(&mut self.props, name)),
            Scalar::Text(text) if text.is_empty() => "7".into(),
            Scalar::Text(text) => (8 + intern(&mut self.texts, text)).to_string(),
            Scalar::Boolean(true) => "3".into(),
            Scalar::Boolean(false) => "2".into(),
            Scalar::Null => "0".into(),
            Scalar::Not(child) => format!("(ite (truth {}) 2 3)", self.scalar(child)),
            Scalar::Equal(a, b) => format!("(ite (= {} {}) 3 2)", self.scalar(a), self.scalar(b)),
        }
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

#[derive(Serialize)]
pub struct JsxComparison {
    declarations: [Component; 2],
    props: Vec<String>,
    #[serde(skip)]
    texts: Vec<String>,
    #[serde(skip)]
    query: String,
}

impl JsxComparison {
    pub(super) fn new(declarations: [Component; 2]) -> Result<Self, String> {
        let mut encoder = Encoder::default();
        let [a, b] = declarations.each_ref().map(|d| encoder.tree(&d.tree));
        let Encoder {
            props, mut texts, ..
        } = encoder;
        if props.len() > 8 {
            return Err("JSX prop budget exceeded".into());
        }
        let mut fresh = 0;
        for _ in &props {
            loop {
                fresh += 1;
                let s = format!("parity-{fresh}");
                if !texts.contains(&s) {
                    texts.push(s);
                    break;
                }
            }
        }
        let mut query = String::from(
            "(set-option :timeout 5000)\n(set-option :rlimit 10000000)\n(set-option :memory_max_size 512)\n(declare-datatypes () ((Tree empty (leaf (val Int)) (element (tag Int) (attrs Tree) (kids Tree)) (attr (key Int) (field Int) (more Tree)) (child (firstChild Tree) (siblings Tree)))))\n(define-fun truth ((v Int)) Bool (or (= v 3) (>= v 8)))\n",
        );
        for i in 0..props.len() {
            writeln!(
                query,
                "(declare-const p{i} Int)\n(assert (and (<= 0 p{i}) (< p{i} {})))",
                8 + texts.len()
            )
            .unwrap();
        }
        writeln!(
            query,
            "(assert (distinct {a} {b}))\n(check-sat)\n(get-info :reason-unknown)"
        )
        .unwrap();
        if !props.is_empty() {
            query.push_str("(get-value (");
            for i in 0..props.len() {
                write!(query, " p{i}").unwrap();
            }
            query.push_str("))\n");
        }
        Ok(Self {
            declarations,
            props,
            texts,
            query,
        })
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
    pub fn witness(&self, model: &[usize]) -> Option<BTreeMap<&str, Value>> {
        if model.len() != self.props.len() {
            return None;
        }
        let mut props = BTreeMap::new();
        for (key, index) in self.props.iter().zip(model) {
            let value = match *index {
                0 => json!({"kind":"null"}),
                1 => json!({"kind":"undefined"}),
                2 | 3 => json!({"kind":"boolean","payload":*index==3}),
                4 => json!({"kind":"number","payload":"7ff8000000000000"}),
                5 => json!({"kind":"number","payload":"0000000000000000"}),
                6 => json!({"kind":"number","payload":"8000000000000000"}),
                7 => json!({"kind":"string","payload":""}),
                n => json!({"kind":"string","payload":self.texts.get(n-8)?}),
            };
            props.insert(key.as_str(), value);
        }
        Some(props)
    }
}
