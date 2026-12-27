use super::{
    AstKind, BindingPattern, Definitions, Evaluation, Expression, Kind, Range, Semantic, Term,
    UNKNOWN, VariableDeclarationKind, bytes, operations::unbound, stable,
};
use oxc_ast::ast::{ForOfStatement, ForStatementLeft};

fn sole_use<'a>(sem: &'a Semantic<'a>, e: &Expression<'_>) -> Option<AstKind<'a>> {
    let Expression::Identifier(id) = e.without_parentheses() else {
        return None;
    };
    let sym = sem
        .scoping()
        .get_reference(id.reference_id.get()?)
        .symbol_id()?;
    let mut refs = sem.scoping().get_resolved_references(sym);
    if refs.next()?.is_write() || refs.next().is_some() {
        return None;
    }
    Some(sem.symbol_declaration(sym).kind())
}

fn blob_source(sem: &Semantic<'_>, source: &Expression<'_>) -> Option<()> {
    let Expression::CallExpression(stream) = source.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(access) = stream.callee.without_parentheses() else {
        return None;
    };
    let Expression::NewExpression(blob) = access.object.without_parentheses() else {
        return None;
    };
    if stream.optional
        || access.optional
        || access.property.name != "stream"
        || !stream.arguments.is_empty()
        || unbound(sem, &blob.callee) != Some("Blob")
    {
        return None;
    }
    Some(())
}

fn item(sem: &Semantic<'_>, source: &Expression<'_>) -> Option<Term> {
    if let Expression::StaticMemberExpression(m) = source.without_parentheses()
        && !m.optional
        && m.property.name == "body"
    {
        return Some(Term::StreamItem(
            bytes(m.span),
            Box::new(Term::Read(
                super::read(sem.scoping(), &m.object)?,
                "body".to_owned(),
            )),
        ));
    }
    let source = if let Some(AstKind::VariableDeclarator(d)) = sole_use(sem, source) {
        if !matches!(d.id, BindingPattern::BindingIdentifier(_))
            || !matches!(sem.nodes().parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        d.init.as_ref()?
    } else {
        source
    };
    let Expression::CallExpression(call) = source.without_parentheses() else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = call.callee.without_parentheses() else {
        return None;
    };
    if call.optional || m.optional {
        return None;
    }
    if m.property.name == "stream" {
        blob_source(sem, source)?;
        return Some(Term::Browser(bytes(call.span), "typed_array"));
    }
    if m.property.name != "pipeThrough" {
        return None;
    }
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let transform = arg.as_expression()?;
    if !matches!(
        transform.without_parentheses(),
        Expression::NewExpression(_)
    ) && sole_use(sem, transform).is_none()
    {
        return None;
    }
    blob_source(sem, &m.object)?;
    Some(Term::StreamItem(
        bytes(call.span),
        Box::new(Term::lower(sem, transform)),
    ))
}

impl Definitions {
    pub(super) fn async_iteration(
        &mut self,
        sem: &Semantic<'_>,
        f: &ForOfStatement<'_>,
    ) -> Option<()> {
        let ForStatementLeft::VariableDeclaration(v) = &f.left else {
            return None;
        };
        let [d] = v.declarations.as_slice() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(id) = &d.id else {
            return None;
        };
        if v.kind != VariableDeclarationKind::Const {
            return None;
        }
        let slot = stable(sem.scoping(), id)?;
        let chunk = item(sem, &f.right)?;
        self.constants.insert(slot, (bytes(f.span), chunk));
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn stream_item(
        &mut self,
        path: &str,
        span: Range,
        transform: &Term,
        frame: &super::Frame<'_>,
        depth: u8,
    ) -> Result<Kind, String> {
        if !self.record(path, span, "browser")? || !self.record(path, span, "collection")? {
            return Ok(UNKNOWN);
        }
        if let Term::Transform(origin, kind) = transform
            && self.record(path, *origin, "browser")?
        {
            return Ok(kind);
        }
        let m = &self.sites.modules[path];
        if let Term::Read(slot, key) = transform
            && key == "body"
        {
            return Ok(
                if self.receiver_kind(path, &Term::Reference(*slot), frame, depth)?
                    == "fetch_response"
                {
                    "typed_array"
                } else {
                    UNKNOWN
                },
            );
        }
        let Term::Reference(slot) = transform else {
            return Ok(UNKNOWN);
        };
        let Some(inputs) = m.defs.inputs.get(slot) else {
            return Ok(UNKNOWN);
        };
        if m.defs.defaults.contains_key(slot) || !m.effects.arguments.is_empty() {
            return Ok(UNKNOWN);
        }
        let mut common = None;
        for (at, value) in inputs {
            let Term::Transform(origin, kind) = value else {
                return Ok(UNKNOWN);
            };
            if common.is_some_and(|prev| prev != *kind)
                || !self.record(path, *at, "argument")?
                || !self.record(path, *origin, "browser")?
            {
                return Ok(UNKNOWN);
            }
            common = Some(*kind);
        }
        Ok(common.unwrap_or(UNKNOWN))
    }
}
