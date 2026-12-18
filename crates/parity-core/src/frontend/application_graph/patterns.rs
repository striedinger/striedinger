use super::{AstKind, BTreeMap, BTreeSet, Evidence, Files, Index, Module, Serialize, range};
use oxc_ast::ast::Function as Declaration;
use oxc_span::Span;

#[derive(Default)]
pub(super) struct Profile {
    branches: BTreeSet<u32>,
    flags: Vec<u8>,
    factories: Vec<Span>,
    asynchronous_loops: usize,
    functions: BTreeMap<String, Function>,
}

struct Function {
    span: Span,
    conditional: bool,
    asynchronous: bool,
    arity: usize,
}

impl Profile {
    pub(super) fn factory(&mut self, span: Span) {
        self.factories.push(span);
    }

    pub(super) fn visit(&mut self, kind: AstKind<'_>) {
        match kind {
            AstKind::IfStatement(s) => {
                self.branches.insert(s.span.start);
            }
            AstKind::ConditionalExpression(s) => {
                self.branches.insert(s.span.start);
            }
            AstKind::SwitchStatement(s) => {
                self.branches.insert(s.span.start);
            }
            AstKind::RegExpLiteral(re) => self.flags.push(re.regex.flags.bits()),
            AstKind::ForOfStatement(each) if each.r#await => self.asynchronous_loops += 1,
            _ => (),
        }
    }

    pub(super) fn export(&mut self, name: &str, f: &Declaration<'_>) {
        if f.params.items.len() <= 6
            && f.params.rest.is_none()
            && name.len() <= 64
            && name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'$'))
        {
            self.functions.insert(
                name.into(),
                Function {
                    span: f.span,
                    conditional: self
                        .branches
                        .range(f.span.start..f.span.end)
                        .next()
                        .is_some(),
                    asynchronous: f.r#async,
                    arity: f.params.items.len(),
                },
            );
        }
    }
}

#[derive(Serialize)]
pub(super) struct Changes {
    kinds: Vec<&'static str>,
    exports: Vec<Target>,
}

#[derive(Serialize)]
struct Target {
    name: String,
    declarations: [[u32; 2]; 2],
    asynchronous: bool,
    modifier: bool,
    arity: usize,
}

fn compare(modules: [&Module; 2], texts: [&str; 2], consumption: bool) -> Changes {
    let [a, b] = modules.map(|m| &m.profile);
    let mut kinds = Vec::new();
    if a.flags != b.flags {
        kinds.push("regexp_flags");
    }
    if !a
        .factories
        .iter()
        .map(|s| s.source_text(texts[0]))
        .eq(b.factories.iter().map(|s| s.source_text(texts[1])))
    {
        kinds.push("jsx_factory");
    }
    if a.asynchronous_loops != b.asynchronous_loops {
        kinds.push("async_iteration");
    }
    if consumption {
        kinds.push("promise_consumption");
    }
    if modules[0].inventory.asynchronous_functions != modules[1].inventory.asynchronous_functions {
        kinds.push("async_functions");
    }
    let [left_urls, right_urls] = modules.map(|m| {
        m.requests
            .iter()
            .filter(|e| e.kind == "module_url")
            .map(|e| e.specifier.as_str())
    });
    if !left_urls.eq(right_urls) {
        kinds.push("module_url");
    }
    let mut changed = Vec::new();
    let mut unchanged = Vec::new();
    let mut modifier = false;
    let mut conditional = false;
    for (name, left) in &a.functions {
        let Some(right) = b.functions.get(name) else {
            continue;
        };
        if left.asynchronous != right.asynchronous {
            modifier = true;
        }
        if left.arity != right.arity {
            continue;
        }
        let same = left.span.source_text(texts[0]) == right.span.source_text(texts[1]);
        if kinds.is_empty() && left.asynchronous == right.asynchronous {
            if same || !(left.conditional || right.conditional) || left.arity == 0 {
                continue;
            }
            conditional = true;
        }
        let targets = if same { &mut unchanged } else { &mut changed };
        if targets.len() < 8 {
            targets.push(Target {
                name: name.clone(),
                declarations: [range(left.span), range(right.span)],
                asynchronous: left.asynchronous,
                modifier: left.asynchronous != right.asynchronous,
                arity: left.arity,
            });
        }
    }
    if conditional {
        kinds.push("conditional");
    }
    if modifier {
        kinds.push("async_modifier");
    }
    changed.extend(unchanged.into_iter().take(8 - changed.len()));
    Changes {
        kinds,
        exports: changed,
    }
}

pub(super) fn classify(
    modules: &BTreeMap<String, Evidence>,
    files: [&Files<'_>; 2],
    trees: &[Index; 2],
    analysis: &super::consumption::Analysis,
) -> BTreeMap<String, Changes> {
    let consumers = analysis
        .sites
        .iter()
        .filter(|s| s.original.is_some())
        .map(|s| s.caller.as_str())
        .collect::<BTreeSet<_>>();
    modules
        .iter()
        .filter_map(|(path, evidence)| {
            if !matches!(evidence, Evidence::Unsupported { .. }) {
                return None;
            }
            let profiles = [trees[0].get(path)?, trees[1].get(path)?];
            let changes = compare(
                profiles,
                files.map(|t| t[path].text.expect("indexed module")),
                consumers.contains(path.as_str()),
            );
            (!changes.kinds.is_empty()).then(|| (path.clone(), changes))
        })
        .collect()
}
