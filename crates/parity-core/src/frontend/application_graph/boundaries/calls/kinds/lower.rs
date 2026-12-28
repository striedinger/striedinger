use super::{Expression, Kind, Range, Semantic, Statement, UNKNOWN, bytes, read, state};
use oxc_ast::ast::CallExpression;
use oxc_span::GetSpan;

#[derive(Clone)]
pub(in crate::frontend::application_graph::boundaries) struct Query {
    pub(in crate::frontend::application_graph::boundaries) previous: Option<u32>,
    pub(super) op: Kind,
    pub(super) term: Term,
}

#[derive(Clone)]
pub(super) enum Term {
    Value(Kind),
    Construct(Range, u32),
    Text(String),
    FreshArray(Range, Vec<Self>),
    Factory(Range),
    PartialRecord(Range, Box<super::props::Config>),
    Local(u32, Kind),
    Host(Range),
    FreshRecord(Range, Box<super::props::Config>),
    Projection(Box<Self>, String),
    Promise(Range),
    Unpack(Range, Box<Self>),
    Tuple(Range, Box<Self>, usize),
    Reference(u32),
    Read(u32, String),
    Tagged(Box<super::variants::Tag>),
    Selected(Box<super::variants::Tag>, String),
    Optional(Range, Box<Self>, String),
    OptionalJoin(Range, Box<Self>),
    LastIndex(Range, u32),
    Index(Range, u32, Box<Self>),
    Column(Range, Option<u32>, String, bool),
    Initializer(u32),
    Action(u32),
    Incoming(Range),
    StreamItem(Range, Box<Self>),
    Transform(Range, Kind),
    Iterated(Box<super::iteration::Iteration>),
    Metadata(Range, Box<Self>, Kind),
    Call(u32, Vec<Self>),
    Operator(Kind, Box<(Self, Self)>),
    Guard(Range, Kind),
    BuiltinTest(Range, u32, Kind),
    MemberOf(Range, u32, u32),
    Await(Box<Self>),
    Then(Range, Box<Self>),
    WebResult(Range, Kind),
    BrowserMaybe(Range, Range, Kind),
    HostProduct(Range, Range, Kind),
    WebPromise(Range, Kind),
    Restricted(Range, u32, Kind),
    Present(Range, u32),
    Exits(Range, Vec<Self>),
    Global(Range, Kind),
    Browser(Range, Kind),
    Random(Range, Kind),
    Method(Box<Method>),
}

#[derive(Clone)]
pub(super) struct Method {
    pub(super) span: Range,
    pub(super) receiver: Term,
    pub(super) arguments: Option<Vec<Term>>,
    pub(super) name: String,
    pub(super) plain_search: bool,
    pub(super) named_search: bool,
    pub(super) split_strings: bool,
}

impl Query {
    pub(in crate::frontend::application_graph::boundaries) fn collection_proposal(
        &self,
    ) -> Option<Kind> {
        let Term::Method(m) = &self.term else {
            return None;
        };
        matches!(
            m.name.as_str(),
            "map" | "flatMap" | "filter" | "split" | "toSorted" | "toReversed" | "concat"
        )
        .then_some("array")
    }

    pub(in crate::frontend::application_graph::boundaries) fn new(
        sem: &Semantic<'_>,
        e: &Expression<'_>,
        slot: Option<u32>,
        op: Kind,
    ) -> Self {
        Self {
            previous: slot,
            op,
            term: Term::lower(sem, e),
        }
    }

