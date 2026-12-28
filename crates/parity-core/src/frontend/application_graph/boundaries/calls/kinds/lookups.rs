use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Evaluation, Expression, GetSpan, Kind, Range,
    Semantic, Statement, Term, VariableDeclarationKind, bytes, read, stable,
};
use oxc_ast::ast::Function;
use shape::Shape;
mod audit;
mod shape;

#[derive(Default)]
pub(super) struct Lookups {
    pub(super) tables: BTreeMap<u32, Shape>,
    selectors: BTreeMap<u32, (Selector, u32)>,
    destinations: BTreeMap<Range, u32>,
    readers: BTreeMap<u32, Vec<Use>>,
}

enum Selector {
    Root(u32),
    Child(String),
}
enum Use {
    Field(String),
    Method(String),
    Map(String, u32),
    Pass(Range, u32, usize),
}

fn callback(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<u32> {
    let params = super::super::dispatch::callback::callback_params(sem, expr)?;
    let [p] = params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(row) = &p.pattern else {
        return None;
    };
    if p.initializer.is_some() || params.rest.is_some() {
        return None;
    }
    stable(sem.scoping(), row)
}

impl Bindings {
    fn selector(&mut self, sem: &Semantic<'_>, f: &Function<'_>) -> Option<()> {
        let [Statement::ReturnStatement(exit)] = f.body.as_ref()?.statements.as_slice() else {
            return None;
        };
        let Expression::LogicalExpression(join) = exit.argument.as_ref()?.without_parentheses()
        else {
            return None;
        };
        if f.r#async || f.generator || !matches!(join.operator.as_str(), "??" | "||") {
            return None;
        }
        let Expression::CallExpression(c) = join.left.without_parentheses() else {
            return None;
        };
        let Expression::StaticMemberExpression(method) = c.callee.without_parentheses() else {
            return None;
        };
        let Expression::ComputedMemberExpression(fallback) = join.right.without_parentheses()
        else {
            return None;
        };
        let slot = stable(sem.scoping(), f.id.as_ref()?)?;
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        if method.property.name != "find"
            || !self.defs.flow.traversals.contains(&bytes(method.span))
            || fallback.optional
            || super::heap::key(&fallback.expression)? != "0"
            || self
                .effects
                .arguments
                .range(f.span.start..f.span.end)
                .next()
                .is_some()
        {
            return None;
        }
        let predicate = callback(sem, arg.as_expression()?)?;
        let scope = sem.scoping();
        let input = match (&method.object, &fallback.object) {
            (Expression::Identifier(id), Expression::Identifier(_)) => {
                let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
                let table = read(scope, &method.object)?;
                if read(scope, &fallback.object)? != table
                    || scope.get_resolved_references(symbol).take(3).count() != 2
                {
                    return None;
                }
                let AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind() else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(binding) = &d.id else {
                    return None;
                };
                if stable(scope, binding)? != table
                    || !matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
                {
                    return None;
                }
                let Expression::ArrayExpression(array) = d.init.as_ref()?.without_parentheses()
                else {
                    return None;
                };
                let shape = self.shape(sem, array, false, &mut 2048)?;
                self.defs.lookups.tables.insert(table, shape);
                Selector::Root(table)
            }
            (Expression::StaticMemberExpression(a), Expression::StaticMemberExpression(b)) => {
                let first = self.defs.points.params.get(&slot)?.first()?.as_ref()?;
                let BindingPattern::BindingIdentifier(id) = &f.params.items.first()?.pattern else {
                    return None;
                };
                if a.optional
                    || b.optional
                    || a.property.name != b.property.name
                    || read(scope, &a.object)? != *first
                    || read(scope, &b.object)? != *first
                    || scope
                        .get_resolved_references(id.symbol_id.get()?)
                        .take(3)
                        .count()
                        != 2
                {
                    return None;
                }
                Selector::Child(a.property.name.to_string())
            }
            _ => return None,
        };
        self.defs.lookups.selectors.insert(slot, (input, predicate));
        Some(())
    }

    pub(super) fn lookups(&mut self, sem: &Semantic<'_>) {
        let scope = sem.scoping();
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::Function(f) if f.is_declaration() => {
                    self.selector(sem, f);
                }
                AstKind::VariableDeclarator(d)
                    if matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
                        && let BindingPattern::BindingIdentifier(id) = &d.id
                        && let Some(slot) = stable(scope, id)
                        && !self.effects.exports.contains(&slot)
                        && let Some(Expression::CallExpression(call)) =
                            d.init.as_ref().map(Expression::without_parentheses) =>
                {
                    self.defs
                        .lookups
                        .destinations
                        .insert(bytes(call.span), slot);
                }
                _ => (),
            }
        }
        for symbol in scope.symbol_ids() {
            let slot = scope.symbol_span(symbol).start;
            if (self.defs.flow.formals.contains_key(&slot)
                || matches!(
                    self.defs.constants.get(&slot),
                    Some((_, Term::Call(..) | Term::Iterated(_)))
                ))
                && let Some(uses) = self.row_uses(sem, symbol)
            {
                self.defs.lookups.readers.insert(slot, uses);
            }
        }
    }

    fn row_uses(
        &self,
        sem: &Semantic<'_>,
        symbol: oxc_syntax::symbol::SymbolId,
    ) -> Option<Vec<Use>> {
        let nodes = sem.nodes();
        let scope = sem.scoping();
        let mut result = vec![];
        for (i, r) in scope.get_resolved_references(symbol).enumerate() {
            if i >= 32 || r.is_write() {
                return None;
            }
            let at = nodes.kind(r.node_id()).span();
            match nodes.parent_kind(r.node_id()) {
                AstKind::CallExpression(c)
                    if !c.optional
                        && c.arguments.len() <= 16
                        && c.arguments.iter().all(|a| a.as_expression().is_some()) =>
                {
                    let i = c.arguments.iter().position(|a| a.span() == at)?;
                    result.push(Use::Pass(bytes(c.span), read(scope, &c.callee)?, i));
                }
                AstKind::StaticMemberExpression(m) if !m.optional && m.object.span() == at => {
                    let name = m.property.name.to_string();
                    match nodes.parent_kind(m.node_id.get()) {
                        AstKind::CallExpression(c) if c.callee.span() == m.span => {
                            result.push(Use::Method(name));
                        }
                        AstKind::StaticMemberExpression(method)
                            if method.property.name == "map"
                                && self.defs.flow.traversals.contains(&bytes(method.span)) =>
                        {
                            let AstKind::CallExpression(c) =
                                nodes.parent_kind(method.node_id.get())
                            else {
                                return None;
                            };
                            let param = callback(sem, c.arguments.first()?.as_expression()?)?;
                            result.push(Use::Map(name, param));
                        }
                        AstKind::ComputedMemberExpression(parent)
                            if parent.expression.span() == m.span =>
                        {
                            result.push(Use::Field(name));
                        }
                        parent if super::heap::read_only(parent, m.span) => {
                            result.push(Use::Field(name));
                        }
                        _ => return None,
                    }
                }
                _ => return None,
            }
        }
        Some(result)
    }
}

impl super::Sites {
    pub(in super::super) fn lookup_array(
        &self,
        path: &str,
        id: u32,
        key: &str,
        index: &super::Index,
        budget: &mut usize,
    ) -> Result<Option<(String, Range, Range)>, String> {
        let mut sources = vec![];
        let mut engine = Evaluation {
            sites: self,
            index,
            budget,
            trace: &mut sources,
            heap: vec![],
            remaining: 256,
        };
        let Some(origin) = engine.lookup_field(path, id, key, 0)? else {
            return Ok(None);
        };
        Ok((origin.kind == "array")
            .then(|| (origin.provider.to_owned(), origin.selector, origin.table)))
    }
}
