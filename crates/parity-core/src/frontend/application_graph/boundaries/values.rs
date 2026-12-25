use super::{BTreeMap, Check};
use crate::frontend::emitted_jsx::{fields, name};
use oxc_ast::ast::{BindingPattern, Expression, FormalParameters, ObjectPropertyKind};
use oxc_semantic::Semantic;

#[derive(Clone)]
pub(super) enum Data {
    Invocation(u32, Vec<Self>),
    SpreadProps,
    Reference(u32),
    Builtin([u32; 2], u32, &'static str),
    Field(u32, String),
    Choice(Box<(Self, Self)>),
    NonNull,
    Missing,
    Null,
    Primitive,
    Array,
    Object(BTreeMap<String, Self>),
    Guarded([u32; 2], Option<u32>),
    Unknown,
}

impl Data {
    pub fn props(sem: &Semantic<'_>, expr: &Expression<'_>, flow: bool) -> Self {
        let data = Self::input(sem, expr, 0, flow);
        if flow
            && matches!(data, Self::Unknown | Self::NonNull)
            && let Expression::ObjectExpression(o) = expr.without_parentheses()
            && o.properties.len() <= 64
            && o.properties
                .iter()
                .any(|p| matches!(p, ObjectPropertyKind::SpreadProperty(_)))
            && o.properties.iter().all(|p| match p {
                ObjectPropertyKind::SpreadProperty(_) => true,
                ObjectPropertyKind::ObjectProperty(prop) => name(&prop.key).is_some(),
                ObjectPropertyKind::MethodProperty(_) => false,
            })
        {
            return Self::SpreadProps;
        }
        data
    }

    pub fn lower(sem: &Semantic<'_>, expr: &Expression<'_>, depth: u8) -> Self {
        Self::input(sem, expr, depth, false)
    }
    pub fn input(sem: &Semantic<'_>, expr: &Expression<'_>, depth: u8, flow: bool) -> Self {
        if depth >= 6 {
            return Self::Unknown;
        }
        match expr.without_parentheses() {
            Expression::CallExpression(c)
                if flow && let Some(span) = super::guards::checked_input(sem, c) =>
            {
                Self::Guarded(span, None)
            }
            Expression::CallExpression(c) if flow && !c.optional && c.arguments.len() <= 16 => {
                let Some(slot) = crate::frontend::emitted_jsx::read(sem.scoping(), &c.callee)
                else {
                    return Self::Unknown;
                };
                let args = c
                    .arguments
                    .iter()
                    .map(|a| Some(Self::input(sem, a.as_expression()?, depth + 1, true)))
                    .collect::<Option<Vec<_>>>();
                args.map_or(Self::Unknown, |args| Self::Invocation(slot, args))
            }
            Expression::StaticMemberExpression(m)
                if flow && !m.optional && m.property.name.len() <= 256 =>
            {
                crate::frontend::emitted_jsx::read(sem.scoping(), &m.object)
                    .map_or(Self::Unknown, |s| {
                        Self::Field(s, m.property.name.to_string())
                    })
            }
            Expression::ConditionalExpression(c) if flow => Self::Choice(Box::new((
                Self::input(sem, &c.consequent, depth + 1, true),
                Self::input(sem, &c.alternate, depth + 1, true),
            ))),
            Expression::NullLiteral(_) => Self::Null,
            Expression::Identifier(id)
                if id.name == "undefined"
                    && id
                        .reference_id
                        .get()
                        .is_some_and(|r| sem.scoping().get_reference(r).symbol_id().is_none()) =>
            {
                Self::Missing
            }
            Expression::Identifier(id) => {
                if flow
                    && let Some((kind, span)) = super::guards::builtin_test(sem, id)
                    && let Some(slot) = crate::frontend::emitted_jsx::read(sem.scoping(), expr)
                {
                    Self::Builtin(span, slot, kind)
                } else if let Some(span) = super::guards::nonnull(sem, id).or_else(|| {
                    if flow {
                        super::guards::prior_read(sem, id)
                    } else {
                        None
                    }
                }) {
                    Self::Guarded(
                        span,
                        flow.then(|| crate::frontend::emitted_jsx::read(sem.scoping(), expr))
                            .flatten(),
                    )
                } else if flow {
                    crate::frontend::emitted_jsx::read(sem.scoping(), expr)
                        .map_or(Self::Unknown, Self::Reference)
                } else {
                    Self::Unknown
                }
            }
            Expression::UnaryExpression(u) if u.operator.as_str() == "void" => Self::Missing,
            Expression::BooleanLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::StringLiteral(_)
            | Expression::TemplateLiteral(_)
            | Expression::BigIntLiteral(_) => Self::Primitive,
            Expression::ArrayExpression(_) => Self::Array,
            Expression::ObjectExpression(obj) if obj.properties.len() <= 64 => {
                let Some(map) = fields(obj).filter(|m| m.len() == obj.properties.len()) else {
                    return if flow
                        && obj.properties.iter().all(|p| match p {
                            ObjectPropertyKind::SpreadProperty(_) => true,
                            ObjectPropertyKind::ObjectProperty(p) => name(&p.key).is_some(),
                            ObjectPropertyKind::MethodProperty(m) => {
                                m.kind == oxc_ast::ast::ObjectMethodKind::Method
                                    && name(&m.key).is_some()
                            }
                        }) {
                        Self::NonNull
                    } else {
                        Self::Unknown
                    };
                };
                Self::Object(
                    map.into_iter()
                        .map(|(k, v)| (k.to_owned(), Self::input(sem, v, depth + 1, flow)))
                        .collect(),
                )
            }
            _ => Self::Unknown,
        }
    }

