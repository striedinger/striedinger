use super::super::super::framework::returned;
use super::{
    AstKind, BTreeMap, BindingPattern, Evaluation, Expression, Frame, Range, Semantic, Term,
    VariableDeclarationKind, bytes, keys::Names, operations::unbound, read, stable,
};
use oxc_ast::ast::{FormalParameters, Function, VariableDeclarator};

#[derive(Default)]
pub(super) struct Membership {
    tests: BTreeMap<u32, (Range, u32)>,
    pub(super) primitives: BTreeMap<u32, (Range, super::Kind)>,
    fulfilled: BTreeMap<u32, (Range, Term)>,
}

fn single(sem: &Semantic<'_>, params: &FormalParameters<'_>) -> Option<u32> {
    let [p] = params.items.as_slice() else {
        return None;
    };
    if p.initializer.is_some() || params.rest.is_some() {
        return None;
    }
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    stable(sem.scoping(), id)
}

impl Membership {
    pub(super) fn predicate(&mut self, sem: &Semantic<'_>, f: &Function<'_>) -> Option<()> {
        if f.r#async || f.generator {
            return None;
        }
        let slot = stable(sem.scoping(), f.id.as_ref()?)?;
        let input = single(sem, &f.params)?;
        let expression = returned(f.body.as_ref()?)?.without_parentheses();
        if let Some(kind) = super::super::super::guards::comparison(sem, expression, true, input, 0)
        {
            self.primitives.insert(slot, (bytes(f.span), kind));
            return Some(());
        }
        let Expression::CallExpression(c) = expression else {
            return None;
        };
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        if c.optional || m.optional {
            return None;
        }
        let array = read(sem.scoping(), &m.object)?;
        let arg = arg.as_expression()?.without_parentheses();
        match m.property.name.as_str() {
            "includes" if read(sem.scoping(), arg) == Some(input) => (),
            "some" => {
                let (params, expr) = match arg {
                    Expression::FunctionExpression(cb) if !cb.generator && !cb.r#async => {
                        (&cb.params, returned(cb.body.as_ref()?)?)
                    }
                    Expression::ArrowFunctionExpression(cb) if !cb.r#async => (
                        &cb.params,
                        cb.get_expression()
                            .or_else(|| returned(cb.get_function_body()?))?,
                    ),
                    _ => return None,
                };
                let item = single(sem, params)?;
                let Expression::BinaryExpression(b) = expr.without_parentheses() else {
                    return None;
                };
                let pair = (
                    read(sem.scoping(), &b.left)?,
                    read(sem.scoping(), &b.right)?,
                );
                if b.operator.as_str() != "===" || !(pair == (item, input) || pair == (input, item))
                {
                    return None;
                }
            }
            _ => return None,
        }
        self.tests.insert(slot, (bytes(f.span), array));
        Some(())
    }

    pub(super) fn fulfilled(
        &mut self,
        sem: &Semantic<'_>,
        d: &VariableDeclarator<'_>,
    ) -> Option<()> {
        let BindingPattern::ArrayPattern(pattern) = &d.id else {
            return None;
        };
        if !matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let Expression::AwaitExpression(a) = d.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let Expression::CallExpression(c) = a.argument.without_parentheses() else {
            return None;
        };
        let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
            return None;
        };
        if c.optional
            || m.optional
            || m.property.name != "all"
            || unbound(sem, &m.object)? != "Promise"
        {
            return None;
        }
        let [arg] = c.arguments.as_slice() else {
            return None;
        };
        let Expression::ArrayExpression(items) = arg.as_expression()?.without_parentheses() else {
            return None;
        };
        if items.elements.len() > 16 || items.elements.iter().any(|i| i.as_expression().is_none()) {
            return None;
        }
        for (p, e) in pattern.elements.iter().zip(&items.elements) {
            if let Some(BindingPattern::BindingIdentifier(id)) = p
                && let Some(key) = stable(sem.scoping(), id)
            {
                self.fulfilled.insert(
                    key,
                    (
                        bytes(d.span),
                        Term::Await(Box::new(Term::lower(sem, e.as_expression()?))),
                    ),
                );
            }
        }
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn membership(
        &mut self,
        path: &str,
        span: Range,
        test: u32,
        depth: u8,
    ) -> Result<Option<Names>, String> {
        let Some((owner, id)) = self.callee(path, test, depth)? else {
            return Ok(None);
        };
        let provider = &self.sites.modules[owner];
        let Some(&(at, array)) = provider.defs.membership.tests.get(&id) else {
            return Ok(None);
        };
        if !provider.profile.is_some_and(|p| {
            p.standard_globals && p.standard_collections && p.policy.immutable_data
        }) || self.row_element(owner, array)? != Some("string")
            || !self.record(path, span, "guard")?
            || !self.record(owner, at, "return")?
            || !self.record(owner, at, "collection")?
        {
            return Ok(None);
        }
        let (source, slot) = if provider.imports.contains_key(&array) {
            let Some(pair) = self.sites.locate(owner, array, self.index, self.budget)? else {
                return Ok(None);
            };
            pair
        } else {
            (owner, array)
        };
        let source = &self.sites.modules[source];
        if source.effects.exports.contains(&slot) && !source.defs.flow.linked.contains(&slot) {
            return Ok(None);
        }
        Ok(source.defs.rows.keys.get(&slot).cloned())
    }

    pub(super) fn prop_names(
        &mut self,
        path: &str,
        component: u32,
        key: &str,
        depth: u8,
    ) -> Result<Option<Names>, String> {
        let m = &self.sites.modules[path];
        if !super::props::ordinary(key) || !m.profile.is_some_and(|p| p.policy.immutable_data) {
            return Ok(None);
        }
        let Some(sources) = m.forwarded.immutable_callers(component) else {
            return Ok(None);
        };
        let mut names = Names::new();
        for (caller, site) in sources {
            let Some((span, t)) = self.sites.modules[caller]
                .defs
                .configs
                .get(site)
                .and_then(|props| props.get(key))
            else {
                return Ok(None);
            };
            if self.index[caller]
                .barriers
                .contains("noncanonical_jsx_runtime")
                || !self.record(caller, *span, "immutable_data")?
            {
                return Ok(None);
            }
            let Some(values) = self.names(caller, t, &Frame::default(), depth + 1)? else {
                return Ok(None);
            };
            names.extend(values);
            if names.len() > 64 {
                return Ok(None);
            }
        }
        Ok((!names.is_empty()).then_some(names))
    }
    pub(super) fn fulfilled_names(
        &mut self,
        path: &str,
        slot: u32,
        depth: u8,
    ) -> Result<Option<Names>, String> {
        let m = &self.sites.modules[path];
        let Some((at, term)) = m.defs.membership.fulfilled.get(&slot) else {
            return Ok(None);
        };
        if m.profile.is_some_and(|p| {
            p.policy.immutable_data && p.standard_globals && p.standard_collections
        }) && self.record(path, *at, "immutable_data")?
            && self.record(path, *at, "global")?
            && self.record(path, *at, "collection")?
        {
            return self.names(path, term, &Frame::default(), depth + 1);
        }
        Ok(None)
    }
}
