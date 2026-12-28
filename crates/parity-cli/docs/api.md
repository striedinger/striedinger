# Command and JSON API

[Build the CLI](../README.md#build-from-source) · [Rust API](../../parity-core/docs/api.md) · [Proof walkthrough](#walk-through-a-jsx-proof) · [JSON consumer](#consume-a-report)

The command line is the integration interface for scripts, CI and coding agents. Invoke `parity` with an argument array, capture stdout as one JSON document and retain the process exit code. Each command defines its own observation. Select that observation before comparing two revisions.

## Choose a command

| Invocation                                                           | Question                                                                                               | Report schema                                                      |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `verify file.ts [--spec spec.ts] [--finite] [--nullable-field key]`  | Do supported calls return normally and satisfy the selected requirements?                              | [Correctness](correctness.md)                                      |
| `verify --root directory [--spec spec.ts] [--finite]`                | Which linked worktree modules meet the selected requirements?                                          | [Correctness](correctness.md#scan-a-git-worktree)                  |
| `verify --root DIR --compiler [--packages DIR] [--spec spec.ts]`     | Which emitted modules meet the selected scalar contract?                                               | [Compiler checks](boundaries.md)                                   |
| `verify --root DIR --application [--packages DIR] [options]`         | Do exports, framework sites, state updates and selected reducers meet their contracts?                 | [Application contracts and options](application-contracts.md)      |
| `verify --root DIR --boundaries [--packages DIR]`                    | Which local requests, JSX descriptors and selected parameter patterns meet their site contracts?       | [Boundary schema](../boundaries.schema.json)                       |
| `refine old.ts new.ts --spec spec.ts`                                | Does the change satisfy the requirement and preserve protected inputs?                                 | [Correctness](correctness.md#check-a-repair)                       |
| `model step.ts --spec spec.ts --boolean-actions [--infer] [--tasks]` | Does every reachable state satisfy the invariant and every stream reach the goal?                      | [Correctness](correctness.md#check-a-state-machine)                |
| `compare old.ts new.js`                                              | Does the primitive result agree? With multiple public functions, how does each matched export compare? | [Scalar](../result.schema.json) or [module](../module.schema.json) |
| `jsx old.tsx new.tsx`                                                | Do supported element descriptors and modeled interactions agree?                                       | [JSX](../jsx.schema.json)                                          |
| `check src dist`                                                     | Does each supported module match its emitted counterpart?                                              | [Build](../build.schema.json)                                      |
| `app before after`                                                   | Do exports agree when local dependencies are followed across directories?                              | [Application](../application.schema.json)                          |
| `check --against REV --root path`                                    | What happens across the Git application snapshots?                                                     | [Application](../application.schema.json)                          |
| `project before after`                                               | How do local resolution, project graph and reachable modules affect that comparison?                   | [Application](../application.schema.json)                          |
| `changes before after`                                               | Which source edits can the supported change rules discharge?                                           | [Changes](../changes.schema.json)                                  |
| `emission --application before after`                                | Can all paths compose under the [fixed ESM host](../../parity-core/docs/application-graph.md)?         | [Application graph](../application-graph.schema.json)              |
| `emission before after`                                              | Which differences survive the pinned TypeScript compiler profile?                                      | [Emission](../emission.schema.json)                                |
| `emission --runtime before after`                                    | Which emitted changes preserve the modeled runtime observations?                                       | [Runtime](../runtime.schema.json)                                  |
| `verify-proof certificate.json`                                      | Does the approved proof check again?                                                                   | [Result](../result.schema.json)                                    |
| `verify-batch --bind-sources a.json b.json`                          | Can the certificates be rechecked together against their files?                                        | [Batch](../batch.schema.json)                                      |

`project`, `changes`, `emission` and the `prove-*` commands also accept `--against REV [--candidate REV] [--root path]` in place of the two directories. The candidate defaults to the working tree. In CI pin both revisions, the root, the verifier revision and the approved arguments outside the candidate. A candidate-controlled baseline or assumption flag changes the question.

### Function options

| Option after the paths                                                       | Effect                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--function name`                                                            | Focus on one declaration. Omit for discovery. The resulting scope can be narrower than the module.                                                                 |
| `--domain number,boolean`                                                    | Supply one domain per parameter in order. Choices are `number`, `boolean`, `number-undefined` and `number-boolean-null-undefined`. The last is the scalar default. |
| `--assume-math-max`, `--assume-numeric-intrinsics` or `--assume-stable-math` | Enable one [intrinsic policy](../../parity-core/README.md#supported-subset). Review the additional trust in built-ins.                                             |
| `--assume-immutable-records`                                                 | Use the [restricted record model](../../parity-core/docs/records.md) for data with known access behavior.                                                          |
| `--emit-smt path`                                                            | Save the generated solver query to a fresh file when the solver path is used.                                                                                      |
| `--proof path`                                                               | Request a supported source-bound Lean certificate. A missing rule blocks proof generation.                                                                         |

To recheck a scalar certificate against particular source files use `verify-proof cert.json --original old.ts --candidate new.ts`. Add `--emit-lean fresh.lean` for a standalone artifact. A raw audited theorem such as `Bitwise.lean` has a different scope from a certificate bound to your two files.

### Tree and proof options

`emission --runtime --routes` adds route attribution. Routes identify candidate dependencies, without proving that a particular user interaction executes a change. Runtime assumptions are opt-in. Consult [the runtime model](../../parity-core/docs/emission.md) before using `--assume-data-props`, `--assume-array-intrinsics`, `--assume-local-esm`, `--assume-global-undefined`, `--assume-regexp-intrinsics` or `--assume-string-intrinsics` (optionally `=unicode-17`).

Use `prove-NAME --emit-lean fresh.lean before after` to generate and check a scoped artifact. Use `--check-lean existing.lean` instead to regenerate the expected obligation from those snapshots, compare bytes and recheck. The linked schemas specify each command's binding, coverage and resource fields.

| Observation                       | Commands                                                                                                                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Component inputs and UI decisions | [prove-props](../prop-proof.schema.json), [prove-choices](../choice-proof.schema.json), [prove-forms](../form-proof.schema.json), [prove-controls](../control-proof.schema.json), [prove-interactions](../interaction-proof.schema.json) |
| Rendering and server output       | [prove-hosts](../host-proof.schema.json), [prove-pages](../page-proof.schema.json), [prove-scripts](../script-proof.schema.json), [prove-stderr](../stderr-proof.schema.json)                                                            |
| Loading and registration          | [prove-loaders](../loader-proof.schema.json), [prove-registrations](../registration-proof.schema.json)                                                                                                                                   |

## Application contract options

Use the following order. Omit any optional switch whose assumptions cannot be established.

```text
parity verify --root DIR --application [--packages DIR] [--dependency DIR]...
  [--esm-interface DIR SUBPATH]... [--package-snapshot DIR] [--react-runtime DIR]
  [--react-events] [--standard-globals] [--standard-collections]
  [--browser-globals] [--bundler-urls] [--node-builtins] [--closed-jsx] [--closed-collections] [--immutable-data] [--closed-calls]
  [--framework-startup [--deferred-loaders]] [--require-initialization]
  [--assume-parameters FILE | --plan-state-guards [--state-hints FILE] [--guard-destructuring]]
  [--emit-lean FRESH_PATH | --check-lean EXISTING_PATH]
  [--state-trace FILE]
  [--boolean-reducer SOURCE SPEC]... [--spec SPEC] [--finite]
```

See [host and data assumptions](application-contracts.md#follow-records-arrays-and-forwarded-props) before enabling a switch. The [v1 schema](../application-contracts.schema.json) supports semantic models through `compiled-application-contracts-v62`. Supplying [dependency snapshots](application-contracts.md#check-a-package-entry-without-executing-it) requires both standard globals and collections and binds the manifest and entry hashes in `project.dependencies`. Reports use v61 by default. [Package and asset linking](application-contracts.md#verify-package-and-asset-links) selects v62, sets `policy.package_snapshot` and records `project.package_files` plus per-check `link` evidence. [Additional links](application-contracts.md#resolve-external-component-and-host-links) require explicit policy inputs. Check `project.interfaces` for package hashes and namespace declarations.

Models v61 and v62 [check the callers of an imported selector](application-contracts.md#check-the-callers-of-an-imported-selector). They also follow captured callbacks, nullable arguments and named DOM handlers. Regenerate certificates because the semantic model is part of the evidence binding. The v1 JSON layout is unchanged.

Models v59 and v60 [trace the origin of a field](application-contracts.md#trace-the-origin-of-a-field) through imported tables, JSX callbacks and React state replacements. They also distinguish the full regular expression match from optional captures. The JSON layout is unchanged. Regenerate evidence when switching models.

Models v57 and v58 [trace writes through lazy imports and stateful hooks](application-contracts.md#trace-a-write-through-a-lazy-import). The caller graph includes audited fulfillment callbacks. Recheck stored certificates against the new model.

Models v55 and v56 [follow fields across helper calls](application-contracts.md#check-writes-to-separate-objects), check fresh rows and selection keys, and resolve named calls from awaited imports. The v1 JSON layout is unchanged. Regenerate certificates after upgrading because the semantic model is part of the binding.

Models v53 and v54 [track recursive field reads and finite option keys](application-contracts.md#check-a-recursive-field). Under the browser contract, state and trace consumers can now receive `oscillator_node`, `stereo_panner_node`, `gain_node` and `audio_buffer_source`. Regenerate certificates after upgrading. These models retain the v1 report format.

Models v51 and v52 [trace returned methods, private caches and browser results](application-contracts.md#trace-a-write-back-to-its-producer). The state kind vocabulary adds `dom_node`, `canvas_context_2d`, `media_track`, `fetch_response` and `file`. Update exhaustive decoders and regenerate evidence with the same flags. The checked property covers the outer kind of completed writes. Exceptions, contents, identity and external effects are outside that property.

Models v49 and v50 [track reaching assignments and private stores](application-contracts.md#which-writes-can-a-read-observe) across local aliases, function parameters and closed callbacks. The state report keeps the same fields and identifies the model used to infer each result.

Models v47 and v48 [track guarded records, local methods and finite keys](application-contracts.md#trace-a-guarded-field-across-a-call). The JSON shape is unchanged. Consumers should key cached state facts and proof artifacts by the full semantic model and policy.

Models v45 and v46 [trace task inputs and fulfilled results](application-contracts.md#check-both-directions-of-a-task-callback) through functions stored on fresh records. The Lean theorem `incompatible` now quantifies over all completions retaining the recorded facts. Regenerate artifacts for the new model.

Models v43 and v44 [follow normal completion and direct callback arguments](application-contracts.md#trace-a-write-across-an-await). A new output kind, `class_instance`, describes an allocation through a supported base class. All such instances share this kind. It makes no promise about class identity, fields, methods or prototypes. Consumers with exhaustive kind switches need a case for this tag. The previous Lean tag numbers are unchanged. Regenerate the report and its certificate together.

Models v41 and v42 [track nullable values and mutations](application-contracts.md#trace-nullable-values-and-mutations). The state schema still reports one payload and, when applicable, one empty kind. Use `state.sources` to inspect allocation, alias and write ranges. Regenerate earlier evidence before replay.

Models v39 and v40 add [exported function caller analysis](application-contracts.md#audit-exported-function-callers). The default is `policy.closed_calls=false`. With `--closed-calls`, inspect `project.caller_graph` for indexed definitions and call sites. The `application_argument` evidence rule requires this policy. A caller set alone establishes no runtime kind.

Models v37 and v38 [follow a value across modules and JSX](application-contracts.md#follow-a-value-across-modules-and-jsx). Inspect `state.sources` for binding, argument, collection, prop, return and field ranges. For a selected row, inspect `state.transitions[].dispatch[].matched_row.sources` for the array producer and its caller. These use the existing v1 report format. Regenerate proof artifacts when the semantic model changes.

Models v35 and v36 [trace callback arguments and nullable state](application-contracts.md#trace-an-argument-back-from-a-callback).

Models v33 and v34 add [interprocedural state analysis](application-contracts.md#follow-a-write-across-function-boundaries). Existing application flags select the same policies. Inspect `state.sources` for caller, return and allocation evidence and `state.transitions` for the write outcomes. Regenerate certificates with the same compiler, source tree, dependencies and flags.

Models v31 and v32 add [state inference through callers, recursive arguments and callbacks](application-contracts.md#check-state-across-callers-and-callbacks). Nullable results reuse the existing `initial_payload` and `also_empty` fields. Artifacts containing accepted state tables now include a kernel-checked theorem for interleaved updates. Regenerate artifacts after a semantic model change.

Models v29 and v30 add [client module and data export evidence](application-contracts.md#read-a-client-module-with-mixed-exports). File and export statuses may include `MODEL_CHECKED` for normal initialization of non-callable data with framework startup and required initialization. Check `entries[].initialized_data`, `initialization.data_exports` and the module’s closure. Function results keep their separate solver statuses. [Eager computations](application-contracts.md#check-eager-computations) report local and imported call spans, imported binding offsets and the client directive span.

Models v27 and v28 add [nullable initial states](application-contracts.md#track-a-nullable-value-across-cache-hits), DOM elements and separate Intl constructor kinds. The [candidate report](application-contracts.md#recheck-state-and-destructuring-together) now includes `coverage`, `conflicts` and `arguments`. Pass `--guard-destructuring` after optional state hints to also check flat object argument guards. A module with argument edits alone has an empty `sites` array.

Models v25 and v26 retain [own field evidence across calls](application-contracts.md#follow-a-field-through-a-helper). Inspect `state.sources[].rule` for `argument`, `record_return`, `allocation`, `field` and policy-dependent `immutable_data` evidence. A `jsx_host` result with reason `forwarded_host_content` can list possible indirect callers. Check the component resolution verdict separately. Include the semantic model and policy when comparing reports across runs.

From v23 onward, the CLI supports [input guard plans](application-contracts.md#recheck-a-candidate-with-runtime-input-guards). Append `--plan-input-guards` after `--assume-parameters FILE`. The optional `input_guards` object binds the candidate snapshot, per-file edits and rechecked sites. Its `verified` and `remaining` counts partition the successful conditional checks. Candidate checks use emitted candidate offsets and omit parameter assumptions. The state binding covers the plan. The candidate may reject callers.

Models v21 and v22 add [conditional parameter analysis](application-contracts.md#which-checks-depend-on-function-inputs) and [row and return inference](application-contracts.md#follow-rows-and-normal-returns). When supplied, `policy.parameter_domains` contains the input file SHA-256 and module count. `parameter_analysis.verified` and `.violated` count only changed unsupported sites. Keep these counts separate from `coverage.sites`. The exit code and primary project always describe the baseline.

From v19 onward, [immutable dictionary and lazy prop evidence](application-contracts.md#follow-a-literal-key-through-a-lazy-component) requires `policy.immutable_data` and the standard globals, standard collections, closed JSX and closed collections policies. Inspect the `immutable_data` rule in `state.sources` and the reported assumptions before accepting a conditional result.

From v17 onward, [state producer evidence](application-contracts.md#prove-a-state-kind-from-its-producers) can include cycles between independently seeded slots. Follow `state.sources` with a visited set. Treat `state.transitions[].also_empty` as another possible output at that write. It must equal `state.initial_empty`. The new outer kinds are `function`, `data_view`, `image_bitmap`, `media_stream`, `audio_context` and `offscreen_canvas`. An app-level `MODEL_CHECKED` result still depends on every recorded host assumption.

A [matched row](application-contracts.md#check-a-selected-field-against-an-event) can supply a string write. Read `state.transitions[].dispatch[].matched_row` for the exact predicate and row sources. This evidence requires React events and both collection policies.

Place `--plan-state-guards` after the host and initialization flags, before proof and trace options. The optional [guard plan](application-contracts.md#plan-runtime-guards-for-unresolved-writes) reports `state_guards.sites` and `state_guards.writes` for a separate candidate. Each site exposes original conditions under `requires` and a separate reanalysis under `candidate`. An `input` condition concerns an argument. A [`result_of` condition](application-contracts.md#when-a-setter-leaves-its-function) concerns every normal result through a setter or assignment. `mode: "assignment"` checks one input. `mode: "pair"` checks both positions of a destructuring assignment, with the second site in `shared`. Edits with `mode: "setter"` wrap the setter reference, including a property name for shorthand fields. An unresolved `dispatch[].array_input` can yield a [receiver edit](application-contracts.md#check-a-receiver-in-a-separate-candidate) with `mode: "receiver"`. Its `shared` list identifies additional site and write ranges covered by that same edit. Count edits separately from sites. Proofs for a plan also include `guard_digest`.

The [callback guide](application-contracts.md#follow-a-callback-to-its-inputs) explains the new source rules and dispatch paths. See [state transitions](application-contracts.md#check-state-transitions) for per-write statuses, the snapshot binding and [trace input](../state-trace.schema.json). A supplied trace can block approval and cannot discharge an open static obligation.

The optional [React registration profile](application-contracts.md#check-react-registrations-at-startup) requires framework startup. Check `policy.react_runtime`, compare the hashes in `project.react_runtime` and inspect each `initialization.registrations` tuple. The [closed collection policy](application-contracts.md#trace-a-mapped-choice-into-a-setter) requires standard collections. The [framework startup profile](application-contracts.md#separate-host-initialization-from-application-code) records each assumed import and deferred registration. Since v8, `project.modules[path].initialization` carries local and transitive results. The optional initialization phase gates transitive success. A requested [Lean certificate](application-contracts.md#check-the-accepted-tables-in-lean) requires successful regeneration and kernel checking. Compare `proof_artifacts[0].binding` and `sha256` on replay. A partial certificate never makes a blocked phase pass.

## Gate every emitted module

`emission --application [--bundler-urls] [--bundler-json] [--assume-promise-intrinsics] [--artifacts OLD NEW [--build-inputs SHA256 [--signature KEY_HEX SIG_HEX]]]` accepts two directories or `--against REV [--candidate REV] [--root path]`. It emits [`parity.application-graph.v9`](../application-graph.schema.json). Use the archived [v1](../application-graph-v1.schema.json), [v2](../application-graph-v2.schema.json), [v3](../application-graph-v3.schema.json), [v4](../application-graph-v4.schema.json), [v5](../application-graph-v5.schema.json), [v6](../application-graph-v6.schema.json), [v7](../application-graph-v7.schema.json) or [v8](../application-graph-v8.schema.json) schema for old reports. Require exit 0, `PROVEN_EQUIVALENT`, the approved input snapshot hashes, the three approved host flags and any required artifact root digests. `graph.trees` is ordered original then candidate. Each module records requests, required names, inventory and blockers. `graph.modules` maps the path union to evidence. Operand and declaration ranges are half-open UTF-8 byte offsets into the emitted files. `expanded_side` identifies the longer statement form. `rules` records the checked Lean laws and their script digest. A failure can omit later stages. See [diagnostics and host contract](../../parity-core/docs/application-graph.md).

The flags precede the source inputs in the order shown. The two bundler contracts are independent. With `--artifacts`, require `artifacts.changed == 0`, both tree manifests and trusted provenance. A directory mismatch blocks success even when `coverage.unresolved == 0`. The list of differences is capped at 128. A scan failure can omit the manifests. A source witness remains a failure regardless of artifacts.

```sh
target/release/parity emission --application --bundler-urls --bundler-json --artifacts old/out new/out old/src new/src > report.json
jq '.status, .coverage, .artifacts, .counterexample' report.json
jq '.graph.consumption.sites[] | {caller, call, original, handler_alignment}' report.json
```

`graph.consumption` tracks direct imports from recognized await helpers in changed callers. `original` is nullable. Alignments describe syntax or an equivalent trailing undefined completion under the global undefined assumption. A site alone never closes an obligation. Check `truncated` and `skipped_modules` before counting matches. `promise_replay.trials` lists event and FIFO checkpoint pairs from fixed probes. For a direct exported forwarder, exit 1 and `NOT_EQUIVALENT` include `counterexample.site` as a zero-based index, its entry, export and a concrete trial. Other unsupported changes exit 2. Validate the schema, bind the inputs and rerun on the approved toolchain. Report fields are unauthenticated.

`intrinsic_promises` defaults to false. Only `--assume-promise-intrinsics` enables the [additional host assumptions and proof rule](../../parity-core/docs/application-graph.md#verify-a-discarded-reaction). A `graph.modules[path]` entry with `rule == "discarded_reactions"` records the private helper, its import range and the registrations. Each registration names the producer module, gives the original and candidate expression ranges and indicates whether a catch was attached. An unresolved producer still blocks the whole graph. The flag changes the signed policy. Pin it even when a comparison has no promise consumers.

For a closed export that changes between async and ordinary, exit 1 may instead include `counterexample.kind == "async_export"`. Inspect `entry`, `export`, `declaration.null_read`, `inputs`, `original` and `candidate`. This witness needs no forwarding site. `coverage.different` counts all witnessed modules, excluded from `coverage.unresolved`. Each witnessed module rule becomes `counterexample`. The other paths and blockers remain visible. `promise_replay.schedules` records the separate cancellation tests. `graph.consumption.sites[].reactions` is nullable and holds the handler and producer observations in original, candidate order. Conditional rules do not count toward approval.

### Read every confirmed difference

A v9 `NOT_EQUIVALENT` report has one primary `counterexample` and an array of `additional_counterexamples`. Each refers to a distinct original module. A forwarding or async boundary witness takes precedence. Up to four async producer and 512 language effect witnesses can also be present. Use the same code to inspect the first and subsequent entries.

```sh
jq '[.counterexample, .additional_counterexamples[]?] | map(select(. != null) | {entry, export, cases, registrations})' report.json
jq '. as $r | (.counterexample, .additional_counterexamples[]?) | .registrations[]? as $i | [$i, $r.graph.consumption.sites[$i].caller]' report.json
```

For `kind == "async_producer"`, the two `emitted_sha256` digests and `declarations` spans identify the export. Replay uses `inputs` and the same synthetic `host` and service `globals` on both sides of each case. Compare `original.events` and `candidate.events` in order, then their `completion`. `registrations` contains zero-based indices of static links. The report makes no claim about which callers execute. See the [example and host semantics](../../parity-core/docs/application-graph.md#observe-an-async-producer).

`producer_search` is present when the unresolved graph reaches this search. It counts eligible modules examined, parser or budget errors skipped, pairs forecast and pairs left unconfirmed by replay. `truncated` indicates remaining eligible modules beyond the search cap. Even a complete scan can omit unsupported paths or additional exports. An empty search cannot authorize a rewrite. For positive evidence, `plan.rewrite` can also be `try_result` or `catch_result`. The expanded side has the trailing Boolean return and the operand spans identify the moved literal.

### Inspect a language effect

`graph.patterns` maps initially unresolved paired paths with a recognized change to `kinds` and eligible `exports`. Export spans are ordered original then candidate. `asynchronous` describes the original and `modifier` records a change. Use the module decision to distinguish confirmed differences from remaining gaps.

```sh
jq '.language_search, .coverage' report.json
jq '.graph as $g | [$g.patterns | to_entries[] | select($g.modules[.key].rule == "unsupported") | .value.kinds[]] | group_by(.) | map({kind:.[0], paths:length})' report.json
jq '(.counterexample, .additional_counterexamples[]?) | select(.kind == "language_effect") | {entry, export, profile, arguments, call_path, receiver_slot, path_query_sha256, url_bases, tuple_bindings, prefix, original, candidate}' report.json
```

`language_search` counts overlapping patterns and distinct classified modules before replay. `scheduled` counts pairs sent for observation. `skipped` counts pairs with no usable target, closure or batch space. Earlier witnesses are excluded from scheduling. Inspect `failed_batches` and `truncated` before interpreting coverage. A completed search can miss differences.

`initialization_blocked` lists entries where module initialization failed on at least one side under every applicable external host that the probe could use. The worker skips further trials with that host for the pair. The default and tuple hosts have separate initialization checks. The worker does not reuse a realm between trials. A failure includes missing links, thrown initialization or pending jobs at entry. An interrupt is not a cached initialization result.

`call_search` counts pairs with novel interprocedural suggestions, the number of such vectors supplied to workers and the differences actually confirmed by the `flow` profile. Earlier probes can resolve a pair before all vectors run. An entry in `call_path` is a compiler hint, not a record of which calls executed. Use the [call analysis](../../parity-core/docs/application-graph.md#follow-calls-from-an-export) to interpret its limits.

For `kind == "language_effect"`, inspect the common `prefix` and first differing `original` and `candidate` events. `graphs` contains two maps of `local:` module IDs to emitted SHA-256. Resolve each suffix in the corresponding `graph.trees` snapshot. `externals` lists the synthetic package bindings. The worker and engine digests pin the replay implementation. The [host semantics and exclusions](../../parity-core/docs/application-graph.md#check-synchronous-events) apply.

Fixed profiles use the same recipe for each slot, with fresh objects per slot and `arguments: null`. Generated profiles carry the starting JSON vector in argument order. Apply the profile to reconstruct the actual inputs. A modifier observation only inspects the function object.

| Profile           | Input                                                                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `text`, `empty`   | The string `"a"` or `""`                                                                                                                                                                                                                                           |
| `record`, `array` | An empty ordinary object or `["a"]`                                                                                                                                                                                                                                |
| `tree`, `nested`  | Empty array proxy. Missing string fields produce `"a"` or a fresh nested proxy. `then` is undefined.                                                                                                                                                               |
| `port`            | Callable proxy. Iteration yields 1. Each string read logs the slot and key and returns a function whose `Symbol.toPrimitive` yields 1 for every hint. Calling it logs RegExp argument Unicode flags and the slot, then throws a private token.                     |
| `guided`          | Fresh JSON data generated from the [compiler's branch and property hints](../../parity-core/docs/application-graph.md#generate-inputs-for-branches).                                                                                                               |
| `reads`           | The same data with recursive proxies that record string property reads and their argument slots.                                                                                                                                                                   |
| `tuple`           | Plain generated data with the external imports listed in `tuple_bindings` returning a pair of the first argument and an inert function. Each binding is a specifier and imported name.                                                                             |
| `receiver`        | Replace only the zero-based `receiver_slot` in the vector with a [chainable callable proxy](../../parity-core/docs/application-graph.md#check-synchronous-events). Other profiles have a null slot.                                                                |
| `flow`            | Ordinary JSON vector derived from a local call chain. `call_path.module_sha256` identifies the emitted entry on one side and `call_path.calls` contains half-open UTF-8 byte ranges for successive call expressions in that file. Other profiles have a null path. |

For generated synchronous calls, `{"result":"-0"}` and `{"result":"0"}` differ. Number results use ECMAScript string conversion with a separate negative zero case. Booleans, null and undefined have their usual spelling. Strings have `result: "string"` with a `units` array of up to 64 UTF-16 code units. Longer strings, objects, BigInt, functions and symbols use the generic marker `"returned"`. Async settlement is outside this experiment.

The search schedules up to 512 pairs in 32 batches of at most 16, up to two workers concurrently. Each batch accepts 1 MiB encoded input. Each graph allows 32 local modules. A pair has at most 32 external modules, 64 named bindings per external, eight targets, six arguments per target and at most 66 trials. The first twelve slots use fixed profiles. Up to eight generated vectors of at most 2,048 encoded bytes each including the function name are shared by three further profiles. The receiver pass tries up to six export and slot pairs. Up to six more ordinary vectors follow local calls. For pairs still open, a second pass uses at most four fresh solver vectors across the three generated profiles plus up to six receiver trials. A reported difference also requires a reverse-order replay. Each context has a maximum 64 host events, 8 MiB heap, 256 KiB stack and 128 interrupt checks. Workers have a five second deadline and four CPU seconds per batch.

A `codec` event identifies construction of an opaque `TextEncoder` or `TextDecoder` in the [synthetic host](../../parity-core/docs/application-graph.md#check-synchronous-events). A constructor event says nothing about the encoded bytes. The host rejects attempts to encode or decode.

#### Inspect the search budget

`language_search.path_search` records the Z3 version when queried, `queries`, `unsat`, `failed`, novel `vectors`, affected `pairs`, `failed_replays` (second-pass batches) and `confirmed` differences. The CLI batches up to 12 incremental QF_LIA queries per process with a two-second deadline and a 128 MB Z3 memory limit. Each query has a 100 ms timeout and a 250,000 solver resource limit. A missing solver, invalid model or unknown result skips that suggestion. An unsatisfiable hint says nothing about JavaScript reachability. A non-null `path_query_sha256` hashes the UTF-8 query text returned by `PathQuery::smt()` before solver options and push/pop. It identifies the hint only. Reproduce a witness from its recorded modules, arguments, profile and host without rerunning Z3.

`url_pairs` counts scheduled pairs with a literal module URL in either static closure. With `--bundler-urls`, each graph can have up to 64 sites. In a witness, `url_bases` contains an original and candidate map keyed by local module ID. Each record binds the original emitted digest (`original`), substituted digest (`sha256`) and synthetic `base`. The first allowed URL dispatch records `{base,url}` and ends observation. See the [worker contract](../../parity-core/docs/application-graph.md#follow-worker-requests).

A module with `rule == "discarded_returns"` carries `discard.return_side` and paired helper use sites. That decision uses the [private-result law](../../parity-core/docs/application-graph.md#discard-a-private-helpers-result). It does not depend on sample agreement.

## Authenticate a build pair

Configure a trusted builder and pin its 32-byte Ed25519 public key in the calling gate. Keep both outside the candidate checkout. Prepare a trusted external manifest for the **pair** of builds covering revisions, dependencies, lockfiles, toolchains, commands and relevant host settings. Use its SHA-256 digest in lowercase hex. The verifier treats this digest as an opaque commitment.

```sh
parity=target/release/parity
inputs=$(sha256sum trusted-build-inputs.json | cut -d' ' -f1)
"$parity" emission --application --artifacts old/out new/out --build-inputs "$inputs" old/src new/src > unsigned.json
jq -ej '.attestation.payload' unsigned.json > pair.utf8
```

The first invocation deliberately exits 2 with `INCONCLUSIVE`. Check for an unsigned statement before extracting it. The signer must reconstruct or independently validate every field against its trusted inputs. Sign the exact UTF-8 bytes of `attestation.payload` using plain Ed25519, without a trailing newline. Do not sign an untrusted report just because it parses. The payload includes the domain `parity.build-pair.v1` and both ordered input and output commitments. Then rerun the same invocation with the pinned public key and the detached 64-byte signature, both lowercase hex.

```sh
"$parity" emission --application --artifacts old/out new/out --build-inputs "$inputs" --signature "$pinned_key" "$signature" old/src new/src > result.json
```

Require exit 0, `PROVEN_EQUIVALENT`, `attestation.verified == true`, the approved public key, digest, snapshots and policy. The CLI regenerates the statement from the current trees and verifies the signature before issuing a verdict. Changing the compiler, either snapshot, either artifact tree, the proof script or a host flag invalidates the signature. Both builds must also be byte-identical and the source comparison must pass. Omitting these optional flags requests a different policy. Enforce the invocation in trusted CI.

## Walk through a JSX proof

Suppose you want to move destructuring from the parameter list to the body of a component. Passing a fresh JSX config matters here. Other callers could pass `null` or objects with getters. This example uses a single direct caller and a guard that can skip rendering.

Run these commands from the repository root after [setup](../README.md#build-from-source).

```sh
work=$(mktemp -d)
mkdir "$work/before" "$work/after"
cat > "$work/before/button.tsx" <<'TS'
export function Button({ title }) {
  return title;
}
TS
cat > "$work/after/button.tsx" <<'TS'
export function Button(props) {
  const { title } = props;
  return title;
}
TS
cat > "$work/before/page.tsx" <<'TS'
import { Button } from "./button";
export function Page(data) {
  if (!data) return null;
  return <Button title={data.title} />;
}
TS
cp "$work/before/page.tsx" "$work/after/page.tsx"
parity prove-props --require-entry --emit-lean "$work/site.lean" "$work/before" "$work/after" > "$work/site.json"
parity prove-props --require-entry --check-lean "$work/site.lean" "$work/before" "$work/after"
```

Look in `binding.prop_links.analysis.matches[0]`. The two `entry` plans start after caller parameter initialization. They evaluate `!data` and proceed on the falsy branch, then read the JSX factory and tag. Only a reached call evaluates `data.title`. A throwing getter stops the operation. The production React config pass-through and corresponding entry states are assumptions. The theorem ends at the binding move and its shared continuation.

To start with the arguments passed to `Page`, recheck the same artifact under the initialization policy. The flag selects which evidence is required. It does not change the theorem.

```sh
parity prove-props --require-initialization --check-lean "$work/site.lean" "$work/before" "$work/after" > "$work/inputs.json"
python3 - "$work/inputs.json" <<'PY'
import json, sys
with open(sys.argv[1]) as source:
    report = json.load(source)
site, = report["binding"]["prop_links"]["analysis"]["matches"]
init = site["initialization"]
print(report["require_initialization"], init["remaining_fragments"])
print(init["plans"][0]["parameters"])
PY
```

Expect `True 0` and one `single` binding with the identifier range of `data`. With no arguments, `data` is `undefined` and the guard bypasses the call. With an object, the config reads the property only after the guard. For a destructured parameter such as `{title = "Home"}`, a missing argument throws before body entry. A missing property on an object uses the default. Passing `{title: null}` preserves `null`.

Now move the declaration by inserting an unrelated export before it. Both copies of `Page` still read the same parameter in their own function.

```sh
echo 'export const version = 2;' > "$work/after/page.tsx"
cat "$work/before/page.tsx" >> "$work/after/page.tsx"
parity prove-props --emit-lean "$work/moved.lean" "$work/before" "$work/after" > "$work/moved.json"
python3 - "$work/moved.json" <<'PY'
import json, sys
with open(sys.argv[1]) as source:
    report = json.load(source)
site, = report["binding"]["prop_links"]["analysis"]["matches"]
print(report["status"], report["application_status"])
print(site["evaluation"], site["slot_map"]["pairs"])
PY
```

Expect `mapped_bindings`. Each pair records the original and candidate identifier ranges in `slots` and the enclosing declaration ranges in `declarations`. All offsets use half-open UTF-8 byte ranges in **emitted JavaScript**. The new export changes the module surface. A proof about the selected call cannot approve that change.

| Site evidence     | What must already correspond                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paired_values`   | The field results and spread choices after evaluation                                                                                                                                                                                                              |
| `from_bindings`   | The lexical bindings and state before the config. An optional `entry` plan moves the starting point to caller body entry, with explicit assumptions for each unmodeled fragment.                                                                                   |
| `mapped_bindings` | The state before the config and the transitions for each mapped read, including identity, captures and throws. Lean checks the mapping and evaluation. An optional `initialization` proof derives local reads with a separate assumption for the intervening code. |
| `caller_flow`     | Caller arguments, external state and named import behavior. Inspect the two `flow` inputs and the ordered `entry` actions.                                                                                                                                         |

By default the proof can cover a subset of references. Choose one policy before the artifact flag. Apply the intended policy on recheck, even when the artifact came from another machine.

| Policy                     | Requirements for success                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `--require-arguments`      | `from_bindings` everywhere with no recorded gaps or skipped inspections                                                                       |
| `--require-entry`          | All argument checks and an `entry` path with no opaque actions after caller parameter initialization                                          |
| `--require-initialization` | All argument checks, a binding plan on both sides and zero fragments on the path after modeled initialization                                 |
| `--require-linked-calls`   | All initialization checks, at least one initializer call, linked bodies for all of them and no assumed non-JSX caller calls or deferred calls |
| `--require-flow`           | Every observed site has a complete `flow` proof, including parameter binding and earlier effects, with no gaps or skipped inspections         |

The entry and initialization policies answer different questions. A leading `const {active} = useState()` can be a fragment for `entry` and a modeled binding for `initialization`. An unsupported parameter default can block initialization even when the body path is complete. Reports set `require_arguments` for both path policies and for linked calls. When `remaining_fragments` is missing on a mapped initialization, the entire remainder is an assumption. These four policies reject mapped matches. The independent `--require-flow` policy accepts a changed caller or a mapped match only with a separate checked path from arguments. Its report sets `require_flow` and leaves the other policy flags false. Callers outside the scan remain outside these guarantees. See [the exact discovery rules](../../parity-core/docs/emission.md#prove-the-binding-move-for-a-particular-jsx-caller).

### Check a changed caller

Use the `button.tsx` files from the walkthrough. This change renames a local, rewrites a property read and changes a parameter's layout. The JSX element itself stays the same.

```sh
cat > "$work/before/page.tsx" <<'TS'
import { Button } from "./button";
export function Page({ item, enabled = true }) {
  const info = item.details;
  if (!enabled) return null;
  const title = info.title;
  return <Button title={title} />;
}
TS
cat > "$work/after/page.tsx" <<'TS'
import { Button } from "./button";
export function Page({ item, enabled = true, }) {
  const details = item["details"];
  if (!enabled) return null;
  const title = details.title;
  return <Button title={title} />;
}
TS
parity prove-props --require-flow --emit-lean "$work/flow.lean" "$work/before" "$work/after" > "$work/flow.json"
parity prove-props --require-flow --check-lean "$work/flow.lean" "$work/before" "$work/after" > "$work/rechecked.json"
python3 - "$work/rechecked.json" <<'PY'
import json, sys
with open(sys.argv[1]) as source:
    report = json.load(source)
site, = report["binding"]["prop_links"]["analysis"]["matches"]
print(report["status"], site["evaluation"])
print([a["role"] for a in site["entry"][0]["actions"]])
PY
```

Expect `PROVEN_EQUIVALENT caller_flow` followed by `declaration, falsy, declaration, factory, tag`. The `details` getter runs even when `enabled` is false. Moving the first declaration below the guard can suppress an exception or an effect. That change fails the flow policy.

`flow[0]` and `flow[1]` describe the original and candidate parameters and live imports. Each `entry` records earlier effects, guards and stores. The `arguments` plans describe the selected configs. Lean checks each read against the bindings available at that point. An earlier error stops execution. A bypass ends the observation before the skipped arm runs. For example, changing `return null` to `return 1` on that arm is outside this proof. Use `application_status` for the separate application verdict.

### Follow a destructured value

With the same button files, use this caller on both sides. Change only the button implementation from the walkthrough.

```tsx
import { Button } from "./button";

export function Page(items) {
  const handler = submit;
  const [title, , detail] = items;
  async function submit() {
    return detail;
  }
  return <Button title={title} onClick={handler} />;
}
```

Run `prove-props --require-flow` with a fresh artifact path. Inspect `entry[0].actions` on the matched site. The first operation is `hoist` because `submit` exists before the first statement. The next operation stores that value in `handler`. The `iterate.slots` list contains the spans for `title` and `detail` with a JSON `null` for the skipped element. This marker consumes a step without binding a name. Compare the first span to the read for the title prop. Even if that read is unchanged, an error closing the iterator can prevent the button from being reached.

The [iterator and declaration model](../../parity-core/docs/emission.md#prove-the-binding-move-for-a-particular-jsx-caller) assumes the same runtime behavior on each side. It checks allocation of `submit` even if the enclosing module changes, provided the declaration and its captured bindings match. It excludes invocation, including indirect invocation during initialization. Changing the body, using a rest pattern or adding an element default blocks this flow proof. A weaker site proof can still succeed, so keep the policy flag when checking the artifact.

### Check a closure after moving its caller

Keep the page above on both sides. Insert `export const version = 2;` before the candidate page function and run the same flow command with a fresh path. The binding spans shift. In `binding.prop_links.analysis.matches[0]`, inspect `capture_layout[0]` for the original and `capture_layout[1]` for the candidate.

1. Find `submit` in `functions`. Compare its `code_sha256` and inspect `captures`. The target of `detail` is a `local` span.
2. Find the matching `slot` in that side's `locals`. The `kind` is `constant`. The zero-based `index` counts body statements for constants and functions, or parameters for a parameter binding. The `offset` locates the identifier inside its declaration in UTF-8 bytes.
3. Compare the origins across sides. Swapping `title` and `detail` in the pattern changes the captured position even if the function text stays identical. The flow policy blocks that edit. For an imported target, changing the source module or export also invalidates the layout.

For a `module` target, compare the emitted declaration hash and the identifier offset within it. A top-level function can read a changed dependency even when the declaration is identical. Correspondence of the external environment is an assumption.

A layout can be present without `flow`. It says which binding a function captures, leaving the binding's runtime value and later invocation open. Check `flow` separately when you need the path from caller arguments. Neither field certifies an event handler's behavior. Regenerate older artifacts for the v14 nested report.

### Find the first caller flow blocker

Use a `prove-props` report, including one blocked by `--require-flow`. This example lists unresolved pairs and the original and candidate path diagnostics.

```sh
jq '.binding.prop_links.analysis.matches[] | select(.flow_blocker) |
    {caller, flow_blocker, sides: [.sites[] | {call, entry_status}]}' proof.json
```

Each match has either `flow` or `flow_blocker`. A blocker records the first unsuccessful check. The report does not assert that the two programs differ.

| Blocker                               | What to inspect                                                                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `missing_entry`                       | Check each site's `entry_status.kind`. A `source` range is a half-open UTF-8 byte span in the emitted caller. A missing layout points at the first declaration requiring it. |
| `capture_mismatch` or `capture_slots` | Compare function text and lexical origins. Check that captured caller cells belong to corresponding slots.                                                                   |
| `path_shape` or `action_mismatch`     | Compare the exported function, ordered effects, branches, stores and reads leading to the config.                                                                            |
| `missing_inputs` or `input_mismatch`  | Check parameter patterns, supported binding origins, live imports and limits on both sides.                                                                                  |
| `fragment`                            | An earlier operation needs an assumed transition. Inspect `entry[].actions` when a shared path is available.                                                                 |
| `config_mismatch`                     | The config reads did not resolve to the same expressions under the derived slot map.                                                                                         |

`planned` describes one side only. Even a pair of planned paths may diverge or contain fragments. An `effect` action discards an expression statement's normal result, retains effects and stops on a throw. For `const state = read()` from a named import, `operation.call.callee.read` identifies the live import slot. Each such flow step assumes matching call behavior. Look for separate body evidence under `initialization`. Neither registration of a callback nor allocation of its closure verifies its future behavior.

### Read expression call evidence

In `parity.prop-proof.v14`, inspect each object under `binding.prop_links.analysis.matches`. For a prop such as `title={format(data.title, [active && data.detail])}`, the first field's `arguments[0][0].field.value.call` records the original call. Use `arguments[1]` for the candidate.

| Field                      | Meaning                                                                                                               |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `call.slot`                | Half-open UTF-8 byte range of the callee binding in emitted JavaScript                                                |
| `call.binding`             | Imported `specifier` and `export` after resolving any local alias                                                     |
| `call.arguments`           | Expressions in source order. An `array` contains its element plans. A `logical` node carries `op`, `left` and `right` |
| `assumed_expression_calls` | Count on the match of render-time non-JSX calls in the config and recorded caller path, counted once across the pair  |

The count includes calls on both sides of a conditional, even when only one branch can run. It is absent for `paired_values`. A zero count says nothing about opaque fragments, zero-argument initializer steps, implicit getter calls or operations inside linked helpers. Inspect `initialization.plans[].declarations[].link` separately. The `--require-linked-calls` policy rejects a positive count. Other policies can prove agreement under corresponding external behavior. No policy here checks an installed package's implementation.

The evaluator reads the function before either argument. A thrown `title` getter stops the array evaluation and the call. A falsy `active` skips the `detail` getter and supplies that falsy value in the array. Changing `&&` to `??` changes which inputs read `detail`. The proof rejects this edit without presuming a runtime type for `active`.

### Diagnose an expression gap

First inspect `sites[0].config_lowered` and `sites[1].config_lowered`. A false value means the compiler could not lower that version within the supported subset and budgets. Two true values with `evaluation: "paired_values"` mean that both expressions lowered but the comparison still assumes matching field values. Check the enclosing declarations and paths. A `flow` field is the stronger evidence that starts at caller arguments.

For ``title={`${user?.name}: ${format(count)}`}``, the `template` plan evaluates `user?.name` once, converts that result to a string, then evaluates `format(count)`. If conversion throws, the call never happens. A method such as `formatter.format(count)` additionally records its receiver. Neither call implies that Parity verified the implementation of `format`.

| Counter                    | What to review                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `assumed_expression_calls` | Imported, local, global and method calls during evaluation, excluding JSX factories                     |
| `assumed_coercions`        | Template substitutions, computed lookups and arithmetic or relational operations that may run user code |
| `deferred_calls`           | Calls recorded inside callbacks with a modeled body                                                     |
| `allocation_only`          | Functions whose creation and captures are modeled while execution remains outside the proof             |

These are static counts, including untaken branches. `--require-linked-calls` rejects a nonzero value in any row. Even a zero count leaves getters and other [documented transitions](../../parity-core/docs/emission.md#prove-the-binding-move-for-a-particular-jsx-caller) as assumptions.

### Follow a deferred callback

Consider a handler that reads a property when the user clicks Save. Reuse the two `button.tsx` files from the walkthrough and replace both pages.

```sh
cat > "$work/before/page.tsx" <<'TS'
import { Button } from "./button";
export function Page(save, data) {
  return <Button title="Save" onClick={function submit(event) {
    return save(data.value, event);
  }} />;
}
TS
cp "$work/before/page.tsx" "$work/after/page.tsx"
parity prove-props --require-initialization --emit-lean "$work/handler.lean" "$work/before" "$work/after" > "$work/handler.json"
python3 - "$work/handler.json" <<'PY'
import json, sys
with open(sys.argv[1]) as source:
    site, = json.load(source)["binding"]["prop_links"]["analysis"]["matches"]
handler = site["arguments"][0][1]["field"]["value"]["closure"]
print(handler["name"], handler["arity"], site["closures"], site["deferred_calls"])
print(handler["captures"], handler["body"])
PY
```

Expect `submit 1 1 1`. During rendering the function captures the bindings of `save` and `data`. Neither the getter nor the call runs. At invocation, local index 0 holds `event`, index 1 reads the first captured binding and index 2 reads the second. The body resolves `save` before getting `data.value`. If the getter throws, it never calls `save`. Otherwise `returns: true` forwards the result. An expression statement or outer `void` discards a successful result and still propagates exceptions.

The `captures` array contains emitted declaration ranges in first-use order. `code_sha256` binds the exact emitted function text, so even an innocuous edit can block this rule. `closures` and `deferred_calls` count syntax occurrences across the config and recorded entry actions, once per pair. The linked-call policy requires zero deferred calls. The [closure model](../../parity-core/docs/emission.md#prove-the-binding-move-for-a-particular-jsx-caller) assumes corresponding live cells and external effects. This proof cannot tell whether a browser dispatches an event or a save succeeds.

### Check an imported initializer

A page can call a helper before it creates a JSX element. Even when both pages still say `read()`, an edit in `state.ts` can change the title. Use the two `button.tsx` files from the walkthrough above. This example replaces both copies of `page.tsx` in that temporary directory.

```sh
cat > "$work/before/page.tsx" <<'TS'
import { Button } from "./button";
import { read } from "./state";
export function Page() {
  const { title } = read();
  return <Button title={title} />;
}
TS
echo 'export function read() { return { title: 1 }; }' > "$work/before/state.ts"
cp "$work/before/page.tsx" "$work/after/page.tsx"
cp "$work/before/state.ts" "$work/after/state.ts"
parity prove-props --require-linked-calls --emit-lean "$work/calls.lean" "$work/before" "$work/after" > "$work/calls.json"
parity prove-props --require-linked-calls --check-lean "$work/calls.lean" "$work/before" "$work/after" > "$work/checked.json"
echo 'export function read() { return { title: 2 }; }' > "$work/after/state.ts"
if parity prove-props --require-linked-calls --check-lean "$work/calls.lean" "$work/before" "$work/after" > "$work/changed.json"; then
  exit 1
else
  test "$?" -eq 2
fi
python3 - "$work/checked.json" "$work/changed.json" <<'PY'
import json, sys
for path in sys.argv[1:]:
    with open(path) as source:
        report = json.load(source)
    site, = report["binding"]["prop_links"]["analysis"]["matches"]
    declaration, = site["initialization"]["plans"][1]["declarations"]
    link = declaration["link"]
    print(report["status"], link.get("unresolved") or link["linked"]["module"])
PY
```

Expect `PROVEN_EQUIVALENT state.js` followed by `UNSUPPORTED different_body`. A changed body blocks this proof. Establishing that the difference reaches an application observer requires further work. Rechecking the old artifact under the weaker initialization policy also fails because the snapshot changed. A fresh proof under that weaker policy can still succeed by assuming the two calls behave alike. The example violates that assumption. Require linked calls when verifying helper changes.

Each v7 declaration has a `link`. On success, `linked` contains the resolved emitted module, SHA-256, function byte range and body plan. Otherwise `unresolved` identifies a resolution problem, a different target, missing source, an unsupported provider, a different body or an exhausted budget. Check `require_linked_calls` on the result before relying on this policy. It implies `require_initialization` and `require_arguments` and requires at least one initializer call. It does not verify package implementations, including React hooks, or module startup. [Read the supported helper forms and assumptions](../../parity-core/docs/emission.md#prove-the-binding-move-for-a-particular-jsx-caller).

## State evidence

Use [`model`](correctness.md#check-a-state-machine) with `--emit-lean fresh.lean` or `--check-lean existing.lean` for a checked finite-graph certificate. When `policy.lean_required` is true, require `MODEL_CHECKED` and inspect `proof_artifacts` for the binding, SHA-256, theorem count, scope and axiom audit. Under `--infer`, successful entries include `inferred.values_by_slot`. Structured states have `values` in shape order and a `pending` bit mask. Task events have a task index and tagged inputs. A failing task trace includes a decoded `schedule` and the graph trace retains cycle positions. See the [correctness schema](../correctness.schema.json).

## Consume a report

| Exit | Top-level status                           | Interpretation                                                                                                         |
| ---- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| 0    | `MODEL_CHECKED`                            | All required model, site or combined application obligations passed within the reported scope.                         |
| 1    | `VIOLATED`                                 | A replayed contract witness or state trace violates the selected policy.                                               |
| 0    | `SOLVER_VERIFIED`                          | Z3 found the difference query unsatisfiable in the reported model.                                                     |
| 0    | `PROVEN_EQUIVALENT`                        | Check the method and scope. This can mean identical emitted bytes, a structural rule or a checked Lean theorem.        |
| 1    | `NOT_EQUIVALENT`                           | An observation differs. Look for the witness or changed export, and check whether it is reachable in your application. |
| 2    | `UNSUPPORTED`, `INCONCLUSIVE` or `TIMEOUT` | Block. Read diagnostics and individual results. A tree may contain known differences as well as unresolved edits.      |

A command's `status` describes its own scope. Keep `application_status` separate for proof commands. Check the expected inventory, source hashes, assumptions, model and evidence kind before relying on an exit 0. Treat crashes, missing output, schema mismatches and unexpected statuses as failed checks.

For a scalar comparison, `counterexamples[].inputs` contains tagged values. A number's `payload` is the 16-digit hexadecimal binary64 bit pattern. `0000000000000000` and `8000000000000000` are distinct zeros. Decode bits before displaying the number and keep the original payload for replay. Undefined and null have distinct tags.

The following Python example runs the bundled regression and validates its report with the repository's JSON Schema files. Install `jsonschema` with Draft 2020-12 support. Register local schemas by `$id` so referenced URNs resolve without a network lookup. Use the schema from the expected command, independent of what the report claims.

```python
import json
import subprocess
from pathlib import Path

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

schemas = Path("crates/parity-cli")
registry = Registry()
for path in schemas.glob("*.schema.json"):
    schema = json.loads(path.read_bytes())
    registry = registry.with_resource(schema["$id"], Resource.from_contents(schema))

corpus = Path("crates/parity-core/corpus")
result = subprocess.run(
    ["target/release/parity", "compare", corpus / "nullish-original.ts.fixture",
     corpus / "nullish-candidate.ts.fixture"],
    capture_output=True, timeout=30,
)
report = json.loads(result.stdout)
expected = json.loads((schemas / "result.schema.json").read_bytes())
Draft202012Validator(expected, registry=registry).validate(report)
if (result.returncode, report["status"], report.get("evidence_kind")) != (
    1, "NOT_EQUIVALENT", "node-witness"
):
    raise SystemExit("Expected a confirmed regression")
print(report["counterexamples"][0])
```

This is a regression test. A production gate should require the appropriate success result for its specific command. Schema validation checks the format. It cannot establish the provenance of a report or substitute for rechecking the proof.
