use super::{BTreeMap, Effects, Index, Range, Sites, bytes, fields, read, stable, state};
use oxc_ast::ast::{FunctionBody, Statement};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, CallExpression, Expression, FormalParameters, VariableDeclarationKind},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

type Kind = &'static str;

#[derive(Clone, Serialize)]
pub(super) struct Mapping {
    source: Range,
    rule: Kind,
    #[serde(skip_serializing_if = "Option::is_none")]
    filter: Option<Range>,
    callback: Range,
    #[serde(skip)]
    pub(super) helper: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    provider: Option<(String, Range)>,
}

pub(in super::super) fn callee<'a>(
    sem: &Semantic<'_>,
    call: &'a CallExpression<'a>,
    method: &str,
) -> Option<&'a Expression<'a>> {
    let Expression::StaticMemberExpression(m) = call.callee.without_parentheses() else {
        return None;
    };
    if call.optional
        || m.optional
        || m.property.name != method
        || call.arguments.len() != 1
        || call.arguments[0].as_expression().is_none()
    {
        return None;
    }
    if method == "keys" && !global(sem, &m.object, "Object") {
        return None;
    }
    Some(m.object.without_parentheses())
}

fn global(sem: &Semantic<'_>, e: &Expression<'_>, name: &str) -> bool {
    matches!(e.without_parentheses(),Expression::Identifier(id) if id.name==name && id.reference_id.get().is_some_and(|r|sem.scoping().get_reference(r).symbol_id().is_none()))
}

pub(in super::super) fn params<'a>(
    f: &'a Expression<'a>,
    effects: &Effects,
) -> Option<&'a FormalParameters<'a>> {
    if effects
        .arguments
        .range(f.span().start..f.span().end)
        .next()
        .is_some()
    {
        return None;
    }
    let params = match f.without_parentheses() {
        Expression::ArrowFunctionExpression(a) if !a.r#async => &a.params,
        Expression::FunctionExpression(a) if !a.r#async && !a.generator => &a.params,
        _ => return None,
    };
    if params.rest.is_some()
        || params.items.len() > 2
        || params.items.iter().any(|p| {
            p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
    {
        return None;
    }
    Some(params)
}

fn key_source(sem: &Semantic<'_>, expr: &Expression<'_>, effects: &Effects) -> bool {
    let Expression::CallExpression(call) = expr.without_parentheses() else {
        return false;
    };
    if callee(sem, call, "keys").is_some() {
        return true;
    }
    let Some(Expression::CallExpression(keys)) = callee(sem, call, "filter") else {
        return false;
    };
    callee(sem, keys, "keys").is_some()
        && call.arguments[0]
            .as_expression()
            .and_then(|e| params(e, effects))
            .is_some()
}

impl Effects {
    pub(in crate::frontend::application_graph::boundaries::calls) fn key_result(
        &mut self,
        sem: &Semantic<'_>,
        slot: u32,
        output: &Expression<'_>,
    ) {
        if self.collections && self.globals && key_source(sem, output, self) {
            self.key_results.insert(slot);
        }
    }
}

pub(super) fn fresh<'a>(
    effects: &Effects,
    sem: &Semantic<'a>,
    e: &'a Expression<'a>,
) -> Option<&'a Expression<'a>> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return Some(e.without_parentheses());
    };
    let scope = sem.scoping();
    let sym = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    let node = sem.symbol_declaration(sym);
    let AstKind::VariableDeclarator(d) = node.kind() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(binding) = &d.id else {
        return None;
    };
    let AstKind::VariableDeclaration(decl) = sem.nodes().parent_kind(node.id()) else {
        return None;
    };
    if effects.exports.contains(&binding.span.start)
        || decl.kind != VariableDeclarationKind::Const
        || stable(scope, binding)? != scope.symbol_span(sym).start
        || scope.get_resolved_references(sym).take(2).count() != 1
        || matches!(
            sem.nodes().parent_kind(decl.node_id.get()),
            AstKind::ExportDeclaration(_)
        )
    {
        return None;
    }
    Some(d.init.as_ref()?.without_parentheses())
}

struct Domain {
    source: Range,
    length: Option<usize>,
    element: Kind,
    rule: Kind,
    helper: Option<u32>,
}

impl Domain {
    fn from_receiver<'a>(
        sem: &Semantic<'a>,
        receiver: &'a Expression<'a>,
        effects: &Effects,
    ) -> Option<(Self, Option<Range>)> {
        if let Expression::CallExpression(filter) = receiver
            && let Some(source) = callee(sem, filter, "filter")
        {
            let predicate = filter.arguments[0].as_expression()?;
            params(predicate, effects)?;
            return Some((Self::lower(sem, source, effects)?, Some(bytes(filter.span))));
        }
        Some((Self::lower(sem, receiver, effects)?, None))
    }

    fn lower<'a>(sem: &Semantic<'a>, e: &'a Expression<'a>, effects: &Effects) -> Option<Self> {
        let Some(expr) = fresh(effects, sem, e) else {
            return effects.closed.then_some(Self {
                source: bytes(e.span()),
                length: None,
                element: "element",
                rule: "closed_array",
                helper: Some(read(sem.scoping(), e)?),
            });
        };
        let source = bytes(expr.span());
        if let Expression::ArrayExpression(a) = expr {
            if !(1..=64).contains(&a.elements.len()) {
                return None;
            }
            let mut joined = None;
            for el in &a.elements {
                let k = state::known_kind(sem, el.as_expression()?).unwrap_or("unknown");
                joined = Some(if joined.is_none_or(|prev| prev == k) {
                    k
                } else {
                    "unknown"
                });
            }
            return Some(Self {
                source,
                length: Some(a.elements.len()),
                element: joined?,
                rule: "literal",
                helper: None,
            });
        }
        let Expression::CallExpression(call) = expr else {
            return None;
        };
        if !effects.globals || call.optional {
            return None;
        }
        let helper = if key_source(sem, expr, effects) {
            None
        } else {
            Some(read(sem.scoping(), &call.callee)?)
        };
        Some(Self {
            source,
            length: None,
            element: "string",
            rule: "object_keys",
            helper,
        })
    }
}

