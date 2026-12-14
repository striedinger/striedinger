use super::{Declaration, DefaultExport, Program, Statement, exports};
use crate::frontend::{Target, modules::Binding};
use oxc_ast::ast::Function;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct FunctionDeclaration {
    span: [u32; 2],
    name: String,
    initializers: Vec<bool>,
    rest: bool,
    asynchronous: bool,
    generator: bool,
}

#[derive(PartialEq, Serialize)]
pub struct Observation<'a> {
    name: &'a str,
    length: usize,
    kind: &'static str,
    own_prototype: bool,
}

impl FunctionDeclaration {
    pub(super) fn observation(&self) -> Observation<'_> {
        Observation {
            name: &self.name,
            length: self.initializers.iter().take_while(|&&b| !b).count(),
            kind: match (self.asynchronous, self.generator) {
                (false, false) => "ordinary",
                (true, false) => "async",
                (false, true) => "generator",
                (true, true) => "async_generator",
            },
            own_prototype: !self.asynchronous || self.generator,
        }
    }
}

fn signature(function: &Function<'_>) -> Option<FunctionDeclaration> {
    let name = function
        .id
        .as_ref()
        .map_or("default", |id| id.name.as_str());
    let params = &function.params;
    if !name.is_ascii() || name.len() > 128 || params.items.len() > 128 || function.body.is_none() {
        return None;
    }
    Some(FunctionDeclaration {
        span: [function.span.start, function.span.end],
        name: name.into(),
        initializers: params
            .items
            .iter()
            .map(|p| p.initializer.is_some())
            .collect(),
        rest: params.rest.is_some(),
        asynchronous: function.r#async,
        generator: function.generator,
    })
}

pub(super) fn index(program: &Program<'_>) -> BTreeMap<String, FunctionDeclaration> {
    let Ok(names) = exports(program) else {
        return BTreeMap::new();
    };
    let mut locals = BTreeMap::new();
    for stmt in &program.body {
        let function = match stmt {
            Statement::FunctionDeclaration(f) => f,
            Statement::ExportDeclaration(d) => match &d.declaration {
                Declaration::FunctionDeclaration(f) => f,
                _ => continue,
            },
            Statement::ExportDefaultDeclaration(d) => match &d.declaration {
                DefaultExport::FunctionDeclaration(f) => f,
                DefaultExport::Identifier(_) => return BTreeMap::new(),
                _ => continue,
            },
            _ => continue,
        };
        if let Some(id) = &function.id {
            locals.insert(id.name.as_str(), function.as_ref());
        }
    }
    names
        .into_iter()
        .filter_map(|(export, binding)| {
            if !export.is_ascii() || export.len() > 128 {
                return None;
            }
            let function = match binding {
                Binding::Local(name) => *locals.get(name)?,
                Binding::Default(Target::Function(f)) => f,
                Binding::Default(_) => return None,
            };
            Some((export, signature(function)?))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use crate::{NamespaceIndex, index_runtime};

    fn module(source: &str) -> NamespaceIndex {
        let mut index = NamespaceIndex::default();
        index_runtime([("entry.js", source)].into_iter(), None, Some(&mut index)).unwrap();
        index
    }

    #[test]
    fn expected_argument_count_only_stops_at_outer_initializers_or_rest() {
        for (params, length) in [
            ("", 0),
            ("...xs", 0),
            ("x=1,y", 0),
            ("{x=1}, [y=2],...rest", 2),
            ("x,{a:b=0}={},z", 1),
            ("x, [z = foo()]", 2),
        ] {
            let src = format!("export function f({params}) {{}}");
            let index = module(&src);
            let p = index.modules["entry.js"].functions["f"].observation();
            assert_eq!(p.length, length);
            assert!(p.own_prototype);
        }
    }

    #[test]
    fn only_exported_hoisted_declarations_are_observed() {
        let root = module("function* old() {} export {old as x}");
        let next = module("export async function* x() {}");
        let plan = root.function_plan(&next, "entry.js").unwrap();
        let [a, b] = plan.predictions();
        assert_eq!(
            (a.name, a.kind, b.name, b.kind),
            ("old", "generator", "x", "async_generator")
        );
        assert!(a.own_prototype && b.own_prototype);
        for text in [
            "export const x = function() {}",
            "function x() {}",
            "export class x {}",
            "export function* old(y = 1) {} export {old as x}",
            "export function* old(...args) {} export {old as x}",
            "import 'extra';export function x(){}",
        ] {
            assert!(root.function_plan(&module(text), "entry.js").is_none());
        }
        let before = module("export default function() {}");
        let expression = module("function f() {} export default f");
        assert!(before.function_plan(&expression, "entry.js").is_none());
        let after = module("export default async function renamed() {}");
        let plan = before.function_plan(&after, "entry.js").unwrap();
        let [a, b] = plan.predictions();
        assert_eq!((a.name, b.name), ("default", "renamed"));
        assert!(!b.own_prototype);
    }
}
