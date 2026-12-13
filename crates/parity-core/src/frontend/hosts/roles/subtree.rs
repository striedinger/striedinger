mod lists;
use super::{Bytes, Host, ROLES, Side, side};
use crate::frontend::hosts::{Expr, InitialRender, descriptor, range};
pub use lists::{ListCheck, MappedReturn, VisitCheck};
use oxc_ast::ast::Expression;
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
const MAX_HOSTS: usize = 32;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
enum Reason {
    UnsupportedChild,
    UnknownMapping,
    UnsafeConfig,
    Budget,
}

#[derive(Clone, Copy, Serialize)]
struct Failure {
    side: usize,
    reason: Reason,
    span: Bytes,
}

#[derive(Serialize)]
struct Node {
    call: Bytes,
    tag: String,
    mapping: Side,
}

#[derive(Default, Serialize)]
struct Tree {
    nodes: Vec<Node>,
    text_inputs: Vec<Bytes>,
}

#[derive(Default)]
enum Pass<'a> {
    #[default]
    Static,
    Found,
    Outer(Option<Expr<'a>>),
    Item,
}

impl Tree {
    fn visit<'a>(
        &mut self,
        expr: Expr<'a>,
        semantic: &'a Semantic<'a>,
        depth: usize,
        fuel: &mut usize,
        pass: &mut Pass<'a>,
    ) -> Result<(), Reason> {
        *fuel = fuel.checked_sub(1).ok_or(Reason::Budget)?;
        if depth > 16 {
            return Err(Reason::Budget);
        }
        let expr = expr.without_parentheses();
        match expr {
            Expression::StringLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::NullLiteral(_)
            | Expression::BooleanLiteral(_) => (),
            Expression::Identifier(_)
            | Expression::StaticMemberExpression(_)
            | Expression::ComputedMemberExpression(_) => self.text_inputs.push(range(expr.span())),
            Expression::ArrayExpression(items) => {
                for element in &items.elements {
                    let child = element.as_expression().ok_or(Reason::UnsupportedChild)?;
                    self.visit(child, semantic, depth + 1, fuel, pass)?;
                }
            }
            Expression::CallExpression(c) if lists::is_map(c) => match pass {
                Pass::Outer(slot @ None) => *slot = Some(expr),
                Pass::Static => {
                    *pass = Pass::Found;
                    return Err(Reason::UnsupportedChild);
                }
                _ => return Err(Reason::UnsupportedChild),
            },
            Expression::CallExpression(_) => {
                if self.nodes.len() >= MAX_HOSTS {
                    return Err(Reason::Budget);
                }
                let (tag, config) = descriptor(semantic, expr).ok_or(Reason::UnsupportedChild)?;
                let props = config.as_ref().ok_or(Reason::UnsafeConfig)?;
                let host = Host::read(expr, tag, Some(props)).ok_or(Reason::UnsupportedChild)?;
                if props.contains_key("dangerouslySetInnerHTML")
                    || (matches!(host.tag.value.as_str(), "img" | "input")
                        && props.contains_key("children"))
                {
                    return Err(Reason::UnsafeConfig);
                }
                let mapping = side(&host, Some(props)).map_err(|_| Reason::UnknownMapping)?;
                self.nodes.push(Node {
                    call: host.call,
                    tag: host.tag.value,
                    mapping,
                });
                if let Some(child) = props.get("children") {
                    self.visit(child, semantic, depth + 1, fuel, pass)?;
                }
            }
            e if matches!(pass, Pass::Item) && lists::text_choice(e) => {
                self.text_inputs.push(range(e.span()));
            }
            _ => return Err(Reason::UnsupportedChild),
        }
        Ok(())
    }
}

pub(in crate::frontend::hosts) struct Projection {
    trees: Result<[Tree; 2], Failure>,
    pub(in crate::frontend::hosts) list: Option<ListCheck>,
}

#[derive(Serialize)]
struct Switch<'a> {
    prop: Option<&'a str>,
    nodes: Vec<[usize; 2]>,
}

impl Node {
    fn alt_prop<'a>(
        &self,
        index: usize,
        renders: Option<&'a [InitialRender; 2]>,
    ) -> Option<&'a str> {
        let renders = renders?;
        let attr = self.mapping.attributes.first()?;
        if attr.name != "alt" {
            return None;
        }
        let key = renders[index].alt_props.get(&attr.span?)?;
        (!renders.iter().any(|r| r.record_props.contains(key))).then_some(key)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Relation {
    Same,
    Different,
    Undetermined,
}

#[derive(Default, Serialize)]
struct Outcomes {
    equal_mask: Option<usize>,
    different_mask: Option<usize>,
}

impl Outcomes {
    fn observe(&mut self, mask: usize, same: bool) {
        if same {
            &mut self.equal_mask
        } else {
            &mut self.different_mask
        }
        .get_or_insert(mask);
    }

