use super::{BTreeMap, Evidence, Files, Index, discarded, imported, parse_bounded, range};
use crate::frontend::{continuations::wrapper, emitted_jsx::exported};
use oxc_ast::{
    AstKind,
    ast::{Argument, BindingPattern, CallExpression, Expression, Function, Program, Statement},
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, SourceType};
use serde::Serialize;

#[derive(Serialize, PartialEq)]
pub(super) struct Protocol {
    pub(super) name: String,
    pub(super) declaration: [u32; 2],
}

pub(super) fn provider(program: &Program<'_>) -> Option<Protocol> {
    if !program.directives.is_empty() || program.hashbang.is_some() || program.body.len() != 1 {
        return None;
    }
    let f = exported(program).next()?;
    wrapper::recognize(f, true)?;
    Some(Protocol {
        name: f.id.as_ref()?.name.to_string(),
        declaration: range(f.span),
    })
}

#[derive(Serialize)]
pub(super) struct Site {
    pub(super) caller: String,
    pub(super) helper: String,
    pub(super) call: [u32; 2],
    pub(super) original: Option<[u32; 2]>,
    handlers: usize,
    handler_alignment: &'static str,
    pub(super) direct_export: Option<String>,
    pub(super) reactions: Option<super::reactions::Pair>,
}

#[derive(Default, Serialize)]
pub(super) struct Analysis {
    pub(super) sites: Vec<Site>,
    skipped_modules: usize,
    truncated: bool,
}

pub(super) fn then<'a>(call: &'a CallExpression<'a>) -> Option<&'a Expression<'a>> {
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return None;
    };
    (!call.optional && !m.optional && m.property.name == "then").then_some(&m.object)
}

fn named(args: &[Argument<'_>]) -> Option<String> {
    let Argument::FunctionExpression(f) = args.first()? else {
        return None;
    };
    Some(f.id.as_ref()?.name.to_string())
}

fn direct<'a>(
    program: &'a Program<'a>,
    arity: usize,
) -> Option<(&'a Function<'a>, &'a CallExpression<'a>)> {
    if !program.directives.is_empty() || program.hashbang.is_some() {
        return None;
    }
    let f = exported(program).next()?;
    let body = f.body.as_ref()?;
    if f.r#async
        || f.generator
        || f.params.rest.is_some()
        || f.params.items.len() != arity
        || !body.directives.is_empty()
    {
        return None;
    }
    let [Statement::ReturnStatement(r)] = body.statements.as_slice() else {
        return None;
    };
    let Expression::CallExpression(call) = r.argument.as_ref()? else {
        return None;
    };
    Some((f, call))
}

