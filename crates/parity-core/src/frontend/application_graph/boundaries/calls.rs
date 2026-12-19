use super::super::{Index, links};
use super::{
    BTreeMap, Check,
    values::{Data, Signature},
};
use crate::frontend::emitted_jsx::{imported, read, stable};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Expression, FormalParameters, ImportDeclarationSpecifier,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};
use oxc_syntax::module_record::{ExportExportName, ExportLocalName, ModuleRecord};

#[derive(Default)]
pub(super) struct Sites {
    modules: BTreeMap<String, Bindings>,
    count: usize,
}

#[derive(Default)]
struct Bindings {
    functions: BTreeMap<u32, ([u32; 2], Signature)>,
    imports: BTreeMap<u32, (String, String)>,
    exports: BTreeMap<String, u32>,
    calls: Vec<Call>,
}

struct Call {
    span: [u32; 2],
    jsx: bool,
    target: Target,
    args: Option<Vec<Data>>,
}

enum Target {
    Slot(u32),
    Fragment,
    Host(String),
    Unknown,
}

fn bytes(span: Span) -> [u32; 2] {
    [span.start, span.end]
}

fn tag(sem: &Semantic<'_>, expr: &Expression<'_>) -> Target {
    if let Expression::StringLiteral(s) = expr.without_parentheses() {
        return s
            .value
            .as_str()
            .map_or(Target::Unknown, |s| Target::Host(s.into()));
    }
    if imported(sem, expr) == Some(("react/jsx-runtime", "Fragment")) {
        return Target::Fragment;
    }
    read(sem.scoping(), expr).map_or(Target::Unknown, Target::Slot)
}

impl Call {
    fn lower(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<Self> {
        let span = bytes(call.span);
        if matches!(
            imported(sem, &call.callee),
            Some(("react/jsx-runtime", "jsx" | "jsxs"))
        ) {
            let target = call
                .arguments
                .first()
                .and_then(|a| a.as_expression())
                .map_or(Target::Unknown, |t| tag(sem, t));
            let args = if !call.optional
                && matches!(call.arguments.len(), 2 | 3)
                && call.arguments.iter().all(|a| a.as_expression().is_some())
            {
                let mut props = Data::lower(sem, call.arguments[1].as_expression()?, 0);
                if let Data::Object(map) = &mut props {
                    map.remove("key");
                }
                Some(vec![props])
            } else {
                None
            };
            return Some(Self {
                span,
                jsx: true,
                target,
                args,
            });
        }
        let slot = read(sem.scoping(), &call.callee)?;
        let args = if call.arguments.len() <= 16 {
            call.arguments
                .iter()
                .map(|arg| Some(Data::lower(sem, arg.as_expression()?, 0)))
                .collect()
        } else {
            None
        };
        Some(Self {
            span,
            jsx: false,
            target: Target::Slot(slot),
            args,
        })
    }
}

pub(super) fn valid_runtime(sem: &Semantic<'_>) -> bool {
    for node in sem.nodes().iter() {
        let AstKind::ImportDeclaration(import) = node.kind() else {
            continue;
        };
        if import.source.value.as_str() != Some("react/jsx-runtime") {
            continue;
        }
        let Some(items) = &import.specifiers else {
            return false;
        };
        if items.is_empty() {
            return false;
        }
        for item in items {
            let ImportDeclarationSpecifier::ImportSpecifier(s) = item else {
                return false;
            };
            let Some(id) = s.local.symbol_id.get() else {
                return false;
            };
            if stable(sem.scoping(), &s.local).is_none() {
                return false;
            }
            let mut used = false;
            for r in sem.scoping().get_resolved_references(id) {
                let AstKind::CallExpression(c) = sem.nodes().parent_kind(r.node_id()) else {
                    if s.imported.name() == "Fragment" {
                        continue;
                    }
                    return false;
                };
                let span = sem.nodes().kind(r.node_id()).span();
                match s.imported.name().as_str() {
                    "jsx" | "jsxs" if c.callee.span() == span => used = true,
                    "Fragment" => used = true,
                    _ => return false,
                }
            }
            if !used && s.imported.name() != "Fragment" {
                return false;
            }
        }
    }
    true
}

impl Bindings {
    fn function(
        &mut self,
        sem: &Semantic<'_>,
        slot: u32,
        span: Span,
        params: &FormalParameters<'_>,
    ) {
        self.functions
            .insert(slot, (bytes(span), Signature::lower(sem, params)));
    }
    fn scan(&mut self, sem: &Semantic<'_>, record: &ModuleRecord<'_>) {
        let scope = sem.scoping();
        for entry in &record.local_export_entries {
            let ExportLocalName::Name(local) = &entry.local_name else {
                continue;
            };
            let Some(symbol) = scope.get_root_binding(local.name.as_str().into()) else {
                continue;
            };
            let export = match &entry.export_name {
                ExportExportName::Name(name) => name.name.as_str(),
                ExportExportName::Default(_) => "default",
                ExportExportName::Null => continue,
            };
            self.exports
                .insert(export.to_owned(), scope.symbol_span(symbol).start);
        }
        for node in sem.nodes().iter() {
            match node.kind() {
                AstKind::ImportDeclaration(d) if d.phase.is_none() && d.with_clause.is_none() => {
                    let Some(from) = d.source.value.as_str() else {
                        continue;
                    };
                    for spec in d.specifiers.iter().flatten() {
                        let (id, export) = match spec {
                            ImportDeclarationSpecifier::ImportSpecifier(s) => {
                                (&s.local, s.imported.name().as_str())
                            }
                            ImportDeclarationSpecifier::ImportDefaultSpecifier(s) => {
                                (&s.local, "default")
                            }
                            ImportDeclarationSpecifier::ImportNamespaceSpecifier(_) => continue,
                        };
                        if let Some(slot) = stable(scope, id) {
                            self.imports
                                .insert(slot, (from.to_owned(), export.to_owned()));
                        }
                    }
                }
                AstKind::Function(f) if f.is_declaration() && !f.generator => {
                    if let Some(slot) = f.id.as_ref().and_then(|id| stable(scope, id)) {
                        self.function(sem, slot, f.span, &f.params);
                    }
                }
                AstKind::VariableDeclarator(d) if matches!(sem.nodes().parent_kind(node.id()),AstKind::VariableDeclaration(v) if v.kind==oxc_ast::ast::VariableDeclarationKind::Const) =>
                {
                    let BindingPattern::BindingIdentifier(id) = &d.id else {
                        continue;
                    };
                    let Some(slot) = stable(scope, id) else {
                        continue;
                    };
                    match d.init.as_ref().map(Expression::without_parentheses) {
                        Some(Expression::ArrowFunctionExpression(f)) => {
                            self.function(sem, slot, f.span, &f.params);
                        }
                        Some(Expression::FunctionExpression(f)) if !f.generator => {
                            self.function(sem, slot, f.span, &f.params);
                        }
                        _ => (),
                    }
                }
                AstKind::CallExpression(c) => {
                    if let Some(site) = Call::lower(sem, c) {
                        self.calls.push(site);
                    }
                }
                _ => (),
            }
        }
    }
}

impl Sites {
    pub fn add(
        &mut self,
        path: &str,
        sem: &Semantic<'_>,
        record: &ModuleRecord<'_>,
    ) -> Result<(), String> {
        let mut bindings = Bindings::default();
        bindings.scan(sem, record);
        self.count += bindings.calls.len();
        if self.count > 250_000 {
            return Err("over 250000 direct calls and JSX factories".into());
        }
        self.modules.insert(path.to_owned(), bindings);
        Ok(())
    }

