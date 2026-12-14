use super::{Bytes, Expr, exported, imported, range, stable};
use crate::frontend::{
    emitted_jsx::{call, constant, constructor, inspect, name, read, state},
    modules::identifier,
};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Expression, Function, ImportDeclarationSpecifier,
        ObjectExpression, ObjectPropertyKind, Program, Statement,
    },
};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

pub(super) type Records = BTreeMap<String, BTreeSet<String>>;

#[derive(Serialize)]
pub struct StaticRender {
    pub export: String,
    pub declarations: [Bytes; 2],
    pub records: Records,
}

pub(super) fn key(s: &str) -> Option<&str> {
    (!s.is_empty()
        && s.len() <= 64
        && !s.starts_with("__")
        && !matches!(
            s,
            "key"
                | "ref"
                | "constructor"
                | "prototype"
                | "toString"
                | "valueOf"
                | "toLocaleString"
                | "isPrototypeOf"
                | "hasOwnProperty"
                | "propertyIsEnumerable"
        )
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'$')))
    .then_some(s)
}

fn literal(e: Expr<'_>) -> bool {
    matches!(
        e.without_parentheses(),
        Expression::BooleanLiteral(_)
            | Expression::NullLiteral(_)
            | Expression::StringLiteral(_)
            | Expression::NumericLiteral(_)
    )
}

fn surface(program: &Program<'_>, sem: &Semantic<'_>) -> Option<BTreeSet<u32>> {
    let mut arrays = BTreeSet::new();
    for stmt in &program.body {
        match stmt {
            Statement::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                let request = d.source.value.as_str()?;
                let specs = d.specifiers.as_ref()?;
                if specs.is_empty() {
                    return None;
                }
                for item in specs {
                    let ImportDeclarationSpecifier::ImportSpecifier(i) = item else {
                        return None;
                    };
                    if !matches!(
                        (request, identifier(&i.imported).ok()?),
                        ("react", "useState" | "useEffect" | "useRef")
                            | ("react/jsx-runtime", "jsx" | "jsxs")
                    ) {
                        return None;
                    }
                }
            }
            Statement::EmptyStatement(_) | Statement::FunctionDeclaration(_) => (),
            Statement::ExportDeclaration(d)
                if matches!(
                    d.declaration,
                    oxc_ast::ast::Declaration::FunctionDeclaration(_)
                ) => {}
            _ => {
                let d = constant(stmt)?;
                let BindingPattern::BindingIdentifier(id) = &d.id else {
                    return None;
                };
                let value = d.init.as_ref()?.without_parentheses();
                if let Expression::ArrayExpression(a) = value {
                    if a.elements.len() > 32
                        || !a
                            .elements
                            .iter()
                            .all(|e| e.as_expression().is_some_and(literal))
                    {
                        return None;
                    }
                    arrays.insert(stable(sem.scoping(), id)?);
                } else if !literal(value) {
                    return None;
                }
            }
        }
    }
    Some(arrays)
}

struct Check<'a> {
    sem: &'a Semantic<'a>,
    arrays: &'a BTreeSet<u32>,
    props: BTreeMap<u32, &'a str>,
    records: Records,
    values: BTreeSet<u32>,
    refs: BTreeSet<u32>,
    remaining: u16,
    helper: bool,
    mapped: bool,
    hosts: u16,
}

impl<'a> Check<'a> {
    fn tick(&mut self, depth: u8) -> Option<u8> {
        self.remaining = self.remaining.checked_sub(1)?;
        (depth < 32).then_some(depth + 1)
    }

