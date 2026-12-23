use super::{BTreeMap, BTreeSet, Input, Range, bytes, fields, stable, state};
use oxc_ast::{
    AstKind,
    ast::{BindingIdentifier, BindingPattern, Expression, StaticMemberExpression},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;

pub(super) struct Rows {
    pub(super) span: Range,
    pub(super) size: Option<usize>,
    pub(super) mapping: Option<super::mapped::Mapping>,
    pub(super) fields: BTreeMap<String, &'static str>,
}

impl Rows {
    pub(super) fn lower(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<Self> {
        let Expression::ArrayExpression(array) = expr.without_parentheses() else {
            return None;
        };
        if !(1..=64).contains(&array.elements.len()) {
            return None;
        }
        let mut common = BTreeMap::new();
        for (index, row) in array.elements.iter().enumerate() {
            let Expression::ObjectExpression(obj) = row.as_expression()?.without_parentheses()
            else {
                return None;
            };
            if obj.properties.len() > 16 {
                return None;
            }
            let props = fields(obj).filter(|p| p.len() == obj.properties.len())?;
            if index == 0 {
                for (key, value) in props {
                    common.insert(
                        key.to_owned(),
                        state::known_kind(sem, value).unwrap_or("unknown"),
                    );
                }
            } else {
                common.retain(|key, kind| {
                    let Some(value) = props.get(key.as_str()) else {
                        return false;
                    };
                    if *kind != "unknown" && state::known_kind(sem, value) != Some(*kind) {
                        *kind = "unknown";
                    }
                    true
                });
            }
            if common.values().all(|kind| *kind == "unknown") {
                return None;
            }
        }
        Some(Self {
            span: bytes(array.span),
            size: Some(array.elements.len()),
            mapping: None,
            fields: common,
        })
    }
}

#[derive(Clone, Serialize)]
pub(super) struct Selection {
    input: Input,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) producer: Option<(String, Range)>,
    array: Range,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) length: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) mapping: Option<super::mapped::Mapping>,
    operation: &'static str,
    iteration: Range,
    field: String,
}

struct Element {
    source: u32,
    operation: &'static str,
    iteration: Range,
}

#[derive(Default)]
pub(super) struct Iterations {
    elements: BTreeMap<u32, Element>,
    reads: BTreeMap<u32, BTreeSet<String>>,
}

pub(in super::super) fn read_only(sem: &Semantic<'_>, member: &StaticMemberExpression<'_>) -> bool {
    match sem.nodes().parent_kind(member.node_id.get()) {
        AstKind::ArrowFunctionExpression(_)
        | AstKind::TemplateLiteral(_)
        | AstKind::BinaryExpression(_)
        | AstKind::ReturnStatement(_)
        | AstKind::VariableDeclarator(_) => true,
        AstKind::ObjectProperty(p) => p.value.span() == member.span,
        AstKind::CallExpression(c) => c.callee.span() != member.span,
        _ => false,
    }
}

pub(super) fn element_reads(
    sem: &Semantic<'_>,
    id: &BindingIdentifier<'_>,
    reads: &mut BTreeSet<String>,
) -> Option<u32> {
    let scope = sem.scoping();
    let slot = stable(scope, id)?;
    for (i, r) in scope
        .get_resolved_references(id.symbol_id.get()?)
        .enumerate()
    {
        if i >= 64 {
            return None;
        }
        let span = sem.nodes().kind(r.node_id()).span();
        match sem.nodes().parent_kind(r.node_id()) {
            AstKind::IfStatement(s) if s.test.span() == span => (),
            AstKind::StaticMemberExpression(m)
                if !m.optional
                    && m.object.span() == span
                    && read_only(sem, m)
                    && m.property.name.len() <= 256 =>
            {
                reads.insert(m.property.name.to_string());
                if reads.len() > 16 {
                    return None;
                }
            }
            _ => return None,
        }
    }
    Some(slot)
}

impl Iterations {
    pub(super) fn register(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
    ) -> Option<()> {
        let scope = sem.scoping();
        let source = id.span.start;
        let mut elements = Vec::new();
        let mut reads = BTreeSet::new();
        for (i, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 16 {
                return None;
            }
            let nodes = sem.nodes();
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if m.optional || m.object.span() != nodes.kind(r.node_id()).span() {
                return None;
            }
            let operation = match m.property.name.as_str() {
                "length" if read_only(sem, m) => continue,
                "map" => "map",
                "find" => "find",
                "findIndex" => "findIndex",
                _ => return None,
            };
            let AstKind::CallExpression(call) = nodes.parent_kind(m.node_id.get()) else {
                return None;
            };
            if call.optional || call.callee.span() != m.span {
                return None;
            }
            let [arg] = call.arguments.as_slice() else {
                return None;
            };
            let params = match arg.as_expression()?.without_parentheses() {
                Expression::ArrowFunctionExpression(f) if !f.r#async => &f.params,
                Expression::FunctionExpression(f) if !f.r#async && !f.generator => {
                    if let Some(name) = &f.id
                        && scope
                            .get_resolved_references(name.symbol_id.get()?)
                            .next()
                            .is_some()
                    {
                        return None;
                    }
                    &f.params
                }
                _ => return None,
            };
            let [param] = params.items.as_slice() else {
                return None;
            };
            if params.rest.is_some() || param.initializer.is_some() {
                return None;
            }
            let BindingPattern::BindingIdentifier(item) = &param.pattern else {
                return None;
            };
            let iteration = bytes(call.span);
            let slot = element_reads(sem, item, &mut reads)?;
            elements.push((
                slot,
                Element {
                    source,
                    operation,
                    iteration,
                },
            ));
            if operation == "find" {
                let AstKind::VariableDeclarator(decl) = nodes.parent_kind(call.node_id.get())
                else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(found) = &decl.id else {
                    return None;
                };
                if decl.init.as_ref()?.span() != call.span
                    || !scope
                        .symbol_flags(found.symbol_id.get()?)
                        .is_const_variable()
                {
                    return None;
                }
                let result = element_reads(sem, found, &mut reads)?;
                elements.push((
                    result,
                    Element {
                        source,
                        operation,
                        iteration,
                    },
                ));
            }
        }
        if !elements.is_empty() {
            self.reads.insert(source, reads);
            self.elements.extend(elements);
        }
        Some(())
    }

    pub(super) fn reads(&self, item: u32) -> Option<&BTreeSet<String>> {
        self.reads.get(&self.source(item)?)
    }

    pub(super) fn source(&self, item: u32) -> Option<u32> {
        Some(self.elements.get(&item)?.source)
    }

    pub(super) fn select(
        &self,
        item: u32,
        field: &str,
        input: &Input,
        rows: &Rows,
    ) -> Option<(&'static str, Selection)> {
        let element = self.elements.get(&item)?;
        if !self
            .reads
            .get(&element.source)?
            .iter()
            .all(|key| rows.fields.contains_key(key))
        {
            return None;
        }
        let kind = *rows.fields.get(field)?;
        if kind == "unknown" {
            return None;
        }
        Some((
            kind,
            Selection {
                producer: None,
                input: input.clone(),
                array: rows.span,
                length: rows.size,
                mapping: rows.mapping.clone(),
                operation: element.operation,
                iteration: element.iteration,
                field: field.to_owned(),
            },
        ))
    }
}
