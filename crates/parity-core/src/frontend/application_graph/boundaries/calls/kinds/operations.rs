use super::{Evaluation, Expression, Frame, Kind, Semantic, Term, UNKNOWN, bytes};
use oxc_ast::ast::{CallExpression, NewExpression, StaticMemberExpression};

fn unbound<'a>(sem: &Semantic<'_>, e: &'a Expression<'a>) -> Option<&'a str> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    sem.scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()
        .is_none()
        .then(|| id.name.as_str())
}

pub(super) fn constructor(sem: &Semantic<'_>, n: &NewExpression<'_>) -> Option<Term> {
    let kind = match unbound(sem, &n.callee)? {
        "Set" => "set",
        "Map" => "map",
        "WeakSet" => "weak_set",
        "WeakMap" => "weak_map",
        "Promise" => "promise",
        "Date" => "date",
        "RegExp" => "regexp",
        "Array" => "array",
        "ArrayBuffer" => "array_buffer",
        "Uint8Array" | "Uint8ClampedArray" | "Int8Array" | "Int16Array" | "Uint16Array"
        | "Int32Array" | "Uint32Array" | "Float32Array" | "Float64Array" | "BigInt64Array"
        | "BigUint64Array" => "typed_array",
        "URL" => return Some(Term::Browser(bytes(n.span), "url")),
        "Blob" => return Some(Term::Browser(bytes(n.span), "blob")),
        "Worker" => return Some(Term::Browser(bytes(n.span), "worker")),
        _ => return None,
    };
    Some(Term::Global(bytes(n.span), kind))
}

pub(super) fn browser(sem: &Semantic<'_>, c: &CallExpression<'_>) -> Option<Term> {
    let key = match c.callee.without_parentheses() {
        Expression::StaticMemberExpression(m) if !m.optional => {
            match (unbound(sem, &m.object)?, m.property.name.as_str()) {
                ("window" | "globalThis", key) => key,
                ("performance", "now") => return Some(Term::Browser(bytes(c.span), "number")),
                ("URL", "createObjectURL") | ("crypto", "randomUUID") => {
                    return Some(Term::Browser(bytes(c.span), "string"));
                }
                _ => return None,
            }
        }
        e => unbound(sem, e)?,
    };
    let ty = match key {
        "requestAnimationFrame" | "requestIdleCallback" | "setTimeout" | "setInterval" => "number",
        "confirm" => "boolean",
        "atob" | "btoa" => "string",
        _ => return None,
    };
    Some(Term::Browser(bytes(c.span), ty))
}

pub(super) fn constant(sem: &Semantic<'_>, m: &StaticMemberExpression<'_>) -> Option<Term> {
    matches!(
        (unbound(sem, &m.object)?, m.property.name.as_str()),
        (
            "Number",
            "EPSILON"
                | "MAX_VALUE"
                | "MIN_VALUE"
                | "MAX_SAFE_INTEGER"
                | "MIN_SAFE_INTEGER"
                | "NaN"
                | "POSITIVE_INFINITY"
                | "NEGATIVE_INFINITY"
        ) | (
            "Math",
            "E" | "LN10" | "LN2" | "LOG10E" | "LOG2E" | "PI" | "SQRT1_2" | "SQRT2"
        )
    )
    .then(|| Term::Global(bytes(m.span), "number"))
}

fn primitive(receiver: Kind, member: &str) -> Option<Kind> {
    match (receiver, member) {
        ("number" | "boolean" | "string" | "bigint", "toString")
        | ("number", "toFixed" | "toExponential" | "toPrecision")
        | (
            "string",
            "charAt" | "concat" | "normalize" | "padEnd" | "padStart" | "repeat" | "slice"
            | "substring" | "toLowerCase" | "toUpperCase" | "trim" | "trimEnd" | "trimStart",
        ) => Some("string"),
        ("string", "charCodeAt" | "indexOf" | "lastIndexOf" | "localeCompare") => Some("number"),
        ("string", "includes" | "endsWith" | "startsWith") => Some("boolean"),
        _ => None,
    }
}

fn collection(receiver: Kind, member: &str) -> Option<Kind> {
    match (receiver, member) {
        (
            "array",
            "map" | "filter" | "slice" | "concat" | "flat" | "flatMap" | "toReversed" | "toSorted"
            | "toSpliced" | "with" | "splice" | "reverse" | "sort" | "fill" | "copyWithin",
        ) => Some("array"),
        ("array", "join") => Some("string"),
        (
            "array",
            "findIndex" | "findLastIndex" | "indexOf" | "lastIndexOf" | "push" | "unshift",
        ) => Some("number"),
        ("array", "some" | "every" | "includes") => Some("boolean"),
        _ => None,
    }
}

impl Evaluation<'_> {
    pub(super) fn method(
        &mut self,
        path: &str,
        method: &super::lower::Method,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        let receiver = self.eval(path, &method.receiver, frame, depth + 1)?;
        if let Some(ty) = primitive(receiver, &method.name) {
            return Ok(ty);
        }
        if let Some(ty) = collection(receiver, &method.name)
            && self.sites.modules[path]
                .profile
                .is_some_and(|p| p.standard_collections)
            && self.record(path, method.span, "collection")?
        {
            return Ok(ty);
        }
        Ok(UNKNOWN)
    }
}