    fn parameters(&mut self, f: &'a Function<'a>) -> Option<()> {
        if f.r#async || f.generator || f.params.rest.is_some() {
            return None;
        }
        let p = match f.params.items.as_slice() {
            [] => return Some(()),
            [p] if p.initializer.is_none() => p,
            _ => return None,
        };
        let BindingPattern::ObjectPattern(fields) = &p.pattern else {
            return None;
        };
        if fields.rest.is_some() || fields.properties.len() > 32 {
            return None;
        }
        for field in &fields.properties {
            let BindingPattern::BindingIdentifier(id) = &field.value else {
                return None;
            };
            let slot = stable(self.sem.scoping(), id)?;
            self.props.insert(slot, key(name(&field.key)?)?);
            self.values.insert(slot);
        }
        Some(())
    }

    fn function(&self, e: Expr<'a>) -> Option<&'a Function<'a>> {
        let Expression::Identifier(id) = e.without_parentheses() else {
            return None;
        };
        let scope = self.sem.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        let AstKind::Function(f) = self.sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        let binding = f.id.as_ref()?;
        stable(scope, binding)?;
        (binding.symbol_id.get() == Some(symbol)).then_some(f)
    }

    fn global(&self, e: Expr<'a>, expected: &str) -> bool {
        matches!(e.without_parentheses(),Expression::Identifier(id) if id.name==expected && id.reference_id.get().is_some_and(|r|self.sem.scoping().get_reference(r).symbol_id().is_none()))
    }

    fn data(&mut self, e: Expr<'a>, depth: u8) -> Option<()> {
        let d = self.tick(depth)?;
        match e.without_parentheses() {
            v if literal(v) => (),
            Expression::Identifier(_) => {
                if !self.global(e, "undefined")
                    && !self.values.contains(&read(self.sem.scoping(), e)?)
                {
                    return None;
                }
            }
            Expression::StaticMemberExpression(m) if !m.optional => {
                let input = *self.props.get(&read(self.sem.scoping(), &m.object)?)?;
                let property = key(m.property.name.as_str())?;
                let keys = self.records.entry(input.to_owned()).or_default();
                keys.insert(property.to_owned());
                if keys.len() > 16 {
                    return None;
                }
            }
            Expression::BinaryExpression(b)
                if !matches!(b.operator.as_str(), "in" | "instanceof") =>
            {
                self.data(&b.left, d)?;
                self.data(&b.right, d)?;
            }
            Expression::UnaryExpression(u)
                if matches!(
                    u.operator.as_str(),
                    "!" | "+" | "-" | "~" | "typeof" | "void"
                ) =>
            {
                self.data(&u.argument, d)?;
            }
            Expression::LogicalExpression(l) => {
                self.data(&l.left, d)?;
                self.data(&l.right, d)?;
            }
            Expression::ConditionalExpression(t) => {
                self.data(&t.test, d)?;
                self.data(&t.consequent, d)?;
                self.data(&t.alternate, d)?;
            }
            Expression::TemplateLiteral(t) => {
                for hole in &t.expressions {
                    self.data(hole, d)?;
                }
            }
            Expression::CallExpression(c) if !c.optional => self.data_call(c, d)?,
            _ => return None,
        }
        Some(())
    }

    fn data_call(&mut self, c: &'a CallExpression<'a>, depth: u8) -> Option<()> {
        if c.arguments.len() > 8 {
            return None;
        }
        for a in &c.arguments {
            self.data(a.as_expression()?, depth)?;
        }
        if self.global(&c.callee, "String") {
            return Some(());
        }
        if let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() {
            if m.optional {
                return None;
            }
            return match m.property.name.as_str() {
                "min" | "max" | "floor" | "round" | "ceil" | "abs"
                    if self.global(&m.object, "Math") =>
                {
                    Some(())
                }
                "padStart" | "padEnd" | "replace" => self.data(&m.object, depth),
                _ => None,
            };
        }
        if self.helper {
            return None;
        }
        let f = self.function(&c.callee)?;
        self.helper = true;
        self.bind_argument(f)?;
        let (last, pre) = f.body.as_ref()?.statements.split_last()?;
        for stmt in pre {
            self.local(stmt, depth)?;
        }
        let Statement::ReturnStatement(ret) = last else {
            return None;
        };
        self.data(ret.argument.as_ref()?, depth)?;
        self.helper = false;
        Some(())
    }

    fn bind_argument(&mut self, f: &'a Function<'a>) -> Option<()> {
        if f.r#async || f.generator || f.params.rest.is_some() {
            return None;
        }
        for p in &f.params.items {
            let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                return None;
            };
            if p.initializer.is_some() {
                return None;
            }
            self.values.insert(stable(self.sem.scoping(), id)?);
        }
        Some(())
    }

    fn local(&mut self, stmt: &'a Statement<'a>, depth: u8) -> Option<()> {
        let d = constant(stmt)?;
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        self.data(d.init.as_ref()?, depth)?;
        self.values.insert(stable(self.sem.scoping(), id)?);
        Some(())
    }

    fn prefix(&mut self, stmt: &'a Statement<'a>) -> Option<()> {
        if matches!(stmt, Statement::FunctionDeclaration(_)) {
            return Some(());
        }
        if let Some(cell) = state(self.sem, stmt) {
            self.data(cell.initial, 0)?;
            self.values.insert(cell.key);
        } else if let Some(c) = call(stmt) {
            let [setup, deps] = c.arguments.as_slice() else {
                return None;
            };
            if c.optional
                || imported(self.sem, &c.callee)? != ("react", "useEffect")
                || !matches!(
                    setup.as_expression()?,
                    Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_)
                )
            {
                return None;
            }
            let Expression::ArrayExpression(list) = deps.as_expression()? else {
                return None;
            };
            for arg in &list.elements {
                self.data(arg.as_expression()?, 0)?;
            }
        } else if let Some(d) = constant(stmt)
            && let Some(Expression::CallExpression(c)) = &d.init
            && imported(self.sem, &c.callee) == Some(("react", "useRef"))
        {
            let BindingPattern::BindingIdentifier(id) = &d.id else {
                return None;
            };
            let [v] = c.arguments.as_slice() else {
                return None;
            };
            if c.optional || !matches!(v.as_expression()?, Expression::NullLiteral(_)) {
                return None;
            }
            self.refs.insert(stable(self.sem.scoping(), id)?);
        } else {
            self.local(stmt, 0)?;
        }
        Some(())
    }

    fn props(&mut self, obj: &'a ObjectExpression<'a>, depth: u8, config: bool) -> Option<()> {
        let d = self.tick(depth)?;
        for field in &obj.properties {
            let ObjectPropertyKind::ObjectProperty(p) = field else {
                return None;
            };
            let k = name(&p.key)?;
            let value = p.value.without_parentheses();
            if !config {
                self.data(value, d)?;
                continue;
            }
            match k {
                "children" => self.node(value, d)?,
                "style" => self.style(value, d)?,
                "dangerouslySetInnerHTML" | "__source" | "__self" => return None,
                _ if k == "ref" || k.starts_with("on") => {
                    if !matches!(
                        value,
                        Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_)
                    ) && self.function(value).is_none()
                        && !read(self.sem.scoping(), value).is_some_and(|s| self.refs.contains(&s))
                    {
                        self.data(value, d)?;
                    }
                }
                _ => self.data(value, d)?,
            }
        }
        Some(())
    }

    fn style(&mut self, e: Expr<'a>, depth: u8) -> Option<()> {
        let d = self.tick(depth)?;
        match e.without_parentheses() {
            Expression::ConditionalExpression(t) => {
                self.data(&t.test, d)?;
                self.style(&t.consequent, d)?;
                self.style(&t.alternate, d)
            }
            Expression::ObjectExpression(o) => self.props(o, d, false),
            _ => self.data(e, d),
        }
    }

    fn node(&mut self, e: Expr<'a>, depth: u8) -> Option<()> {
        let d = self.tick(depth)?;
        match e.without_parentheses() {
            Expression::CallExpression(c) if let Some((tag, config)) = constructor(self.sem, e) => {
                let Expression::StringLiteral(s) = tag.without_parentheses() else {
                    return None;
                };
                let tag = s.value.as_str()?;
                if !tag.as_bytes().first()?.is_ascii_lowercase()
                    || !tag.bytes().all(|b| b.is_ascii_alphanumeric())
                {
                    return None;
                }
                self.hosts += 1;
                self.props(config, d, true)?;
                if let Some(k) = c.arguments.get(2) {
                    self.data(k.as_expression()?, d)?;
                }
            }
            Expression::CallExpression(c)
                if !self.mapped
                    && !c.optional
                    && let Expression::StaticMemberExpression(m) =
                        c.callee.without_parentheses()
                    && m.property.name == "map"
                    && !m.optional =>
            {
                if !self.arrays.contains(&read(self.sem.scoping(), &m.object)?) {
                    return None;
                }
                let [arg] = c.arguments.as_slice() else {
                    return None;
                };
                let Expression::FunctionExpression(f) = arg.as_expression()? else {
                    return None;
                };
                if f.params.items.len() > 2 {
                    return None;
                }
                self.bind_argument(f)?;
                let [Statement::ReturnStatement(ret)] = f.body.as_ref()?.statements.as_slice()
                else {
                    return None;
                };
                self.mapped = true;
                self.node(ret.argument.as_ref()?, d)?;
                self.mapped = false;
            }
            Expression::ArrayExpression(a) => {
                for item in &a.elements {
                    self.node(item.as_expression()?, d)?;
                }
            }
            Expression::ConditionalExpression(t) => {
                self.data(&t.test, d)?;
                self.node(&t.consequent, d)?;
                self.node(&t.alternate, d)?;
            }
            Expression::LogicalExpression(l) => {
                self.data(&l.left, d)?;
                self.node(&l.right, d)?;
            }
            _ => self.data(e, d)?,
        }
        Some(())
    }
}

