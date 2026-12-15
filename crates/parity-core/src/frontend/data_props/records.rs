use super::{Expression, Function, Program, Semantic, Statement, fields, range, read, stable};
use crate::frontend::emitted_jsx::imported;
use oxc_ast::ast::Declaration;
use serde::Serialize;
use std::collections::BTreeMap;

type Span = [u32; 2];
pub(in crate::frontend) type Imports<'a> = BTreeMap<&'a str, (usize, &'a Summary)>;

#[derive(Clone, Serialize)]
pub(super) struct Producer {
    name: String,
    declaration: Span,
    literals: Vec<Span>,
    #[serde(skip_serializing_if = "Option::is_none")]
    import: Option<Import>,
}

#[derive(Clone, Serialize)]
struct Import {
    local: String,
    module: usize,
}

pub(in crate::frontend) struct Summary {
    pub(super) keys: Vec<String>,
    pub(super) producer: Producer,
}

fn keys(e: &Expression<'_>) -> Option<Vec<String>> {
    let Expression::ObjectExpression(obj) = e else {
        return None;
    };
    if !(1..=64).contains(&obj.properties.len()) {
        return None;
    }
    let entries = fields(obj)?;
    (entries.len() == obj.properties.len())
        .then(|| entries.into_keys().map(str::to_owned).collect())
}

fn exits(e: &Expression<'_>, literals: &mut Vec<Span>) -> Option<Vec<String>> {
    let mut work = vec![e];
    let mut common = None;
    while let Some(next) = work.pop() {
        match next.without_parentheses() {
            Expression::ConditionalExpression(branch) if work.len() < 15 => {
                work.push(&branch.alternate);
                work.push(&branch.consequent);
            }
            Expression::ObjectExpression(obj) if literals.len() < 16 => {
                let shape = keys(next.without_parentheses())?;
                if common.as_ref().is_some_and(|old| old != &shape) {
                    return None;
                }
                common = Some(shape);
                literals.push(range(obj.span));
            }
            _ => return None,
        }
    }
    common
}

fn summarize(f: &Function<'_>, sem: &Semantic<'_>) -> Option<(u32, Summary)> {
    let id = f.id.as_ref()?;
    let slot = stable(sem.scoping(), id)?;
    if f.generator || f.r#async {
        return None;
    }
    let [Statement::ReturnStatement(ret)] = f.body.as_ref()?.statements.as_slice() else {
        return None;
    };
    let mut literals = Vec::new();
    let keys = exits(ret.argument.as_ref()?, &mut literals)?;
    let producer = Producer {
        name: id.name.to_string(),
        declaration: range(f.span),
        literals,
        import: None,
    };
    Some((slot, Summary { keys, producer }))
}

pub(in crate::frontend) fn exports(
    program: &Program<'_>,
    sem: &Semantic<'_>,
) -> BTreeMap<String, Summary> {
    program
        .body
        .iter()
        .filter_map(|stmt| {
            let Statement::ExportDeclaration(export) = stmt else {
                return None;
            };
            let Declaration::FunctionDeclaration(f) = &export.declaration else {
                return None;
            };
            let (_, summary) = summarize(f, sem)?;
            Some((summary.producer.name.clone(), summary))
        })
        .collect()
}

#[derive(Default)]
pub(super) struct Local(Option<BTreeMap<u32, Summary>>);

impl Local {
    pub(super) fn argument(
        &mut self,
        arg: &Expression<'_>,
        program: &Program<'_>,
        sem: &Semantic<'_>,
        imports: &Imports<'_>,
    ) -> Option<(Vec<String>, Option<Producer>)> {
        let Expression::CallExpression(call) = arg else {
            return Some((keys(arg)?, None));
        };
        let Expression::Identifier(id) = &call.callee else {
            return None;
        };
        if call.optional {
            return None;
        }
        if imported(sem, &call.callee).is_some() {
            let (module, summary) = imports.get(id.name.as_str())?;
            let mut producer = summary.producer.clone();
            producer.import = Some(Import {
                local: id.name.to_string(),
                module: *module,
            });
            return Some((summary.keys.clone(), Some(producer)));
        }
        let slot = read(sem.scoping(), &call.callee)?;
        let summaries = self.0.get_or_insert_with(|| {
            program
                .body
                .iter()
                .filter_map(|stmt| {
                    let f = match stmt {
                        Statement::FunctionDeclaration(f) => f,
                        Statement::ExportDeclaration(d) => {
                            let Declaration::FunctionDeclaration(f) = &d.declaration else {
                                return None;
                            };
                            f
                        }
                        _ => return None,
                    };
                    summarize(f, sem)
                })
                .collect()
        });
        let s = summaries.get(&slot)?;
        Some((s.keys.clone(), Some(s.producer.clone())))
    }
}
