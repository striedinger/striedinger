use super::{Plan, parse_bounded};
use crate::{frontend::modules::application::resolve, sha256};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Declaration, Program, Statement, VariableDeclarationKind},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, SourceType};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Serialize, PartialEq, Eq, Clone)]
struct Target {
    module: usize,
    binding: Option<String>,
}

type Bindings = BTreeMap<String, Target>;

#[derive(Serialize, Default)]
struct Record {
    requests: Vec<usize>,
    imports: Bindings,
    unused: Bindings,
    exports: Bindings,
}

#[derive(Serialize)]
struct Module {
    path: String,
    emitted_sha256: [String; 2],
    body_start: [usize; 2],
    body_sha256: String,
    inert: bool,
    records: [Record; 2],
    postorder: [Vec<usize>; 2],
    evaluation: Vec<usize>,
}

#[derive(Serialize)]
pub struct Initialization {
    modules: Vec<Module>,
}

struct Parsed {
    plan: Plan,
    start: usize,
    inert: bool,
    direct: Vec<String>,
    reads: BTreeSet<String>,
}

fn references(semantic: &Semantic<'_>) -> Result<BTreeSet<String>, String> {
    let mut names = BTreeSet::new();
    for node in semantic.nodes().iter() {
        let excluded = match node.kind() {
            AstKind::IdentifierReference(reference) => {
                names.insert(reference.name.to_string());
                reference.name == "eval"
            }
            AstKind::AwaitExpression(_) | AstKind::ImportExpression(_) | AstKind::ImportMeta(_) => {
                true
            }
            AstKind::ForOfStatement(loop_) => loop_.r#await,
            AstKind::VariableDeclaration(d) => d.kind == VariableDeclarationKind::AwaitUsing,
            _ => false,
        };
        if excluded {
            return Err(
                "await, dynamic import, meta properties and eval are outside the synchronous graph"
                    .into(),
            );
        }
    }
    Ok(names)
}

