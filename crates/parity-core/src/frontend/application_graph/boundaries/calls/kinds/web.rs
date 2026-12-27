use super::{
    AstKind, BindingPattern, Expression, Semantic, Term, VariableDeclarationKind, bytes,
    operations::unbound, stable,
};
use oxc_ast::ast::{CallExpression, StaticMemberExpression};
use oxc_span::GetSpan;

fn receiver<'a>(
    sem: &'a Semantic<'a>,
    e: &'a Expression<'a>,
    audio: bool,
) -> Option<&'a Expression<'a>> {
    let e = if let Expression::Identifier(id) = e.without_parentheses() {
        let scope = sem.scoping();
        let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
        let AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(binding) = &d.id else {
            return None;
        };
        if !matches!(sem.nodes().parent_kind(d.node_id.get()), AstKind::VariableDeclaration(v) if v.kind==VariableDeclarationKind::Const)
            || binding.symbol_id.get() != Some(symbol)
        {
            return None;
        }
        stable(scope, binding)?;
        let nodes = sem.nodes();
        if audio
            && matches!(
                nodes.parent_kind(nodes.parent_id(d.node_id.get())),
                AstKind::ExportNamedDeclaration(_)
            )
        {
            return None;
        }
        for (i, r) in scope.get_resolved_references(symbol).enumerate() {
            let AstKind::StaticMemberExpression(member) = nodes.parent_kind(r.node_id()) else {
                return None;
            };
            if audio
                && i < 32
                && !member.optional
                && matches!(
                    member.property.name.as_str(),
                    "currentTime" | "destination" | "state" | "sampleRate"
                )
                && super::heap::read_only(nodes.parent_kind(member.node_id.get()), member.span)
            {
                continue;
            }
            if i >= 32
                || member.optional
                || !matches!(nodes.parent_kind(member.node_id.get()),AstKind::CallExpression(call) if !call.optional && call.callee.span()==member.span)
            {
                return None;
            }
        }
        d.init.as_ref()?
    } else {
        e
    };
    Some(e.without_parentheses())
}

pub(super) fn audio(
    sem: &Semantic<'_>,
    c: &CallExpression<'_>,
    m: &StaticMemberExpression<'_>,
) -> Option<Term> {
    if !c.arguments.is_empty() {
        return None;
    }
    let kind = match m.property.name.as_str() {
        "createOscillator" => "oscillator_node",
        "createStereoPanner" => "stereo_panner_node",
        "createGain" => "gain_node",
        "createBufferSource" => "audio_buffer_source",
        _ => return None,
    };
    let Expression::NewExpression(n) = receiver(sem, &m.object, true)? else {
        return None;
    };
    (unbound(sem, &n.callee) == Some("AudioContext")).then_some(Term::HostProduct(
        bytes(n.span),
        bytes(c.span),
        kind,
    ))
}

fn origin<'a>(sem: &'a Semantic<'a>, e: &'a Expression<'a>) -> Option<&'a CallExpression<'a>> {
    let Expression::CallExpression(c) = receiver(sem, e, false)? else {
        return None;
    };
    (!c.optional).then_some(c)
}

pub(super) fn nullable(
    sem: &Semantic<'_>,
    c: &CallExpression<'_>,
    m: &StaticMemberExpression<'_>,
) -> Option<Term> {
    let method = m.property.name.as_str();
    if !matches!(
        method,
        "nextNode"
            | "previousNode"
            | "parentNode"
            | "firstChild"
            | "lastChild"
            | "nextSibling"
            | "previousSibling"
            | "getContext"
    ) {
        return None;
    }
    let source = origin(sem, &m.object)?;
    let Expression::StaticMemberExpression(factory) = source.callee.without_parentheses() else {
        return None;
    };
    if factory.optional || unbound(sem, &factory.object)? != "document" {
        return None;
    }
    let kind = match (factory.property.name.as_str(), method) {
        (
            "createTreeWalker",
            "nextNode" | "previousNode" | "parentNode" | "firstChild" | "lastChild" | "nextSibling"
            | "previousSibling",
        ) if c.arguments.is_empty() => "dom_node",
        ("createElement", "getContext")
            if source.arguments.len() == 1
                && matches!(source.arguments[0].as_expression()?, Expression::StringLiteral(s) if s.value.as_str()==Some("canvas"))
                && matches!(c.arguments.first()?.as_expression()?,Expression::StringLiteral(s) if s.value.as_str()==Some("2d")) =>
        {
            "canvas_context_2d"
        }
        _ => return None,
    };
    Some(Term::BrowserMaybe(bytes(source.span), bytes(c.span), kind))
}
