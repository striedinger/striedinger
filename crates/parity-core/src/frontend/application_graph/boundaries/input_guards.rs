use super::super::{Allocator, SemanticBuilder, SourceType, parse_module};
use super::{BTreeMap, CompiledProject};
use crate::frontend::emitted_jsx::stable;
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, BindingPattern, Expression, ForStatementLeft, Statement,
        VariableDeclarationKind,
    },
};
use oxc_semantic::{NodeId, Semantic};
use oxc_span::{GetSpan, Span};

type Range = [u32; 2];
type Facts = BTreeMap<String, String>;
type Changes = BTreeMap<Range, (String, String)>;

fn assertion(name: &str, kind: &str, arrays: bool) -> Option<String> {
    let (predicate, label) = match kind {
        "string" | "number" | "boolean" | "bigint" => (format!("typeof {name}!==\"{kind}\""), kind),
        "array" if arrays => (format!("!Array.isArray({name})"), kind),
        "record" | "array" | "map" | "set" | "promise" | "blob" | "typed_array" => {
            (format!("{name}==null"), "non-null input")
        }
        _ => return None,
    };
    Some(format!("if({predicate})throw \"Parity expected {label}\";"))
}

fn read_position(parent: AstKind<'_>, span: Span) -> bool {
    match parent {
        AstKind::CallExpression(c) => !c.callee.span().contains_inclusive(span),
        AstKind::AssignmentExpression(a) => a.right.span().contains_inclusive(span),
        AstKind::VariableDeclarator(v) => v
            .init
            .as_ref()
            .is_some_and(|e| e.span().contains_inclusive(span)),
        AstKind::StaticMemberExpression(_)
        | AstKind::ComputedMemberExpression(_)
        | AstKind::ConditionalExpression(_)
        | AstKind::LogicalExpression(_)
        | AstKind::BinaryExpression(_)
        | AstKind::ReturnStatement(_)
        | AstKind::TemplateLiteral(_)
        | AstKind::ArrayExpression(_) => true,
        _ => false,
    }
}

fn entry(sem: &Semantic<'_>, node: NodeId) -> Option<u32> {
    for ancestor in sem.nodes().ancestor_kinds(node).take(16) {
        let body = match ancestor {
            AstKind::Function(f) => f.body.as_deref()?,
            AstKind::ArrowFunctionExpression(f) => f.get_function_body()?,
            _ => continue,
        };
        return Some(body.statements.first()?.span().start);
    }
    None
}

fn element<'a>(sem: &'a Semantic<'a>, node: NodeId) -> Option<(&'a BindingIdentifier<'a>, u32)> {
    let reference = sem.nodes().kind(node).span();
    let mut ancestors = sem.nodes().ancestor_kinds(node);
    let (pattern, first) = match ancestors.next()? {
        AstKind::ForOfStatement(f) if !f.r#await && f.right.span() == reference => {
            let ForStatementLeft::VariableDeclaration(decl) = &f.left else {
                return None;
            };
            if decl.kind != VariableDeclarationKind::Const {
                return None;
            }
            let Statement::BlockStatement(body) = &f.body else {
                return None;
            };
            (&decl.declarations.first()?.id, body.body.first()?)
        }
        AstKind::StaticMemberExpression(m) if !m.optional && m.object.span() == reference => {
            let AstKind::CallExpression(c) = ancestors.next()? else {
                return None;
            };
            if c.optional || c.callee.span() != m.span {
                return None;
            }
            if m.property.name == "entries" && c.arguments.is_empty() {
                let AstKind::ForOfStatement(f) = ancestors.next()? else {
                    return None;
                };
                if f.r#await || f.right.span() != c.span {
                    return None;
                }
                let ForStatementLeft::VariableDeclaration(decl) = &f.left else {
                    return None;
                };
                if decl.kind != VariableDeclarationKind::Const {
                    return None;
                }
                let BindingPattern::ArrayPattern(pattern) = &decl.declarations.first()?.id else {
                    return None;
                };
                let Statement::BlockStatement(body) = &f.body else {
                    return None;
                };
                (pattern.elements.get(1)?.as_ref()?, body.body.first()?)
            } else {
                if !matches!(
                    m.property.name.as_str(),
                    "map"
                        | "filter"
                        | "every"
                        | "some"
                        | "find"
                        | "findIndex"
                        | "forEach"
                        | "flatMap"
                ) {
                    return None;
                }
                let (params, body) =
                    match c.arguments.first()?.as_expression()?.without_parentheses() {
                        Expression::FunctionExpression(f) => (&f.params, f.body.as_deref()?),
                        Expression::ArrowFunctionExpression(f) => {
                            (&f.params, f.get_function_body()?)
                        }
                        _ => return None,
                    };
                (&params.items.first()?.pattern, body.statements.first()?)
            }
        }
        _ => return None,
    };
    let BindingPattern::BindingIdentifier(id) = pattern else {
        return None;
    };
    stable(sem.scoping(), id)?;
    Some((id, first.span().start))
}