    fn relation(&self) -> Relation {
        match (self.equal_mask, self.different_mask) {
            (Some(_), None) => Relation::Same,
            (None, Some(_)) => Relation::Different,
            _ => Relation::Undetermined,
        }
    }
}

#[derive(Serialize)]
struct Count {
    role: &'static str,
    ranges: [[usize; 2]; 2],
    relation: Relation,
}

#[derive(Serialize)]
struct Checked<'a> {
    sides: &'a [Tree; 2],
    switches: Vec<Switch<'a>>,
    assignments: usize,
    counts: Vec<Count>,
    relation: Relation,
    witnesses: Outcomes,
}

#[derive(Serialize)]
#[serde(untagged)]
enum Outcome<'a> {
    Unsupported { unsupported: Failure },
    Checked(Checked<'a>),
}

#[derive(Serialize)]
pub struct SubtreeCheck<'a>(Outcome<'a>);

impl Projection {
    pub(in crate::frontend::hosts) fn read<'a>(
        pair: [Expr<'a>; 2],
        semantics: [&'a Semantic<'a>; 2],
    ) -> Self {
        let mut trees = [Tree::default(), Tree::default()];
        for (i, tree) in trees.iter_mut().enumerate() {
            let mut pass = Pass::Static;
            if let Err(reason) = tree.visit(pair[i], semantics[i], 0, &mut 128, &mut pass) {
                return Self {
                    trees: Err(Failure {
                        side: i,
                        reason,
                        span: range(pair[i].span()),
                    }),
                    list: matches!(pass, Pass::Found).then(|| ListCheck::read(pair, semantics)),
                };
            }
        }
        Self {
            trees: Ok(trees),
            list: None,
        }
    }

    pub(in crate::frontend::hosts) fn compare<'a>(
        &'a self,
        renders: Option<&'a [InitialRender; 2]>,
    ) -> SubtreeCheck<'a> {
        let result = self
            .trees
            .as_ref()
            .map_err(|e| *e)
            .and_then(|trees| evaluate(trees, renders));
        SubtreeCheck(match result {
            Ok(check) => Outcome::Checked(check),
            Err(unsupported) => Outcome::Unsupported { unsupported },
        })
    }
}

fn evaluate<'a>(
    sides: &'a [Tree; 2],
    renders: Option<&'a [InitialRender; 2]>,
) -> Result<Checked<'a>, Failure> {
    let mut switches: Vec<Switch> = Vec::new();
    let mut bits = [[0; MAX_HOSTS]; 2];
    for (i, tree) in sides.iter().enumerate() {
        for (j, node) in tree.nodes.iter().enumerate() {
            if node.mapping.possible.len() == 1 {
                continue;
            }
            let prop = node.alt_prop(i, renders);
            let index = switches
                .iter()
                .position(|s| prop.is_some() && s.prop == prop)
                .unwrap_or(switches.len());
            if index >= 8 {
                return Err(Failure {
                    side: i,
                    reason: Reason::Budget,
                    span: node.call,
                });
            }
            if index == switches.len() {
                switches.push(Switch {
                    prop,
                    nodes: vec![],
                });
            }
            switches[index].nodes.push([i, j]);
            bits[i][j] = 1usize << index;
        }
    }
    let assignments = 1usize << switches.len();
    let mut witnesses = Outcomes::default();
    let mut by_role = ROLES.map(|_| Outcomes::default());
    let mut ranges = [[[usize::MAX, 0]; 2]; ROLES.len()];
    for mask in 0..assignments {
        let mut counts = [[0; ROLES.len()]; 2];
        for (i, tree) in sides.iter().enumerate() {
            for (j, node) in tree.nodes.iter().enumerate() {
                let selected = usize::from(mask & bits[i][j] != 0);
                if let Some(role) = node.mapping.possible[selected] {
                    let slot = ROLES.iter().position(|&r| r == role).expect("mapped role");
                    counts[i][slot] += 1;
                }
            }
        }
        witnesses.observe(mask, counts[0] == counts[1]);
        for (slot, limits) in ranges.iter_mut().enumerate() {
            by_role[slot].observe(mask, counts[0][slot] == counts[1][slot]);
            for (i, [lo, hi]) in limits.iter_mut().enumerate() {
                *lo = (*lo).min(counts[i][slot]);
                *hi = (*hi).max(counts[i][slot]);
            }
        }
    }
    let counts = ranges
        .into_iter()
        .enumerate()
        .filter(|(_, r)| r[0][1] + r[1][1] > 0)
        .map(|(i, ranges)| Count {
            role: ROLES[i],
            ranges,
            relation: by_role[i].relation(),
        })
        .collect();
    Ok(Checked {
        sides,
        switches,
        assignments,
        counts,
        relation: witnesses.relation(),
        witnesses,
    })
}
