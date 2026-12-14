use super::{
    BindingPattern, ChainElement, Expression, Function, Program, RegExpLiteral, Semantic,
    Statement, VariableDeclarationKind, exported, inspect, key, pattern, read, stable,
};
use crate::frontend::continuations::range;
use oxc_ast::ast::CallExpression;
use oxc_span::Span;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RegExpKey {
    Test,
    Exec,
    SymbolMatch,
    SymbolReplace,
    SymbolSearch,
    SymbolSplit,
}

#[derive(Serialize)]
pub struct AccessSite {
    operation: [u32; 2],
    pattern: [u32; 2],
    pub unicode: bool,
}

#[derive(Serialize)]
pub struct AccessObservation {
    pub export: String,
    pub property: RegExpKey,
    pub inputs: Vec<&'static str>,
    pub sites: [AccessSite; 2],
}

enum Halt {
    Unknown,
    Getter(RegExpKey, AccessSite),
}

type Step<T> = Result<T, Halt>;

#[derive(Clone, Copy)]
enum Value<'a> {
    Pattern(&'a RegExpLiteral<'a>),
    Text(&'a str),
    Bool(bool),
    Number(f64),
    Null,
    Undefined,
    Function,
}

impl Value<'_> {
    fn truthy(self) -> bool {
        match self {
            Self::Text(s) => !s.is_empty(),
            Self::Bool(v) => v,
            Self::Number(n) => n != 0. && !n.is_nan(),
            Self::Null | Self::Undefined => false,
            Self::Pattern(_) | Self::Function => true,
        }
    }

    fn same(self, other: Self) -> Step<bool> {
        match (self, other) {
            (Self::Text(x), Self::Text(y)) => Ok(x == y),
            (Self::Number(x), Self::Number(y)) => {
                Ok(x.partial_cmp(&y) == Some(std::cmp::Ordering::Equal))
            }
            (Self::Bool(x), Self::Bool(y)) => Ok(x == y),
            (Self::Null, Self::Null) | (Self::Undefined, Self::Undefined) => Ok(true),
            (Self::Pattern(_), Self::Pattern(_)) | (Self::Function, Self::Function) => {
                Err(Halt::Unknown)
            }
            _ => Ok(false),
        }
    }
}

fn getter(property: RegExpKey, operation: Span, re: &RegExpLiteral<'_>) -> Halt {
    let Some((_, flags)) = re.raw.as_ref().and_then(|s| s.rsplit_once('/')) else {
        return Halt::Unknown;
    };
    Halt::Getter(
        property,
        AccessSite {
            operation: range(operation),
            pattern: range(re.span),
            unicode: flags.contains('u'),
        },
    )
}

fn member<'a>(object: Value<'a>, name: &str, span: Span) -> Step<Value<'a>> {
    match (object, name) {
        (Value::Pattern(re), "test") => Err(getter(RegExpKey::Test, span, re)),
        (Value::Pattern(re), "exec") => Err(getter(RegExpKey::Exec, span, re)),
        (Value::Text(s), "length") => Ok(Value::Number(f64::from(
            u32::try_from(s.encode_utf16().count()).map_err(|_| Halt::Unknown)?,
        ))),
        _ => Err(Halt::Unknown),
    }
}

struct Prefix<'a> {
    sem: &'a Semantic<'a>,
    locals: BTreeMap<u32, Value<'a>>,
    remaining: u16,
    frames: u8,
}