fn component<'a>(
    f: &'a Function<'a>,
    sem: &'a Semantic<'a>,
    arrays: &BTreeSet<u32>,
) -> Option<(Bytes, Records)> {
    let mut check = Check {
        sem,
        arrays,
        props: BTreeMap::new(),
        records: Records::new(),
        values: BTreeSet::new(),
        refs: BTreeSet::new(),
        remaining: 512,
        helper: false,
        mapped: false,
        hosts: 0,
    };
    stable(sem.scoping(), f.id.as_ref()?)?;
    check.parameters(f)?;
    let (last, pre) = f.body.as_ref()?.statements.split_last()?;
    for stmt in pre {
        check.prefix(stmt)?;
    }
    let Statement::ReturnStatement(ret) = last else {
        return None;
    };
    check.node(ret.argument.as_ref()?, 0)?;
    (check.hosts > 0).then_some((range(f.span), check.records))
}

fn components<'a>(
    p: &'a Program<'a>,
    sem: &'a Semantic<'a>,
) -> Option<BTreeMap<String, (Bytes, Records)>> {
    let arrays = surface(p, sem)?;
    let mut found = BTreeMap::new();
    for f in exported(p).take(32) {
        if let Some(decl) = component(f, sem, &arrays)
            && let Some(id) = key(f.id.as_ref()?.name.as_str())
        {
            found.insert(id.to_owned(), decl);
        }
    }
    (!found.is_empty()).then_some(found)
}

