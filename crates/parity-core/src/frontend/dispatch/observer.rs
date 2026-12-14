use super::{
    BindingPattern, DispatchSite, Expression, Function, Program, Scoping, Semantic, Statement,
    VariableDeclarationKind, exported, inspect, key, pattern, read, site, stable,
};
use oxc_ast::ast::CallExpression;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct RegExpObservation {
    pub export: String,
    pub method: String,
    pub inputs: Vec<&'static str>,
    pub exec_argument: &'static str,
    pub sites: [DispatchSite; 2],
}

type Strings = BTreeMap<u32, &'static str>;

fn text(e: &Expression<'_>, scope: &Scoping, strings: &Strings, depth: u8) -> Option<&'static str> {
    if depth > 16 {
        return None;
    }
    match e.without_parentheses() {
        Expression::Identifier(_) => strings.get(&read(scope, e)?).copied(),
        Expression::CallExpression(c) if !c.optional && c.arguments.is_empty() => {
            let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
                return None;
            };
            if m.optional {
                return None;
            }
            let s = text(&m.object, scope, strings, depth + 1)?;
            match m.property.name.as_str() {
                "trim" | "trimStart" | "trimEnd" => Some(s),
                "toLowerCase" => Some("a"),
                "toUpperCase" => Some("A"),
                _ => None,
            }
        }
        _ => None,
    }
}

struct Trace {
    arity: usize,
    method: String,
    input: &'static str,
    site: DispatchSite,
}

fn trace<'a>(
    c: &'a CallExpression<'a>,
    sem: &Semantic<'a>,
    strings: &Strings,
    arity: usize,
    consumed: bool,
) -> Option<Trace> {
    let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
        return None;
    };
    if c.optional || m.optional {
        return None;
    }
    let method = m.property.name.as_str();
    let (head, rest) = c.arguments.split_first()?;
    let first = head.as_expression()?;
    let (receiver, argument) = match (method, rest) {
        ("test" | "exec", []) => (&m.object, first),
        ("match" | "search" | "split", []) => (first, &m.object),
        ("matchAll", []) if consumed => (first, &m.object),
        ("replace" | "replaceAll", [tail])
            if matches!(
                tail.as_expression()?,
                Expression::StringLiteral(_)
                    | Expression::FunctionExpression(_)
                    | Expression::ArrowFunctionExpression(_)
            ) =>
        {
            (first, &m.object)
        }
        _ => return None,
    };
    let re = pattern(receiver, sem)?;
    let raw = re.raw?;
    let flags = raw.rsplit_once('/')?.1;
    if matches!(method, "replaceAll" | "matchAll") && !flags.contains('g') {
        return None;
    }
    Some(Trace {
        arity,
        method: method.to_owned(),
        input: text(argument, sem.scoping(), strings, 0)?,
        site: site(c, re)?,
    })
}

fn first<'a>(
    mut expr: &'a Expression<'a>,
    sem: &Semantic<'a>,
    strings: &Strings,
    arity: usize,
) -> Option<Trace> {
    for _ in 0..24 {
        expr = match expr.without_parentheses() {
            Expression::StaticMemberExpression(m) => &m.object,
            Expression::ComputedMemberExpression(m) => &m.object,
            Expression::UnaryExpression(u) => &u.argument,
            Expression::BinaryExpression(b) => &b.left,
            Expression::LogicalExpression(l) => &l.left,
            Expression::ConditionalExpression(t) => &t.test,
            Expression::CallExpression(c) => {
                let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
                    return None;
                };
                if let Some(t) = trace(c, sem, strings, arity, false) {
                    return Some(t);
                }
                if !m.optional
                    && !c.optional
                    && m.property.name == "next"
                    && c.arguments.is_empty()
                    && let Expression::CallExpression(inner) = m.object.without_parentheses()
                    && let Some(t) = trace(inner, sem, strings, arity, true)
                {
                    return Some(t);
                }
                &m.object
            }
            _ => return None,
        }
    }
    None
}

