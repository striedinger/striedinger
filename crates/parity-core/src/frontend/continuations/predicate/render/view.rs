use super::{
    AsyncLibrary, Bytes, Output, binding, component::Owner, exported, fields, imported, project,
    range, read, record_slot, stable,
};
use oxc_ast::ast::{Expression, Function, Program, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub(super) enum Element {
    Host { tag: String },
    Imported { path: String, export: String },
}

#[derive(Serialize)]
pub(super) struct View {
    sha256: String,
    declaration: Bytes,
    binding: Bytes,
    test: Bytes,
    descriptor: Bytes,
    pub element: Element,
    pub when: bool,
}

pub(super) fn span(expr: &Expression<'_>) -> Bytes {
    range(expr.without_parentheses().span())
}

type Props<'a> = BTreeMap<&'a str, &'a Expression<'a>>;

pub(super) fn element<'a>(
    semantic: &'a Semantic<'a>,
    expr: &'a Expression<'a>,
) -> Option<(&'a Expression<'a>, Props<'a>)> {
    let Expression::CallExpression(call) = expr.without_parentheses() else {
        return None;
    };
    if call.optional
        || !(2..=3).contains(&call.arguments.len())
        || !matches!(
            imported(semantic, &call.callee),
            Some(("react/jsx-runtime", "jsx" | "jsxs"))
        )
    {
        return None;
    }
    if call.arguments.len() == 3 {
        call.arguments[2].as_expression()?;
    }
    let Expression::ObjectExpression(obj) = call.arguments[1].as_expression()? else {
        return None;
    };
    Some((call.arguments[0].as_expression()?, fields(obj)?))
}

pub(super) fn children<'a>(
    f: &'a Function<'a>,
    semantic: &'a Semantic<'a>,
    mut visit: impl FnMut(&'a Expression<'a>),
) -> Option<()> {
    let Statement::ReturnStatement(ret) = f.body.as_ref()?.statements.last()? else {
        return None;
    };
    let mut pending = vec![ret.argument.as_ref()?];
    while let Some(expr) = pending.pop() {
        let item = expr.without_parentheses();
        visit(item);
        if let Some((_, props)) = element(semantic, item)
            && let Some(child) = props.get("children")
        {
            pending.push(*child);
        } else if let Expression::ArrayExpression(list) = item {
            for entry in &list.elements {
                if let Some(e) = entry.as_expression() {
                    pending.push(e);
                }
            }
        }
    }
    Some(())
}

fn choice<'a>(
    expr: &'a Expression<'a>,
    semantic: &'a Semantic<'a>,
    key: u32,
    flag: &str,
) -> Option<(Bytes, bool, &'a Expression<'a>)> {
    let Expression::ConditionalExpression(branch) = expr else {
        return None;
    };
    let (test, negated) = match branch.test.without_parentheses() {
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
            (u.argument.without_parentheses(), true)
        }
        test => (test, false),
    };
    let Expression::StaticMemberExpression(field) = test else {
        return None;
    };
    if field.optional
        || field.property.name != flag
        || read(semantic.scoping(), &field.object) != Some(key)
    {
        return None;
    }
    let (yes, no) = (
        branch.consequent.without_parentheses(),
        branch.alternate.without_parentheses(),
    );
    let (when, descriptor) = match (yes, no) {
        (Expression::NullLiteral(_), other) => (negated, other),
        (other, Expression::NullLiteral(_)) => (!negated, other),
        _ => return None,
    };
    Some((span(&branch.test), when, descriptor))
}

pub(super) fn branch(
    program: &Program<'_>,
    semantic: &Semantic<'_>,
    owner: &Owner,
    output: &Output,
    lib: &AsyncLibrary<'_>,
    text: &str,
) -> Option<View> {
    let scope = semantic.scoping();
    let target = &owner.target;
    let function = exported(program).find(|f| {
        f.id.as_ref()
            .is_some_and(|id| id.name == target.export.as_str())
    })?;
    stable(scope, function.id.as_ref()?)?;
    let [param] = function.params.items.as_slice() else {
        return None;
    };
    if function.r#async || param.initializer.is_some() || function.params.rest.is_some() {
        return None;
    }
    let bound = binding(&param.pattern, &target.prop)?;
    let slot = record_slot(semantic, bound)?;
    let mut choices = vec![];
    children(function, semantic, |expr| {
        if let Some(item) = choice(expr, semantic, slot, &output.flag) {
            choices.push(item);
        }
    })?;
    let [(condition, when, descriptor)] = choices.try_into().ok()?;
    let (tag, _) = element(semantic, descriptor)?;
    let element = match tag {
        Expression::StringLiteral(s) if s.value.len() <= 256 && !s.value.is_empty() => {
            Element::Host {
                tag: s.value.as_str()?.into(),
            }
        }
        _ => {
            let (request, export) = imported(semantic, tag)?;
            let path = project::resolve(&lib.files, &BTreeMap::new(), &target.path, request, false)
                .ok()?;
            Element::Imported {
                path,
                export: export.into(),
            }
        }
    };
    Some(View {
        sha256: crate::sha256(text.as_bytes()),
        declaration: range(function.span),
        binding: range(bound.span),
        test: condition,
        descriptor: span(descriptor),
        element,
        when,
    })
}
