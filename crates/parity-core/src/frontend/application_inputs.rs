use super::{
    emitted_jsx::{exported, imported, name, read},
    parse_bounded,
    probes::samples::Samples,
};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, CallExpression, Expression, ForStatementLeft, Function, Statement},
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{GetSpan, SourceType};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;

mod calls;
pub use calls::CallInput;
mod paths;
pub use paths::PathQuery;

pub(super) const ALIAS_LIMIT: usize = 6;
const PATHS: usize = 64;
const DEPTH: usize = 5;
const TRIALS: usize = 8;

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct ApplicationInput {
    pub name: String,
    pub arguments: Vec<Value>,
}

#[derive(Clone, Ord, PartialOrd, Eq, PartialEq)]
struct Path {
    slot: usize,
    keys: Vec<String>,
}

impl Path {
    fn child(mut self, key: &str) -> Option<Self> {
        if self.keys.len() >= DEPTH || key.len() > 64 || key == "__proto__" {
            return None;
        }
        self.keys.push(key.to_owned());
        Some(self)
    }

    fn write(&self, args: &mut [Value], value: Value) {
        let mut dest = &mut args[self.slot];
        for key in &self.keys {
            if let Ok(index @ 0..=3) = key.parse::<usize>()
                && index.to_string() == *key
            {
                if !dest.is_array() {
                    *dest = json!([]);
                }
                let Some(list) = dest.as_array_mut() else {
                    return;
                };
                if list.len() <= index {
                    list.resize(index + 1, Value::Null);
                }
                dest = &mut list[index];
            } else {
                if !dest.is_object() {
                    *dest = json!({});
                }
                dest = &mut dest[key];
            }
        }
        *dest = value;
    }
}

#[derive(Clone, Default)]
struct Domain {
    examples: Vec<Value>,
    lower: Option<i64>,
    upper: Option<i64>,
    prefix: String,
    suffix: String,
    length: bool,
}

impl Domain {
    fn add(&mut self, value: Value) {
        if self.examples.len() < TRIALS && !self.examples.contains(&value) {
            self.examples.push(value);
        }
    }

    fn compare(&mut self, op: &str, value: Value, negated: bool) {
        if let Some(n) = value.as_i64() {
            let cmp = match (op, negated) {
                ("<", false) | (">=", true) => Some((false, n - 1)),
                ("<=", false) | (">", true) => Some((false, n)),
                (">", false) | ("<=", true) => Some((true, n + 1)),
                (">=", false) | ("<", true) => Some((true, n)),
                _ => None,
            };
            if let Some((lower, bound)) = cmp {
                if lower {
                    self.lower = Some(self.lower.map_or(bound, |x| x.max(bound)));
                } else {
                    self.upper = Some(self.upper.map_or(bound, |x| x.min(bound)));
                }
                self.add(json!(n));
                self.add(json!(n - 1));
                self.add(json!(n + 1));
                return;
            }
        }
        if matches!(op, "==" | "===" | "!=" | "!==") {
            self.add(value);
        }
    }

    fn sample(&self, variant: usize) -> Value {
        let boundary = self.lower.or(self.upper);
        let offset = usize::from(boundary.is_some());
        let example = self
            .examples
            .get(variant.saturating_sub(offset))
            .or_else(|| self.examples.first());
        if self.length {
            let len = if variant == 0 { boundary } else { None }
                .or_else(|| example.and_then(Value::as_i64))
                .or_else(|| self.examples.iter().find_map(Value::as_i64))
                .unwrap_or(1);
            let len = usize::try_from(len.clamp(0, 64)).unwrap_or_default();
            let used = self.prefix.encode_utf16().count() + self.suffix.encode_utf16().count();
            return json!(format!(
                "{}{}{}",
                self.prefix,
                "a".repeat(len.saturating_sub(used)),
                self.suffix
            ));
        }
        if variant == 0
            && let Some(n) = boundary
        {
            return json!(n);
        }
        if variant == 0 && (!self.prefix.is_empty() || !self.suffix.is_empty()) {
            return json!(format!("{}{}", self.prefix, self.suffix));
        }
        example.cloned().unwrap_or_else(|| match variant {
            1 => json!(1),
            2 => json!(false),
            3 => json!(["a"]),
            _ => json!("a"),
        })
    }
}

