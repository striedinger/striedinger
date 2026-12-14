use super::{
    dispatch::{functions, key, pattern},
    emitted_jsx::{exported, inspect, read, stable},
    probes::samples::Samples,
};
use oxc_ast::ast::{BindingPattern, Expression, Function, Program, Statement};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct CaptureTrial {
    pub export: String,
    pub sites: [CaptureSite; 2],
    pub inputs: Vec<Vec<u16>>,
}

#[derive(Serialize)]
pub struct CaptureSite {
    call: [u32; 2],
    pattern: [u32; 2],
    text: String,
    flags: String,
}

type Exports = BTreeMap<String, (CaptureSite, Samples)>;

fn direct(f: &Function<'_>, sem: &Semantic<'_>) -> Option<(CaptureSite, Samples)> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    if f.r#async || f.generator || f.params.rest.is_some() || p.initializer.is_some() {
        return None;
    }
    let BindingPattern::BindingIdentifier(arg) = &p.pattern else {
        return None;
    };
    let [Statement::ReturnStatement(ret)] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    let Expression::CallExpression(call) = ret.argument.as_ref()?.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = call.callee.without_parentheses() else {
        return None;
    };
    let [input] = call.arguments.as_slice() else {
        return None;
    };
    let scope = sem.scoping();
    if call.optional
        || member.optional
        || member.property.name != "exec"
        || read(scope, input.as_expression()?)? != stable(scope, arg)?
    {
        return None;
    }
    let re = pattern(&member.object, sem)?;
    let text = re.regex.pattern.text.as_str();
    let raw = re.raw?;
    let (_, flags) = raw.rsplit_once('/')?;
    if text.len() > 128 || !flags.bytes().all(|b| b"gimsuy".contains(&b)) {
        return None;
    }
    let mut samples = Samples::default();
    samples.add(
        text,
        flags.contains('i'),
        re.regex.pattern.pattern.as_deref()?,
    );
    Some((
        CaptureSite {
            call: [call.span.start, call.span.end],
            pattern: [re.span.start, re.span.end],
            text: text.to_owned(),
            flags: flags.to_owned(),
        },
        samples,
    ))
}

fn sites<'a>(program: &'a Program<'a>, sem: &'a Semantic<'a>) -> Option<Exports> {
    let declared = functions(program, sem)?;
    Some(
        exported(program)
            .take(64)
            .filter_map(|f| {
                let id = f.id.as_ref()?;
                declared.get(&id.span.start)?;
                Some((key(id.name.as_str())?, direct(f, sem)?))
            })
            .collect(),
    )
}

#[must_use]
pub fn capture_trial([a, b]: [&str; 2]) -> Option<CaptureTrial> {
    if ![a, b].iter().all(|s| s.contains("exec") && s.contains('/')) {
        return None;
    }
    let first = inspect(a, sites).ok()??;
    if first.is_empty() {
        return None;
    }
    let mut second = inspect(b, sites).ok()??;
    first.into_iter().find_map(|(export, (left, x))| {
        let (right, y) = second.remove(&export)?;
        if left.text == right.text && left.flags == right.flags {
            return None;
        }
        let mut inputs = vec![
            vec![],
            vec![0xd800, 0xdc00],
            vec![0xd800],
            vec![0xdc00],
            vec![0xd800, 0xdc00, 97],
            vec![97, 0xd800, 0xdc00],
            vec![0xdc00, 0xd800],
        ];
        for text in x.finish(y) {
            let units: Vec<_> = text.encode_utf16().collect();
            if units.len() <= 64 && !inputs.contains(&units) {
                inputs.push(units);
                if inputs.len() == 64 {
                    break;
                }
            }
        }
        Some(CaptureTrial {
            export,
            sites: [left, right],
            inputs,
        })
    })
}