impl<'a> Prefix<'a> {
    fn expression(&mut self, e: &'a Expression<'a>, depth: u8) -> Step<Value<'a>> {
        if depth >= 32 || self.remaining == 0 {
            return Err(Halt::Unknown);
        }
        self.remaining -= 1;
        let d = depth + 1;
        let e = e.without_parentheses();
        let scope = self.sem.scoping();
        match e {
            Expression::Identifier(id) => {
                let slot = read(scope, e).ok_or(Halt::Unknown)?;
                self.locals
                    .get(&slot)
                    .copied()
                    .or_else(|| {
                        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
                        if scope.symbol_scope_id(symbol) != scope.root_scope_id() {
                            return None;
                        }
                        pattern(e, self.sem).map(Value::Pattern)
                    })
                    .ok_or(Halt::Unknown)
            }
            Expression::RegExpLiteral(v) => Ok(Value::Pattern(v)),
            Expression::StringLiteral(v) => v.value.as_str().map(Value::Text).ok_or(Halt::Unknown),
            Expression::NumericLiteral(v) => Ok(Value::Number(v.value)),
            Expression::BooleanLiteral(v) => Ok(Value::Bool(v.value)),
            Expression::NullLiteral(_) => Ok(Value::Null),
            Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) => {
                Ok(Value::Function)
            }
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                Ok(Value::Bool(!self.expression(&u.argument, d)?.truthy()))
            }
            Expression::ConditionalExpression(t) => {
                let test = self.expression(&t.test, d)?;
                self.expression(
                    if test.truthy() {
                        &t.consequent
                    } else {
                        &t.alternate
                    },
                    d,
                )
            }
            Expression::LogicalExpression(l) => {
                let left = self.expression(&l.left, d)?;
                let right = match l.operator.as_str() {
                    "&&" => left.truthy(),
                    "||" => !left.truthy(),
                    "??" => matches!(left, Value::Null | Value::Undefined),
                    _ => return Err(Halt::Unknown),
                };
                if right {
                    self.expression(&l.right, d)
                } else {
                    Ok(left)
                }
            }
            Expression::BinaryExpression(b) => {
                let left = self.expression(&b.left, d)?;
                let op = b.operator.as_str();
                if !matches!(op, "===" | "!==") {
                    return Err(Halt::Unknown);
                }
                let equal = left.same(self.expression(&b.right, d)?)?;
                Ok(Value::Bool(equal == (op == "===")))
            }
            Expression::StaticMemberExpression(m) => member(
                self.expression(&m.object, d)?,
                m.property.name.as_str(),
                m.span,
            ),
            Expression::ComputedMemberExpression(m) if !m.optional => {
                let object = self.expression(&m.object, d)?;
                let Value::Text(name) = self.expression(&m.expression, d)? else {
                    return Err(Halt::Unknown);
                };
                member(object, name, m.span)
            }
            Expression::CallExpression(c) => self.call(c, d),
            Expression::ChainExpression(chain) => match &chain.expression {
                ChainElement::CallExpression(c) => self.call(c, d),
                ChainElement::StaticMemberExpression(m) => member(
                    self.expression(&m.object, d)?,
                    m.property.name.as_str(),
                    m.span,
                ),
                _ => Err(Halt::Unknown),
            },
            _ => Err(Halt::Unknown),
        }
    }

    fn call(&mut self, c: &'a CallExpression<'a>, depth: u8) -> Step<Value<'a>> {
        if let Expression::Identifier(id) = c.callee.without_parentheses() {
            let scope = self.sem.scoping();
            let symbol = scope
                .get_reference(id.reference_id.get().ok_or(Halt::Unknown)?)
                .symbol_id()
                .ok_or(Halt::Unknown)?;
            let oxc_ast::AstKind::Function(f) = self.sem.symbol_declaration(symbol).kind() else {
                return Err(Halt::Unknown);
            };
            if scope.symbol_scope_id(symbol) != scope.root_scope_id()
                || stable(scope, f.id.as_ref().ok_or(Halt::Unknown)?).is_none()
                || c.arguments.len() > 8
            {
                return Err(Halt::Unknown);
            }
            let mut values = Vec::with_capacity(c.arguments.len());
            for arg in &c.arguments {
                values.push(self.expression(arg.as_expression().ok_or(Halt::Unknown)?, depth)?);
            }
            return self.invoke(f, &values);
        }
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            self.expression(&c.callee, depth)?;
            return Err(Halt::Unknown);
        };
        let object = self.expression(&m.object, depth)?;
        let name = m.property.name.as_str();
        let Value::Text(s) = object else {
            return member(object, name, m.span);
        };
        if c.arguments.is_empty() && matches!(s, "a" | "A") {
            return match name {
                "trim" | "trimEnd" | "trimStart" => Ok(object),
                "toLowerCase" => Ok(Value::Text("a")),
                "toUpperCase" => Ok(Value::Text("A")),
                _ => Err(Halt::Unknown),
            };
        }
        let property = match name {
            "match" | "matchAll" | "replaceAll" => RegExpKey::SymbolMatch,
            "replace" => RegExpKey::SymbolReplace,
            "search" => RegExpKey::SymbolSearch,
            "split" => RegExpKey::SymbolSplit,
            _ => return Err(Halt::Unknown),
        };
        let (head, tail) = c.arguments.split_first().ok_or(Halt::Unknown)?;
        let arg = self.expression(head.as_expression().ok_or(Halt::Unknown)?, depth)?;
        for item in tail {
            self.expression(item.as_expression().ok_or(Halt::Unknown)?, depth)?;
        }
        let Value::Pattern(re) = arg else {
            return Err(Halt::Unknown);
        };
        Err(getter(property, c.span, re))
    }

    fn statement(&mut self, s: &'a Statement<'a>, depth: u8) -> Step<Option<Value<'a>>> {
        if depth >= 16 || self.remaining == 0 {
            return Err(Halt::Unknown);
        }
        self.remaining -= 1;
        match s {
            Statement::VariableDeclaration(vars)
                if matches!(
                    vars.kind,
                    VariableDeclarationKind::Const | VariableDeclarationKind::Let
                ) =>
            {
                for var in &vars.declarations {
                    let BindingPattern::BindingIdentifier(id) = &var.id else {
                        return Err(Halt::Unknown);
                    };
                    let value = self.expression(var.init.as_ref().ok_or(Halt::Unknown)?, 0)?;
                    self.locals
                        .insert(stable(self.sem.scoping(), id).ok_or(Halt::Unknown)?, value);
                }
            }
            Statement::ExpressionStatement(e) => {
                self.expression(&e.expression, 0)?;
            }
            Statement::ReturnStatement(r) => {
                return r.argument.as_ref().map_or(Ok(Some(Value::Undefined)), |e| {
                    self.expression(e, 0).map(Some)
                });
            }
            Statement::ThrowStatement(t) => {
                self.expression(&t.argument, 0)?;
                return Err(Halt::Unknown);
            }
            Statement::BlockStatement(b) => {
                for item in &b.body {
                    if let Some(value) = self.statement(item, depth + 1)? {
                        return Ok(Some(value));
                    }
                }
            }
            Statement::IfStatement(test) => {
                if self.expression(&test.test, 0)?.truthy() {
                    return self.statement(&test.consequent, depth + 1);
                } else if let Some(other) = &test.alternate {
                    return self.statement(other, depth + 1);
                }
            }
            Statement::EmptyStatement(_) => (),
            _ => return Err(Halt::Unknown),
        }
        Ok(None)
    }

    fn invoke(&mut self, f: &'a Function<'a>, args: &[Value<'a>]) -> Step<Value<'a>> {
        if f.r#async
            || f.generator
            || f.params.rest.is_some()
            || f.params.items.len() > 8
            || self.frames >= 6
        {
            return Err(Halt::Unknown);
        }
        let mut locals = BTreeMap::new();
        for (i, p) in f.params.items.iter().enumerate() {
            let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                return Err(Halt::Unknown);
            };
            let value = args.get(i).copied().unwrap_or(Value::Undefined);
            if p.initializer.is_some() && matches!(value, Value::Undefined) {
                return Err(Halt::Unknown);
            }
            locals.insert(stable(self.sem.scoping(), id).ok_or(Halt::Unknown)?, value);
        }
        let saved = std::mem::replace(&mut self.locals, locals);
        self.frames += 1;
        let mut result = Value::Undefined;
        for stmt in &f.body.as_ref().ok_or(Halt::Unknown)?.statements {
            if let Some(value) = self.statement(stmt, 0)? {
                result = value;
                break;
            }
        }
        self.frames -= 1;
        self.locals = saved;
        Ok(result)
    }
}