fn literal(expr: &Expression<'_>) -> Option<Value> {
    match expr.without_parentheses() {
        Expression::StringLiteral(s) => Some(json!(s.value.as_str().filter(|x| x.len() <= 64)?)),
        Expression::BooleanLiteral(v) => Some(json!(v.value)),
        Expression::NullLiteral(_) => Some(Value::Null),
        Expression::NumericLiteral(n) if n.value <= 1_000_000.0 && n.value.fract() == 0.0 => {
            Some(json!(n.value.to_string().parse::<i64>().ok()?))
        }
        Expression::UnaryExpression(u) if u.operator.as_str() == "-" => {
            let Expression::NumericLiteral(n) = u.argument.without_parentheses() else {
                return None;
            };
            if n.value > 1_000_000.0 || n.value.fract() != 0.0 {
                return None;
            }
            Some(json!(-n.value.to_string().parse::<i64>().ok()?))
        }
        _ => None,
    }
}

#[derive(Clone, Default)]
struct Hints {
    roots: BTreeMap<u32, Path>,
    domains: BTreeMap<Path, Domain>,
    regexes: usize,
    receivers: std::collections::BTreeSet<usize>,
}

impl Hints {
    fn domain(&mut self, path: Path) -> Option<&mut Domain> {
        if self.domains.len() >= PATHS {
            return self.domains.get_mut(&path);
        }
        Some(self.domains.entry(path).or_default())
    }

    fn bind(&mut self, pattern: &BindingPattern<'_>, path: Path) {
        if self.roots.len() >= PATHS {
            return;
        }
        match pattern {
            BindingPattern::BindingIdentifier(id) => {
                self.domain(path.clone());
                self.roots.insert(id.span.start, path);
            }
            BindingPattern::AssignmentPattern(a) => self.bind(&a.left, path),
            BindingPattern::ObjectPattern(o) => {
                for field in &o.properties {
                    if let Some(child) = name(&field.key).and_then(|key| path.clone().child(key)) {
                        self.bind(&field.value, child);
                    }
                }
            }
            BindingPattern::ArrayPattern(a) => {
                for (i, item) in a.elements.iter().take(4).enumerate() {
                    if let Some(item) = item
                        && let Some(child) = path.clone().child(&i.to_string())
                    {
                        self.bind(item, child);
                    }
                }
            }
        }
    }

    fn resolve(&self, scope: &Scoping, expr: &Expression<'_>, depth: usize) -> Option<Path> {
        let expr = expr.without_parentheses();
        if let Some(binding) = read(scope, expr) {
            return self.roots.get(&binding).cloned();
        }
        let depth = depth.checked_sub(1)?;
        if let Expression::CallExpression(call) = expr {
            let m = call.callee.as_member_expression()?;
            if matches!(
                m.static_property_name()?.as_str()?,
                "trim" | "toLowerCase" | "toUpperCase" | "slice"
            ) {
                return self.resolve(scope, m.object(), depth);
            }
        }
        let m = match expr {
            Expression::ChainExpression(c) => c.expression.as_member_expression()?,
            _ => expr.as_member_expression()?,
        };
        self.resolve(scope, m.object(), depth)?
            .child(m.static_property_name()?.as_str()?)
    }

    fn comparison(
        &mut self,
        scope: &Scoping,
        expr: &Expression<'_>,
        op: &str,
        other: &Expression<'_>,
        negated: bool,
    ) -> Option<()> {
        let value = literal(other)?;
        if let Expression::UnaryExpression(u) = expr.without_parentheses()
            && u.operator.as_str() == "typeof"
        {
            let path = self.resolve(scope, &u.argument, DEPTH)?;
            let hint = match value.as_str()? {
                "string" => json!("a"),
                "boolean" => json!(true),
                "number" => json!(1),
                "object" => json!({}),
                _ => return None,
            };
            self.domain(path)?.add(hint);
            return Some(());
        }
        let mut path = self.resolve(scope, expr, DEPTH)?;
        let length = path.keys.last().is_some_and(|x| x == "length");
        if length {
            path.keys.pop();
        }
        let domain = self.domain(path)?;
        domain.length |= length;
        domain.compare(op, value, negated);
        Some(())
    }

