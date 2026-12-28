use super::super::{Call, Target, dispatch::callback::callback_params};
use super::{
    AstKind, BTreeMap, BindingPattern, Bindings, Evaluation, Expression, GetSpan, Kind, Range,
    Semantic, UNKNOWN, VariableDeclarationKind, bytes, read, stable,
};
use crate::frontend::emitted_jsx::fields;
use oxc_ast::ast::{CallExpression, NewExpression};

#[derive(Default)]
pub(super) struct Hosts {
    unpacked: BTreeMap<u32, u32>,
    files: BTreeMap<Range, Range>,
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
            if let Some(props) = super::super::dispatch::explicit(obj, true)
                && !props.contains_key("is")
            {
                for (key, value) in props {
                    if key.starts_with("on") {
                        self.event_reads(sem, tag, key, value);
                    }
                }
            }
            let reference = spread_ref(obj)?;
            self.defs
                .hosts
                .reads
                .insert(reference, (site.span, "dom_element"));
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

    fn named_event<'a>(
        &self,
        sem: &Semantic<'a>,
        id: &oxc_ast::ast::IdentifierReference<'_>,
    ) -> Option<&'a oxc_ast::ast::Function<'a>> {
        let scope = sem.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        let AstKind::Function(f) = sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        if !f.is_declaration()
            || f.generator
            || f.r#async
            || self
                .effects
                .exports
                .contains(&stable(scope, f.id.as_ref()?)?)
            || scope.get_resolved_references(symbol).take(2).count() != 1
        {
            return None;
        }
        Some(f)
    }

    fn event_reads(
        &mut self,
        sem: &Semantic<'_>,
        tag: &str,
        key: &str,
        value: &Expression<'_>,
    ) -> Option<()> {
        let (params, span) = match value.without_parentheses() {
            Expression::Identifier(id) => {
                let f = self.named_event(sem, id)?;
                (&*f.params, f.span)
            }
            expr => (callback_params(sem, expr)?, expr.span()),
        };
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
                .range(span.start..span.end)
                .next()
                .is_some()
        {
            return None;
        }
        stable(sem.scoping(), id)?;
        let nodes = sem.nodes();
        let mut reads = vec![];
        let mut files = vec![];
        for (index, reference) in sem
            .scoping()
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if index >= 16 {
                return None;
            }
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
            if tag == "input" && matches!(key, "onChange" | "onInput") {
                if m.property.name == "files" {
                    files.push((file_copy(sem, m)?, bytes(span)));
                    continue;
                }
                if m.property.name == "value"
                    && matches!(nodes.parent_kind(m.node_id.get()),AstKind::AssignmentExpression(a) if a.left.span()==m.span && a.operator.as_str()=="=" && matches!(a.right.without_parentheses(),Expression::StringLiteral(s) if s.value.is_empty()))
                {
                    continue;
                }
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
        self.defs.hosts.files.extend(files);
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

fn file_copy(
    sem: &Semantic<'_>,
    files: &oxc_ast::ast::StaticMemberExpression<'_>,
) -> Option<Range> {
    let nodes = sem.nodes();
    let AstKind::LogicalExpression(l) = nodes.parent_kind(files.node_id.get()) else {
        return None;
    };
    if l.left.span() != files.span
        || l.operator.as_str() != "??"
        || !matches!(l.right.without_parentheses(),Expression::ArrayExpression(a) if a.elements.is_empty())
    {
        return None;
    }
    let AstKind::CallExpression(c) = nodes.parent_kind(l.node_id.get()) else {
        return None;
    };
    let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
        return None;
    };
    (!m.optional
        && !c.optional
        && m.property.name == "from"
        && super::operations::unbound(sem, &m.object) == Some("Array")
        && matches!(c.arguments.as_slice(),[a] if a.span()==l.span))
    .then_some(bytes(c.span))
}

impl Evaluation<'_> {
    pub(super) fn file_copy(&mut self, path: &str, span: Range) -> Result<bool, String> {
        let module = &self.sites.modules[path];
        let Some(&origin) = module.defs.hosts.files.get(&span) else {
            return Ok(false);
        };
        Ok(module.profile.is_some_and(|p| {
            p.standard_globals && p.standard_collections && p.policy.immutable_data
        }) && self.record(path, origin, "handler")?
            && self.record(path, span, "browser")?
            && self.record(path, span, "global")?
            && self.record(path, span, "collection")?)
    }
    pub(super) fn file_receiver(
        &mut self,
        path: &str,
        term: &super::Term,
        frame: &super::Frame<'_>,
        depth: u8,
    ) -> Result<bool, String> {
        Ok(self.sites.modules[path]
            .profile
            .is_some_and(|p| p.react_events && p.browser_globals && p.policy.immutable_data)
            && self.results(path, term, frame, depth + 1)?.payload == Some("file"))
    }
}

