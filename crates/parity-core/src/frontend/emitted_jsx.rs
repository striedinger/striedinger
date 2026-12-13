use super::modules;
use oxc_ast::{
    AstKind,
    ast::{
        BindingIdentifier, Declaration, Expression, Function, ObjectExpression, ObjectMethodKind,
        ObjectPropertyKind, Program, PropertyKey, Statement,
    },
};
use oxc_semantic::{Scoping, Semantic};
use std::collections::{BTreeMap, BTreeSet};

pub(super) fn stable(scope: &Scoping, b: &BindingIdentifier<'_>) -> Option<u32> {
    let id = b.symbol_id.get()?;
    (scope.symbol_redeclarations(id).is_empty()
        && !scope
            .get_resolved_references(id)
            .any(oxc_semantic::Reference::is_write))
    .then(|| scope.symbol_span(id).start)
}

pub(super) fn imported<'a>(
    semantic: &'a Semantic<'a>,
    e: &Expression<'_>,
) -> Option<(&'a str, &'a str)> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let symbol = semantic
        .scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()?;
    let node = semantic.symbol_declaration(symbol);
    let AstKind::ImportSpecifier(spec) = node.kind() else {
        return None;
    };
    let AstKind::ImportDeclaration(import) = semantic.nodes().parent_kind(node.id()) else {
        return None;
    };
    if spec.local.symbol_id.get() != Some(symbol)
        || import.phase.is_some()
        || import.with_clause.is_some()
    {
        return None;
    }
    stable(semantic.scoping(), &spec.local)?;
    Some((
        import.source.value.as_str()?,
        modules::identifier(&spec.imported).ok()?,
    ))
}

pub(super) fn name<'a>(key: &'a PropertyKey<'a>) -> Option<&'a str> {
    let text = match key {
        PropertyKey::StaticIdentifier(id) => id.name.as_str(),
        PropertyKey::StaticStringLiteral(s) => s.value.as_str()?,
        _ => return None,
    };
    (!text.is_empty() && text.len() <= 256 && text != "__proto__").then_some(text)
}

pub(super) fn fields<'a>(
    obj: &'a ObjectExpression<'a>,
) -> Option<BTreeMap<&'a str, &'a Expression<'a>>> {
    let mut seen = BTreeSet::new();
    let mut map = BTreeMap::new();
    for property in &obj.properties {
        let key = match property {
            ObjectPropertyKind::ObjectProperty(p) => {
                let key = name(&p.key)?;
                map.insert(key, &p.value);
                key
            }
            ObjectPropertyKind::MethodProperty(m) if m.kind == ObjectMethodKind::Method => {
                name(&m.key)?
            }
            _ => return None,
        };
        if !seen.insert(key) {
            return None;
        }
    }
    Some(map)
}

pub(super) fn exported<'a>(program: &'a Program<'a>) -> impl Iterator<Item = &'a Function<'a>> {
    program.body.iter().filter_map(|s| {
        let Statement::ExportDeclaration(d) = s else {
            return None;
        };
        let Declaration::FunctionDeclaration(f) = &d.declaration else {
            return None;
        };
        (!f.generator && f.id.is_some()).then_some(f.as_ref())
    })
}

pub(super) type Props<'a> = BTreeMap<&'a str, &'a Expression<'a>>;

pub(super) fn constructor<'a>(
    semantic: &'a Semantic<'a>,
    expr: &'a Expression<'a>,
) -> Option<(&'a Expression<'a>, &'a ObjectExpression<'a>)> {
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
    Some((call.arguments[0].as_expression()?, obj))
}

pub(super) fn descriptor<'a>(
    semantic: &'a Semantic<'a>,
    expr: &'a Expression<'a>,
) -> Option<(&'a Expression<'a>, Option<Props<'a>>)> {
    let (tag, obj) = constructor(semantic, expr)?;
    let props = fields(obj).filter(|props| props.len() == obj.properties.len());
    Some((tag, props))
}

pub(super) fn element<'a>(
    semantic: &'a Semantic<'a>,
    expr: &'a Expression<'a>,
) -> Option<(&'a Expression<'a>, Props<'a>)> {
    let (tag, props) = descriptor(semantic, expr)?;
    Some((tag, props?))
}