    fn call(&mut self, scope: &Scoping, call: &CallExpression<'_>) -> Option<()> {
        let method = call.callee.as_member_expression()?;
        let key = method.static_property_name()?;
        let key = key.as_str()?;
        let first = call.arguments.first().and_then(|a| a.as_expression());
        if let Expression::RegExpLiteral(re) = method.object().without_parentheses()
            && matches!(key, "test" | "exec")
        {
            let path = self.resolve(scope, first?, DEPTH)?;
            if self.regexes < 4 && re.regex.pattern.text.len() <= 128 {
                self.regexes += 1;
                let example = Samples::example(re.regex.pattern.pattern.as_deref()?)?;
                self.domain(path)?.add(json!(example));
            }
            return Some(());
        }
        let path = self.resolve(scope, method.object(), DEPTH)?;
        if path.keys.is_empty() {
            self.receivers.insert(path.slot);
        }
        if matches!(
            key,
            "map" | "some" | "every" | "filter" | "forEach" | "find" | "flatMap"
        ) {
            let param = match first {
                Some(Expression::FunctionExpression(f)) => f.params.items.first(),
                Some(Expression::ArrowFunctionExpression(f)) => f.params.items.first(),
                _ => None,
            };
            if let Some(p) = param
                && let Some(child) = path.clone().child("0")
            {
                self.bind(&p.pattern, child);
            }
        }
        let domain = self.domain(path)?;
        match key {
            "startsWith" | "endsWith" | "includes" | "split" => {
                let value = literal(first?)?;
                let s = value.as_str()?;
                match key {
                    "startsWith" => s.clone_into(&mut domain.prefix),
                    "endsWith" => s.clone_into(&mut domain.suffix),
                    "split" => domain.add(json!(format!("a{s}a"))),
                    _ => (),
                }
                domain.add(value);
            }
            "map" | "some" | "every" | "filter" | "reduce" | "forEach" | "join" | "find" => {
                domain.add(json!(["a"]));
            }
            "toFixed" | "toPrecision" => domain.add(json!(1)),
            _ => (),
        }
        Some(())
    }

    fn collect(&mut self, sem: &Semantic<'_>, f: &Function<'_>) {
        let scope = sem.scoping();
        for (slot, param) in f.params.items.iter().enumerate() {
            self.bind(&param.pattern, Path { slot, keys: vec![] });
        }
        for node in sem
            .nodes()
            .iter()
            .filter(|n| f.span.contains_inclusive(n.kind().span()))
        {
            self.visit(scope, node.kind(), sem.nodes().parent_kind(node.id()));
        }
    }

    fn visit(&mut self, scope: &Scoping, kind: AstKind<'_>, parent: AstKind<'_>) {
        match kind {
            AstKind::ForOfStatement(s) => {
                if let ForStatementLeft::VariableDeclaration(d) = &s.left
                    && let Some(item) = d.declarations.first()
                    && let Some(path) = self
                        .resolve(scope, &s.right, DEPTH)
                        .and_then(|p| p.child("0"))
                {
                    self.bind(&item.id, path);
                }
            }
            AstKind::VariableDeclarator(d) => {
                if let Some(value) = &d.init
                    && let Some(path) = self.resolve(scope, value, DEPTH)
                {
                    self.bind(&d.id, path);
                }
            }
            AstKind::BinaryExpression(b) => {
                let negated = matches!(parent,AstKind::IfStatement(s) if s.test.span()==b.span && matches!(s.consequent,Statement::ReturnStatement(_)|Statement::ThrowStatement(_)));
                let op = b.operator.as_str();
                if self
                    .comparison(scope, &b.left, op, &b.right, negated)
                    .is_none()
                {
                    let reversed = match op {
                        "<" => ">",
                        ">" => "<",
                        "<=" => ">=",
                        ">=" => "<=",
                        other => other,
                    };
                    self.comparison(scope, &b.right, reversed, &b.left, negated);
                }
            }
            AstKind::SwitchStatement(s) => {
                if let Some(path) = self.resolve(scope, &s.discriminant, DEPTH)
                    && let Some(domain) = self.domain(path)
                {
                    for c in &s.cases {
                        if let Some(value) = c.test.as_ref().and_then(literal) {
                            domain.add(value);
                        }
                    }
                }
            }
            AstKind::CallExpression(c) => {
                self.call(scope, c);
            }
            AstKind::StaticMemberExpression(m) => {
                let key = m.property.name.as_str();
                if key != "length"
                    && !matches!(parent,AstKind::CallExpression(c) if c.callee.span()==m.span)
                    && let Some(path) = self
                        .resolve(scope, &m.object, DEPTH)
                        .and_then(|p| p.child(key))
                {
                    self.domain(path);
                }
            }
            AstKind::ComputedMemberExpression(m) => {
                if let Some(key) = literal(&m.expression)
                    && let Some(path) = self.resolve(scope, &m.object, DEPTH).and_then(|p| {
                        p.child(&key.as_str().map_or_else(|| key.to_string(), str::to_string))
                    })
                {
                    self.domain(path);
                }
            }
            _ => (),
        }
    }
}

