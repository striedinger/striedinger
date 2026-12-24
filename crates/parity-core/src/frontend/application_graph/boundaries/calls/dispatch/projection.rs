use super::{
    BTreeMap, BTreeSet, Effects, Input, Range, Use, bytes, fields, name, read, references, stable,
};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, Function, Statement, VariableDeclarationKind},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;

struct Projection {
    call: Range,
    declaration: Range,
    fields: BTreeMap<Range, (Input, Vec<Range>)>,
    aliases: BTreeMap<u32, u32>,
}

fn extract(sem: &Semantic<'_>, f: &Function<'_>, effects: &Effects) -> Option<Projection> {
    if f.generator || f.r#async || !f.is_declaration() {
        return None;
    }
    let scope = sem.scoping();
    let id = f.id.as_ref()?;
    let slot = stable(scope, id)?;
    if effects.exports.contains(&slot) {
        return None;
    }
    let nodes = sem.nodes();
    if !matches!(
        nodes.parent_kind(f.node_id.get()),
        AstKind::Program(_) | AstKind::FunctionBody(_)
    ) {
        return None;
    }
    let mut uses = scope.get_resolved_references(id.symbol_id.get()?);
    let site = uses.next()?.node_id();
    if uses.next().is_some() {
        return None;
    }
    let AstKind::CallExpression(call) = nodes.parent_kind(site) else {
        return None;
    };
    if call.optional || call.callee.span() != nodes.kind(site).span() {
        return None;
    }
    let AstKind::VariableDeclarator(d) = nodes.parent_kind(call.node_id.get()) else {
        return None;
    };
    let BindingPattern::ObjectPattern(pattern) = &d.id else {
        return None;
    };
    if pattern.rest.is_some()
        || pattern.properties.len() > 64
        || d.init.as_ref()?.span() != call.span
        || !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
    {
        return None;
    }
    let (last, before) = f.body.as_ref()?.statements.split_last()?;
    let Statement::ReturnStatement(ret) = last else {
        return None;
    };
    let Expression::ObjectExpression(obj) = ret.argument.as_ref()?.without_parentheses() else {
        return None;
    };
    if obj.properties.len() > 64 {
        return None;
    }
    let data = fields(obj)?;
    if data.len() != obj.properties.len() {
        return None;
    }
    let mut projection = Projection {
        call: bytes(call.span),
        declaration: bytes(f.span),
        fields: BTreeMap::new(),
        aliases: BTreeMap::new(),
    };
    let mut seen = BTreeSet::new();
    let single = before.iter().all(|s| {
        matches!(
            s,
            Statement::VariableDeclaration(_)
                | Statement::FunctionDeclaration(_)
                | Statement::ExpressionStatement(_)
        )
    });
    for p in &pattern.properties {
        let key = name(&p.key)?;
        if !seen.insert(key) {
            return None;
        }
        let BindingPattern::BindingIdentifier(binding) = &p.value else {
            return None;
        };
        let Some(value) = data.get(key) else { continue };
        let Some(target) = read(scope, value) else {
            continue;
        };
        let local = stable(scope, binding)?;
        if effects.exports.contains(&local) {
            return None;
        }
        if single {
            projection.aliases.insert(local, target);
        }
        if let Some(refs) = references(sem, binding) {
            projection.fields.insert(
                bytes(value.without_parentheses().span()),
                (Input::Result(key.to_owned()), refs),
            );
        }
    }
    Some(projection)
}

impl Effects {
    pub(in super::super) fn projections(&mut self, sem: &Semantic<'_>) {
        if self.dynamic || !self.react_events {
            return;
        }
        for n in sem.nodes().iter() {
            if let AstKind::Function(f) = n.kind()
                && let Some(p) = extract(sem, f, self)
            {
                self.projected.extend(p.aliases);
                for (pos, (key, refs)) in p.fields {
                    self.uses
                        .insert(pos, Use::Project(p.call, p.declaration, key, refs));
                }
            }
        }
    }
}
