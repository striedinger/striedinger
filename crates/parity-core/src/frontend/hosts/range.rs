mod effect;

use super::{Bytes, Expr, HostChange, Literal, Props, Step, range};
use crate::frontend::emitted_jsx::element;
use num_traits::ToPrimitive;
use oxc_ast::ast::{Expression, Function};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum Owner {
    Parent,
    Child,
}

#[derive(Serialize)]
pub struct RangeWrite {
    #[serde(skip)]
    pub(super) source_hashes: [String; 2],
    #[serde(skip)]
    pub replay: Option<effect::replay::Replay>,
    role: String,
    initial: u16,
    maximum: u16,
    sites: [Site; 2],
    probes: [Probe; 2],
}

#[derive(Serialize)]
struct Site {
    owner: Owner,
    control: Bytes,
    attached: Bytes,
    effect: effect::Link,
}

#[derive(Serialize)]
struct Probe {
    write: u16,
    observed: [u16; 2],
}

#[derive(PartialEq)]
struct Domain {
    role: String,
    initial: u16,
    maximum: u16,
}

fn number(props: &Props<'_>, key: &str) -> Option<u16> {
    let Expression::NumericLiteral(n) = props.get(key)?.without_parentheses() else {
        return None;
    };
    if n.value.fract() != 0.0 {
        return None;
    }
    n.value.to_u16()
}

fn control(tag: &str, props: &Props<'_>) -> Option<(Owner, Domain)> {
    let (owner, role, initial, maximum) = match tag {
        "span" | "div" => {
            let role = Literal::read(props.get("role")?)?.value;
            if !matches!(role.as_str(), "meter" | "progressbar")
                || number(props, "aria-valuemin")? != 0
            {
                return None;
            }
            (
                Owner::Parent,
                role,
                number(props, "aria-valuenow")?,
                number(props, "aria-valuemax")?,
            )
        }
        "meter" | "progress" => {
            if props.contains_key("role")
                || props.contains_key("aria-valuenow")
                || (props.contains_key("min") && (tag == "progress" || number(props, "min")? != 0))
            {
                return None;
            }
            let role = if tag == "meter" {
                "meter"
            } else {
                "progressbar"
            };
            (
                Owner::Child,
                role.to_owned(),
                number(props, "value")?,
                number(props, "max")?,
            )
        }
        _ => return None,
    };
    (maximum > 0 && initial <= maximum).then_some((
        owner,
        Domain {
            role,
            initial,
            maximum,
        },
    ))
}

fn host<'a>(semantic: &'a Semantic<'a>, e: Expr<'a>) -> Option<(String, Props<'a>)> {
    let (tag, fields) = element(semantic, e)?;
    if fields.keys().any(|k| {
        !matches!(
            *k,
            "className"
                | "style"
                | "children"
                | "aria-label"
                | "role"
                | "ref"
                | "aria-valuenow"
                | "aria-valuemin"
                | "aria-valuemax"
                | "value"
                | "min"
                | "max"
                | "id"
        )
    }) {
        return None;
    }
    Some((Literal::read(tag)?.value, fields))
}

fn parent<'a>(semantic: &'a Semantic<'a>, mut e: Expr<'a>, path: &[Step]) -> Option<Expr<'a>> {
    for step in path {
        e = match step {
            Step::Children => {
                let (tag, fields) = host(semantic, e)?;
                if !matches!(tag.as_str(), "div" | "span") {
                    return None;
                }
                *fields.get("children")?
            }
            Step::Index(i) => {
                let Expression::ArrayExpression(a) = e.without_parentheses() else {
                    return None;
                };
                a.elements.get(*i)?.as_expression()?
            }
            _ => return None,
        };
    }
    Some(e.without_parentheses())
}

fn site<'a>(
    semantic: &'a Semantic<'a>,
    f: &'a Function<'a>,
    root: Expr<'a>,
    path: &[Step],
    target: Bytes,
) -> Option<(Site, Domain)> {
    let node = parent(semantic, root, path)?;
    let (tag, fields) = host(semantic, node)?;
    if !matches!(tag.as_str(), "div" | "span") || range(node.span()) != target {
        return None;
    }
    let child = fields.get("children")?.without_parentheses();
    let (attached, owner, observed, domain) = if fields.contains_key("role") {
        let (owner, domain) = control(&tag, &fields)?;
        (child, owner, target, domain)
    } else {
        let Expression::ArrayExpression(a) = child else {
            return None;
        };
        let [first, second] = a.elements.as_slice() else {
            return None;
        };
        let mut items = [
            first.as_expression()?.without_parentheses(),
            second.as_expression()?.without_parentheses(),
        ];
        if !matches!(host(semantic, items[0])?.0.as_str(), "meter" | "progress") {
            items.swap(0, 1);
        }
        let (tag, fields) = host(semantic, items[0])?;
        let (owner, domain) = control(&tag, &fields)?;
        if owner != Owner::Child {
            return None;
        }
        (items[1], owner, range(items[0].span()), domain)
    };
    let (kind, props) = host(semantic, attached)?;
    if !matches!(kind.as_str(), "div" | "span") {
        return None;
    }
    let link = effect::link(semantic, f, props.get("ref")?)?;
    Some((
        Site {
            owner,
            control: observed,
            attached: range(attached.span()),
            effect: link,
        },
        domain,
    ))
}

pub(super) fn compare<'a>(
    change: &HostChange,
    functions: [&'a Function<'a>; 2],
    roots: [Expr<'a>; 2],
    semantics: [&'a Semantic<'a>; 2],
    sources: [&str; 2],
    fuel: &mut u32,
) -> Option<RangeWrite> {
    if !change.hosts.iter().any(|host| matches!(&host.role,super::Role::Literal(value) if matches!(value.value.as_str(),"meter"|"progressbar"))) {
        return None;
    }
    let inspect = |i: usize| {
        site(
            semantics[i],
            functions[i],
            roots[i],
            &change.path,
            change.hosts[i].call,
        )
    };
    let (a, domain) = inspect(0)?;
    let (b, other) = inspect(1)?;
    if domain != other || a.owner == b.owner || !a.effect.matches(&b.effect, sources) {
        return None;
    }
    let probes = [0, domain.maximum].map(|write| Probe {
        write,
        observed: [a.owner, b.owner].map(|owner| {
            if owner == Owner::Parent {
                write
            } else {
                domain.initial
            }
        }),
    });
    let sites = [a, b];
    let replay = effect::replay::run(
        &sites,
        &domain,
        functions,
        roots,
        semantics,
        change.initial_render.as_deref()?,
        fuel,
    );
    Some(RangeWrite {
        source_hashes: sources.map(|source| crate::sha256(source.as_bytes())),
        role: domain.role,
        initial: domain.initial,
        maximum: domain.maximum,
        sites,
        replay,
        probes,
    })
}