fn body(items: &[Statement<'_>]) -> Result<(bool, Vec<String>), String> {
    let mut direct = Vec::new();
    let mut inert = true;
    for item in items {
        match item {
            Statement::ImportDeclaration(_)
            | Statement::ExportAllDeclaration(_)
            | Statement::ExportNamedDeclaration(_)
            | Statement::ExportFromDeclaration(_)
            | Statement::ExportDefaultDeclaration(_) => {
                return Err("unsupported or interleaved module declaration".into());
            }
            Statement::ExportDeclaration(export) => match &export.declaration {
                Declaration::FunctionDeclaration(f) => {
                    direct.push(f.id.as_ref().ok_or("missing name")?.name.to_string());
                }
                Declaration::VariableDeclaration(decl) => {
                    inert = false;
                    for d in &decl.declarations {
                        let BindingPattern::BindingIdentifier(id) = &d.id else {
                            return Err("destructured export".into());
                        };
                        direct.push(id.name.to_string());
                    }
                }
                _ => return Err("unsupported exported declaration".into()),
            },
            Statement::FunctionDeclaration(_) => (),
            _ => inert = false,
        }
    }
    if direct.len() > 128 || direct.iter().any(|n| n.len() > 512) {
        return Err("direct export budget".into());
    }
    Ok((inert, direct))
}

fn parse(source: &str, program: &Program<'_>, semantic: &Semantic<'_>) -> Result<Parsed, String> {
    if !program.directives.is_empty() || program.hashbang.is_some() {
        return Err("directive or hashbang".into());
    }
    let mut plan = Plan::default();
    let mut end = 0;
    let mut count = 0;
    for item in &program.body {
        if !plan
            .declaration(item)
            .ok_or("unsupported static module entry")?
        {
            break;
        }
        end = item.span().end as usize;
        count += 1;
        if count > 128 || !source[..end].ends_with(';') {
            return Err("excessive or unterminated module prefix".into());
        }
    }
    if source[..end].contains('\\')
        || program
            .comments
            .iter()
            .any(|c| (c.span.start as usize) < end)
    {
        return Err("comments or escapes in module prefix".into());
    }
    let (inert, direct) = body(&program.body[count..])?;
    let start = source.len()
        - source[end..]
            .trim_start_matches([' ', '\t', '\n', '\r'])
            .len();
    Ok(Parsed {
        plan,
        start,
        inert,
        direct,
        reads: references(semantic)?,
    })
}

fn visit(
    index: usize,
    graph: &[Module],
    side: usize,
    colors: &mut [u8],
    order: &mut Vec<usize>,
) -> Result<(), String> {
    match colors[index] {
        1 => return Err(format!("cycle at {}", graph[index].path)),
        2 => return Ok(()),
        _ => (),
    }
    colors[index] = 1;
    for &child in &graph[index].records[side].requests {
        visit(child, graph, side, colors, order)?;
    }
    order.push(index);
    colors[index] = 2;
    Ok(())
}

fn target(
    graph: &[Module],
    side: usize,
    module: usize,
    name: Option<&str>,
) -> Result<Target, String> {
    if let Some(name) = name {
        graph[module].records[side]
            .exports
            .get(name)
            .cloned()
            .ok_or_else(|| format!("missing export {name} in {}", graph[module].path))
    } else {
        Ok(Target {
            module,
            binding: None,
        })
    }
}

fn link(graph: &mut [Module], index: usize, side: usize, parsed: &Parsed) -> Result<(), String> {
    let requests = &graph[index].records[side].requests;
    let mut exports = Bindings::new();
    let mut imports = Bindings::new();
    let mut unused = Bindings::new();
    for entry in &parsed.plan.indirect {
        let origin = target(graph, side, requests[entry.request], Some(&entry.imported))?;
        exports.insert(entry.exported.clone(), origin);
    }
    for name in &parsed.direct {
        let origin = Target {
            module: index,
            binding: Some(name.clone()),
        };
        if exports.insert(name.clone(), origin).is_some() {
            return Err("duplicate export".into());
        }
    }
    for entry in &parsed.plan.imports {
        let origin = target(
            graph,
            side,
            requests[entry.request],
            entry.imported.as_deref(),
        )?;
        if parsed.reads.contains(&entry.local) {
            imports.insert(entry.local.clone(), origin);
        } else {
            unused.insert(entry.local.clone(), origin);
        }
    }
    let record = &mut graph[index].records[side];
    record.exports = exports;
    record.imports = imports;
    record.unused = unused;
    Ok(())
}

fn schedule(graph: &mut [Module], parsed: &[[Parsed; 2]], side: usize) -> Result<(), String> {
    let mut linked = vec![false; graph.len()];
    for root in 0..graph.len() {
        let mut order = Vec::new();
        visit(root, graph, side, &mut vec![0; graph.len()], &mut order)?;
        for &index in &order {
            if !linked[index] {
                link(graph, index, side, &parsed[index][side])?;
                linked[index] = true;
            }
        }
        graph[root].postorder[side] = order;
    }
    Ok(())
}

fn check(graph: &[Module], index: usize) -> Result<Vec<usize>, String> {
    let module = &graph[index];
    let [a, b] = &module.records;
    if a.imports != b.imports || a.exports != b.exports {
        return Err(format!("{}: live binding target changed", module.path));
    }
    let [left, right] = module.postorder.each_ref().map(|order| {
        order
            .iter()
            .copied()
            .filter(|&i| !graph[i].inert)
            .collect::<Vec<_>>()
    });
    if left != right {
        return Err(format!(
            "{}: evaluation order or reachability changed",
            module.path
        ));
    }
    Ok(left)
}

#[doc = "# Errors\nRejects unresolved, cyclic, asynchronous or excessive graphs, changed bodies, bindings or schedules."]
pub fn initialization(files: &BTreeMap<String, [&str; 2]>) -> Result<Initialization, String> {
    if files.is_empty() || files.len() > 256 {
        return Err("expected 1 to 256 paired modules".into());
    }
    let ids: BTreeMap<_, _> = files
        .keys()
        .enumerate()
        .map(|(i, p)| (p.as_str(), i))
        .collect();
    let mut graph = Vec::new();
    let mut parsed = Vec::new();
    let mut remaining = 4096usize;
    for (path, &sources) in files {
        let pair = parse_bounded(
            sources,
            SourceType::mjs(),
            false,
            8192,
            true,
            |[(a, sa), (b, sb)]| Ok([parse(sources[0], a, sa)?, parse(sources[1], b, sb)?]),
        )
        .map_err(|e| format!("{path}: {e}"))?;
        let starts = pair.each_ref().map(|p| p.start);
        let body = &sources[0][starts[0]..];
        if body != &sources[1][starts[1]..]
            || pair[0].inert != pair[1].inert
            || pair[0].direct != pair[1].direct
        {
            return Err(format!("{path}: executable body changed"));
        }
        let mut records = [Record::default(), Record::default()];
        for (record, p) in records.iter_mut().zip(&pair) {
            let count = p.direct.len()
                + p.plan.indirect.len()
                + p.plan.requests.len()
                + p.plan.imports.len();
            remaining = remaining
                .checked_sub(count)
                .ok_or("exceeded 4096 total graph entries")?;
            for request in &p.plan.requests {
                let dep = resolve(path, request)?;
                record.requests.push(
                    *ids.get(dep.as_str())
                        .ok_or_else(|| format!("{path}: missing module {dep}"))?,
                );
            }
        }
        graph.push(Module {
            path: path.clone(),
            emitted_sha256: sources.map(|s| sha256(s.as_bytes())),
            body_start: starts,
            body_sha256: sha256(body.as_bytes()),
            inert: pair[0].inert,
            records,
            postorder: [vec![], vec![]],
            evaluation: vec![],
        });
        parsed.push(pair);
    }
    for side in 0..2 {
        schedule(&mut graph, &parsed, side)?;
    }
    for index in 0..graph.len() {
        graph[index].evaluation = check(&graph, index)?;
    }
    Ok(Initialization { modules: graph })
}
