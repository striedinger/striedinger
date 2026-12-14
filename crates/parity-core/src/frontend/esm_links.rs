mod graph;
pub use graph::{
    Initialization, PackageComparison, PackageEntry, PackageInitialization, compare_package,
    initialization, package_initialization, package_target,
};

use super::parse_bounded;
use oxc_ast::ast::{
    ImportDeclarationSpecifier, ModuleExportName, Program, Statement, StringLiteral,
};
use oxc_span::{GetSpan, SourceType};
use serde::Serialize;

#[derive(Serialize, PartialEq, Eq)]
struct Import {
    request: usize,
    imported: Option<String>,
    local: String,
}

#[derive(Serialize, PartialEq, Eq)]
struct Indirect {
    request: usize,
    imported: String,
    exported: String,
}

#[derive(Default, Serialize, PartialEq, Eq)]
struct Plan {
    requests: Vec<String>,
    imports: Vec<Import>,
    indirect: Vec<Indirect>,
}

#[derive(Serialize)]
pub struct EsmLinks {
    pub ranges: [[usize; 2]; 2],
    #[serde(flatten)]
    plan: Plan,
}

fn name(node: &ModuleExportName<'_>) -> Option<String> {
    let id = node.identifier_name()?;
    (id.len() <= 512).then(|| id.to_string())
}

impl Plan {
    fn request(&mut self, source: &StringLiteral<'_>) -> Option<usize> {
        let value = source.value.as_str()?;
        if value.is_empty() || value.len() > 512 || value.chars().any(char::is_control) {
            return None;
        }
        if let Some(index) = self.requests.iter().position(|s| s == value) {
            return Some(index);
        }
        let index = self.requests.len();
        self.requests.push(value.into());
        Some(index)
    }

    fn export(&mut self, entry: Indirect) -> Option<()> {
        if self.indirect.len() == 128 || self.indirect.iter().any(|e| e.exported == entry.exported)
        {
            return None;
        }
        self.indirect.push(entry);
        Some(())
    }

    fn declaration(&mut self, statement: &Statement<'_>) -> Option<bool> {
        use ImportDeclarationSpecifier::{
            ImportDefaultSpecifier, ImportNamespaceSpecifier, ImportSpecifier,
        };
        match statement {
            Statement::ImportDeclaration(decl) => {
                if decl.with_clause.is_some() || decl.phase.is_some() {
                    return None;
                }
                let request = self.request(&decl.source)?;
                for item in decl.specifiers.iter().flatten() {
                    let (imported, binding) = match item {
                        ImportDefaultSpecifier(s) => (Some("default".into()), &s.local),
                        ImportSpecifier(s) => (Some(name(&s.imported)?), &s.local),
                        ImportNamespaceSpecifier(s) => (None, &s.local),
                    };
                    let local = binding.name.to_string();
                    if self.imports.len() == 128
                        || local.len() > 512
                        || self.imports.iter().any(|entry| entry.local == local)
                    {
                        return None;
                    }
                    self.imports.push(Import {
                        request,
                        imported,
                        local,
                    });
                }
            }
            Statement::ExportFromDeclaration(decl) => {
                if decl.with_clause.is_some() {
                    return None;
                }
                let request = self.request(&decl.source)?;
                for item in &decl.specifiers {
                    self.export(Indirect {
                        request,
                        imported: name(&item.local)?,
                        exported: name(&item.exported)?,
                    })?;
                }
            }
            Statement::ExportNamedDeclaration(decl) => {
                for item in &decl.specifiers {
                    let local = name(&item.local)?;
                    let entry = self.imports.iter().find(|entry| entry.local == local)?;
                    self.export(Indirect {
                        request: entry.request,
                        imported: entry.imported.clone()?,
                        exported: name(&item.exported)?,
                    })?;
                }
            }
            _ => return Some(false),
        }
        Some(true)
    }
}

fn prefix(source: &str, program: &Program<'_>) -> Option<([usize; 2], Plan)> {
    let mut plan = Plan::default();
    let start = program.body.first()?.span().start as usize;
    let mut end = start;
    for (index, item) in program.body.iter().enumerate() {
        if !plan.declaration(item)? {
            break;
        }
        end = item.span().end as usize;
        if index >= 128 || !source.get(start..end)?.ends_with(';') {
            return None;
        }
    }
    if plan.requests.is_empty()
        || source.get(start..end)?.contains('\\')
        || program
            .comments
            .iter()
            .any(|c| (start..end).contains(&(c.span.start as usize)))
    {
        return None;
    }
    Some(([start, end], plan))
}

#[doc = "# Errors\nRejects invalid and over-budget strict ESM modules."]
pub fn esm_links(sources: [&str; 2]) -> Result<Option<EsmLinks>, String> {
    let [left, right] = sources;
    if left == right
        || !sources
            .iter()
            .all(|s| s.contains("import") || s.contains("export"))
    {
        return Ok(None);
    }
    parse_bounded(
        sources,
        SourceType::mjs(),
        false,
        8192,
        false,
        |[(a, _), (b, _)]| {
            let (Some((x, plan)), Some((y, other))) = (prefix(left, a), prefix(right, b)) else {
                return Ok(None);
            };
            Ok(
                (plan == other && left[..x[0]] == right[..y[0]] && left[x[1]..] == right[y[1]..])
                    .then_some(EsmLinks {
                        ranges: [x, y],
                        plan,
                    }),
            )
        },
    )
}
