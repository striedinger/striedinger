mod subtree;
use super::{Bytes, Host, Props, Role, range};
use oxc_ast::ast::Expression;
use oxc_span::GetSpan;
use serde::Serialize;
pub(in crate::frontend::hosts) use subtree::Projection;
pub use subtree::{ListCheck, MappedReturn, SubtreeCheck, VisitCheck};

#[derive(Serialize)]
pub struct RoleCheck(Outcome);

#[derive(Serialize)]
#[serde(tag = "relation", rename_all = "snake_case")]
enum Outcome {
    Same { sides: [Side; 2] },
    Different { sides: [Side; 2] },
    Undetermined { sides: [Side; 2] },
    Unsupported { side: usize, reason: Reason },
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Reason {
    UnknownProps,
    UnknownRole,
    UnsupportedTag,
    AttributeConflict,
    UnsupportedInputType,
}

#[derive(Serialize)]
struct Side {
    basis: Basis,
    possible: Vec<Option<&'static str>>,
    attributes: Vec<Attribute>,
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Basis {
    Explicit,
    Implicit,
    Unmapped,
}

#[derive(Serialize)]
struct Attribute {
    name: &'static str,
    state: State,
    span: Option<Bytes>,
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum State {
    Absent,
    Empty,
    Nonempty,
    Dynamic,
}

fn attribute(props: &Props<'_>, name: &'static str) -> Attribute {
    let Some(value) = props.get(name) else {
        return Attribute {
            name,
            state: State::Absent,
            span: None,
        };
    };
    let state = match value.without_parentheses() {
        Expression::StringLiteral(s) if s.value.is_empty() => State::Empty,
        Expression::StringLiteral(_) => State::Nonempty,
        _ => State::Dynamic,
    };
    Attribute {
        name,
        state,
        span: Some(range(value.span())),
    }
}

const TAGS: [&str; 17] = [
    "canvas", "div", "span", "fieldset", "button", "dialog", "figure", "output", "meter",
    "progress", "tr", "label", "search", "picture", "section", "img", "input",
];
const ROLES: [&str; 22] = [
    "button",
    "checkbox",
    "dialog",
    "figure",
    "generic",
    "grid",
    "group",
    "img",
    "listbox",
    "meter",
    "presentation",
    "progressbar",
    "radio",
    "radiogroup",
    "region",
    "row",
    "search",
    "slider",
    "status",
    "textbox",
    "alert",
    "heading",
];

fn side(host: &Host, props: Option<&Props<'_>>) -> Result<Side, Reason> {
    let tag = host.tag.value.as_str();
    if !TAGS.contains(&tag) {
        return Err(Reason::UnsupportedTag);
    }
    let props = props.ok_or(Reason::UnknownProps)?;
    if props.keys().any(|key| {
        key.eq_ignore_ascii_case("is")
            || ["role", "alt", "aria-label", "aria-labelledby", "type"]
                .into_iter()
                .any(|k| *key != k && key.eq_ignore_ascii_case(k))
    }) {
        return Err(Reason::AttributeConflict);
    }
    match &host.role {
        Role::Unknown => return Err(Reason::UnknownRole),
        Role::Literal(lit) => {
            let role = ROLES
                .into_iter()
                .find(|&name| name == lit.value)
                .ok_or(Reason::UnknownRole)?;
            return Ok(Side {
                basis: Basis::Explicit,
                possible: vec![Some(role)],
                attributes: vec![],
            });
        }
        Role::Absent => {}
    }
    let mut attributes = vec![];
    let possible = match tag {
        "section" => {
            attributes.extend([
                attribute(props, "aria-label"),
                attribute(props, "aria-labelledby"),
            ]);
            if attributes.iter().any(|a| a.state == State::Nonempty) {
                vec![Some("region")]
            } else if attributes.iter().any(|a| a.state == State::Dynamic) {
                vec![Some("generic"), Some("region")]
            } else {
                vec![Some("generic")]
            }
        }
        "img" => {
            let alt = attribute(props, "alt");
            let state = alt.state;
            attributes.push(alt);
            match state {
                State::Absent | State::Nonempty => vec![Some("img")],
                State::Empty => vec![Some("presentation")],
                State::Dynamic => vec![Some("img"), Some("presentation")],
            }
        }
        "input" => {
            if !matches!(props.get("type").map(|e| e.without_parentheses()),Some(Expression::StringLiteral(s)) if s.value=="range")
            {
                return Err(Reason::UnsupportedInputType);
            }
            attributes.push(attribute(props, "type"));
            vec![Some("slider")]
        }
        "div" | "span" => vec![Some("generic")],
        "button" => vec![Some("button")],
        "fieldset" => vec![Some("group")],
        "figure" => vec![Some("figure")],
        "output" => vec![Some("status")],
        "meter" => vec![Some("meter")],
        "progress" => vec![Some("progressbar")],
        "dialog" => vec![Some("dialog")],
        "tr" => vec![Some("row")],
        "label" | "canvas" | "picture" | "search" => vec![None],
        _ => return Err(Reason::UnsupportedTag),
    };
    let basis = if possible == [None] {
        Basis::Unmapped
    } else {
        Basis::Implicit
    };
    Ok(Side {
        basis,
        possible,
        attributes,
    })
}

pub(super) fn compare(hosts: [&Host; 2], props: [Option<&Props<'_>>; 2]) -> RoleCheck {
    let a = match side(hosts[0], props[0]) {
        Ok(s) => s,
        Err(reason) => return RoleCheck(Outcome::Unsupported { side: 0, reason }),
    };
    let b = match side(hosts[1], props[1]) {
        Ok(s) => s,
        Err(reason) => return RoleCheck(Outcome::Unsupported { side: 1, reason }),
    };
    let mut equal = false;
    let mut different = false;
    for x in &a.possible {
        for y in &b.possible {
            equal |= x == y;
            different |= x != y;
        }
    }
    let sides = [a, b];
    RoleCheck(if !different {
        Outcome::Same { sides }
    } else if !equal {
        Outcome::Different { sides }
    } else {
        Outcome::Undetermined { sides }
    })
}
