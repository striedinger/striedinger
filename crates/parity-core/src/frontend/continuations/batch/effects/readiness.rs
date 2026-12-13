use super::{
    BindingPattern, Bytes, Expression, Semantic, Statement, constant, exported, global, imported,
    range, read, stable,
};
use crate::frontend::emitted_jsx::{fields, inspect};
use oxc_span::GetSpan;
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Mount {
    pub path: String,
    pub sha256: String,
    pub export: String,
    hook: Bytes,
    state: Bytes,
    check: Bytes,
    document: Bytes,
}

pub(super) fn empty_state(sem: &Semantic<'_>, stmt: &Statement<'_>) -> Option<(u32, u32, Bytes)> {
    let d = constant(stmt)?;
    let BindingPattern::ArrayPattern(pattern) = &d.id else {
        return None;
    };
    let [
        Some(BindingPattern::BindingIdentifier(value)),
        Some(BindingPattern::BindingIdentifier(set)),
    ] = pattern.elements.as_slice()
    else {
        return None;
    };
    let Expression::CallExpression(c) = d.init.as_ref()? else {
        return None;
    };
    if pattern.rest.is_some()
        || c.optional
        || !c.arguments.is_empty()
        || imported(sem, &c.callee)? != ("react", "useState")
    {
        return None;
    }
    Some((
        stable(sem.scoping(), value)?,
        stable(sem.scoping(), set)?,
        range(c.span),
    ))
}

pub(super) fn mount(path: &str, source: &str, name: &str) -> Option<Mount> {
    inspect(source, |program, sem| {
        let scope = sem.scoping();
        let f = exported(program).find(|f| f.id.as_ref().is_some_and(|id| id.name == name))?;
        stable(scope, f.id.as_ref()?)?;
        let [first, mid @ .., test, Statement::ReturnStatement(ret)] =
            f.body.as_ref()?.statements.as_slice()
        else {
            return None;
        };
        if f.r#async
            || !mid
                .iter()
                .all(|s| constant(s).is_some() || super::call(s).is_some())
        {
            return None;
        }
        let (value, _, state) = empty_state(sem, first)?;
        let check = constant(test)?;
        let BindingPattern::BindingIdentifier(flag) = &check.id else {
            return None;
        };
        let Expression::LogicalExpression(and) = check.init.as_ref()? else {
            return None;
        };
        let Expression::BinaryExpression(known) = &and.left else {
            return None;
        };
        if and.operator.as_str() != "&&"
            || known.operator.as_str() != "!=="
            || read(scope, &known.left)? != value
            || !global(sem, &known.right, "undefined")
        {
            return None;
        }
        let Expression::ObjectExpression(obj) = ret.argument.as_ref()? else {
            return None;
        };
        let props = fields(obj)?;
        let Expression::ConditionalExpression(doc) = props.get("document")? else {
            return None;
        };
        if read(scope, &doc.test)? != stable(scope, flag)?
            || !global(sem, &doc.alternate, "undefined")
        {
            return None;
        }
        Some(Mount {
            path: path.into(),
            export: name.into(),
            sha256: crate::sha256(source.as_bytes()),
            hook: range(f.span),
            state,
            check: range(and.span()),
            document: range(doc.span),
        })
    })
    .ok()?
}
