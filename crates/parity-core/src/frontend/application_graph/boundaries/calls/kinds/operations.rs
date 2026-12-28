use super::{Evaluation, Expression, Frame, Kind, Semantic, Term, UNKNOWN, bytes};
use oxc_ast::ast::{CallExpression, NewExpression, StaticMemberExpression};
use oxc_span::GetSpan;

pub(super) fn unbound<'a>(sem: &Semantic<'_>, e: &'a Expression<'a>) -> Option<&'a str> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    sem.scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()
        .is_none()
        .then(|| id.name.as_str())
}

pub(super) fn typed_array(name: &str) -> bool {
    matches!(
        name,
        "Uint8Array"
            | "Uint8ClampedArray"
            | "Int8Array"
            | "Int16Array"
            | "Uint16Array"
            | "Int32Array"
            | "Uint32Array"
            | "Float32Array"
            | "Float64Array"
            | "BigInt64Array"
            | "BigUint64Array"
            | "Float16Array"
    )
}

pub(super) fn constructor(sem: &Semantic<'_>, n: &NewExpression<'_>) -> Option<Term> {
    if let Expression::StaticMemberExpression(m) = n.callee.without_parentheses()
        && !m.optional
        && unbound(sem, &m.object) == Some("Intl")
    {
        let kind = match m.property.name.as_str() {
            "DateTimeFormat" => "intl_date_time_format",
            "ListFormat" => "intl_list_format",
            "Segmenter" => "intl_segmenter",
            _ => return None,
        };
        return Some(Term::Global(bytes(n.span), kind));
    }
    let kind = match unbound(sem, &n.callee)? {
        "Set" => "set",
        "Map" => "map",
        "WeakSet" => "weak_set",
        "WeakMap" => "weak_map",
        "Promise" => "promise",
        "Date" => "date",
        "DataView" => "data_view",
        "Audio" | "Image" => return Some(Term::Browser(bytes(n.span), "dom_element")),
        "CompressionStream" | "DecompressionStream" | "TextEncoderStream" => {
            return Some(Term::Transform(bytes(n.span), "typed_array"));
        }
        "TextDecoderStream" => return Some(Term::Transform(bytes(n.span), "string")),
        "AudioContext" => return Some(Term::Browser(bytes(n.span), "audio_context")),
        "OffscreenCanvas" => return Some(Term::Browser(bytes(n.span), "offscreen_canvas")),
        "RegExp" => "regexp",
        "Array" => "array",
        "ArrayBuffer" => "array_buffer",
        name if typed_array(name) => "typed_array",
        "URL" => return Some(Term::Browser(bytes(n.span), "url")),
        "Blob" => return Some(Term::Browser(bytes(n.span), "blob")),
        "Worker" => return Some(Term::Browser(bytes(n.span), "worker")),
        _ => return None,
    };
    Some(Term::Global(bytes(n.span), kind))
}

pub(super) fn typed(
    sem: &Semantic<'_>,
    e: &Expression<'_>,
    index: Option<&Expression<'_>>,
) -> Option<Term> {
    let (ctor, browser) = match e.without_parentheses() {
        Expression::NewExpression(c) if index.is_some() => (c, false),
        Expression::CallExpression(c) if !c.optional => {
            let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
                return None;
            };
            if m.optional
                || m.property.name != "getRandomValues"
                || unbound(sem, &m.object)? != "crypto"
            {
                return None;
            }
            let [arg] = c.arguments.as_slice() else {
                return None;
            };
            let Expression::NewExpression(n) = arg.as_expression()?.without_parentheses() else {
                return None;
            };
            (n, true)
        }
        _ => return None,
    };
    let element = match unbound(sem, &ctor.callee)? {
        "Uint8Array" | "Uint8ClampedArray" | "Int8Array" | "Uint16Array" | "Int16Array"
        | "Uint32Array" | "Int32Array" => "number",
        "BigInt64Array" | "BigUint64Array" => "bigint",
        "Float32Array" | "Float64Array" if !browser => "number",
        _ => return None,
    };
    let kind = if let Some(key) = index {
        let Expression::NumericLiteral(i) = key.without_parentheses() else {
            return None;
        };
        let [arg] = ctor.arguments.as_slice() else {
            return None;
        };
        let Expression::NumericLiteral(n) = arg.as_expression()?.without_parentheses() else {
            return None;
        };
        if !(i.value >= 0.0
            && i.value.fract() == 0.0
            && i.value < n.value
            && n.value.fract() == 0.0
            && n.value <= 9_007_199_254_740_991.0)
        {
            return None;
        }
        element
    } else {
        "typed_array"
    };
    Some(if browser {
        Term::Random(bytes(e.span()), kind)
    } else {
        Term::Global(bytes(e.span()), kind)
    })
}