    fn nullish(&self) -> Option<bool> {
        match self {
            Self::Missing | Self::Null => Some(true),
            Self::Invocation(..)
            | Self::Field(..)
            | Self::Choice(_)
            | Self::Reference(_)
            | Self::NonNull
            | Self::Unknown
            | Self::Builtin(..)
            | Self::Guarded(..) => None,
            _ => Some(false),
        }
    }

    pub fn void_element(tag: &str) -> bool {
        matches!(
            tag,
            "area"
                | "base"
                | "br"
                | "col"
                | "embed"
                | "hr"
                | "img"
                | "input"
                | "keygen"
                | "link"
                | "meta"
                | "param"
                | "source"
                | "track"
                | "wbr"
        )
    }
    pub fn host(&self, tag: &str) -> Check {
        let ok = Check::new("jsx_host", "MODEL_CHECKED", "host_content");
        let fail = |reason| Check::new("jsx_host", "VIOLATED", reason);
        let unknown = Check::new("jsx_host", "UNSUPPORTED", "unknown_host_content");
        let Self::Object(props) = self else {
            return unknown;
        };
        let html = props
            .get("dangerouslySetInnerHTML")
            .unwrap_or(&Self::Missing);
        let children = props.get("children").unwrap_or(&Self::Missing);
        let raw = html.nullish();
        let empty = children.nullish();
        if Self::void_element(tag) {
            return match (raw, empty) {
                (Some(false), _) | (_, Some(false)) => fail("void_element_content"),
                (Some(true), Some(true)) => ok,
                _ => unknown,
            };
        }
        if raw == Some(true) {
            return ok;
        }
        if raw == Some(false) && empty == Some(false) {
            return fail("html_with_children");
        }
        match html {
            Self::Object(m) if m.contains_key("__html") => {
                if empty == Some(true) {
                    ok
                } else {
                    unknown
                }
            }
            Self::Invocation(..)
            | Self::Reference(_)
            | Self::Field(..)
            | Self::Choice(_)
            | Self::NonNull
            | Self::Unknown
            | Self::Builtin(..)
            | Self::Guarded(..) => unknown,
            _ => fail("malformed_raw_html"),
        }
    }
}

enum Pattern {
    Ignore,
    Object(Vec<(String, Self)>),
    Array,
    Default(Box<Self>, Data),
    Unsupported,
}

impl Pattern {
    fn lower(sem: &Semantic<'_>, pattern: &BindingPattern<'_>, depth: u8) -> Self {
        if depth >= 6 {
            return Self::Unsupported;
        }
        match pattern {
            BindingPattern::BindingIdentifier(_) => Self::Ignore,
            BindingPattern::AssignmentPattern(p) => Self::Default(
                Box::new(Self::lower(sem, &p.left, depth + 1)),
                Data::lower(sem, &p.right, 0),
            ),
            BindingPattern::ObjectPattern(p) if p.properties.len() <= 64 => {
                let mut rules = Vec::new();
                for prop in &p.properties {
                    let Some(key) = name(&prop.key) else {
                        return Self::Unsupported;
                    };
                    let pattern = Self::lower(sem, &prop.value, depth + 1);
                    rules.push((key.to_owned(), pattern));
                }
                Self::Object(rules)
            }
            BindingPattern::ArrayPattern(p)
                if p.rest.is_none()
                    && p.elements
                        .iter()
                        .flatten()
                        .all(|e| matches!(e, BindingPattern::BindingIdentifier(_))) =>
            {
                Self::Array
            }
            _ => Self::Unsupported,
        }
    }

    fn flat(&self) -> bool {
        match self {
            Self::Ignore => true,
            Self::Default(inner, _) => matches!(**inner, Self::Ignore),
            _ => false,
        }
    }

