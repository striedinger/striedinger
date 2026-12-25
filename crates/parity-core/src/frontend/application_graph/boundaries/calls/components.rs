use super::{
    AstKind, BindingPattern, Bindings, Call, Check, Expression, GetSpan, Index, Semantic,
    Signature, Sites, bytes, imported, stable,
};
use oxc_ast::ast::{ClassElement, MethodDefinitionKind, VariableDeclarationKind};

pub(super) enum Component {
    Context([u32; 2]),
    Class([u32; 2]),
    Memo([u32; 2], Signature),
}

impl Bindings {
    pub(super) fn components(&mut self, sem: &Semantic<'_>) {
        if self.effects.dynamic || !self.profile.is_some_and(|p| p.react) {
            return;
        }
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::VariableDeclarator(d) if matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const) =>
                {
                    let BindingPattern::BindingIdentifier(id) = &d.id else {
                        continue;
                    };
                    let Some(slot) = stable(sem.scoping(), id) else {
                        continue;
                    };
                    let Some(Expression::CallExpression(call)) =
                        d.init.as_ref().map(Expression::without_parentheses)
                    else {
                        continue;
                    };
                    if call.optional {
                        continue;
                    }
                    let [arg] = call.arguments.as_slice() else {
                        continue;
                    };
                    let Some(e) = arg.as_expression() else {
                        continue;
                    };
                    let span = bytes(call.span);
                    let rule = match imported(sem, &call.callee) {
                        Some(("react", "createContext")) => Component::Context(span),
                        Some(("react", "memo")) => {
                            let params = match e.without_parentheses() {
                                Expression::FunctionExpression(f) if !f.generator && !f.r#async => {
                                    &f.params
                                }
                                Expression::ArrowFunctionExpression(f) if !f.r#async => &f.params,
                                _ => continue,
                            };
                            if params.items.len() > 1 || params.rest.is_some() {
                                continue;
                            }
                            Component::Memo(span, Signature::lower(sem, params))
                        }
                        _ => continue,
                    };
                    self.components.insert(slot, rule);
                }
                AstKind::Class(c)
                    if c.decorators.is_empty()
                        && matches!(
                            sem.nodes().parent_kind(node.id()),
                            AstKind::Program(_) | AstKind::ExportDeclaration(_)
                        )
                        && let Some(id) = &c.id
                        && let Some(slot) = stable(sem.scoping(), id)
                        && c.heritage
                            .as_ref()
                            .and_then(|e| imported(sem, &e.expression))
                            == Some(("react", "Component"))
                        && c.body.body.iter().all(|item| match item {
                            ClassElement::MethodDefinition(m) => {
                                m.kind != MethodDefinitionKind::Constructor
                                    && crate::frontend::emitted_jsx::name(&m.key).is_some()
                                    && m.decorators.is_empty()
                            }
                            ClassElement::PropertyDefinition(p) => {
                                crate::frontend::emitted_jsx::name(&p.key).is_some()
                                    && p.decorators.is_empty()
                            }
                            _ => false,
                        }) =>
                {
                    self.components
                        .insert(slot, Component::Class(bytes(c.span())));
                }
                _ => (),
            }
        }
    }
}

impl Sites {
    pub(super) fn component(
        &self,
        path: &str,
        slot: u32,
        location: Option<(&str, u32)>,
        site: &Call,
        index: &Index,
    ) -> Option<Check> {
        let caller = &self.modules[path];
        if caller.effects.dynamic || !site.plain_config() {
            return None;
        }
        if let Some((from, name)) = caller.imports.get(&slot)
            && name == "default"
            && matches!(from.as_str(), "next/form" | "next/image" | "next/link")
            && caller.profile.is_some_and(|p| p.next)
            && index[path]
                .requests
                .iter()
                .any(|r| r.kind == "import" && r.specifier == *from && r.target.is_none())
        {
            return Some(Check::new(
                "jsx_builtin",
                "MODEL_CHECKED",
                "next_data_config",
            ));
        }
        let (owner, id) = location.unwrap_or((path, slot));
        if index[owner]
            .requests
            .iter()
            .any(|r| r.specifier == "react" && r.target.is_some())
        {
            return None;
        }
        let (span, mut check) = match self.modules[owner].components.get(&id)? {
            Component::Context(span) => (
                span,
                Check::new("jsx_builtin", "MODEL_CHECKED", "context_data_config"),
            ),
            Component::Class(span) => (
                span,
                Check::new("jsx_component", "MODEL_CHECKED", "implicit_constructor"),
            ),
            Component::Memo(span, signature) => (
                span,
                signature.check("jsx_component", site.args.as_deref()?),
            ),
        };
        check.provider = Some((owner.to_owned(), *span));
        Some(check)
    }
}