pub(super) fn web_result(sem: &Semantic<'_>, value: &Expression<'_>) -> Option<Kind> {
    let Expression::CallExpression(call) = value.without_parentheses() else {
        return None;
    };
    if call.optional {
        return None;
    }
    if unbound(sem, &call.callee) == Some("fetch") {
        return Some("fetch_response");
    }
    if unbound(sem, &call.callee) == Some("createImageBitmap") {
        return Some("image_bitmap");
    }
    let Expression::StaticMemberExpression(method) = call.callee.without_parentheses() else {
        return None;
    };
    if !method.optional
        && unbound(sem, &method.object) == Some("Notification")
        && method.property.name == "requestPermission"
        && call.arguments.is_empty()
    {
        return Some("string");
    }
    let Expression::StaticMemberExpression(devices) = method.object.without_parentheses() else {
        return None;
    };
    if method.optional
        || devices.optional
        || devices.property.name != "mediaDevices"
        || unbound(sem, &devices.object)? != "navigator"
    {
        return None;
    }
    match method.property.name.as_str() {
        "enumerateDevices" if call.arguments.is_empty() => Some("array"),
        "getUserMedia" | "getDisplayMedia" => Some("media_stream"),
        _ => None,
    }
}

pub(super) fn browser(sem: &Semantic<'_>, c: &CallExpression<'_>) -> Option<Term> {
    let key = match c.callee.without_parentheses() {
        Expression::StaticMemberExpression(m) if !m.optional => {
            if let Some(term) =
                super::web::audio(sem, c, m).or_else(|| super::web::nullable(sem, c, m))
            {
                return Some(term);
            }
            if let Expression::NewExpression(n) = m.object.without_parentheses() {
                let ty = match (unbound(sem, &n.callee)?, m.property.name.as_str()) {
                    ("TextEncoder", "encode") => "typed_array",
                    ("TextDecoder", "decode") => "string",
                    ("Date", "getTime") => return Some(Term::Global(bytes(c.span), "number")),
                    _ => return None,
                };
                return Some(Term::Browser(bytes(c.span), ty));
            }
            match (unbound(sem, &m.object)?, m.property.name.as_str()) {
                ("window" | "globalThis", key) => key,
                ("document", "createElement")
                    if let [arg] = c.arguments.as_slice()
                        && let Some(Expression::StringLiteral(tag)) = arg.as_expression()
                        && matches!(
                            tag.value.as_str(),
                            Some(
                                "canvas"
                                    | "audio"
                                    | "video"
                                    | "img"
                                    | "div"
                                    | "span"
                                    | "a"
                                    | "input"
                            )
                        ) =>
                {
                    return Some(Term::Browser(bytes(c.span), "dom_element"));
                }
                ("Translator" | "LanguageDetector", "create" | "availability") => {
                    return Some(Term::Browser(bytes(c.span), "promise"));
                }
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

pub(super) fn primitive(receiver: Kind, member: &str) -> Option<Kind> {
    match (receiver, member) {
        ("number" | "boolean" | "string" | "bigint", "toString" | "toLocaleString")
        | ("number", "toFixed" | "toExponential" | "toPrecision")
        | (
            "string",
            "charAt" | "concat" | "toWellFormed" | "normalize" | "padEnd" | "padStart" | "repeat"
            | "slice" | "substring" | "toLowerCase" | "toUpperCase" | "trim" | "trimEnd"
            | "trimStart",
        ) => Some("string"),
        ("string", "charCodeAt" | "indexOf" | "lastIndexOf" | "localeCompare") => Some("number"),
        ("string", "includes" | "endsWith" | "startsWith" | "isWellFormed") => Some("boolean"),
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
        (
            "typed_array",
            "slice" | "subarray" | "filter" | "map" | "toReversed" | "toSorted" | "with"
            | "reverse" | "sort" | "fill" | "copyWithin",
        ) => Some("typed_array"),
        ("array" | "typed_array", "join") => Some("string"),
        ("array" | "typed_array", "findIndex" | "findLastIndex" | "indexOf" | "lastIndexOf")
        | (
            "data_view",
            "getInt8" | "getInt16" | "getInt32" | "getUint8" | "getUint16" | "getUint32"
            | "getFloat16" | "getFloat32" | "getFloat64",
        )
        | ("array", "push" | "unshift") => Some("number"),
        ("data_view", "getBigInt64" | "getBigUint64") => Some("bigint"),
        ("array" | "typed_array", "some" | "every" | "includes") => Some("boolean"),
        _ => None,
    }
}

impl Evaluation<'_> {
    pub(super) fn numeric(&mut self, path: &str, term: &Term, depth: u8) -> Result<bool, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(false);
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("numeric result budget exceeded")?;
        if term.numeric() {
            return Ok(true);
        }
        match term {
            Term::Value("number" | "bigint") => Ok(true),
            Term::Operator("join" | "&&" | "||" | "??" | "+", pair) => {
                Ok(self.numeric(path, &pair.0, depth + 1)?
                    && self.numeric(path, &pair.1, depth + 1)?)
            }
            Term::Reference(slot) | Term::Call(slot, _) => {
                let module = &self.sites.modules[path];
                let (owner, id) = if module.imports.contains_key(slot) {
                    let Some(pair) = self.sites.locate(path, *slot, self.index, self.budget)?
                    else {
                        return Ok(false);
                    };
                    pair
                } else {
                    (path, *slot)
                };
                let provider = &self.sites.modules[owner];
                if matches!(term, Term::Reference(_)) {
                    let Some((span, expr)) = provider.defs.constants.get(&id) else {
                        return Ok(false);
                    };
                    return Ok(self.record(owner, *span, "binding")?
                        && self.numeric(owner, expr, depth + 1)?);
                }
                let Some(summary) = provider.defs.functions.get(&id) else {
                    return Ok(false);
                };
                if summary.asynchronous
                    || !self.record(owner, provider.functions[&id].0, "return")?
                {
                    return Ok(false);
                }
                for exit in &summary.exits {
                    if !self.numeric(owner, exit, depth + 1)? {
                        return Ok(false);
                    }
                }
                Ok(!summary.exits.is_empty())
            }
            _ => Ok(false),
        }
    }

    pub(super) fn search_safe(
        &mut self,
        path: &str,
        method: &super::lower::Method,
        depth: u8,
    ) -> Result<bool, String> {
        Ok(method.plain_search
            && (!method.named_search
                || (self.sites.modules[path]
                    .profile
                    .is_some_and(|p| p.standard_globals)
                    && self.receiver_kind(path, &method.receiver, &Frame::default(), depth)?
                        == "string"
                    && self.record(path, method.span, "global")?)))
    }

    pub(super) fn receiver_kind(
        &mut self,
        path: &str,
        t: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if let Term::Reference(slot) = t
            && let Some(&(span, d)) = self.sites.modules[path].defs.nullable.get(slot)
            && self.record(path, span, "state")?
        {
            return Ok(d.payload.unwrap_or(UNKNOWN));
        }
        self.eval(path, t, frame, depth + 1)
    }

    pub(super) fn metadata(
        &mut self,
        path: &str,
        span: super::Range,
        inner: &Term,
        key: &str,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if let Some(kind) = self.container_read(path, span)? {
            return Ok(kind);
        }
        let receiver = self.receiver_kind(path, inner, frame, depth)?;
        if key == "length" && matches!(receiver, "array" | "string") {
            return Ok("number");
        }
        if matches!(
            (receiver, key),
            ("typed_array", "length" | "byteLength" | "byteOffset")
                | ("array_buffer", "byteLength")
                | ("data_view", "byteLength" | "byteOffset")
                | ("set" | "map", "size")
        ) && self.sites.modules[path]
            .profile
            .is_some_and(|p| p.standard_collections)
            && self.record(path, span, "collection")?
        {
            return Ok("number");
        }
        let field = if let Term::Reference(slot) = inner {
            self.project(path, *slot, key, frame, depth)?
        } else {
            self.project_result(path, inner, key, None, frame, depth + 1)?
        };
        if field != UNKNOWN {
            return Ok(field);
        }
        self.trace_value(
            path,
            inner,
            &[super::origins::Part::Field(key.to_owned())],
            frame,
            depth + 1,
        )
    }

    pub(super) fn method(
        &mut self,
        path: &str,
        method: &super::lower::Method,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if self.sites.modules[path]
            .defs
            .closed
            .targets
            .contains_key(&method.span)
        {
            return Ok(self
                .method_result(path, method.span)?
                .only()
                .unwrap_or(UNKNOWN));
        }
        if let Some(kind) = self.container_read(path, method.span)? {
            return Ok(kind);
        }
        if matches!(method.name.as_str(), "reduce" | "reduceRight") {
            return Ok(self
                .fold_values(path, method, frame, depth)?
                .domain()
                .only()
                .unwrap_or(UNKNOWN));
        }
        let receiver = self.receiver_kind(path, &method.receiver, frame, depth)?;
        if receiver == "promise"
            && matches!(method.name.as_str(), "then" | "catch" | "finally")
            && self.sites.modules[path]
                .profile
                .is_some_and(|p| p.standard_globals)
            && match &method.receiver {
                Term::Promise(_) => true,
                Term::Reference(_) => self.sites.modules[path].defs.chains.contains(&method.span),
                Term::Call(slot, _) => self
                    .sites
                    .locate(path, *slot, self.index, self.budget)?
                    .is_some_and(|(owner, id)| {
                        self.sites.modules[owner].defs.asynchronous.contains(&id)
                    }),
                _ => false,
            }
            && self.record(path, method.span, "global")?
        {
            return Ok("promise");
        }
        if receiver == "string"
            && matches!(
                method.name.as_str(),
                "replace" | "replaceAll" | "split" | "search"
            )
            && self.search_safe(path, method, depth)?
        {
            match method.name.as_str() {
                "replace" | "replaceAll" => return Ok("string"),
                "split" => return Ok("array"),
                "search" => return Ok("number"),
                _ => (),
            }
        }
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
        self.factory_method(path, method, frame, depth)
    }
}

impl Evaluation<'_> {
    pub(super) fn random_result(
        &mut self,
        path: &str,
        span: super::Range,
        output: Kind,
    ) -> Result<Kind, String> {
        Ok(
            if self.sites.modules[path]
                .profile
                .is_some_and(|p| p.browser_globals && p.standard_globals)
                && self.record(path, span, "global")?
                && self.record(path, span, "browser")?
            {
                output
            } else {
                UNKNOWN
            },
        )
    }
}