    fn resolve(
        &self,
        data: &mut Data,
        nonnull: &mut impl FnMut(&Data) -> Result<Option<Data>, String>,
    ) -> Result<(), String> {
        match (self, data) {
            (Self::Default(inner, _), value) => inner.resolve(value, nonnull)?,
            (Self::Object(fields), Data::Object(map)) => {
                for (key, p) in fields {
                    if let Some(value) = map.get_mut(key) {
                        p.resolve(value, nonnull)?;
                    }
                }
            }
            (Self::Object(fields), value) if fields.iter().all(|(_, p)| p.flat()) => {
                if nonnull(value)?.is_some() {
                    *value = Data::NonNull;
                }
            }
            (Self::Array, value) => {
                let resolved = match value {
                    Data::Guarded(_, Some(slot)) => nonnull(&Data::Reference(*slot))?,
                    _ => nonnull(value)?,
                };
                if let Some(Data::Array) = resolved {
                    *value = Data::Array;
                }
            }
            _ => (),
        }
        Ok(())
    }

    fn accepts(
        &self,
        data: &Data,
        guards: &mut Vec<[u32; 2]>,
    ) -> Result<(), (&'static str, &'static str)> {
        let uncertain = Err(("UNSUPPORTED", "unestablished_input_shape"));
        match (self, data) {
            (Self::Default(p, default), Data::Missing) => p.accepts(default, guards),
            (Self::Default(p, _), value) => p.accepts(value, guards),
            (Self::Object(_) | Self::Array, Data::Null | Data::Missing) => {
                Err(("VIOLATED", "nullish_destructuring"))
            }
            (Self::Object(fields), Data::SpreadProps | Data::NonNull)
                if fields.iter().all(|(_, p)| p.flat()) =>
            {
                Ok(())
            }
            (Self::Object(fields), Data::Guarded(span, _))
                if fields.iter().all(|(_, p)| p.flat()) =>
            {
                guards.push(*span);
                Ok(())
            }
            (Self::Object(fields), Data::Object(values)) => {
                for (key, pattern) in fields {
                    if matches!(
                        key.as_str(),
                        "constructor"
                            | "toString"
                            | "valueOf"
                            | "hasOwnProperty"
                            | "isPrototypeOf"
                            | "propertyIsEnumerable"
                            | "toLocaleString"
                            | "__defineGetter__"
                            | "__defineSetter__"
                            | "__lookupGetter__"
                            | "__lookupSetter__"
                    ) && !values.contains_key(key)
                    {
                        return uncertain;
                    }
                    pattern.accepts(values.get(key).unwrap_or(&Data::Missing), guards)?;
                }
                Ok(())
            }
            (Self::Ignore, _) | (Self::Array, Data::Array) => Ok(()),
            (Self::Array, Data::Object(_)) => Err(("VIOLATED", "non_iterable_record")),
            _ => uncertain,
        }
    }
}

pub(super) struct Signature(Vec<Pattern>);
impl Signature {
    pub fn lower(sem: &Semantic<'_>, params: &FormalParameters<'_>) -> Self {
        if params.items.len() > 16
            || params
                .rest
                .as_ref()
                .is_some_and(|r| !matches!(r.rest.argument, BindingPattern::BindingIdentifier(_)))
        {
            return Self(vec![Pattern::Unsupported]);
        }
        Self(
            params
                .items
                .iter()
                .map(|p| {
                    let rule = Pattern::lower(sem, &p.pattern, 0);
                    if let Some(init) = &p.initializer {
                        Pattern::Default(Box::new(rule), Data::lower(sem, init, 0))
                    } else {
                        rule
                    }
                })
                .collect(),
        )
    }

    pub fn resolve(
        &self,
        data: &mut [Data],
        mut nonnull: impl FnMut(&Data) -> Result<Option<Data>, String>,
    ) -> Result<(), String> {
        for (rule, value) in self.0.iter().zip(data) {
            rule.resolve(value, &mut nonnull)?;
        }
        Ok(())
    }

    pub fn check(&self, kind: &'static str, arguments: &[Data]) -> Check {
        let mut guards = vec![];
        for (i, rule) in self.0.iter().enumerate() {
            let data = arguments.get(i).unwrap_or(&Data::Missing);
            if let Err((status, reason)) = rule.accepts(data, &mut guards) {
                let mut check = Check::new(kind, status, reason);
                check.argument = Some(i);
                return check;
            }
        }
        let mut check = Check::new(
            kind,
            "MODEL_CHECKED",
            if guards.is_empty() {
                "parameter_patterns"
            } else {
                "guarded_destructuring"
            },
        );
        check.guards = guards;
        check
    }
    pub fn guard_inputs(&self, args: &[Data], spans: &[[u32; 2]]) -> Option<Vec<[u32; 2]>> {
        let mut inputs = vec![];
        let mut guards = vec![];
        for (i, rule) in self.0.iter().enumerate() {
            let value = args.get(i).unwrap_or(&Data::Missing);
            match rule.accepts(value, &mut guards) {
                Ok(()) => (),
                Err(("UNSUPPORTED", "unestablished_input_shape")) if matches!(rule,Pattern::Object(fields) if fields.iter().all(|(_,p)|p.flat())) =>
                {
                    inputs.push(*spans.get(i)?);
                }
                _ => return None,
            }
        }
        Some(inputs)
    }

    pub fn destructures(&self) -> bool {
        self.0.iter().any(|p| !p.flat())
    }
}
