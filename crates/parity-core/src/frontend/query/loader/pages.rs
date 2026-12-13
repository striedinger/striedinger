use super::{
    Files, Loader, QueryLoaders, QueryProjections, Span, constant, element, imported, inspect,
    module, modules, name, query_analysis, range, read, sha256, sources, stable, target,
};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, Declaration, ExportDefaultDeclarationKind, Expression, Function,
        ImportDeclarationSpecifier, Program, Statement,
    },
};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::BTreeMap;

pub struct QueryChain {
    pub projections: QueryProjections,
    pub loaders: Option<QueryLoaders>,
    pub pages: Option<QueryPages>,
}

#[derive(Serialize)]
pub struct QueryPages {
    candidates: usize,
    truncated: bool,
    matches: Vec<Page>,
}

#[derive(Serialize)]
struct Page {
    path: String,
    emitted_sha256: String,
    declaration: Span,
    query_prop: String,
    parameter: Span,
    loader: String,
    loader_binding: u32,
    suspense_binding: u32,
    suspense_path: Vec<usize>,
    dependencies: Vec<Dependency>,
    tree: Node,
}

#[derive(Serialize)]
struct Dependency {
    path: String,
    emitted_sha256: [String; 2],
    bindings: BTreeMap<String, u32>,
    opaque_tag: bool,
}

#[derive(Serialize)]
struct Node {
    site: Span,
    tag: u32,
    props: BTreeMap<String, Option<u32>>,
    children: Vec<Node>,
}

fn tree(
    sem: &Semantic<'_>,
    expr: &Expression<'_>,
    depth: usize,
    count: &mut usize,
) -> Option<Node> {
    if depth > 8 || *count >= 32 {
        return None;
    }
    *count += 1;
    let Expression::CallExpression(call) = expr.without_parentheses() else {
        return None;
    };
    let (tag, fields) = element(sem, expr)?;
    if call.arguments.len() != 2 || fields.len() > 32 {
        return None;
    }
    imported(sem, tag)?;
    let mut props = BTreeMap::new();
    let mut children = vec![];
    for (k, e) in fields {
        match k {
            "key" | "ref" | "__self" | "__source" => return None,
            "children" => {
                if let Expression::ArrayExpression(list) = e.without_parentheses() {
                    for child in &list.elements {
                        children.push(tree(sem, child.as_expression()?, depth + 1, count)?);
                    }
                } else {
                    children.push(tree(sem, e, depth + 1, count)?);
                }
            }
            _ => {
                props.insert(k.to_owned(), read(sem.scoping(), e));
            }
        }
    }
    Some(Node {
        site: range(call.span),
        tag: read(sem.scoping(), tag)?,
        props,
        children,
    })
}

impl Node {
    fn tags(&self, binding: u32) -> usize {
        usize::from(self.tag == binding)
            + self.children.iter().map(|c| c.tags(binding)).sum::<usize>()
    }

    fn locate(&self, page: &Page, path: &mut Vec<usize>) -> bool {
        if self.tag == page.suspense_binding
            && let [child] = self.children.as_slice()
            && child.tag == page.loader_binding
            && child.props.get(&page.query_prop) == Some(&Some(page.parameter[0]))
        {
            return true;
        }
        for (index, child) in self.children.iter().enumerate() {
            path.push(index);
            if child.locate(page, path) {
                return true;
            }
            path.pop();
        }
        false
    }
}

fn page_function<'a>(program: &'a Program<'a>) -> Option<&'a Function<'a>> {
    let mut page = None;
    for s in &program.body {
        match s {
            Statement::ImportDeclaration(_) => (),
            Statement::ExportDeclaration(d)
                if matches!(d.declaration, Declaration::FunctionDeclaration(_)) => {}
            Statement::ExportDefaultDeclaration(d) if page.is_none() => {
                let ExportDefaultDeclarationKind::FunctionDeclaration(f) = &d.declaration else {
                    return None;
                };
                page = Some(f.as_ref());
            }
            _ => return None,
        }
    }
    page.filter(|f| f.r#async && !f.generator)
}

fn input(f: &Function<'_>, sem: &Semantic<'_>) -> Option<(String, Span)> {
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::ObjectPattern(obj) = &p.pattern else {
        return None;
    };
    let [prop] = obj.properties.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &prop.value else {
        return None;
    };
    let scope = sem.scoping();
    stable(scope, id)?;
    if obj.rest.is_some()
        || p.initializer.is_some()
        || f.params.rest.is_some()
        || scope.get_resolved_references(id.symbol_id.get()?).count() != 1
    {
        return None;
    }
    Some((name(&prop.key)?.to_owned(), range(id.span)))
}

struct Imports<'a> {
    loader: &'a Loader,
    loader_binding: u32,
    suspense_binding: u32,
    dependencies: Vec<Dependency>,
}

