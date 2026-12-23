use crate::{BinaryOp, Expr, Function, UnaryOp, Value};
use oxc_allocator::Allocator;
use oxc_ast::ast::{
    ArrowFunctionBody, ArrowFunctionExpression, BindingPattern, CallExpression, ChainElement,
    Declaration, Expression, FormalParameters, Function as AstFunction, Statement,
    StaticMemberExpression, VariableDeclarationKind,
};
use oxc_parser::Parser;
use oxc_semantic::{Scoping, SemanticBuilder};
use oxc_span::{GetSpan, SourceType};
use serde::{Deserialize, Serialize};
use std::{cell::RefCell, collections::BTreeMap, rc::Rc};
mod application_graph;
mod application_inputs;
pub use application_graph::{
    ApplicationGraph, ApplicationHost, ApplicationLinks, ApplicationOptions, ApplicationPolicy,
    ApplicationRuntime, CompiledProject, Dependency, EsmInterface, ReactRuntime, StartupPolicy,
    application_graph, application_graph_with_host, application_graph_with_intrinsic_promises,
    check_application, check_application_dependencies, check_application_links,
    check_application_options, check_application_policy, check_application_profile,
    check_application_runtime, check_application_with, check_boundaries,
};
pub use application_inputs::{
    ApplicationInput, ApplicationInputs, CallInput, PathQuery, application_inputs,
};
mod array_forward;
pub use array_forward::{ArrayForward, array_forward};
mod array_callbacks;
pub use array_callbacks::{
    ArrayCallback, ArrayComparison, ArrayComposition, ArrayPatterns, array_callbacks,
    compose_array_callbacks,
};
mod async_export;
pub use async_export::{AsyncExport, NullRead, async_export};
mod bindings;
mod choices;
pub use choices::{
    CHOICE_RULE, ChoiceChecks, PANEL_RULE, PanelChecks, RESOURCE_RULE, ResourceCheck,
    choice_checks, choice_instance, choice_proof, panel_proof, resource_proof,
};
mod comments;
mod consumers;
pub use consumers::{Consumer, ConsumerPair, string_consumers};
mod continuations;
mod data_props;
mod prop_links;
pub use data_props::{BindingChange, ClosedBinding, DataProps, binding_change, data_props};
pub use prop_links::{PropLinks, prop_links};
mod discard;
pub use discard::{DiscardedReturns, LinkedReturns, discarded_returns, linked_returns};
mod emitted_jsx;
mod esm_links;
mod evaluation;
pub use esm_links::{
    EsmLinks, Initialization, PackageComparison, PackageEntry, PackageInitialization,
    compare_package, esm_links, initialization, package_initialization, package_target,
};
mod groups;
mod hosts;
pub use bindings::{BindingIdentity, binding_identity};
pub use comments::{CommentIdentity, comment_identity};
pub use continuations::{
    AsyncLibrary, BATCH_PROVIDER, BatchEffect, BatchEntry, CallbackCheck, CallbackReplacement,
    Continuation, JoinPath, KeyProbe, ProducerEffects, ProducerProbe, RenderPath, batch_effects,
    batch_entries, callback_equivalence, continuations, producer_effects,
};
pub use groups::{CallGroupIdentity, call_group_identity};
pub use hosts::{
    ComponentTarget, ENTRY_GUARD, FramePaths, GuardKind, GuardSite, GuardedBody, HostChange,
    InitialRender, ListCheck, MappedReturn, ParameterKind, ParameterSite, RangeWrite, RenderModule,
    RoleCheck, StaticRender, SubtreeCheck, VisitCheck, component_targets, host_changes,
    linked_renders, render_module, render_requests, static_renders,
};
pub mod contracts;
mod controls;
pub use controls::{ControlChecks, control_checks};
mod interactions;
pub use interactions::{InteractionChecks, interaction_checks};
mod jsx;
mod layout_identity;
mod lazy;
pub use jsx::{
    HelperCall, HelperLibrary, JsxComparison, JsxProject, PreservedOperation, PreservedTest,
    Receiver, Replacement, SiteBinding, lower_changes, lower_changes_with_helpers, lower_jsx,
};
pub use layout_identity::{LayoutEdit, LayoutIdentity, layout_identity};
pub use lazy::{LazyChecks, lazy_checks};
mod modules;
use modules::application::Imports;
pub use modules::application::{Application, Import, ModuleSource};
pub use modules::namespaces::{
    FunctionPlan, LoadingModule, LoadingPlan, NamespaceIndex, NamespacePair,
};
pub use modules::replay::{ReplayModule, replay_graph};
mod outputs;
mod probes;
pub use probes::{StringProbe, string_probe};
mod project;
pub use project::{Inventory as RouteInventory, ProjectFile, ProjectGraph, RouteIndex};
mod query;
pub use query::{
    QueryChain, QueryLoaders, QueryPages, QueryProjections, query_analysis, query_chain,
    query_projections,
};
mod guarded_calls;
pub use guarded_calls::{GuardedCalls, guarded_calls};
mod captures;
pub use captures::{CaptureSite, CaptureTrial, capture_trial};
mod dispatch;
mod records;
pub use dispatch::{
    AccessObservation, AccessSite, CallbackPlan, CallbackProbe, DispatchMode, DispatchSite,
    DispatchWitness, ExecTarget, RegExpKey, RegExpObservation, callback_plan, exec_targets,
    regexp_access, regexp_dispatch, regexp_observation,
};
mod scripts;
mod stderr;
pub use scripts::{ScriptSite, script_pair};
pub use stderr::{StderrSite, stderr_pair};
mod regexp;
pub use modules::{Comparison, Entry, lower_comparison, lower_locals};
pub use outputs::Shape;
use outputs::{Returned, returned};
use records::Reads;
pub use records::{Layout, Path, Slot, lower_records};
pub use regexp::{
    RegExpEquivalence, RegExpSite, regexp_intrinsic_equivalence, string_intrinsic_equivalence,
    unicode17_intrinsic_equivalence,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    JavaScript,
    TypeScript,
}