fn prefix<'a>(f: &'a Function<'a>, sem: &Semantic<'a>) -> Option<Trace> {
    let scope = sem.scoping();
    let arity = f.params.items.len();
    if f.r#async || f.generator || f.params.rest.is_some() || !(1..=8).contains(&arity) {
        return None;
    }
    let mut strings = Strings::new();
    for param in &f.params.items {
        let BindingPattern::BindingIdentifier(id) = &param.pattern else {
            return None;
        };
        if param.initializer.is_some() {
            return None;
        }
        strings.insert(stable(scope, id)?, "a");
    }
    for stmt in &f.body.as_ref()?.statements {
        let expr = match stmt {
            Statement::VariableDeclaration(d)
                if matches!(
                    d.kind,
                    VariableDeclarationKind::Const | VariableDeclarationKind::Let
                ) =>
            {
                for item in &d.declarations {
                    let BindingPattern::BindingIdentifier(id) = &item.id else {
                        return None;
                    };
                    let init = item.init.as_ref()?;
                    if let Some(value) = text(init, scope, &strings, 0) {
                        strings.insert(stable(scope, id)?, value);
                    } else if !matches!(
                        init,
                        Expression::StringLiteral(_)
                            | Expression::BooleanLiteral(_)
                            | Expression::NumericLiteral(_)
                            | Expression::RegExpLiteral(_)
                            | Expression::NullLiteral(_)
                    ) {
                        return first(init, sem, &strings, arity);
                    }
                }
                continue;
            }
            Statement::IfStatement(s) => {
                if let Expression::UnaryExpression(u) = s.test.without_parentheses()
                    && u.operator.as_str() == "!"
                    && s.alternate.is_none()
                    && text(&u.argument, scope, &strings, 0).is_some()
                {
                    continue;
                }
                &s.test
            }
            Statement::ExpressionStatement(s) => &s.expression,
            Statement::ReturnStatement(s) => s.argument.as_ref()?,
            Statement::ForOfStatement(s) if !s.r#await => &s.right,
            _ => return None,
        };
        return first(expr, sem, &strings, arity);
    }
    None
}

fn traces<'a>(program: &'a Program<'a>, sem: &'a Semantic<'a>) -> Option<BTreeMap<String, Trace>> {
    let results: BTreeMap<_, _> = exported(program)
        .take(64)
        .filter_map(|f| {
            let id = f.id.as_ref()?;
            stable(sem.scoping(), id)?;
            Some((key(id.name.as_str())?, prefix(f, sem)?))
        })
        .collect();
    (!results.is_empty()).then_some(results)
}

#[must_use]
pub fn regexp_observation([left, right]: [&str; 2]) -> Option<RegExpObservation> {
    if !left.contains('/') || !right.contains('/') {
        return None;
    }
    let a = inspect(left, traces).ok()??;
    let mut b = inspect(right, traces).ok()??;
    a.into_iter().find_map(|(export, x)| {
        let y = b.remove(&export)?;
        (x.arity == y.arity
            && x.input == y.input
            && x.method == y.method
            && x.site.unicode != y.site.unicode)
            .then(|| RegExpObservation {
                export,
                method: x.method,
                inputs: vec!["a"; x.arity],
                exec_argument: x.input,
                sites: [x.site, y.site],
            })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair(body: &str) -> Option<RegExpObservation> {
        let program = format!("export function read(x,y){{{body}}}");
        regexp_observation([&program.replace("FLAG", ""), &program.replace("FLAG", "u")])
    }

    #[test]
    fn original_bindings_and_primitive_transforms() {
        for body in [
            "const a = y.trim().toUpperCase();return /z/FLAG.test(a)",
            "let a=x.trimEnd(); const r=/z/gFLAG;if(!a)return null;return a.toUpperCase().replaceAll(r, () => '0')",
            "return y.toUpperCase().matchAll(/z/gFLAG).next().value",
        ] {
            let plan = pair(body).unwrap();
            assert_eq!(plan.inputs, ["a", "a"]);
            assert_eq!(plan.exec_argument, "A");
            assert!(!plan.sites[0].unicode && plan.sites[1].unicode);
        }
    }

    #[test]
    fn cannot_skip_coercions_or_select_a_later_effect() {
        for body in [
            "return /a/FLAG.test({toString(){throw x}})",
            "return /a/FLAG.exec(new String(x))",
            "return /a/FLAG.exec(x,x)",
            "return x.split(/a/FLAG,0)",
            "return x.replaceAll(/a/FLAG,'')",
            "return x.matchAll(/a/gFLAG)",
            "return x.matchAll(/a/FLAG).next()",
            "return x.matchAll(/a/gFLAG).return()",
            "return x.replace(/a/FLAG, fail())",
            "const p=x; x='b'; return /a/FLAG.test(p)",
            "if(!x) return /a/FLAG.test(x);",
            "return false && x.search(/a/FLAG)",
            "return x.normalize().split(/a/FLAG)",
            "return x.match(/a/).split(/a/FLAG)",
            "const p=/a/FLAG; p.exec=()=>null; return p.test(x)",
            "try{return x.match(/a/FLAG)}catch{return null}",
            "throw 1;return x.replace(/a/FLAG,'')",
            "return x[dynamic()].replace(/a/FLAG,'')",
        ] {
            assert!(pair(body).is_none(), "{body}");
        }
    }
}
