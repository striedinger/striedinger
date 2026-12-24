use super::{BTreeMap, BTreeSet, Manifest, clean, package};
use crate::frontend::{parse_module, syntax_cost};
use oxc_allocator::Allocator;
use oxc_ast::ast::Statement;
use oxc_semantic::SemanticBuilder;
use oxc_span::SourceType;
use oxc_syntax::module_record::{
    ExportExportName, ExportImportName, ExportLocalName, ImportImportName,
};
use serde::{Deserialize, Serialize};
use std::{rc::Rc, sync::LazyLock};

#[derive(Default, Serialize)]
pub(in crate::frontend::application_graph::boundaries) struct Files {
    pub hashes: BTreeMap<String, String>,
    pub absent: BTreeSet<String>,
}

#[derive(Deserialize)]
struct Surface {
    files: BTreeMap<String, String>,
    names: Vec<String>,
}
static COMMON: LazyLock<BTreeMap<String, Surface>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("commonjs.json")).expect("built-in package contracts")
});
static LARGE: LazyLock<BTreeSet<String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("large.json")).expect("reviewed parser inputs")
});

enum Binding {
    Local(String),
    Forward(String, String),
    Namespace(String),
}
#[derive(Default)]
struct Exports {
    empty: bool,
    names: BTreeMap<String, Binding>,
    stars: Vec<String>,
    esm: bool,
}
impl Exports {
    fn parse(text: &str, digest: &str) -> Option<Self> {
        if syntax_cost(text) > 65536 && !LARGE.contains(digest) {
            return None;
        }
        let alloc = Allocator::default();
        let parsed = parse_module(&alloc, text, SourceType::mjs());
        if parsed.fatal_error || !parsed.diagnostics.is_empty() {
            return None;
        }
        let checked = SemanticBuilder::new_compiler().build(&parsed.program);
        if !checked.diagnostics.is_empty() {
            return None;
        }
        if parsed.program.body.iter().any(|s| match s {
            Statement::ExportFromDeclaration(e) => e.with_clause.is_some(),
            Statement::ExportAllDeclaration(e) => e.with_clause.is_some(),
            Statement::ImportDeclaration(e) => e.with_clause.is_some() || e.phase.is_some(),
            _ => false,
        }) {
            return None;
        }
        let record = &parsed.module_record;
        let imports: BTreeMap<_, _> = record
            .import_entries
            .iter()
            .map(|e| (e.local_name.name.as_str(), e))
            .collect();
        let mut out = Self {
            empty: parsed.program.body.is_empty(),
            esm: record.has_module_syntax,
            ..Self::default()
        };
        for e in record
            .local_export_entries
            .iter()
            .chain(&record.indirect_export_entries)
        {
            let key = match &e.export_name {
                ExportExportName::Default(_) => "default",
                ExportExportName::Name(n) => n.name.as_str(),
                ExportExportName::Null => return None,
            };
            let source = || e.module_request.as_ref().map(|m| m.name.to_string());
            let binding = match &e.import_name {
                ExportImportName::Name(n) => Binding::Forward(source()?, n.name.to_string()),
                ExportImportName::All => Binding::Namespace(source()?),
                ExportImportName::Null => {
                    let local = match &e.local_name {
                        ExportLocalName::Name(n) | ExportLocalName::Default(n) => n.name.as_str(),
                        ExportLocalName::Null => key,
                    };
                    if let Some(entry) = imports.get(local) {
                        let from = entry.module_request.name.to_string();
                        match &entry.import_name {
                            ImportImportName::Name(id) => {
                                Binding::Forward(from, id.name.to_string())
                            }
                            ImportImportName::Default(_) => {
                                Binding::Forward(from, "default".into())
                            }
                            ImportImportName::NamespaceObject => Binding::Namespace(from),
                            ImportImportName::Source(_) => return None,
                        }
                    } else {
                        Binding::Local(local.to_owned())
                    }
                }
                _ => return None,
            };
            if key.len() > 512
                || out.names.len() >= 4096
                || out.names.insert(key.to_owned(), binding).is_some()
            {
                return None;
            }
        }
        if record.star_export_entries.len() > 128 {
            return None;
        }
        for e in &record.star_export_entries {
            out.stars.push(e.module_request.as_ref()?.name.to_string());
        }
        Some(out)
    }
}

