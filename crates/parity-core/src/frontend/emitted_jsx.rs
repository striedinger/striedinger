use super::{continuations::dynamic, modules, parse_bounded};
use oxc_ast::{
    AstKind,
    ast::{
        AssignmentTarget, BindingIdentifier, BindingPattern, CallExpression, Declaration,
        Expression, Function, ObjectExpression, ObjectMethodKind, ObjectPropertyKind, Program,
        PropertyKey, Statement, VariableDeclarationKind, VariableDeclarator,
    },
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{GetSpan, SourceType};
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
    named_import(semantic, id)
}

pub(super) fn named_import<'a>(
    semantic: &'a Semantic<'a>,
    id: &oxc_ast::ast::IdentifierReference<'_>,
) -> Option<(&'a str, &'a str)> {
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

pub(super) fn record_slot(semantic: &Semantic<'_>, binding: &BindingIdentifier<'_>) -> Option<u32> {
    let scope = semantic.scoping();
    let slot = stable(scope, binding)?;
    let nodes = semantic.nodes();
    for reference in scope.get_resolved_references(binding.symbol_id.get()?) {
        let id = reference.node_id();
        let span = nodes.kind(id).span();
        if nodes.ancestor_kinds(id).any(|node| match node {
            AstKind::AssignmentExpression(e) => e.left.span().contains_inclusive(span),
            AstKind::ForOfStatement(e) => e.left.span().contains_inclusive(span),
            AstKind::ForInStatement(e) => e.left.span().contains_inclusive(span),
            AstKind::UpdateExpression(_) => true,
            AstKind::UnaryExpression(e) => e.operator.as_str() == "delete",
            _ => false,
        }) {
            return None;
        }
    }
    Some(slot)
}

pub(super) fn read(scope: &Scoping, e: &Expression<'_>) -> Option<u32> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    Some(scope.symbol_span(symbol).start)
}

pub(super) fn binding<'a>(
    pattern: &'a BindingPattern<'a>,
    key: &str,
) -> Option<&'a BindingIdentifier<'a>> {
    let BindingPattern::ObjectPattern(obj) = pattern else {
        return None;
    };
    let mut found = None;
    for p in &obj.properties {
        if name(&p.key)? == key {
            let BindingPattern::BindingIdentifier(id) = &p.value else {
                return None;
            };
            if found.replace(id.as_ref()).is_some() {
                return None;
            }
        }
    }
    found
}

pub(super) fn constant<'a>(stmt: &'a Statement<'a>) -> Option<&'a VariableDeclarator<'a>> {
    let Statement::VariableDeclaration(d) = stmt else {
        return None;
    };
    let [local] = d.declarations.as_slice() else {
        return None;
    };
    (d.kind == VariableDeclarationKind::Const).then_some(local)
}

pub(super) fn inspect<T: Send>(
    text: &str,
    check: impl for<'a> FnOnce(&'a Program<'a>, &'a Semantic<'a>) -> Option<T> + Send,
) -> Result<Option<T>, String> {
    parse_bounded(
        [text],
        SourceType::mjs(),
        false,
        8192,
        true,
        |[(program, semantic)]| {
            Ok(if dynamic(semantic) {
                None
            } else {
                check(program, semantic)
            })
        },
    )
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

pub(super) struct Cell<'a> {
    pub(super) key: u32,
    pub(super) setter: u32,
    pub(super) site: [u32; 2],
    pub(super) initial: &'a Expression<'a>,
}

pub(super) fn state<'a>(s: &'a Semantic<'a>, stmt: &'a Statement<'a>) -> Option<Cell<'a>> {
    let decl = constant(stmt)?;
    let BindingPattern::ArrayPattern(pair) = &decl.id else {
        return None;
    };
    let [
        Some(BindingPattern::BindingIdentifier(key)),
        Some(BindingPattern::BindingIdentifier(setter)),
    ] = pair.elements.as_slice()
    else {
        return None;
    };
    let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses() else {
        return None;
    };
    let [initial] = c.arguments.as_slice() else {
        return None;
    };
    if pair.rest.is_some() || c.optional || imported(s, &c.callee)? != ("react", "useState") {
        return None;
    }
    Some(Cell {
        key: stable(s.scoping(), key)?,
        setter: stable(s.scoping(), setter)?,
        site: super::continuations::range(c.span),
        initial: initial.as_expression()?.without_parentheses(),
    })
}

pub(super) fn call<'a>(stmt: &'a Statement<'a>) -> Option<&'a CallExpression<'a>> {
    let Statement::ExpressionStatement(e) = stmt else {
        return None;
    };
    let Expression::CallExpression(c) = e.expression.without_parentheses() else {
        return None;
    };
    (!c.optional).then_some(c)
}

pub(super) fn retain<'a>(
    s: &Semantic<'_>,
    body: &'a [Statement<'a>],
    stmt: &'a Statement<'a>,
    value: u32,
) -> Option<[u32; 2]> {
    let Statement::ExpressionStatement(statement) = stmt else {
        return None;
    };
    let Expression::AssignmentExpression(a) = statement.expression.without_parentheses() else {
        return None;
    };
    let AssignmentTarget::StaticMemberExpression(m) = &a.left else {
        return None;
    };
    let scope = s.scoping();
    if a.operator.as_str() != "=" || m.property.name != "current" || read(scope, &a.right)? != value
    {
        return None;
    }
    let key = read(scope, &m.object)?;
    body.iter().filter_map(constant).find_map(|decl| {
        let BindingPattern::BindingIdentifier(id) = &decl.id else {
            return None;
        };
        let Expression::CallExpression(c) = decl.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        (stable(scope, id)? == key
            && !c.optional
            && imported(s, &c.callee)? == ("react", "useRef")
            && matches!(arg.as_expression()?, Expression::NullLiteral(_)))
        .then_some(super::continuations::range(a.span))
    })
}