pub const SYNTAX_BUDGET: usize = 2048;

fn syntax_cost(source: &str) -> usize {
    let mut word = false;
    let mut cost = 0;
    for byte in source.bytes() {
        let next = byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$');
        if !(byte.is_ascii_whitespace() || word && next) {
            cost += 1;
        }
        word = next;
    }
    cost
}

fn parse_module<'a>(
    allocator: &'a Allocator,
    source: &'a str,
    grammar: SourceType,
) -> oxc_parser::ParserReturn<'a> {
    Parser::new(allocator, source, grammar)
        .with_options(oxc_parser::ParseOptions {
            parse_regular_expression: true,
            ..Default::default()
        })
        .parse()
}

#[doc = "# Errors\nRejects invalid emitted ECMAScript modules or oversized compiler output."]
pub fn validate_emission<'a>(
    modules: impl Iterator<Item = (&'a str, &'a str)> + Send,
) -> Result<(), String> {
    index_emission(modules, None)
}

#[doc = "# Errors
Rejects invalid emitted modules and requested route indexing beyond the resource budget."]
pub fn index_emission<'a>(
    modules: impl Iterator<Item = (&'a str, &'a str)> + Send,
    routes: Option<&mut RouteIndex>,
) -> Result<(), String> {
    index_runtime(modules, routes, None)
}

#[doc = "# Errors\nRejects invalid emitted modules or oversized runtime indexes."]
pub fn index_runtime<'a>(
    modules: impl Iterator<Item = (&'a str, &'a str)> + Send,
    mut routes: Option<&mut RouteIndex>,
    mut namespaces: Option<&mut NamespaceIndex>,
) -> Result<(), String> {
    std::thread::scope(|scope| {
        std::thread::Builder::new()
            .stack_size(256 * 1024 * 1024)
            .spawn_scoped(scope, move || {
                let mut allocator = Allocator::default();
                for (path, source) in modules {
                    if source.len() > 65536 {
                        return Err(format!("oversized emitted module at {path}"));
                    }
                    allocator.reset();
                    let parsed = parse_module(&allocator, source, SourceType::mjs());
                    if !parsed.diagnostics.is_empty() || parsed.fatal_error {
                        return Err(format!("invalid emitted syntax at {path}"));
                    }
                    let checked = SemanticBuilder::new_compiler().build(&parsed.program);
                    if !checked.diagnostics.is_empty() {
                        return Err(format!("invalid emitted module at {path}"));
                    }
                    if let Some(index) = namespaces.as_deref_mut() {
                        index.add(path, &parsed.program);
                    }
                    if let Some(index) = routes.as_deref_mut() {
                        index.add(path, source, &parsed)?;
                    }
                }
                Ok(())
            })
            .map_err(|error| error.to_string())?
            .join()
            .map_err(|_| "emission syntax validation failed".to_owned())?
    })
}

struct Binding {
    expression: Expr,
    nodes: usize,
    depth: usize,
}
type Env = BTreeMap<String, Rc<Binding>>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Intrinsics {
    None,
    MathMax,
    Numeric,
    StableMath,
}

impl Intrinsics {
    fn numeric(self) -> bool {
        matches!(self, Self::Numeric | Self::StableMath)
    }

    fn reserved(self) -> &'static [&'static str] {
        match self {
            Self::StableMath => &["Math", "Number", "Object", "undefined", "NaN", "Infinity"],
            Self::Numeric => &["Math", "Number", "undefined", "NaN", "Infinity"],
            Self::None | Self::MathMax => &["Math", "undefined", "NaN", "Infinity"],
        }
    }
}

pub struct Lowered {
    pub function: Function,
    pub start: u32,
    pub end: u32,
    pub helpers: BTreeMap<String, [u32; 2]>,
}

#[doc = "# Errors\nReturns an error for invalid syntax or constructs outside the supported expression language."]
pub fn lower(source: &str, language: Language, assume_math_max: bool) -> Result<Function, String> {
    let intrinsics = if assume_math_max {
        Intrinsics::MathMax
    } else {
        Intrinsics::None
    };
    Ok(lower_module(source, language, None, intrinsics)?.function)
}

#[doc = "# Errors\nReturns an error if the requested function cannot be resolved or lowered from the module."]
pub fn lower_module(
    source: &str,
    language: Language,
    name: Option<&str>,
    intrinsics: Intrinsics,
) -> Result<Lowered, String> {
    let draft = parse(source, language, name, intrinsics, false)?;
    draft.finish(None)
}

struct Draft {
    arity: usize,
    result: Returned,
    range: [u32; 2],
    state: State,
}

