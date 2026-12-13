use super::{Bytes, Expr, ListCheck, Outcome, Pattern, Tree, range};
use crate::frontend::emitted_jsx::{Props, element, name, read, stable};
use oxc_ast::ast::{BindingPattern, Expression, Function, Statement};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct MappedReturn {
    pub(crate) sides: [Invocation; 2],
    props: BTreeMap<String, &'static str>,
    pub(crate) query: &'static str,
    pub(crate) matches: [usize; 2],
}

#[derive(Serialize)]
pub(crate) struct Invocation {
    returned: Bytes,
    initializer: Bytes,
    mapping: Bytes,
    callback: Bytes,
    pub(crate) root_role: &'static str,
    pub(crate) keys: Vec<u32>,
    pub(crate) item_roles: Vec<&'static str>,
}

fn returned<'a>(f: &'a Function<'a>) -> Option<(Bytes, Expr<'a>)> {
    let body = f.body.as_ref()?;
    let [Statement::ReturnStatement(ret)] = body.statements.as_slice() else {
        return None;
    };
    if f.r#async || f.generator || !body.directives.is_empty() || f.params.rest.is_some() {
        return None;
    }
    Some((
        range(ret.span),
        ret.argument.as_ref()?.without_parentheses(),
    ))
}

fn props(f: &Function<'_>, sem: &Semantic<'_>) -> Option<BTreeMap<u32, String>> {
    let mut bindings = BTreeMap::new();
    let param = match f.params.items.as_slice() {
        [] => return Some(bindings),
        [p] if p.initializer.is_none() => p,
        _ => return None,
    };
    let BindingPattern::ObjectPattern(obj) = &param.pattern else {
        return None;
    };
    if obj.properties.len() > 16 || obj.rest.is_some() {
        return None;
    }
    for p in &obj.properties {
        let BindingPattern::BindingIdentifier(id) = &p.value else {
            return None;
        };
        let key = name(&p.key)?;
        if matches!(key, "ref" | "key" | "constructor" | "prototype") {
            return None;
        }
        bindings.insert(stable(sem.scoping(), id)?, key.to_owned());
    }
    Some(bindings)
}

struct Checker<'a> {
    sem: &'a Semantic<'a>,
    props: BTreeMap<u32, String>,
}

impl<'a> Checker<'a> {
    fn host(&self, e: Expr<'a>, key: Option<u32>) -> Option<Props<'a>> {
        let Expression::CallExpression(c) = e.without_parentheses() else {
            return None;
        };
        let (tag, config) = element(self.sem, e)?;
        let Expression::StringLiteral(tag) = tag.without_parentheses() else {
            return None;
        };
        if !matches!(tag.value.as_str()?, "div" | "span" | "button") {
            return None;
        }
        match (key, c.arguments.as_slice()) {
            (None, [_, _]) => (),
            (Some(binding), [_, _, k])
                if read(self.sem.scoping(), k.as_expression()?)? == binding => {}
            _ => return None,
        }
        for (&field, &value) in &config {
            if field == "children" {
                continue;
            }
            if !matches!(
                field,
                "role" | "aria-live" | "aria-atomic" | "aria-label" | "className"
            ) {
                return None;
            }
            if matches!(value.without_parentheses(), Expression::StringLiteral(_)) {
                continue;
            }
            if field != "aria-label" || !self.props.contains_key(&read(self.sem.scoping(), value)?)
            {
                return None;
            }
        }
        Some(config)
    }

    fn item(&self, e: Expr<'a>, key: Option<u32>, depth: usize) -> Option<()> {
        if depth > 16 {
            return None;
        }
        if let Some(child) = self.host(e, key)?.get("children") {
            if let Expression::ArrayExpression(array) = child.without_parentheses() {
                for item in &array.elements {
                    self.item(item.as_expression()?, None, depth + 1)?;
                }
            } else {
                self.item(child, None, depth + 1)?;
            }
        }
        Some(())
    }
}

fn labels(tree: &Tree) -> Option<Vec<&'static str>> {
    tree.nodes
        .iter()
        .map(|n| match n.mapping.possible.as_slice() {
            [Some(role)] => Some(*role),
            _ => None,
        })
        .collect()
}

fn invocation<'a>(
    f: &'a Function<'a>,
    sem: &'a Semantic<'a>,
    pattern: &Pattern,
    input: &mut BTreeMap<String, &'static str>,
) -> Option<Invocation> {
    let (returned_span, root) = returned(f)?;
    let checker = Checker {
        sem,
        props: props(f, sem)?,
    };
    let child = checker
        .host(root, None)?
        .get("children")?
        .without_parentheses();
    let Expression::CallExpression(c) = child else {
        return None;
    };
    if range(c.span) != pattern.mapping.call {
        return None;
    }
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    let Expression::FunctionExpression(callback) = arg.as_expression()?.without_parentheses()
    else {
        return None;
    };
    let [param] = callback.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &param.pattern else {
        return None;
    };
    let (_, item) = returned(callback)?;
    checker.item(item, Some(stable(sem.scoping(), id)?), 0)?;
    let (initializer, keys) = pattern.origin.private_keys(c, sem)?;
    let [root_role]: [&str; 1] = labels(&pattern.fixed)?.try_into().ok()?;
    let item_roles = labels(&pattern.item)?;
    if item_roles.is_empty() || keys.len() * item_roles.len() > 128 {
        return None;
    }
    for key in checker.props.into_values() {
        input.insert(key, "sample");
    }
    Some(Invocation {
        returned: returned_span,
        initializer,
        mapping: range(c.span),
        callback: range(callback.span),
        root_role,
        keys,
        item_roles,
    })
}

impl ListCheck {
    pub(in crate::frontend::hosts) fn mapped_return<'a>(
        &self,
        functions: [&'a Function<'a>; 2],
        modules: [&'a Semantic<'a>; 2],
    ) -> Option<MappedReturn> {
        let Outcome::Checked(checked) = &self.0 else {
            return None;
        };
        let mut props = BTreeMap::new();
        let sides = [
            invocation(functions[0], modules[0], &checked.sides[0], &mut props)?,
            invocation(functions[1], modules[1], &checked.sides[1], &mut props)?,
        ];
        for count in checked
            .counts
            .iter()
            .filter(|c| c.role != "generic")
            .chain(checked.counts.iter().filter(|c| c.role == "generic"))
        {
            let matches =
                std::array::from_fn(|i| count.fixed[i] + sides[i].keys.len() * count.per_visit[i]);
            if matches[0] != matches[1] {
                return Some(MappedReturn {
                    sides,
                    props,
                    query: count.role,
                    matches,
                });
            }
        }
        None
    }
}