fn parameter(
    sem: &Semantic<'_>,
    node: NodeId,
    id: &BindingIdentifier<'_>,
    facts: &Facts,
    arrays: bool,
    edits: &mut Changes,
) -> Result<(), String> {
    let name = id.name.as_str();
    let Some(symbol) = id.symbol_id.get() else {
        return Ok(());
    };
    if !matches!(
        sem.symbol_declaration(symbol).kind(),
        AstKind::FormalParameter(_) | AstKind::FormalParameterRest(_)
    ) || stable(sem.scoping(), id).is_none()
        || name.len() > 256
        || id.span.source_text(sem.source_text()) != name
    {
        return Ok(());
    }
    let start = entry(sem, node);
    if let Some(kind) = facts.get(name)
        && let Some(at) = start
        && let Some(test) = assertion(name, kind, arrays)
    {
        edits.entry([at, at]).or_default().0.push_str(&test);
    }
    let element_kind = facts.get(&format!("{name}[]"));
    for r in sem.scoping().get_resolved_references(symbol) {
        if let Some(kind) = element_kind
            && let Some((value, at)) = element(sem, r.node_id())
            && value.name.len() <= 256
            && value.span.source_text(sem.source_text()) == value.name.as_str()
            && let Some(test) = assertion(value.name.as_str(), kind, arrays)
        {
            edits.entry([at, at]).or_default().0.push_str(&test);
        }
        let mut expr = r.node_id();
        let kind = match sem.nodes().parent_kind(expr) {
            AstKind::StaticMemberExpression(m)
                if !m.optional
                    && m.property.name.len() <= 256
                    && facts.contains_key(&format!("{name}.{}", m.property.name)) =>
            {
                expr = sem.nodes().parent_id(expr);
                facts.get(&format!("{name}.{}", m.property.name))
            }
            _ if start.is_none() || entry(sem, expr) != start => facts.get(name),
            _ => None,
        };
        let span = sem.nodes().kind(expr).span();
        if let Some(kind) = kind
            && read_position(sem.nodes().parent_kind(expr), span)
            && let Some(test) = assertion("v", kind, arrays)
        {
            edits.insert(
                [span.start, span.end],
                (format!("((v)=>{{{test}return v}})(("), "))".into()),
            );
        }
        if edits.len() > 4096 {
            return Err("input guard edit budget exceeded".into());
        }
    }
    Ok(())
}

impl CompiledProject<'_> {
    #[doc = "Plan deterministic insertions around stable formal inputs in one emitted ESM module. Ranges use UTF-8 byte offsets.\n# Errors\nRejects malformed input and over-budget edits. Recheck the complete candidate before relying on any evidence."]
    pub fn input_guards(
        text: &str,
        targets: &BTreeMap<Range, Facts>,
        arrays: bool,
    ) -> Result<Changes, String> {
        if text.len() > 65536 || targets.len() > 4096 {
            return Err("input guard module over budget".into());
        }
        let allocator = Allocator::default();
        let parsed = parse_module(&allocator, text, SourceType::mjs());
        if parsed.fatal_error || !parsed.diagnostics.is_empty() {
            return Err("invalid input guard module".into());
        }
        let checked = SemanticBuilder::new_compiler()
            .with_build_nodes(true)
            .build(&parsed.program);
        let sem = &checked.semantic;
        if !checked.diagnostics.is_empty()
            || sem.scoping().root_scope_flags().contains_direct_eval()
        {
            return Ok(Changes::new());
        }
        let mut edits = Changes::new();
        let arrays = arrays && !sem.scoping().symbol_names().any(|s| s == "Array");
        for node in sem.nodes().iter() {
            if let AstKind::BindingIdentifier(id) = node.kind()
                && let Some(facts) = targets.get(&[id.span.start, id.span.end])
            {
                parameter(sem, node.id(), id, facts, arrays, &mut edits)?;
            }
        }
        if edits
            .values()
            .map(|(a, b)| a.len() + b.len())
            .sum::<usize>()
            > 65536
        {
            return Err("input guard module over budget".into());
        }
        Ok(edits)
    }
}