impl Draft {
    fn finish(self, layout: Option<&Layout>) -> Result<Lowered, String> {
        if self.state.reads.has_predicates() {
            return Err("string predicates require joint application lowering".into());
        }
        self.result
            .into_scalar()
            .and_then(|result| Self::component(self.arity, self.range, &self.state, result, layout))
    }

    fn component(
        arity: usize,
        range: [u32; 2],
        state: &State,
        result: Expr,
        layout: Option<&Layout>,
    ) -> Result<Lowered, String> {
        let (arity, result) = match layout {
            Some(layout) => (layout.slots().len(), layout.project(&result, &state.reads)?),
            None => (arity, result),
        };
        result.validate(arity, 1, &mut 4096, true)?;
        Ok(Lowered {
            function: Function { arity, result },
            start: range[0],
            end: range[1],
            helpers: state.helpers.clone(),
        })
    }
}

#[derive(Default)]
struct State {
    checks: Option<contracts::completion::Checks>,
    calls: usize,
    retained: usize,
    stack: Vec<String>,
    helpers: BTreeMap<String, [u32; 2]>,
    reads: Reads,
}

struct Context<'a> {
    intrinsics: Intrinsics,
    records: bool,
    body: &'a [Statement<'a>],
    scoping: &'a Scoping,
    imports: Option<&'a Imports>,
    state: RefCell<State>,
}

fn parse(
    source: &str,
    language: Language,
    name: Option<&str>,
    intrinsics: Intrinsics,
    records: bool,
) -> Result<Draft, String> {
    with_module(
        source,
        language,
        name.is_none() && !records,
        |program, scoping| draft(program, scoping, name, intrinsics, records, None),
    )
}

fn with_module<T: Send>(
    source: &str,
    language: Language,
    small: bool,
    lower: impl FnOnce(&oxc_ast::ast::Program<'_>, &Scoping) -> Result<T, String> + Send,
) -> Result<T, String> {
    let grammar = match language {
        Language::JavaScript => SourceType::mjs(),
        Language::TypeScript => SourceType::ts().with_module(true),
    };
    with_grammar(source, grammar, small, lower)
}

fn with_grammar<T: Send>(
    source: &str,
    grammar: SourceType,
    small: bool,
    lower: impl FnOnce(&oxc_ast::ast::Program<'_>, &Scoping) -> Result<T, String> + Send,
) -> Result<T, String> {
    parse_bounded(
        [source],
        grammar,
        small,
        SYNTAX_BUDGET,
        false,
        |[(program, semantic)]| lower(program, semantic.scoping()),
    )
}

fn parse_bounded<T: Send, const N: usize>(
    sources: [&str; N],
    grammar: SourceType,
    small: bool,
    budget: usize,
    index: bool,
    lower: impl for<'a> FnOnce(
        [(
            &'a oxc_ast::ast::Program<'a>,
            &'a oxc_semantic::Semantic<'a>,
        ); N],
    ) -> Result<T, String>
    + Send,
) -> Result<T, String> {
    if sources.iter().any(|s| s.len() > 65536) {
        return Err("source exceeds 64 KiB budget".into());
    }
    let cost = sources
        .iter()
        .map(|s| syntax_cost(s))
        .max()
        .unwrap_or_default();
    if cost > budget {
        return Err("source exceeds pre-parser syntax budget".into());
    }
    let parse = || {
        let allocator = Allocator::default();
        let mut programs = Vec::with_capacity(N);
        for source in sources {
            let parsed = parse_module(&allocator, source, grammar);
            if !parsed.diagnostics.is_empty() || parsed.fatal_error {
                return Err(format!("parse errors: {:?}", parsed.diagnostics));
            }
            programs.push(parsed.program);
        }
        let mut semantics = Vec::with_capacity(N);
        for program in &programs {
            let semantic = SemanticBuilder::new_compiler()
                .with_build_nodes(index)
                .build(program);
            if !semantic.diagnostics.is_empty() {
                return Err(format!(
                    "semantic syntax errors: {:?}",
                    semantic.diagnostics
                ));
            }
            semantics.push(semantic.semantic);
        }
        lower(std::array::from_fn(|i| (&programs[i], &semantics[i])))
    };
    if cost <= 96 && small {
        return parse();
    }
    std::thread::scope(|scope| {
        std::thread::Builder::new()
            .stack_size(if budget > SYNTAX_BUDGET {
                256 * 1024 * 1024
            } else {
                64 * 1024 * 1024
            })
            .spawn_scoped(scope, parse)
            .map_err(|error| error.to_string())?
            .join()
            .map_err(|_| "frontend failed".to_owned())?
    })
}

fn draft(
    program: &oxc_ast::ast::Program<'_>,
    scoping: &Scoping,
    name: Option<&str>,
    intrinsics: Intrinsics,
    records: bool,
    imports: Option<&Imports>,
) -> Result<Draft, String> {
    let declaration = if let Some(name) = name {
        select(&program.body, name)?
    } else {
        if program
            .directives
            .iter()
            .any(|d| d.directive != "use strict")
            || program.body.len() != 1
        {
            return Err("expected exactly one isolated function declaration".into());
        }
        program.body[0]
            .as_declaration()
            .ok_or("expected an isolated declaration")?
    };
    if let Some(value) = name.and_then(|n| imports?.constants.get(n)) {
        let span = declaration.span();
        return Ok(Draft {
            arity: 0,
            range: [span.start, span.end],
            state: State::default(),
            result: Returned {
                shape: Shape::Constant,
                normal: None,
                values: vec![Expr::Literal(*value)],
            },
        });
    }
    lower_target(
        program,
        scoping,
        name,
        intrinsics,
        records,
        Target::Declaration(declaration),
        imports,
    )
}

enum Target<'a> {
    Declaration(&'a Declaration<'a>),
    Function(&'a AstFunction<'a>),
    Arrow(&'a ArrowFunctionExpression<'a>),
}