fn passthrough(
    f: &Function<'_>,
    pending: &Expression<'_>,
    handlers: &[Argument<'_>],
) -> Option<()> {
    for (i, p) in f.params.items.iter().enumerate() {
        let BindingPattern::BindingIdentifier(id) = &p.pattern else {
            return None;
        };
        let value = if i == 0 {
            pending
        } else {
            handlers.get(i - 1)?.as_expression()?
        };
        if p.initializer.is_some() || !matches!(value,Expression::Identifier(x) if x.name==id.name)
        {
            return None;
        }
    }
    Some(())
}

fn entry(programs: [&Program<'_>; 2], call: &CallExpression<'_>) -> Option<(String, [u32; 2])> {
    let [a, b] = programs;
    if a.body.len() != 1
        || b.body.len() != 2
        || !b
            .body
            .iter()
            .any(|s| matches!(s, Statement::ImportDeclaration(_)))
    {
        return None;
    }
    let n = call.arguments.len();
    let (left, original) = direct(a, n)?;
    let (right, changed) = direct(b, n)?;
    let name = left.id.as_ref()?.name.as_str();
    if changed.span != call.span
        || right.id.as_ref()?.name != name
        || original.arguments.len() + 1 != n
    {
        return None;
    }
    passthrough(left, then(original)?, &original.arguments)?;
    passthrough(
        right,
        call.arguments.first()?.as_expression()?,
        &call.arguments[1..],
    )?;
    Some((name.to_owned(), range(original.span)))
}

pub(super) fn handler_alignment(
    old: &[Argument<'_>],
    new: &[Argument<'_>],
    scopes: [&Semantic<'_>; 2],
) -> &'static str {
    use crate::frontend::continuations::{CallbackCheck, completion};
    if old.len() != new.len() {
        return "unresolved";
    }
    let mut result = "identical_syntax";
    for (a, b) in old.iter().zip(new) {
        let (Argument::FunctionExpression(x), Argument::FunctionExpression(y)) = (a, b) else {
            return "unresolved";
        };
        if x.r#async || y.r#async || x.generator || y.generator {
            return "unresolved";
        }
        match completion::check(
            x,
            y,
            scopes.map(Semantic::source_text),
            scopes.map(Semantic::scoping),
        ) {
            CallbackCheck::ProvenEquivalent {
                method: "identical",
                ..
            } => (),
            CallbackCheck::ProvenEquivalent { .. } => result = "common_prefix_if_global_undefined",
            CallbackCheck::Unsupported { .. } => return "unresolved",
        }
    }
    result
}

fn pair<'a>(
    path: &str,
    graphs: &[Index; 2],
    targets: &BTreeMap<&str, (&str, &str)>,
    [(a, before), (b, after)]: [(&'a Program<'a>, &'a Semantic<'a>); 2],
) -> Vec<Site> {
    let mut old = BTreeMap::new();
    for node in before.nodes().iter() {
        if let AstKind::CallExpression(c) = node.kind()
            && let Some(pending) = then(c)
            && let Some(name) = named(&c.arguments)
        {
            old.entry(name).or_insert_with(Vec::new).push((c, pending));
        }
    }
    let mut sites = Vec::new();
    for node in after.nodes().iter() {
        let AstKind::CallExpression(c) = node.kind() else {
            continue;
        };
        let Some((from, name)) = imported(after, &c.callee) else {
            continue;
        };
        let Some(&(helper, export)) = targets.get(from) else {
            continue;
        };
        if export != name
            || c.optional
            || !(2..=3).contains(&c.arguments.len())
            || c.arguments.iter().any(|a| a.as_expression().is_none())
        {
            continue;
        }
        let args = &c.arguments[1..];
        let mut alignment = "unresolved";
        let mut original = None;
        let mut reactions = None;
        let direct_export = if let Some((name, span)) = entry([a, b], c) {
            original = Some(span);
            Some(name)
        } else {
            if let Some(name) = named(args)
                && let Some(group) = old.get(&name)
                && let Some(input) = c.arguments[0].as_expression()
                && let Some(prior) = {
                    let mut matches = group
                        .iter()
                        .filter(|(_, pending)| pending.content_eq(input));
                    matches
                        .next()
                        .map(|(call, _)| *call)
                        .filter(|_| matches.next().is_none())
                }
            {
                original = Some(range(prior.span));
                reactions = Some(super::reactions::pair(
                    path,
                    graphs,
                    [before, after],
                    [prior, c],
                    [then(prior).expect("paired chain"), input],
                ));
                alignment = handler_alignment(&prior.arguments, args, [before, after]);
            }
            None
        };
        sites.push(Site {
            caller: path.to_owned(),
            helper: helper.to_owned(),
            call: range(c.span),
            original,
            handlers: args.len(),
            handler_alignment: alignment,
            direct_export,
            reactions,
        });
    }
    let mut counts = BTreeMap::new();
    for span in sites.iter().filter_map(|site| site.original) {
        *counts.entry(span).or_insert(0) += 1;
    }
    for site in &mut sites {
        if site.original.is_some_and(|span| counts[&span] != 1) {
            site.original = None;
            site.reactions = None;
            site.handler_alignment = "unresolved";
        }
    }
    sites
}

pub(super) fn analyze(
    files: [&Files<'_>; 2],
    trees: &[Index; 2],
    intrinsic_promises: bool,
    modules: &mut BTreeMap<String, Evidence>,
) -> Analysis {
    let mut out = Analysis::default();
    let mut budget = 512;
    for (path, module) in &trees[1] {
        let Some(left) = trees[0].get(path) else {
            continue;
        };
        if left.sha256 == module.sha256 {
            continue;
        }
        let targets = module
            .requests
            .iter()
            .filter_map(|r| {
                if r.kind != "import" {
                    return None;
                }
                let target = r.target.as_deref()?;
                let protocol = trees[1][target].protocol.as_ref()?;
                Some((r.specifier.as_str(), (target, protocol.name.as_str())))
            })
            .collect::<BTreeMap<_, _>>();
        if targets.is_empty() {
            continue;
        }
        if budget == 0 || out.sites.len() >= 4096 {
            out.truncated = true;
            break;
        }
        budget -= 1;
        let sources = files.map(|t| t[path].text.expect("indexed"));
        match parse_bounded(sources, SourceType::mjs(), true, 8192, true, |parsed| {
            let sites = pair(path, trees, &targets, parsed);
            let plan =
                if intrinsic_promises && !sites.is_empty() && sites.len() <= 4096 - out.sites.len()
                {
                    discarded::check(path, trees, parsed, &sites)
                } else {
                    None
                };
            Ok((sites, plan))
        }) {
            Ok((mut sites, plan)) => {
                if let Some(plan) = plan {
                    modules.insert(path.clone(), Evidence::DiscardedReactions { plan });
                }
                if sites.len() > 4096 - out.sites.len() {
                    out.truncated = true;
                    sites.truncate(4096 - out.sites.len());
                }
                out.sites.extend(sites);
            }
            Err(_) => out.skipped_modules += 1,
        }
    }
    out
}