fn imports<'a>(
    files: [&Files<'_>; 2],
    path: &str,
    program: &Program<'_>,
    sem: &Semantic<'_>,
    tree: &Node,
    loaders: &'a [Loader],
) -> Option<Imports<'a>> {
    let scope = sem.scoping();
    let mut dependencies = vec![];
    let mut selected = None;
    let mut suspense = None;
    let mut count = 0;
    for stmt in &program.body {
        let Statement::ImportDeclaration(d) = stmt else {
            continue;
        };
        let spec = d.source.value.as_str()?;
        let specs = d.specifiers.as_ref()?;
        if d.phase.is_some() || d.with_clause.is_some() || specs.is_empty() {
            return None;
        }
        let mut bindings = BTreeMap::new();
        let mut tags_only = true;
        for entry in specs {
            count += 1;
            let ImportDeclarationSpecifier::ImportSpecifier(s) = entry else {
                return None;
            };
            let key = modules::identifier(&s.imported).ok()?;
            let slot = stable(scope, &s.local)?;
            if count > 32 || bindings.insert(key.to_owned(), slot).is_some() {
                return None;
            }
            let uses = scope
                .get_resolved_references(s.local.symbol_id.get()?)
                .count();
            tags_only &= uses > 0 && uses == tree.tags(slot);
        }
        if spec == "react/jsx-runtime" {
            if !bindings
                .keys()
                .all(|k| matches!(k.as_str(), "jsx" | "jsxs"))
            {
                return None;
            }
            continue;
        }
        if spec == "react" {
            if bindings.len() != 1 || suspense.replace(*bindings.get("Suspense")?).is_some() {
                return None;
            }
            continue;
        }
        let dep = target(files, path, spec)?;
        if dep == path || dependencies.iter().any(|d: &Dependency| d.path == dep) {
            return None;
        }
        let texts = sources(files, &dep)?;
        let opaque_tag = texts[0] != texts[1];
        if opaque_tag && !tags_only {
            return None;
        }
        if let Some(loader) = loaders.iter().find(|l| l.path == dep) {
            let slot = *bindings.get(&loader.export)?;
            if !tags_only
                || tree.tags(slot) != 1
                || bindings.len() != 1
                || selected.replace((loader, slot)).is_some()
            {
                return None;
            }
        }
        dependencies.push(Dependency {
            path: dep,
            emitted_sha256: texts.map(|t| sha256(t.as_bytes())),
            bindings,
            opaque_tag,
        });
    }
    let (loader, loader_binding) = selected?;
    Some(Imports {
        loader,
        loader_binding,
        suspense_binding: suspense?,
        dependencies,
    })
}

fn page(files: [&Files<'_>; 2], path: &str, text: &str, loaders: &[Loader]) -> Option<Page> {
    inspect(text, |program, sem| {
        if sem.nodes().iter().any(|n| {
            matches!(
                n.kind(),
                AstKind::ImportExpression(_) | AstKind::ThisExpression(_)
            ) || matches!(n.kind(),AstKind::IdentifierReference(id) if id.name=="arguments")
        }) {
            return None;
        }
        let f = page_function(program)?;
        let (query_prop, parameter) = input(f, sem)?;
        let (last, prefix) = f.body.as_ref()?.statements.split_last()?;
        if !prefix.iter().all(|s| constant(s).is_some()) {
            return None;
        }
        let Statement::ReturnStatement(ret) = last else {
            return None;
        };
        let tree = tree(sem, ret.argument.as_ref()?, 0, &mut 0)?;
        let linked = imports(files, path, program, sem, &tree, loaders)?;
        if linked.loader.query_prop != query_prop {
            return None;
        }
        let mut page = Page {
            path: path.to_owned(),
            emitted_sha256: sha256(text.as_bytes()),
            declaration: range(f.span),
            query_prop,
            parameter,
            loader: linked.loader.path.clone(),
            loader_binding: linked.loader_binding,
            suspense_binding: linked.suspense_binding,
            dependencies: linked.dependencies,
            suspense_path: vec![],
            tree,
        };
        let mut route = vec![];
        if !page.tree.locate(&page, &mut route) {
            return None;
        }
        page.suspense_path = route;
        Some(page)
    })
    .ok()?
}

fn scan(files: [&Files<'_>; 2], loaders: &[Loader]) -> Option<QueryPages> {
    if loaders.is_empty() {
        return None;
    }
    let mut pages = QueryPages {
        candidates: 0,
        matches: vec![],
        truncated: false,
    };
    for path in files[0].keys().filter(|p| module(p)) {
        let Some([a, b]) = sources(files, path) else {
            continue;
        };
        if a != b || !a.contains("Suspense") || !loaders.iter().any(|l| a.contains(&l.export)) {
            continue;
        }
        if pages.candidates >= 64 || pages.matches.len() >= 8 {
            pages.truncated = true;
            break;
        }
        pages.candidates += 1;
        if let Some(p) = page(files, path, a, loaders) {
            pages.matches.push(p);
        }
    }
    (pages.truncated || !pages.matches.is_empty()).then_some(pages)
}

#[must_use]
pub fn query_chain(files: [&Files<'_>; 2]) -> Option<QueryChain> {
    let (projections, loaders) = query_analysis(files)?;
    let pages = loaders.as_ref().and_then(|l| scan(files, &l.matches));
    Some(QueryChain {
        projections,
        loaders,
        pages,
    })
}