struct Trace {
    arity: usize,
    property: RegExpKey,
    site: AccessSite,
}

fn trace<'a>(f: &'a Function<'a>, sem: &'a Semantic<'a>) -> Option<Trace> {
    let arity = f.params.items.len();
    if arity > 8 {
        return None;
    }
    let mut prefix = Prefix {
        sem,
        locals: BTreeMap::new(),
        remaining: 256,
        frames: 0,
    };
    let Err(Halt::Getter(property, site)) = prefix.invoke(f, &[Value::Text("a"); 8][..arity])
    else {
        return None;
    };
    Some(Trace {
        arity,
        property,
        site,
    })
}

fn traces<'a>(program: &'a Program<'a>, sem: &'a Semantic<'a>) -> Option<BTreeMap<String, Trace>> {
    let map: BTreeMap<_, _> = exported(program)
        .take(64)
        .filter_map(|f| {
            let id = f.id.as_ref()?;
            stable(sem.scoping(), id)?;
            Some((key(id.name.as_str())?, trace(f, sem)?))
        })
        .collect();
    (!map.is_empty()).then_some(map)
}

#[must_use]
pub fn regexp_access([left, right]: [&str; 2]) -> Option<AccessObservation> {
    if !left.contains('/') || !right.contains('/') {
        return None;
    }
    let a = inspect(left, traces).ok()??;
    let mut b = inspect(right, traces).ok()??;
    a.into_iter().find_map(|(export, x)| {
        let y = b.remove(&export)?;
        (x.arity == y.arity && x.property == y.property && x.site.unicode != y.site.unicode).then(
            || AccessObservation {
                export,
                inputs: vec!["a"; x.arity],
                property: x.property,
                sites: [x.site, y.site],
            },
        )
    })
}

