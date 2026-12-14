mod package;
use super::{Plan, parse_bounded};
use crate::{frontend::modules::application::resolve, sha256};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Declaration, Program, Statement, VariableDeclarationKind},
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, SourceType};
pub use package::{
    PackageComparison, PackageEntry, PackageInitialization, compare_package,
    package_initialization, package_target,
};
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
struct Node<'a> {
    path: String,
    emitted_sha256: String,
    body_start: usize,
    body_sha256: String,
    #[serde(skip)]
    body: &'a str,
    inert: bool,
    record: Record,
    postorder: Vec<usize>,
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
    graph: &[Node<'_>],
    colors: &mut [u8],
    order: &mut Vec<usize>,
) -> Result<(), String> {
    match colors[index] {
        1 => return Err(format!("cycle at {}", graph[index].path)),
        2 => return Ok(()),
        _ => (),
    }
    colors[index] = 1;
    for &child in &graph[index].record.requests {
        visit(child, graph, colors, order)?;
    }
    order.push(index);
    colors[index] = 2;
    Ok(())
}

fn target(graph: &[Node<'_>], module: usize, name: Option<&str>) -> Result<Target, String> {
    if let Some(name) = name {
        graph[module]
            .record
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

fn link(graph: &mut [Node<'_>], index: usize, parsed: &Parsed) -> Result<(), String> {
    let requests = &graph[index].record.requests;
    let mut exports = Bindings::new();
    let mut imports = Bindings::new();
    let mut unused = Bindings::new();
    for entry in &parsed.plan.indirect {
        let origin = target(graph, requests[entry.request], Some(&entry.imported))?;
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
        let origin = target(graph, requests[entry.request], entry.imported.as_deref())?;
        if parsed.reads.contains(&entry.local) {
            imports.insert(entry.local.clone(), origin);
        } else {
            unused.insert(entry.local.clone(), origin);
        }
    }
    let record = &mut graph[index].record;
    record.exports = exports;
    record.imports = imports;
    record.unused = unused;
    Ok(())
}

fn schedule(graph: &mut [Node<'_>], parsed: &[Parsed]) -> Result<(), String> {
    let mut linked = vec![false; graph.len()];
    for root in 0..graph.len() {
        let mut order = Vec::new();
        visit(root, graph, &mut vec![0; graph.len()], &mut order)?;
        for &index in &order {
            if !linked[index] {
                link(graph, index, &parsed[index])?;
                linked[index] = true;
            }
        }
        graph[root].postorder = order;
    }
    Ok(())
}

fn analyze<'a>(
    files: &BTreeMap<String, &'a str>,
    remaining: &mut usize,
) -> Result<Vec<Node<'a>>, String> {
    if files.is_empty() || files.len() > 256 {
        return Err("expected 1 to 256 paired modules".into());
    }
    let ids: BTreeMap<_, _> = files
        .keys()
        .enumerate()
        .map(|(i, p)| (p.as_str(), i))
        .collect();
    let mut graph = Vec::with_capacity(files.len());
    let mut parsed = Vec::with_capacity(files.len());
    for (path, &source) in files {
        let p = parse_bounded(
            [source],
            SourceType::mjs(),
            false,
            8192,
            true,
            |[(program, semantic)]| parse(source, program, semantic),
        )
        .map_err(|e| format!("{path}: {e}"))?;
        let count =
            p.direct.len() + p.plan.indirect.len() + p.plan.requests.len() + p.plan.imports.len();
        *remaining = remaining
            .checked_sub(count)
            .ok_or("exceeded 4096 total graph entries")?;
        let mut record = Record::default();
        for request in &p.plan.requests {
            let dep = resolve(path, request)?;
            record.requests.push(
                *ids.get(dep.as_str())
                    .ok_or_else(|| format!("{path}: missing module {dep}"))?,
            );
        }
        let body = &source[p.start..];
        graph.push(Node {
            path: path.clone(),
            emitted_sha256: sha256(source.as_bytes()),
            body_start: p.start,
            body_sha256: sha256(body.as_bytes()),
            body,
            inert: p.inert,
            record,
            postorder: vec![],
        });
        parsed.push(p);
    }
    schedule(&mut graph, &parsed)?;
    Ok(graph)
}

fn evaluation(graph: &[Node<'_>], index: usize) -> Vec<usize> {
    graph[index]
        .postorder
        .iter()
        .copied()
        .filter(|&i| !graph[i].inert)
        .collect()
}

#[doc = "# Errors\nRejects unresolved, cyclic, asynchronous or excessive graphs, changed bodies, bindings or schedules."]
pub fn initialization(files: &BTreeMap<String, [&str; 2]>) -> Result<Initialization, String> {
    let mut remaining = 4096;
    let [left, right] = [0, 1].map(|side| {
        let sources = files
            .iter()
            .map(|(path, pair)| (path.clone(), pair[side]))
            .collect();
        analyze(&sources, &mut remaining)
    });
    let (left, right) = (left?, right?);
    let mut schedules = Vec::with_capacity(files.len());
    for (i, (a, b)) in left.iter().zip(&right).enumerate() {
        let path = &a.path;
        if a.body != b.body || a.inert != b.inert {
            return Err(format!("{path}: executable body changed"));
        }
        if a.record.imports != b.record.imports || a.record.exports != b.record.exports {
            return Err(format!("{path}: live binding target changed"));
        }
        let order = evaluation(&left, i);
        if order != evaluation(&right, i) {
            return Err(format!("{path}: evaluation order or reachability changed"));
        }
        schedules.push(order);
    }
    let modules = left
        .into_iter()
        .zip(right)
        .zip(schedules)
        .map(|((a, b), evaluation)| Module {
            path: a.path,
            emitted_sha256: [a.emitted_sha256, b.emitted_sha256],
            body_start: [a.body_start, b.body_start],
            body_sha256: a.body_sha256,
            inert: a.inert,
            records: [a.record, b.record],
            postorder: [a.postorder, b.postorder],
            evaluation,
        })
        .collect();
    Ok(Initialization { modules })
}