pub(super) enum Resolution {
    Found(String, String),
    Missing,
}

pub(super) struct Graph<F> {
    read: F,
    pub files: Files,
    bytes: usize,
    fuel: usize,
    cache: BTreeMap<String, Option<Rc<str>>>,
    manifests: BTreeMap<String, Option<Rc<Manifest>>>,
    modules: BTreeMap<String, Option<Rc<Exports>>>,
    pub failed: Option<String>,
}

impl<F: FnMut(&str) -> Result<Option<String>, String>> Graph<F> {
    pub fn new(read: F) -> Self {
        Self {
            read,
            files: Files::default(),
            bytes: 64 * 1024 * 1024,
            fuel: 250_000,
            cache: BTreeMap::new(),
            manifests: BTreeMap::new(),
            modules: BTreeMap::new(),
            failed: None,
        }
    }

    pub fn source(&mut self, file: &str) -> Option<Rc<str>> {
        if !clean(file) || self.failed.is_some() {
            return None;
        }
        if let Some(s) = self.cache.get(file) {
            return s.clone();
        }
        if self.cache.len() >= 4096 {
            self.failed = Some("package path budget exceeded".into());
            return None;
        }
        let text = match (self.read)(file) {
            Ok(Some(s)) => {
                if s.len() > 4 * 1024 * 1024 || s.len() > self.bytes {
                    self.failed = Some("package byte budget exceeded".into());
                    return None;
                }
                self.bytes -= s.len();
                self.files
                    .hashes
                    .insert(file.to_owned(), crate::sha256(s.as_bytes()));
                Some(Rc::from(s))
            }
            Ok(None) => {
                self.files.absent.insert(file.to_owned());
                None
            }
            Err(e) => {
                self.failed = Some(e);
                return None;
            }
        };
        self.cache.insert(file.to_owned(), text.clone());
        text
    }

    pub fn manifest(&mut self, name: &str) -> Option<Rc<Manifest>> {
        if let Some(m) = self.manifests.get(name) {
            return m.clone();
        }
        let s = self.source(&format!("{name}/package.json"))?;
        let m = (s.len() <= 65536)
            .then(|| serde_json::from_str::<Manifest>(&s).ok())
            .flatten()
            .filter(|m| m.valid(name))
            .map(Rc::new);
        self.manifests.insert(name.to_owned(), m.clone());
        m
    }

    fn locate(&mut self, file: &str, fallback: bool) -> Option<String> {
        if !clean(file) {
            return None;
        }
        if self.source(file).is_some() {
            return Some(file.to_owned());
        }
        if !fallback || std::path::Path::new(file).extension().is_some() {
            return None;
        }
        let js = format!("{file}.js");
        if self.source(&js).is_some() {
            return Some(js);
        }
        if self.source(&format!("{file}/package.json")).is_some() {
            return None;
        }
        let index = format!("{file}/index.js");
        self.source(&index).map(|_| index)
    }

    pub fn entry(&mut self, spec: &str, node: bool) -> Option<String> {
        let (name, sub) = package(spec)?;
        if node && super::host::builtin(spec) {
            return None;
        }
        let manifest = self.manifest(name)?;
        let (path, legacy) = manifest.resolve(sub, node)?;
        self.locate(
            &format!("{name}/{path}"),
            legacy && (!node || sub.is_empty()),
        )
    }