#[cfg(test)]
mod tests {
    use super::{AccessObservation, RegExpKey, regexp_access};

    fn plan(source: &str) -> Option<AccessObservation> {
        regexp_access([&source.replace("FLAG", ""), &source.replace("FLAG", "u")])
    }

    #[test]
    fn member_read_precedes_arguments() {
        for body in [
            "return /z/FLAG.test(throws())",
            "const p=/z/FLAG; if(x.length===1) return p?.test(...unknown)",
            "if ('🤔'.length!==2) throw x; return /z/FLAG['te\\u0073t']",
            "return x.replace('a',/z/FLAG.test(x))",
            "return null ?? /z/FLAG.test",
        ] {
            let p = plan(&format!("export function check(x){{{body}}}")).unwrap();
            assert!(p.property == RegExpKey::Test);
            assert_eq!(p.sites.map(|site| site.unicode), [false, true]);
        }
        let p = plan("const p=/z/FLAG;export function check(){return p['exec']()}").unwrap();
        assert!(p.property == RegExpKey::Exec);
        assert_eq!(p.inputs, [] as [&str; 0]);
    }

    #[test]
    fn symbol_lookup_precedes_builtin_work() {
        for (body, key) in [
            ("matchAll(/z/FLAG)", RegExpKey::SymbolMatch),
            ("replaceAll(/z/FLAG, 'a')", RegExpKey::SymbolMatch),
            ("split(/z/FLAG, 0)", RegExpKey::SymbolSplit),
            ("replace(/z/FLAG, () => stop())", RegExpKey::SymbolReplace),
            ("search(/z/FLAG)", RegExpKey::SymbolSearch),
        ] {
            let p = plan(&format!("export function f(t=fail()){{return t.{body}}}")).unwrap();
            assert!(p.property == key);
        }
    }

    #[test]
    fn module_helpers_propagate_abrupt_completions() {
        let helper = "function normalize(x){if(x){return x.trim()}return ''} function read(p){return p.test}";
        for body in [
            "return read(/z/FLAG)",
            "const p=/z/FLAG; if(normalize(x)) return p.test",
            "return normalize(/z/FLAG.test)",
        ] {
            assert!(plan(&format!("{helper} export function f(x){{{body}}}")).is_some());
        }
        for body in [
            "return read(unknown(), /z/FLAG.test)",
            "return normalize() && /z/FLAG.test",
            "return f(x) && /z/FLAG.test",
            "return normalize(0) || false && /z/FLAG.test",
        ] {
            assert!(plan(&format!("{helper} export function f(x){{{body}}}")).is_none());
        }
    }

    #[test]
    fn unproven_prefix_stops_the_search() {
        for body in [
            "return x.replace(/z/FLAG, throws())",
            "return x.match(/z/FLAG,...unknown)",
            "return x && false && /z/FLAG.test(x)",
            "return x || /z/FLAG.exec",
            "return x ?? /z/FLAG.test",
            "return p.test(x); const p=/z/FLAG",
            "throw 1; /z/FLAG.test",
            "unknown(); /z/FLAG.exec",
            "try{return /z/FLAG.test(x)}catch{return false}",
            "if(x==='a') return false; return /z/FLAG.test",
            "return /a/.test(x) && /z/FLAG.exec",
        ] {
            assert!(
                plan(&format!("export function f(x){{{body}}}")).is_none(),
                "{body}"
            );
        }
        assert!(plan("export async function f(){return /z/FLAG.exec}").is_none());
        assert!(
            regexp_access([
                "export function f(){return /z/.exec}",
                "export function f(){return /z/u.test}"
            ])
            .is_none()
        );
    }
}
