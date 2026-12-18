mod host;
use super::{AsyncLibrary, Continuation, dynamic, parse_bounded, range};
pub use host::effects::{ProducerEffects, producer_effects};
use oxc_ast::ast::{BindingPattern, Declaration, Expression, Function, Program, Statement};
use oxc_semantic::Scoping;
use oxc_span::{ContentEq, GetSpan, SourceType};
use serde::Serialize;

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ProducerProbe {
    Clipboard {
        cases: Vec<host::Observation>,
        unsupported_scenarios: Vec<host::Mode>,
    },
    Iteration {
        original_loop: &'static str,
        loops: [[u32; 2]; 2],
        bodies: [[u32; 2]; 2],
        abort_parameter: Option<usize>,
        abort_calls: Option<[[u32; 2]; 2]>,
    },
}

fn exported<'a>(p: &'a Program<'a>, span: [u32; 2]) -> Option<&'a Function<'a>> {
    p.body.iter().find_map(|s| {
        let Statement::ExportDeclaration(d) = s else {
            return None;
        };
        let Declaration::FunctionDeclaration(f) = &d.declaration else {
            return None;
        };
        (f.r#async && !f.generator && range(f.span) == span).then_some(f.as_ref())
    })
}

pub(super) fn parameter(f: &Function<'_>, scope: &Scoping, expr: &Expression<'_>) -> Option<usize> {
    let Expression::Identifier(id) = expr else {
        return None;
    };
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    if !scope.symbol_redeclarations(symbol).is_empty()
        || scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
    {
        return None;
    }
    f.params.items.iter().position(|p| {
        let BindingPattern::BindingIdentifier(binding) = &p.pattern else {
            return false;
        };
        p.initializer.is_none() && binding.symbol_id.get() == Some(symbol)
    })
}

pub(super) fn guard(f: &Function<'_>, scope: &Scoping) -> Option<[u32; 2]> {
    let Statement::IfStatement(i) = f.body.as_ref()?.statements.first()? else {
        return None;
    };
    (parameter(f, scope, &i.test) == Some(0)).then_some(range(i.test.span()))
}

fn abort(
    function: &Function<'_>,
    scope: &Scoping,
    body: &Statement<'_>,
) -> Option<(usize, [u32; 2])> {
    let Statement::BlockStatement(block) = body else {
        return None;
    };
    let Statement::ExpressionStatement(stmt) = block.body.first()? else {
        return None;
    };
    let Expression::CallExpression(call) = &stmt.expression else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return None;
    };
    if call.optional
        || member.optional
        || !call.arguments.is_empty()
        || member.property.name != "throwIfAborted"
    {
        return None;
    }
    Some((
        parameter(function, scope, &member.object)?,
        range(call.span),
    ))
}

fn iteration([(before, sa), (after, sb)]: [(&Function<'_>, &Scoping); 2]) -> Option<ProducerProbe> {
    let mut found = None;
    for (left, right) in before
        .body
        .as_ref()?
        .statements
        .iter()
        .zip(&after.body.as_ref()?.statements)
    {
        let Statement::ForOfStatement(async_loop) = right else {
            continue;
        };
        let (original_loop, body) = match left {
            Statement::ForStatement(stmt) => ("for", &stmt.body),
            Statement::ForOfStatement(stmt) if !stmt.r#await => ("for_of", &stmt.body),
            _ => continue,
        };
        if !async_loop.r#await || !body.content_eq(&async_loop.body) {
            continue;
        }
        if found.is_some() {
            return None;
        }
        let check = match (abort(before, sa, body), abort(after, sb, &async_loop.body)) {
            (Some((index, first)), Some((other, second))) if index == other => {
                Some((index, [first, second]))
            }
            _ => None,
        };
        let (abort_parameter, abort_calls) = check.unzip();
        found = Some(ProducerProbe::Iteration {
            original_loop,
            loops: [range(left.span()), range(async_loop.span)],
            bodies: [range(body.span()), range(async_loop.body.span())],
            abort_parameter,
            abort_calls,
        });
    }
    found
}

impl Continuation {
    #[must_use]
    pub fn changed_producers(&self) -> Option<[(&str, [u32; 2]); 2]> {
        let [Some(a), Some(b)] = &self.producers else {
            return None;
        };
        (a.declaration_sha256 != b.declaration_sha256).then_some([
            (a.path.as_str(), a.declaration),
            (b.path.as_str(), b.declaration),
        ])
    }

    #[doc = "# Errors\nRejects malformed or over-budget provider modules."]
    pub fn probe(
        &self,
        libraries: &[AsyncLibrary<'_>; 2],
    ) -> Result<Option<ProducerProbe>, String> {
        let Some([(original, first), (candidate, second)]) = self.changed_producers() else {
            return Ok(None);
        };
        let [before, after] = libraries;
        let (Some(left), Some(right)) = (
            before.files.get(original).and_then(|v| v.text),
            after.files.get(candidate).and_then(|v| v.text),
        ) else {
            return Ok(None);
        };
        let [Some(px), Some(py)] = &self.producers else {
            return Ok(None);
        };
        if crate::sha256(left.as_bytes()) != px.sha256
            || crate::sha256(right.as_bytes()) != py.sha256
        {
            return Ok(None);
        }
        parse_bounded(
            [left, right],
            SourceType::mjs(),
            false,
            8192,
            true,
            |[(first_module, sa), (second_module, sb)]| {
                if dynamic(sa) || dynamic(sb) {
                    return Ok(None);
                }
                let (Some(f), Some(g)) = (
                    exported(first_module, first),
                    exported(second_module, second),
                ) else {
                    return Ok(None);
                };
                let pair = [(f, sa.scoping()), (g, sb.scoping())];
                if let Some(probe) = iteration(pair) {
                    return Ok(Some(probe));
                }
                if first_module.body.len() != 1 || second_module.body.len() != 1 {
                    return Ok(None);
                }
                Ok(host::scenarios(pair))
            },
        )
    }
}