    pub(in crate::frontend::application_graph::boundaries) fn unpack(
        sem: &Semantic<'_>,
        target: &oxc_ast::ast::ArrayAssignmentTarget<'_>,
        span: oxc_span::Span,
        slot: u32,
    ) -> Option<Self> {
        use oxc_ast::{AstKind, ast::AssignmentTargetMaybeDefault};
        if target.rest.is_some() || target.elements.len() > 64 {
            return None;
        }
        let AstKind::AssignmentExpression(a) = sem.nodes().parent_kind(target.node_id.get()) else {
            return None;
        };
        let rhs = a.right.without_parentheses();
        if let Expression::CallExpression(call) = rhs
            && !call.optional
            && a.operator.as_str() == "="
            && let term @ Term::Call(..) = Term::lower(sem, rhs)
        {
            let mut index = None;
            for (i, item) in target.elements.iter().enumerate() {
                let Some(AssignmentTargetMaybeDefault::AssignmentTargetIdentifier(id)) = item
                else {
                    return None;
                };
                if id.span == span {
                    index = Some(i);
                }
            }
            return Some(Self {
                previous: Some(slot),
                op: "store",
                term: Term::Tuple(bytes(call.span), Box::new(term), index?),
            });
        }
        let value = if let Expression::CallExpression(call) = rhs {
            let Expression::ArrowFunctionExpression(f) = call.callee.without_parentheses() else {
                return None;
            };
            if f.r#async || call.optional {
                return None;
            }
            f.get_expression()?.without_parentheses()
        } else {
            rhs
        };
        let Expression::ArrayExpression(array) = value else {
            return None;
        };
        if a.operator.as_str() != "="
            || array.elements.len() != target.elements.len()
            || array.elements.iter().any(|el| el.as_expression().is_none())
        {
            return None;
        }
        let mut index = None;
        for (i, item) in target.elements.iter().enumerate() {
            let Some(AssignmentTargetMaybeDefault::AssignmentTargetIdentifier(id)) = item else {
                return None;
            };
            if id.span == span {
                index = Some(i);
            }
        }
        let value = array.elements[index?].as_expression()?;
        let term = if matches!(rhs, Expression::CallExpression(_)) {
            let Expression::CallExpression(c) = value.without_parentheses() else {
                return None;
            };
            let term @ Term::Guard(..) = immediate(sem, c)? else {
                return None;
            };
            term
        } else {
            Term::lower(sem, value)
        };
        Some(Self {
            previous: Some(slot),
            op: "=",
            term: Term::Unpack(bytes(array.span), Box::new(term)),
        })
    }

    pub(in crate::frontend::application_graph::boundaries) fn callback(
        sem: &Semantic<'_>,
        expr: &Expression<'_>,
        initializer: bool,
    ) -> Option<Self> {
        use oxc_ast::ast::BindingPattern;
        use oxc_span::GetSpan;
        let (params, body) = match expr.without_parentheses() {
            Expression::ArrowFunctionExpression(f) if !f.r#async => {
                (&f.params, f.get_function_body())
            }
            Expression::FunctionExpression(f) if !f.r#async && !f.generator => {
                (&f.params, f.body.as_deref())
            }
            _ => return None,
        };
        if params.rest.is_some() {
            return None;
        }
        let previous = match params.items.as_slice() {
            [] => None,
            [p] if !initializer && p.initializer.is_none() => {
                let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                    return None;
                };
                Some(super::stable(sem.scoping(), id)?)
            }
            _ => return None,
        };
        if let Expression::ArrowFunctionExpression(f) = expr.without_parentheses()
            && let Some(e) = f.get_expression()
        {
            return Some(Self::new(sem, e, previous, "="));
        }
        let mut exits = vec![];
        if !block(sem, &body?.statements, &mut exits, 0, &mut 128)? || exits.is_empty() {
            return None;
        }
        Some(Self {
            previous,
            op: "=",
            term: Term::Exits(bytes(expr.span()), exits),
        })
    }

    pub(in crate::frontend::application_graph::boundaries) fn fulfillment(
        sem: &Semantic<'_>,
        c: &CallExpression<'_>,
        span: oxc_span::Span,
    ) -> Option<Self> {
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        if c.optional
            || m.optional
            || m.property.name != "then"
            || c.arguments.first()?.as_expression()?.span() != span
        {
            return None;
        }
        let source = Term::lower(sem, &m.object);
        if !matches!(source, Term::Call(..) | Term::WebPromise(..)) {
            return None;
        }
        Some(Self {
            op: "=",
            previous: None,
            term: Term::Then(bytes(c.span), Box::new(source)),
        })
    }

    pub(in crate::frontend::application_graph::boundaries) fn nullable_ref(span: Range) -> Self {
        Self {
            previous: None,
            op: "=",
            term: Term::Operator("join", Box::new((Term::Host(span), Term::Value("null")))),
        }
    }
    pub(in crate::frontend::application_graph::boundaries) fn increment() -> Self {
        Self {
            previous: None,
            op: "increment",
            term: Term::Value(UNKNOWN),
        }
    }

    pub(in crate::frontend::application_graph::boundaries) fn action(&mut self) {
        if let Term::Reference(id) = self.term {
            self.term = Term::Action(id);
        }
    }

    pub(in crate::frontend::application_graph::boundaries) fn lazy_initializer(&mut self) {
        if let Term::Reference(slot) = self.term {
            self.term = Term::Initializer(slot);
        }
    }
}