fn lower_target(
    program: &oxc_ast::ast::Program<'_>,
    scoping: &Scoping,
    name: Option<&str>,
    intrinsics: Intrinsics,
    records: bool,
    target: Target<'_>,
    imports: Option<&Imports>,
) -> Result<Draft, String> {
    let draft = lower_completions(
        program,
        scoping,
        name,
        intrinsics,
        Mode::Standard(records),
        target,
        imports,
    )?;
    if draft.result.normal.is_some() {
        return Err("throw statements require correctness verification".into());
    }
    Ok(draft)
}

#[derive(Clone, Copy)]
enum Mode<'a> {
    Standard(bool),
    Contract(Option<&'a str>),
}

fn lower_completions(
    program: &oxc_ast::ast::Program<'_>,
    scoping: &Scoping,
    name: Option<&str>,
    intrinsics: Intrinsics,
    mode: Mode<'_>,
    target: Target<'_>,
    imports: Option<&Imports>,
) -> Result<Draft, String> {
    if name.is_some() {
        for &reserved in intrinsics.reserved() {
            if scoping.get_root_binding(reserved.into()).is_some() {
                return Err(format!("module shadows reserved name {reserved}"));
            }
        }
    }
    let span = match target {
        Target::Declaration(d) => d.span(),
        Target::Function(f) => f.span(),
        Target::Arrow(f) => f.span(),
    };
    let context = Context {
        intrinsics,
        records: matches!(mode, Mode::Standard(true)),
        body: &program.body,
        scoping,
        imports,
        state: RefCell::default(),
    };
    if let Some(name) = name {
        context.state.borrow_mut().stack.push(name.to_owned());
    }
    if let Mode::Contract(field) = mode {
        let mut checks = contracts::completion::Checks::default();
        checks.field = field.map(str::to_owned);
        context.state.borrow_mut().checks = Some(checks);
    }
    let (mut arity, mut result) = lower_declaration(target, &context, None)?;
    if let Some(checks) = context.state.borrow_mut().checks.as_mut() {
        if checks.field.is_some() {
            arity = 2;
        }
        checks.finish(&mut result, arity)?;
    }
    Ok(Draft {
        arity,
        result,
        range: [span.start, span.end],
        state: context.state.into_inner(),
    })
}

fn select<'a>(body: &'a [Statement<'a>], name: &str) -> Result<&'a Declaration<'a>, String> {
    let mut selected = None;
    for statement in body {
        let declaration = if let Statement::ExportDeclaration(export) = statement {
            &export.declaration
        } else {
            let Some(declaration) = statement.as_declaration() else {
                continue;
            };
            declaration
        };
        let found = match declaration {
            Declaration::FunctionDeclaration(f) => f.id.as_ref().is_some_and(|id| id.name == name),
            Declaration::VariableDeclaration(v) => v
                .declarations
                .iter()
                .any(|d| matches!(&d.id, BindingPattern::BindingIdentifier(id) if id.name == name)),
            _ => false,
        };
        if found && selected.replace(declaration).is_some() {
            return Err(format!("ambiguous top-level declaration {name}"));
        }
    }
    selected.ok_or_else(|| format!("no top-level function or variable named {name}"))
}

fn lower_declaration(
    target: Target<'_>,
    context: &Context<'_>,
    arguments: Option<Vec<Expr>>,
) -> Result<(usize, Returned), String> {
    let intrinsics = context.intrinsics;
    let target = match target {
        Target::Declaration(Declaration::FunctionDeclaration(f)) => Target::Function(f),
        Target::Declaration(Declaration::VariableDeclaration(v))
            if v.kind == VariableDeclarationKind::Const
                && !v.declare
                && v.declarations.len() == 1 =>
        {
            let decl = &v.declarations[0];
            if !matches!(&decl.id, BindingPattern::BindingIdentifier(id) if !intrinsics.reserved().contains(&id.name.as_str()))
            {
                return Err("function binding must be an identifier".into());
            }
            let Some(Expression::ArrowFunctionExpression(f)) = &decl.init else {
                return Err("expected synchronous arrow function".into());
            };
            Target::Arrow(f)
        }
        Target::Declaration(other) => {
            return Err(format!(
                "unsupported top-level syntax at {:?}",
                other.span()
            ));
        }
        other => other,
    };
    let (params, body, expression) = match target {
        Target::Function(f) if !f.r#async && !f.generator && !f.declare => {
            if f.id
                .as_ref()
                .is_some_and(|id| intrinsics.reserved().contains(&id.name.as_str()))
            {
                return Err("reserved function name".into());
            }
            (&f.params, f.body.as_deref(), None)
        }
        Target::Arrow(f) if !f.r#async => match &f.body {
            ArrowFunctionBody::FunctionBody(body) => (&f.params, Some(body.as_ref()), None),
            other => (&f.params, None, other.as_expression()),
        },
        _ => return Err("expected synchronous function".into()),
    };
    let arity = params.items.len();
    if arguments.is_none() {
        let nullable = context.nullable();
        if nullable && arity != 1 {
            return Err("nullable mode requires one receiver parameter".into());
        }
        let mut state = context.state.borrow_mut();
        state.retained = arity;
        state.reads = Reads::new(if nullable { 2 } else { arity });
    }
    let env = parameters(params, context, arguments)?;
    let result = if let Some(expression) = expression {
        returned(expression, &env, context, 0, &mut 0)?
    } else {
        let body = body.ok_or("missing function body")?;
        if !body.directives.is_empty() {
            return Err("directives unsupported".into());
        }
        Control { context, nodes: 0 }.block(&body.statements, env, 0)?
    };
    let mut remaining = 4096;
    for value in &result.values {
        value.validate(context.state.borrow().reads.len(), 1, &mut remaining, true)?;
    }
    Ok((arity, result))
}

