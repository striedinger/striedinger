# Parity Rust API

`parity-core` turns JavaScript or TypeScript source into **values, verification problems and evidence plans**. Use it when you need an interpreter, a custom solver driver or in-memory project analysis. For a complete verification result with time limits, replay and machine-readable diagnostics, run the `parity` binary from `parity-cli`.

The Rust API follows the workspace revision. Add `parity-core = { path = "../parity-core" }` under `[dependencies]` in a sibling crate. From the repository root, `cargo doc --locked -p parity-core --no-deps` generates the searchable reference at `target/doc/parity_core/index.html`. Run `cargo test --locked -p parity-core --doc` to check this example.

## Build correctness obligations

`contracts::lower_exports(source, language, intrinsics)` returns one lowering result per runtime export. Retain every error. On a `Routine`, `normal()` is the Boolean return condition, with `None` meaning every path returns. `value()` is the returned or thrown payload. `predicate()` rejects throwing declarations.

`Routine::obligations(requires, ensures, finite, baseline)` composes validated expressions by positional substitution. Use the same runtime domain on all jobs and pass each pair of `observed` and `expected` functions to `obligation`. All goals require equality except `Goal::PreconditionWitness`, which requires a replayed difference. A failed `Goal::BooleanPrecondition` invalidates the spec. See [contract and refinement semantics](../../parity-cli/docs/correctness.md).

`contracts::explore(step, initial, invariant, eventually)` accepts nonthrowing functions from `Routine::predicate()`. Inspect `graph.violation` first and require `graph.closed` before claiming success. The library returns the graph without external replay. The CLI additionally checks graph observations in Node.