#[derive(Default)]
pub struct ApplicationInputs {
    pub calls: Vec<CallInput>,
    pub receivers: std::collections::BTreeSet<(String, usize)>,
    pub queries: Vec<PathQuery>,
    pub vectors: Vec<ApplicationInput>,
    pub tuples: std::collections::BTreeSet<(String, String)>,
}

#[doc = "Bounded input suggestions for paired emitted exports. Only a replay can establish a difference."]
#[must_use]
pub fn application_inputs(mut sources: [&str; 2], names: &[&str]) -> ApplicationInputs {
    sources.sort_unstable();
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        let mut result = ApplicationInputs::default();
        let mut plans = Vec::new();
        for (_, sem) in modules {
            for node in sem.nodes().iter() {
                if result.tuples.len() >= 16 {
                    break;
                }
                if let AstKind::VariableDeclarator(d) = node.kind()
                    && matches!(d.id, BindingPattern::ArrayPattern(_))
                    && let Some(Expression::CallExpression(c)) = &d.init
                    && let Some((request, key)) = imported(sem, &c.callee)
                    && request.len() <= 256
                    && key.len() <= 64
                {
                    result.tuples.insert((request.to_owned(), key.to_owned()));
                }
            }
        }
        for &key in names.iter().take(8) {
            for (program, sem) in modules {
                if let Some(f) =
                    exported(program).find(|f| f.id.as_ref().is_some_and(|id| id.name == key))
                    && (1..=6).contains(&f.params.items.len())
                    && f.params.rest.is_none()
                {
                    let mut hints = Hints::default();
                    hints.collect(sem, f);
                    result
                        .receivers
                        .extend(hints.receivers.iter().map(|&i| (key.to_owned(), i)));
                    if !hints.domains.is_empty() {
                        if result.queries.len() < 4
                            && let Some(body) = &f.body
                        {
                            let mut arguments = vec![json!("a"); f.params.items.len()];
                            for (path, domain) in &hints.domains {
                                path.write(&mut arguments, domain.sample(0));
                            }
                            paths::collect(
                                sem,
                                (body.span, &body.statements),
                                &hints,
                                &ApplicationInput {
                                    name: key.to_owned(),
                                    arguments,
                                },
                                &mut result.queries,
                            );
                        }
                        plans.push((key, f.params.items.len(), hints.domains));
                    }
                }
            }
        }
        samples(&plans, &mut result.vectors);
        calls::collect(modules, names, &mut result);
        Ok(result)
    })
    .unwrap_or_default()
}

fn samples(plans: &[(&str, usize, BTreeMap<Path, Domain>)], vectors: &mut Vec<ApplicationInput>) {
    for variant in 0..TRIALS {
        for (name, arity, domains) in plans {
            let mut arguments = vec![json!("a"); *arity];
            for (path, domain) in domains {
                path.write(&mut arguments, domain.sample(variant));
            }
            let input = ApplicationInput {
                name: (*name).to_owned(),
                arguments,
            };
            if !vectors.contains(&input)
                && serde_json::to_vec(&input).is_ok_and(|b| b.len() <= 2048)
            {
                vectors.push(input);
                if vectors.len() >= TRIALS {
                    return;
                }
            }
        }
    }
}