fn parameters(
    params: &FormalParameters<'_>,
    context: &Context<'_>,
    arguments: Option<Vec<Expr>>,
) -> Result<Env, String> {
    if params.rest.is_some() || params.items.len() > 4 {
        return Err("rest parameters or more than four inputs unsupported".into());
    }
    if arguments
        .as_ref()
        .is_some_and(|args| args.len() != params.items.len())
    {
        return Err("helper arity mismatch".into());
    }
    let mut env = Env::new();
    let mut arguments = arguments.into_iter().flatten();
    for (i, p) in params.items.iter().enumerate() {
        let BindingPattern::BindingIdentifier(id) = &p.pattern else {
            return Err("parameter patterns unsupported".into());
        };
        if p.initializer.is_some()
            || !p.decorators.is_empty()
            || context.intrinsics.reserved().contains(&id.name.as_str())
            || env.contains_key(id.name.as_str())
        {
            return Err("default, reserved, decorated or duplicate parameter".into());
        }
        let expression = arguments.next().unwrap_or(Expr::Input(i));
        let (nodes, depth) = metrics(&expression);
        env.insert(
            id.name.to_string(),
            Rc::new(Binding {
                expression,
                nodes,
                depth,
            }),
        );
    }
    Ok(env)
}

impl Context<'_> {
    fn retain(&self, value: &Expr) -> Result<(usize, usize), String> {
        let mut state = self.state.borrow_mut();
        value.validate(state.reads.len(), 1, &mut 4096, false)?;
        let size = metrics(value);
        state.retained += size.0;
        if state.retained > 16_384 {
            return Err("retained local IR exceeds 16384 nodes".into());
        }
        if self.records || self.imports.is_some() {
            state.reads.retain(value);
        }
        Ok(size)
    }

    fn helper(
        &self,
        call: &CallExpression<'_>,
        env: &Env,
        depth: usize,
        nodes: &mut usize,
    ) -> Result<Expr, String> {
        let Expression::Identifier(id) = &call.callee else {
            return Err("indirect calls unsupported".into());
        };
        let name = id.name.as_str();
        let root = self
            .scoping
            .get_root_binding(id.name)
            .ok_or("unknown helper")?;
        let reference = id.reference_id.get().ok_or("unresolved helper")?;
        if self.scoping.get_reference(reference).symbol_id() != Some(root)
            || self
                .scoping
                .get_resolved_references(root)
                .any(oxc_semantic::Reference::is_write)
            || env.contains_key(name)
        {
            return Err(format!("shadowed or reassigned helper {name}"));
        }
        let imported = self.imports.and_then(|imports| imports.functions.get(name));
        if imported.is_some() != self.scoping.symbol_flags(root).is_import() {
            return Err(format!("unresolved or ambiguous helper {name}"));
        }
        if call.arguments.len() > 4 {
            return Err("unsupported helper signature".into());
        }
        let mut args = Vec::new();
        for arg in &call.arguments {
            let value = expr(
                arg.as_expression().ok_or("spread unsupported")?,
                env,
                self,
                depth + 1,
                &mut 0,
            )?;
            self.retain(&value)?;
            if imported.is_some() {
                self.state.borrow_mut().reads.require_scalar(&value);
            }
            args.push(value);
        }
        {
            let mut state = self.state.borrow_mut();
            if state.stack.is_empty() || state.stack.iter().any(|item| item == name) {
                return Err("recursive or unselected helper call".into());
            }
            if state.calls >= 32 || state.stack.len() > 8 {
                return Err("helper budget exceeded".into());
            }
            state.calls += 1;
            if let Some(function) = imported {
                return modules::application::instantiate(function, &args, depth, nodes);
            }
            state.stack.push(name.to_owned());
        }
        let declaration = select(self.body, name)?;
        {
            let mut state = self.state.borrow_mut();
            let span = declaration.span();
            state
                .helpers
                .insert(name.to_owned(), [span.start, span.end]);
        }
        let (_, mut result) =
            lower_declaration(Target::Declaration(declaration), self, Some(args))?;
        self.propagate(&mut result)?;
        self.state.borrow_mut().stack.pop();
        let result = result.into_scalar()?;
        let (size, height) = metrics(&result);
        *nodes += size - 1;
        if *nodes > 4096 || depth + height > 128 {
            return Err("expanded helper exceeds IR budget".into());
        }
        Ok(result)
    }
}