For a `CompiledProject` with the framework startup profile, `project.application(intrinsics)` can isolate scalar checks after module initialization and static links have passed. Unknown imported values remain opaque. `Application::initialized_data(path)` maps proven non-callable exports to emitted binding byte offsets. `Application::only_initialized_data(path)` additionally requires that the inventory covers every runtime export. These are initialization facts only. Keep postconditions and finite-result requirements separate. See [client module semantics](../../parity-cli/docs/application-contracts.md#read-a-client-module-with-mixed-exports).

Use `Application::contract_exports(path)` with emitted path keys for linked modules. This resolves the scalar dependencies through the same cached linker used for comparison. `contracts::lower_nullable(source, language, intrinsics, field)` instead lowers unary functions with one nullable receiver to two scalar slots. Slot zero is null or undefined for absent receivers and any other modeled primitive for a present receiver. Slot one is the field. If `normal()` returns false, report a property access `TypeError` and ignore the payload.

For structured state, call `contracts::programs` on each module and pass references to the resulting programs into `contracts::Machine::build`. Each action is a triple of name, start program and optional resume program. Use a single start program for a reducer. The other arguments are the initializer and optional invariant and eventual goal. `machine.explore()` returns a `StateGraph` of configurations with shape-ordered values and a pending task mask. Each event includes its task index and Boolean tuple. When a task has a resume program, the corresponding bit toggles on each selection. Check closure and violations as above. [State examples and trust boundaries](../../parity-cli/docs/correctness.md#infer-reachable-values-and-certify-a-reducer) cover inference, replay and Lean artifacts.

## Inspect a single compiler output

`check_boundaries(config, &files, &manifests)` takes optional root config text, a complete map keyed by emitted ESM path and a package manifest map. Each `ProjectFile` carries its original source path and **emitted** JavaScript text. Use an empty manifest map without packages. With packages, use the empty key for the app and `__packages__/NAME` keys for direct package directories, with JSON manifest text as values. Supply authenticated inputs and validate compiler provenance separately.

Use `check_application(config, &files, &manifests, root_manifest)` to add the [application site checks](../../parity-cli/docs/application-contracts.md). Pass the root package manifest as optional JSON text. It must match the root entry when workspace manifests are supplied. The library returns site obligations. The CLI separately runs the scalar solver and selected reducer models before combining the verdicts.

To select the [React event contract](../../parity-cli/docs/application-contracts.md#trace-a-setter-from-a-caller-to-a-write), call `check_application_profile(config, &files, &manifests, root_manifest, true)`. It requires the supported React version in the app manifest. Pass `false` or use `check_application` for the default assumptions. Both trace direct positional callbacks. Only the event contract interprets callback props and HTML event fields.

For the standard profile use `check_application_with(config, &files, &manifests, root_manifest, options)`. Start with `ApplicationOptions::default()`, which disables every optional assumption. The fields are `react_events`, `standard_globals`, `standard_collections`, `browser_globals` and `closed_jsx`. Record these [assumptions](../../parity-cli/docs/application-contracts.md#follow-records-arrays-and-forwarded-props) alongside the result. For each module in `project.modules()`, `initialization()` returns the local and transitive startup statuses in that order. It returns `None` for boundary-only analysis. The caller decides whether to require closure. The CLI adds that policy and optional Lean replay.

Use `check_application_policy(config, &files, &manifests, root_manifest, options, policy)` with `ApplicationPolicy::default()` to reproduce the standard profile. Setting `policy.closed_collections` requires `options.standard_collections` and a complete inventory of consumers. Set `policy.startup` to `StartupPolicy::Closed` (default), `StartupPolicy::InitializedFramework` or `StartupPolicy::DeferredLoaders` according to the [host guarantees](../../parity-cli/docs/application-contracts.md#separate-host-initialization-from-application-code). The last variant includes both host assumptions. Serialize both policy and options with your evidence.

Set `ApplicationPolicy.closed_calls` only for an [audited application graph](../../parity-cli/docs/application-contracts.md#audit-exported-function-callers). It defaults to false and requires `immutable_data` and its prerequisites. Struct literals must include the new field or use `..ApplicationPolicy::default()`. The serialized project includes `caller_graph` only in this mode. Both the graph and policy participate in the CLI state binding.

For [dependency startup](../../parity-cli/docs/application-contracts.md#check-a-package-entry-without-executing-it), read the relative path returned by `Dependency::entry(manifest)` from an immutable package snapshot. Pass its exact UTF-8 content to `Dependency::inspect(manifest, source)`. Supply the resulting opaque values as the last argument of `check_application_dependencies(config, &files, &manifests, root_manifest, options, policy, &dependencies)`. Enable both standard globals and collections. The caller owns filesystem containment and runtime resolution. An `Ok` result can still contain unsupported startup or missing factory summaries. Inspect the serialized dependency evidence before relying on any individual obligation.

To resolve [external component namespaces and host links](../../parity-cli/docs/application-contracts.md#resolve-external-component-and-host-links), call `EsmInterface::inspect(manifest, subpath, read)` for each explicit package subpath. Supply a bounded, immutable, package-relative UTF-8 reader that rejects symlinks and path escapes. Pass the resulting slice and the runtime in `ApplicationLinks` to `check_application_links`. The separate `bundler_urls` and `node_builtins` switches default to false. Preserve the serialized interfaces and policy alongside any consumer verdict. No external code runs during inspection.

To include [production registrations](../../parity-cli/docs/application-contracts.md#check-react-registrations-at-startup), read the five UTF-8 files in `ReactRuntime::FILES` order from one immutable distribution. Use `ReactRuntime::inspect(files)` to validate the bytes and construct the opaque snapshot. Call `check_application_runtime(config, &files, &manifests, root_manifest, options, policy, ApplicationRuntime { dependencies: &dependencies, react: Some(&snapshot) })` with an initialized framework policy. The caller must establish the production binding and client conditions independently. `ApplicationRuntime::default()` supplies no external evidence.

Use `check_application_options(config, &files, &manifests, root_manifest, react_events, standard_globals)` to also control the [ECMAScript global assumption](../../parity-cli/docs/application-contracts.md#follow-a-value-across-modules). Both Boolean flags default to false in `check_application`. The globals flag covers recognized, unshadowed bindings in the app and packages. The React event flag covers the pinned app root only. Retain both values with serialized evidence. A state kind describes a completed write and makes no numerical, termination or whole-application claim.

The resulting `CompiledProject` exposes `modules()` with checks, total call counts and factory counts. Serialize it for requests and byte ranges. Require at least one obligation and inspect every status before approving a boundary policy. Use `application(intrinsics)` to reuse the same resolution for scalar export obligations. [CLI semantics](../../parity-cli/docs/boundaries.md) specify the trusted runtime, exclusions and result units.

Call `CompiledProject::transition_coverage()` to count indexed writes, unresolved reasons and unmapped sites. `check_state_trace(text, binding)` consumes UTF-8 [observations](../../parity-cli/docs/application-contracts.md#replay-completed-writes). The caller must independently derive the expected binding from the current trusted project, policy and compiler using the [CLI binding algorithm](../../parity-cli/src/correctness/project/certificate.rs). Never use a binding copied from untrusted trace input as the expected value. An `Ok` return can contain a conflict or violation. Check the nested status separately and retain the original static verdict.

### Resolve package requests

Call `CompiledProject::link_packages(manifests, assets, read)` once on a compiled application before serialization. Supply the original manifests by owner directory including the empty root key, and validated local asset SHA-256 values by source path. The scoped reader receives a package-relative path including the package name. Return `Ok(Some(text))` for a regular UTF-8 file, `Ok(None)` for absence or a directory, and `Err` on access failures. All reads must describe one immutable flat tree. The call consumes the project, caches reads and Oxc export tables within the run and leaves the scalar graph and startup decisions unchanged. See the [resolver and trust contract](../../parity-cli/docs/application-contracts.md#verify-package-and-asset-links).

## Inspect a pair of emitted graphs

`application_graph([&before, &after], &fixed_assets, false)` accepts two `BTreeMap<String, ProjectFile>` values keyed by normalized emitted JavaScript path and a shared `BTreeMap<String, String>` of exact non-module asset paths to SHA-256 digests. Store the exact source path in each `ProjectFile` and the emitted text in `text`. Validate the shared assets against both manifests first. The final parameter enables the additional bundler URL contract when true. For a separate choice of JSON loading policy, call `application_graph_with_host([&before, &after], &fixed_assets, ApplicationHost { bundler_urls: true, bundler_json: true })`. Both fields default to false. Only enable the assumptions your host satisfies. The original function always leaves `bundler_json` off.

The separate `application_graph_with_intrinsic_promises(files, fixed_assets, host)` entry point additionally enables the [discarded reaction contract](application-graph.md#verify-a-discarded-reaction). Use it only when the host satisfies those additional conditions. Both existing entry points leave this rule off.

`producer_effects([before_js, after_js])` accepts two emitted strict modules. It returns `Result<Option<ProducerEffects>, String>`. Serialize the plan with Serde for the export, spans, sample arguments and distinguishing host cases. An error signals parsing or analysis failure. `None` includes unsupported paths and matching trials. A forecast alone is insufficient for a verdict. The [CLI replay](application-graph.md#observe-an-async-producer) checks both emitted modules independently.

The serialized `patterns` map is a [compiler inventory](application-graph.md#find-repeated-changes) over initially unresolved pairs. Each row includes overlapping change kinds and up to eight matched direct export declarations. The library never promotes a syntax signal into a counterexample. The CLI separately runs the isolated language worker.

`application_inputs([original_js, candidate_js], &["price"])` returns bounded [input suggestions](application-graph.md#generate-inputs-for-branches) for direct emitted function declarations. Pass the ordered paired export names from the pattern inventory. Each entry in `vectors` has a `name` and a JSON `arguments` array. The `calls` vector contains up to six extra [call-derived hints](application-graph.md#follow-calls-from-an-export). Each `CallInput` pairs an `input` with an emitted module digest and ordered byte ranges of call expressions. Its serialized representation flattens the input into `name` and `arguments`. The `receivers` set contains pairs of export name and zero-based parameter slot used as method receivers. Each `PathQuery` in `queries` exposes a bounded `QF_LIA` fragment via `smt()`. Use a fresh solver scope for each. Pass the integers for `p0` through `p(width - 1)` in that order to `materialize()`. It checks width, value ranges and vector size, without checking satisfiability or JavaScript behavior. The `tuples` set contains possible imported (specifier, export) pairs for a separate synthetic host. Filter it against both graphs' combined external interface before use. Parse failures and budget limits can yield empty suggestions. This API does no execution and produces no verdict.

`ApplicationGraph` serializes both trees and a rule or gap for every module path. `unresolved` counts missing rules and `boundaries` counts blocked module instances. The library returns an analysis plan. The CLI additionally checks the source manifests, runs the pinned compiler and audits Lean. See the [composition rules and trust boundary](application-graph.md).

## Find a change in behavior

Changing `x || 100` to `x ?? 100` changes the meaning of zero. Both operators return an operand. The first takes the fallback when the left operand is falsy. The second takes it only for `null` and `undefined`.

```rust
use parity_core::{Domain, Language, Value, counterexamples, evaluate, lower, obligation};

fn main() -> Result<(), String> {
    let before = lower("const f = (x?: number) => x || 100;", Language::TypeScript, false)?;
    let after = lower("const f = x => x ?? 100;", Language::JavaScript, false)?;
    let zero = Value::Number(0.0_f64.to_bits());
    let old = evaluate(&before, &[zero])?;
    let new = evaluate(&after, &[zero])?;
    assert!(old.same_value(Value::Number(100.0_f64.to_bits())));
    assert!(new.same_value(zero));

    let inputs = [Domain::Modeled];
    let witnesses = counterexamples(&before, &after, &inputs)?;
    assert!(witnesses.iter().any(|args| args[0].same_value(zero)));

    let query = obligation(&before, &after, &inputs, 5_000)?;
    assert!(query.contains("(check-sat)"));
    Ok(())
}
```

`lower` takes source text, a parser mode and permission to assume the standard `Math.max`. Passing `false` keeps that assumption off. The annotation on `x` does not select a runtime domain. `Domain::Modeled` includes all binary64 numbers, booleans, null and undefined. The alternatives are `Number`, `NumberUndefined` and `Boolean`. Supply one domain per parameter, in order.

## Choose an entry point

| Function           | Inputs                                                                     | Result and limits                                                                                                                                                                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lower`            | Source, `Language`, `assume_math_max`                                      | A single `Function`. Inspect `arity()` and the expression tree via `result()`.                                                                                                                                                                                                                |
| `lower_module`     | Source, language, optional name, `Intrinsics`                              | A `Lowered` function, declaration range and helper ranges. Start with `Intrinsics::None`.                                                                                                                                                                                                     |
| `lower_comparison` | Two sources, two languages, optional name, intrinsics and record mode      | `Comparison::Single` or `Comparison::Exports`. Each export can fail independently. Inspect every entry before reporting coverage.                                                                                                                                                             |
| `evaluate`         | A function and exact-arity `&[Value]`                                      | A concrete result. Unsupported approximations and invalid inputs return an error.                                                                                                                                                                                                             |
| `counterexamples`  | Two functions and domains                                                  | Candidate input vectors from deterministic edge cases. An empty vector leaves the problem open.                                                                                                                                                                                               |
| `obligation`       | Two functions, domains and solver timeout in milliseconds                  | An SMT-LIB string asking whether the results can differ. The caller owns solver execution and resource limits.                                                                                                                                                                                |
| `prop_links`       | Two borrowed `BTreeMap<String, ProjectFile>` values in a two-element array | Optional inventory of candidate JSX binding proofs in emitted modules. `None` supplies no evidence. Inspect gaps, skipped inspections, truncation and [assumed expression calls](../../parity-cli/docs/api.md#read-expression-call-evidence). The CLI generates and checks the Lean artifact. |

Pass the original on the left and the candidate on the right. Source ranges are half-open UTF-8 byte offsets in the corresponding input. Emission analysis uses emitted JavaScript offsets. A TypeScript source map is a separate input to any editor navigation.

## Interpret results safely

- `Value::Number` takes a `u64` bit pattern. Use `f64::to_bits` and `f64::from_bits`. Use `same_value` for ECMAScript `Object.is` semantics, including equal NaNs and distinct signed zeros. `Value::String` represents a restricted return label and cannot be a scalar input.
- Propagate `Err` as a failed or unresolved check. Avoid dropping failed exports with `filter_map`. Narrow domains and enable intrinsics only when your boundary justifies them.
- A solver can assign an impossible result to an overapproximated operation such as `ToInt32`. Validate satisfiable models concretely. The CLI replays scalar witnesses in Node using code emitted from validated IR. Solver timeouts, unknown results and replay mismatches must stay unresolved.
- A checked IR theorem depends on the correspondence between the program and its IR. A slot map, for example, proves a claim about reads from corresponding environments. It cannot show that changed modules initialized those environments the same way.
