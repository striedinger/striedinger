use super::{AstKind, BTreeMap, BTreeSet, Evidence, Files, Index, Module, Serialize, range};
use oxc_ast::ast::{BindingPattern, CallExpression, Expression, Function as Declaration};
use oxc_semantic::Semantic;
use oxc_span::Span;

#[derive(Default)]
pub(super) struct Profile {
    branches: BTreeSet<u32>,
    calls: BTreeSet<u32>,
    flags: Vec<u8>,
    factories: Vec<Span>,
    asynchronous_loops: usize,
    functions: BTreeMap<String, Function>,
}

struct Function {
    span: Span,
    conditional: bool,
    calls: bool,
    asynchronous: bool,
    arity: usize,
}

fn local_function(sem: &Semantic<'_>, expr: &Expression<'_>, remaining: usize) -> bool {
    let Expression::Identifier(id) = expr.without_parentheses() else {
        return false;
    };
    let Some(reference) = id.reference_id.get() else {
        return false;
    };
    let Some(symbol) = sem.scoping().get_reference(reference).symbol_id() else {
        return false;
    };
    match sem.symbol_declaration(symbol).kind() {
        AstKind::Function(_) => true,
        AstKind::VariableDeclarator(d)
            if matches!(d.id, BindingPattern::BindingIdentifier(_)) && remaining > 0 =>
        {
            d.init.as_ref().is_some_and(|value| {
                matches!(
                    value.without_parentheses(),
                    Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)
                ) || local_function(sem, value, remaining - 1)
            })
        }
        _ => false,
    }
}

impl Profile {
    pub(super) fn call(&mut self, sem: &Semantic<'_>, call: &CallExpression<'_>) {
        let local = |e: &Expression<'_>| {
            local_function(sem, e, super::super::application_inputs::ALIAS_LIMIT)
        };
        if local(&call.callee)
            || call
                .arguments
                .first()
                .and_then(|a| a.as_expression())
                .is_some_and(local)
        {
            self.calls.insert(call.span.start);
        }
    }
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
                    calls: self.calls.range(f.span.start..f.span.end).next().is_some(),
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
    let mut local_call = false;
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
            if left.arity == 0 {
                continue;
            }
            if !same && (left.conditional || right.conditional) {
                conditional = true;
            } else if (left.calls || right.calls) && modules[0].sha256 != modules[1].sha256 {
                local_call = true;
            } else {
                continue;
            }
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
    if local_call {
        kinds.push("local_call");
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
