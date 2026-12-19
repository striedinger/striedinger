use super::{BTreeMap, BTreeSet, Index, Module};
use oxc_ast::ast::{
    ImportAttributeKey, ImportDeclaration, ImportDeclarationSpecifier, WithClauseKeyword,
};
use oxc_syntax::module_record::{
    ExportExportName, ExportImportName, ImportImportName, ModuleRecord,
};

#[derive(Default)]
pub(super) struct Exports {
    locals: BTreeSet<String>,
    forwards: BTreeMap<String, (String, String)>,
    stars: Vec<String>,
    targets: BTreeMap<String, usize>,
}

impl Exports {
    pub(super) fn excludes_then(&self) -> bool {
        self.stars.is_empty()
            && !self.locals.contains("then")
            && !self.forwards.contains_key("then")
    }
}

impl Module {
    pub(super) fn bindings(&mut self, record: &ModuleRecord<'_>) -> Result<(), String> {
        let mut required = BTreeMap::<&str, BTreeSet<&str>>::new();
        for entry in &record.import_entries {
            let name = match &entry.import_name {
                ImportImportName::Name(id) => id.name.as_str(),
                ImportImportName::Default(_) => "default",
                ImportImportName::NamespaceObject => continue,
                ImportImportName::Source(_) => return Err("unsupported import phase".into()),
            };
            required
                .entry(entry.module_request.name.as_str())
                .or_default()
                .insert(name);
        }
        for entry in record
            .local_export_entries
            .iter()
            .chain(&record.indirect_export_entries)
        {
            let name = match &entry.export_name {
                ExportExportName::Name(id) => id.name.to_string(),
                ExportExportName::Default(_) => "default".to_owned(),
                ExportExportName::Null => return Err("missing export name".into()),
            };
            match &entry.import_name {
                ExportImportName::Name(id) => {
                    let from = entry
                        .module_request
                        .as_ref()
                        .ok_or("missing re-export request")?
                        .name
                        .as_str();
                    required.entry(from).or_default().insert(id.name.as_str());
                    self.exports
                        .forwards
                        .insert(name, (from.to_owned(), id.name.to_string()));
                }
                ExportImportName::All | ExportImportName::Null => {
                    self.exports.locals.insert(name);
                }
                _ => return Err("unsupported export phase".into()),
            }
        }
        for entry in &record.star_export_entries {
            let from = entry
                .module_request
                .as_ref()
                .ok_or("missing star request")?;
            self.exports.stars.push(from.name.to_string());
        }
        for (index, edge) in self.requests.iter_mut().enumerate() {
            self.exports.targets.insert(edge.specifier.clone(), index);
            if !matches!(edge.kind, "dynamic" | "module_url")
                && let Some(names) = required.remove(edge.specifier.as_str())
            {
                edge.names = names.into_iter().map(str::to_owned).collect();
            }
        }
        if !required.is_empty() {
            self.barriers.insert("unindexed_binding");
        }
        Ok(())
    }
}

type Key<'a> = (&'a str, &'a str, &'a str);

struct Search<'a> {
    index: &'a Index,
    visited: BTreeSet<(&'a str, &'a str)>,
    remaining: usize,
    found: Option<Key<'a>>,
}

impl<'a> Search<'a> {
    fn record(&mut self, key: Key<'a>) -> Option<()> {
        if self
            .found
            .replace(key)
            .is_some_and(|previous| previous != key)
        {
            return None;
        }
        Some(())
    }

    fn visit(&mut self, path: &'a str, name: &'a str) -> Option<()> {
        self.remaining = self.remaining.checked_sub(1)?;
        if !self.visited.insert((path, name)) {
            return Some(());
        }
        let module = &self.index[path];
        let exports = &module.exports;
        if exports.locals.contains(name) {
            return self.record((path, "", name));
        }
        if let Some((from, imported)) = exports.forwards.get(name) {
            let target = &module.requests[*exports.targets.get(from)?];
            return match &target.target {
                Some(next) => self.visit(next, imported),
                None => self.record((path, from, imported)),
            };
        }
        if name != "default" {
            for from in &exports.stars {
                let target = module.requests[*exports.targets.get(from)?]
                    .target
                    .as_ref()?;
                self.visit(target, name)?;
            }
        }
        Some(())
    }
}

pub(super) fn provider<'a>(
    index: &'a Index,
    path: &'a str,
    name: &'a str,
    budget: &mut usize,
) -> Result<Option<(&'a str, &'a str)>, String> {
    let mut search = Search {
        index,
        visited: BTreeSet::new(),
        remaining: 256,
        found: None,
    };
    let resolved = search.visit(path, name).is_some();
    *budget = budget
        .checked_sub(256 - search.remaining)
        .ok_or("provider resolution budget exceeded")?;
    Ok(match search.found {
        Some((module, "", export)) if resolved => Some((module, export)),
        _ => None,
    })
}

pub(super) fn validate(index: &mut Index) -> Result<(), String> {
    let mut failed = Vec::new();
    let mut budget = 1_000_000usize;
    for (path, module) in index.iter() {
        for edge in &module.requests {
            let Some(target) = &edge.target else { continue };
            for name in &edge.names {
                let mut search = Search {
                    index,
                    visited: BTreeSet::new(),
                    remaining: 256,
                    found: None,
                };
                let resolved = search.visit(target, name).is_some() && search.found.is_some();
                budget = budget
                    .checked_sub(256 - search.remaining)
                    .ok_or("link resolution budget exceeded")?;
                if !resolved {
                    if failed.len() >= 10_000 {
                        return Err("unresolved binding report exceeds budget".into());
                    }
                    failed.push((path.clone(), edge.specifier.clone(), name.clone()));
                }
            }
        }
    }
    for (path, from, name) in failed {
        let module = index.get_mut(&path).expect("indexed module");
        module.barriers.insert("unresolved_binding");
        module.unresolved_bindings.push([from, name]);
    }
    Ok(())
}

pub(super) fn bundler_json(decl: &ImportDeclaration<'_>) -> bool {
    decl.phase.is_none()
        && decl.with_clause.is_none()
        && decl.source.value.as_str().is_some_and(|s| {
            (s.starts_with("./") || s.starts_with("../"))
                && matches!(s.rsplit_once('.'), Some((_, "json")))
        })
        && decl.specifiers.as_ref().is_some_and(|items| {
            matches!(
                items.as_slice(),
                [ImportDeclarationSpecifier::ImportDefaultSpecifier(_)]
            )
        })
}

pub(super) fn json_module(decl: &ImportDeclaration<'_>) -> bool {
    let Some(clause) = &decl.with_clause else {
        return false;
    };
    let [attr] = clause.with_entries.as_slice() else {
        return false;
    };
    let key = match &attr.key {
        ImportAttributeKey::Identifier(name) => name.name == "type",
        ImportAttributeKey::StringLiteral(name) => name.value.as_str() == Some("type"),
    };
    decl.phase.is_none()
        && clause.keyword == WithClauseKeyword::With
        && key
        && attr.value.value.as_str() == Some("json")
        && decl
            .source
            .value
            .as_str()
            .is_some_and(|s| matches!(s.rsplit_once('.'), Some((_, "json"))))
        && decl.specifiers.as_ref().is_none_or(|v| {
            matches!(
                v.as_slice(),
                [ImportDeclarationSpecifier::ImportDefaultSpecifier(_)]
            )
        })
}