struct Control<'a, 'b> {
    context: &'a Context<'b>,
    nodes: usize,
}

impl Control<'_, '_> {
    fn arm(
        &mut self,
        statement: &Statement<'_>,
        env: Env,
        depth: usize,
    ) -> Result<Returned, String> {
        let statements = match statement {
            Statement::BlockStatement(block) => &block.body[..],
            _ => std::slice::from_ref(statement),
        };
        self.block(statements, env, depth)
    }

    fn block(
        &mut self,
        statements: &[Statement<'_>],
        mut env: Env,
        depth: usize,
    ) -> Result<Returned, String> {
        if depth >= 128 {
            return Err("control flow depth exceeds 128".into());
        }
        for (i, statement) in statements.iter().enumerate() {
            let rest = &statements[i + 1..];
            match statement {
                Statement::VariableDeclaration(v)
                    if v.kind == VariableDeclarationKind::Const && !v.declare =>
                {
                    for d in &v.declarations {
                        let BindingPattern::BindingIdentifier(id) = &d.id else {
                            return Err("binding pattern unsupported".into());
                        };
                        if self
                            .context
                            .intrinsics
                            .reserved()
                            .contains(&id.name.as_str())
                            || env.contains_key(id.name.as_str())
                        {
                            return Err("shadowing or duplicate local unsupported".into());
                        }
                        let value = expr(
                            d.init.as_ref().ok_or("missing initializer")?,
                            &env,
                            self.context,
                            0,
                            &mut 0,
                        )?;
                        let (nodes, depth) = self.context.retain(&value)?;
                        env.insert(
                            id.name.to_string(),
                            Rc::new(Binding {
                                expression: value,
                                nodes,
                                depth,
                            }),
                        );
                    }
                }
                Statement::ThrowStatement(t) if rest.is_empty() => {
                    let mut value =
                        returned(&t.argument, &env, self.context, depth, &mut self.nodes)?;
                    if value.shape != Shape::Scalar {
                        return Err("only primitive throws supported".into());
                    }
                    value.normal = Some(Expr::Literal(Value::Boolean(false)));
                    return Ok(value);
                }
                Statement::ReturnStatement(r) if rest.is_empty() => {
                    if let Some(expression) = &r.argument {
                        return returned(expression, &env, self.context, depth, &mut self.nodes);
                    }
                    self.nodes += 1;
                    return Ok(Returned::scalar(Expr::Literal(Value::Undefined)));
                }
                Statement::IfStatement(branch) if branch.alternate.is_none() || rest.is_empty() => {
                    self.nodes += 1;
                    let test = expr(&branch.test, &env, self.context, depth + 1, &mut self.nodes)?;
                    if self.context.records {
                        self.context.state.borrow_mut().reads.condition(&test);
                    }
                    let context = self.context;
                    let yes = context.guarded(&test, true, || {
                        self.arm(&branch.consequent, env.clone(), depth + 1)
                    })?;
                    let no = context.guarded(&test, false, || {
                        if let Some(other) = &branch.alternate {
                            self.arm(other, env, depth + 1)
                        } else {
                            self.block(rest, env, depth + 1)
                        }
                    })?;
                    return Returned::select(test, yes, no, &mut self.nodes);
                }
                _ => return Err(format!("unsupported statement at {:?}", statement.span())),
            }
        }
        Err("explicit return required on every path".into())
    }
}

fn decimal_power(binary: &oxc_ast::ast::BinaryExpression<'_>, intrinsics: Intrinsics) -> bool {
    intrinsics == Intrinsics::StableMath
        && binary.operator.as_str() == "**"
        && matches!(binary.left.without_parentheses(), Expression::NumericLiteral(n) if n.value.to_bits() == 10.0f64.to_bits())
}

fn member_read(
    expression: &Expression<'_>,
    env: &Env,
    context: &Context<'_>,
) -> Result<Expr, String> {
    let intrinsics = context.intrinsics;
    Ok(match expression {
        Expression::StaticMemberExpression(member)
            if intrinsics.numeric()
                && !member.optional
                && member.property.name == "NaN"
                && matches!(&member.object, Expression::Identifier(id) if id.name == "Number") =>
        {
            Expr::Literal(Value::number(f64::NAN))
        }
        Expression::StaticMemberExpression(member) if context.nullable() => {
            context.nullable_read(member, env)?
        }
        Expression::ChainExpression(chain) if context.nullable() => {
            let ChainElement::StaticMemberExpression(member) = &chain.expression else {
                return Err("only direct optional fields supported".into());
            };
            context.nullable_read(member, env)?
        }
        Expression::StaticMemberExpression(member) if context.records => {
            context.field(member, env)?
        }
        Expression::ComputedMemberExpression(member) if context.records => {
            context.index(member, env)?
        }
        Expression::ChainExpression(chain) if context.records => match &chain.expression {
            ChainElement::StaticMemberExpression(member) => context.field(member, env)?,
            ChainElement::ComputedMemberExpression(member) => context.index(member, env)?,
            _ => return Err("only static optional reads supported".into()),
        },
        _ => return Err(format!("unsupported expression at {:?}", expression.span())),
    })
}

fn expr(
    expression: &Expression<'_>,
    env: &Env,
    context: &Context<'_>,
    depth: usize,
    nodes: &mut usize,
) -> Result<Expr, String> {
    if depth >= 128 {
        return Err("expression depth exceeds 128".into());
    }
    if let Expression::ParenthesizedExpression(group) = expression {
        return expr(&group.expression, env, context, depth + 1, nodes);
    }
    reserve(expression, env, depth, nodes)?;
    let intrinsics = context.intrinsics;
    let mut child = |expression| expr(expression, env, context, depth + 1, nodes).map(Box::new);
    let result = match expression {
        Expression::NumericLiteral(n) => Expr::Literal(Value::Number(n.value.to_bits())),
        Expression::BooleanLiteral(right) => Expr::Literal(Value::Boolean(right.value)),
        Expression::StringLiteral(literal) => {
            let text = literal
                .value
                .as_str()
                .ok_or("unpaired surrogate in label")?;
            Expr::Literal(Value::String(text.to_owned().try_into()?))
        }
        Expression::StaticMemberExpression(_)
        | Expression::ComputedMemberExpression(_)
        | Expression::ChainExpression(_) => member_read(expression, env, context)?,
        Expression::NullLiteral(_) => Expr::Literal(Value::Null),
        Expression::Identifier(_) if context.receiver(expression, env) => {
            return Err("nullable receiver can only be read or checked for nullishness".into());
        }
        Expression::Identifier(id) => identifier(id, env, context)?,
        Expression::UnaryExpression(u)
            if u.operator.as_str() == "!" && context.receiver(&u.argument, env) =>
        {
            contracts::completion::nullish(&Expr::Input(0))
        }
        Expression::BinaryExpression(binary)
            if matches!(binary.operator.as_str(), "===" | "!==")
                && context.receiver(&binary.left, env) =>
        {
            let right = child(&binary.right)?;
            if !matches!(*right, Expr::Literal(Value::Null | Value::Undefined)) {
                return Err("nullable receiver comparison requires null or undefined".into());
            }
            Expr::Binary(
                BinaryOp::parse(binary.operator.as_str())?,
                Box::new(Expr::Input(0)),
                right,
            )
        }
        Expression::UnaryExpression(u) => {
            Expr::Unary(UnaryOp::parse(u.operator.as_str())?, child(&u.argument)?)
        }
        Expression::BinaryExpression(binary)
            if binary.operator.as_str() == "==="
                && let Expression::UnaryExpression(test) = &binary.left
                && test.operator.as_str() == "typeof"
                && matches!(&binary.right, Expression::StringLiteral(kind) if kind.value.as_str() == Some("number")) =>
        {
            Expr::Unary(UnaryOp::IsNumber, child(&test.argument)?)
        }
        Expression::BinaryExpression(binary) if decimal_power(binary, intrinsics) => {
            Expr::Unary(UnaryOp::PowerTen, child(&binary.right)?)
        }
        Expression::BinaryExpression(binary) => {
            let op = BinaryOp::parse(binary.operator.as_str())?;
            let left = child(&binary.left)?;
            let right = child(&binary.right)?;
            binary_expr(op, left, right, context)?
        }
        Expression::LogicalExpression(binary) => logical(binary, context, child)?,
        Expression::ConditionalExpression(choice) => {
            let test = child(&choice.test)?;
            let yes = context.guarded(&test, true, || child(&choice.consequent))?;
            let no = context.guarded(&test, false, || child(&choice.alternate))?;
            Expr::Select(test, yes, no)
        }
        Expression::CallExpression(call)
            if !call.optional
                && call.type_arguments.is_none()
                && matches!(call.callee, Expression::Identifier(_)) =>
        {
            context.helper(call, env, depth, nodes)?
        }
        Expression::CallExpression(call)
            if intrinsics != Intrinsics::None
                && !call.optional
                && call.type_arguments.is_none() =>
        {
            intrinsic(call, intrinsics, child)?
        }
        _ => return Err(format!("unsupported expression at {:?}", expression.span())),
    };
    if context.records {
        context.state.borrow_mut().reads.observe(&result);
    }
    Ok(result)
}
fn logical<'a>(
    binary: &'a oxc_ast::ast::LogicalExpression<'a>,
    context: &Context<'_>,
    mut child: impl FnMut(&'a Expression<'a>) -> Result<Box<Expr>, String>,
) -> Result<Expr, String> {
    let op = BinaryOp::parse(binary.operator.as_str())?;
    let left = child(&binary.left)?;
    let right = match op {
        BinaryOp::And | BinaryOp::Or => {
            context.guarded(&left, op == BinaryOp::And, || child(&binary.right))?
        }
        BinaryOp::Coalesce if context.state.borrow().checks.is_some() => {
            let test = contracts::completion::nullish(&left);
            context.guarded(&test, true, || child(&binary.right))?
        }
        _ => child(&binary.right)?,
    };
    Ok(Expr::Binary(op, left, right))
}
fn binary_expr(
    op: BinaryOp,
    left: Box<Expr>,
    right: Box<Expr>,
    context: &Context<'_>,
) -> Result<Expr, String> {
    if context.imports.is_some()
        && matches!(op, BinaryOp::StrictEqual | BinaryOp::StrictUnequal)
        && let (Expr::Input(i), Expr::Literal(Value::String(label)))
        | (Expr::Literal(Value::String(label)), Expr::Input(i)) = (&*left, &*right)
    {
        let flag = context.state.borrow_mut().reads.predicate(*i, *label)?;
        if op == BinaryOp::StrictEqual {
            Ok(flag)
        } else {
            Ok(Expr::Unary(UnaryOp::Not, Box::new(flag)))
        }
    } else {
        Ok(Expr::Binary(op, left, right))
    }
}

