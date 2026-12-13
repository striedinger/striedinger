mod component;
mod view;

use super::{AsyncLibrary, Continuation, KeyProbe, project, range};
use crate::frontend::emitted_jsx::{
    binding, constant, exported, fields, imported, inspect, read, record_slot, stable,
};
use oxc_ast::ast::{BindingPattern, Expression, Program, Statement};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

type Bytes = [u32; 2];

#[derive(Serialize)]
pub struct RenderPath {
    output: Output,
    owner: component::Owner,
    view: view::View,
}

impl RenderPath {
    #[must_use]
    pub fn includes_element(&self, flag: bool) -> bool {
        flag == self.view.when
    }
}

#[derive(Serialize)]
struct Output {
    flag: String,
    field: Bytes,
    record: String,
    returned: Bytes,
}

fn output(body: &[Statement<'_>], semantic: &Semantic<'_>, call: Bytes) -> Option<Output> {
    let (Statement::ReturnStatement(ret), prefix) = body.split_last()? else {
        return None;
    };
    let Expression::ObjectExpression(result) = ret.argument.as_ref()?.without_parentheses() else {
        return None;
    };
    let returned = fields(result)?;
    for stmt in prefix {
        let Some(local) = constant(stmt) else {
            continue;
        };
        let (BindingPattern::BindingIdentifier(id), Some(Expression::ObjectExpression(obj))) =
            (&local.id, &local.init)
        else {
            continue;
        };
        if obj.span.start > call[0] || obj.span.end < call[1] {
            continue;
        }
        let (flag, expr) = fields(obj)?
            .into_iter()
            .find(|(_, v)| range(v.without_parentheses().span()) == call)?;
        let slot = record_slot(semantic, id)?;
        let mut refs = returned
            .iter()
            .filter(|(_, v)| read(semantic.scoping(), v) == Some(slot));
        let (record, reference) = refs.next()?;
        if refs.next().is_some() || *record == "then" {
            return None;
        }
        return Some(Output {
            flag: flag.into(),
            field: range(expr.span()),
            record: (*record).into(),
            returned: range(reference.span()),
        });
    }
    None
}

fn projection(
    program: &Program<'_>,
    semantic: &Semantic<'_>,
    producer: Bytes,
    call: Bytes,
) -> Option<Output> {
    let f = exported(program).find(|f| f.r#async && range(f.span) == producer)?;
    let body = &f.body.as_ref()?.statements;
    if let Some(value) = output(body, semantic, call) {
        return Some(value);
    }
    body.iter().find_map(|s| {
        let Statement::TryStatement(t) = s else {
            return None;
        };
        if t.finalizer.is_some() {
            return None;
        }
        output(&t.block.body, semantic, call)
    })
}

impl KeyProbe {
    #[doc = "# Errors\nRejects malformed or over-budget comparison modules."]
    pub fn render_path(
        &self,
        site: &Continuation,
        libraries: &[AsyncLibrary<'_>; 2],
    ) -> Result<Option<[RenderPath; 2]>, String> {
        let mut paths = Vec::with_capacity(2);
        for (index, lib) in libraries.iter().enumerate() {
            let Some(provider) = &site.producers[index] else {
                return Ok(None);
            };
            if provider != &self.origins[index] {
                return Ok(None);
            }
            let source = |path: &str| {
                lib.files
                    .get(path)
                    .and_then(|v| v.text)
                    .ok_or_else(|| "missing comparison module".to_owned())
            };
            let text = source(&provider.path)?;
            if crate::sha256(text.as_bytes()) != provider.sha256 {
                return Ok(None);
            }
            let Some(output) = inspect(text, |program, semantic| {
                projection(
                    program,
                    semantic,
                    provider.declaration,
                    self.sites[index].call,
                )
            })?
            else {
                return Ok(None);
            };
            let caller = source(&site.caller)?;
            if crate::sha256(caller.as_bytes()) != site.caller_sha256[index]
                || crate::sha256(source(&self.providers[index].path)?.as_bytes())
                    != self.providers[index].sha256
            {
                return Ok(None);
            }
            let Some(owner) = inspect(caller, |program, semantic| {
                component::link(program, semantic, site, index, &output, lib, caller)
            })?
            else {
                return Ok(None);
            };
            let view_text = source(&owner.target.path)?;
            let Some(view) = inspect(view_text, |program, semantic| {
                view::branch(program, semantic, &owner, &output, lib, view_text)
            })?
            else {
                return Ok(None);
            };
            paths.push(RenderPath {
                output,
                owner,
                view,
            });
        }
        let [before, after]: [RenderPath; 2] =
            paths.try_into().map_err(|_| "unpaired render path")?;
        if before.owner.name != after.owner.name
            || before.owner.target != after.owner.target
            || before.view.element != after.view.element
        {
            return Ok(None);
        }
        Ok(Some([before, after]))
    }
}
