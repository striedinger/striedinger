use super::{BTreeMap, Files, Module, project};
use oxc_ast::{
    AstKind,
    ast::{Expression, ImportMeta, StringLiteral},
};
use oxc_semantic::Semantic;

pub(super) fn literal<'a>(
    sem: &Semantic<'a>,
    meta: &ImportMeta,
) -> Option<(&'a StringLiteral<'a>, oxc_span::Span)> {
    let nodes = sem.nodes();
    let AstKind::StaticMemberExpression(member) = nodes.parent_kind(meta.node_id.get()) else {
        return None;
    };
    let AstKind::NewExpression(new) = nodes.parent_kind(member.node_id.get()) else {
        return None;
    };
    let Expression::Identifier(id) = &new.callee else {
        return None;
    };
    if id.name != "URL"
        || sem
            .scoping()
            .get_reference(id.reference_id.get()?)
            .symbol_id()
            .is_some()
        || member.optional
        || member.property.name != "url"
    {
        return None;
    }
    let [first, last] = new.arguments.as_slice() else {
        return None;
    };
    if !matches!(last.as_expression()?,Expression::StaticMemberExpression(m) if m.span==member.span)
    {
        return None;
    }
    let Expression::StringLiteral(text) = first.as_expression()? else {
        return None;
    };
    Some((text, member.span))
}

impl Module {
    pub(super) fn url_target(
        &mut self,
        files: &Files<'_>,
        path: &str,
        specifier: &str,
    ) -> Option<String> {
        if specifier.starts_with('.') {
            if matches!(
                specifier.rsplit_once('.'),
                Some((_, "ts" | "tsx" | "mts" | "js" | "mjs"))
            ) && let Ok(target) =
                project::resolve(files, &BTreeMap::new(), path, specifier, true)
            {
                return Some(target);
            }
            self.barriers.insert("unresolved_module_url");
        } else if !project::safe(specifier)
            || !specifier.contains('/')
            || specifier
                .split('/')
                .any(|s| matches!(s, "" | "." | ".." | "@"))
        {
            self.barriers.insert("unsupported_package_url");
        }
        None
    }
}