fn identifier(
    id: &oxc_ast::ast::IdentifierReference<'_>,
    env: &Env,
    context: &Context<'_>,
) -> Result<Expr, String> {
    Ok(match env.get(id.name.as_str()) {
        Some(binding) => binding.expression.clone(),
        None if let Some(value) = context
            .imports
            .and_then(|i| i.constants.get(id.name.as_str())) =>
        {
            let root = context
                .scoping
                .get_root_binding(id.name)
                .ok_or("missing constant binding")?;
            let reference = id.reference_id.get().ok_or("unresolved constant")?;
            if context.scoping.get_reference(reference).symbol_id() != Some(root) {
                return Err("constant is shadowed or not yet initialized".into());
            }
            Expr::Literal(*value)
        }
        None => match id.name.as_str() {
            "undefined" => Expr::Literal(Value::Undefined),
            "NaN" => Expr::Literal(Value::Number(f64::NAN.to_bits())),
            "Infinity" => Expr::Literal(Value::Number(f64::INFINITY.to_bits())),
            _ => return Err(format!("unbound identifier at {:?}", id.span)),
        },
    })
}

fn reserve(
    expression: &Expression<'_>,
    env: &Env,
    depth: usize,
    nodes: &mut usize,
) -> Result<(), String> {
    let binding = if let Expression::Identifier(identifier) = expression {
        env.get(identifier.name.as_str())
    } else {
        None
    };
    let added_nodes = binding.map_or(1, |binding| binding.nodes);
    if *nodes + added_nodes > 4096 {
        return Err("expanded IR exceeds 4096 nodes".into());
    }
    if binding.is_some_and(|binding| depth + binding.depth > 128) {
        return Err("expanded IR depth exceeds 128".into());
    }
    *nodes += added_nodes;
    Ok(())
}