fn spread_ref(obj: &oxc_ast::ast::ObjectExpression<'_>) -> Option<Range> {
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
    reference
}

impl Hosts {
    pub(super) fn unpack(
        &mut self,
        sem: &Semantic<'_>,
        d: &oxc_ast::ast::VariableDeclarator<'_>,
    ) -> Option<()> {
        let BindingPattern::ArrayPattern(pattern) = &d.id else {
            return None;
        };
        let [Some(BindingPattern::BindingIdentifier(id))] = pattern.elements.as_slice() else {
            return None;
        };
        let Expression::Identifier(source) = d.init.as_ref()?.without_parentheses() else {
            return None;
        };
        if pattern.rest.is_some() {
            return None;
        }
        self.file_source(sem, id, source)
    }

    pub(super) fn indexed(
        &mut self,
        sem: &Semantic<'_>,
        id: &super::BindingIdentifier<'_>,
        call: &CallExpression<'_>,
        index: usize,
    ) -> Option<()> {
        let Expression::ComputedMemberExpression(m) = call
            .arguments
            .get(index)?
            .as_expression()?
            .without_parentheses()
        else {
            return None;
        };
        let Expression::Identifier(source) = m.object.without_parentheses() else {
            return None;
        };
        let key = super::heap::key(&m.expression)?;
        if m.optional || !key.parse::<u8>().is_ok_and(|n| n.to_string() == key) {
            return None;
        }
        self.file_source(sem, id, source)
    }

    fn file_source(
        &mut self,
        sem: &Semantic<'_>,
        id: &super::BindingIdentifier<'_>,
        source: &oxc_ast::ast::IdentifierReference<'_>,
    ) -> Option<()> {
        let scope = sem.scoping();
        let symbol = scope
            .get_reference(source.reference_id.get()?)
            .symbol_id()?;
        let AstKind::FormalParameter(param) = sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(arg) = &param.pattern else {
            return None;
        };
        if param.initializer.is_some() || scope.get_resolved_references(symbol).take(2).count() != 1
        {
            return None;
        }
        let nodes = sem.nodes();
        for (i, r) in scope
            .get_resolved_references(id.symbol_id.get()?)
            .enumerate()
        {
            if i >= 32 {
                return None;
            }
            match nodes.parent_kind(r.node_id()) {
                AstKind::IfStatement(s) if s.test.span() == nodes.kind(r.node_id()).span() => (),
                AstKind::UnaryExpression(u) if u.operator.as_str() == "!" => (),
                AstKind::StaticMemberExpression(m) if !m.optional => {
                    let parent = nodes.parent_kind(m.node_id.get());
                    match m.property.name.as_str() {
                        "text" | "arrayBuffer" if matches!(parent,AstKind::CallExpression(c) if c.callee.span()==m.span && !c.optional && c.arguments.is_empty()) =>
                            {}
                        "name" | "type" | "lastModified" | "size"
                            if super::heap::read_only(parent, m.span)
                                || matches!(parent,AstKind::StaticMemberExpression(a) if a.object.span()==m.span) =>
                            {}
                        _ => return None,
                    }
                }
                _ => return None,
            }
        }
        self.unpacked
            .insert(stable(scope, id)?, stable(scope, arg)?);
        Some(())
    }
}

impl Evaluation<'_> {
    pub(super) fn file_element(
        &mut self,
        path: &str,
        id: u32,
        src: Option<&super::Term>,
        frame: &super::Frame<'_>,
        depth: u8,
    ) -> Result<bool, String> {
        let module = &self.sites.modules[path];
        if !module
            .profile
            .is_some_and(|p| p.browser_globals && p.react_events && p.policy.immutable_data)
        {
            return Ok(false);
        }
        let each = &[super::origins::Part::Each];
        if let Some(slot) = module.defs.hosts.unpacked.get(&id)
            && let Some(inputs) = module.defs.inputs.get(slot)
            && let Some((owner, _, _)) = module.defs.flow.formals.get(slot)
            && let Some((at, _)) = module.functions.get(owner)
            && module
                .effects
                .arguments
                .range(at[0]..at[1])
                .next()
                .is_none()
        {
            return Ok(self.input_path(path, inputs, each, depth + 1)? == "file");
        }
        let Some(src) = src else { return Ok(false) };
        Ok(self.trace_value(path, src, each, frame, depth + 1)? == "file")
    }
}