    fn locate<'a>(
        &'a self,
        path: &'a str,
        slot: u32,
        index: &'a Index,
        budget: &mut usize,
    ) -> Result<Option<(&'a str, u32)>, String> {
        let m = &self.modules[path];
        if m.functions.contains_key(&slot) {
            return Ok(Some((path, slot)));
        }
        let Some((from, name)) = m.imports.get(&slot) else {
            return Ok(None);
        };
        let Some(target) = index[path]
            .requests
            .iter()
            .find(|r| r.kind == "import" && r.specifier == *from)
            .and_then(|r| r.target.as_deref())
        else {
            return Ok(None);
        };
        let Some((provider, export)) = links::provider(index, target, name, budget)? else {
            return Ok(None);
        };
        Ok(self.modules[provider]
            .exports
            .get(export)
            .map(|&slot| (provider, slot)))
    }

    fn evaluate(
        &self,
        path: &str,
        site: &Call,
        index: &Index,
        budget: &mut usize,
    ) -> Result<Option<Check>, String> {
        let kind = if site.jsx {
            "jsx_component"
        } else {
            "call_pattern"
        };
        let unknown = |reason| Check::new(kind, "UNSUPPORTED", reason);
        let slot = match &site.target {
            Target::Host(tag) => {
                return Ok(Some(site.args.as_ref().map_or_else(
                    || Check::new("jsx_host", "UNSUPPORTED", "factory_signature"),
                    |a| a[0].host(tag),
                )));
            }
            Target::Fragment => {
                return Ok(Some(
                    if site
                        .args
                        .as_ref()
                        .is_some_and(|a| matches!(a[0], Data::Object(_)))
                    {
                        Check::new("jsx_fragment", "MODEL_CHECKED", "data_config")
                    } else {
                        Check::new("jsx_fragment", "UNSUPPORTED", "unknown_fragment_config")
                    },
                ));
            }
            Target::Unknown => return Ok(Some(unknown("dynamic_tag"))),
            Target::Slot(slot) => *slot,
        };
        let target = self
            .locate(path, slot, index, budget)?
            .and_then(|(provider, id)| {
                self.modules[provider]
                    .functions
                    .get(&id)
                    .map(|signature| (provider, signature))
            });
        let Some((provider, (span, signature))) = target else {
            return Ok(site.jsx.then(|| unknown("unknown_component")));
        };
        if !site.jsx && !signature.destructures() {
            return Ok(None);
        }
        let mut result = match &site.args {
            None => unknown("spread_or_unsupported_arity"),
            Some(args) if site.jsx && !matches!(args[0], Data::Object(_)) => {
                unknown("unknown_component_config")
            }
            Some(args) => signature.check(kind, args),
        };
        result.provider = Some((provider.to_owned(), *span));
        Ok(Some(result))
    }

    pub fn check(
        &self,
        path: &str,
        index: &Index,
        budget: &mut usize,
    ) -> Result<Vec<Check>, String> {
        let mut out = vec![];
        let mut factories = 0;
        for call in &self.modules[path].calls {
            if let Some(mut check) = self.evaluate(path, call, index, budget)? {
                check.span = Some(call.span);
                out.push(check);
                factories += usize::from(call.jsx);
            }
        }
        if factories != index[path].inventory.jsx_factories {
            return Err(format!("factory inventory mismatch at {path}"));
        }
        Ok(out)
    }
}