fn intrinsic<'a>(
    call: &'a CallExpression<'a>,
    intrinsics: Intrinsics,
    mut child: impl FnMut(&'a Expression<'a>) -> Result<Box<Expr>, String>,
) -> Result<Expr, String> {
    let Expression::StaticMemberExpression(member) = &call.callee else {
        return Err("calls unsupported".into());
    };
    let Expression::Identifier(id) = &member.object else {
        return Err("unsupported callee".into());
    };
    if member.optional {
        return Err("optional access unsupported".into());
    }
    let mut arg = |i: usize| {
        child(
            call.arguments[i]
                .as_expression()
                .ok_or("spread unsupported")?,
        )
    };
    Ok(
        match (
            id.name.as_str(),
            member.property.name.as_str(),
            call.arguments.len(),
        ) {
            ("Object", "is", 2) if intrinsics == Intrinsics::StableMath => {
                Expr::Binary(BinaryOp::SameValue, arg(0)?, arg(1)?)
            }
            ("Math", "hypot", 2) if intrinsics == Intrinsics::StableMath => {
                Expr::Binary(BinaryOp::Hypot, arg(0)?, arg(1)?)
            }
            ("Math", "max", 2) => Expr::Binary(BinaryOp::Max, arg(0)?, arg(1)?),
            ("Math", "abs", 1) if intrinsics.numeric() => Expr::Unary(UnaryOp::Absolute, arg(0)?),
            ("Math", "floor", 1) if intrinsics.numeric() => Expr::Unary(UnaryOp::Floor, arg(0)?),
            ("Math", "round", 1) if intrinsics.numeric() => Expr::Unary(UnaryOp::Round, arg(0)?),
            ("Number", "isSafeInteger", 1) if intrinsics.numeric() => {
                Expr::Unary(UnaryOp::IsSafeInteger, arg(0)?)
            }
            ("Number", "isFinite", 1) if intrinsics.numeric() => {
                Expr::Unary(UnaryOp::IsFinite, arg(0)?)
            }
            _ => return Err("unsupported intrinsic or argument count".into()),
        },
    )
}

fn metrics(expression: &Expr) -> (usize, usize) {
    match expression {
        Expr::Literal(_) | Expr::Input(_) => (1, 1),
        Expr::Unary(_, operand) => {
            let (nodes, depth) = metrics(operand);
            (1 + nodes, 1 + depth)
        }
        Expr::Binary(_, left, right) => {
            let (left_nodes, left_depth) = metrics(left);
            let (right_nodes, right_depth) = metrics(right);
            (
                1 + left_nodes + right_nodes,
                1 + left_depth.max(right_depth),
            )
        }
        Expr::Select(test, left, right) => {
            let (test_nodes, test_depth) = metrics(test);
            let (left_nodes, left_depth) = metrics(left);
            let (right_nodes, right_depth) = metrics(right);
            (
                1 + test_nodes + left_nodes + right_nodes,
                1 + test_depth.max(left_depth).max(right_depth),
            )
        }
    }
}