fn member<'a>(expr: &'a Expression<'a>, name: &str) -> Option<&'a Expression<'a>> {
    let Expression::StaticMemberExpression(m) = expr.without_parentheses() else {
        return None;
    };
    (!m.optional && m.property.name == name).then_some(&m.object)
}

fn brand(sem: &Semantic<'_>, call: &CallExpression<'_>, value: &Expression<'_>) -> Option<Term> {
    let method = member(&call.callee, "call")?;
    let Expression::StaticMemberExpression(m) = method.without_parentheses() else {
        return None;
    };
    let global = super::operations::unbound(sem, member(&m.object, "prototype")?)?;
    let checked = call.arguments.first()?.as_expression()?;
    let symbol = read(sem.scoping(), checked)?;
    if call.optional || m.optional || read(sem.scoping(), value)? != symbol {
        return None;
    }
    let Expression::Identifier(id) = checked.without_parentheses() else {
        return None;
    };
    let scope = sem.scoping();
    let binding = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    if scope
        .get_resolved_references(binding)
        .any(oxc_semantic::Reference::is_write)
    {
        return None;
    }
    let span = bytes(call.span);
    match (global, m.property.name.as_str()) {
        ("Map", "has") => Some(Term::Global(span, "map")),
        ("Uint8Array", "values") => Some(Term::Global(span, "typed_array")),
        ("Promise", "then") => Some(Term::Global(span, "promise")),
        ("Blob", "slice") => Some(Term::Browser(span, "blob")),
        _ => None,
    }
}

fn immediate(sem: &Semantic<'_>, c: &CallExpression<'_>) -> Option<Term> {
    let Expression::ArrowFunctionExpression(f) = c.callee.without_parentheses() else {
        return None;
    };
    if f.r#async
        || !matches!(f.params.items.as_slice(), [p] if p.initializer.is_none())
        || f.params.rest.is_some()
    {
        return None;
    }
    let body = f.get_function_body()?;
    if let [
        Statement::ExpressionStatement(stmt),
        Statement::ReturnStatement(exit),
    ] = body.statements.as_slice()
        && let Expression::CallExpression(check) = stmt.expression.without_parentheses()
    {
        let oxc_ast::ast::BindingPattern::BindingIdentifier(id) = &f.params.items[0].pattern else {
            return None;
        };
        let result = exit.argument.as_ref()?;
        if read(sem.scoping(), result)? != id.span.start {
            return None;
        }
        return brand(sem, check, result);
    }
    let [
        Statement::IfStatement(test),
        Statement::ReturnStatement(exit),
    ] = body.statements.as_slice()
    else {
        return None;
    };
    if test.alternate.is_some() || !matches!(&test.consequent, Statement::ThrowStatement(_)) {
        return None;
    }
    let value = exit.argument.as_ref()?.without_parentheses();
    if let Some(k) = state::known_kind(sem, value) {
        return Some(Term::Value(k));
    }
    if let Expression::NewExpression(n) = value {
        return super::operations::constructor(sem, n);
    }
    let Expression::Identifier(id) = value else {
        return None;
    };
    let (kind, span) = super::super::super::guards::primitive(sem, id)?;
    Some(Term::Guard(span, kind))
}

