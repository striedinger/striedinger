use super::{
    continuations::range,
    emitted_jsx::{constant, constructor, element, exported, imported, inspect, read, stable},
    project::{self, ProjectFile},
};
use crate::sha256;
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, Function, Program, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::BTreeMap;

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;
type Span = [u32; 2];

#[derive(Serialize)]
pub struct InteractionChecks {
    candidates: usize,
    truncated: bool,
    matches: Vec<Pair>,
}

#[derive(Serialize)]
struct Pair {
    view: String,
    provider: String,
    component: String,
    hook: String,
    sides: [Side; 2],
}

#[derive(Serialize)]
struct Side {
    view_sha256: String,
    provider_sha256: String,
    frame: Span,
    fieldset: bool,
    handlers: [Span; 2],
    hook_call: Span,
    argument: Span,
    alias: Option<Alias>,
    fragments: [String; 5],
}

#[derive(Serialize)]
struct Alias {
    erased: Span,
    declaration: u32,
    resolved: u32,
}

fn global(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<()> {
    let Expression::Identifier(id) = expr else {
        return None;
    };
    (id.name == "undefined"
        && sem
            .scoping()
            .get_reference(id.reference_id.get()?)
            .symbol_id()
            .is_none())
    .then_some(())
}

fn first_statement<'a>(p: &'a Program<'a>) -> Option<&'a Statement<'a>> {
    p.body
        .iter()
        .find(|s| !matches!(s, Statement::ImportDeclaration(_)))
}

fn alias(p: &Program<'_>, sem: &Semantic<'_>, text: &str, arg: &Expression<'_>) -> Option<Alias> {
    let stmt = first_statement(p)?;
    let decl = constant(stmt)?;
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    global(sem, decl.init.as_ref()?)?;
    let scope = sem.scoping();
    let declaration = stable(scope, id)?;
    let resolved = read(scope, arg)?;
    let name = id.name.as_str();
    if name.len() > 128
        || declaration != resolved
        || scope.get_resolved_references(id.symbol_id.get()?).count() != 1
        || arg.span().source_text(text) != name
        || stmt.span().source_text(text) != format!("const {name} = undefined;")
    {
        return None;
    }
    let mut erased = range(stmt.span());
    if text.as_bytes().get(erased[1] as usize) == Some(&b'\n') {
        erased[1] += 1;
    }
    Some(Alias {
        erased,
        declaration,
        resolved,
    })
}

fn provider(text: &str, hook: &str) -> Option<(Span, Option<Alias>, u32)> {
    inspect(text, |p, sem| {
        if !exported(p).any(|f| f.id.as_ref().is_some_and(|id| id.name == hook))
            || p.body.iter().any(|s| {
                !matches!(
                    s,
                    Statement::ImportDeclaration(_)
                        | Statement::VariableDeclaration(_)
                        | Statement::FunctionDeclaration(_)
                        | Statement::ExportDeclaration(_)
                )
            })
        {
            return None;
        }
        let mut found = None;
        for node in sem.nodes().iter() {
            let AstKind::CallExpression(c) = node.kind() else {
                continue;
            };
            if imported(sem, &c.callee) != Some(("react", "useOptimistic")) {
                continue;
            }
            let [a] = c.arguments.as_slice() else {
                return None;
            };
            if found.is_some() || c.optional {
                return None;
            }
            let arg = a.as_expression()?;
            let binding =
                if global(sem, arg).is_some() && arg.span().source_text(text) == "undefined" {
                    None
                } else {
                    Some(alias(p, sem, text, arg)?)
                };
            found = Some((range(arg.span()), binding, first_statement(p)?.span().start));
        }
        found
    })
    .ok()?
}

fn button(s: &Semantic<'_>, expr: &Expression<'_>) -> Option<Span> {
    let (tag, props) = element(s, expr)?;
    if !matches!(tag,Expression::StringLiteral(t) if t.value.as_str()==Some("button"))
        || !matches!(props.get("type")?,Expression::StringLiteral(t) if t.value.as_str()==Some("button"))
        || !props.contains_key("aria-pressed")
    {
        return None;
    }
    let Expression::FunctionExpression(f) = props.get("onClick")? else {
        return None;
    };
    (!f.generator && !f.r#async).then(|| range(f.span))
}

fn handlers(sem: &Semantic<'_>, expr: &Expression<'_>) -> Option<[Span; 2]> {
    let Expression::ArrayExpression(list) = expr else {
        return None;
    };
    let [first, mapped_child] = list.elements.as_slice() else {
        return None;
    };
    let Expression::CallExpression(call) = mapped_child.as_expression()? else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return None;
    };
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let Expression::FunctionExpression(f) = arg.as_expression()? else {
        return None;
    };
    if call.optional || member.optional || member.property.name != "map" || f.generator || f.r#async
    {
        return None;
    }
    let (Statement::ReturnStatement(ret), prefix) = f.body.as_ref()?.statements.split_last()?
    else {
        return None;
    };
    if !prefix.iter().all(|stmt| constant(stmt).is_some()) {
        return None;
    }
    Some([
        button(sem, first.as_expression()?)?,
        button(sem, ret.argument.as_ref()?)?,
    ])
}

struct View {
    component: String,
    spec: String,
    hook: String,
    hook_call: Span,
    frame: Span,
    fieldset: bool,
    handlers: [Span; 2],
}

