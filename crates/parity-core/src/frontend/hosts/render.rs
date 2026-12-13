use super::{Bytes, Expr, imported, range, stable};
use crate::frontend::emitted_jsx::{constructor, name};
use oxc_ast::ast::{
    BindingPattern, CallExpression, Expression, Function, ObjectExpression, ObjectPropertyKind,
    Statement, VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Hook {
    Ref { call: Bytes },
    Effect { call: Bytes, setup: Bytes },
}

#[derive(Serialize)]
pub struct InitialRender {
    pub(super) record_props: BTreeSet<String>,
    hooks: Vec<Hook>,
    returned: Bytes,
    constructors: Vec<Bytes>,
    #[serde(skip)]
    pub(super) alt_props: BTreeMap<Bytes, String>,
}

#[derive(Clone, Copy)]
enum Binding<'a> {
    Prop(&'a str),
    Ref,
}

struct Check<'a> {
    semantic: &'a Semantic<'a>,
    values: BTreeMap<u32, Binding<'a>>,
    remaining: usize,
    result: InitialRender,
}

fn arguments<'a, const N: usize>(call: &'a CallExpression<'a>) -> Option<[Expr<'a>; N]> {
    if call.optional || call.arguments.len() != N {
        return None;
    }
    let mut args = [&call.callee; N];
    for (slot, arg) in args.iter_mut().zip(&call.arguments) {
        *slot = arg.as_expression()?.without_parentheses();
    }
    Some(args)
}

impl<'a> Check<'a> {
    fn parameters(&mut self, f: &'a Function<'a>) -> Option<()> {
        if f.params.rest.is_some() {
            return None;
        }
        let p = match f.params.items.as_slice() {
            [] => return Some(()),
            [p] if p.initializer.is_none() => p,
            _ => return None,
        };
        let BindingPattern::ObjectPattern(obj) = &p.pattern else {
            return None;
        };
        if obj.rest.is_some() || obj.properties.len() > 32 {
            return None;
        }
        for field in &obj.properties {
            let BindingPattern::BindingIdentifier(id) = &field.value else {
                return None;
            };
            let symbol = stable(self.semantic.scoping(), id)?;
            self.values.insert(symbol, Binding::Prop(name(&field.key)?));
        }
        Some(())
    }

    fn read(&self, e: Expr<'a>) -> Option<Binding<'a>> {
        let Expression::Identifier(id) = e.without_parentheses() else {
            return None;
        };
        let scope = self.semantic.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        self.values.get(&scope.symbol_span(symbol).start).copied()
    }

    fn hook(&mut self, statement: &'a Statement<'a>) -> Option<()> {
        match statement {
            Statement::VariableDeclaration(d) if d.kind == VariableDeclarationKind::Const => {
                let [decl] = d.declarations.as_slice() else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(id) = &decl.id else {
                    return None;
                };
                let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses()
                else {
                    return None;
                };
                if imported(self.semantic, &c.callee)? != ("react", "useRef")
                    || !matches!(arguments(c)?, [Expression::NullLiteral(_)])
                {
                    return None;
                }
                self.result.hooks.push(Hook::Ref {
                    call: range(c.span),
                });
                self.values
                    .insert(stable(self.semantic.scoping(), id)?, Binding::Ref);
            }
            Statement::ExpressionStatement(stmt) => {
                let Expression::CallExpression(c) = stmt.expression.without_parentheses() else {
                    return None;
                };
                let [setup, deps] = arguments(c)?;
                let Expression::FunctionExpression(f) = setup else {
                    return None;
                };
                if imported(self.semantic, &c.callee)? != ("react", "useEffect")
                    || f.r#async
                    || f.generator
                    || !matches!(deps, Expression::ArrayExpression(_))
                {
                    return None;
                }
                self.value(deps, 0, false)?;
                self.result.hooks.push(Hook::Effect {
                    call: range(c.span),
                    setup: range(f.span),
                });
            }
            _ => return None,
        }
        Some(())
    }

    fn fields(&mut self, obj: &'a ObjectExpression<'a>, depth: usize, config: bool) -> Option<()> {
        let mut seen = BTreeSet::new();
        for field in &obj.properties {
            let ObjectPropertyKind::ObjectProperty(p) = field else {
                return None;
            };
            let key = name(&p.key)?;
            if !seen.insert(key) || (config && matches!(key, "key" | "__self" | "__source")) {
                return None;
            }
            if config
                && key == "alt"
                && let Some(Binding::Prop(prop)) = self.read(&p.value)
            {
                self.result
                    .alt_props
                    .insert(range(p.value.span()), prop.to_owned());
            }
            self.value(&p.value, depth + 1, true)?;
        }
        Some(())
    }

    fn value(&mut self, e: Expr<'a>, depth: usize, jsx: bool) -> Option<()> {
        self.remaining = self.remaining.checked_sub(1)?;
        if depth > 32 {
            return None;
        }
        match e.without_parentheses() {
            Expression::StringLiteral(_)
            | Expression::BooleanLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::NullLiteral(_)
            | Expression::FunctionExpression(_)
            | Expression::ArrowFunctionExpression(_) => (),
            Expression::Identifier(_) => {
                self.read(e)?;
            }
            Expression::StaticMemberExpression(m) if !m.optional => {
                let Binding::Prop(key) = self.read(&m.object)? else {
                    return None;
                };
                self.result.record_props.insert(key.to_owned());
            }
            Expression::ArrayExpression(a) => {
                for item in &a.elements {
                    self.value(item.as_expression()?, depth + 1, jsx)?;
                }
            }
            Expression::ObjectExpression(obj) if jsx => self.fields(obj, depth, false)?,
            Expression::CallExpression(c) if jsx && c.arguments.len() == 2 => {
                let (tag, config) = constructor(self.semantic, e)?;
                if !matches!(tag.without_parentheses(), Expression::StringLiteral(_)) {
                    imported(self.semantic, tag)?;
                }
                self.fields(config, depth, true)?;
                self.result.constructors.push(range(c.span));
            }
            _ => return None,
        }
        Some(())
    }
}

pub(super) fn check<'a>(f: &'a Function<'a>, semantic: &'a Semantic<'a>) -> Option<InitialRender> {
    let body = f.body.as_ref()?;
    let (Statement::ReturnStatement(ret), prefix) = body.statements.split_last()? else {
        return None;
    };
    if prefix.len() > 16 || !body.directives.is_empty() {
        return None;
    }
    let mut check = Check {
        semantic,
        values: BTreeMap::new(),
        remaining: 256,
        result: InitialRender {
            record_props: BTreeSet::new(),
            hooks: Vec::new(),
            returned: range(ret.span),
            constructors: Vec::new(),
            alt_props: BTreeMap::new(),
        },
    };
    check.parameters(f)?;
    for statement in prefix {
        check.hook(statement)?;
    }
    check.value(ret.argument.as_ref()?, 0, true)?;
    Some(check.result)
}

impl InitialRender {
    pub(super) fn contains(&self, call: Bytes) -> bool {
        self.constructors.contains(&call)
    }
}