fn global(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<Kind> {
    let (base, key) = match call.callee.without_parentheses() {
        Expression::Identifier(id) => (id.as_ref(), None),
        Expression::StaticMemberExpression(m) if !m.optional => {
            let Expression::Identifier(id) = m.object.without_parentheses() else {
                return None;
            };
            (id.as_ref(), Some(m.property.name.as_str()))
        }
        _ => return None,
    };
    if sem
        .scoping()
        .get_reference(base.reference_id.get()?)
        .symbol_id()
        .is_some()
    {
        return None;
    }
    match (base.name.as_str(), key) {
        (
            "Math",
            Some(
                "abs" | "acos" | "acosh" | "asin" | "asinh" | "atan" | "atanh" | "atan2" | "ceil"
                | "cbrt" | "clz32" | "cos" | "cosh" | "exp" | "expm1" | "floor" | "fround"
                | "hypot" | "imul" | "log" | "log10" | "log1p" | "log2" | "max" | "min" | "pow"
                | "random" | "round" | "sign" | "sin" | "sinh" | "sqrt" | "tan" | "tanh" | "trunc",
            ),
        )
        | ("Date", Some("now" | "parse" | "UTC"))
        | ("Number" | "parseFloat" | "parseInt", None)
        | ("Number", Some("parseFloat" | "parseInt")) => Some("number"),
        ("Promise", Some("all" | "allSettled" | "any" | "race" | "reject" | "resolve")) => {
            Some("promise")
        }
        ("BigInt", None | Some("asIntN" | "asUintN")) => Some("bigint"),
        ("Boolean" | "isFinite" | "isNaN", None)
        | ("Number", Some("isFinite" | "isSafeInteger" | "isNaN" | "isInteger"))
        | ("Array", Some("isArray"))
        | ("Object", Some("is" | "hasOwn" | "isFrozen" | "isSealed" | "isExtensible"))
        | ("ArrayBuffer", Some("isView")) => Some("boolean"),
        (
            "String" | "Date" | "decodeURI" | "encodeURI" | "decodeURIComponent"
            | "encodeURIComponent",
            None,
        )
        | ("String", Some("fromCharCode" | "fromCodePoint" | "raw")) => Some("string"),
        (name, Some("from" | "of")) if super::operations::typed_array(name) => Some("typed_array"),
        ("Intl", Some("supportedValuesOf" | "getCanonicalLocales"))
        | ("Array", None | Some("from" | "of"))
        | (
            "Object",
            Some("keys" | "values" | "entries" | "getOwnPropertyNames" | "getOwnPropertySymbols"),
        ) => Some("array"),
        ("Object", Some("fromEntries" | "create")) => Some("record"),
        _ => None,
    }
}

impl Term {
    pub(super) fn numeric(&self) -> bool {
        matches!(
            self,
            Self::Operator(
                "numeric" | "-" | "*" | "/" | "%" | "**" | "<<" | ">>" | "|" | "&" | "^",
                _
            )
        )
    }

    pub(super) fn lower(sem: &Semantic<'_>, e: &Expression<'_>) -> Self {
        Self::build(sem, e, 0, &mut 128)
    }

    fn call(sem: &Semantic<'_>, c: &CallExpression<'_>, depth: u8, left: &mut usize) -> Self {
        let mut sub = |e: &Expression<'_>| Self::build(sem, e, depth + 1, left);
        match c.callee.without_parentheses() {
            Expression::ArrowFunctionExpression(f) if f.r#async => {
                return Self::Promise(bytes(c.span));
            }
            Expression::FunctionExpression(f) if f.r#async && !f.generator => {
                return Self::Promise(bytes(c.span));
            }
            _ => (),
        }
        if let Some(term) = immediate(sem, c) {
            return term;
        }
        if let Some(browser) = super::operations::browser(sem, c) {
            return browser;
        }
        if let Some(ty) = global(sem, c) {
            return Self::Global(bytes(c.span), ty);
        }
        if let Some(slot) = read(sem.scoping(), &c.callee)
            && c.arguments.len() <= 16
            && let Some(args) = c
                .arguments
                .iter()
                .map(|a| a.as_expression().map(&mut sub))
                .collect::<Option<Vec<_>>>()
        {
            return Self::Call(slot, args);
        }
        if let Expression::StaticMemberExpression(m) = c.callee.without_parentheses()
            && !m.optional
            && m.property.name.len() <= 32
        {
            return Self::Method(Box::new(Method {
                span: bytes(c.span),
                receiver: sub(&m.object),
                arguments: if c.arguments.len() <= 16 {
                    c.arguments
                        .iter()
                        .map(|a| a.as_expression().map(&mut sub))
                        .collect()
                } else {
                    None
                },
                name: m.property.name.to_string(),
                split_strings: m.property.name == "split"
                    && c.arguments
                        .first()
                        .and_then(|a| a.as_expression())
                        .is_some_and(|e| {
                            matches!(e.without_parentheses(), Expression::RegExpLiteral(r)
                            if !r.regex.pattern.text.contains('('))
                        }),
                named_search: c
                    .arguments
                    .first()
                    .and_then(|a| a.as_expression())
                    .is_some_and(|v| matches!(v.without_parentheses(), Expression::Identifier(_))),
                plain_search: c.arguments.is_empty()
                    || c.arguments
                        .first()
                        .and_then(|a| a.as_expression())
                        .and_then(|v| super::intrinsics::plain_search(sem, v))
                        .is_some(),
            }));
        }
        Self::Value(UNKNOWN)
    }

    fn identifier(
        sem: &Semantic<'_>,
        e: &Expression<'_>,
        id: &oxc_ast::ast::IdentifierReference<'_>,
    ) -> Self {
        if let Some((kind, span)) = super::super::super::guards::primitive(sem, id) {
            return Self::Guard(span, kind);
        }
        if let Some(slot) = read(sem.scoping(), e) {
            if let Some((kind, span)) = super::super::super::guards::builtin_test(sem, id) {
                return Self::BuiltinTest(span, slot, kind);
            }
            if let Some(span) = super::super::super::guards::nonnull(sem, id)
                && super::super::origins::find_binding(sem, e)
            {
                return Self::Present(span, slot);
            }
            if let Some((test, span)) = super::super::super::guards::predicate(sem, id) {
                return Self::MemberOf(span, slot, test);
            }
            if let Some((which, span)) = super::super::super::guards::exclusion(sem, id)
                .or_else(|| super::super::super::guards::alias_exclusion(sem, id))
            {
                return Self::Restricted(span, slot, which);
            }
            return Self::Reference(slot);
        }
        Self::Value(UNKNOWN)
    }

    fn direct(sem: &Semantic<'_>, e: &Expression<'_>, depth: u8, left: &mut usize) -> Option<Self> {
        if let Expression::TaggedTemplateExpression(t) = e.without_parentheses()
            && let Expression::StaticMemberExpression(m) = t.tag.without_parentheses()
            && !m.optional
            && m.property.name == "raw"
            && super::operations::unbound(sem, &m.object) == Some("String")
        {
            return Some(Self::Global(bytes(t.span), "string"));
        }
        if let Expression::StringLiteral(literal) = e.without_parentheses()
            && let Some(text) = literal.value.as_str()
            && text.len() <= 128
        {
            return Some(Self::Text(text.to_owned()));
        }
        if let Expression::ArrayExpression(a) = e.without_parentheses() {
            let mut values = vec![];
            if a.elements.len() <= 32 && a.elements.iter().all(|x| x.as_expression().is_some()) {
                for el in &a.elements {
                    if *left == 0 {
                        values.clear();
                        break;
                    }
                    if let Some(v) = el.as_expression() {
                        values.push(Self::build(sem, v, depth + 1, left));
                    }
                }
            }
            return Some(Self::FreshArray(bytes(a.span), values));
        }
        if let Expression::ObjectExpression(obj) = e.without_parentheses()
            && obj.properties.len() <= 64
            && let Some(fields) = crate::frontend::emitted_jsx::fields(obj)
            && obj.properties.len() == fields.len()
            && !fields.contains_key("then")
        {
            let mut own = super::props::Config::new();
            for (key, value) in fields {
                if *left == 0 {
                    break;
                }
                own.insert(
                    key.to_owned(),
                    (
                        bytes(value.span()),
                        Self::build(sem, value, depth + 1, left),
                    ),
                );
            }
            return Some(Self::FreshRecord(bytes(obj.span), Box::new(own)));
        }
        if let Expression::ObjectExpression(obj) = e.without_parentheses()
            && obj
                .properties
                .iter()
                .any(|p| matches!(p, oxc_ast::ast::ObjectPropertyKind::MethodProperty(_)))
        {
            return Some(Self::Factory(bytes(obj.span)));
        }
        if let Expression::ObjectExpression(obj) = e.without_parentheses()
            && obj.properties.len() <= 64
        {
            let mut suffix = super::props::Config::new();
            for property in obj.properties.iter().rev() {
                let oxc_ast::ast::ObjectPropertyKind::ObjectProperty(p) = property else {
                    break;
                };
                let Some(key) = crate::frontend::emitted_jsx::name(&p.key) else {
                    break;
                };
                if *left == 0 {
                    break;
                }
                suffix.entry(key.to_owned()).or_insert_with(|| {
                    (
                        bytes(p.value.span()),
                        Self::build(sem, &p.value, depth + 1, left),
                    )
                });
            }
            if !suffix.is_empty() {
                return Some(Self::PartialRecord(bytes(obj.span), Box::new(suffix)));
            }
        }
        match state::known_kind(sem, e)? {
            kind @ ("record" | "array") if let Some(slot) = read(sem.scoping(), e) => {
                Some(Self::Local(slot, kind))
            }
            "record"
                if matches!(
                    e.without_parentheses(),
                    Expression::ConditionalExpression(_)
                ) =>
            {
                None
            }
            kind => Some(Self::Value(kind)),
        }
    }

    fn build(sem: &Semantic<'_>, e: &Expression<'_>, depth: u8, left: &mut usize) -> Self {
        if depth >= 10 || *left == 0 {
            return Self::Value(UNKNOWN);
        }
        *left -= 1;
        if let Some(term) = Self::direct(sem, e, depth, left) {
            return term;
        }
        let mut sub = |e: &Expression<'_>| Self::build(sem, e, depth + 1, left);
        match e.without_parentheses() {
            Expression::AwaitExpression(a)
                if let Some(kind) = super::operations::web_result(sem, &a.argument) =>
            {
                Self::WebResult(bytes(a.span), kind)
            }
            Expression::AwaitExpression(a) => Self::Await(Box::new(sub(&a.argument))),
            Expression::Identifier(id) => Self::identifier(sem, e, id),
            Expression::RegExpLiteral(_) => Self::Value("regexp"),
            Expression::ImportExpression(i) => Self::Promise(bytes(i.span)),
            Expression::NewExpression(n) => super::operations::constructor(sem, n)
                .or_else(|| {
                    Some(Self::Construct(
                        bytes(n.span),
                        read(sem.scoping(), &n.callee)?,
                    ))
                })
                .unwrap_or(Self::Value(UNKNOWN)),
            Expression::CallExpression(_)
                if let Some(kind) = super::operations::web_result(sem, e) =>
            {
                Self::WebPromise(bytes(e.span()), kind)
            }
            Expression::CallExpression(c) if !c.optional => super::operations::typed(sem, e, None)
                .unwrap_or_else(|| Self::call(sem, c, depth, left)),
            Expression::ConditionalExpression(c) => super::intrinsics::feature(sem, c)
                .unwrap_or_else(|| {
                    Self::Operator("join", Box::new((sub(&c.consequent), sub(&c.alternate))))
                }),
            Expression::LogicalExpression(l) => {
                Self::Operator(l.operator.as_str(), Box::new((sub(&l.left), sub(&l.right))))
            }
            Expression::BinaryExpression(b) => {
                Self::Operator(b.operator.as_str(), Box::new((sub(&b.left), sub(&b.right))))
            }
            Expression::UnaryExpression(u) if matches!(u.operator.as_str(), "-" | "~") => {
                Self::Operator(
                    "numeric",
                    Box::new((sub(&u.argument), Self::Value(UNKNOWN))),
                )
            }
            _ => Self::member_term(sem, e, sub),
        }
    }
    fn member_term<'a>(
        sem: &Semantic<'_>,
        e: &Expression<'a>,
        mut sub: impl FnMut(&Expression<'a>) -> Self,
    ) -> Self {
        match e.without_parentheses() {
            Expression::ChainExpression(c)
                if let oxc_ast::ast::ChainElement::CallExpression(call) = &c.expression
                    && !call.optional
                    && let Expression::StaticMemberExpression(m) = &call.callee
                    && m.optional
                    && m.property.name == "join" =>
            {
                Self::OptionalJoin(bytes(call.span), Box::new(sub(&m.object)))
            }
            Expression::ChainExpression(c)
                if let oxc_ast::ast::ChainElement::ComputedMemberExpression(m) = &c.expression
                    && m.optional
                    && let Some(key) = super::heap::key(&m.expression) =>
            {
                Self::Optional(bytes(m.span), Box::new(sub(&m.object)), key)
            }
            Expression::ChainExpression(c)
                if let oxc_ast::ast::ChainElement::StaticMemberExpression(m) = &c.expression
                    && m.optional
                    && m.property.name.len() <= 128 =>
            {
                Self::Optional(
                    bytes(m.span),
                    Box::new(sub(&m.object)),
                    m.property.name.to_string(),
                )
            }
            Expression::ComputedMemberExpression(m) if !m.optional => {
                if let Some(term) = super::operations::typed(sem, &m.object, Some(&m.expression)) {
                    term
                } else if let Some(slot) = read(sem.scoping(), &m.object)
                    && let Some(k) = super::heap::key(&m.expression)
                {
                    Self::Read(slot, k)
                } else if let Some(slot) = read(sem.scoping(), &m.object) {
                    Self::Index(bytes(m.span), slot, Box::new(sub(&m.expression)))
                } else if let Some(key) = super::heap::key(&m.expression)
                    && matches!(
                        m.object.without_parentheses(),
                        Expression::CallExpression(_)
                            | Expression::ObjectExpression(_)
                            | Expression::AwaitExpression(_)
                            | Expression::StaticMemberExpression(_)
                    )
                {
                    Self::Projection(Box::new(sub(&m.object)), key)
                } else {
                    Self::Value(UNKNOWN)
                }
            }
            Expression::StaticMemberExpression(m)
                if !m.optional
                    && matches!(
                        m.property.name.as_str(),
                        "length" | "byteLength" | "byteOffset" | "size"
                    ) =>
            {
                let key = match m.property.name.as_str() {
                    "length" => "length",
                    "byteLength" => "byteLength",
                    "byteOffset" => "byteOffset",
                    _ => "size",
                };
                Self::Metadata(bytes(m.span), Box::new(sub(&m.object)), key)
            }
            Expression::StaticMemberExpression(m) if !m.optional => {
                if member(&m.object, "currentTarget").is_some() {
                    Self::Host(bytes(m.span))
                } else if let Some(constant) = super::operations::constant(sem, m) {
                    constant
                } else if let Some(slot) = read(sem.scoping(), &m.object)
                    && m.property.name.len() <= 256
                {
                    if let Some(tag) = super::variants::Tag::guard(sem, &m.object) {
                        Self::Selected(Box::new(tag), m.property.name.to_string())
                    } else if m.property.name == "lastIndex" {
                        Self::LastIndex(bytes(m.span), slot)
                    } else {
                        Self::Read(slot, m.property.name.to_string())
                    }
                } else if m.property.name.len() <= 256
                    && matches!(
                        m.object.without_parentheses(),
                        Expression::CallExpression(_)
                            | Expression::ObjectExpression(_)
                            | Expression::AwaitExpression(_)
                            | Expression::StaticMemberExpression(_)
                            | Expression::ComputedMemberExpression(_)
                    )
                {
                    Self::Projection(Box::new(sub(&m.object)), m.property.name.to_string())
                } else {
                    Self::Value(UNKNOWN)
                }
            }
            _ => Self::Value(UNKNOWN),
        }
    }
}

