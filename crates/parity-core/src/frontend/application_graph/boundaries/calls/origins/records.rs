use super::{
    AstKind, BTreeMap, BTreeSet, BindingIdentifier, Bindings, Expression, Field, Function, Names,
    Range, Semantic, Statement, Value, binding, bytes, collection, fields, keys, mapped, read,
    stable,
};
use oxc_span::GetSpan;

#[derive(Default)]
pub(super) struct Context {
    pub this: BTreeSet<u32>,
    pub returns: BTreeMap<u32, usize>,
}

pub(super) struct Call {
    pub target: u32,
    awaited: bool,
    reads: Names,
    methods: Names,
}

impl Call {
    pub fn lower(
        module: &Bindings,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        e: &Expression<'_>,
    ) -> Option<Self> {
        let (expr, awaited) = if let Expression::AwaitExpression(a) = e {
            (a.argument.without_parentheses(), true)
        } else {
            (e, false)
        };
        let Expression::CallExpression(c) = expr else {
            return None;
        };
        if c.optional {
            return None;
        }
        let target = read(sem.scoping(), &c.callee)?;
        let mut reads = Names::new();
        let mut methods = Names::new();
        let nodes = sem.nodes();
        for (i, r) in sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if i >= 64
                || m.optional
                || m.object.span() != nodes.kind(r.node_id()).span()
                || m.property.name.len() > 256
            {
                return None;
            }
            let key = m.property.name.to_string();
            if let AstKind::CallExpression(invoke) = nodes.parent_kind(m.node_id.get())
                && invoke.callee.span() == m.span
            {
                methods.insert(key.clone());
            } else if let AstKind::StaticMemberExpression(method) =
                nodes.parent_kind(m.node_id.get())
            {
                let AstKind::CallExpression(call) = nodes.parent_kind(method.node_id.get()) else {
                    return None;
                };
                if mapped::callee(sem, call, "map")?.span() != m.span {
                    return None;
                }
                mapped::params(call.arguments[0].as_expression()?, &module.effects)?;
            } else if !collection::read_only(sem, m) {
                return None;
            }
            reads.insert(key);
        }
        (!reads.is_empty()).then_some(Self {
            target,
            awaited,
            reads,
            methods,
        })
    }
}

pub(super) struct Record {
    pub span: Range,
    pub fields: BTreeMap<String, Field>,
    asynchronous: bool,
}

impl Record {
    pub fn accepts(&self, call: &Call) -> bool {
        self.asynchronous == call.awaited
            && call.reads.iter().all(|name| self.fields.contains_key(name))
            && call
                .methods
                .iter()
                .all(|k| matches!(self.fields.get(k).map(|v| &v.value), Some(Value::Method)))
    }
}

impl Context {
    fn receiver_free(&self, sem: &Semantic<'_>, e: &Expression<'_>) -> Option<()> {
        let Expression::Identifier(id) = e.without_parentheses() else {
            return None;
        };
        let scope = sem.scoping();
        let sym = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        let AstKind::Function(f) = sem.symbol_declaration(sym).kind() else {
            return None;
        };
        if !f.is_declaration() || stable(scope, f.id.as_ref()?)? != scope.symbol_span(sym).start {
            return None;
        }
        self.this
            .range(f.span.start..f.span.end)
            .next()
            .is_none()
            .then_some(())
    }

    fn value(&self, module: &Bindings, sem: &Semantic<'_>, e: &Expression<'_>) -> Value {
        if self.receiver_free(sem, e).is_some() {
            return Value::Method;
        }
        let expr = binding(sem, e).map_or(e, |(_, init)| init);
        if let Some(keys) = keys::literals(expr) {
            return Value::Strings(keys);
        }
        if let Expression::LogicalExpression(coalesce) = expr.without_parentheses()
            && coalesce.operator.as_str() == "??"
            && keys::literals(&coalesce.right).is_some()
            && keys::static_find(module, sem, &coalesce.left)
        {
            return Value::String;
        }
        if matches!(e.without_parentheses(), Expression::ArrayExpression(_)) {
            return Value::Array;
        }
        let scope = sem.scoping();
        if let Expression::Identifier(id) = e.without_parentheses()
            && let Some(sym) = id
                .reference_id
                .get()
                .and_then(|r| scope.get_reference(r).symbol_id())
            && scope.get_resolved_references(sym).take(2).count() == 1
            && let Some(slot) = read(scope, e)
        {
            return Value::Slot(slot);
        }
        Value::Unknown
    }

    pub fn returned(
        &self,
        module: &Bindings,
        sem: &Semantic<'_>,
        f: &Function<'_>,
    ) -> Option<Record> {
        if self.returns.get(&f.span.start) != Some(&1) {
            return None;
        }
        let Statement::ReturnStatement(r) = f.body.as_ref()?.statements.last()? else {
            return None;
        };
        let Expression::ObjectExpression(obj) = r.argument.as_ref()?.without_parentheses() else {
            return None;
        };
        if obj.properties.len() > 32 {
            return None;
        }
        let props = fields(obj)?;
        if props.len() != obj.properties.len() || props.contains_key("then") {
            return None;
        }
        let data = props
            .into_iter()
            .map(|(name, e)| {
                (
                    name.to_owned(),
                    Field {
                        span: bytes(e.span()),
                        value: self.value(module, sem, e),
                    },
                )
            })
            .collect();
        Some(Record {
            span: bytes(f.span),
            fields: data,
            asynchronous: f.r#async,
        })
    }
}
