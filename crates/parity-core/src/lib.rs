#![doc = include_str!("../docs/api.md")]

pub mod async_exit;
mod certificate;
mod evaluation;
mod frontend;
pub mod promise;
mod semantics;
mod symbolic;
pub use certificate::{
    Certificate, MAX_BATCH_BYTES, MAX_PROOF_BATCH, PROOF_SOURCE_BYTES, SourceBinding, number_model,
    output_model, sha256,
};
pub use frontend::contracts;
pub use frontend::{
    AccessObservation, AccessSite, Application, ApplicationGraph, ApplicationHost,
    ApplicationInput, ApplicationInputs, ApplicationLinks, ApplicationOptions, ApplicationPolicy,
    ApplicationRuntime, ArrayCallback, ArrayComparison, ArrayComposition, ArrayForward,
    ArrayPatterns, AsyncExport, AsyncLibrary, BATCH_PROVIDER, BatchEffect, BatchEntry,
    BindingChange, BindingIdentity, CHOICE_RULE, CallGroupIdentity, CallInput, CallbackCheck,
    CallbackPlan, CallbackProbe, CallbackReplacement, CaptureSite, CaptureTrial, ChoiceChecks,
    ClosedBinding, CommentIdentity, Comparison, CompiledProject, ComponentTarget, Consumer,
    ConsumerPair, Continuation, ControlChecks, DataProps, Dependency, DiscardedReturns,
    DispatchMode, DispatchSite, DispatchWitness, ENTRY_GUARD, Entry, EsmInterface, EsmLinks,
    ExecTarget, FramePaths, FunctionPlan, GuardKind, GuardSite, GuardedBody, GuardedCalls,
    HelperCall, HelperLibrary, HostChange, Import, InitialRender, Initialization,
    InteractionChecks, Intrinsics, JoinPath, JsxComparison, JsxProject, KeyProbe, Language, Layout,
    LayoutEdit, LayoutIdentity, LazyChecks, LinkedReturns, ListCheck, LoadingModule, LoadingPlan,
    Lowered, MappedReturn, ModuleSource, NamespaceIndex, NamespacePair, NullRead, PANEL_RULE,
    PackageComparison, PackageEntry, PackageInitialization, PanelChecks, ParameterKind,
    ParameterSite, Path as RecordPath, PathQuery, PreservedOperation, PreservedTest,
    ProducerEffects, ProducerProbe, ProjectFile, ProjectGraph, PropLinks, QueryChain, QueryLoaders,
    QueryPages, QueryProjections, RESOURCE_RULE, RangeWrite, ReactRuntime, Receiver,
    RegExpEquivalence, RegExpKey, RegExpObservation, RegExpSite, RenderModule, RenderPath,
    Replacement, ReplayModule, ResourceCheck, RoleCheck, RouteIndex, RouteInventory, SYNTAX_BUDGET,
    ScriptSite, Shape, SiteBinding, Slot, StartupPolicy, StaticRender, StderrSite, StringProbe,
    SubtreeCheck, VisitCheck, application_graph, application_graph_with_host,
    application_graph_with_intrinsic_promises, application_inputs, array_callbacks, array_forward,
    async_export, batch_effects, batch_entries, binding_change, binding_identity,
    call_group_identity, callback_equivalence, callback_plan, capture_trial, check_application,
    check_application_dependencies, check_application_links, check_application_options,
    check_application_policy, check_application_profile, check_application_runtime,
    check_application_with, check_boundaries, choice_checks, choice_instance, choice_proof,
    comment_identity, compare_package, component_targets, compose_array_callbacks, continuations,
    control_checks, data_props, discarded_returns, esm_links, exec_targets, guarded_calls,
    host_changes, index_emission, index_runtime, initialization, interaction_checks,
    layout_identity, lazy_checks, linked_renders, linked_returns, lower, lower_changes,
    lower_changes_with_helpers, lower_comparison, lower_jsx, lower_locals, lower_module,
    lower_records, package_initialization, package_target, panel_proof, producer_effects,
    prop_links, query_analysis, query_chain, query_projections, regexp_access, regexp_dispatch,
    regexp_intrinsic_equivalence, regexp_observation, render_module, render_requests, replay_graph,
    resource_proof, script_pair, static_renders, stderr_pair, string_consumers,
    string_intrinsic_equivalence, string_probe, unicode17_intrinsic_equivalence, validate_emission,
};
pub use semantics::{
    BinaryOp, Domain, Expr, Function, Label, UnaryOp, Value, counterexamples, evaluate,
};
pub use symbolic::obligation;

pub const ECMA262_REVISION: &str = "7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1";