    fn next(&mut self, file: &str, spec: &str) -> Option<String> {
        let (name, path) = package(file)?;
        if spec.starts_with("./") || spec.starts_with("../") {
            let target = super::project::request_path(&BTreeMap::new(), path, spec).ok()?;
            return self.locate(&format!("{name}/{target}"), true);
        }
        let (dep, _) = package(spec)?;
        let other = self.manifest(dep)?;
        if dep != name && !self.manifest(name)?.allows(&other) {
            return None;
        }
        self.entry(spec, false)
    }

    fn exports(&mut self, file: &str) -> Option<Rc<Exports>> {
        if let Some(v) = self.modules.get(file) {
            return v.clone();
        }
        let text = self.source(file)?;
        let hash = self.files.hashes.get(file)?;
        let parsed = Exports::parse(&text, hash)
            .filter(|m| !m.esm || super::extension(file) != Some("cjs"))
            .map(Rc::new);
        self.modules.insert(file.to_owned(), parsed.clone());
        parsed
    }

    pub fn script(&mut self, file: &str) -> bool {
        matches!(
            std::path::Path::new(file)
                .extension()
                .and_then(|p| p.to_str()),
            Some("js" | "mjs" | "cjs")
        ) && self.exports(file).is_some()
    }

    fn esm_scope(&mut self, file: &str) -> Option<bool> {
        let (name, _) = package(file)?;
        let mut current = file;
        while let Some((dir, _)) = current.rsplit_once('/') {
            if dir == name {
                break;
            }
            if let Some(data) = self.source(&format!("{dir}/package.json")) {
                let value: serde_json::Value = serde_json::from_str(&data).ok()?;
                return match value.as_object()?.get("type")?.as_str()? {
                    "module" => Some(true),
                    "commonjs" => Some(false),
                    _ => None,
                };
            }
            current = dir;
        }
        Some(self.manifest(name)?.esm())
    }

    fn common(&mut self, file: &str, key: &str) -> Option<()> {
        if key == "default" {
            return Some(());
        }
        let surface = COMMON.get(file)?;
        for (path, hash) in &surface.files {
            self.source(path)?;
            if self.files.hashes[path] != *hash {
                return None;
            }
        }
        surface.names.iter().any(|s| s == key).then_some(())
    }

    pub fn binding(&mut self, file: &str, key: &str, depth: u8) -> Option<Resolution> {
        if self.fuel == 0 {
            self.failed = Some("package binding budget exceeded".into());
            return None;
        }
        if depth >= 24 || !self.script(file) {
            return None;
        }
        self.fuel -= 1;
        let module = self.exports(file)?;
        if !module.esm && !self.esm_scope(file)? && super::extension(file) != Some("mjs") {
            if module.empty && key != "default" {
                return Some(Resolution::Missing);
            }
            self.common(file, key)?;
            return Some(Resolution::Found(file.to_owned(), key.to_owned()));
        }
        match module.names.get(key) {
            Some(Binding::Local(local)) => {
                return Some(Resolution::Found(file.to_owned(), local.clone()));
            }
            Some(Binding::Forward(spec, id)) => {
                let target = self.next(file, spec)?;
                let r = self.binding(&target, id, depth + 1)?;
                return matches!(r, Resolution::Found(..)).then_some(r);
            }
            Some(Binding::Namespace(spec)) => {
                let target = self.next(file, spec)?;
                return self
                    .script(&target)
                    .then_some(Resolution::Found(target, "*namespace*".to_owned()));
            }
            None => (),
        }
        let mut found = None;
        if key != "default" {
            for spec in &module.stars {
                let target = self.next(file, spec)?;
                if let Resolution::Found(a, b) = self.binding(&target, key, depth + 1)? {
                    let next = (a, b);
                    if found.as_ref().is_some_and(|v| v != &next) {
                        return None;
                    }
                    found = Some(next);
                }
            }
        }
        Some(found.map_or(Resolution::Missing, |(a, b)| Resolution::Found(a, b)))
    }
}