#[must_use]
pub fn static_renders([left, right]: [&str; 2]) -> Vec<StaticRender> {
    let Some(a) = inspect(left, components).ok().flatten() else {
        return vec![];
    };
    let Some(mut b) = inspect(right, components).ok().flatten() else {
        return vec![];
    };
    a.into_iter()
        .filter_map(|(export, (first, mut records))| {
            let (last, other) = b.remove(&export)?;
            for (k, v) in other {
                records.entry(k).or_default().extend(v);
            }
            Some(StaticRender {
                export,
                declarations: [first, last],
                records,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::static_renders;

    fn module(body: &str) -> String {
        format!(
            "import {{jsx as h}} from 'react/jsx-runtime';export function Screen({{t:label}}){{{body}}}"
        )
    }

    #[test]
    fn lexical_props_use_the_union_of_reached_data_reads() {
        let left = module("return h('span',{children:label.before})");
        let right = module("return h('b',{children:label.after})");
        let rows = static_renders([&left, &right]);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].export, "Screen");
        assert!(
            rows[0].records["t"]
                .iter()
                .map(String::as_str)
                .eq(["after", "before"])
        );
    }

    #[test]
    fn rendering_declines_uncontrolled_execution() {
        let left = module("return h('p',{})");
        for expr in [
            "Date.now()",
            "Math.random()",
            "globalThis",
            "window.innerWidth",
            "eval('1')",
            "label[call()]",
            "label.constructor",
            "arguments[0]",
            "new Date()",
            "x.toString()",
            "String(h)",
            "(() => 1)()",
            "Math.min(...unknown)",
            "import('x')",
            "this",
            "h('Foo',{})",
        ] {
            let right = module(&format!("return h('p',{{children:{expr}}})"));
            assert_eq!(static_renders([&left, &right]).len(), 0, "{expr}");
        }
        for body in [
            "const Math=label;return h('p',{children:Math.floor(2)})",
            "return h('p',{get children(){return 1}})",
            "return h('p',{[label.field]:'id'})",
            "return h('p',{...label})",
            "function loop(v){return loop(v)} return h('b',{children:loop(0)})",
            "return h('p',{children:h('x-element',{})})",
            "return h('p',{dangerouslySetInnerHTML:{__html:'safe'}})",
            "return h('p',{children:function secret(){}})",
            "return h(label,{})",
            "const h=label;return h('p',{})",
        ] {
            assert_eq!(static_renders([&left, &module(body)]).len(), 0, "{body}");
        }
        for prefix in [
            "import 'lib';",
            "import {x} from './dep';",
            "const n=Date.now();",
            "start();",
            "export * from 'mod';",
        ] {
            assert_eq!(
                static_renders([&left, &format!("{prefix}{left}")]).len(),
                0,
                "{prefix}"
            );
        }
    }
}