fn frame(text: &str, sem: &Semantic<'_>, f: &Function<'_>) -> Option<View> {
    let (Statement::ReturnStatement(r), prefix) = f.body.as_ref()?.statements.split_last()? else {
        return None;
    };
    if f.r#async
        || !prefix
            .iter()
            .all(|st| constant(st).is_some() || matches!(st, Statement::FunctionDeclaration(_)))
    {
        return None;
    }
    let Expression::CallExpression(hook_call) = constant(prefix.first()?)?.init.as_ref()? else {
        return None;
    };
    let (spec, hook) = imported(sem, &hook_call.callee)?;
    if !spec.starts_with('.')
        || hook.len() > 128
        || hook_call.optional
        || !hook_call.arguments.is_empty()
    {
        return None;
    }
    let root = r.argument.as_ref()?.without_parentheses();
    let Expression::CallExpression(call) = root else {
        return None;
    };
    let (tag, obj) = constructor(sem, root)?;
    let (_, props) = element(sem, root)?;
    let Expression::StringLiteral(literal) = tag else {
        return None;
    };
    let fieldset = match literal.value.as_str()? {
        "fieldset" if !props.contains_key("role") => true,
        "div" if matches!(props.get("role")?,Expression::StringLiteral(role) if role.value.as_str()==Some("group")) => {
            false
        }
        _ => return None,
    };
    let frame = [
        literal.span.start,
        obj.properties.get(usize::from(!fieldset))?.span().start,
    ];
    let token = if fieldset {
        r#""fieldset", { "#
    } else {
        r#""div", { role: "group", "#
    };
    let component = f.id.as_ref()?.name.as_str();
    if call.arguments.len() != 2
        || component.len() > 128
        || text.get(frame[0] as usize..frame[1] as usize)? != token
    {
        return None;
    }
    Some(View {
        component: component.to_owned(),
        hook: hook.to_owned(),
        spec: spec.to_owned(),
        hook_call: range(hook_call.span),
        frame,
        fieldset,
        handlers: handlers(sem, props.get("children")?)?,
    })
}

fn view(text: &str) -> Option<View> {
    inspect(text, |p, s| {
        let mut funcs = exported(p);
        let f = funcs.next()?;
        if funcs.next().is_some() {
            return None;
        }
        frame(text, s, f)
    })
    .ok()?
}

fn split<'a>(view: &'a str, source: &'a str, info: &View) -> Option<(Side, [&'a str; 5])> {
    let (argument, alias, start) = provider(source, &info.hook)?;
    let after = alias.as_ref().map_or(start, |a| a.erased[1]);
    let chunks = [
        view.get(..info.frame[0] as usize)?,
        view.get(info.frame[1] as usize..)?,
        source.get(..start as usize)?,
        source.get(after as usize..argument[0] as usize)?,
        source.get(argument[1] as usize..)?,
    ];
    let side = Side {
        view_sha256: sha256(view.as_bytes()),
        provider_sha256: sha256(source.as_bytes()),
        frame: info.frame,
        fieldset: info.fieldset,
        handlers: info.handlers,
        hook_call: info.hook_call,
        argument,
        alias,
        fragments: chunks.map(|c| sha256(c.as_bytes())),
    };
    Some((side, chunks))
}

fn pair(files: [&Files<'_>; 2], path: &str, texts: [&str; 2]) -> Option<Pair> {
    let a = view(texts[0])?;
    let b = view(texts[1])?;
    if a.component != b.component
        || a.hook != b.hook
        || a.spec != b.spec
        || a.fieldset == b.fieldset
    {
        return None;
    }
    let [left, right] =
        files.map(|fs| project::resolve(fs, &BTreeMap::new(), path, &a.spec, false).ok());
    let provider = left?;
    if provider != right? || provider == path {
        return None;
    }
    let (before, original) = split(texts[0], files[0].get(&provider)?.text?, &a)?;
    let (after, replacement) = split(texts[1], files[1].get(&provider)?.text?, &b)?;
    if original != replacement || before.alias.is_some() == after.alias.is_some() {
        return None;
    }
    Some(Pair {
        view: path.to_owned(),
        provider,
        component: a.component,
        hook: a.hook,
        sides: [before, after],
    })
}

#[must_use]
pub fn interaction_checks(files: [&Files<'_>; 2]) -> Option<InteractionChecks> {
    let mut out = InteractionChecks {
        candidates: 0,
        truncated: false,
        matches: vec![],
    };
    for (path, file) in files[0] {
        let (Some(a), Some(b)) = (file.text, files[1].get(path).and_then(|f| f.text)) else {
            continue;
        };
        if a == b
            || !matches!(path.rsplit_once('.'), Some((_, "js" | "mjs")))
            || ![a, b]
                .iter()
                .all(|t| t.contains("onClick") && t.contains("aria-pressed"))
            || !(a.contains("\"fieldset\"") || b.contains("\"fieldset\""))
        {
            continue;
        }
        if out.candidates >= 64 || out.matches.len() >= 8 {
            out.truncated = true;
            break;
        }
        out.candidates += 1;
        if let Some(link) = pair(files, path, [a, b]) {
            out.matches.push(link);
        }
    }
    (out.truncated || !out.matches.is_empty()).then_some(out)
}
