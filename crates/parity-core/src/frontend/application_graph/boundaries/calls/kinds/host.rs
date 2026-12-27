use super::super::{Call, Target, dispatch::callback::callback_params};
use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Evaluation, Expression, GetSpan, Kind, Range,
    Semantic, UNKNOWN, VariableDeclarationKind, bytes, read, stable,
};
use crate::frontend::emitted_jsx::fields;
use oxc_ast::ast::{CallExpression, NewExpression};

#[derive(Default)]
pub(super) struct Hosts {
    reads: BTreeMap<Range, (Range, Kind)>,
    observers: BTreeMap<u32, Range>,
}

fn field(tag: &str, key: &str, property: &str) -> Option<Kind> {
    match (tag, key, property) {
        ("input" | "textarea" | "select", "onChange" | "onInput", "value") => Some("string"),
        ("input", "onChange" | "onInput", "checked") => Some("boolean"),
        ("input", "onChange" | "onInput", "valueAsNumber")
        | (
            "audio" | "video",
            "onTimeUpdate" | "onSeeked" | "onLoadedMetadata",
            "currentTime" | "duration",
        )
        | (
            _,
            "onScroll",
            "scrollTop" | "scrollLeft" | "scrollWidth" | "scrollHeight" | "clientWidth"
            | "clientHeight",
        ) => Some("number"),
        _ => None,
    }
}

impl Bindings {
    pub(in super::super) fn host_inputs(
        &mut self,
        sem: &Semantic<'_>,
        call: &CallExpression<'_>,
        site: &Call,
    ) -> Option<()> {
        let Target::Host(tag) = &site.target else {
            return None;
        };
        if !self
            .profile
            .is_some_and(|p| p.react_events && p.browser_globals)
            || !site.jsx
            || call.optional
            || self.effects.dynamic
            || !matches!(call.arguments.len(), 2 | 3)
            || call.arguments.iter().any(|a| a.as_expression().is_none())
            || !matches!(
                tag.as_str(),
                "input"
                    | "textarea"
                    | "select"
                    | "audio"
                    | "video"
                    | "div"
                    | "section"
                    | "main"
                    | "canvas"
                    | "span"
                    | "article"
                    | "ul"
                    | "ol"
                    | "button"
                    | "img"
                    | "svg"
                    | "pre"
                    | "aside"
                    | "nav"
                    | "form"
            )
        {
            return None;
        }
        let Expression::ObjectExpression(obj) =
            call.arguments[1].as_expression()?.without_parentheses()
        else {
            return None;
        };
        if obj.properties.len() > 64 {
            return None;
        }
        if obj
            .properties
            .iter()
            .any(|p| matches!(p, oxc_ast::ast::ObjectPropertyKind::SpreadProperty(_)))
        {
            let mut reference = None;
            for item in &obj.properties {
                match item {
                    oxc_ast::ast::ObjectPropertyKind::ObjectProperty(p) => {
                        match crate::frontend::emitted_jsx::name(&p.key)? {
                            "is" => return None,
                            "ref" => {
                                let Expression::Identifier(id) = &p.value else {
                                    return None;
                                };
                                if reference.replace(bytes(id.span)).is_some() {
                                    return None;
                                }
                            }
                            _ => (),
                        }
                    }
                    oxc_ast::ast::ObjectPropertyKind::SpreadProperty(_) => (),
                    oxc_ast::ast::ObjectPropertyKind::MethodProperty(_) => return None,
                }
            }
            self.defs
                .hosts
                .reads
                .insert(reference?, (site.span, "dom_element"));
            return Some(());
        }
        let props = fields(obj)?;
        if props.len() != obj.properties.len() || props.contains_key("is") {
            return None;
        }
        for (key, value) in props {
            if key == "ref"
                && let Expression::Identifier(id) = value
            {
                self.defs
                    .hosts
                    .reads
                    .insert(bytes(id.span), (site.span, "dom_element"));
            } else if key.starts_with("on") {
                self.event_reads(sem, tag, key, value);
            }
        }
        Some(())
    }

