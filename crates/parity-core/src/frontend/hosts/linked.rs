use super::server::{Records, StaticRender, key};
use super::suspension::{RenderModule, entries};
use crate::frontend::emitted_jsx::{exported, inspect, name, read, stable};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Statement},
};
use oxc_semantic::Semantic;
use std::collections::{BTreeMap, BTreeSet};
fn eligible(sem: &Semantic<'_>) -> bool {
    !sem.nodes().iter().any(|node| match node.kind() {
        AstKind::ImportExpression(_) | AstKind::ImportMeta(_) => true,
        AstKind::IdentifierReference(id) => matches!(
            id.name.as_str(),
            "Date"
                | "performance"
                | "crypto"
                | "globalThis"
                | "WeakRef"
                | "FinalizationRegistry"
                | "Function"
                | "eval"
        ),
        AstKind::StaticMemberExpression(m) => matches!(
            m.property.name.as_str(),
            "random" | "stack" | "constructor" | "toString"
        ),
        _ => false,
    })
}

#[must_use]
pub fn render_requests(text: &str) -> Option<BTreeSet<String>> {
    let module = render_module(text)?;
    module.entries.is_empty().then_some(module.requests)
}

#[must_use]
pub fn render_module(text: &str) -> Option<RenderModule> {
    inspect(text, |program, sem| {
        if !eligible(sem) {
            return None;
        }
        let mut requests = BTreeSet::new();
        for stmt in &program.body {
            let literal = match stmt {
                Statement::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                    &d.source
                }
                Statement::ExportFromDeclaration(d) if d.with_clause.is_none() => &d.source,
                Statement::ExportAllDeclaration(d) if d.with_clause.is_none() => &d.source,
                Statement::ImportDeclaration(_)
                | Statement::ExportFromDeclaration(_)
                | Statement::ExportAllDeclaration(_) => return None,
                _ => continue,
            };
            requests.insert(literal.value.as_str()?.to_owned());
            if requests.len() > 32 {
                return None;
            }
        }
        Some(RenderModule {
            requests,
            entries: entries(sem)?,
        })
    })
    .ok()
    .flatten()
}

fn reads(text: &str, export: &str) -> Option<Records> {
    inspect(text, |program, sem| {
        let f = exported(program).find(|f| f.id.as_ref().is_some_and(|id| id.name == export))?;
        let mut slots = BTreeMap::new();
        if let [p] = f.params.items.as_slice()
            && let BindingPattern::ObjectPattern(pattern) = &p.pattern
        {
            for field in &pattern.properties {
                if let BindingPattern::BindingIdentifier(id) = &field.value
                    && let Some(k) = name(&field.key).and_then(key)
                    && let Some(binding) = stable(sem.scoping(), id)
                {
                    slots.insert(binding, k);
                }
            }
        }
        let mut records = Records::new();
        for node in sem.nodes().iter() {
            if let AstKind::ComputedMemberExpression(m) = node.kind()
                && let Some(k) = read(sem.scoping(), &m.object).and_then(|s| slots.get(&s))
            {
                records.entry((*k).to_owned()).or_default();
            }
            if let AstKind::StaticMemberExpression(m) = node.kind()
                && let Some(k) = read(sem.scoping(), &m.object).and_then(|s| slots.get(&s))
                && let Some(field) = key(m.property.name.as_str())
            {
                records
                    .entry((*k).to_owned())
                    .or_default()
                    .insert(field.to_owned());
            }
        }
        Some(records)
    })
    .ok()
    .flatten()
}

#[must_use]
pub fn linked_renders(sources: [&str; 2]) -> Vec<StaticRender> {
    let mut seen = BTreeSet::new();
    super::host_changes(sources)
        .unwrap_or_default()
        .into_iter()
        .filter(|row| seen.insert(row.export.clone()))
        .take(8)
        .filter_map(|row| {
            key(&row.export)?;
            let mut records = reads(sources[0], &row.export)?;
            for (k, v) in reads(sources[1], &row.export)? {
                records.entry(k).or_default().extend(v);
            }
            (records.len() <= 64 && records.values().all(|v| v.len() <= 32)).then_some(
                StaticRender {
                    export: row.export,
                    declarations: row.declarations,
                    records,
                },
            )
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{linked_renders, render_requests};

    #[test]
    fn linked_inputs_use_lexical_reads_in_both_roots() {
        let source = |tag: &str, key: &str| {
            format!(
                "import {{jsx as h}} from 'react/jsx-runtime';import {{f}} from './m';export function Root({{labels:x, other}}){{function g(x){{return x.shadow}}return h('{tag}',{{title:x.{key}, children:other[f()]}})}}"
            )
        };
        let rows = linked_renders([&source("div", "before"), &source("span", "after")]);
        assert_eq!(rows.len(), 1);
        assert_eq!(
            rows[0].records["labels"]
                .iter()
                .map(String::as_str)
                .collect::<Vec<_>>(),
            ["after", "before"]
        );
        assert!(rows[0].records["other"].is_empty());
    }

    #[test]
    fn linked_graph_blocks_dynamic_and_ambient_expressions() {
        for body in [
            "import('x')",
            "import.meta",
            "await f()",
            "globalThis.x",
            "Date.now()",
            "Math.random()",
            "eval('x')",
            "err.stack",
            "crypto.randomUUID()",
            "f.constructor",
            "performance.now()",
            "new WeakRef(x)",
        ] {
            assert!(render_requests(body).is_none(), "{body}");
        }
        let keys =
            render_requests("import 'a';export * from './dep';export {x} from './m';import 'a'")
                .unwrap();
        assert!(keys.iter().map(String::as_str).eq(["./dep", "./m", "a"]));
    }
}