fn simple_finalizer(body: &[Statement<'_>], budget: &mut usize) -> Option<()> {
    for stmt in body {
        *budget = budget.checked_sub(1)?;
        if !matches!(
            stmt,
            Statement::VariableDeclaration(_)
                | Statement::ExpressionStatement(_)
                | Statement::EmptyStatement(_)
        ) {
            return None;
        }
    }
    Some(())
}

pub(super) fn block(
    sem: &Semantic<'_>,
    statements: &[Statement<'_>],
    exits: &mut Vec<Term>,
    depth: u8,
    budget: &mut usize,
) -> Option<bool> {
    if depth >= 16 {
        return None;
    }
    for stmt in statements {
        *budget = budget.checked_sub(1)?;
        match stmt {
            Statement::ReturnStatement(r) => {
                if exits.len() >= 16 {
                    return None;
                }
                exits.push(r.argument.as_ref().map_or(Term::Value("undefined"), |e| {
                    super::variants::Tag::guard(sem, e)
                        .map_or_else(|| Term::lower(sem, e), |tag| Term::Tagged(Box::new(tag)))
                }));
                return Some(true);
            }
            Statement::ThrowStatement(_) => return Some(true),
            Statement::BlockStatement(b) => {
                if block(sem, &b.body, exits, depth + 1, budget)? {
                    return Some(true);
                }
            }
            Statement::IfStatement(i) => {
                let yes = block(
                    sem,
                    std::slice::from_ref(&i.consequent),
                    exits,
                    depth + 1,
                    budget,
                )?;
                if let Some(other) = &i.alternate
                    && block(sem, std::slice::from_ref(other), exits, depth + 1, budget)?
                    && yes
                {
                    return Some(true);
                }
            }
            Statement::TryStatement(t) => {
                let normal = block(sem, &t.block.body, exits, depth + 1, budget)?;
                let caught = if let Some(handler) = &t.handler {
                    block(sem, &handler.body.body, exits, depth + 1, budget)?
                } else {
                    true
                };
                if let Some(finalizer) = &t.finalizer {
                    simple_finalizer(&finalizer.body, budget)?;
                }
                if normal && caught {
                    return Some(true);
                }
            }
            Statement::SwitchStatement(sw) => {
                let mut complete = sw.cases.iter().any(|case| case.test.is_none());
                let mut tail_exits = false;
                for case in &sw.cases {
                    *budget = budget.checked_sub(1)?;
                    tail_exits = block(sem, &case.consequent, exits, depth + 1, budget)?;
                    complete &= case
                        .consequent
                        .iter()
                        .all(|stmt| no_break(stmt, depth + 1, budget));
                }
                complete &= tail_exits;
                if complete {
                    return Some(true);
                }
            }
            Statement::ForStatement(_)
            | Statement::ForOfStatement(_)
            | Statement::ForInStatement(_)
            | Statement::WhileStatement(_)
            | Statement::DoWhileStatement(_) => {
                let body = match stmt {
                    Statement::ForStatement(s) => &s.body,
                    Statement::ForOfStatement(s) => &s.body,
                    Statement::ForInStatement(s) => &s.body,
                    Statement::WhileStatement(s) => &s.body,
                    Statement::DoWhileStatement(s) => &s.body,
                    _ => return None,
                };
                block(sem, std::slice::from_ref(body), exits, depth + 1, budget)?;
                if matches!(stmt,Statement::ForStatement(f) if f.test.is_none())
                    && no_break(body, depth + 1, budget)
                {
                    return Some(true);
                }
            }
            Statement::BreakStatement(_) | Statement::ContinueStatement(_) => return Some(false),
            Statement::VariableDeclaration(_)
            | Statement::ExpressionStatement(_)
            | Statement::FunctionDeclaration(_)
            | Statement::EmptyStatement(_) => (),
            _ => return None,
        }
    }
    Some(false)
}

fn no_break(s: &Statement<'_>, depth: u8, budget: &mut usize) -> bool {
    if depth >= 16 || *budget == 0 {
        return false;
    }
    *budget -= 1;
    match s {
        Statement::BlockStatement(b) => b.body.iter().all(|item| no_break(item, depth + 1, budget)),
        Statement::IfStatement(i) => {
            no_break(&i.consequent, depth + 1, budget)
                && i.alternate
                    .as_ref()
                    .is_none_or(|item| no_break(item, depth + 1, budget))
        }
        Statement::ForStatement(_)
        | Statement::ForOfStatement(_)
        | Statement::ForInStatement(_)
        | Statement::WhileStatement(_)
        | Statement::DoWhileStatement(_)
        | Statement::SwitchStatement(_)
        | Statement::VariableDeclaration(_)
        | Statement::ExpressionStatement(_)
        | Statement::FunctionDeclaration(_)
        | Statement::ContinueStatement(_)
        | Statement::EmptyStatement(_)
        | Statement::ReturnStatement(_)
        | Statement::ThrowStatement(_) => true,
        _ => false,
    }
}