    fn event_reads(
        &mut self,
        sem: &Semantic<'_>,
        tag: &str,
        key: &str,
        value: &Expression<'_>,
    ) -> Option<()> {
        let params = callback_params(sem, value)?;
        let [first] = params.items.as_slice() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(id) = &first.pattern else {
            return None;
        };
        let span = value.without_parentheses().span();
        if first.initializer.is_some()
            || params.rest.is_some()
            || self
                .effects
                .arguments
                .range(span.start..span.end)
                .next()
                .is_some()
        {
            return None;
        }
        stable(sem.scoping(), id)?;
        let nodes = sem.nodes();
        let mut reads = vec![];
        for reference in sem.scoping().get_resolved_references(id.symbol_id.get()?) {
            let synchronous = nodes
                .ancestor_kinds(reference.node_id())
                .take(32)
                .find_map(|node| match node {
                    AstKind::ArrowFunctionExpression(f) => Some(!f.r#async && f.span == span),
                    AstKind::Function(f) => Some(!f.r#async && f.span == span),
                    AstKind::Class(_) => Some(false),
                    _ => None,
                });
            if synchronous != Some(true) {
                return None;
            }
            let AstKind::StaticMemberExpression(target) = nodes.parent_kind(reference.node_id())
            else {
                return None;
            };
            if target.optional || target.property.name != "currentTarget" {
                return None;
            }
            let AstKind::StaticMemberExpression(m) = nodes.parent_kind(target.node_id.get()) else {
                return None;
            };
            if m.optional || reads.len() >= 16 {
                return None;
            }
            let kind = field(tag, key, m.property.name.as_str())?;
            if !matches!(
                nodes.parent_kind(m.node_id.get()),
                AstKind::CallExpression(_)
                    | AstKind::VariableDeclarator(_)
                    | AstKind::StaticMemberExpression(_)
                    | AstKind::BinaryExpression(_)
                    | AstKind::LogicalExpression(_)
            ) {
                return None;
            }
            reads.push((bytes(m.span), (bytes(span), kind)));
        }
        self.defs.hosts.reads.extend(reads);
        Some(())
    }

    pub(super) fn observer_input(
        &mut self,
        sem: &Semantic<'_>,
        new: &NewExpression<'_>,
    ) -> Option<()> {
        if self.effects.dynamic
            || !self
                .profile
                .is_some_and(|p| p.browser_globals && p.standard_collections)
            || super::operations::unbound(sem, &new.callee) != Some("IntersectionObserver")
        {
            return None;
        }
        let cb = new.arguments.first()?.as_expression()?;
        let params = callback_params(sem, cb)?;
        let [first] = params.items.as_slice() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(id) = &first.pattern else {
            return None;
        };
        if first.initializer.is_some()
            || params.rest.is_some()
            || self
                .effects
                .arguments
                .range(cb.span().start..cb.span().end)
                .next()
                .is_some()
        {
            return None;
        }
        let scope = sem.scoping();
        let nodes = sem.nodes();
        let slot = stable(scope, id)?;
        let mut uses = scope.get_resolved_references(id.symbol_id.get()?);
        let AstKind::StaticMemberExpression(m) = nodes.parent_kind(uses.next()?.node_id()) else {
            return None;
        };
        if uses.next().is_some()
            || m.optional
            || m.property.name != "at"
            || read(scope, &m.object) != Some(slot)
        {
            return None;
        }
        let AstKind::CallExpression(c) = nodes.parent_kind(m.node_id.get()) else {
            return None;
        };
        if c.callee.span() != m.span || c.optional {
            return None;
        }
        let AstKind::VariableDeclarator(d) = nodes.parent_kind(c.node_id.get()) else {
            return None;
        };
        if d.init.as_ref()?.span() != c.span
            || !matches!(nodes.parent_kind(d.node_id.get()),AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
        {
            return None;
        }
        let BindingPattern::BindingIdentifier(entry) = &d.id else {
            return None;
        };
        let dest = stable(scope, entry)?;
        for r in scope.get_resolved_references(entry.symbol_id.get()?) {
            match nodes.parent_kind(r.node_id()) {
                AstKind::IfStatement(s) if s.test.span() == nodes.kind(r.node_id()).span() => {}
                AstKind::StaticMemberExpression(m)
                    if m.property.name == "isIntersecting"
                        && matches!(
                            nodes.parent_kind(m.node_id.get()),
                            AstKind::CallExpression(_) | AstKind::VariableDeclarator(_)
                        ) => {}
                _ => return None,
            }
        }
        self.defs.hosts.observers.insert(dest, bytes(new.span));
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn host_read(&mut self, path: &str, span: Range) -> Result<Kind, String> {
        let Some(&(origin, kind)) = self.sites.modules[path].defs.hosts.reads.get(&span) else {
            return Ok(UNKNOWN);
        };
        Ok(
            if self.record(path, origin, "handler")? && self.record(path, span, "browser")? {
                kind
            } else {
                UNKNOWN
            },
        )
    }
    pub(super) fn observer_field(&mut self, path: &str, id: u32) -> Result<Kind, String> {
        let Some(&span) = self.sites.modules[path].defs.hosts.observers.get(&id) else {
            return Ok(UNKNOWN);
        };
        Ok(
            if self.record(path, span, "browser")? && self.record(path, span, "collection")? {
                "boolean"
            } else {
                UNKNOWN
            },
        )
    }
}