fn returned<'a>(body: &'a FunctionBody<'a>) -> Option<&'a Expression<'a>> {
    let (last, prefix) = body.statements.split_last()?;
    if prefix.len()>8 || !prefix.iter().all(|s|matches!(s,Statement::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)){return None}
    let Statement::ReturnStatement(r) = last else {
        return None;
    };
    r.argument.as_ref()
}

pub(in super::super) fn result<'a>(expr: &'a Expression<'a>) -> Option<&'a Expression<'a>> {
    match expr.without_parentheses() {
        Expression::ArrowFunctionExpression(a) => a
            .get_expression()
            .or_else(|| a.get_function_body().and_then(returned)),
        Expression::FunctionExpression(f) => returned(f.body.as_deref()?),
        _ => None,
    }
}

impl Mapping {
    pub(super) fn lower<'a>(
        sem: &Semantic<'a>,
        expr: &'a Expression<'a>,
        effects: &Effects,
    ) -> Option<super::collection::Rows> {
        let Expression::CallExpression(map) = expr.without_parentheses() else {
            return None;
        };
        let receiver = callee(sem, map, "map")?;
        let f = map.arguments[0].as_expression()?;
        let params = params(f, effects)?;
        let Expression::ObjectExpression(record) = result(f)?.without_parentheses() else {
            return None;
        };
        if record.properties.len() > 16 {
            return None;
        }
        let props = fields(record)?;
        if props.len() != record.properties.len() {
            return None;
        }
        let (domain, filter) = Domain::from_receiver(sem, receiver, effects)?;
        let mut slots = BTreeMap::new();
        for (p, kind) in params.items.iter().zip([domain.element, "number"]) {
            let BindingPattern::BindingIdentifier(id) = &p.pattern else {
                return None;
            };
            slots.insert(stable(sem.scoping(), id)?, kind);
        }
        let mut data = BTreeMap::new();
        for (key, v) in props {
            let ty = state::known_kind(sem, v)
                .or_else(|| slots.get(&read(sem.scoping(), v)?).copied())
                .unwrap_or("unknown");
            data.insert(key.to_owned(), ty);
        }
        if data.values().all(|t| *t == "unknown") {
            return None;
        }
        let mapping = Self {
            source: domain.source,
            filter,
            rule: domain.rule,
            callback: bytes(f.span()),
            helper: domain.helper,
            provider: None,
        };
        Some(super::collection::Rows {
            span: bytes(map.span),
            size: domain.length.filter(|_| filter.is_none()),
            fields: data,
            mapping: Some(mapping),
        })
    }

    pub(super) fn link(
        &mut self,
        sites: &Sites,
        path: &str,
        index: &Index,
        budget: &mut usize,
        kind: &mut Kind,
        length: &mut Option<usize>,
    ) -> Result<bool, String> {
        let Some(slot) = self.helper else {
            return Ok(true);
        };
        let local = &sites.modules[path];
        let target = if local.imports.contains_key(&slot) {
            sites.locate(path, slot, index, budget)?
        } else {
            Some((path, slot))
        };
        let Some((owner, id)) = target else {
            return Ok(false);
        };
        let m = &sites.modules[owner];
        let span = if self.rule == "closed_array" {
            let Some(array) = m.effects.dense.get(&id) else {
                return Ok(false);
            };
            if *kind == "element" {
                *kind = array.kind;
            }
            *length = self.filter.is_none().then_some(array.length);
            array.span
        } else if m.effects.key_results.contains(&id) {
            m.functions[&id].0
        } else {
            return Ok(false);
        };
        *budget = budget
            .checked_sub(1 + owner.len())
            .ok_or("mapped collection evidence budget exceeded")?;
        self.provider = Some((owner.to_owned(), span));
        Ok(true)
    }
}

pub(super) fn choices(
    sem: &Semantic<'_>,
    expression: &Expression<'_>,
    effects: &Effects,
) -> Option<BTreeMap<String, std::collections::BTreeSet<String>>> {
    let Expression::CallExpression(map) = expression.without_parentheses() else {
        return None;
    };
    let Expression::ArrayExpression(list) = callee(sem, map, "map")? else {
        return None;
    };
    if !(1..=32).contains(&list.elements.len()) {
        return None;
    }
    let values = list
        .elements
        .iter()
        .map(|v| {
            let Expression::StringLiteral(s) = v.as_expression()?.without_parentheses() else {
                return None;
            };
            s.value
                .as_str()
                .filter(|k| k.len() <= 128)
                .map(str::to_owned)
        })
        .collect::<Option<std::collections::BTreeSet<_>>>()?;
    let callback = map.arguments[0].as_expression()?;
    let param = params(callback, effects)?.items.first()?;
    let BindingPattern::BindingIdentifier(id) = &param.pattern else {
        return None;
    };
    let source = stable(sem.scoping(), id)?;
    let Expression::ObjectExpression(row) = result(callback)?.without_parentheses() else {
        return None;
    };
    if row.properties.len() > 16 {
        return None;
    }
    let fields = fields(row)?;
    if fields.len() != row.properties.len() {
        return None;
    }
    Some(
        fields
            .into_iter()
            .filter(|(_, expr)| read(sem.scoping(), expr) == Some(source))
            .map(|(key, _)| (key.to_owned(), values.clone()))
            .collect(),
    )
}
