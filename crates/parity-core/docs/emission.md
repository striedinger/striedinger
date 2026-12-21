# Checking application changes after TypeScript emission

Use this check when the artifact of interest is JavaScript produced by the fixed `isolated-esm-v1` profile. A type-only edit in a React component can disappear completely at runtime. A changed import may run code at module initialization. Parity compares the actual outputs of both compilations, including modules whose inputs did not change.

```sh
pnpm install --frozen-lockfile
cargo build --locked --release -p parity-cli
target/release/parity emission --against main --root apps/web > report.json
target/release/parity emission before/ after/ --format json
```

Install tools in a trusted checkout. Linux x86-64, executable temporary storage under `/tmp`, GNU timeout and util-linux prlimit under `/usr/bin` are required. The default compiler location comes from the build checkout's pnpm install. A relocated CLI can use an absolute `PARITY_TYPESCRIPT_LIB` path to the installed `@typescript/typescript-linux-x64/lib` directory. Both paths require the same SHA-256 pins. Have Z3 and Node available for [selector checks](changes.md). No function names, input annotations or user-supplied compiler options are required.

## How to read the result

The [report schema](../../parity-cli/emission.schema.json) references [parity.changes.v1](../../parity-cli/changes.schema.json) by its declared URN. A policy should bind the command, root, commits, profile and trusted verifier version, then run verification on stable snapshots. A JSON file alone is editable. Schema validation cannot authenticate evidence or recompute hashes.

| Exit | Status                                   | Evidence and scope                                                                                                                                                                                                                                                   |
| ---- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | `PROVEN_EQUIVALENT`                      | `emitted_byte_identity` means the two complete emitted trees have identical paths and bytes. Other files are unchanged by path and SHA-256. This structural check uses no SMT or Lean proof. Identical nonempty module trees also qualify when there are zero edits. |
| 0    | `SOLVER_VERIFIED`                        | At least one emitted change needs a universal selector check. Every remaining change is covered by that check or byte identity. Read the additional assumptions in `selector_evidence`.                                                                              |
| 1    | `NOT_EQUIVALENT`                         | An input distinguishes a selector or, with runtime defaults, an export or module loading outcome. Whether the application reaches that input remains open.                                                                                                           |
| 2    | `UNSUPPORTED`, `INCONCLUSIVE`, `TIMEOUT` | At least one change or verification step remains unresolved. Inspect diagnostics and any individual counterexamples even when the aggregate is blocked.                                                                                                              |

The argument for byte identity is reflexivity. Under the same runtime, dependencies, initial state and external inputs, the two sides provide the very same program to the consumer. This works even for unchanged code with effects, proxies, closures or hooks. For different emitted bytes the [change verifier](changes.md) instead checks permitted substitutions in a fixed surrounding context. Its exclusions include source reflection, locations, timing and instrumentation. Locations in the nested report refer to **emitted JavaScript**. For example, changing a JSX child from `hello` to `changed` leaves different JSX runtime calls. Without a supported substitution, that difference blocks verification.

## Runtime comparison of bindings and standalone comments

```sh
target/release/parity emission --runtime --against main --root apps/web
target/release/parity emission --runtime before/ after/
```

Select this observation policy only if the program and its consumers cannot observe emitted source text, locations, stack traces, timing, resource usage, instrumentation or source-sensitive transforms. For example, `Function.prototype.toString.call(View)` can reveal the comma in `function View({ x, }) {}`. The CLI reports this assumption and does not prove its applicability. The default emission policy retains exact byte identity as its only structural rule.

The compiler profile stays fixed. For different outputs at the same source and runtime paths, Parity parses both strict ESM files with Oxc, checks early errors, compares AST content and visits object bindings. For `binding_identity`, only the ASCII comma immediately after the last property of a nonempty object binding without rest is eligible. Only ASCII whitespace may separate that comma from the closing brace. Removing these bytes from each module must produce exactly the same byte sequence. AST equality alone is insufficient. Strings, regular expressions, comments, array holes, assignment targets and object literals receive no punctuation rule. The structural check has an 8,192-unit pre-parser limit per module. Pairs it cannot establish remain available to the existing change verifier in their original form.

The rule follows the [object binding grammar](https://tc39.es/ecma262/#sec-destructuring-binding-patterns) at the [pinned ECMA-262 revision](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html). [BindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-bindinginitialization) uses one production with an optional trailing comma. Both forms perform [PropertyBindingInitialization](https://tc39.es/ecma262/#sec-destructuring-binding-patterns-runtime-semantics-propertybindinginitialization) on the same property list, value and environment, propagating abrupt completions. Computed keys, getter calls and defaults retain their order and conditions. The rule needs no purity assumption about these operations.

The [runtime schema](../../parity-cli/runtime.schema.json) references both emission and changes schemas. Register all three by URN. A `binding_identity` row retains both raw emitted hashes, two lists of zero-based UTF-8 byte offsets (`comma_bytes`) and a common `canonical_sha256`. Delete the listed commas in descending order to reproduce the canonical bytes. Only matched pairs are replaced in memory. `emitted_snapshot_sha256` identifies the actual compiler results. `comparison_snapshot_sha256` identifies the exact trees passed to any nested selector checks. Their locations refer to the unmodified modules in which those checks ran.

A structural pass using this rule reports `PROVEN_EQUIVALENT` with `runtime_binding_identity`. This depends on Oxc parsing and spans, the grammar rule and Parity byte comparison. It carries no Lean certificate. A pass that also uses Z3 remains `SOLVER_VERIFIED`. Unresolved edits block the aggregate as usual. Verification policy should pin the command and expected schema, since selecting runtime observations changes the claim.

### Static ESM linkage

`parity emission --runtime before/ after/` can discharge an entire emitted file when its only change is regrouping static imports and named re-exports. No flags for local helpers or trusted providers are needed. For example, a module can originally begin with

```js
import inc, { value as x } from "./state.mjs";
export { x as live };
```

The following prefix leaves the same local names and public live binding.

```js
import { default as inc } from "./state.mjs";
import { value as x } from "./state.mjs";
export { value as live } from "./state.mjs";
```

The [extractor](../src/frontend/esm_links.rs) compares three ordered lists from the [pinned ECMA-262 draft](../conformance/specification-index.json).

1. [ModuleRequests](https://tc39.es/ecma262/#sec-static-semantics-modulerequests) retains the first occurrence of each request, including side effects and re-exports. Equality reduces to exact string equality with attributes excluded. Keep order even if dependency sets match. Reordering two modules can change their effects or the first failure.
2. [ImportEntries](https://tc39.es/ecma262/#sec-static-semantics-importentries) concatenates all entries, preserving local names. Default means the string `default`. The namespace sentinel is JSON `null`, distinct from every string. A side-effect import contributes a request and zero entries. Removing a local binding, even an apparently unused one, can affect resolution or direct eval.
3. [ExportEntries](https://tc39.es/ecma262/#sec-static-semantics-exportentries) and [ParseModule](https://tc39.es/ecma262/#sec-parsemodule) turn a named export of an already imported binding into an indirect export with the original request and imported name. Require matching exported names and targets in order. Each `request` is a zero-based index into the shared list. No host path resolution or reading of a binding value occurs during comparison.

**Why the unchanged suffix matters.** [Imports](https://tc39.es/ecma262/#sec-module-semantics-runtime-semantics-evaluation) and [these export declarations](https://tc39.es/ecma262/#sec-exports-runtime-semantics-evaluation) evaluate to empty completions. Identical remaining declarations extend the same request and entry lists and preserve the top-level await flag. Under corresponding host choices, [linking](https://tc39.es/ecma262/#sec-InnerModuleLinking) and [evaluation](https://tc39.es/ecma262/#sec-innermoduleevaluation) encounter the same dependency edges. [InitializeEnvironment](https://tc39.es/ecma262/#sec-source-text-module-record-initialize-environment) validates indirect exports before processing imports. It can fail, create a namespace binding or create a live reference whose eventual [read](https://tc39.es/ecma262/#sec-module-environment-records-getbindingvalue-n-s) can throw. No successful initialization, acyclicity, constant export value or absence of effects is assumed. This is a local substitution in the same module graph. A changed provider still has its own obligation.

**Limits.** Compare strict ESM with identical bytes before and after a nonempty leading block of semicolon-terminated declarations. Reject comments, escapes, string binding names, import phases, attributes, namespace forwarding and unknown local exports inside the block. Star exports and executable statements end the block. Limit each module to 64 KiB and 8,192 syntax units, with up to 128 declarations, 128 imports and 128 indirect entries in the block. Names and requests are limited to 512 UTF-8 bytes. Exclude source-sensitive loaders, diagnostics, stack locations, transforms, instrumentation and timing. A bundled framework or CommonJS loader may observe different behavior.

**Evidence.** The `esm_links` row carries both emitted digests, half-open UTF-8 byte ranges, a shared record plan and the original digest as canonical identity. The gate checks coverage, bounds, unique names and digest consistency. The structural verdict trusts Oxc, the compiler profile, Rust extraction and the correspondence argument above. Run `target/release/parity verify-proof crates/parity-core/proofs/EsmLinks.lean` separately. [Lean](../proofs/EsmLinks.lean) checks import splitting, named forwarding and equality of linking states or abrupt results through a common suffix for arbitrary shared loading, resolution and binding actions. The abstract theorem leaves the host, parser and individual files outside the proof. Emission pins its digest and reports `checked_during_emission: false`.

The [integration tests](../../parity-cli/applications/esm_cases.py) use the pinned compiler and compare cyclic initialization, a temporal dead zone, namespace identity, later writes, top-level await and dependency order on Node and Bun. Related Test262 cases cover [uninitialized lexical](https://github.com/tc39/test262/blob/a0d14da652463c0e3f2c8503d0f164a39ba6787d/test/language/module-code/instn-iee-bndng-let.js) and [initialized var](https://github.com/tc39/test262/blob/a0d14da652463c0e3f2c8503d0f164a39ba6787d/test/language/module-code/instn-iee-bndng-var.js) bindings through cycles.

### Replaying a denied static module request

Under the default `--runtime` contract, a host can fail to provide a dependency. The [ECMA-262 host operation](https://tc39.es/ecma262/#sec-HostLoadImportedModule) permits abrupt completion. The [loading algorithm](https://tc39.es/ecma262/#sec-InnerModuleLoading) issues requests with a referrer. [ContinueModuleLoading](https://tc39.es/ecma262/#sec-ContinueModuleLoading) rejects on an abrupt result. Module evaluation has yet to begin. Even a leaf containing only function declarations can be unavailable.

Suppose both trees contain a helper module. Change the entry from `export function id(x) { return x }` to the same declaration preceded by `import "./helper.mjs";`. A host that denies that exact request from the entry can distinguish the modules before calling any function. An import of the same specifier from a different referrer remains allowed. The observation concerns the host's ability to link the entry. It says nothing about whether a deployed bundler retains that edge or a network request fails.

Run `parity emission --runtime before after` with no optional assumptions. Read `changes[].replay` for rows with method `loading_replay`. The top-level receipt binds the results to the worker and required Node and V8 versions. At least one difference and no unresolved edits gives exit 1. Partial coverage still blocks with exit 2.

1. During the existing Oxc emission pass, [collect](../src/frontend/modules/namespaces/loading.rs) the first occurrence of each ordinary static request in source order. Include side-effect imports and re-exports. Ignore dynamic imports. Exclude phases and attributes. Require a strict extension of the root request set in either direction and matching resolution of every common root request. Select the first extra specifier.
2. Traverse each local graph in breadth-first order with one record per path, including cycles. Accept exact relative `.js` or `.mjs` paths and extensionless relative requests resolving uniquely to `.js` or `/index.js`. Reject ambiguous or missing local dependencies. Save original module bytes before normalization and bind each link trial to the unmodified emission. Bare names require the additional host contract below. The evidence records each graph's root first, every module path and emitted SHA-256, and each specifier, half-open UTF-8 byte span of its quoted literal and resolved target.
3. The [worker](../../parity-cli/src/app/emission/loading.js.fixture) uses Node's experimental `vm.SourceTextModule` API. It hashes raw bytes and checks V8's static request list against Oxc. It links fresh instances and never calls evaluation. `control` must show successful linkage on both sides with their respective providers. `shared_control` must also succeed with both roots using the providers of `side`, the zero-based side with the extra request. This guards against an apparent difference that depends on changing the environment.
4. Repeat those controls with one fixed denial policy. Both `restricted` and `shared_restricted` must show successful linkage for the smaller request set. The other root must reject with the host's exact private object. A syntax error, missing binding, unrelated exception, worker failure or budget exhaustion cannot supply that object. Every other outcome leaves the module unresolved by this rule. Successful linkage alone earns no equivalence credit.

The [Lean model](../proofs/ModuleLoading.lean) projects a finite, otherwise successful loading trace onto requests identified by referrer and specifier. Four theorems characterize success, rejection, invariance under any trace with the same membership of the denied key, and the distinguishing case. Run `lean crates/parity-core/proofs/ModuleLoading.lean`. The [suite](../../parity-cli/applications/loading_cases.py) verifies the digest and axiom reports and checks the outcomes with native Node import hooks. Neither the CLI nor the theorem establishes full ECMAScript correspondence. The compiler, Oxc and V8, path resolution, graph completeness, mapping of successful controls to traces, host implementation and replay isolation remain trusted.

#### Bounded loading batches

The [driver](../../parity-cli/src/app/emission/loading.rs) considers up to 512 eligible plans in change order. A graph can contain at most 64 local modules with at most 32 distinct static requests each. Larger graphs stay unresolved. Each trial contains **both** complete graphs. It never links a truncated prefix. Local and synthetic trials share a queue. The driver packs up to 64 trials and 2 MiB of encoded input per batch. It deduplicates raw emitted text by SHA-256 within each batch. A trial that needs more space can move to the next batch. A trial larger than an empty batch cannot receive credit.

The verifier runs at most four batches sequentially. Each has a fresh permission-limited process with a 64 MiB V8 heap setting, a 4 GiB address space, four CPU seconds and five wall seconds. These limits apply per worker. They exclude compilation, planning and process management. Candidate text is data for parsing and linking. No source is loaded from the filesystem.

The v4 loading receipt binds each batch to the exact input bytes by SHA-256. The input is compact UTF-8 JSON with sorted object keys. Its `sources` map holds emitted text by digest and `trials` holds the ordered plans before observations. The `indices` and `confirmed` lists refer to zero-based positions in `changes`. A completed batch can contain unsuccessful individual trials. A null outcome leaves that change unresolved. A timeout, mismatched engine, malformed result or unexpected outcome invalidates the entire affected batch before any of its rows are updated. A different batch can still provide a counterexample. Any unresolved change continues to block the gate.

The [gate](../../parity-cli/applications/loading_evidence.py) checks ordered and disjoint trial membership, batch outcomes, per-batch and aggregate witness digests, provider counts, request ordering, graph closure and shared targets. It accepts older loading receipts under their original graph limits. The digests detect inconsistency. Saved JSON alone cannot authenticate a result or establish the validity of unconfirmed plans. Recompute on trusted snapshots with the pinned verifier.

#### External imports under a shared host

ECMA-262 leaves resolution to the host. A concrete counterexample to interchangeability under that contract can use a host with [Synthetic Module Records](https://tc39.es/ecma262/#sec-synthetic-module-records). These records have fixed export names, [no further requests](https://tc39.es/ecma262/#sec-smr-LoadRequestedModules) and an explicit [link operation](https://tc39.es/ecma262/#sec-smr-Link). This observation is limited to linkage. It cannot establish the behavior of installed dependencies or predict a production outage.

For example, start with the following module. Add `import "./helper.mjs"` to the candidate while keeping the helper available in both snapshots.

```js
import { format as show } from "formatter";
export function render(n) {
  return show(n);
}
```

A host offering a module with a `format` export can link either version. The same host configured to reject only the entry's request for `./helper.mjs` distinguishes them. No value of `format` or input to `render` is needed. To repeat the check use `parity emission --runtime before/ after/` with default assumptions. A change to a bare root specifier alone is outside this rule.

- Use [ImportEntriesForModule](https://tc39.es/ecma262/#sec-static-semantics-importentriesformodule) and [ExportEntriesForModule](https://tc39.es/ecma262/#sec-static-semantics-exportentriesformodule) to collect explicit imported names, including indirect exports and default imports. Merge repeated requests while preserving their first occurrence. A namespace import, star export or side-effect import contributes a request without additional names. Missing transitive names block the trial if either unrestricted control fails.
- For each bare specifier take the sorted union from both reachable local graphs. Hold this table fixed across all controls and denials for that pair. Each fresh link has a separate registry for external records, keyed by specifier. A repeated request returns the same instance. A local file named like a bare request cannot satisfy it. Only a relative root request may be denied.
- Restrict bare names to slash-separated ASCII segments starting with a letter, digit or underscore and continuing with those characters, dot or hyphen. An initial `@` requires a scope and package. Attribute bags, import phases, URLs and string-literal import names are outside this subset. Allow up to 16 providers per pair and 32 distinct ASCII identifier names of at most 128 bytes per provider. V8 cross-checks the Oxc request order and literal byte spans. For escape sequences V8 parses an isolated import to recover the name. No dependency or candidate is evaluated.
- Read `synthetic_trials` for the number of trials using external providers, both per batch and in total. Per witness, `providers` holds the shared table. Each edge has either a local `target` or the external `imports` contributing names. The gate checks the union, class counts, exact digests, control outcomes and denied edge. It counts corroborating witnesses only once per changed module. Saved reports are evidence to inspect. Authenticating a result requires recomputation with trusted inputs and verifier.
- The existing finite trace theorem applies given successful controls, correct host correspondence and the stipulated denial. The implementation also trusts Oxc name extraction, V8 synthetic records and the mapping to a shared host. [Integration cases](../../parity-cli/applications/loading_external.py) compare the results to native Node package imports, including a bare request colliding with a local filename. These replays supply evidence of differences only. Matching results never certify equivalence.

#### Observing an instantiated function export

```js
export function encode({ value = 0 }, options = {}) {}
```

```js
export function encode({ value = 0 }, options) {}
```

The first function has length one. The second has length two. The nested initializer on `value` never terminates the count of positional parameters. Another example is changing an ordinary declaration to an async one with the same parameters. The intrinsic prototype changes and the fresh async function lacks its own `prototype` property.

**Observation point.** A host links a fresh entry, obtains its namespace and inspects an exported function before evaluating module bodies. This is a public host observation available through Node's `vm.SourceTextModule.namespace`. The host does not invoke the function or inspect source text. A cyclic importer can also read initialized declarations before the declaring module executes. The [tests](../../parity-cli/applications/function_cases.py) exercise such an importer on Node and Bun. A concrete witness does not require a cycle or establish that a particular application observes this phase. Initialization code can later replace the export or modify the function.

**Specification.** Follow the [pinned ECMAScript algorithms](../conformance/specification-index.json).

1. [InitializeEnvironment](https://tc39.es/ecma262/#sec-source-text-module-record-initialize-environment) instantiates hoisted function declarations during linking. [GetModuleNamespace](https://tc39.es/ecma262/#sec-getmodulenamespace) and [namespace access](https://tc39.es/ecma262/#sec-module-namespace-exotic-objects-get-p-receiver) expose the live binding. A default export of an identifier expression has a separate binding initialized during evaluation and is excluded.
2. [InstantiateFunctionDeclaration](https://tc39.es/ecma262/#sec-runtime-semantics-instantiatefunctiondeclaration) selects ordinary, async, generator or async generator creation. The creation algorithm selects the intrinsic prototype and the local name, including `default` for anonymous default declarations. An export alias only changes the lookup key. Ordinary declarations apply [MakeConstructor](https://tc39.es/ecma262/#sec-makeconstructor). Generator and async generator declarations also create an own `prototype` without becoming constructors.
3. [OrdinaryFunctionCreate](https://tc39.es/ecma262/#sec-ordinaryfunctioncreate) sets length using [ExpectedArgumentCount](https://tc39.es/ecma262/#sec-static-semantics-expectedargumentcount). Count the initial sequence of formals without a top-level initializer, excluding any final rest parameter. The [Lean model](../proofs/FunctionInstantiation.lean) proves agreement between this prefix and a left fold that stops counting after a default. It lifts agreement to the observation record and proves distinguishability when model records differ. Run `lean crates/parity-core/proofs/FunctionInstantiation.lean` for all five dependency reports.

**Recognition and replay.** Use the default runtime policy. Inspect `function_replay` changes and the shared `loading_replay` receipt. The [index](../src/frontend/modules/namespaces/functions.rs) considers strict emitted modules with at most 32 supported exports. Match top-level function declarations, including default declarations and local export lists. Names must be ASCII identifiers of at most 128 bytes. Allow up to 128 formals before rest. Reject indirect export lists, unsupported module syntax and default identifier expressions. For a common export with different predicted properties, require the same ordered static request specifiers and targets. Select the first differing export by key. Run both entry texts with the original dependency graph and again with the candidate graph, using the same synthetic provider contract. Each fresh link must succeed and each observed tuple must match the predicted tuple for its side. Identical tuples, missing bindings, failed links or an unexpected observation give this rule no credit.

The witness records `export`, both `declarations` with half-open UTF-8 byte ranges, formal initializer flags and rest presence, complete graphs, and two pairs of observations. Read each pair in original then candidate order. The v4 receipt's `function_rule` pins the abstract theorem. The CLI reports a concrete distinguishing replay. It does not run Lean during emission. Trust extends to Oxc name resolution and syntax, the mapping from declarations to the abstract model, the host observation contract and V8 linking and reflection. The gate checks evidence consistency. To validate the source binding independently, regenerate the plans and observations from both immutable compiler inputs.

### Closed synchronous initialization

Use this separate check when all dependencies are present in a finite snapshot and loading a module is invisible. The default runtime policy continues to treat new requests conservatively.

```sh
target/release/parity emission --closed-esm before/ after/
target/release/parity emission --closed-esm --against main --root packages/example --format json
target/release/parity verify-proof crates/parity-core/proofs/Initialization.lean
```

A module can bypass a named re-export while retaining the provider's initialization. Suppose `bridge.mjs` exports `{ value as live, inc }` from `state.mjs` and then logs a message. Replace

```js
import { live, inc } from "./bridge.mjs";
```

with

```js
import { inc } from "./bridge.mjs";
import { value as live } from "./state.mjs";
```

The state module runs before the bridge and only once. Reads of `live` still follow the same mutable binding. Removing the last request for the bridge could drop its log. Even a request with no used bindings must load, link and evaluate.

**Host contract.** [HostLoadImportedModule](https://tc39.es/ecma262/#sec-HostLoadImportedModule) permits host-specific work. Here each emitted module is checked separately as a fresh entry with an empty registry. The host provides exact case-sensitive relative `.js` and `.mjs` files from the snapshot, with dot segments normalized inside the root. Loading has no observable actions or failures. The verifier checks the existence and syntax of every file and the resolution of every binding. Unknown hosts, aliases, bare specifiers, URL queries, attribute bags, phases and missing files block the check. Exclude loader reentry, source and error text, stack or location inspection, registry observations, weak reachability, instrumentation, timing and resource limits. The result does not cover a session with several independently loaded entries, bundler transforms or the full Next.js runtime.

**Algorithm.** The [graph verifier](../src/frontend/esm_links/graph.rs) uses the same pinned compiler and ordered [module records](#static-esm-linkage) as the other emission checks.

1. Require the same source and emitted file sets, unchanged non-modules and identical executable suffix bytes after leading declarations and ASCII layout, except for [verified private binding moves](#record-return-summaries). Reject directives, hashbangs, dynamic import, import.meta, eval references and await forms, including nested occurrences. Prefixes allow ordinary imports and named forwarding. The suffix may export named functions or simple variables directly. Star and default export declarations, interleaved module declarations, unknown export shapes and cycles block the check.
2. Visit dependencies in request order for every entry. Restrict [InnerModuleLinking](https://tc39.es/ecma262/#sec-InnerModuleLinking) to a DAG. Resolve every named edge in dependency order, even unused imports. [ResolveExport](https://tc39.es/ecma262/#sec-resolveexport) reduces to walking explicit names until reaching a module and local binding. Namespace targets retain the module identity. Compare all public mappings and every referenced imported local. The unused set requires the absence of any matching identifier reference, including nested scopes and writes. No assumption about TypeScript types is involved.
3. For [synchronous evaluation](https://tc39.es/ecma262/#sec-innermoduleevaluation), record the postorder of first visits, skipping already evaluated dependencies. Remove only steps with empty bodies or function declarations. Their [evaluation](https://tc39.es/ecma262/#sec-function-definitions-runtime-semantics-evaluation) has empty completion and their bindings are already instantiated. Keep their dependencies in the traversal. Initializers, calls and even seemingly simple constants remain in the schedule. Require the same projected order for each entry. A mismatch is unsupported because an order difference alone need not cause an observable effect.
4. Paired steps have corresponding environments and external choices. For a private binding move, check the [record argument proof](#record-return-summaries) before treating the steps as corresponding. Induct on the common schedule, preserving effects, identity relationships and completion. An exception or divergence cuts off subsequent actions. [Initialization.lean](../proofs/Initialization.lean) independently proves compilation of a dependency forest with shared node identities to this schedule and equality for arbitrary common actions with silent steps. The theorem assumes the action correspondence and silence. It does not establish the Oxc translation, link resolution, DAG extraction or actual silence of JavaScript declarations.

**Reading the evidence.** A pass covers every fresh entry or the whole comparison blocks. The [schema](../../parity-cli/initialization.schema.json) uses zero-based indices into the sorted module list. Each module records both emitted hashes, the original executable suffix digest, two UTF-8 start offsets, resolved records and postorders. The suffix digest is shared unless the module has a `relocation`, which records a separate `candidate_body_sha256` and the private binding proof. A null binding denotes a namespace. `evaluation` is the shared schedule. `rule` pins the abstract Lean source. Emission uses Rust and leaves `checked_during_emission` false. Rerun the trusted verifier on pinned inputs to authenticate the evidence. Schema validation alone cannot establish correspondence to source.

Budget each module at 64 KiB, 8,192 syntax units, 128 prefix declarations, 128 imports, 128 indirect exports and 128 direct exports. The graph permits 256 modules and 4,096 total request, binding and export entries across both sides. The verifier keeps two postorders per entry and spends at most one graph traversal per side per entry after parsing and binding resolution. [CI](../../parity-cli/applications/initialization_cases.py) rechecks digests and schedules, mutates the evidence and compares execution of trusted fixtures with Node and Bun.

### Package entry points and private file changes

```sh
target/release/parity emission --package-esm before/ after/
target/release/parity emission --package-esm --against main --root packages/i18n
target/release/parity verify-proof crates/parity-core/proofs/Package.lean
```

This model compares all public imports of one package under the [closed synchronous host](#closed-synchronous-initialization). A package can move an implementation to another file and leave a named forwarding module behind. For example, with the following root manifest, both public names are checked even if only the main module changed.

```json
{
  "name": "@test/counter",
  "type": "module",
  "exports": { ".": "./index.mjs", "./current": "./current.mjs" }
}
```

Suppose `index.mjs` originally declares `export let value = 2` and an exported function `inc` that increments it. The other entry forwards `value` under the name `current`. Move the original file to `private.mjs` and replace the contents of `index.mjs` with

```js
export { value, inc } from "./private.mjs";
```

The new module layout has a different file set. Both public imports still expose the same live cell through their respective aliases. A copy of the variable in a second module could break that relationship even if both versions read 2 immediately after initialization.

**Literal exports.** The root `package.json` must be byte-identical. Use a trusted baseline commit and verifier. The rule reads the snapshot bytes on both sides, requires a single nonempty literal `exports` string or exact subpath map and binds its digest into the report. [Node 26.13.1 package entry points](https://github.com/nodejs/node/blob/e9c277643b0249c50f6e6de5413be8a88ea11b6a/doc/api/packages.md#L284-L408) define the public boundary for package-name imports and explain how direct paths can bypass it. Assume the only consumers use these public entries. Each entry starts with a fresh registry, with the same correspondence across entries. No claim about direct filesystem imports, tooling, a sequence of independently loaded entries or arbitrary Node loader behavior.

Targets name exact source files. A `.ts`, `.tsx`, `.jsx` or `.js` target maps to its emitted `.js` module. A `.mts` or `.mjs` target maps to `.mjs`. This is a TypeScript emission model. Reject missing or differently cased targets, duplicate keys in the export map, nulls, arrays, directory shortcuts, dot segments and traversal through node_modules. Conditions and patterns select the extended model below. A literal map may contain at most 128 entries. All non-module artifacts must stay fixed. No implicit main, browser, framework, build or type-resolution rules are applied.

**Verification.** The [checker](../src/frontend/esm_links/graph/package.rs) resolves the complete static graphs separately within the same limits as closed initialization. It pairs all nonempty executable suffixes by exact bytes, first at identical paths and then by a unique remaining match across paths. It rejects ambiguous copies and unmatched bodies, including unreachable ones. Files consisting only of supported imports and named forwarding may appear or disappear. They still contribute dependencies, link obligations and evaluation order. All named exports resolve to a defining module and binding. Each corresponding body must see corresponding imported cells. Namespace imports require identical paths and matching complete exported cell maps. This preserves namespace identity and [key enumeration](https://tc39.es/ecma262/#sec-module-namespace-exotic-objects-ownpropertykeys) as well as subsequent [live reads](https://tc39.es/ecma262/#sec-module-namespace-exotic-objects-get-p-receiver).

For each manifest key compare the full public export map and the projected initialization order using the same injective body mapping. A changed cell, added observable step, changed effect order or unsupported graph blocks the complete comparison. `--closed-esm` retains its original all-files boundary. Neither profile weakens the default PR policy.

**Evidence.** In [the JSON schema](../../parity-cli/package.schema.json), indices refer to the sorted module list on the corresponding side. Each pair in `bodies` maps an original index to a candidate index. Each public entry records the two roots and evaluation schedules. The manifest, raw snapshots, both emissions and every body are hashed. A schema pass alone cannot authenticate correspondence. Recheck the snapshots with the pinned verifier. The [integration tests](../../parity-cli/applications/package_cases.py) check shared cells through native package imports, independent emission and evidence mutations. [Initialization.lean](../proofs/Initialization.lean) verifies schedule construction for abstract actions. [Package.lean](../proofs/Package.lean) proves that a step simulation transfers through aligned schedules, preserving each related public observation, abrupt outcome or divergence trace. The simulation and observation relation are hypotheses. Establishing them from the JavaScript inputs still trusts the compiler, Oxc, Rust matching and the stated host restrictions. Both proofs are checked separately.

### Patterns and ordered conditions

The same `emission --package-esm` command selects `package-export-map-v1` for a supported conditional or wildcard map. For example, the following rule exposes a server and a default implementation for each public name.

```json
{
  "exports": {
    "./api/*": {
      "react-server": "./server/*.ts",
      "default": "./client/*.ts"
    }
  }
}
```

**Resolution.** Follow [Node's ESM package resolver at 26.13.1](https://github.com/nodejs/node/blob/e9c277643b0249c50f6e6de5413be8a88ea11b6a/lib/internal/modules/esm/resolve.js#L449-L660) for exact matches, pattern precedence and condition order. These are host rules. ECMAScript specifies [linking and evaluation](https://tc39.es/ecma262/#sec-cyclic-module-records), leaving package lookup to the host. [TypeScript bundler resolution](https://www.typescriptlang.org/docs/handbook/modules/reference.html#packagejson-exports) can additionally substitute extensions. Here every target names the actual source, so `./file.js` cannot stand in for `./file.ts`.

1. Read the same root manifest on both sides. Keep exact keys and invert each wildcard target over all emitted source paths in **both** snapshots. This catches newly exposed names and removals. Scope covers public names reaching executable sources in these snapshots. No claim about type-only files, arbitrary invalid requests or files outside the snapshots.
2. Resolve each resulting key again. Exact matches win, then the longest prefix before the star, then the longest key. A star must start a path segment and capture at least one character, possibly spanning directories. A key may have a suffix without a slash. The single star in the corresponding target must be followed by a supported module extension.
3. Preserve the declaration order of flat conditions, including at the package root. Require string targets and a final `default`. Verify **every** branch, so whichever enabled branch wins first has evidence. A missing target on either side blocks the comparison. The host must use the same conditions on both sides.

Use case-sensitive ASCII paths under `./` with letters, digits, hyphen, underscore, dot and slash, up to 512 bytes after the prefix. Reject empty, dot, parent and `node_modules` segments. The root key is `.`. Conditions begin with an ASCII letter followed by letters, digits, underscore or hyphen, up to 64 bytes total. Reject duplicate export keys, mixed subpaths and conditions, nested conditions, arrays, nulls and non-module targets. Limits are a 64 KiB manifest, 1–256 modules per tree, 128 keys per map, 128 declared targets and 128 expanded cases including branches.

**Evidence.** The [resolver](../src/frontend/esm_links/graph/package/resolution.rs) records the winning key, condition, target, source, runtime path and both emitted digests per case in `resolution`. Coverage counts distinct public names. Non-module artifacts must remain identical. Two outcomes can discharge the comparison.

- `package_emitted_identity` requires the entire emitted package to have identical paths, source names and JavaScript bytes. Each artifact records the two source digests and the shared output digest. This uses reflexivity under the same host, dependencies, initial environment and observations. External imports can remain opaque. It gives no assurance that linking succeeds or that a production build emits the same bytes as this compiler profile.
- `package_initialization` checks the closed graphs described above when emitted code changes. Branches sharing a subpath and source reuse one graph entry. Live cells, environments and evaluation order must agree for every entry. Literal maps retain the original profile and graph checks.

[PackageResolution.lean](../proofs/PackageResolution.lean) proves coverage of ordered selection, transfer of agreement to the selected result and completeness of inverse enumeration given a round trip. It assumes the winning rule, the round trip and branch evidence. The correspondence between these hypotheses and the input still trusts Rust, the filesystem snapshots and TypeScript emission. Check the rule independently with `target/release/parity verify-proof crates/parity-core/proofs/PackageResolution.lean`. An unsupported report can stop before the extended profile is selected. Its diagnostic describes the failure and supplies no equivalence evidence.

```sh
target/release/parity emission --package-esm --root packages/icons \
  --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a \
  --candidate c67459fc59bb23edbadb230d3e4129dc9e45e2db
```

In this comparison 81 changed sources emit the same bytes across 82 modules and 81 public names. This evidence covers the package only. It discharges no changes in consuming applications.

### Array binding commas and line breaks before a dot

The runtime policy also checks the following edits without any additional assumptions.

```text
function handle([entry]) {
  return observer.read(entry);
}
```

```text
function handle([entry,]) {
  return observer
    .read(entry);
}
```

The `layout_identity` check requires identical Oxc AST content and identical bytes after erasing the recorded spans. It accepts a comma immediately after the last binding in a nonempty array pattern with no elisions or rest. Only ASCII whitespace can follow that comma before the closing bracket. Existing object binding commas may be normalized in the same module. Array literals, assignment targets and rest parameters receive no new rule.

Both `[entry]` and `[entry,]` delegate to the same binding list under [IteratorBindingInitialization](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L9873-L9919). They perform the same iterator steps, defaults and [iterator closing](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L9827-L9832). An extra comma in `[entry,,]` introduces an [elision](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L21417-L21429) that can advance the iterator and change its effects or exceptions.

For [ordinary member access](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L19511-L19517), the only removable gap is one LF followed by zero or more spaces or tabs between an identifier receiver and the dot. The dot must directly precede the property name. This production has no line terminator restriction there. Evaluation preserves the base reference, lookup and receiver, including for getters and method calls. The rule excludes optional access, computed properties, numeric receivers, comments in the gap and newlines following `return`.

For these rules a `layout_identity` row records `layout.model` as `esm-layout-v1` and `layout.edits` as two ordered lists of `array_comma`, `object_comma` and `member_break` edits. To reproduce `canonical_sha256`, delete the half-open UTF-8 `span` ranges from each raw emission in descending order. The two reconstructions must agree byte for byte. The report includes `coverage.layout_identity` when this rule closes at least one file. A purely structural pass using it reports `runtime_syntax_identity`. Trust Oxc parsing, spans, early error checks, the grammar arguments above and the Rust byte comparison. There is no solver or Lean certificate for this rule.

At web tree `3b770303` against `7a3cf79aa`, this check resolves four emitted modules. The runtime comparison leaves 594 of 1,654 changes unresolved with default assumptions, 463 with the array, data props, Unicode 17 string and global undefined assumptions, and 460 with local ESM added.

#### Comments between object literal properties

TypeScript can emit a standalone JSX attribute comment between two properties in a JSX factory call. Removing the comment also changes indentation. The separate `esm-property-comment-v1` layout model accepts only a comma, one ASCII space, LF, optional spaces or tabs, a single `//` comment, LF and optional spaces or tabs between consecutive properties of an Oxc object expression. Each `property_comment` byte range starts at the first LF and ends before the next property. It retains the comma and space. No CR, U+2028, U+2029 or second comment line is allowed. Reject hashbangs and require equal AST content and equal remaining bytes. Edits from the other layout model cannot be mixed in this receipt.

[Object initializer grammar](https://tc39.es/ecma262/#sec-object-initializer) permits the next property definition after the comma with or without a line terminator. The comma stays a token boundary. No restricted production or statement boundary crosses the gap. Computed keys, spread and evaluation order remain intact. This rule uses the strict emitted-module contract, including the exclusion of source inspection, locations and further source-sensitive transforms such as bundler annotations. It says nothing about comment removal in arbitrary TSX source or a Next build.

### Discarded results of private helper calls

`emission --runtime` checks whether adding or removing a final `return parameter;` changes any observable behavior. This rule permits effects in the existing body. It requires an ordinary synchronous function declaration at module scope and **every** resolved use must be a direct call in an expression statement. A return from a helper exported as part of a module API is observable even if today's application callers all ignore it.

```js
function update(item) {
  if (item.done) return item;
  item.commit();
  return item;
}
export function save(next) {
  update(next);
}
```

In this example `save` behaves the same if the guard still exits with `return;` and the function falls through after `item.commit()`. Removing the guard exit itself could cause a second commit and fails the check. If `item.commit()` throws, neither reaches the tail. If it completes normally, reading a simple initialized parameter invokes no getter, coercion or promise resolution. The caller does not consume the value. In particular, `return item.result;`, `return update(next);`, `const f = update;` and `export { update };` are outside this rule.

- Both strict modules must parse with valid bindings. Reject references to `eval`, reassignments of the helper or returned parameter, defaults, destructuring, rest, async and generator helpers. Check module export specifiers and the resolved use of every changed declaration on each side. The ordinary [function call](https://tc39.es/ecma262/#sec-ecmascript-function-objects-call-thisargument-argumentslist) produces a different normal value. Its [expression statement](https://tc39.es/ecma262/#sec-expression-statement) may carry that completion value through enclosing statements, but standard function bodies and modules do not expose an implicit last expression result. Dynamic evaluation of the source as a script and reflection on the modified code remain excluded by the runtime policy.
- Require a nonempty prefix with identical AST content except at paired [return statements](https://tc39.es/ecma262/#sec-return-statement). An existing bare return can gain a read of the exact parameter binding used at the added tail. The return completion follows the same control path, including when it exits a loop. Check up to 16 such sites per helper through at most 16 statement levels counting the return. Only blocks, `if` arms and classic `for` bodies can enclose a changed exit. Conditions, loop initializers and updates must match. Reject a changed exit inside a closure, `try`, `for…of` or a scope that shadows the parameter.
- Reconstruct exact module bytes by erasing the recorded tails, including their leading line break and indentation, and only the space and identifier on paired early exits. At most 16 helpers may change in one direction with 1–64 uses each. Mixed edits, aliasing, construction, passing the function to another call and use in a concise arrow body all block this rule. The existing 64 KiB and 8,192 syntax unit limits apply.
- A `discarded_returns` row records `discard.return_side` (0 for original, 1 for candidate). Each entry of `discard.helpers` has an `erased` half-open UTF-8 byte range in that side, and two sets of declaration, parameter and call spans in source order. The optional `early_erased` array lists the space and identifier ranges at early exits on that same side, in source order. Delete all tail and early ranges from highest to lowest. The result must equal the other module byte for byte and match `canonical_sha256`. `coverage.discarded_returns` counts modules. This is a structural argument checked by Rust and depends on TypeScript emission, Oxc resolution and the restrictions above.

```sh
target/release/parity verify-proof crates/parity-core/proofs/Discard.lean
```

The [Lean theorem](../proofs/Discard.lean) models a common body that can invoke other helpers and resume from the observed state, trace, exception, divergence or depth cutoff. The normal return value is hidden from the continuation. Rust maps a paired bare exit or fallthrough to the same `Outcome.normal` at the function boundary. In both cases `finish` selects undefined or the inert parameter. This mapping applies after the common body has stopped. It cannot justify removing a return and continuing the body. Induction proves agreement for every finite call depth, including recursive calls. The theorem assumes identical bodies in this model and inert parameter reads. It establishes neither termination nor the translation from a particular JavaScript program. `discard_rule` identifies the separately checkable theorem and its digest. Emission never runs Lean.

At web tree `3b770303` against `7a3cf79aa`, the tail-only rule resolves `sumFolder`, `drawText` and the group `drawMesh`, `drawGradient`, `drawGrain`. Pairing seven early exits resolves three more modules covering ten helpers and fifteen calls. Sudoku sharing stops adjusting a font when the text fits. Screenshot Studio skips transparent fills, selects window chrome and handles laptops without a base. The video waveform resize callback skips empty dimensions or a missing drawing context. Under the runtime policy, 588 of 1,654 changed entries remain unresolved under defaults and 457 with the four original assumptions. The exported `paintImageData` still blocks.

### Linked calls and public return values

An exported function can change what an external caller sees while a specific application call still discards its result. `emission --runtime` records these two questions separately in `linked_returns`. A link never allows a provider or caller to pass the file check. A direct invocation witness does not establish page reachability or change the overall exit code. The section is omitted without a qualifying link or witness.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > /tmp/runtime.json
jq '.linked_returns.analysis.providers[] | {path, helpers: .change.helpers, links: [.links[] | {caller, export, status}]}' /tmp/runtime.json
```

**Call observation.** The provider must differ only by final parameter returns in direct named exported declarations without local references to those functions. Paired early exits are exclusive to the private helper check. The same byte reconstruction and synchronous function checks apply. `change.return_side` is the index of the longer module. Raw emitted digests and byte spans precede any normalization. All positions are half-open UTF-8 byte ranges in the corresponding emitted file.

For a listed `links` entry, each module has one selected named import of that export, with no attributes or import phase. Resolve the relative path independently in each tree, rejecting ambiguous file and index matches. All references to the local import must be direct call statements. Match call text exactly in source order. Resolve bindings through Oxc, including aliases, and reject dynamic evaluation or escapes of the selected binding. Discovery uses literal export name hints. It is incomplete for escaped spellings, namespace access, re-exports, dynamic imports and other clients. It checks up to 16 matching providers and 256 candidate import pairs. `skipped` counts errors parsing candidate callers. The scan does not classify the whole import graph.

`PROVEN_EQUIVALENT` on a link refers to discarding a normal return **after corresponding calls have been reached with the same receiver, arguments and state**. The shared function prefix executes under the same dependencies and choices. No other observer may expose the changed export results to this execution. Observable effects, exceptions and divergence remain significant. This does not equate the argument expressions, callers, their control flow, actual loader behavior or the exported function values. The abstract rule is the separately checkable `Parity.Discard.sameCalls` above. The link check relies on Rust extraction and the reported ESM assumptions.

**Direct API observation.** A helper may have an independent `api_witness` marked `NOT_EQUIVALENT`. The witness checker constructs one fresh ordinary object with null prototype, aliased in every parameter position. Each name in `calls` is an own inert method returning the object. Accessing the same static field through any two arguments therefore yields the same value and the listed strict inequality guards are false. The checker follows up to 16 statements, recognizing only such skipped branches, direct method calls and a single helper level. The latter requires an exported unary synchronous function that stores a method result in a constant, throws only when it is falsy and returns that constant. Method arguments are parameter reads, supported primitive literals or flat literal records. No getters, spreads or imported calls are evaluated. Unrecognized paths yield no witness. The verifier never executes candidate code.

For reviewed fixtures, replay the direct call on each side after successful initialization, choosing the named function and witness from its emitted module report.

```js
function replay(fn, witness) {
  const shared = Object.create(null);
  for (const key of new Set(witness.calls)) {
    shared[key] = function () {
      return shared;
    };
  }
  const result = fn(...Array(witness.arguments).fill(shared));
  return { returnedArgument: result === shared, returnedUndefined: result === undefined };
}
```

At web tree `3b770303` against `7a3cf79aa`, `paintImageData` has two arguments, false guards on `width` and `height`, and calls `getContext` and `putImageData`. It returns undefined on side 0 and the shared object on side 1. These are possible JavaScript inputs regardless of TypeScript annotations. The four recorded caller statements discard that distinction. The two callers of `drawFramedImage` and `drawProfilePicture` contribute four more statements. Imported drawing dependencies leave their direct API paths outside the witness checker. All surrounding file changes retain their independent verdicts.

### Query projections and page state

The optional `query_projections` section of `emission --runtime` distinguishes two observations. The restricted result concerns decoded URL query values and listed consumer calls. A separate `null_witness` concerns direct JavaScript invocation of the helper. Neither claim changes the unrestricted comparison, its assumptions, exit code or file counts.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > /tmp/web.json
jq '.query_projections | {restricted, providers: [.analysis.providers[] | {export, null_witness, consumers: [.consumers[].sides[0] | {export, keys: [.calls[].key]}]}]}' /tmp/web.json
target/release/parity verify-proof crates/parity-core/proofs/SearchParam.lean
```

```js
export function first(value) {
  return Array.isArray(value) ? value[0] : value;
}
```

```js
export function first(value) {
  return typeof value === "string" ? value : value?.[0];
}
```

**Input contract.** For a given key, no occurrence means undefined. A single occurrence gives its decoded primitive string, including an empty string. Multiple occurrences give an ordinary dense array of those strings in order. Consumers receive a fresh record with exactly these lookup semantics for the recorded keys. Require stable ordinary data, no interfering aliases and standard intrinsics throughout, including the global Array binding and its isArray data property. Type annotations supply no evidence. The checker makes no claim about arbitrary search parameter objects, middleware, custom servers, proxies or unreachable routes.

Both helpers return a single string unchanged. Both perform the same index-zero read on an array, and both return undefined for a missing key. By [IsArray](https://tc39.es/ecma262/#sec-isarray), [typeof](https://tc39.es/ecma262/#sec-typeof-operator) and [optional chaining](https://tc39.es/ecma262/#sec-optional-chains), passing JavaScript null directly instead returns null on the array-test side and undefined on the other. `array_side` indexes the pair from zero. Reproduce the witness by calling each initialized helper with `null`. The URL spelling `?key=null` supplies a string.

**Source checks.** Require one named unary synchronous export and the exact emitted return statement shape above on each side. Reject shadowed Array, defaults, additional statements, generators, direct eval and other exports. The pure Rust check evaluates no candidate code. Pair relative named imports through independent unambiguous ESM resolution. For a listed consumer, every reference to that import must be a direct call in the same named synchronous export. Each argument must read a literal key from its stable parameter. Reject other parameter uses, arguments references, changed keys, nested callback reads, dynamic imports, unsupported re-exports and external dependencies. Remaining imports must resolve to byte-identical leaf modules. Record raw SHA-256 digests and half-open UTF-8 byte ranges before other normalization.

Apart from identical consumer bytes, only the [string intrinsic rules](#string-operations-under-an-explicit-receiver-assumption) can justify changed consumer code. The nested contract requires primitive string receivers for those changed calls and standard String and RegExp behavior including species and no legacy statics. The helper contract substitutes an equal observation at every permitted call. The surrounding code must run with corresponding initialized state, choices and dependencies under the runtime exclusions, without other observation of the changed exports or reentry outside the contract. This does not certify all importers, control flow reaching a page, initialization, or the framework.

The scan checks up to eight providers, 128 candidate modules across provider and consumer searches, 16 imports and 32 direct calls per consumer, 64 KiB and 8,192 syntax units per parsed module. Discovery uses literal text hints and can miss escaped spellings, different formatting or unsupported constructs. `truncated` records a provider or candidate limit. Absence of a link carries no credit.

The [Lean query theorem](../proofs/SearchParam.lean) proves equal actions for every finite list of UTF-16 values of one key under any common observation, including the same lookup of a shared array identity. It does not prove the decoder, JavaScript correspondence, caller code or regex changes. Emission records the digest and does not run Lean. Trust includes TypeScript emission, Oxc syntax and bindings, the exact return match, import resolution, consumer validation and the existing regex rule.

At web tree `3b770303` against `7a3cf79aa`, `singleSearchParam` feeds five keys in `getInitialState` and four in `getStockPageState`. These are the state computations after their loaders await search parameters. Next.js 16.5.0's `parseUrl` uses `searchParamsToUrlQuery` for relative and absolute URLs. For these keys on a clean ordinary object it collects strings in order and promotes duplicates to arrays. The proof starts at the decoded input. Direct invocation with `{latitude: null, longitude: "-73"}` chooses zero latitude on the baseline and fallback coordinates on the candidate. With `{list: null}` the baseline stock state throws and the candidate returns a null list. Neither witness establishes URL reachability.

### Awaited query loaders

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > /tmp/web.json
jq '.query_loaders | {scope, assumptions, matches: .analysis.matches}' /tmp/web.json
target/release/parity verify-proof crates/parity-core/proofs/QueryLoader.lean
```

`query_loaders` composes the restricted consumer result with a caller. The status belongs to each listed call contract. The top-level result and counters still compare individual modules. Follow `client` into `query_projections.analysis.providers[].consumers[]` by path for the query reads and both hashes. Recompute the report from the two source trees to validate the links. Schema validation alone only checks the report shape. `query_projections.duration_ms` includes this scan.

Require identical emitted loader bytes, one named async export, a simple object parameter and a first constant initialized by a single static import call of the form `client(await prop)`. Resolve the prop by binding, including aliases. Require the awaited binding and import to have no other uses. Reject eval, dynamic imports, `this`, `arguments`, other top-level statements apart from named imports and function declarations, and ambiguous local resolution. Check a final JSX descriptor site with an imported component and static prop names. The names identify the site and do not imply it runs on every path. Require every other direct relative import to resolve to identical bytes or pass the string rule under the same restricted intrinsic assumptions. Only `react/jsx-runtime` may be external at this level. The search examines up to 64 candidates and eight matches with 16 imports and 64 descriptor props per loader. Either search can truncate independently. Source hints may miss loaders.

**Observation and trust.** Begin after successful initialization, with corresponding ordinary data props and standard same-realm promises. A rejected or pending query never enters the state computation. On fulfillment, supply the consumer's fresh query record. Its equivalent computation leaves corresponding states for the same continuation, including abrupt completion. At corresponding effects require the same choices, including clock, external services, transitive bindings, JSX factory behavior and scheduling. Exclude user thenables, hooks, interleaved interference, source, resource and timing observations, and reentry outside this contract. This compares request arguments, order and corresponding results, including rejection and descriptors when reached. It establishes neither termination nor equality of wall time.

[QueryLoader.lean](../proofs/QueryLoader.lean) proves the abstract rule by induction on every finite reply history. Each related pair of steps must finish alike or issue the same request with related continuations for each reply. Exhausting replies at a request records that request with an unknown final outcome. The theorem assumes the client relation and step correspondence. The application to JavaScript trusts the static checks above, the existing projection and string rules, [Await](https://tc39.es/ecma262/#await) semantics and common execution of the remaining code under the contract. Lean checks no source translation or concrete service, and runs only under `verify-proof`.

For the web pair above the loader is `MtaDashboardLoader`. The proof composes `getInitialState` with location search, station loading and construction of six dashboard props. Direct edits in `searchLocations` and `getNearbyStations` pass the string rule at three sites. This leaves transitive dependencies, network and cache behavior, React rendering and framework delivery outside the proof. A null latitude still changes the station request outside the query domain.

### Checking a page's query binding through Suspense

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > /tmp/web.json
jq '.query_pages.analysis.matches[] | {path, suspense_path, loader, query_prop}' /tmp/web.json
target/release/parity prove-pages --emit-lean /tmp/Pages.lean --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web
target/release/parity prove-pages --check-lean /tmp/Pages.lean --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web
```

The optional `query_pages` section in the runtime report links a default async page to an already matched query loader. Its scan is included in `query_projections.duration_ms`. To independently check the forwarding obligation, use `prove-pages` with a fresh artifact outside the compared directories. Two directories can replace the Git arguments. See [the page proof schema](../../parity-cli/page-proof.schema.json).

**Read both statuses.** The historical comparison returns `UNSUPPORTED`. Exit 0 from `prove-pages` means Lean checked the selected page links. `application_status` still describes the full comparison. An invocation without eligible links, with a truncated query scan, or with a stale or modified artifact exits 2. Discovery uses literal hints and can omit unrecognized pages. A successful proof over a newly discovered set cannot certify an expected page inventory. Pin the artifact and check the expected paths. No page proof changes file coverage.

For a normal return under the report assumptions, the selected loader descriptor contains the original page binding in its query prop. This preserves identity even for a pending promise. An identical descriptor path must exist in the shared emitted bytes. Require a default async function with one stable destructured input, a sequence of single `const` declarations and a final JSX return. The query argument must occur just once and use the loader's query key. Reject additional reads, writes, defaults, computed keys, dynamic imports, `eval`, `this` and `arguments`. Link named imports by Oxc symbol and unambiguous resolution in both snapshots. Only `react` for Suspense and `react/jsx-runtime` for factories may be external. Changed direct dependencies may appear solely as opaque tag references. This does not verify their implementations.

The tree records named component tags and prop reads as UTF-8 declaration byte offsets within the shared emitted module. A null prop entry represents an opaque expression. Only direct identifier reads qualify for forwarding. Children are ordered lists with a single element for one direct child. An array must be dense and statically enumerated. Exclude spread, duplicate, special and non-data props. `suspense_path` contains zero-based child indices from the root to the boundary. Require a single child there with the resolved loader binding. The scan limits are 64 candidates, eight pages, 32 import bindings, 32 nodes, depth eight, 32 fields per descriptor and the standard parser budget.

[QueryPage.lean](../proofs/QueryPage.lean) follows each concrete path and checks the boundary, loader, UTF-8 key and parameter slot. A generated theorem proves that for every assignment of values to slots the selected lookup returns the value assigned to the original parameter. Both sides share the tree because the emitted page bytes agree exactly. Source strings cannot inject Lean syntax. The renderer emits keys as numeric byte lists. The namespace digest binds the source and emitted snapshots, tool and model metadata, assumptions and the three query reports without timings. Checking reconstructs the artifact before invoking pinned Lean on regenerated text and auditing the theorem dependencies. The limit is 256 KiB and the same 20-second and 2 GiB Lean limits as the host proofs.

This trusts TypeScript emission, Oxc resolution, slot extraction, the common tree, hashing, the renderer and standard JSX behavior preserving explicit props and children. Assume ordinary initialized bindings and no interfering mutation, component defaults, reflection or exotic props. The theorem does not establish successful page evaluation, actual child invocation, query decoding, framework routing or rendered output. The loader's stronger contract still requires valid query records and matching schedules and services.

At web tree `3b770303` the MTA page returns an `IosToolScreen` descriptor. Its child at index one is the Suspense boundary. `MtaDashboardLoader` receives `searchParams` directly. The changed `JsonLd` at index zero remains an opaque component. Replacing the query with a freshly resolved promise or passing a shadowed value prevents this link.

### Comparing button handlers through an optimistic state provider

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > /tmp/web.json
jq '.interaction_checks.analysis.matches[] | {view, provider, component, hook}' /tmp/web.json
target/release/parity prove-interactions --emit-lean /tmp/Interactions.lean --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web
target/release/parity prove-interactions --check-lean /tmp/Interactions.lean --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web
```

**Keep the two observations separate.** The historical pair links `TrainFilter` to `useMtaNavigation` in `mta-navigation-provider.js`. Its root changes from a `div` with explicit role `group` to a `fieldset` without an explicit role. The host proof still records that difference. For the interaction comparison, take the corresponding button closures in isolation after successful initialization. Compare effects and final states for the same sequence of invocations. The surrounding element, dispatch, native form behavior, layout, reconciliation, accessibility and navigation completion are outside this observation. Neither file gets aggregate credit.

The optional `interaction_checks` section identifies pairs before runtime normalization. The view has one directly exported synchronous function with a leading local import call and a final JSX return. Require the direct button and a button returned by a synchronous map callback in that order. Both must have explicit button type, pressed prop and ordinary click functions. Only the exact literal tag and role edit may differ. Check both hooks by named import, resolve the relative provider unambiguously on each side and require an ordinary named export. This establishes a call site, not that the exported hook invokes every function in the provider.

The provider edit replaces an unbound `undefined` argument of the imported React `useOptimistic` with a private leading `const` initialized by unbound `undefined`, or the reverse. Require the declaration to have exactly one reference, the resolved argument, and no writes. Reject `eval`, alias capture, other declaration edits and any changes to the remaining provider bytes. Under [GetBindingValue](https://tc39.es/ecma262/#sec-declarative-environment-records-getbindingvalue-n-s), after initialization both argument reads yield the same value if every unbound `undefined` read is standard and effect-free. A [cycle](https://tc39.es/ecma262/#sec-innermoduleevaluation) can expose a hoisted function before initialization. The local read would throw then. The CI fixture exercises this case on Node. The theorem assumes no such early use or retained effects from it.

A match records half-open UTF-8 byte ranges in each emitted file. `frame` covers the root tag through the start of the first shared prop. The two `handlers` mark function expressions. `alias.erased` includes the declaration and one following LF if present. `argument` marks the identifier. The five `fragments` hash, in order, the view prefix and suffix outside `frame`, then the provider before its first non-import statement, from the end of the optional declaration to the argument, and after the argument. Rust first compares the five pairs of slices byte for byte. The remaining code includes closures and their lexical context, including the URL builder, router arguments, pending update and refresh in the historical pair. Changing even one query key loses the link.

[Interaction.lean](../proofs/Interaction.lean) checks equality of the five fragment identities, handler offsets relative to the common suffix, and initialized seed observations. It also checks inequality of the host tags and hypothetical early read results. The model quantifies over every shared deterministic transition function on these projected continuations, any initial state and every finite event list. Corresponding replies and schedules can be part of the inputs. This is a congruence proof. The kernel does not interpret JavaScript, React or URLs. It trusts hashing, the frontend and the argument that the omitted syntax cannot influence the selected continuation under the [reported assumptions](../../parity-cli/interaction-proof.schema.json). In particular require corresponding imports, ordinary data and no observations through the parent or changed view, including reentry.

Use a fresh artifact outside the inputs. As with pages, a successful proof covers only listed pairs. Check `application_status`, the expected inventory and the pinned artifact. The CLI binds the original and emitted snapshots and exact assumptions, regenerates the expected bytes and audits Lean's output. Limits are 64 candidate views, eight matches, 8192 syntax units per module, 256 KiB per proof, 20 seconds and 2 GiB for Lean. Literal discovery hints can miss other controls. Absent links, truncation and changed certificates cannot pass.

### Checking search handlers at their JSX callers

```sh
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-controls --emit-lean /tmp/Controls.lean --against "$base" --root apps/web > /tmp/controls.json
jq '{status, application_status, callers: [.binding.control_checks.analysis.matches[].caller]}' /tmp/controls.json
target/release/parity prove-controls --check-lean /tmp/Controls.lean --against "$base" --root apps/web
```

The historical comparison moves `IosSearchField` destructuring from the parameter to a leading `const` and changes `div role="search"` to `search`. The wrapper difference stays unresolved. For a successful invocation reaching the final return, compare the projected children, including the four inline input functions. A trailing `...props` can replace a handler. For example, a caller supplying `onChange` would bypass the local update despite the TypeScript omission. The MTA caller supplies `onValueChange` instead.

`emission --runtime` reports optional `control_checks` before normalization. Check the paired host literals, label and input in fixed child positions, imported JSX constructors and single-use object rest binding. Replace only the exact opening host tokens in memory, then require the existing read-only [data props](#moving-a-destructuring-parameter-into-the-body) rule with no defaults. The remaining code, including callbacks and imports, must match. Accept a named relative import resolving to this export in both trees and a single matching JSX construction with explicit unique data keys. Reject computed properties, spreads at the caller, key, ref, overrides, writes and dynamic scope. Caller bytes must agree modulo checked binding commas. Discovery can miss sites, including aliases through barrels and callers with other changes. Each link records original emitted UTF-8 ranges, hashes and the supplied keys in sorted order. Require the expected caller inventory and pin the proof.

[Control.lean](../proofs/Control.lean) follows [DataProps.lean](../proofs/DataProps.lean) in the generated file. Rust interns keys per pair, reserving 0 through 3 for `onChange`, `onFocus`, `onBlur` and `onKeyDown` in handler span order. Other numbers follow first occurrence in the binding then the sorted caller keys. The kernel checks that every supplied event name is bound before [rest copying](https://tc39.es/ecma262/#sec-copydataproperties). For arbitrary values and any enumeration of the supplied keys or a subset, no event name survives copying. Both patterns deliver the same values and rest entries to any common child continuation. The proof trusts extraction, interning, linking and the argument that the unchanged code acts as this continuation under the [recorded assumptions](../../parity-cli/control-proof.schema.json). It does not interpret JavaScript.

Assume initialized strict modules, corresponding imports, hooks, replies and ordinary immutable JSX props without extra keys. Exclude observations of the parent and any interaction through it. This leaves browser dispatch, CSS, accessibility, reconciliation, caller reachability and actual navigation outside the theorem. Neither discovery nor this proof lowers the aggregate unresolved count. The check uses the same regeneration and Lean limits as `prove-interactions`, with 64 combined view and caller candidates, eight pairs, at most 32 explicit fields per pattern and caller and 8192 syntax units per module.

### Proving a private destructuring move from its callers

Run `parity emission --runtime before after` with the default assumptions. This example qualifies in either direction.

```js
function choose({ value = 1, ...other }) {
  return () => [value, other];
}
export function run(read, tag) {
  return choose({ tag, value: read() });
}
```

```js
function choose(input) {
  const { value = 1, ...other } = input;
  return () => [value, other];
}
export function run(read, tag) {
  return choose({ tag, value: read() });
}
```

The public caller can receive any values. In both versions a throw while evaluating `read()` stops before the call. On success, even if `read()` returns `undefined`, the object has an own data property named `value`. A getter on `Object.prototype` cannot intercept this read. Removing the property entirely could invoke such a getter. Parity blocks that case.

#### Why the argument guarantee holds

1. The [frontend](../src/frontend/data_props.rs) compares strict modules after emission. Exactly one top-level synchronous non-generator function declaration changes. Check every reference to its immutable module binding on each side. Require 1–64 ordinary direct calls outside the helper with a sole fresh object literal argument or the immediate result of a [verified record producer](#record-return-summaries). Block exports, aliases, writes, eval references, indirect calls and escapes. Calls nested in the surrounding code count even when unreachable.
2. [ArgumentListEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-argumentlistevaluation) and [PropertyDefinitionEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-propertydefinitionevaluation) preserve evaluation of the unchanged argument expressions. Require unique static data keys, at most 64, including every requested property. Reject `__proto__`, spread, methods, accessors, computed keys and extra fields without a rest binding. Object literal definition creates own properties without invoking inherited setters.
3. [FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation) and [IteratorBindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-iteratorbindinginitialization) install the sole parameter. A local [lexical declaration](https://tc39.es/ecma262/#sec-let-and-const-declarations-runtime-semantics-evaluation) instead reads the sole parameter exactly once before the unchanged continuation. Both functions have length one and use unmapped arguments. The added identifier cannot capture any other reference. The original bindings are mutable, so the rule rejects writes anywhere, including in closures.
4. Both forms run [BindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-bindinginitialization) in the same order on the fresh object. [KeyedBindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-keyedbindinginitialization) uses a primitive literal default only for `undefined`. Literal defaults cannot inspect the environment. [CopyDataProperties](https://tc39.es/ecma262/#sec-copydataproperties) visits the same remaining own enumerable keys in runtime order and builds a corresponding fresh rest object. Arbitrary property values pass through without coercion.

#### Evidence and limits

`closed_binding` rows include both emitted hashes, the original as the canonical representative, declaration and pattern ranges, the new parameter and leading declaration, and every call and argument range. All spans are half-open UTF-8 byte ranges. The sorted `keys` are membership evidence only. Property order comes from the unchanged literal. The gate checks the evidence digest, counts, ranges, corresponding calls outside the declaration and required key sets. Recompute from trusted snapshots whenever using this evidence. The digest alone cannot establish completeness.

```sh
target/release/parity verify-proof crates/parity-core/proofs/ClosedBinding.lean
```

The [abstract theorem](../proofs/ClosedBinding.lean) treats argument evaluation as a common stopped outcome or an ordered list of own data entries. A missing key and a present `undefined` have different representations. It proves that coverage avoids even distinct fallback lookups, changing cell writability preserves the values read, and a common continuation receives corresponding fields and ordered rest entries. The proof checker verifies pinned bytes and audits all four theorems for axiom dependencies. Emission applies the structural rule without launching Lean. Source correspondence, exhaustive use analysis, runtime key enumeration, stable state and the shared continuation remain trusted. This proves no equivalence for callers outside the checked module that can obtain the helper. Public moves remain subject to the separate contract below.

#### Record return summaries

A producer is an ordinary synchronous top-level function declaration with a stable binding. Its only statement returns an object literal or a tree of conditional expressions with object literal leaves. The [analysis](../src/frontend/data_props/records.rs) requires the same sorted set of 1–64 unique own data keys at every leaf, with at most 16 leaves. The sort establishes membership only. Runtime order and values still come from the actual branch.

```js
function record(read, flag) {
  return flag ? { x: read(), a: 1, b: 2 } : { b: 2, x: read(), a: 1 };
}
function view({ x = 7, ...rest }) {
  return [x, rest];
}
export function run(read, flag) {
  return view(record(read, flag));
}
```

Move the pattern to a leading `const { x = 7, ...rest } = input` inside `view(input)`. For [EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall), the caller evaluates the entire argument before entering the consumer. The [return statement](https://tc39.es/ecma262/#sec-return-statement-runtime-semantics-evaluation) of an ordinary producer passes the selected value through directly. Throws, effects or nontermination in the unchanged argument or branch evaluation are preserved. On normal return each requested key is already an own data property. The consumer has a single argument, so no subsequent operand can intervene. The rule rejects stored results, unknown factories, mutable declarations, optional invocation, accessors, spreads, computed keys, async functions and generators. An unsupported branch blocks the entire summary even if a test never visits it.

The default runtime uses Oxc symbols to find local declarations. An imported function can compute a field value without any promise about the value. An imported function **cannot** establish the shape of the returned object in this profile. The [closed ESM check](#closed-synchronous-initialization) can use a named import through aliases and re-exports. [GetBindingValue](https://tc39.es/ecma262/#sec-module-environment-records-getbindingvalue-n-s) reads the live target. Both graphs must resolve to the same module and binding. Require an identical emitted provider with a stable exported function declaration. The graph allows up to 16 relocated consumers in distinct modules. The separate package comparison retains its identical-body requirement.

`closed_binding_rule` pins the v2 rule and Lean source. Each factory-backed call has a `producer` with the function name, declaration range and literal ranges in source order. An optional `import` identifies the local alias and zero-based defining module in the closed graph. These ranges belong to the defining module. The [composition theorem](../proofs/ClosedBinding.lean) proves that key guarantees on both branches suffice for any common branch selection or stopped evaluation. It assumes the expression tree, common evaluation, fresh object contents and continuation. It does not verify the parser, static reference inventory, emitted graph or the correspondence of JavaScript executions to those inputs. Recompute with the trusted CLI. Schema and digest checks alone do not establish those facts.

### Moving a destructuring parameter into the body

```js
export function Card({ title, count = 1, ...rest }) {
  return render(title, count, rest);
}
```

```js
export function Card(input) {
  const { title, count = 1, ...rest } = input;
  return render(title, count, rest);
}
```

`emission --runtime` finds these moves in either direction without a function name or type annotations. Review `data_props_obligations` on the default runtime report. They carry no verification credit. For example, catching `Card(null)` in Node can reveal whether the diagnostic identifies the argument as `input`. Nullish calls can also throw identical messages for some patterns. TypeScript props declarations do not prevent either outcome.

```sh
target/release/parity emission --runtime --against HEAD~1 --root apps/web > review.json
jq '.data_props_obligations[]? | [.runtime_path, .binding.export, .required_assumption]' review.json
target/release/parity emission --runtime --assume-data-props before/ after/
target/release/parity verify-proof crates/parity-core/proofs/DataProps.lean
```

Use `--assume-data-props` only under the following caller contract. On both sides **every** invocation of every relocated export, including aliases, construction, re-entry and calls outside the tree, receives a non-null ordinary first argument object. All own properties are data properties. Its prototype is null or an unmodified intrinsic `Object.prototype`. This excludes proxies, accessors and exotic objects. No observation of weak reachability or garbage collection is permitted. The other runtime assumptions still apply. The objects need no declared schema. Property values can include `undefined`, functions, symbols, aliases, signed zero or any other JavaScript value. Parity does not infer this contract from JSX or prove callers satisfy it.

#### Rule and trust boundary

- Match one ordinary function declaration exported directly or by a same-name local export list per changed module, with one argument, a nonempty flat pattern of up to 64 shorthand properties, optional primitive literal defaults (number, boolean, string or null) and optional identifier rest. Reject computed keys, aliases, `__proto__`, rebindings, parameter initializers, body directives, references to `eval` and additional edits. Both modules must pass strict ESM syntax and semantic checks within the 8,192-unit parser budget.
- Compare pattern bytes and ASTs, remaining statement ASTs, and the surrounding bytes including the rest of the module. Permit ASCII indentation changes at the insertion point. On the local side require a single leading `const` initialized by the simple parameter. Its only reference must be that initializer. Check symbol redeclarations and writes on both sides, including assignments in nested functions. The parameter version allows assignment and the `const` version would throw. A captured outer `input` could also silently change the result.
- Under [FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation), both functions have length one and strict unmapped arguments. Parameter and [lexical declaration](https://tc39.es/ecma262/#sec-let-and-const-declarations) initialization use the same [BindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-bindinginitialization). The extra parameter read is initialized and local. The supported pattern cannot execute user code during initialization. The declared names receive the same property values, literal fallbacks exactly for `undefined`, and a corresponding fresh rest object via [CopyDataProperties](https://tc39.es/ecma262/#sec-copydataproperties) in the same key order, including enumerable symbols. The shared body can observe the values and mutate objects through them. It cannot reassign the moved slots or access the extra argument binding.
- The [Lean theorem](../proofs/DataProps.lean) proves agreement for a common read-only continuation over abstract bindings with either writability, ordered enumerable entries and a shared rest operation. It models `undefined` by `none`. It assumes a common lookup and ordered entries. It does not model JavaScript object allocation, function instantiation, scopes or the body. Run `verify-proof` separately. Emission checks the structural rule in Rust and records the theorem digest with `checked_during_emission: false`. Trust includes the domain contract, TypeScript, Oxc syntax, spans, name and write resolution, the rule implementation and its correspondence to ECMAScript.
- The flag adds `+data-props-v1` to the selected runtime profile. A `data_props_equivalence` row stores both emitted hashes and uses the original emitted bytes as the common representative. `binding.parameter_side` selects the zero-based side with the destructured parameter. `patterns` and `declarations` give half-open UTF-8 ranges in each emitted module. `input` and `initializer` locate the parameter identifier and leading declaration on the other side. The aggregate `runtime_data_props_equivalence` evidence kind allows mixed structural rules. Inspect all rows and assumptions. Unrelated unresolved changes still block the aggregate.

In the historical Web comparison against `7a3cf79aa`, this contract discharges twelve component changes including `IosScreen`, `PairingButton` and `EpisodeMenu`. With this flag alone the unresolved count drops from 598 to 586. Combined with `--assume-string-intrinsics=unicode-17 --assume-global-undefined` it drops from 519 to 507. The extra body changes in `IosSearchField` remain unresolved.

#### Prove the binding move for a particular JSX caller

```sh
cargo build --locked --release -p parity-cli
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-props --emit-lean /tmp/props.lean --against "$base" --root apps/web
target/release/parity prove-props --check-lean /tmp/props.lean --against "$base" --root apps/web
```

The command also accepts two directories in place of the Git options. Use a fresh path for emission and Lean 4.36.0 for both operations. The [proof schema](../../parity-cli/prop-proof.schema.json) references the runtime and emission schemas. The command discovers callers without a function name or data props flag. An example change moves `function Button({title, ...other})` to `function Button(input)` with a first statement `const {title, ...other} = input`. A call like `<Button title={value} disabled />` emits a fresh object with two own data properties. Calling the same export with `null` can still change the thrown message.

**Scope.** A successful command exits 0 for exactly the listed links. Check `application_status` separately. Each site proves the component's initial bindings, literal defaults and ordered rest object passed to the same continuation. Inspect `evaluation` on each match to see where the proof starts.

- `paired_values` starts after corresponding field evaluations and spread choices. The field correspondence remains an assumption.
- `from_bindings` starts just before evaluating the config argument. The outer factory and component reads must already have succeeded in corresponding states. The proof derives field and branch correspondence from the recorded lexical slots and a shared machine for primitive operations. It also covers abrupt completion during config evaluation.
- `mapped_bindings` starts before config evaluation in two modules whose surrounding bytes differ. It requires the read transitions for the listed slot pairs to correspond. See the [worked example](../../parity-cli/docs/api.md#walk-through-a-jsx-proof).
- `caller_flow` starts at parameter binding across changed callers. Other modes with a `flow` field have this additional theorem too.

Use `parity prove-props --require-arguments --emit-lean /tmp/args.lean before after` to require `from_bindings` at every site. Use the same flag with `--check-lean` to reapply the policy. It blocks any mapped or paired-value match, recorded gap or skipped inspection before proof execution. All modes reject an empty match list, a truncated scan, stale artifacts and failed kernel checks. These failures exit 2. Require the expected site inventory separately. Calls can disappear from a freshly generated proof and unobserved callers can exist.

**Recognition.** Before normalization, `emission --runtime` reports optional `prop_links` without running Lean or clearing any file. Compare stable named function exports using the read-only relocation rule above. Both direct relative imports must resolve unambiguously to that provider. Resolve the component alias and `jsx` or `jsxs` from `react/jsx-runtime` using Oxc. Every reference to the selected local component import in that module must be the first argument of a recognized two-argument call. A separate alias or another module is a separate obligation. Pair equal-length lists in source order. Require the same factory, import specifier and supplied key tree. Conditional-only matches additionally require identical emitted bytes of the selected call. The `from_bindings` rule requires byte-identical caller modules outside the selected config and equal independently lowered plans. For example, `title={data.title}` and `title={data["title"]}` can qualify. A change to `data.type` cannot. A second unrelated change to the caller blocks `from_bindings`. The narrower declaration check below can still apply to a byte-identical call.

**Config evaluation.** Following ECMA-262 [ArgumentListEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-argumentlistevaluation), [ResolveBinding](https://tc39.es/ecma262/#sec-resolvebinding), [GetValue](https://tc39.es/ecma262/#sec-getvalue), [ToBoolean](https://tc39.es/ecma262/#sec-toboolean) and [EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall), the [Rust projection](../src/frontend/evaluation.rs) produces two ordered `arguments` plans.

- `read` identifies an Oxc-resolved binding by its declaration's UTF-8 identifier range. Lean uses the start offset as the slot ID. Require a unique earlier declaration. A written `let` can supply a live read for an otherwise identical config environment. It disables mapping, initialization and flow. An unbound `undefined`, `Boolean` or `Math` outside a callback becomes a global read. A shadowing local remains a lexical read. In particular, the compiler never folds `Boolean(x)` into `!!x`.
- `literal` interns the exact string, numeric, Boolean or null token. Caller literals cost one expression node per started 256 UTF-8 bytes, up to 1,024 bytes including delimiters. `get` evaluates its receiver before reading a static string key. Dot and string-literal bracket syntax use the same decoded key. `choose` evaluates only the selected arm, and `negate` uses the machine's truth operation. No type annotation or assumption of a getter-free receiver is needed.
- `field` and `branch` build entries in creation order. Nested `object` expressions use the same restricted data properties. An `array` evaluates up to 32 dense elements in order under [ArrayAccumulation](https://tc39.es/ecma262/#sec-runtime-semantics-arrayaccumulation). The fresh container cannot escape during construction, so the model materializes it only after all elements succeed. Holes and array spreads are unsupported.
- A [logical operation](https://tc39.es/ecma262/#sec-binary-logical-operators-runtime-semantics-evaluation) evaluates its left operand once. `and` takes the right branch for a truthy value, `or` for a falsy value and `nullish` only for null or undefined. Otherwise it returns the original value, preserving identity and signed zero.
- `call` records a resolved named import and one to eight arguments. `apply` records a lexical or global call. Both evaluate the callee before arguments and pass an undefined receiver. `method` saves the base, reads the method once, evaluates up to eight arguments from left to right, then invokes the saved function with the base as receiver. The external operation includes callable checks, effects, identity and throws. Calls through a hoisted local declaration cannot establish closed caller flow. Nested production `jsx` and `jsxs` calls require a tag and supported object. Zero-argument imported initializers use the separate linking rule below. Optional calls, spreads in argument lists and computed method calls remain unsupported.
- `optional_get` supports a single static optional read. Evaluate the base once and skip the getter only for null or undefined. An unparenthesized longer chain stays unsupported. A computed access evaluates both operands in order, then assumes the corresponding property-key conversion and lookup, including possible exceptions.
- `binary` keeps operand order and distinguishes `===` from `!==`. The machine supplies [IsStrictlyEqual](https://tc39.es/ecma262/#sec-isstrictlyequal), including NaN, equal signed zeros and identity. Lean complements its Boolean result for inequality. The theorem holds for every shared predicate and makes no simplification such as `x === x`. For `>`, `+`, `*` and `/`, the two operands are evaluated before a shared, stateful ECMAScript operation. This includes coercions and exceptions. It does not assume real arithmetic or a particular runtime type.
- An untagged `template` records the cooked head and up to 16 ordered substitutions. [Template evaluation](https://tc39.es/ecma262/#sec-template-literals-runtime-semantics-evaluation) converts each value using [ToString](https://tc39.es/ecma262/#sec-tostring) before the next expression. A conversion can mutate state or throw. Tagged templates and cooked text that cannot be represented as valid UTF-8 are excluded.
- Each selected config permits 256 lowering steps at depth up to 24. Each nonempty template segment costs one step per started 256 UTF-8 bytes, with a maximum of 1,024 bytes per segment. The same limit applies per literal. Property names remain limited to 256 bytes.

The [Lean evaluator](../proofs/Evaluation.lean) threads state through these operations. A machine can record getter events, mutate state or throw. The first abrupt completion keeps the state reached so far and prevents later reads and invocation. The [`builds` theorem](../proofs/Arguments.lean) connects the static key check to every successful evaluation. The generated `ArgumentsAgree` theorem checks the two plans for equality, proves matching completion and state for every shared machine and initial state, then applies relocation to the computed entries. The [trace tests](../../parity-cli/applications/argument-trace.lean) check short-circuiting and order alongside production React proxy tests in Node and Bun.

This is a compositional theorem. It requires the two executions to reach the config with corresponding state, including lexical values, identity relationships, heap, external choices and live imports. The primitive transitions, including any intercepted reads, must preserve that correspondence. This does not verify arbitrary getter implementations or termination. Fresh ordinary literal storage is unobservable until exposed. Allocation, engine-specific diagnostic text, source and stack inspection remain excluded. Rust slot resolution, primitive token and key interning, operation order and the translation to Lean remain trusted.

**Creating and invoking callbacks.** For an ordinary function expression used directly as a data property, [PropertyDefinitionEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-propertydefinitionevaluation) supplies a name for an anonymous function. [InstantiateOrdinaryFunctionExpression](https://tc39.es/ecma262/#sec-runtime-semantics-instantiateordinaryfunctionexpression) captures the current environment. A named function also receives a private self binding. [OrdinaryFunctionCreate](https://tc39.es/ecma262/#sec-ordinaryfunctioncreate), [SetFunctionName](https://tc39.es/ecma262/#sec-setfunctionname) and [MakeConstructor](https://tc39.es/ecma262/#sec-makeconstructor) produce an ordinary function with its own identity. The machine assumes corresponding fresh function and prototype allocation. This model covers ordinary calls only. It excludes construction, reflection, source inspection and the timing of event dispatch.

The [closure conversion pass](../src/frontend/evaluation/closure.rs) resolves each identifier with Oxc. A parameter becomes its positional index. Other supported references share a cell by declaration identity, ordered by first occurrence, including untaken branches. The function's name, emitted text digest, arity, result handling and lowered body must correspond. A body edit therefore requires a different proof rule.

[Lean](../proofs/Evaluation.lean) creates suspended reads without calling them. At ordinary invocation, bind missing parameters to undefined and ignore extra arguments. Read a captured cell in the state at that point in the body. A getter can change a live import before a subsequent read. An unqualified identifier call saves its callee before evaluating its arguments and passes an undefined receiver. Calls inside the body require corresponding terminating transitions. As in [ReturnStatement](https://tc39.es/ecma262/#sec-return-statement-runtime-semantics-evaluation) and [void](https://tc39.es/ecma262/#sec-void-operator), forwarding and discarding a result differ on normal completion. Both propagate the first throw. The [slot proof](../proofs/SlotMap.lean) checks callback index bounds, unique captures and use of each capture. It proves that renaming outer slots preserves the suspended reads and subsequent invocation for every state and argument list. Body indices are relative to the callback frame and stay fixed.

The executable `closure` form supports ordinary function expressions in fields and named expressions in other value positions, including conditional arms. It requires up to eight simple parameters, 16 captures, 4,096 emitted bytes and a single supported return or expression statement. An outer `void` discards a result. Calls through a member retain the receiver. Emitted arrows, generators, default and destructured parameters, `arguments`, implicit `this` and self references remain outside this executable form.

The distinct `allocation` form covers creation of named multi-statement, nested, async and certain conditional functions, plus zero-parameter methods inside nested data objects. It records the function kind, name, arity, exact source digest, resolved outer cells and global names. Oxc excludes internal bindings and rejects mutable captures, direct eval, `super` and unsupported parameters. The machine receives suspended cells. It never evaluates these bodies. Only creation under corresponding environments is checked. A consumer that invokes one must supply the corresponding external transition. Nested data objects can also carry `ref` as a field. The selected component's own config still rejects methods and reserved props. See the [CLI example](../../parity-cli/docs/api.md#follow-a-deferred-callback).

**Bindings across changed modules.** Inserting a declaration can shift every subsequent byte offset. Conversely, swapping two parameters can leave a use of `data` at exactly the same offset while changing which argument it reads. ECMA-262 [ResolveBinding](https://tc39.es/ecma262/#sec-resolvebinding) and [GetIdentifierReference](https://tc39.es/ecma262/#sec-getidentifierreference) follow the environment chain. [FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation) establishes parameters and local bindings. [Module environment reads](https://tc39.es/ecma262/#sec-module-environment-records-getbindingvalue-n-s) can follow live imports or throw.

The [Rust check](../src/frontend/prop_links/slots.rs) requires the same emitted bytes for the entire stable named function export and the same relative call position. It records each config read in lowering order, including nested JSX, and checks the Oxc declaration on both sides. A local must occupy the same position in the function. A named import must have an identical import declaration. A module function must have identical declaration text. Require identical declaration bytes and identifier positions within each declaration, with no writes or redeclarations. Reject other external slots. A failed mapping can still leave a `paired_values` proof. It earns no config evaluation claim.

In `slot_map`, `functions` locates the enclosing functions and `pairs` lists unique bindings in first-read order. Each pair has a `kind`, two `declarations` and two identifier ranges in `slots`, original first. The [Lean model](../proofs/SlotMap.lean) checks one-to-one coverage of both read sets, including unselected branches. It renames the candidate slots to the original offsets and checks exact equality of the resulting plans. By structural induction, evaluating a renamed plan equals evaluating the original candidate plan with its reads redirected. This holds through stateful getters, throws and conditional evaluation. The resulting `MappedAgree` theorem applies the binding relocation to the computed fields.

The theorem requires a common abstract state where paired reads have corresponding transitions. This is a premise about runtime values, identities, lexical captures, exceptions and effects. Unchanged declaration text alone cannot establish it. In particular, dependencies and earlier initialization can change. Rust and Oxc remain trusted for the link from source to these slots. A mapped match by itself gives no entry evidence. A separate flow proof can establish the path to the config.

**Closed paths across changed functions.** Use `--require-flow` for a comparison starting with corresponding argument lists. The [Rust pass](../src/frontend/prop_links/flow.rs) works on two Oxc-resolved paths to one paired config. The accepted control-flow graph has one continuing edge at each guard. The other edge leaves the observation. Every preceding statement on that path must lower completely. A path can include single-name and flat array `const` definitions, direct function declarations, expression statements, early-return guards, conditional and logical branches, and the earlier elements, fields, tags and factories in containing expressions. There are no joins after alternatives, loops or implicit assumptions about intervening statements.

[FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation) and [BindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-bindinginitialization) determine the initial slots. Use the same ordered single identifiers, object patterns and literal field defaults as modeled initialization. Array parameters, rest, parameter initializers and writes are unsupported. The total budget for locals and imports is 128 slots. Both sides must have the same caller export and corresponding imports by specifier and exported name. Calls to named imports assume shared external transitions. A single-name `const` initialized by a zero-argument named import call records the imported slot. The kernel checks membership in the import table, reads through the current environment, calls with an undefined receiver and binds the normal result. Either a failed read or a throw stops execution. A separate linked initialization proof can constrain the body. Flow itself uses the external call assumption. Fragments block flow.

[Lean](../proofs/CallerFlow.lean) compiles the two paths independently. The address space at a step consists of the initialized locals in order followed by the named imports. A store checks the initializer against the old address space before introducing a distinct slot. Recompute addresses after each store. Check all potential reads, including captures and untaken alternatives. Callback parameter indices stay local. Unknown reads, redeclarations, incomplete paths and invalid projected keys fail compilation. Both compilations must succeed and yield identical code, patterns and live import identities. These checks use definitional equality in the kernel. The theorem quantifies over the primitive machine, argument list, state and continuation.

Execution creates new immutable local values in order. Every import read uses the current state. The result distinguishes a throw, a bypass and a reached config with ordered fields. On success, the relocation theorem applies to the computed fields. A bypass stops before the other arm, including an early return expression. No claim covers the other arm's result, unobserved siblings after the config, external implementations, module startup or the full function. Oxc binding resolution, path extraction, source locations and translation to Lean remain trusted.

**Array bindings.** The [iterator model](../proofs/Iterator.lean) follows [IteratorBindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-iteratorbindinginitialization). For `const [first,,last] = source`, evaluate the initializer against the incoming bindings. Acquire the iterator and cache its next method once. Each step calls that method with the iterator receiver, checks the result is an object and reads `done`. After exhaustion, remaining names receive `undefined` without further calls. Even an unused name can trigger a getter. The entry model initializes each name in order. The flow model accumulates private values and makes them available to later statements on success. No supported code can access an intermediate local during this operation.

- [Elision](https://tc39.es/ecma262/#sec-runtime-semantics-iteratordestructuringassignmentevaluation) uses [IteratorStep](https://tc39.es/ecma262/#sec-iteratorstep) without a value read. Node 26.13.1 follows this rule. In the regression fixture Bun 1.4.5 also reads `value` for a skipped element, which can throw. The proof quantifies over both settings of `readElision` with the **same** setting on each side. It cannot justify moving between engines.
- [IteratorClose](https://tc39.es/ecma262/#sec-iteratorclose) runs for any still-open iterator, including an empty pattern or one that consumed the last value without seeing a done result. A missing return method succeeds. Otherwise call it on the iterator and require an object. Throws from opening, stepping, reading or closing propagate immediately. A failed step or value read never starts another close.
- External operations include `GetIterator`, method lookup, calls, object checks, property access and error construction. They must correspond in effects and completion. No native array or hook result shape is assumed. Patterns allow at most 16 positions including holes. Defaults, nesting, rest and unstable names block a closed path. The compiler preserves the exact position of each hole and checks fresh, distinct targets before subsequent reads.

**Hoisted declarations.** [FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation) creates lexical cells before instantiating the body's direct function declarations. An ordinary or async function can capture a later `const` without reading its value. The compiler keeps two sets of addresses. At allocation the complete local layout is available for capture. At an expression only previously initialized slots are readable. This also permits cyclic references between functions without executing either one.

**Capture layouts across modules.** The [capture pass](../src/frontend/prop_links/captures.rs) compares the two versions of one exported caller. It uses Oxc symbol resolution following [ResolveBinding](https://tc39.es/ecma262/#sec-resolvebinding) and [GetIdentifierReference](https://tc39.es/ecma262/#sec-getidentifierreference). For each direct function declaration, require identical emitted declaration bytes and collect distinct external names in traversal order, including references in nested closures. Exclude bindings declared inside the function. Its own declaration name belongs to the enclosing scope and can be captured recursively.

| Target     | Evidence                                                                                                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `local`    | The actual identifier span resolves to a caller parameter, single-declarator `const` or direct function. Require the same declaration kind, position, identifier byte offset and SHA-256 of the emitted parameter, declarator or declaration. |
| `imported` | Stable named import with the same module specifier and exported name. Reading the live value is deferred.                                                                                                                                     |
| `module`   | A stable top-level function or `const`. Compare the SHA-256 of the emitted declaration and the identifier offset within it. Assume corresponding cells including initialization state, values and transitive dependencies.                    |
| `global`   | The same name has no lexical declaration in either module. This leaves global lookup and possible failure to the runtime.                                                                                                                     |

The [Lean checker](../proofs/Captures.lean) requires distinct origin descriptors and slots, resolves each local edge to its canonical index, checks declaration and capture name uniqueness, then proves equal graphs and ordered allocations for every shared allocation operation. In a closed flow the [path checker](../proofs/CallerFlow.lean) additionally resolves those edges against the complete local frame, independently of the live import table. Missing targets and premature reads fail. The Rust frontend, Oxc reference classification, source hashes, and correspondence between source and encoded addresses remain trusted.

A `capture_layout` is an independent claim about declaration code and lexical addresses. Even when a captured initializer is unchanged, a dependency can supply a different value. This claim alone establishes neither the value of any cell nor execution reaching the selected JSX. A `paired_values` site keeps its existing premises. Fresh function identities and corresponding external environments remain assumptions. A direct call through a local hoisted declaration blocks closed flow. Any call through an alias or external code requires a corresponding call transition. The layout theorem does not establish the result or effects of that call.

Limit each layout to 16 direct functions and 64 distinct name captures counted across functions. Each declaration allows 8,192 UTF-8 bytes and eight simple parameters. Reject generators, unstable captures, `arguments`, unsupported module bindings, unrecognized origins and direct eval. A missing layout prevents flow through these declarations. The separate prefix initialization rule excludes hoists.

**Caller entry.** A `from_bindings` match can additionally include an `entry` plan per side. To require one for every observed reference, with no opaque steps, use the following policy on both runs. It includes all checks from `--require-arguments`.

```sh
parity prove-props --require-entry --emit-lean /tmp/entry.lean before after
parity prove-props --require-entry --check-lean /tmp/entry.lean before after
```

The [path projection](../src/frontend/prop_links/entry.rs) starts after parameter initialization with fresh body bindings in a stable, synchronous, named function export. Both sides must have the same sequence of actions and emitted UTF-8 byte ranges. The path ends immediately before evaluating the selected config. The projection follows these ECMA-262 rules.

- [Expression statements](https://tc39.es/ecma262/#sec-expression-statement-runtime-semantics-evaluation) use GetValue and keep the resulting state. The `effect` action propagates a throw and continues on every normal result, including `false` and `undefined`. This path ends at a later return, so it can discard the earlier completion value. Registering a callback leaves its later execution outside the observation.
- [BindingEvaluation](https://tc39.es/ecma262/#sec-bindingevaluation) evaluates a single `const` initializer before storing into its slot. A zero-argument call to a named import reads the callee, applies a shared state transition that can throw, then stores only on success.
- [IfStatement](https://tc39.es/ecma262/#sec-if-statement-runtime-semantics-evaluation) with a lone early return continues on a falsy test. Inside the [final return](https://tc39.es/ecma262/#sec-return-statement-runtime-semantics-evaluation), [conditional](https://tc39.es/ecma262/#sec-conditional-operator-runtime-semantics-evaluation) arms require the appropriate truth value. For a [logical right operand](https://tc39.es/ecma262/#sec-binary-logical-operators-runtime-semantics-evaluation), use the same truthy, falsy or nullish test as expression evaluation. A bypass ends the observation at that decision, before the other arm or early return expression.
- [EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall) and [ArgumentListEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-argumentlistevaluation) require factory and tag reads before the config, including enclosing JSX. Record earlier static property values and [array elements](https://tc39.es/ecma262/#sec-runtime-semantics-arrayaccumulation) in source order. Fresh containers remain inaccessible here. Reject paths through deferred bodies, unknown control flow, intervening spreads, computed fields or array holes.

The path allows 32 descent steps, 64 actions and 128 expression lowering steps with the config depth limit. An unsupported earlier evaluation or declaration, including one that exceeds its expression budget, becomes a `fragment` at its recorded range. Unsupported paths have no entry plan. The [Lean theorem](../proofs/CallerEntry.lean) assumes the two interpretations of each fragment agree on state, result and abrupt completion for every incoming state. It proves equal state and route (reach, bypass at the same guard, or throw) and composes the reached case with the config and binding proof. For zero fragments the kernel additionally discharges the fragment premise. The strict policy rejects any remaining fragment.

Corresponding caller entry states, shared primitive operations and production React behavior remain assumptions even in strict mode. In particular the imported call can model a hook, but its implementation and the caller's invocation remain outside the proof. Neither bypassed code nor the remainder of the enclosing expression is checked. The path extraction and correspondence of the abstract effects to JavaScript are trusted.

**Caller initialization.** For `function Page({url: link, title = "Home"}) { const {active} = readState(); … }` the caller can throw before it even enters the body. The `initialization` proof starts with corresponding argument lists and external states. It derives the values of `link`, `title` and `active` and checks how they feed the JSX config. An unresolved `readState` must still have corresponding behavior. See the [CLI walkthrough](../../parity-cli/docs/api.md#walk-through-a-jsx-proof) for the strict policy.

1. The [frontend](../src/frontend/prop_links/initialize.rs) emits separate plans for both sides. Following [FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation) and [IteratorBindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-iteratorbindinginitialization), consume ordinary positional arguments in order, use `undefined` when absent and ignore extra arguments for binding purposes.
2. A `single` binding keeps its value. A `record` first applies [RequireObjectCoercible](https://tc39.es/ecma262/#sec-requireobjectcoercible), even with no fields. Null and undefined throw. [KeyedBindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-keyedbindinginitialization) performs [GetV](https://tc39.es/ecma262/#sec-getv) for every property in source order, including duplicate keys and unused values. A literal fallback applies only to `undefined`. Each read can change the state or throw, stopping all subsequent operations.
3. After parameters, consume a contiguous prefix of single `const` declarations whose initializer calls a named import without arguments. Read that import at the call, then bind the result using the same rules. The first unsupported declaration ends this prefix. Its bindings cannot be used to justify a config read. Each config identifier must refer to a stable initialized slot or a named import. At least one must use a local slot. Reads of imports consult the live environment each time.
4. [Lean](../proofs/Initialize.lean) checks equal source steps, import identities, unique slot layouts, coverage of every config read and identical configs after positional renaming. Induction establishes the size of every successful binding result. The theorem compares the ordered bound values or the first exception, then composes the remaining route with config evaluation and component binding. Stable values can refer to mutable objects. The machine threads heap changes through property access.

`initialization.plans` lists the original first. Each `remainder` spans the emitted bytes after the prefix up to the config. On a shared path, skip exactly the already executed declarations in `entry`. `remaining_fragments` counts opaque actions in the suffix. A zero count carries a separate Lean proof discharging fragment correspondence. In a mapped caller the count is absent. The theorem assumes both remainders agree for every initialized environment and state, including reach, bypass and throw. In particular it does not prove control flow across changed modules. Missing `initialization` leaves the earlier evidence intact.

Limits are 16 parameters, eight leading calls, 32 fields per pattern, 64 initialized slots and 32 additional config imports. Only flat object patterns with supported static keys and string, number, Boolean or null literal field defaults qualify. Rest, arrays, nested patterns, parameter-level defaults and unstable bindings cannot be initialized by this rule. Oxc resolution, absence of hidden writes, source order, prefix extraction, token interpretation and the link from these abstract operations to ECMAScript remain trusted. The theorem assumes corresponding external transitions, including live dependency reads and calls. It makes no termination claim for external operations.

**Linked initializer calls.** The [resolver](../src/frontend/prop_links/initialize/callee.rs) follows each leading named zero-argument call under the local relative resolution profile. Resolve both sides independently to the same distinct emitted module. Resolve the imported name to a stable direct function export using [ResolveExport](https://tc39.es/ecma262/#sec-resolveexport) and [GetBindingValue](https://tc39.es/ecma262/#sec-module-environment-records-getbindingvalue-n-s). Reject aliases through other modules, ambiguous file/index matches, parameter lists with any bindings, async functions, generators and unstable targets. Local aliases on the import are allowed. The analysis inspects up to 128 provider pairs per comparison. Budget exhaustion leaves the call unresolved.

The [Lean evaluator](../proofs/Initialize.lean) reads the binding before executing a linked body. Following [EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall) and [OrdinaryCallEvaluateBody](https://tc39.es/ecma262/#sec-ordinarycallevaluatebody), a normal return supplies the initializer value. An abrupt completion prevents subsequent destructuring and later calls. Each emitted body must lower to the same operation sequence.

- `result` and `raise` evaluate an expression and return or [throw](https://tc39.es/ecma262/#sec-throw-statement-runtime-semantics-evaluation) the result. Changed modules qualify only for a matching closed body in a single exported function with no module directives or other statements. Closed bodies admit primitive literal tokens, static object literals under the existing key restrictions, conditional selection and logical negation.
- For identical emitted provider modules the same [expression compiler](../src/frontend/evaluation.rs) handles reads of stable module constants and named imports, ordered calls, arrays and short-circuiting. Reads use the provider module ID and the binding offset. In `op(context) ?? undefined`, the global lookup runs only for a nullish result. `guard_error` models `const v = expression; if (!v) throw new Error("…"); return v;` with binding checks on both uses of `v`. Global lookup and construction can throw independently. A shadowed global fails recognition.
- Providers may contain function declarations, bare package imports and stable constants initialized by closed expressions or named package calls with zero or one closed argument. Other local imports, re-exports and unsupported top-level effects block linking. The observation starts **after successful module initialization**. Corresponding captured values and identities, package behavior, global reads and constructor effects are premises. This leaves React context creation, provider selection and hook behavior outside the theorem.

`--require-linked-calls` includes all initialization requirements. It needs at least one observed prefix call across the selected sites, a linked body for each call on both sides and zero `remaining_calls` after each prefix. The count covers explicit zero-argument call actions in the shared path. The policy also requires zero `deferred_calls`, `assumed_expression_calls`, `allocation_only` and `assumed_coercions`. These count explicit deferred calls, render-time non-JSX calls, creation-only functions and possible conversion operations across the config and entry. Include both arms of a conditional. Implicit getter behavior remains an assumption. It excludes linked provider bodies, which can still invoke external packages under the stated assumptions. A fragment is checked separately. At sites with linked calls and a shared suffix free of these calls, `Init.Independent` proves that changing the abstract zero-argument call operation cannot affect preparation or the suffix walk. The ordinary agreement theorem uses both sides' linked steps. Mapped sites still assume remainder correspondence. An unresolved link retains the existing conditional call assumption under weaker policies. The [API walkthrough](../../parity-cli/docs/api.md#check-an-imported-initializer) demonstrates the distinction.

**Object spread.** Under [PropertyDefinitionEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-propertydefinitionevaluation) definitions run in source order. [CopyDataProperties](https://tc39.es/ecma262/#sec-copydataproperties) ignores null and copies enumerable own keys from other sources. Admit only null, fresh object literals and [conditional choices](https://tc39.es/ecma262/#sec-conditional-operator-runtime-semantics-evaluation) over those sources. Every literal must have ordinary data properties. Excluding digit-leading names rules out array indices, leaving string keys in insertion order under [OrdinaryOwnPropertyKeys](https://tc39.es/ecma262/#sec-ordinaryownpropertykeys). Require disjoint keys across sequential fragments, including every alternative. This makes copying equivalent to ordered concatenation. Two exclusive arms can define the same key. For the selected config reject methods, accessors, computed names, `__proto__`, `key`, `ref`, `__self`, `__source`, and unknown spread sources including identifiers such as `undefined`. An object held in a const can escape and be mutated.

**Inventory.** The nested report and proof now use `parity.prop-links.v14` and `parity.prop-proof.v14`. Regenerate earlier artifacts against the intended snapshots and review the new site list before adopting it. The outer runtime model and application policy are unchanged. The scan partitions observed references to direct named relative imports into `analysis.matches` and `analysis.gaps[side]` at identifier byte ranges. A gap can be an unsupported use, an otherwise recognizable sibling of such a use, a binding over budget, a missing or unequal-sized binding group or a changed call or import. Scanning includes one-sided callers and modules without JSX. An empty match list issues no proof. A successful subset proof can still have gaps. The scan uses textual hints and selects only detected providers and resolvable bindings. It cannot close the world over external clients, aliases through other modules, namespace imports, dynamic code, unsupported syntax or unexamined files. Zero recorded gaps alone cannot justify a file verdict.

Budgets are 512 provider candidates, 32 providers, 512 caller paths, 512 references per side, 32 references per selected import, 256 paired sites and 8,192 syntax units per inspection. Each config permits 32 explicit fields, eight spread occurrences and three branch points across its entire syntax tree, hence at most eight branch assignments. `skipped` counts failed provider and caller inspections. A truncated scan cannot issue a certificate.

**Framework boundary.** The production React 19.3.1 `jsxProd` implementation in `react/cjs/react-jsx-runtime.production.js` passes the config through when `"key" in config` is false. Require this production behavior, a pristine intrinsic `Object.prototype` throughout, and no cloning, defaults added by the framework, interception, mutation or substitution before component invocation. Other factories, reconciliation, serialization across server and client, hooks, scheduling and rendering remain outside the theorem. The runtime package implementation and deployment are not verified by the command.

**Evidence.** `binding.prop_links.analysis.matches` retains both emitted hashes for caller and provider, both call hashes, local and exported names, and half-open UTF-8 byte ranges for the imports, calls, configs and relocated bindings. The [Lean model](../proofs/PropLinks.lean) reserves integers 0 through 4 for the excluded names and interns other names per link. The `supplied` tree uses arrays for static keys, `left` and `right` for concatenation, and `index`, `yes`, `no` for a fresh branch choice numbered in preorder. Lean checks equal trees. The `selected` lemma proves that checking every combination covers any shared assignment of branch choices. Each generated theorem quantifies over all assignments and checks ordered keys, uniqueness and the absence of a key override. Rust is trusted for the mapping from spread syntax to trees, including flattening adjacent literals and ignoring null sources. It constructs an abstract config from arbitrary corresponding own values, lookup and inherited values, and applies [relocation](../proofs/DataProps.lean) for arbitrary shared defaults and continuation. The model separates the read of `undefined` for defaulting from enumeration of its own key for rest. The source argument, AST and symbol checks, key interning, React correspondence and translation to Lean remain trusted. Rechecking regenerates the complete source and binding digest, compares the exact artifact and audits the kernel output for every theorem. It never executes supplied Lean text.

For the pinned [web comparison](../../parity-cli/applications/README.md), use `--against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --candidate c67459fc59bb23edbadb230d3e4129dc9e45e2db --root apps/web`. The v14 proof covers 117 paired sites in 90 caller modules across 12 components. Each side has 36 remaining direct references, including 22 changed calls, five unknown spreads and nine siblings of those spreads. These conditional proofs give no extra application approvals.

Compared with v13, the number of sites with checked config evaluation rises from 51 to 52. The remaining 65 configs lower successfully but require corresponding field results. All 65 are in changed caller modules. Use [the coverage breakdown](../../parity-cli/applications/README.md#what-the-pinned-jsx-proof-establishes) to interpret `configs_lowered_on_both_sides` alongside `evaluation`.

Both individual paths lower at 90 sites. There are 42 paired entry plans. Fourteen need no fragments and 28 require 128 fragment occurrences per side. Fourteen sites have complete modeled flow, up from ten. Four use a live zero-argument initializer, including the changed caller in `ios-app-switcher-sheet.js`. Initialization adds separate evidence at 19 sites. Ten have no remaining fragments, six retain 22 fragment occurrences per side and three mapped sites in `podcast-episode-page.js` assume their remainders agree. Fifteen initializer calls at 12 sites link to four local helpers. All four call React. Capture layouts cover 36 sites across 27 modules, including 23 sites in changed modules. Three also have complete flow.

A complete modeled path can still depend on external call transitions. For example, `floating-action-button.js` needs two. File credit requires establishing the complete caller set and accounting for all other observations.

### Standalone comment lines

`--runtime` emits `isolated-esm-runtime-v3` in the `semantic_model` field of `parity.runtime.v1`. The schema continues to read v1 and v2 model reports. Standalone comment lines are supported from v2 onward. Consumers pinning the earlier rule set should reject the new model until reviewed. The observation exclusions above remain necessary, including for licenses, build annotations, source maps, coverage tools or optimizers that read comments.

On modules the comma rule does not match, Parity checks strict ESM syntax and Oxc AST content equality, rejects hashbangs and takes comment spans from the parser. It may remove a line or block comment only when it starts at the beginning of the file or after LF, with optional spaces or tabs, and ends before an LF with optional spaces or tabs. The range includes the following LF. Both remaining byte sequences must match exactly. These two rules do not combine within a single module. No rule ignores arbitrary whitespace, inline comments or embedded text in strings, regexes or template literals.

Under ECMA-262 [lexical grammar](https://tc39.es/ecma262/#sec-ecmascript-language-lexical-grammar), [comments](https://tc39.es/ecma262/#sec-comments) can contribute a line terminator, which matters for [automatic semicolon insertion](https://tc39.es/ecma262/#sec-automatic-semicolon-insertion) and restricted productions. For example, a line break inside a block comment between `return` and an expression causes an empty return. Here a preceding LF remains between any surrounding tokens, even for consecutive removed lines. At the start of the file there is no preceding token. Oxc recognizes the comment in its original lexical context. The rule preserves the token spellings, their order and the presence of line terminators between them. AST comparison is an additional check.

`comment_identity` rows retain the two emitted hashes. `removed_lines` lists the half-open UTF-8 byte ranges in each emitted module. Removing ranges in descending order must give `canonical_sha256` on both sides. A structural pass using any such row reports `runtime_syntax_identity`. This is a grammar argument trusted through Oxc and the Rust span checks. It has no independent Lean certificate.

### Parentheses around a call result

Model `isolated-esm-runtime-v3` adds `call_group_identity`. A TypeScript `satisfies` annotation on JSX can cause the compiler to emit `render((_jsx(View, {})))` instead of `render(_jsx(View, {}))`. The generated factory need not be pure or even callable.

Parity parses both emitted modules and pairs direct, nonoptional identifier calls other than `eval` by source order. Each call must occupy the same complete value position in both trees. Eligible positions are an ordinary argument of a call or constructor at the same index, an object property value, or the same arm of a conditional. The call can have one adjacent pair of parentheses. The rule skips callee positions, spread operands, chain continuations, statement boundaries and arbitrary expressions.

Per ECMA-262 [grouping](https://tc39.es/ecma262/#sec-grouping-operator), a parenthesized expression evaluates the enclosed expression and propagates its result or abrupt completion. These positions consume the same expression in the same context on both sides. The callee, arguments, receiver and surrounding order stay fixed. In particular this rule cannot erase the distinction between `(obj?.get()).x` and `obj?.get().x`.

`group_bytes` gives the two lists of changed pairs as the zero-based UTF-8 indices of the opening and closing parentheses themselves. Flatten each list and delete those bytes in descending order, including for nested calls. Both byte sequences and the resulting start and end offsets of every paired call must match. The report retains both emitted digests and the common `canonical_sha256`. Runtime structural passes with this rule use `runtime_syntax_identity`. The argument trusts Oxc and Parity's pairing and byte checks. It has no Lean certificate. Only one structural rule applies per file.

### Inferring an argument type from every private call

Consider changing only the body of `label` to `return value.trim();` in this module.

```ts
function label(value: string) {
  return typeof value === "string" ? value.trim() : "unknown";
}

function render(input: string) {
  return label(input);
}

export function heading(input: unknown) {
  if (typeof input !== "string") return null;
  return render(input);
}

export function fallback() {
  return label(" none ");
}
```

Run `parity emission --runtime before/ after/`. The runtime guard protects the first path, including the private forwarding step. A literal establishes the second. Parity can verify this edit for arbitrary public inputs without a type annotation, a supplied domain, or assumptions about `trim`. It preserves the same property lookup and call, including any effects, overridden implementation or exception. Exporting either helper or adding an unguarded caller invalidates the argument. Application route discovery alone cannot make an exported function private.

**Inference.** The [analysis](../src/frontend/guarded_calls.rs) starts at one changed private module-level function declaration. Each emitted version must have a single return statement in that function. One returns a conditional expression testing a simple parameter via strict equality or inequality of `typeof` with a tag. The other returns exactly the selected expression. Require matching AST content, byte-identical retained expression and unchanged bytes outside the edited return expression. All remaining module statements must also agree structurally. The rule works in either direction.

For both versions independently, Oxc resolves the parameter and every use of the private helper. Every use must be a direct, non-optional call. For the argument at the tested position, one of three conditions must hold.

- A string, number, boolean or BigInt literal, or an untagged template, produces the required primitive on normal completion. Substitution effects and throws happen before the call on both sides.
- The same stable simple parameter passed to the call has a matching strict type test on the taken path of a conditional, `&&` or `||`. Alternatively, the enclosing function first returns or throws on a failed test and then returns the call.
- The argument is a stable parameter of another private module-level function. Apply the same check to every caller of that parameter.

The [pinned ECMA-262 clauses](../conformance/specification-index.json) include [ArgumentListEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-argumentlistevaluation), [FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation), [typeof](https://tc39.es/ecma262/#sec-typeof-operator-runtime-semantics-evaluation) and [conditional evaluation](https://tc39.es/ecma262/#sec-conditional-operator-runtime-semantics-evaluation). Only the tags string, number, boolean, bigint and symbol qualify. The tag object includes null and the web host can give an object the tag undefined. Neither is used. This rule never infers primitive arguments from TypeScript annotations, property reads, exported function names or built-in methods.

**Limits.** Strict synchronous functions with simple parameters. Reject dynamic eval, aliasing or exporting a required private function, writes or redeclarations of the relevant bindings, spread calls, missing arguments, and unestablished inputs. Bound each side to 64 KiB and 8,192 syntax units, 32 parameters or arguments, eight forwarding steps and 64 call sites. Repeated forwarding obligations and references inside the changed function are rejected conservatively. No inter-module, general recursive or reachability inference.

**Evidence.** The `guarded_calls` row records the guarded side, tag, test and retained expression spans, both sets of calls and their origins. Byte ranges are half-open UTF-8 offsets in the respective raw emitted files. The canonical digest comes from the version without the repeated test. The gate checks the SHA-256 of compact, recursively key-sorted JSON containing the runtime path, emitted digest pair and guard evidence. Bind the verifier and snapshots independently in CI. Hashes do not authenticate a report.

```sh
target/release/parity verify-proof crates/parity-core/proofs/GuardedCalls.lean
```

[Lean](../proofs/GuardedCalls.lean) checks agreement along arbitrary finite forwarding paths from typed values or guarded inputs. Each step may preserve the argument and change the state or produce an arbitrary terminal observation. The theorem assumes correct tags, complete paths, corresponding actions and preservation of the passed value. Rust and Oxc are trusted for those premises. Emission records the theorem digest and does not run Lean. The source comparison remains a structural result under the runtime observation policy.

### Observing a RegExp through an ordinary receiver

Under `emission --runtime` with default assumptions, compare these exports in separate files.

```ts
export function words(text: string) {
  return text.trim().split(/ +/);
}
```

```ts
export function words(text: string) {
  return text.trim().split(/ +/u);
}
```

A caller can distinguish them without modifying any intrinsic. TypeScript erases the annotation. The following JavaScript caller supplies its own methods and observes which private object escapes.

```js
function observe(words) {
  const tokens = [Object.freeze(Object.create(null)), Object.freeze(Object.create(null))];
  const receiver = Object.create(null);
  receiver.trim = receiver.split = function dispatch(...args) {
    if (!args.length) return this;
    throw tokens[args[0].unicode ? 1 : 0];
  };
  try {
    words(Object.freeze(receiver));
  } catch (error) {
    return tokens.indexOf(error);
  }
  return -1;
}
```

The original throws token 0. The candidate throws token 1. The [pinned clauses](../conformance/specification-index.json) explain the observation.

- [EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall) gets the receiver and evaluates arguments before invoking its method. The example's first call returns the same object.
- [Literal evaluation](https://tc39.es/ecma262/#sec-regular-expression-literals-runtime-semantics-evaluation) and [RegExpInitialize](https://tc39.es/ecma262/#sec-regexpinitialize) preserve the original flags. The intrinsic [unicode getter](https://tc39.es/ecma262/#sec-get-regexp.prototype.unicode) uses [RegExpHasFlag](https://tc39.es/ecma262/#sec-regexphasflag) to test for the exact code unit `u`. Unicode set mode `v` alone does not set this bit.
- [Throw](https://tc39.es/ecma262/#sec-throw-statement-runtime-semantics-evaluation) carries the specific caller-owned object. The caller can compare its identity even when both functions would return the same value for every primitive string.

The [frontend](../src/frontend/dispatch.rs) proposes one trial per unresolved emitted module. It considers the first 64 direct named function exports, follows up to 24 prefix steps including simple first-parameter forwarding, and pairs up to eight zero-argument methods followed by a call receiving a literal or a stable binding. The names come from the program. Modules must have no imports and only supported declarations. Active initialization, defaults, conditional execution, catch blocks around the call, dynamic evaluation and uncertain bindings can prevent a trial. Unchanged method names and opposite Unicode bits are necessary. The static prediction alone grants no credit.

The [worker](../../parity-cli/src/app/emission/replay.mts) creates fresh contexts, uses a captured intrinsic getter and invokes the named export of each complete emitted module with undefined `this` and one frozen receiver. It accepts only the expected pair of escaped objects by identity. A TDZ failure, unrelated throw, missing worker, interrupted execution or normal return cannot confirm the trial. The first 64 trials share the [guest limits](string-probes.md#confirm-a-module-difference) including 1 MiB of JSON, five wall seconds and four CPU seconds. This path trusts Oxc, Rust extraction, the pinned compiler, Node, QuickJS and its WebAssembly boundary. It provides concrete refutations only. Additional assumption profiles disable the check.

Read `dispatch_replay` for the worker, budgets and SHA-256 of the confirmed rows in report order. Each row binds source and emitted digests, export, method chain, and the two half-open UTF-8 call and pattern ranges in the raw emitted files. The boolean `sites[i].unicode` names the escaped token on that side. A single confirmed module is `NOT_EQUIVALENT`. Any unresolved change still blocks the aggregate. These direct calls make no claim that a typed consumer supplies such an object or a route reaches the export.

### Replaying a returned RegExp match

[RegExpBuiltinExec](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L39869) returns null on failure or creates a match array on success. In Unicode mode StringToCodePoints combines paired surrogates. AdvanceStringIndex advances over a pair together. GetStringIndex converts positions back to UTF-16 indices and GetMatchString extracts substrings. ArrayCreate and CreateDataPropertyOrThrow give the match its own entries, including an explicit undefined for a nonparticipating capture. The [specification index](../conformance/specification-index.json) pins the individual algorithms.

For example, compare these exports in separate modules.

```ts
export function match(x: string) {
  return /(?<name>a)?()(.)/.exec(x);
}
```

```ts
export function match(x: string) {
  return /(?<name>a)?()(.)/u.exec(x);
}
```

Both match U+10000 at index zero. The original consumes just the high surrogate `[55296]`. The candidate consumes both units `[55296, 56320]`. Entry 1 and the named capture are undefined. Entry 2 is the empty string. Checking only whether the match succeeded would miss the difference.

Under the default or standard RegExp policy, Parity looks for a direct, synchronous named export returning a literal or stable RegExp binding's `exec` result on its single parameter. This requires isolated modules with passive initialization. It tries one changed export per eligible unresolved module pair, up to 64 pairs. Patterns use at most 128 UTF-8 bytes and only flags from `gimsuy`. Each trial starts with a fresh receiver at lastIndex zero. The search includes paired and unpaired surrogates and uses at most 64 primitive strings of at most 64 code units each.

The worker predicts results with Node using pattern data. It runs each complete emitted module for a proposed difference in a fresh QuickJS WebAssembly context and reads own data properties of the returned match. Both projections must agree with the predictions. This trusts Oxc, binding analysis, both engines, the sandbox and the projection. The witness establishes a difference on one ordinary call. It says nothing about repeated calls, caller reachability or route behavior. Matching samples, unsupported projections, failed replay and exhausted budgets provide no equivalence evidence.

### Observing a RegExp receiver through exec

In the default runtime model a caller can set a writable property before calling an export. Consider changing `/a/.test(x)` to `/a/u.test(x)` inside an exported function. Even on primitive strings a legal caller can distinguish them. The following observer is for reviewed examples in an isolated realm. Parity uses a separate QuickJS context for each side.

```js
function observe(check) {
  const standard = RegExp.prototype.exec;
  const read = Object.getOwnPropertyDescriptor(RegExp.prototype, "unicode").get;
  const off = {},
    on = {};
  try {
    RegExp.prototype.exec = function (value) {
      if (arguments.length !== 1 || value !== "a") throw new TypeError();
      throw read.call(this) ? on : off;
    };
    check("a");
  } catch (error) {
    return error === off ? 0 : error === on ? 1 : null;
  } finally {
    RegExp.prototype.exec = standard;
  }
  return null;
}
```

The original propagates `off` and the candidate propagates `on`. The caller observes exception identity through ordinary JavaScript operations. There is no inspection of source, stack or instruction traces. Read the [pinned clauses](../conformance/specification-index.json) for these steps.

1. [RegExpAlloc](https://tc39.es/ecma262/#sec-regexpalloc) establishes the prototype. The [default attributes of built-in properties](https://tc39.es/ecma262/#sec-ecmascript-standard-built-in-objects) make `RegExp.prototype.exec` writable. [OrdinarySet](https://tc39.es/ecma262/#sec-ordinaryset) updates the property after module initialization. [OrdinaryGet](https://tc39.es/ecma262/#sec-ordinaryget) can find this implementation even for literals created during initialization.
2. [Test](https://tc39.es/ecma262/#sec-regexp.prototype.test) applies ToString first. [RegExpExec](https://tc39.es/ecma262/#sec-regexpexec) gets the current `exec` and calls it with the RegExp as receiver. A throw propagates before the check on the result. In a direct `re.exec(x)` call the property lookup occurs before argument evaluation. The replacement receives the argument directly. The [original exec algorithm](https://tc39.es/ecma262/#sec-regexp.prototype.exec) never runs in this case.
3. The captured intrinsic unicode getter distinguishes the receiver's original flags as above. The result is a counterexample to unrestricted substitution under this module contract. It says nothing about whether any deployed client replaces this method.

**Coercion boundary.** Node and Bun execute a throwing `toString` before entering a replacement `exec` through `test`. The pinned QuickJS build instead passes the object to that callable. Consequently the frontend requires a stable parameter read with the exact primitive string supplied by the caller, including at every forwarding step. ToString on this value is identity. The guest independently checks that `exec` received exactly one argument equal to that string. An object, even a boxed string, cannot produce the token directly. The [application tests](../../parity-cli/applications/dispatch_cases.py) exercise both evaluation orders on Node and Bun. The guest tests reject the object case.

**Report.** `parity.dispatch-replay.v2` identifies the caller in each row. The previous receiver witness uses `replay.mode = "own_methods"`. With `"exec_override"` the only entry in `methods` is `test` or `exec`. The worker sets up the replacement after module initialization and calls the export with undefined `this` and the primitive string `"a"`. Both modes share the preceding limits and require the same kind of caller, export, methods and opposite token indices. Prefer an own-method witness where both are available. The schema still reads v1 reports. The live gate expects the current receipt and worker hash.

Only synchronous direct named exports with the restricted prefix above are considered. Prefix traversal can inspect the first condition of an `if` or conditional expression, a unary operand, the left operand of a binary operation or the object of a member access. No branch outcome is presumed. A prior exception, a suppressed throw or any discrepancy with the predicted pair leaves the change unresolved by this check. All optional assumption profiles disable these replays.

### Following RegExpExec through string methods

The default runtime profile can also find an escaped exception after string operations in a linked module. Here a standard caller and one with an overridden method have different observation contracts.

```js
export function clean(value) {
  const text = value.trim().toUpperCase();
  return text.replaceAll(/z/g, "");
}
```

Compare with `/z/gu`. Calling either export on `"a"` under standard intrinsics returns `"A"`. A caller may replace `RegExp.prototype.exec` after module evaluation. An override that receives `"A"` can read the receiver’s intrinsic `unicode` getter and throw one of two distinct private objects. Even a failed standard match would reach the override. Which object escapes is observable. That caller disproves unrestricted substitution. It gives no evidence that a deployed app patches the prototype or that standard matching results differ.

| Entry operation              | Reason for dispatch or rejection                                                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exec`, `test`               | Direct lookup or [RegExpExec](https://tc39.es/ecma262/#sec-regexpexec) after conversion. Only primitive strings qualify.                                                                            |
| `match`, `search`, `replace` | The string methods delegate to the corresponding symbol method. The standard RegExp symbol implementations use RegExpExec. A function replacement is never invoked if the first exec throws.        |
| `replaceAll`                 | [The global flag check](https://tc39.es/ecma262/#sec-string.prototype.replaceall) precedes delegation. A non-global literal cannot provide this witness.                                            |
| `split`                      | [The splitter](https://tc39.es/ecma262/#sec-regexp.prototype-%25symbol.split%25) is a new RegExp under standard species. Adding sticky preserves the Unicode bit. Only the omitted limit qualifies. |
| `matchAll`                   | The global flag is required. [Iterator creation](https://tc39.es/ecma262/#sec-createregexpstringiterator) alone does not call exec. Require direct consumption through `.next()`.                   |

**Independent check.** Run `lean crates/parity-core/proofs/RegExpExec.lean`. The [Lean model](../proofs/RegExpExec.lean) separates selection, iterator resumption and propagation of a private throw. It assumes a valid pattern, a primitive string, standard symbol methods and species, successful setup and a first exec that always throws the token for the receiver’s Unicode bit. It treats all normal completions as one observation. For every global, Unicode and sticky flag combination in this model, `escapedExactly` characterizes when the predicted token escapes. `distinguished` characterizes when changing just the Unicode bit changes the observation. The application suite checks the file digest and both axiom reports. Mapping ECMA-262, the sources and the execution engine to this model remains trusted. The CLI reports observed differences only.

**How to read the evidence.** Run `parity emission --runtime before after` with default assumptions. Look for `regexp_exec_replay` in the report and in individual change methods. Each witness records a direct export, its positional `inputs`, the predicted primitive `exec_argument`, method, sites and escaped tokens. The sites contain half-open UTF-8 byte ranges in each emitted root. `escaped_unicode` gives the token index on each side, in original and candidate order. The two entries must differ and agree with `sites[].unicode`. Inspect `dependencies` for module IDs, paths and SHA-256 hashes in evaluation order. Validate saved results by recomputing them from trusted inputs. The receipt digest alone cannot authenticate a report.

**Supported prefix.** The [frontend](../src/frontend/dispatch/observer.rs) predicts the first relevant call on a restricted path through a synchronous named export with one to eight stable plain parameters. Each input is the primitive string `"a"`, regardless of annotations. It follows local bindings, trimming and ASCII case conversion on the two reachable values `"a"` and `"A"`. A guard that tests the negation of one of those nonempty strings without an else can be skipped. The analysis may follow an expression’s first evaluated operand or receiver. It does not assume a later branch, a custom coercion or arbitrary helper call succeeds. The receiver must come from a literal or its stable binding. The pinned [ECMA-262 clauses](../conformance/specification-index.json) define dispatch. The [independent tests](../../parity-cli/applications/regexp_exec_cases.py) replay reviewed modules on Node and Bun.

**Execution and limits.** Existing direct witnesses take precedence. The [linked replay](../../parity-cli/src/app/emission/replay/dispatch/observer.rs) checks the same acyclic local graph and identical dependency bytes on both sides. It declines normalized dependencies, external packages, active initialization and segmenter bridges. Each side runs the complete emitted modules in a fresh isolated QuickJS Wasm guest. Only the correct private object escaping the call after the predicted single string argument can count. Return, catch, failed link, pending jobs and interruption give no credit. Search at most 64 direct exports per root, one predicted call per module pair, nine modules per graph, eight requests per module and 64 trials per worker. The 1 MiB request cap includes JSON escaping and metadata. Trials that do not fit remain unresolved. Standard guest replay limits apply. Only a confirmed difference can update a module verdict. There is no positive proof from this search.

### Observing a RegExp property read

Compare these exports in the default runtime profile.

```js
export function before(x) {
  return /z/.test(x());
}
```

Change the literal to `/z/u`, keeping the export name. Even a caller passing the string `"a"` can distinguish the exports. Install an inherited getter for `test` after module initialization. It reads the receiver's original Unicode flag via the captured intrinsic getter and throws one of two private objects. The throw precedes the attempted call of `x`. A test based on a replacement for the method body would miss that ordering.

[GetValue](https://tc39.es/ecma262/#sec-getvalue) reads the callee before [EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall) evaluates its arguments. [OrdinaryGet](https://tc39.es/ecma262/#sec-ordinaryget) preserves the receiver when walking the prototype chain. A string method reads its RegExp argument's symbol property inside the method, after all arguments have evaluated. For example, a throw in the second argument to `x.replace(pattern, fail())` prevents that lookup.

| Operation                                                                                                                                                                                      | Property on RegExp.prototype    | Observation point                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Direct read of `test` or `exec`                                                                                                                                                                | The named key                   | Before argument evaluation, even if no call follows                                                     |
| [match](https://tc39.es/ecma262/#sec-string.prototype.match)                                                                                                                                   | `Symbol.match`                  | GetMethod                                                                                               |
| [matchAll](https://tc39.es/ecma262/#sec-string.prototype.matchall), [replaceAll](https://tc39.es/ecma262/#sec-string.prototype.replaceall)                                                     | `Symbol.match`                  | [IsRegExp](https://tc39.es/ecma262/#sec-isregexp), before checking global flags or creating an iterator |
| [replace](https://tc39.es/ecma262/#sec-string.prototype.replace), [search](https://tc39.es/ecma262/#sec-string.prototype.search), [split](https://tc39.es/ecma262/#sec-string.prototype.split) | Corresponding well-known symbol | GetMethod, even with a zero split limit                                                                 |

**Reachability.** The [frontend](../src/frontend/dispatch/accessor.rs) follows a bounded deterministic prefix on a single concrete input. It passes `"a"` for each of zero to eight plain parameters. It follows stable lexical bindings, direct calls to module function declarations, returns, conditions, short-circuit logic, strict primitive equality, UTF-16 length and selected string operations on `"a"` and `"A"`. Defaults must be skipped by supplied arguments. Unsupported operations, unknown effects, spread evaluation, catches, generators and async bodies stop the search. The limits per export are 256 expression or statement visits, six active function bodies, 16 levels of statements and 32 levels of expressions. The existing graph, export, byte and guest limits apply. Linked exec and getter trials share 64 slots. A qualifying exec plan takes priority for its module. The two receipts measure elapsed time from the start of shared planning. The getter duration includes any preceding linked exec batch.

**Evidence.** The `regexp_get_replay` row names the property, exact argument list, dependency hashes, UTF-8 byte spans of the two operations and literals, predicted bits and escaped tokens in original and candidate order. Both complete emitted graphs must reproduce the predictions in isolated QuickJS guests. Agreement and all failed replays give no equivalence credit. The witness establishes a difference under a caller-installed accessor. It makes no claim about an ordinary production caller, a rendered UI or an environment requiring unmodified intrinsics. This search runs only in the default profile.

**Proof boundary.** Run `lean crates/parity-core/proofs/RegExpGet.lean`. The [completion model](../proofs/RegExpGet.lean) proves abrupt propagation for a direct read, argument failure before a symbol read, and distinction given a reached getter and opposite Unicode flags. It abstracts normal values and other exceptions. It assumes the property mapping, getter behavior and ordinary receiver access. The [tests](../../parity-cli/applications/regexp_get_cases.py) pin the theorem source and audit its axioms. The runtime comparison relies on TypeScript emission, Oxc binding analysis, prefix extraction, module linking and the replay worker. It does not run Lean. The gate checks evidence consistency and hashes. Rebuild from trusted inputs to authenticate a report.

### Following an inherited exec getter through linked calls

The default Git comparison can distinguish synchronous exports under a particular ECMAScript caller. Consider adding the Unicode flag to the regex in this module.

```js
import { prepare } from "./lib.js";
export function parse(x) {
  const pattern = /z/;
  try {
    return pattern.test(prepare(x));
  } finally {
    void 1;
  }
}
```

With `prepare(x)` returning `x.trim()`, calling either version with `"a"` normally returns false. A caller can also install an accessor on the original RegExp prototype after the module graph finishes evaluating. In the comparison environment its getter reads the receiver's intrinsic Unicode bit and throws one of two objects known only to the caller. The caller can tell which object escaped by identity. This distinction is excluded by the optional policy requiring unmodified RegExp data properties.

**Specification.** [OrdinaryGet](https://tc39.es/ecma262/#sec-ordinaryget) preserves the receiver on inherited reads. [RegExp.prototype.test](https://tc39.es/ecma262/#sec-regexp.prototype.test) performs ToString before [RegExpExec](https://tc39.es/ecma262/#sec-regexpexec) gets `exec`. Other calls and direct property reads may reach the same accessor. The captured [unicode getter](https://tc39.es/ecma262/#sec-get-regexp.prototype.unicode) invokes [RegExpHasFlag](https://tc39.es/ecma262/#sec-regexphasflag) on the actual receiver. It inspects the internal original flags even if the receiver has an own property named unicode. Only a Boolean result selects a token. [Throw](https://tc39.es/ecma262/#sec-throw-statement-runtime-semantics-evaluation) produces an abrupt completion. [Try evaluation](https://tc39.es/ecma262/#sec-try-statement-runtime-semantics-evaluation) permits the handler or cleanup to replace it. Require the chosen object to escape the entire exported call.

**Earlier reads.** One call can reach several regular expressions. For example, compare the following export with a candidate using `/z/u` in the split.

```js
export function parse(x) {
  const text = x.replaceAll(/k/gu, "");
  return text.split(/z/);
}
```

On input `"a"`, [@@replace](https://tc39.es/ecma262/#sec-regexp.prototype-%25symbol.replace%25) first uses RegExpExec with the Unicode flag set. Throwing on that first read hides the change. Instead, return the [captured exec function](https://tc39.es/ecma262/#sec-regexp.prototype.exec) on the matching first read. [@@split](https://tc39.es/ecma262/#sec-regexp.prototype-%25symbol.split%25) creates a sticky splitter under ordinary species. Its next exec lookup now distinguishes the two receivers. This observation counts getter invocations. A direct read can advance the count without invoking the function. Multiple invocations can also come from a single literal.

The caller starts with an empty sequence of expected Unicode bits. At each position in that sequence the accessor checks the receiver with the captured getter and returns the original intrinsic on agreement. At the next read it throws the corresponding private token. If both roots under the first provider graph let the same token escape, append that bit and start over in fresh realms. Stop after four reads. Every accepted call must produce exactly the expected prefix and the selected final bit. Count a read before inspecting the receiver. A mismatch, invalid receiver, missing or extra read, failed monitor, unrelated throw or swallowed token invalidates the trial. An exception rethrown unchanged can qualify. The discovery calls choose an observer. Only the final observer, repeated under both provider graphs, supplies evidence.

**Search and replay.** Examine unresolved pairs of original emissions in the default profile. Count RegExp literals with and without the Unicode flag. Search when the counts change and both modules contain a literal. Among named directly exported function declarations with the same arity, prefer different declaration bytes, then sort by export name. Try at most eight shared synchronous non-generator declarations without rest parameters. Pass undefined this and one primitive string per parameter, up to six. Try all `"a"`, then all empty strings, or a single empty argument list for arity zero. A missed target, identical result, unrelated exception, suppressed token, unexpected getter invocation or failed setup gives no credit.

**Ordinary object arguments.** After the string trials, try up to eight more inputs across the entire module pair. Each is a fresh object created in the guest by `({ [key]: "a" })`. The [object initializer](https://tc39.es/ecma262/#sec-object-initializer-runtime-semantics-evaluation) uses the realm's intrinsic Object prototype. [PropertyDefinitionEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-propertydefinitionevaluation) uses [ToPropertyKey](https://tc39.es/ecma262/#sec-topropertykey) on a primitive string and [CreateDataProperty](https://tc39.es/ecma262/#sec-createdataproperty) via its throwing wrapper. This creates a writable, enumerable, configurable own property even when the prototype has a setter for that name. The worker passes the key as a string value. No source fragment is spliced into guest code.

- Use Oxc binding identities to find a stable identifier parameter of a unary export. Collect names from [identifier access](https://tc39.es/ecma262/#sec-evaluate-property-access-with-identifier-key) and [quoted string access](https://tc39.es/ecma262/#sec-evaluate-property-access-with-expression-key). Keep unescaped ASCII identifier spellings of at most 64 bytes. Exclude double-underscore prefixes, constructor, prototype and standard Object prototype method names.
- Follow at most one direct call into a stable top-level ordinary function declaration without an inline export. Consider argument positions zero through seven before any spread and keep the first eight eligible forwarding sites per export. Require a stable identifier parameter in the matching position. Keep the eight lexicographically smallest keys per parameter. Prefer direct sites over forwarded sites for the same key. Try the first eight sorted keys from the union of both roots in target order, subject to the shared budget.
- These sites suggest inputs. A reference can be unreachable or refer to a property that gets replaced during execution. No type, path or runtime argument guarantee follows. A single-key trial cannot exhaust combinations of keys, prototypes, values or aliases. Matching trials never certify equivalence.

Use the [closed graph loader](#distinguishing-jsx-roots-with-linked-dependencies) with local requests only. Single modules also qualify. Require matching direct request maps and original module hashes. Capture the intrinsics and allocate the frozen tokens before module evaluation. Install the getter only after successful evaluation. Each graph fixes all providers, then substitutes the two roots in separate fresh realms. Repeat in reverse order with monitoring. The audit rejects non-string calls to the intrinsic test, including indirect calls, because of the pinned engine's coercion ordering limitation. Require exactly the same ordered distinction across both graphs and both orders. Stopping limits are 16 batches of six module pairs, 1 MiB per batch, five wall seconds per worker and a 60 second scheduling window. Unfinished work remains unresolved.

Inspect `linked_exec_replay` and the matching rows under `changes`. Version 3 of the linked exec receipt binds the graphs, root declarations, concrete arguments and four ordered pairs of bit strings in `runs`. In each string the leading bits encode `forwarded_unicode` and the final bit identifies the escaping token in `escaped_unicode`. For the example the first pair is `["10", "11"]`. One-read observations have an empty prefix. For object inputs, `record_input` records the key, a SHA-256 digest of compact JSON for the argument list and two nullable discovery sites. Byte ranges refer to the emitted root. A quoted property includes its quotes. A forwarded site includes the helper declaration, call and zero-based position. The gate checks ranges, key shape, digest and consistency with the concrete input. It rejects v1 and v2 receipts. For each graph the first pair records original then candidate. The second records monitored candidate then monitored original. The [worker](../../parity-cli/src/app/emission/replay.rs) embeds the [realm setup](../../parity-cli/src/app/emission/realm.mts) into the replay driver. The gate recomputes the SHA-256 of the resulting program, validates graph closure and witness ordering, and requires the selector hashes. Reproduce observations from trusted Git objects to authenticate them.

**Trust.** The [Lean theorems](../proofs/LinkedExec.lean) characterize accepted read sequences for arbitrary prefix lengths and check the implications of accepted observations, including independence from provider selection and rejection of a suppressed token. Three additional lemmas check the singleton descriptor, its initial own read and delegation of other string keys to an abstract inherited lookup. The theorems assume the executions and the mapping to completions. CI checks their dependencies separately. No Lean proof runs during emission. Trust the Git snapshots, TypeScript, Oxc, host, QuickJS, monitoring, isolation, worker and exception transport. This concrete caller establishes a distinction in the stated environment. It does not establish a production regression, application reachability, or equivalence on any inputs where the observations agree.

### Direct regular expression tests and matches

```sh
target/release/parity emission --runtime --assume-regexp-intrinsics --against main --root apps/web
```

This additional policy selects `isolated-esm-regexp-v1`. Use it only when `RegExp.prototype.test` and `RegExp.prototype.exec` retain their standard data properties and implementations throughout execution, including during argument evaluation and string coercion. Exclude observations of legacy RegExp statics and the source and resource observations already excluded by `--runtime`. The verifier cannot establish these conditions from the application. In particular, an overridden `exec` can inspect `this.unicode` and change a `test` result. The runtime default can refute some such changes through [a replacement exec](#observing-a-regexp-receiver-through-exec). Pin the policy in trusted CI.

For example, `/(\d+):([a-z]+)/.exec(value)` may acquire the `u` flag under this policy. Parity requires a fresh literal as the receiver of a direct `.test` or `.exec` call with one ordinary argument. It checks all changed literals in source order. Each change must toggle only `u` between no flags and exactly `u`. All intervening bytes and both pattern bodies must match exactly. Oxc must produce the same regex AST in both modes, and both trees must pass the grammar check. Calls with a bound regex, optional chains, arbitrary method names and string methods are outside this rule.

The BMP rule requires consumption on every alternative. A separate [maximal run rule](#greedy-maximal-runs) handles a limited set of patterns that accept every surrogate. Atoms can consume individual non-surrogate BMP characters, positive character classes whose members and entire ranges are within that domain, or `\d`, `\s` and `\w`. The grammar permits `^`, `$`, concatenation, disjunction, unnamed captures, noncapturing groups without modifiers and quantifiers. It rejects wildcard, negated class, case folding, backreference, lookaround and boundary escapes. Limits are 128 changes per module, 512 bytes per pattern, depth 32 and explicit repetition counts up to 65,535. All subexpressions are checked, including optional and zero-count terms.

The BMP argument uses [RegExpBuiltinExec](https://tc39.es/ecma262/#sec-regexpbuiltinexec) and [AdvanceStringIndex](https://tc39.es/ecma262/#sec-advancestringindex) at the pinned ECMA-262 revision.

1. The receiver cannot escape. Both calls evaluate the same argument once. [Test](https://tc39.es/ecma262/#sec-regexp.prototype.test) and [exec](https://tc39.es/ecma262/#sec-regexp.prototype.exec) each perform the same string coercion as their counterpart, including any effects or exceptions. No global or sticky flag is present. Each search starts at zero.
2. At corresponding UTF-16 boundaries, each allowed consuming atom either fails on both sides or consumes the same single code unit. Neither half of a surrogate pair nor a lone surrogate can match. The start and end assertions agree at those boundaries. The same sequence of successes, failures and captures follows by composition through ordered alternatives, concatenation, groups and greedy or lazy repetition. Zero-progress checks agree because every successful step consumes the same width.
3. A legacy search also tries the middle of a surrogate pair. A match there would have to consume the low surrogate first, which the grammar rules out. Both searches therefore find the same first match or both fail. [GetStringIndex](https://tc39.es/ecma262/#sec-getstringindex) maps Unicode positions back to the same UTF-16 offsets. This preserves the boolean decision or the fresh result array with the same index, input and captures, including undefined captures.

Run `target/release/parity verify-proof crates/parity-core/proofs/UnicodeScan.lean` to independently check the [abstract search theorem](../proofs/UnicodeScan.lean) with an empty axiom audit. It models non-surrogate symbols, lone surrogates and surrogate pairs. The same matcher gets the current UTF-16 offset, the first available symbol, the following non-surrogate run and a bit indicating whether that run reaches the end of input. Expanding every pair into two blocked units preserves the first result, which may carry capture data and indices. This covers the search step only. Relating each regex to such a matcher, the specification model, Oxc and Parity's grammar and pairing checks remain trusted. Emission checks do not run Lean per module.

Each `regexp_equivalence` row records `regexp_sites` with the method, two half-open UTF-8 literal ranges and `unicode_side` (0 for original, 1 for candidate). On that side delete the byte at the end of the range minus one. Apply all deletions in descending order to recover the common `canonical_sha256`. A structural pass using the rule reports `runtime_regexp_equivalence`. Any solver obligations retain their own evidence and the weaker aggregate status. `assume_regexp_intrinsics` and the assumption text are mandatory in this profile.

### String operations under an explicit receiver assumption

```sh
target/release/parity emission --runtime --assume-string-intrinsics before/ after/
target/release/parity verify-proof crates/parity-core/proofs/UnicodeMatches.lean
```

`--assume-string-intrinsics` selects `isolated-esm-string-v2` and includes the RegExp assumptions above. With `--assume-global-undefined` it selects `isolated-esm-string-callback-v2`. Neither assumption is inferred from TypeScript. Keep the default if these preconditions are uncertain.

Every changed string call must have a primitive string receiver. All relevant String and RegExp intrinsics must retain their standard implementations, including prototype properties, flag accessors, symbol methods, constructor and species, throughout evaluation. This includes evaluation of arguments and replacement callbacks. A custom `match` can read `pattern.unicode` directly. A custom `RegExp[Symbol.species]` can inspect the flags passed by `split`. Either invalidates the guarantee. The application scan records these obligations and does not discharge them. Review the changed sites on both sides, including transitive callers and dependencies.

The following calls must use a fresh literal or an eligible module constant as the first argument, with a pattern from the nonempty BMP or maximal run grammar used by `test` and `exec`. For this grammar only the final `u` can change. The single-atom deletion and ASCII letter rules below extend this grammar. Receivers are limited to identifiers, string and template literals, calls and static or computed member reads. The one optional property access admitted is `value?.replace(/pattern/, replacement)` with a fresh literal. Under [ChainEvaluation](https://tc39.es/ecma262/#sec-optional-chains), a nullish receiver skips both arguments on both sides. When the call runs, the primitive receiver contract applies. No spread, optional method call, extra arguments, `matchAll`, ignore-case matching or zero-width patterns qualify under this grammar.

| Call                                    | Flag pairs                    |
| --------------------------------------- | ----------------------------- |
| `text.match(pattern)`                   | none and `u`, or `g` and `gu` |
| `text.split(pattern)`                   | none and `u`                  |
| `text.replace(pattern, replacement)`    | none and `u`, or `g` and `gu` |
| `text.replaceAll(pattern, replacement)` | `g` and `gu`                  |

The BMP argument gives the same successful attempts at corresponding boundaries, with the same positive widths and captures. For BMP patterns no attempt inside a surrogate pair can succeed. For maximal runs neither scanner attempts a match inside a pair. Evaluation order and argument effects agree, and the literal is never exposed to user code under the policy.

- [Global matching](https://tc39.es/ecma262/#sec-regexp.prototype-%symbol.match%) resumes at the end of each nonempty match. Both searches reach the same next UTF-16 boundary. Non-global `match` returns the first result directly.
- [Splitting](https://tc39.es/ecma262/#sec-regexp.prototype-%symbol.split%) constructs a fresh sticky splitter. After a failure at the start of a pair with a BMP pattern the legacy scan visits the interior, where it must fail. A maximal run always consumes the whole pair at that position. Equal successful delimiters give equal slices and interleaved captures, including undefined captures, at the same truncation point. Empty input has no matches.
- [Replacement](https://tc39.es/ecma262/#sec-regexp.prototype-%symbol.replace%) collects the same matches and consumes the same substrings. The [replaceAll](https://tc39.es/ecma262/#sec-string.prototype.replaceall) global check passes on both sides. Template substitutions receive identical data. Functional replacements receive corresponding arguments in order, including UTF-16 offsets and the input. Coercions, effects and abrupt completions therefore correspond under the shared environment.

[UnicodeMatches.lean](../proofs/UnicodeMatches.lean) checks the abstract scan step for arbitrary finite sequences of aligned attempts. Each success supplies a payload and a width of one plus a natural number. The scan skips attempts until the previous end. Expanding each blocked pair into two blocked code units preserves the entire list of start offsets, end offsets and payloads. Lean checks this without axioms. Equal attempts, regex translation, host dispatch, substitution and the emitted modules remain outside the theorem. Runtime scans use the Rust rule and do not invoke Lean per site.

The report requires both `assume_string_intrinsics` and `assume_regexp_intrinsics`. For `regexp_equivalence` rows with `comma_bytes`, first delete the indicated object binding commas from each raw emission in descending order. Parity reparses and verifies the binding identity independently per side. Apply `regexp_sites` to the intermediate bytes as above, then check the common digest. Without `comma_bytes`, spans address raw emitted bytes.

#### Greedy maximal runs

Given `"a🚀b!"`, `replaceAll(/[^a-z]+/g, "_")` and `replaceAll(/[^a-z]+/gu, "_")` both return `"a_b_"`. The first match covers UTF-16 offsets `[1, 3)` in both modes. Remove the `+` and the legacy scan replaces each surrogate separately.

This rule applies only when the **entire pattern** is one greedy `+` over one of these atoms.

- `.` without dotAll, or `\D`, `\W` or `\S` without case folding
- A nonempty negated class built from non-surrogate BMP characters and ranges, `\d`, `\w` and `\s`

Both Oxc trees must agree and pass those checks. The direct and string method policies still control flags, receiver assumptions and escapes. Groups, alternatives, anchors, backtracking into another term, ignore-case flags, lazy repetition and other quantifiers are outside this rule. For example, `(.)+` can leave different final captures even with the same overall match.

1. Each atom rejects only non-surrogate BMP values, with the same decision in either mode. In particular the [dot atom](https://tc39.es/ecma262/#sec-atom) excludes only line terminators. Every lone surrogate, every half of a pair and every supplementary code point is accepted.
2. With no following term, [RepeatMatcher](https://tc39.es/ecma262/#sec-runtime-semantics-repeatmatcher-abstract-operation) consumes the entire nonempty accepted run. A rejected unit advances either search by one. At a pair the legacy matcher takes two accepted steps and the Unicode matcher takes one step of width two. Neither can end the run between them. No successful match is empty.
3. Thus both scans return the same ordered UTF-16 ranges, which determine all match substrings on the shared input. This also covers the sticky attempts internal to split. The ordinary intrinsic arguments for calls, substitutions and exceptions still apply.

```sh
target/release/parity verify-proof crates/parity-core/proofs/UnicodeRuns.lean
```

[UnicodeRuns.lean](../proofs/UnicodeRuns.lean) checks the equality of two scanners on arbitrary lists of classified units. `units` consumes individual units. `points` combines only adjacent high and low surrogates. Both track the current offset and an optional open run and flush at end of input. The proof starts with arbitrary offsets and run state, including the initial zero and no open run. It leaves classification, regex parsing, correspondence with ECMAScript and the call policies trusted.

Each use is marked `run_model: "unicode-runs-v1"` in `regexp_sites`, including sites inside callback composition. `unicode_run_rule` identifies the available rule and pinned theorem whenever a regex policy is enabled. Emission does not run Lean. The version on individual sites distinguishes these matches from the BMP argument.

#### Single-atom deletion

Under the string contract, `text.replaceAll(/[^\w-]/g, "")` may acquire the Unicode flag. The entire pattern must be one unquantified atom from the maximal run rule above, with flags `g` and `gu` in either order. Require a fresh literal and an empty string literal at both calls. `empty_replacements` gives the two half-open replacement spans in the same UTF-8 coordinates as `literals`.

The [replacement algorithm](https://tc39.es/ecma262/#sec-regexp.prototype-%symbol.replace%) concatenates unmatched slices. Every substitution is empty. Adjacent hits therefore erase exactly their union. Both scans erase the same maximal ranges by [Parity.UnicodeRuns.sameRuns](../proofs/UnicodeRuns.lean). The theorem covers the ranges. This use of concatenation, the classification of atoms, standard dispatch, absence of legacy RegExp observations and source lowering remain trusted.

The distinction is observable with a different replacement. For `"🚀"`, `/[^a]/g` and `/[^a]/gu` yield two hits and one hit respectively. Substitution with `"_"` produces `"__"` and `"_"`. An empty-returning callback could count calls. Excluding even one surrogate from the atom can change the result with literal deletion too. The integration suite independently filters code units and checks the result on Node and Bun.

On web tree `3b770303` against `7a3cf79aa`, this discharges three additional module edits with string intrinsics (`use-preview-class`, `generate-lorem`, `extract-text`). In `redact-text` it composes with an array callback change requiring the array assumption too. In two copies of the web tree differing only in those four source files, default verification leaves four unresolved and the two assumptions together leave zero. With all historical changes the default count stays at 588. The combined array, data props, Unicode 17 string and global undefined profile goes from 452 to 448 unresolved. These numbers measure changed files. No route or framework equivalence follows.

#### End-anchored dot runs

Two edits in `lib/client-identifier.ts` change `address.replace(/^\[(.*)\]$/, "$1").replace(/%.*$/, "")` to Unicode matching. Under the existing RegExp or string assumptions Parity recognizes an optional start assertion, a required literal prefix of 1–32 printable ASCII units, greedy `.*` optionally enclosed in one unnamed capture, a literal suffix of 0–32 printable ASCII units and an end assertion. Both Oxc trees and the pattern spelling must agree. The only flag change is between empty flags and `u`. The methods are `test`, `exec`, `match` and `replace` with the existing restrictions on dispatch and escaping bindings.

- The prefix starts on an ASCII unit, so a search skipping the second half of a surrogate pair never skips a possible match. An initial `^` restricts both searches to zero. The prefix ends at a shared code point boundary.
- Without multiline mode the [end assertion](https://tc39.es/ecma262/#sec-assertion) fixes the end of the suffix at the input length. At a given start there is exactly one possible dot interval. A matching nonempty suffix begins on an ASCII unit. An empty suffix starts at end of input. Either endpoint is a shared boundary, even with unpaired surrogates.
- The interval must fit without overlapping either delimiter. The empty interval succeeds in both modes. For a nonempty interval the dot run must cover it without a line terminator. The [run lemma](../proofs/UnicodeRuns.lean) gives identical maximal ranges. Greedy backtracking visits the required boundary in both modes if the run reaches it. Intermediate positions inside a pair cannot satisfy the suffix and end assertion. Thus the earliest successful attempt, capture, UTF-16 offsets, replacement arguments and held input agree. Capturing the last iteration instead, as in `a(.)*$`, would expose different substrings and is rejected.

Each eligible site records `dot_tail` with `from_start`, `prefix_units`, `suffix_units` and `captured`, plus the `run_model`. The delimiter and backtracking argument is trusted. Lean checks the abstract run lemma only. The application suite uses an independent delimiter and last-line-break oracle in Node and Bun, including throwing callbacks.

#### Module-private patterns and anchored attempts

Version 2 also checks direct `const` literal initializers in plain module statements. Parity resolves every reference to the binding on each side. It requires 1–128 references, all using the same permitted method and argument position. A write, alias, export, escape, `lastIndex` read or arbitrary property access prevents this rule. Any identifier reference to `eval` anywhere in the module also disables stored-pattern matching. Each `binding` gives the paired declaration identifier and all reference spans in the same intermediate bytes as `literals`. Check receiver assumptions at **every** recorded use.

A successful binding check confines the regex object to that set of operations. Non-global, non-sticky executions leave its index alone. Global string operations reset the index before scanning. Replacement may evaluate user code, but it collects matches before invoking a functional replacement. Reentrant calls only have access to the same permitted operations. Under the intrinsic policy there is no way for a caller to inspect the differing flag through these uses. Module cycles can expose an uninitialized binding on both sides. The argument relies on Oxc's complete reference resolution, the strict ESM environment and the absence of reflective access already required by the runtime policy.

For non-global `test` and `exec` only, a top-level `^` or `$` in an alternative may satisfy that alternative's consumption requirement. A successful zero-width path must then be at the start or end of the input. Neither is inside a surrogate pair. Thus the additional legacy search position still cannot succeed. All other terms are still checked, even inside optional groups. The abstract nonempty Lean search theorem does not cover zero-width matches.

#### ASCII letter replacement

Under either string contract, `text.replaceAll(/[a-z]/gi, replacement)` can use `/[A-Za-z]/gu` instead, in either direction. This rule requires an inline literal in that argument position. Both Oxc sites must qualify, and all other emitted bytes must agree after the separately reported normalizations. The canonical literal is `/[a-z]/gi`. Changing it to `/[a-z]/giu` stays unresolved because that pattern also matches ſ and K.

[Canonicalize](https://tc39.es/ecma262/#sec-runtime-semantics-canonicalize-ch) in legacy ignore-case mode prevents non-ASCII code units from mapping to ASCII and uppercases ASCII letters. The explicit class tests exactly those ASCII ranges. No successful match can start in a surrogate pair. Each match has width one, no captures and the same UTF-16 offset. This preserves the substrings, replacement arguments and order, including the prefix before an abrupt completion, under the string and observability assumptions above.

```sh
target/release/parity verify-proof crates/parity-core/proofs/AsciiLetters.lean
```

[Parity.AsciiLetters.sameTrace](../proofs/AsciiLetters.lean) compares two abstract scans for every list of code units and starting offset, including unpaired surrogates. One visits each unit and the other skips valid pairs. The `ascii_letters` site binds the theorem and SHA-256. Emission leaves `checked_during_emission` false. The separate proof command checks the exact artifact and reports its axiom dependencies. The correspondence to ECMAScript, Oxc recognition, source lowering, intrinsics, dispatch and callback semantics remain trusted.

#### Optional Unicode 17 case folding

```sh
target/release/parity emission --runtime --assume-string-intrinsics=unicode-17 before/ after/
for file in CaseFolding.txt UnicodeData.txt SpecialCasing.txt
do
  curl -fLsS "https://www.unicode.org/Public/17.0.0/ucd/$file" -o "$file"
done
python3 crates/parity-core/conformance/check-folding.py CaseFolding.txt
```

This alternative selects `isolated-esm-string-u17-v2` or `isolated-esm-string-u17-callback-v2`. It includes the string and RegExp requirements and assumes **Unicode 17.0.0** default case conversion and simple or common case folding. A report carries `assume_unicode`, `case_folding_sha256` and a `case_folding` version at each affected literal. Use only if that is the actual target runtime contract. Use the unversioned string flag to keep case-insensitive edits unsupported.

The only additional flag pairs are `i` to `iu` and `gi` to `giu`, in either direction, with the same per-method global restrictions. In this mode the allowed consuming atoms include ASCII literals and positive ASCII ranges excluding all of `KkSs`, plus `\d` and `\s`. The checks apply recursively. The verifier rejects `\w`, complements and ranges touching an excluded letter. The additional non-ASCII atoms under `case-invariant-v1` are literals or positive ranges contained within one of U+00A0–00B4, U+00B6–00BF, U+00D7, U+00F7 and U+2000–206F. This excludes the micro sign even when both endpoints of a range are admitted.

Under [ECMA-262 Canonicalize](https://tc39.es/ecma262/#sec-runtime-semantics-canonicalize-ch), legacy ignore-case mode uses default uppercase conversion and prevents a non-ASCII character from canonicalizing to ASCII. Unicode mode uses common or simple folds. Both identify exactly the same ASCII letter pairs within ASCII. The audit script checks the SHA-256 of [Unicode 17 CaseFolding.txt](https://github.com/unicode-org/icu/blob/release-78.1/icu4c/source/data/unidata/CaseFolding.txt), verifies all ASCII mappings and enumerates all non-ASCII preimages of ASCII. The two extras are U+017F (long s) and U+212A (Kelvin sign), folding to `s` and `k`. Consequently the admitted atoms match the same single code units in both modes. A range such as `[a-z]` is unsafe even if the source contains neither `s` nor `k`. The data audit is reproducible offline with three hash-pinned Unicode files. The verifier uses the derived ranges without loading tables at runtime.

For the additional rules, the audit checks every simple and common fold, every simple uppercase mapping in UnicodeData and all special uppercase mappings in SpecialCasing, including conditional entries. None of the 154 admitted units in the union of the non-ASCII ranges and the 25 ECMAScript whitespace and line terminator characters has a nonidentity mapping to or from another character. Legacy uppercasing that produces multiple UTF-16 units preserves its input under Canonicalize. The script also rejects special expansion or deletion of an admitted character. These units form singleton classes under both operations. Every admitted match consumes one BMP code unit, so the existing non-empty matching rule preserves UTF-16 match spans, captured text and replacement positions.

The application checks compare the emitted CSV placeholder, bearer prefix and closing head patterns in a fixture with private reusable bindings. They also test the admitted range union and whitespace on every code point in Node and Bun. A runtime version string alone cannot establish this assumption. In a separate audit of mapped character pairs Node 26.13.1 matched Unicode 17, while Bun 1.4.5 reported Unicode 17 and disagreed on 16 legacy patterns, including U+019B paired with U+A7DC. Both characters remain outside this rule.

For the 2,676-file comparison against `7a3cf79aa`, this extension resolves six regex sites across three entire emitted modules under the four existing assumptions. The CSV profiler and HTML head scanner each change one site. The JWT codec changes the bearer prefix plus three other regular expressions covered by existing rules. The four-assumption count falls from 455 to 452 unresolved changes. The default remains 588. These are conditional proofs of the edits in the emitted modules. They exclude unmodeled changes in their callers and dependencies.

### Observing a callback through its name

The default Git comparison can distinguish callbacks even when the target only uses its first argument. For example, replace `items.map(convert)` with `items.map(function wrapped(x) { return convert(x) })`. A caller can supply the following input after import.

```js
const direct = Object.freeze(Object.create(null));
const wrapper = Object.freeze(Object.create(null));
const items = [];
const saved = Array.prototype.map;
Object.defineProperty(items, "map", {
  configurable: true,
  writable: true,
  value: function (fn) {
    const d = Object.getOwnPropertyDescriptor(fn, "name");
    if (d?.value === "convert") throw direct;
    if (d?.value === "wrapped") throw wrapper;
    return Reflect.apply(saved, this, arguments);
  },
});
```

[EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall) passes the actual callback object. [Declaration](https://tc39.es/ecma262/#sec-runtime-semantics-instantiateordinaryfunctiondeclaration) and [expression](https://tc39.es/ecma262/#sec-runtime-semantics-instantiateordinaryfunctionexpression) instantiation use [SetFunctionName](https://tc39.es/ecma262/#sec-setfunctionname). The resulting [name](https://tc39.es/ecma262/#sec-function-instances-name) is configurable. An imported alias, binding change or redefinition can defeat a prediction from the syntax. [Object.getOwnPropertyDescriptor](https://tc39.es/ecma262/#sec-object.getownpropertydescriptor) returns the current descriptor. An accessor descriptor does not provide a data value. A proxy can intercept descriptor lookup. The witness describes the result of this observation and makes no claim about the identity of the invoked source site or how the name came to be.

**Search.** After earlier tiers, pair static method calls by method and occurrence in the two emitted ASTs. Consider the nine names in the [unary array contract](#unary-callbacks-passed-to-array-methods). Use an identifier or named function expression in first argument position as a hint. Try up to four unequal ASCII name pairs in method order. Use the [linked exec](#following-an-inherited-exec-getter-through-linked-calls) export selection, local graph checks, monitoring, batch and worker limits. Each pair of modules gets up to eight export targets. Each attempt uses undefined this and one shared empty array repeated at every parameter. First install an own method on that array when there are arguments, then try a fresh realm with the method on Array.prototype. The check only runs under defaults. It is incompatible with a policy requiring the original intrinsic dispatch.

**Evidence.** In each fresh realm, capture descriptor helpers, the intrinsic array prototype, an empty array and private tokens before evaluation. After initialization read the prior method on that prototype and install the observer. Match only a callable argument with an own data name descriptor carrying one of the two strings. Forward other calls to the saved method with their original receiver and arguments. Require exactly one matching call and that exact token escaping. Swallowed throws, ambiguous matching counts, identical names, failed installation or differing results between dependency graphs earn no credit. Equal observations cannot establish equivalence.

Inspect `linked_callback_replay` in the runtime report. Each corresponding change records both graphs, export and arity, method installation, predicted argument ranges and names, and four ordered pairs of escaped token labels. Each provider snapshot is used first in original/candidate order, then monitored in reverse. Re-run with the trusted CLI and original Git objects to authenticate observations. The [Lean rules](../proofs/CallbackNames.lean) relate name descriptors, token choice and distinct escaping results under the recorded runs. Lean assumes these executions, descriptor modeling and the translation of names into code units. CI checks the proof separately. Trust the compiler, AST analysis, resolution, guest engine, host and monitoring as for linked exec. This is an observable difference for one caller. It does not establish a regression under standard array methods, route reachability or app-wide equivalence.

### Unary callbacks passed to array methods

```js
function keep(row) {
  return row.visible;
}
const before = rows.filter(keep);
const after = rows.filter(function check(row) {
  return keep(row);
});
```

`emission --runtime` discovers qualifying callback edits and lists the unresolved dispatch contracts in `array_callback_scan.obligations`. Use `--assume-array-intrinsics` only when every changed dispatch that runs on either side invokes the indicated standard `Array.prototype` method directly and recorded ESM links resolve as shown. A custom `filter` could read `callback.name` or keep the wrapper. The receiver type alone cannot establish the contract. No observation of caller frames, allocation, GC or weak reachability is allowed in addition to the ordinary runtime exclusions.

```sh
target/release/parity emission --runtime before/ after/ > review.json
jq '.array_callback_scan.obligations[]? | [.runtime_path, .array_callbacks[].target]' review.json
target/release/parity emission --runtime --assume-array-intrinsics before/ after/
target/release/parity verify-proof crates/parity-core/proofs/ArrayCallbacks.lean
```

#### Dispatch and binding checks

- Match direct nonoptional static calls to `map`, `filter`, `flatMap`, `some`, `every`, `find`, `findIndex`, `findLast` or `findLastIndex` with one argument. On one side require a bare identifier. On the other require an ordinary function expression with one plain parameter and only `return target(parameter)`. Match identifiers by binding and require the same target spelling. Support either direction and multiple sites. The direct rule requires identical surrounding emitted bytes. For mixed changes the extra steps below must account for every remaining difference.
- Resolve the reference on **each** side to a stable function declaration with one non-defaulted formal parameter. Reject generator targets, rest parameters, references to `arguments` within the declaration, modules with references to `eval`, redeclarations and writes to the target binding. This permits closures, mutation of referenced objects, destructuring, async targets and thrown errors. For named imports follow the relative link to the same unambiguous module and named direct export in both snapshots. Check the emitted providers before normalization. A provider body change has its own separate module verdict.
- [Strict function instantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation) and [ESM initialization](https://tc39.es/ecma262/#sec-source-text-module-record-initialize-environment) supply initialized function declarations. Evaluating their stable references adds no user code or observable failure. The [array algorithms](https://tc39.es/ecma262/#sec-properties-of-the-array-prototype-object), including [FindViaPredicate](https://tc39.es/ecma262/#sec-findviapredicate), check callability and invoke the callback with the element, index and receiver. With no explicit `thisArg`, both paths invoke the target with `undefined` as `this`. Only the element binds to the target parameter. The extra arguments cannot be observed under these checks. The ordinary wrapper returns the result directly, including a promise by identity, and propagates a throw. Both paths therefore expose the same completion and state to the next intrinsic step. Sparse slots, mutations during iteration, species creation, proxy traps and early exits follow the shared intrinsic. Parity assumes the dispatch contract and does not replace a method with a hand-written array loop.
- [Lean](../proofs/ArrayCallbacks.lean) proves agreement for a shared abstract driver whose future requests can depend on callback values and state. It compares direct and singleton argument lists for a unary target, tracking events, normal results, errors and a divergent callback outcome. This assumes the driver's behavior depends on the callback only through those observations. The proof covers inductive request sequences. ECMAScript correspondence, TypeScript, Oxc resolution, the intrinsic contract and module linking remain trusted. Run the proof separately. Emission records the pinned theorem hash and `checked_during_emission: false`.

#### Evidence and limits

The flag appends `+array-callbacks-v2` to the runtime profile. Each `array_callback_equivalence` row records `array_callbacks` with zero-based `wrapped_side` and original/candidate half-open UTF-8 ranges. Read `calls`, `arguments` and `references` in the raw emitted caller and `declarations` in the listed `provider` or the caller when null. Check the provider's emitted digests independently. The common representative uses the original caller bytes. A subsequent [async probe](async-probes.md#matching) uses normalized comparison bytes for linked declarations. `runtime_array_callback_equivalence` can include other structural checks. Inspect the individual rows and assumptions.

A function keyword near the first byte difference or a change in the sequence of method names introducing inline function expressions can trigger the scan. This prefilter may miss candidates. The scan schedules at most 256 caller modules over five seconds, with up to 32 changed sites per module and an 8,192-unit syntax budget per parsed module. Failure, absence or truncation gives no verification credit for unprocessed changes.

#### Mixed callback edits

For example, a TypeScript formatter can move `.filter` to its own line in a module where a predicate's regex also acquires a `u` flag. The array assumption alone leaves the pattern change open. Review the matching obligations under the appropriate pattern profile before accepting the array contract.

```sh
target/release/parity emission --runtime --assume-regexp-intrinsics before/ after/ > review.json
jq '.array_callback_scan.obligations[]? | select(.composition)' review.json
target/release/parity emission --runtime --assume-regexp-intrinsics --assume-array-intrinsics before/ after/
```

Replay `composition` independently on each raw emitted module. All ranges are half-open UTF-8 byte offsets into the specified stage. Apply edits within a stage in descending offset order.

1. On `wrapped_side` replace the complete argument with the target identifier sliced from `references`. Recheck the exact forwarding rule between each changed module and its direct form. Verify `direct_sha256`.
2. Apply `removed` to the direct forms and verify `layout_sha256`. If necessary Parity removes differing ASCII whitespace around static member dots, logical operators, conditional separators and the opening brace or commas of nonempty object literals. A literal's closing gap may also include one grammar-optional [trailing comma](https://tc39.es/ecma262/#sec-object-initializer). Each side allows at most 256 removals. Oxc must reparse the modified strict module with the same AST content. This cannot remove array elisions, comments, arbitrary line breaks or whitespace inside a string or template. The checker first tries the remaining rules without any layout edits.
3. Delete `comma_bytes` from the layout form if present. These are offsets of validated object **binding** commas. Interpret `regexp_sites` in the resulting bytes. Only an explicitly selected pattern policy can discharge these edits. The existing pattern checks still apply, including restrictions on Unicode folding, uses, methods and receiver assumptions. Remove the matched trailing `u` on each recorded `unicode_side`.
4. Require identical remaining bytes. Check `common_sha256` against those bytes. The outer `canonical_sha256` remains the digest of the original emitted caller. A module earns one callback verdict regardless of the number of steps.

The Lean forwarding theorem is unchanged. Composition relies on the Rust checks, Oxc token boundaries and syntax comparison, the selected intrinsic assumptions and transitivity under the shared observations. JSON Schema validates the structure and policy fields. Rerun the verifier from both snapshots to validate the edits and hashes.

Against `7a3cf79aa` the Web scan with the array contract alone leaves 570 changes open. Together with data props, Unicode 17 string intrinsics and global undefined it covers 49 callback moves in 35 modules. With the maximal run rule the combined scan leaves 467 changes open. The 16 mixed modules include the stock dashboard loader, notes storage and PDF file header. The unflagged scan leaves 598 changes open. A callback supplied by a caller such as the one used in `OptimizerFileList` still lacks a verified target.

### Forwarding Array.isArray through a local module

```sh
target/release/parity emission --runtime --assume-local-esm before/ after/ > report.json
target/release/parity verify-proof crates/parity-core/proofs/ArrayForward.lean
jq '.changes[] | select(.array_forward) | [.runtime_path, .array_forward]' report.json
```

The `+local-esm-v1` policy permits replacing `Array.isArray(x)` by a call to a named relative import, or the reverse. The provider on the helper side must be a leaf module whose only statement exports a synchronous function like this one.

```js
export function check(value) {
  return Array.isArray(value);
}
```

The provider has no imports, other top-level computation, directives, defaults, rest parameter or extra statements. The relative request must resolve to one emitted file. Parity checks the function declaration, the global reference to `Array` and the identity of the parameter returned through the call. A changed export surface remains a separate file obligation. A valid caller rewrite cannot discharge an added export or a missing provider.

#### Why evaluation order matters

In the [direct call](https://tc39.es/ecma262/#sec-evaluatecall), reading `Array.isArray` precedes the argument read. In the wrapper version the caller reads `x` first. A getter can change a mutable `x`, so even a seemingly trivial argument needs a stability check. The argument must be a bare identifier resolving to a parameter of the nearest ordinary function, read inside its body after initialization. Destructured parameters are eligible. Oxc must find no redeclarations or writes, including from nested closures. Strict modules have no mapped arguments alias. Dynamic evaluation, property reads as arguments, extra arguments, spreads and uncertain binding resolution block this rule.

No assumption that `Array.isArray` is pristine is needed. Both calls perform the same global lookup and method read, with the same receiver and argument. A getter can have effects, throw or return a non-callable. When it returns normally the stable, total parameter read supplies the same value on either side of those effects. A revoked proxy can still cause the intrinsic to throw. The strict wrapper returns the result directly without awaiting or coercing it.

#### Import contract and evidence

`--assume-local-esm` requires successful same-realm linkage to the recorded provider, the same global environment, and no observable loading activity or change to other evaluation or scheduling from the synchronous leaf dependency. Exclude observation of the module graph, frames, allocation and weak reachability. Check these conditions against the actual loader and build before choosing this profile. Neither TypeScript annotations nor `--assume-array-intrinsics` select it. It composes with the other runtime flags.

One complete import line may be inserted among leading imports. The direct source must have no identifier references using the new local name. Every use of that name on the helper side must resolve to the checked import and be a direct call. Require exact surrounding emitted bytes, including argument spelling and order, apart from the import line and the paired callee ranges. The direct module supplies the canonical text. `helper_side` indexes the two sources, starting at zero. Evidence binds the provider path, emitted digest, declaration range, import, both calls and parameter declarations. Offsets are half-open UTF-8 byte ranges.

The pass allows 32 sites per module, 64 KiB and 8,192 syntax units per parsed module. `array_forward_scan` reports the 256-module and five-second scheduling limits. Unmatched files still need another rule or remain blocked. The `PROVEN_EQUIVALENT` file result is a structural substitution under the stated contract. [ArrayForward.lean](../proofs/ArrayForward.lean) independently checks the abstract argument-order theorem with normal, abrupt and divergent outcomes, state and event traces. Emission pins its digest. Trust Oxc, reference and write resolution, ESM linking assumptions, Rust matching and the mapping to the formal model. The theorem does not certify individual JavaScript modules.

At web tree `3b770303` against `7a3cf79aa`, this profile covers ten calls in `json-tree-node`, `diff-json` and `flatten-json`. It leaves 595 of 1,654 edits unresolved, including the new helper export. The default remains 598. Adding local ESM to the existing array, Unicode 17 string, data props and global undefined assumptions reduces the count from 467 to 464. Neither historical comparison establishes whole-application equivalence.

### Callback returns under an explicit global assumption

```sh
target/release/parity emission --runtime --assume-global-undefined before/ after/
target/release/parity emission --runtime --assume-global-undefined --assume-regexp-intrinsics --against main --root apps/web
```

`--assume-global-undefined` requires every unbound `undefined` read to resolve to the standard value without observable effects or exceptions throughout execution. It selects `isolated-esm-callback-v1`. Combining both assumptions in either order selects `isolated-esm-regexp-callback-v1`. This is an assertion by the caller. Only enable it under a trusted host policy. Local, parameter and imported bindings named `undefined` remain subject to symbol resolution. The ordinary runtime command keeps its previous policy.

The whole-module rule uses the [isolated callback completion check](async-probes.md#isolated-callback-verification) only for an ordinary function expression supplied directly as a call argument. It finds the innermost such argument covering the first differing byte on each side, requires identical start offsets and compares every byte after the functions. The entire module before the callback is therefore identical. The function headers and shared bodies must match and the only edit in the function must satisfy the terminal return rule. References to `eval` block the rule. A simultaneous change to the caller, a registration method or a second function blocks it too.

This rule makes no assumption that a method named `catch` belongs to a promise. Argument evaluation creates corresponding functions with the same name, length and environment. Calls have the same completion under corresponding receiver, arguments, state and choices of external behavior. The same holds for [ordinary construction](https://tc39.es/ecma262/#sec-ecmascript-function-objects-construct-argumentslist-newtarget), since normal completion and returning undefined both preserve the constructed receiver, and earlier returns and throws agree. The surrounding program may store, skip or invoke the handler multiple times. As with all runtime rules, observations of emitted source text and instrumentation are excluded. Changes to the invocation context elsewhere in the application still need independent verification.

If needed, the checker first removes eligible object binding commas and reparses both intermediate modules. It checks each changed intermediate against the corresponding raw output with the full binding identity rule before accepting the composite result. It never treats removal of arbitrary commas as an identity.

A `callback_equivalence` row records `callback.comma_bytes` in the raw emitted files. Delete these commas in descending offset order and check `callback.intermediate_sha256`. `callback.callbacks` and `callback.check.tails` use half-open UTF-8 byte spans in those intermediate modules. The shared byte count and digest start at each callback. The original emitted module is the representative for both comparison trees, so `canonical_sha256` equals the first emitted digest. Each file contributes once to coverage. A fully structural pass using this rule reports `runtime_callback_equivalence` or `runtime_regexp_callback_equivalence` when both rules contribute. Solver and unresolved results retain their existing precedence. Run `parity verify-proof crates/parity-core/proofs/Callback.lean` to check the abstract history theorem independently. Oxc, source correspondence and the compositional argument remain trusted.

For still-unsupported modules, [string probes](string-probes.md) can find concrete differences in exported functions in modules with regular expression tests, string searches or template literals. The optional `string_probes` section is diagnostic. With default runtime assumptions, a separate [QuickJS replay](string-probes.md#confirm-a-module-difference) can classify an emitted module as different after reproducing both distinct results with the same input.

[Batch entry checks](async-probes.md#batch-iteration-at-export-entry) report direct async export counterexamples for changed first-iteration order and cancellation. [React effect traces](async-probes.md#batch-effects-in-react-callers) follow selected guarded readers into document hooks, progress setters and cleanup. Both sections leave whole-file verdicts unchanged.

[Async probes](async-probes.md) locate potential migrations from direct `.then` registration to an imported `await` helper. The optional `async_probes` report gives declaration hashes and synthetic callback traces. The separate [callback checks](async-probes.md#isolated-callback-verification) compare ordinary handler bodies under shared invocation conditions. [Changed producer probes](async-probes.md#changed-producers) group callers, trace selected clipboard operations and locate loop scheduling changes. None of these sections changes the module verdict.

## A web PR gate for compiled JSX conditions

Build the trusted release CLI using the prerequisites above. Use an externally approved Git commit for the baseline, a stable working tree for the candidate, and a verifier and policy independent of the candidate. This checks the whole root and discovers edits without function names, type assumptions or a list of changed paths.

```sh
target/release/parity emission --runtime --against "$APPROVED_COMMIT" --root apps/web > report.json
```

Only exit 0 clears the gate. Require the expected commit, root, profile and trust assumptions in the freshly generated report. The gate covers substitutions in the emitted program. Framework transforms, the actual UI and production reachability remain outside the claim. A change to a branch decision fails this contract even if the branches happen to render the same content.

### Attribute changes to App Router entries

```sh
target/release/parity emission --runtime --routes --against "$APPROVED_COMMIT" --root apps/web > report.json
jq '.routes.by_entry[] | {path, modules, open: (.unresolved | length)}' report.json
```

`--routes` adds `parity.routes.v1` to the runtime report. It reuses the Oxc module record before normalization. Verification policy, the full change list and the final verdict remain independent of the inventory. Even a row with no outstanding changes cannot certify a route. Check the process exit code and top-level result first.

- `trees[0]` describes the original, `trees[1]` the candidate. Each `entries` key identifies an emitted `page` or `route` under `app/` or `src/app/` with extension `.js` or `.mjs`. `roots` includes the entry itself. For pages it also includes ancestor layouts, loading, template, error, global-error, default, not-found, forbidden and unauthorized modules. These are conservative candidates for inclusion. Handlers do not inherit page shells.
- `modules` follows relative ESM imports, re-exports and plain quoted dynamic requests transitively, including cycles, on each side. The project resolver supports explicit runtime extensions, extensionless `.js` and `index.js`. Unknown requests, packages, ambiguities and unsupported spellings appear by importer under `boundaries`. An empty dynamic specifier indicates an unrecognized or empty request. No inference of aliases, CommonJS, custom build rules, CSS effects, generated metadata entries, parallel slot composition or actual execution. For trusted Next build outputs see [the manifest audit](projects.md).
- `by_entry` counts the union of the two module sets. `present` is an original/candidate pair. `changed`, `different` and `unresolved` are sorted paths into the main change list. A changed file can belong to several entries. `unattributed` retains all changes outside the union, including non-module files. Every change still contributes to overall coverage.
- Each emitted `by_entry` row now includes `emitted_closure_sha256` for the two sides. A missing entry has a null digest. For each present entry, hash the compact UTF-8 JSON array of pairs `[module path, lowercase SHA-256 of raw emitted bytes]` sorted by path, including unchanged modules, before any runtime normalization. This binds the discovered local files only. External packages, host configuration and unresolved edges need separate controls. Older reports without this field cannot authorize route replay.
- Per tree the limit is 20,000 modules, 1,024 bytes per path, 100,000 deduplicated requests, 512 entries, 100,000 cumulative visits, 4 MiB of visited path bytes and one million traversed edges. A limit failure blocks the requested comparison. There is no partial success.

### Observe module namespace keys

With runtime defaults, Parity checks one direct consumer of a paired changed module after TypeScript emission. A static `import * as ns` followed by `Object.keys(ns)` observes its string export names. This is a valid distinguishing context even if no current application caller enumerates exports. It says nothing about end-user impact. Equal names leave the change open unless a separate check resolves it.

The [index](../src/frontend/modules/namespaces.rs) reuses the validated Oxc parse, export bindings and local resolver. Eligible modules declare functions, simple constants initialized by function expressions or inert literal data, local named exports or default function exports. They may request up to eight direct local leaves with named imports. Both trees must resolve each request to the same canonical target, using an explicit runtime extension or an unambiguous extensionless request for a sibling `.js` file or one in another directory. Both raw dependency bodies must be present and identical. A normalized comparison cannot satisfy that test. Index fallback, unresolved names, external packages, attribute-bearing imports, re-export requests, cycles, chained imports, classes, top-level calls and await are outside this rule.

The [worker](../../parity-cli/src/app/emission/replay.mts) registers each requested leaf by evaluating its exact ESM text under the resolved module ID before evaluating the subject. Each leaf initializes independently without user code calls. The same standard environment and local dependencies are available to both sides. Each observation gets a fresh isolated [QuickJS guest](string-probes.md#confirm-a-module-difference) with no host loader. The observer statically imports the evaluated module without invoking its exported functions. The worker must reproduce both distinct ordered name lists. Exceptions, resource failures and incomplete observations give no credit for the batch. The trusted boundary includes the compiler, Oxc, local resolution and hashing, the worker and QuickJS linking, initialization and namespace semantics. See ECMA-262 [module namespace objects](https://tc39.es/ecma262/#sec-module-namespace-exotic-objects), [module evaluation](https://tc39.es/ecma262/#sec-moduleevaluation) and [Object.keys](https://tc39.es/ecma262/#sec-object.keys).

The batch limit is 16 pairs and 1 MiB of JSON within the guest replay budgets. A module can export up to 32 ASCII identifiers of at most 128 bytes. For each `namespace_replay` row inspect `replay.original`, `replay.candidate` and the original and candidate lists under `replay.dependencies`. Each leaf records its module ID, emitted path and SHA-256. The receipt binds all confirmed rows in path order with SHA-256 of compact sorted-key UTF-8 JSON. The gate checks this digest, the worker, dependency consistency and the selector report. If multiple replay methods contribute to exit 1, the aggregate evidence label uses the first present in string, descriptor, namespace order. Inspect the individual rows for the complete evidence.

On the pinned web tree, `app/[locale]/json/types.js` gains `isJsonArray`. The CSV chart module `app/[locale]/tools/_tools/data/csv-chart/export-chart.js` changes from `renderSvgToPng` and `serializeChartSvg` to `downloadChart`. Only the candidate imports `lib/download-blob.js`, a byte-identical dependency. Unrelated import-list changes alone never settle a verdict.

### Check the CSP collector as a stateful route

```sh
cargo build --release --locked -p parity-cli
python3 -B crates/parity-cli/applications/csp_route.py --output /tmp/parity-csp
```

Use full history, the pinned web tree, a trusted checkout and dependencies, Python with jsonschema and referencing, Node 26.13.1, Lean, Z3, pnpm and a fresh directory outside `apps/web`. The [runner](../../parity-cli/applications/csp_route.py) compares `7a3cf79aa` with `c67459fc5`. It scans the whole web tree with runtime defaults and with `--assume-string-intrinsics --assume-array-intrinsics`. It checks both abstract Lean lemmas against the rule hashes, rescans the conditional inputs for a fresh stderr proof, independently compiles the six relative modules on each side and requires their source and emitted hashes to match reviewed pins. No user-provided modules are accepted for execution.

Four of the six changed files have identical emission. Under both opt-ins `lib/client-identifier.js` also passes through array forwarding, two end-anchored replacements and a BMP-only IPv4 match. Five route inventories depend on this module. On the historical web pair the native checker leaves 580 changes unresolved with runtime defaults, 478 with those two opt-ins, and 447 with the original four opt-ins. The handler remains unresolved across all three policies.

The runner writes `verdict.json` (`parity.csp-route.v3`), both application reports, Lean check results, `requests.json`, the separate `grouped.json` scenario and per-step observations in `before.json` and `after.json`. Each sequence starts with fresh ESM instances, no durable credentials and a fixed clock. It calls the emitted `POST` with sequential Fetch requests in a permission-limited Node process. The server-only marker is empty and an ambient Next headers read throws. The real local rate limiter, address parsing and report deduplication run together. The Python driver checks status and expected log transitions, compares response status, header entries, body bytes and framed stderr bytes at every step, and records the first differing prefix.

| Scope                                                                                                  | Result on this pair                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| All 584 nonempty sequences of length at most three over the eight fixed requests, 1,672 POSTs per side | `BOUNDED_EQUIVALENT` for the listed HTTP and stderr observations. Includes malformed and ignored bodies, two equivalent report keys, a reporting batch, a declared oversize and bodies of 65,536 and 65,537 bytes. |
| Two additional sequences of 33 and 27 requests                                                         | `TESTED_ONLY` for mapped IPv4 bucket sharing, independent clients, expiry at 60 seconds, the 20-report cap and reset after 500 distinct keys.                                                                      |
| One separate legacy request with a Node `console.warn` diagnostics subscriber                          | `NOT_EQUIVALENT`. Both responses are 204 with the same stderr line. Only the original publishes a warning event. Instrumentation is excluded from the native runtime policy.                                       |
| One legacy request inside `console.group()` without any warning subscriber                             | `NOT_EQUIVALENT`. Both responses are 204. The original indents the JSON line by two ASCII spaces and the replacement writes it at column zero.                                                                     |

The [PR gate](../../parity-cli/applications/pr_gate.py) and this runner share a separate [default-policy replay](../../parity-cli/applications/csp_witness.py). It requires two full Git commits and the exact reviewed six-module graph. For each path it matches the blob and isolated compiler output against a [manifest](../../parity-cli/applications/csp-modules.json) bound to the two reviewed snapshots. It independently recompiles and checks the exact outputs, including any unchanged helper, against the raw closure hashes. An unfamiliar source, emission or local module set prevents replay. No executed code comes from an unapproved blob. The trust boundary includes the checked-out harness, its package substitutes, Python, Git, TypeScript, the OS and Node. Processes have no inherited secrets, network or write permissions. Each has read access to its own fixture, a 40 CPU-second limit, an 8 GiB address-space limit, a 384 MiB old-space limit and a 60-second timeout. This setup is for reviewed inputs only.

`route-witnesses.json` records the same legacy POST in three fresh processes per combination of handler and address helper. The remaining four modules have identical emitted bytes. The ordinary control must agree. Grouped output must vary only with the handler. In a separate synthetic host, [RegExp @@replace](https://tc39.es/ecma262/#sec-regexp.prototype-%symbol.replace%) throws a fixed RangeError for Unicode patterns and forwards other calls unchanged. The original helper yields HTTP 204 while its replacement rejects the POST before writing. This difference must follow the helper alone. A shared override is allowed by the default universal contract. It is excluded under `--assume-string-intrinsics`. We have no evidence of this override on a deployed host.

Before receiver dispatch replay, on the pinned history the two isolated witnesses brought the default tally to 1,066 equivalent, ten different and 578 unresolved changes. Eight differences come from native analysis, including four independently replayed string modules, a JSX descriptor and two changed module namespaces. Four byte identities and two differences classify every changed module in this route's relative dependency set. These counts concern isolated module substitution. They imply neither that other dependents exhibit these differences nor that a production route can reach them. The native report is preserved, the subscriber observation is excluded from the tally and the broader application remains blocked.

The pinned differences give exit 1. Missing or unexpected evidence gives exit 2. Neither clears the application. These observations exclude Next transport, remote storage, concurrent requests and arbitrary inputs. The evidence does not establish that a production subscriber or active group exists. The [CI controls](../../parity-cli/applications/csp_cases.py) check the harness and mutations without requiring historical Git objects.

### Check discarded Node warning substitutions

```sh
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-stderr --emit-lean /tmp/parity-stderr.lean --routes --assume-string-intrinsics --assume-array-intrinsics --against "$base" --root apps/web
target/release/parity prove-stderr --check-lean /tmp/parity-stderr.lean --routes --assume-string-intrinsics --assume-array-intrinsics --against "$base" --root apps/web
```

The proof command accepts directory pairs too. These flags bind it to the CSP runner's conditional comparison. It needs neither flag for a standalone pair. Exit 0 applies only to the listed substitutions under the [proof report](../../parity-cli/stderr-proof.schema.json) assumptions. Require the expected source identities and inventory separately. `emission --runtime` lists candidates in `stderr_checks` without checking Lean or changing any verdict.

**Recognition.** Oxc checks strict emitted modules in either direction. Require exactly one recognized expression statement per side, a global `console.warn` of a global `JSON.stringify` call on an object literal, or global `process.stderr.write` of a template with just that serialization and one escaped LF. Only the two fixed statement spellings match. Require identical payload bytes, prefix and suffix except for one optional standalone line comment immediately above the statement. Both line boundaries retain a newline. Statement, payload and comment ranges are half-open UTF-8 byte offsets. Eval, ambiguous sites, local shadowing, consumed results, extra arguments, additional edits and different line endings block this rule. Discovery prefilters changed pairs containing the literal sink spellings and limits the scan to 64 candidates and eight pairs. Each parse allows 64 KiB and 8,192 syntax units. Failed parsing or overflow blocks the proof. Lean checking uses the standard 256 KiB artifact, 20 second and 2 GiB limits.

**Contract.** [Node 26.13.1](https://github.com/nodejs/node/blob/v26.13.1/lib/internal/console/constructor.js) passes a single string through the stderr formatter unchanged. The console writer appends LF and ordinarily ignores the stream return value. A template substitutes that same primitive string and appends LF under [ECMA-262 template evaluation](https://tc39.es/ecma262/#sec-template-literals-runtime-semantics-evaluation). The direct call returns a Boolean which the statement discards. Require normal serialization results to be strings. A custom `toJSON` can violate this precondition. Common serialization effects, throws and divergence before delivery belong to the shared computation. Require pure stable global and member reads, unmodified methods, successful common stream semantics, no grouping or subscribers, and no observation of callbacks, listener changes or scheduling differences. In particular the console can swallow write errors which a direct write propagates.

**Proof boundary.** [Stderr.lean](../proofs/Stderr.lean) models a machine with state, other events, successful string deliveries and terminal results. A common stream transition may update state and return either Boolean. Induction on an arbitrary step count checks the complete ordered trace, state and optional completion at every finite prefix. A second theorem distinguishes subscribed delivery. The generated theorem checks direction and suffix. Its namespace binds the compiler, snapshots, matched statements, versioned model and assumptions. The CLI regenerates the proof before checking, rejects different bytes and audits every theorem for dependencies. No JavaScript executes during this proof.

The CSP runner's `conditional_projection` binds that one source edit to the same six-module inventory, compiler and assumptions as the conditional comparison. Four modules have identical bytes and one passes the callback and regular expression checks. The last substitution has a checked trace theorem. The common machine, extraction and composition of dependency evidence remain trusted. Lean does not formalize the HTTP stack or prove production satisfies those preconditions. Both concrete counterexamples remain in the report, separately from this restricted result.

### Get one homepage verdict

```sh
cargo build --release --locked -p parity-cli
python3 -B crates/parity-cli/applications/home_verdict.py --output /tmp/parity-home-verdict
```

This is a regression check for two reviewed revisions. Use a fresh output directory outside `apps/web`, the full history and dependencies described below for the [Next builds](#check-both-historical-next-production-builds) and [home replay](#reproduce-the-historical-homepage-differences), plus Bun 1.4.5. Budget several minutes for production builds, local browsers, pinned emission and Lean. Never run this fixture with untrusted sources or dependencies. It cannot accept arbitrary refs, approved results, compiled code, reports or proofs from a caller.

**Exit 1** reproduces a real homepage difference. Inspect `verdict.json` or stdout using the [schema](../../parity-cli/home-verdict.schema.json). `status` describes the observed production scenario. `application_status`, `modules[].status` and `unresolved` keep the native runtime verdicts intact. Exit 2 means the witness or its evidence could not be established. The runner has no success path that clears a migration. To gate a new edit, use the native command above.

The runner builds both production trees and records the three language-selection cases described below. With Cookie Store missing and a failed Next action request, the original reaches Spanish and the candidate remains in English at observation. `components/language-select.js` links to this joint workflow witness. It does not assign the cause to a single module. Each build also visits eight localized homepages in fresh Chromium contexts and opens each picker. `locales` compares the captured language, translated metadata, heading, main text, links, structured data, locale cookie and picker labels and options. Each payload must match the independent server-rendered sample for that locale. Equal samples receive `TESTED_ONLY`.

For this pair the ESM inventory includes 29 modules and 15 changes. The runner requires matching source and emitted snapshots, compiler, default assumptions, exact entry, replay manifests and changed output hashes. Ten changes have runtime identity, one returns different JSX descriptors and four remain unresolved. Read `observation` and `residual` on the other five rows.

| Path in components   | Evidence and limits                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json-ld.js`         | The returned element has different own props. Lean separately checks the server script body. The browser and server examples also compare actual payloads.                                                                                                                                                                                                                 |
| `language-picker.js` | Fresh Lean theorem for the callback that selects LanguageSelect. Check the target path and both target hashes against the changed module. The theorem assumes common import outcomes.                                                                                                                                                                                      |
| `language-select.js` | The production witness above, plus separate controlled reversal of two writes in `node.json`. The controlled schedule makes no assertion about Next scheduling.                                                                                                                                                                                                            |
| `save-locale.js`     | Candidate-only tests against a controlled cookie jar. Check eight writes, ten invalid values rejected before jar access, and propagation of the original error for a failed read or write. There is no corresponding original export.                                                                                                                                      |
| `tool-error.js`      | Bundle each pinned emitted route error export with production React and Next Link. Three offline Chromium mounts per side use English route parameters, a fresh error and a retry callback. Check object identity, listener delivery, retry, text and href. The harness cancels window error events. It does not establish that the production router mounts the boundary. |

The `files_sha256` manifest covers the raw native report, browser report, isolated Node and Chromium observations and both Lean reports and artifacts. Resolve paths relative to the output directory. The two proof reports name their exact conditions. The command accepts no imported evidence. Rerun from trusted inputs for a decision. A saved checksum or a schema match cannot authenticate an edited report.

### Reproduce the historical homepage differences

```sh
python3 -B crates/parity-cli/applications/home_gate.py --output /tmp/parity-home
```

Use a fresh directory, the release CLI and web gate prerequisites below, both historical commits, the unchanged web tree at `c67459fc59bb23edbadb230d3e4129dc9e45e2db`, and trusted workspace dependencies installed with pnpm. This regression fixture expects **exit 1**. The underlying full comparison against `7a3cf79aa607462cf73782ca5bc2a707d70b080a` is `UNSUPPORTED`. The separate `home.json` describes a `NOT_EQUIVALENT` observation in the harness. Missing history, stale snapshots, unexpected code or failed replay assertions block reproduction with exit 2. No application verdict is upgraded.

The runner selects the locale homepage from both native inventories, extracts the corresponding Git blobs and the i18n module, invokes TypeScript with the recorded compiler profile and checks pinned SHA-256 manifests before executing anything emitted. It cross-checks emitted hashes for changed modules. Only these reviewed historical inputs may run. Node uses filesystem permissions, minimal environment, process limits and a timeout. This fixture assumes a trusted checkout, tools and dependencies. It cannot sandbox arbitrary submissions.

React DOM renders the page, translations and layouts for all eight built-in locales, compares server HTML, structured data and metadata, then hydrates the English body and clicks the actual lazy picker. Select, icons, Text, Skeleton, CSS, locale, cookie transport and navigation use controlled adapters. Server actions run locally with a deferred cookie jar. The driver invokes the registered selection callback directly and captures router requests without navigating. The window is jsdom. No Next build, browser storage or network scheduling is simulated beyond the declared choices.

The original updates the document language and requests navigation synchronously. The candidate waits for persistence. For Spanish followed by German, in-order completions agree on the final destination. If both requests can be pending and finish in reverse, the candidate requests Spanish last. The replay checks both cookie paths and preserves the query string and hash. Actual hosts may serialize requests. Separately the mounted locale boundary dispatches window error events where the original logged errors. Equal render samples remain `TESTED_ONLY`. None of these observations establishes production reachability or arbitrary route equivalence.

### Check both historical Next production builds

```sh
python3 -B crates/parity-cli/applications/browser_home.py --output /tmp/parity-browser
```

This is a pinned regression fixture. It expects **exit 1** and writes `browser.json` only after observing the specified differences. Exit 2 signals incomplete reproduction. It never clears a PR. The separate `runtime.json` remains `UNSUPPORTED` with the original scope. Neither the static checks nor browser samples reduce its unresolved count.

Use the same prerequisites and historical commits as above, a full frozen pnpm install, Lean 4.36.0, Python Playwright (tested with 1.62.0), and a `chromium` executable (tested with 156.0.8078.79). Allow the Next build to fetch its fonts and reserve space for one temporary production tree. The runner checks both web snapshots and their shared historical lockfile. It accepts only the original lock or the reviewed addition of QuickJS tooling to root dev dependencies. Both lock hashes are recorded. It extracts both revisions of the web app, UI, icons, i18n and base tsconfig directly from Git, links installed dependencies, syncs runtime assets, and builds each with Next and React Compiler. The comparison includes the workspace changes between these commits. It does not attribute causation to a single file.

Only run on a trusted machine with a trusted checkout, dependencies, network configuration and toolchain. Build processes receive a small environment including proxy and CA settings. Servers bind to loopback using the hostname `localhost` to preserve local rewrite semantics. The driver blocks service workers, aborts off-origin browser requests and uses fresh contexts. This setup executes the two reviewed revisions. It is unsuitable for running untrusted submissions. CI checks the proof, extractor and trace controls without launching Chromium or building historical commits.

The browser opens `/?from=test#intro` in English and clicks Español. Compare document language at the window's bubbling pointerup and click events, Next action requests, page errors, and the observed URL, heading, language and locale cookie. The runner records screenshots after Spanish content appears or an error is observed. It makes no claim about later recovery.

| Storage condition                       | Original                              | Candidate                                                    |
| --------------------------------------- | ------------------------------------- | ------------------------------------------------------------ |
| Native Cookie Store                     | Spanish at click and after navigation | English at click, then Spanish                               |
| Cookie Store removed before startup     | Same as native                        | English at click, one successful server action, then Spanish |
| Same removal and abort Next action POST | Same as native, no such POST          | Failed fetch, English heading and URL, no saved locale       |

The third case injects a transport failure, leaving navigation requests available. The first two final samples are `TESTED_ONLY`. The click difference is observable even without fault injection. No conclusion about reversed completions, browser market share, other engines or deployed hosts follows.

The `before.jsonl` and `after.jsonl` files record SHA-256 of each prerendered HTML file and its parse5 projections. Paths must pair exactly. Compare ordered JSON-LD script text, ordered body text nodes and the nested body structure with selected attributes (including ARIA), plus the root HTML element. The [extractor](../../parity-cli/applications/prerender.mjs.fixture) excludes comments, script and style content from body comparisons and does not descend into template contents. It never executes extracted code. Exact comparison uses the projected values directly. A difference can come from canvas fallback text, hidden markup or a change of element with the same implicit role. This finite comparison covers only emitted HTML files, including shells. It cannot establish live accessibility, CSS, dynamic responses, hydration, interaction or reachability.

[Persistence.lean](../proofs/Persistence.lean) relates direct updates to a FIFO of deferred updates with an arbitrary pure commit function. For every finite trace with no failures, applying the pending commits to the deferred state yields the direct state. The states agree once the queue drains. A single state-changing selection distinguishes them while pending and after a failed commit. The runner checks the pinned model and requires four empty axiom audits. Reproduce independently with `lean -M2048 -T200000 crates/parity-core/proofs/Persistence.lean`. This is a theorem about the abstract transition system. Mapping React, Next, storage and failures to that system remains a separate obligation.

### Distinguish returned JSX from server HTML

Under runtime defaults, the [descriptor replay](../../parity-cli/src/app/emission/replay/descriptors.rs) checks complete batches of one to eight paired JSON-LD modules matching the grammar below. For each pair the same named function gets one ordinary object. Its single own data property is the matched key, set to a fresh empty object. Parity checks both original emitted hashes and runs the unedited ESM in separate [QuickJS guests](string-probes.md) with the same limits as string replay. The compiler workspace supplies the React 19.3.1 production JSX factory through the testing library's peer dependency. The verifier and worker check its SHA-256. A small ESM wrapper supplies the factory's CommonJS exports object and preloads only the named `jsx` export at `react/jsx-runtime`. There is no guest module loader. This is one concrete dependency environment for both modules. The factory, wrapper, observation code and runtime are trusted.

On the pinned change, calling `JsonLd({value:{}})` returns a script element with type `application/ld+json` on each side. Originally the props own `dangerouslySetInnerHTML` and its `__html` field is the string `"{}"`. The replacement props own `children` with the same string. Each lacks the other's key. This refutes universal direct replacement even when the HTML agrees. It says nothing about whether a visitor sees a change. Inspect `changes[].replay` for the input, export, observed channels and zero-based index into `script_checks.analysis.matches`. The `descriptor_replay` receipt records the runtime, hashes and budget. All observations must reproduce the expected distinct channels before any module changes status. Missing packages, truncation, exceptions or mismatches leave changes unresolved. The PR gate checks the evidence links. When both string and descriptor differences occur, inspect individual rows for each witness. The aggregate uses the string replay label if all changes are resolved.

### Comparing static HTML from JSX

Under the default runtime policy, Parity can distinguish named component exports by the HTML they produce on a concrete call. Run `target/release/parity emission --runtime before after` on two source trees. For example, changing `export function Notice(){return <p role="status">Ready</p>}` to omit the role changes the rendered bytes. Changing only a click handler can leave these bytes identical. A matching render earns no equivalence credit.

The language boundary is the [TypeScript JSX emit profile](https://www.typescriptlang.org/tsconfig/jsx.html) and the [indexed ECMA-262 operations](../conformance/specification-index.json) on emitted modules. ECMAScript defines module execution, parameter binding, evaluation of the arguments, calls and data operations. [React DOM's static renderer](https://react.dev/reference/react-dom/server/renderToStaticMarkup) defines the HTML observation. Parity pins the production React 19.3.1, React DOM, JSX runtime and legacy browser server bundle by hash. This harness provides only the selected ESM bindings from those bundles. It does not simulate a Next.js deployment.

1. Search unresolved selector pairs with matching runtime paths. Resolve imports and local bindings in both complete modules. Consider the first 32 exported function declarations per side. Require synchronous components with zero arguments or one plain object pattern, literal host tags, explicit props and supported children. The [eligibility check](../src/frontend/hosts/server.rs) admits selected data expressions, helpers, conditional rendering, private literal array maps and initial hook state. It rejects arbitrary imports, top-level calls, uncontrolled render calls, custom components and prop spreads. Event handlers, refs and [effect bodies](https://react.dev/reference/react/useEffect) can be dormant during this observation.
2. Use the same plain object on both sides by value. Start with `{}`. For each supported nested prop read in either implementation, including inactive branches, set that field to the string `"a"`. For example, `labels.title` requests `{"labels":{"title":"a"}}`. Other fields stay absent. This constructs a JavaScript input without inferring a TypeScript contract or establishing a reachable production caller.
3. Run `renderToStaticMarkup(React.createElement(Component, props))` in the isolated QuickJS worker. Each execution starts in a fresh realm. Require two successful, unequal strings and exact repeats in reverse order. Reject pending jobs, interruptions, failed round trips, embedded NUL and output beyond 8,192 UTF-8 bytes per side. One batch holds at most 16 export pairs and 1 MiB including renderer code. The worker retains its four CPU second and five wall second limits. Skipped, failed or inconclusive renders leave the earlier verdict in place.
4. Record the first witnessed difference per module as `NOT_EQUIVALENT`. The `static_render_replay` receipt binds the worker, renderer, budgets and witnesses. Each row includes emitted declaration byte ranges, export name, props, both HTML strings and `first_different_byte`, the zero-based length of their common UTF-8 prefix. The shorter string can end there. Validate digests and offsets, then rerun from the pinned source trees to authenticate the observation. Hashes alone cannot authenticate edited reports.

Trust the compiler output, Oxc binding analysis, eligibility check, package bindings, React implementation, QuickJS, isolation and byte transport. Native Node runs independently emitted, trusted synthetic fixtures in the application suite. Application code runs only in the isolated guest for this observation. The [Lean rule](../proofs/StaticRender.lean) proves that unequal bytes at one position distinguish repeated successful results. CI audits its dependencies. Emission does not run Lean. The theorem assumes the observations and says nothing about route reachability, accessibility, hydration, effects or browser interactions.

### Distinguishing JSX roots with linked dependencies

For two immutable Git revisions under the default runtime policy, `linked_render_replay` checks the same exported component under two sets of providers. This is a counterexample search. An equal result on the sampled input leaves the change open.

```sh
target/release/parity emission --runtime --routes --against "$BASE" --candidate "$HEAD" --root apps/web > report.json
jq '.changes[] | select(.method == "linked_render_replay") | {runtime_path, replay}' report.json
```

**Language and host contracts.** Start with the [ECMA-262 module requests](https://tc39.es/ecma262/#sec-static-semantics-modulerequests). The [host](https://tc39.es/ecma262/#sec-HostLoadImportedModule) selects module records. [ResolveExport](https://tc39.es/ecma262/#sec-resolveexport), [linking](https://tc39.es/ecma262/#sec-moduledeclarationlinking), [CreateImportBinding](https://tc39.es/ecma262/#sec-createimportbinding) and [InnerModuleEvaluation](https://tc39.es/ecma262/#sec-innermoduleevaluation) govern export identity, live reads, cycles and evaluation order. The Rust graph traversal inventories the closure. QuickJS instantiates and evaluates the unmodified ESM through a closed loader. Breadth-first inventory order does not determine execution order.

- Examine unresolved selector pairs with a changed literal host tag or role. Try the first eligible shared synchronous function among at most eight distinct export candidates per module. Use the union of lexical nested reads in destructured parameters as in the unlinked search. A computed member alone supplies an empty nested record. No assumption about actual caller types follows.
- Use the original emitted bytes at each revision, including modules previously normalized during comparison. Resolve relative requests to unique paths within the tree under the runtime resolver. Aliases share a canonical module record. Require equal direct request-to-target maps at the two roots. Reject incomplete closures, `import.meta`, unguarded operations and unsupported syntax even in inactive code. The [entry policy](#distinguishing-module-suspension-from-function-entry) covers a limited set of deferred operations in local modules.
- For `@workspace/name` requests in the Striedinger host, read `packages/name` at each Git commit from the repository root. Check the manifest name and resolve unconditional exact or wildcard [exports](https://nodejs.org/api/packages.html#subpath-patterns) to explicit source files. Require the pinned TypeScript profile, an exact source path, no relative requests within the selected package modules and a transitive closure consisting of supported bare imports. Record the manifest, source and emitted SHA-256 digests. The selected React bindings and JSX runtime use the same pinned production packages as the static renderer. The host also supports the pinned cnfast 0.2.0 ESM build. Unknown providers block a trial. This scoped host does not implement pnpm, Node or Next.js resolution in general.
- Each world freezes all providers at one revision. Substitute only the root and run the two components on the same props in fresh realms. For each world require a successful original, candidate, candidate, original sequence. The first two runs use ordinary guest intrinsics. The reverse pair monitors calls to selected time, random, code generation, weak-reference and source reflection APIs. The audit also rejects non-string arguments to the intrinsic [RegExp.prototype.test](https://tc39.es/ecma262/#sec-regexp.prototype.test). The pinned QuickJS build can look up `exec` before converting an object argument, which reverses the required order when coercion throws or mutates the receiver. Even a caught monitored violation invalidates the observation. Require one byte string for the original across both worlds and one different byte string for the candidate. A difference caused solely by a changed provider cannot satisfy this rule.
- A receipt identifies both module graphs, external providers, inputs, declaration ranges, HTML and the earliest unequal byte. Verify the schema, receipt, graph reachability and hashes. Rerun on trusted Git objects to authenticate the evidence. Worker failures never promote a change. This pass can attempt 16 batches of six pairs within a 60 second scheduling window, with separate worker limits per batch. The deadline stops new scheduling and cannot cancel in-flight compilation. Each graph admits 64 local modules, 32 requests per module and up to four workspace package compilations per comparison. Equal source bytes are transferred once per batch by hash.

**Exact HTML evidence.** Use the [ECMAScript String type](https://tc39.es/ecma262/#sec-ecmascript-language-types-string-type), [IsStrictlyEqual](https://tc39.es/ecma262/#sec-isstrictlyequal) and [SameValueNonNumber](https://tc39.es/ecma262/#sec-samevaluenonnumber). Strings agree exactly when they contain the same UTF-16 code units in order. No normalization or HTML parsing is involved. React's pinned server renderer defines which string is produced.

- The worker requires a successful string result and a [SameValue](https://tc39.es/ecma262/#sec-samevalue) round trip through the guest string bridge. If the host decoder consumes one leading U+FEFF, try restoring it and require exact equality with the original guest string, including that character. Count all three restored bytes against the limit. Reject embedded NUL, lossy conversion and outputs over 32,768 UTF-8 bytes per linked render. A serialized pair may occupy at most 131,072 UTF-8 bytes in compact JSON, including escaping. Six pairs then leave room for metadata within 1 MiB. Standalone static rendering keeps its 8,192-byte limit. No truncation is allowed.
- Compare the full strings before hashing, including all reverse and guarded runs. Transfer the first graph's pair once and the second graph's SHA-256 digests as `html_sha256`. Rust validates those digests against the full pair. Where applicable the extra entry checks must also match. The gate rechecks both budgets, both digests and the first different byte. An altered unkeyed digest can be recomputed by anyone. Rerun from trusted revisions to authenticate the report.
- The zero-based offset can lie inside a multi-byte scalar or at the end of the shorter output. Compare the common prefix and then one optional byte from each side, treating end of input as distinct from every byte. The Lean proof establishes agreement of all earlier bytes, uniqueness of this offset and separation of the recorded observations under both graphs. Its inputs are byte lists. The correspondence with JavaScript strings, UTF-8 conversion, offsets, hashing and executions is trusted.

**Trust and limitations.** The [Lean rule](../proofs/LinkedRender.lean) proves that the recorded inequalities persist for each fixed provider world given successful, repeated observations. The application tests check its dependencies separately. Emission does not run Lean. Trust the parser, exact Git snapshots, package resolver, compiler, React bindings and renderer, execution engine, isolation, monitoring and byte transport. Monitoring is a backstop. It cannot prove arbitrary JavaScript deterministic or rule out source-sensitive behavior. The shared runtime assumptions still exclude observation of code, stack, instrumentation and resources. A concrete distinction under this host establishes neither a user-visible regression nor a production build difference. Effects, browser events, accessibility and reachability require their own observations.

### Distinguishing module suspension from function entry

[ParseModule](https://tc39.es/ecma262/#sec-parsemodule) sets `[[HasTLA]]` from the module body's [Contains](https://tc39.es/ecma262/#sec-static-semantics-contains) result for `await`. A computed class key or class heritage expression is evaluated outside its method body. Even unreachable top-level `await` sets the flag. Conversely, a nested async function can execute during initialization without setting it. [InnerModuleEvaluation](https://tc39.es/ecma262/#sec-innermoduleevaluation) also considers asynchronous dependencies.

[EvaluateImportCall](https://tc39.es/ecma262/#sec-evaluate-import-call) evaluates the specifier and options expressions before creating the promise. Either expression can throw synchronously. Conversion of the specifier to a string can reject the promise before [HostLoadImportedModule](https://tc39.es/ecma262/#sec-HostLoadImportedModule) runs. A loader log alone therefore cannot establish that the call was skipped. A literal import call inside a deferred function adds no static request or loader permission. Reject other specifier forms, phases and options.

Linked JSX replay accepts a local module with sensitive operations under the following conditions.

1. The [frontend](../src/frontend/hosts/suspension.rs) locates `await`, `for await`, literal import calls, references spelled `Date`, `crypto` or `performance`, and static member accesses named `random` or `toString`. These last checks conservatively include local names and benign receivers. They cover direct spellings of [Date.now](https://tc39.es/ecma262/#sec-date.now), [Math.random](https://tc39.es/ecma262/#sec-math.random) and [Function.prototype.toString](https://tc39.es/ecma262/#sec-function.prototype.tostring). The two host globals have no assumed implementation. This syntax screen cannot identify arbitrary aliases or computed lookups.
2. Each site must occur inside the body of its nearest enclosing function, method or arrow. Apply the [formal parameter rule](#checking-parameters-before-a-body-guard) to that owner. Suspension requires an async owner. Reject generators as owners, top-level sites, sensitive operations in the owner’s parameters, `await using`, conflicting guard bindings or references, and more than 64 guarded bodies in one module. External providers and the getter and callback probes retain the blanket exclusions.
3. Make a separate [instrumented copy](../../parity-cli/src/app/emission/replay/linked/suspension.rs) of each affected module. Import a denial function from the renderer under a reserved lexical name. Insert the call just inside a block or as the first operand of a sequence around an expression body. Set a violation flag before throwing. Guard the entire body, even if a return precedes the site. [AsyncFunctionStart](https://tc39.es/ecma262/#sec-async-functions-abstract-operations-async-function-start) begins the body before [Await](https://tc39.es/ecma262/#await) can suspend it. An ignored rejection or a never-settling input can leave the job queue empty.
4. If either graph has guards, first render both roots in both provider worlds with just the entry checks and ordinary intrinsics. Use the selected root's copy even when swapping it into the other world. Require successful, distinct HTML stable across worlds. Next run the usual forward pair with unmodified emissions and reverse pair with entry checks and intrinsic monitors in each world. Require exact agreement for each root across all 12 observations. Entry during either monitored pass invalidates the result, including caught exceptions. Reject pending jobs after module initialization or rendering.

Both linked render receipts use version 5. `linker.guarded_modules` counts guarded module occurrences across confirmed graphs, including repeated dependencies. Each nonempty `replay.graphs[].entry_guards` maps a local path to the original byte count, source and audited SHA-256 digests and a list of entries. Each entry records a half-open UTF-8 body range, expression and async flags, and ordered operation kinds and byte offsets. Static members use the property token. The gate checks nesting, ownership, parameter order and counts, source hashes, agreement across repeated dependencies and the two preflight HTML hashes in `replay.entry_html_sha256`. Rebuild from the trusted snapshots to authenticate these receipts.

Only successful immediate HTML observations establish a distinction. These checks cannot prove that instrumentation is invisible, that a function never runs, or that all jobs have settled. The renderer and resource assumptions above apply. This rule supplies no equivalence evidence about future imports, host APIs, promises, effects, browser events or hydration.

### Checking parameters before a body guard

A body guard runs **after** [FunctionDeclarationInstantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation). It cannot guard an operation inside its own parameter list. In [ordinary functions](https://tc39.es/ecma262/#sec-runtime-semantics-evaluatefunctionbody) and [expression arrows](https://tc39.es/ecma262/#sec-runtime-semantics-evaluateconcisebody) an abrupt binding completion escapes before the body runs. [Async functions](https://tc39.es/ecma262/#sec-runtime-semantics-evaluateasyncfunctionbody) and [async expression arrows](https://tc39.es/ecma262/#sec-runtime-semantics-evaluateasyncconcisebody) can reject their promise at that point.

For linked render observations the frontend checks each guarded owner's entire parameter list. Require identifier bindings, optionally followed by a final rest identifier. These are the allowed forms in emitted JavaScript.

- [IteratorBindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-iteratorbindinginitialization) consumes an internal [list iterator](https://tc39.es/ecma262/#sec-createlistiteratorRecord) over already evaluated argument values. An omitted argument or `undefined` selects a default. Null, false, zero and every other supplied value pass through without coercion.
- Permit null, boolean, number, BigInt and string [literal tokens](https://tc39.es/ecma262/#sec-literals-runtime-semantics-evaluation). The identifier `undefined`, unary expressions including negative numbers, templates, regular expressions and references to other parameters stay outside the rule.
- An [empty object](https://tc39.es/ecma262/#sec-object-initializer-runtime-semantics-evaluation) or [empty array](https://tc39.es/ecma262/#sec-array-initializer-runtime-semantics-evaluation) creates a fresh object on each use. No property definition or element expression runs. Reject even a single hole, property, computed name or spread. A rest identifier captures the remaining arguments in order on a fresh array via [ArrayCreate](https://tc39.es/ecma262/#sec-arraycreate) and [CreateDataPropertyOrThrow](https://tc39.es/ecma262/#sec-createdatapropertyorthrow). This step does not consume the caller's array iterator or invoke inherited setters.
- Destructuring can instead run property accessors, iterators or cleanup code. Reject patterns and all other initializers for the guarded owner. Preserve the exact parameter bytes, [function length](https://tc39.es/ecma262/#sec-static-semantics-expectedargumentcount), parameter environment and argument evaluation in every run. An initialized or rest parameter is **non-simple** under [IsSimpleParameterList](https://tc39.es/ecma262/#sec-static-semantics-issimpleparameterlist). The rule concerns work before body entry and never erases an initializer.

Each guarded body records `parameter_sites` in declaration order. A default records the UTF-8 byte offset of its expression and its syntactic kind. Rest uses the start of the ellipsis. Uninitialized identifiers add no site. `linker.parameter_sites` counts these sites across confirmed module occurrences. Recompute the plans from the trusted emissions to authenticate their contents.

[ParameterEntry.lean](../proofs/ParameterEntry.lean) proves by induction that for any finite argument list the restricted bindings reach the supplied body continuation with the expected positional values and optional suffix. Undefined has its own representation. An accepted fallback denotes a value for that invocation, including a fresh identity when needed. An unknown initializer or pattern can lead to an external step. The theorem abstracts from allocation, freshness, list iterator implementation, lexical scope, resources and host behavior. The application suite checks its pinned source and dependencies. The CLI does not run Lean during replay. The theorem supplies no positive JSX verdict.

### Finding component inputs from parameter bindings

The default Git comparison can also try `component_render_replay` on remaining linked JSX changes. It uses the same renderer, closure checks, resource limits and two frozen worlds as the linked search above. A change to a literal host tag or role is optional. The two passes share compiled providers and have separate scheduling budgets. The parameter search can schedule up to 20 batches of six pairs within 60 seconds. Both passes leave untried pairs unresolved.

[PropertyBindingInitialization](https://tc39.es/ecma262/#sec-destructuring-binding-patterns-runtime-semantics-propertybindinginitialization) and [KeyedBindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-keyedbindinginitialization) distinguish the property used for lookup from the binding it initializes. For `function Card({items: rows = [], label: {text}})`, the input names are `items` and `label`. The guest evaluates the bindings, defaults, nested reads and exceptions. Oxc supplies candidate names and UTF-8 byte ranges in each emitted module. Discovery never treats a TypeScript annotation as a caller contract.

- Consider directly exported, shared, synchronous function declarations with an uppercase ASCII initial, no generator or rest parameter and at most six formal parameters. Choose at most two, prioritizing changed declaration bytes and sorting ties by name. The JSX runtime marker and linked dependencies are eligibility filters.
- Collect static outer keys from the first object parameter on either side. Ignore dynamic keys and rest. Restrict keys to at most 64 ASCII identifier characters, excluding digit prefixes, `__` prefixes, the prototype-related names in `server::key`, `key` and `ref`. Skip a target above 48 distinct keys. These limits affect search coverage only.
- With no keys try an empty props object. Otherwise try three objects in order, assigning every key the string `"a"`, an empty array or an empty object. Each [JSON.parse](https://tc39.es/ecma262/#sec-json.parse) creates separate containers even for two fields with identical representations. Keys enter in sorted order. Excluding index names preserves that order through [OrdinaryOwnPropertyKeys](https://tc39.es/ecma262/#sec-ordinaryownpropertykeys) and [JSON.stringify](https://tc39.es/ecma262/#sec-json.stringify). The worker, Rust and the gate compare the SHA-256 of the compact UTF-8 props JSON.
- The host passes this configuration to the pinned production [React.createElement](https://react.dev/reference/react/createElement) and observes [renderToStaticMarkup](https://react.dev/reference/react-dom/server/renderToStaticMarkup). React determines the props ultimately received by the component. Keep the first successful distinction across both worlds. A throw, timeout or agreement on every sample earns no verification credit.

Inspect `replay.bindings`, `shape`, `props`, `props_sha256` and the two HTML strings together. The gate checks key sets, shapes, range containment, shared graph identities and digests. Recompute from both commits to validate that the recorded offsets actually locate those keys. A caller may never supply the selected object. No route, type-correct call, browser behavior or equivalence follows from this search.

### Prove the server-rendered JSON-LD body

```sh
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-scripts --emit-lean /tmp/scripts.lean --against "$base" --root apps/web
target/release/parity prove-scripts --check-lean /tmp/scripts.lean --against "$base" --root apps/web
```

Both commands reconstruct the snapshots, compile and check Lean. Supply a fresh artifact path for emission. Two directories may replace the Git arguments. Read the [proof report](../../parity-cli/script-proof.schema.json) at `binding.script_checks.analysis.matches`. Require the expected path, export, snapshots and assumptions before accepting an obligation. A successful exit covers exactly the listed projections. The independent `application_status` still blocks the web migration.

At the historical homepage, `JsonLd` changed from a raw HTML prop to a string child. The property sets differ and a consumer inspecting the descriptor can distinguish them. This check observes only the server-rendered content inside the script tag. Both computations must reach the same prop read and serialization outcome. Exclude normal non-string results, such as `JSON.stringify(undefined)`. A common thrown or divergent prefix stops before either rendering operation.

**Recognition.** Before normalization, check paired changed modules at the same path. Require one named JSX factory import from `react/jsx-runtime` and one synchronous named function export. Match the exported name and a single static destructured prop, allowing local aliases. Resolve the factory and value by Oxc binding and require a global JSON reference. The function must return a two-argument JSX call for a script with type `application/ld+json`. Require exactly one other prop, either `dangerouslySetInnerHTML` containing just `__html` or `children`, with opposite channels across the pair. Both expressions must be `JSON.stringify(value).replaceAll("<", "\\u003c")`. Check the decoded literals, ordinary calls, arity and data properties. Extra effects, shadowed JSON, spread, computed keys or a replacement that decodes to a literal less-than sign do not qualify.

**Semantics.** [ECMA-262 replaceAll](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L36527-L36580) takes the primitive string search path. The one-unit pattern matches every U+003C. The six-unit replacement contains no dollar substitutions. In React DOM 19.3.1, `pushScriptImpl` sends raw HTML through `pushInnerHTML` and runs `scriptRegex` over string children. Every match of `/(<\/|<)(s)(cript)/gi` must begin with U+003C. Assume standard, unmodified intrinsics and a renderer with these properties. A custom renderer or mutation during serialization can invalidate this contract.

[Script.lean](../proofs/Script.lean) models UTF-16 units by natural numbers. The induction proves elimination on every finite list, including unpaired surrogates. The second theorem quantifies over every child transformation preserving clean strings. Each generated theorem instantiates both channels, prop key bytes and replacement units. Lean checks the shared key and replacement against the model. The bridge from JavaScript and React to those functions, the parser, binding checks and renderer remain trusted. Transport encoding, streaming, hydration, layout, warnings, metadata and arbitrary JSX consumers remain outside the claim.

**Evidence.** The optional runtime `script_checks` section reports candidates with half-open byte ranges and emitted hashes. It never invokes Lean during ordinary emission. Text hints may miss sites. Scan up to 64 candidate pairs at 8,192 syntax units per module. A truncated scan or more than eight matches blocks proof generation. The artifact namespace binds both source and compiler output snapshots, tool profile, model, assumptions and sites. The 256 KiB script cap, 20-second Lean deadline and 2 GiB memory limit apply. Checking regenerates the entire script before invoking Lean and requires an empty axiom audit. Never evaluate a supplied proof directly. Lean checks the projected model. The underlying runtime comparison can independently execute emitted code in isolated QuickJS guests as described below.

### Prove lazy import callbacks

```sh
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-loaders --emit-lean /tmp/loaders.lean --against "$base" --root apps/web
target/release/parity prove-loaders --check-lean /tmp/loaders.lean --against "$base" --root apps/web
```

The [proof report](../../parity-cli/loader-proof.schema.json) covers only the callbacks in `binding.loader_checks.analysis.matches`. Match the intended paths, bindings, snapshot hashes and assumptions before consuming the result. Proof generation needs a fresh output file. Either command accepts two directory arguments in place of Git inputs. In ordinary `emission --runtime`, `loader_checks` records candidate sites before normalization without checking Lean or granting any coverage.

**Observation.** Compare one initialized loader invocation per side. Record the dynamic request, return of a promise, any common finite intervening events, the selected property read on fulfillment and the final resolution with a fresh single-property default record or rejection with the same reason. This includes pending prefixes and a throwing property read. Assume the same import settlement and corresponding live binding reads and effects. Even identical target bytes leave initialization and transitive dependencies open. In particular the language picker can load the same export from a changed module. This says nothing about React caching, invocation count, Suspense, rendering or the behavior of the component returned.

**Recognition.** Oxc resolves a named React `lazy` import and a top-level constant at the same path with the same binding name. Require ordinary function expressions for `function () { return request.then(function (m) { return {default: m.X} }) }` and `async function () { const m = await request; return {default: m.X} }` in either direction. The selected identifier must resolve to the fulfillment parameter or awaited constant. Require the same static export name, literal request, importing module and resolved target. Permit direct imports and calls of stable, synchronous, zero-parameter helpers whose sole statement returns the import. Imported helpers must be the only declaration in their module. No optional calls, dynamic specifiers, destructuring, additional properties, arbitrary promise producers or extra effects qualify.

**Correspondence.** [ImportCall](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L19938-L19980) returns an intrinsic promise. [Promise.prototype.then](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L51273-L51330) installs the projection and propagates rejection. [Await](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L52484-L52510) uses PromiseResolve and PerformPromiseThen. With a native same-realm promise and unmodified intrinsics, the async function resumes in the corresponding reaction job. The fresh record must have no inherited thenable or interfering accessor. Exclude hooks, timing, stack inspection, resource failure and rejection tracking. [Node and Bun controls](../../parity-cli/applications/loader_cases.py) expose the callback through a test adapter. A custom thenable distinguishes the two implementations even when both eventually produce the same value.

[Lazy.lean](../proofs/Lazy.lean) checks equality of traces across all common import outcomes, property lookups and finite interleavings in this model. Each theorem embeds both request triples and property keys as UTF-8 bytes. The ECMAScript correspondence, host resolution and extraction remain trusted. Source and emitted snapshots, site spans, hashes, tool profile and assumptions bind the namespace. Verification regenerates the exact artifact before invoking Lean and requires zero axioms. No candidate code is executed.

Discovery considers changed .js and .mjs pairs containing the literal hints `lazy`, `react` and `default:` on both sides. Unrecognized forms can be missed. Limits are 64 candidate pairs, 128 top-level statements and eight recognized sites per caller, 8,192 syntax units per parsed module and 32 paired obligations. A truncated caller scan blocks proof generation. The same limits of 256 KiB, 20 seconds and 2 GiB apply to proof checking.

### Reproduce the six acceptance checks

```sh
python3 -B crates/parity-cli/applications/web_gate.py --output /tmp/parity-web-evidence
```

Use a new output directory, a checkout containing Git tree `3b77030365913ef4873f7479dc36d30af97c66ff` (the `apps/web` tree at `c67459fc59bb23edbadb230d3e4129dc9e45e2db`), and Python with `jsonschema` and `referencing`. This benchmark creates temporary Git commits for the pinned 2,676 files. It restores the original worktree contents before each check and runs every compiled case through the [web PR gate](../../parity-cli/applications/README.md#gate-a-web-rewrite). It does not edit the checkout or evaluate application code. It changes one condition in `NowPlayingQueue` and runs both `changes` and `emission --runtime` with default contracts for every case. The compiled cases also require attribution to exactly seven podcast entries for all three edits. This checks dependency tracking only.

| Replacement for `queue.length === 0` | Expected in both modes | Required evidence                                                          |
| ------------------------------------ | ---------------------- | -------------------------------------------------------------------------- |
| `0 === queue.length`                 | `SOLVER_VERIFIED`      | Distinct emitted bytes, one verified edit, zero unresolved                 |
| `queue.length === 1`                 | `NOT_EQUIVALENT`       | A replayed zero length changes the empty-state decision from true to false |
| `globalThis.confirm()`               | `UNSUPPORTED`          | An unmodeled call blocks the edit                                          |

The script validates the source snapshot digest, schemas, exit codes, file coverage, matching solver queries and replay evidence. It saves six reports with their digests and fresh-process timings in `summary.json`. Its own success means all expected outcomes occurred, including the blocked cases. Never use this benchmark's exit code to approve a candidate. The CI application suite also puts all three edits into a single patch and checks that the unresolved edit blocks the aggregate while retaining the witness.

### How a compiled condition is checked

Oxc resolves a direct named `jsx` or `jsxs` import from `react/jsx-runtime`, including aliases. For JS and MJS the checker visits the final return of a synchronous named top-level function declaration. It descends through ordinary JSX props objects and `children` arrays. A ternary child's test can compare one static property read from a bound identifier with a supported literal. Strict equality and inequality accept null, booleans, strings and unsigned decimal u32 numbers. Relational comparisons accept those numbers only. No array, length or integer assumption applies to the property value.

The [existing JSX substitution rules](changes.md) require the same resolved property expression, byte-for-byte and structurally, evaluated once on each side. Only the test ranges can change within this substitution. Both arms, siblings, props and all other context must remain identical. Swapping a literal across a read adds no effects. Abrupt reads abort both sides. Order comparisons preserve conversion with numeric hint and use the existing order partition. A read can never switch between an order comparison and strict equality under this rule. Optional and computed reads, extra calls, unsupported props, dynamic evaluation and unresolved constructors provide no evidence here.

`selector_evidence` records emitted offsets, the preserved operand digest, binding spans, receiver and solver evidence. The observation is the branch decision for all normal read completions. Node replays a counterexample on a synthetic receiver and validated continuation. Trust the compiler profile, Oxc binding and range extraction, Rust lowering, finite abstraction and SMT solver. This is a solver result. There is no Lean proof of React behavior.

## JSX tags and explicit roles

The optional `host_changes` section locates differences between literal JSX calls inside modules unresolved at selector comparison. Records remain available even when static rendering subsequently distinguishes a pair. Use it to decide what to exercise in an integration test. For example, a canvas can keep its label but lose its explicit image role. A div with role group can become a fieldset with no explicit role and still match a group query.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > report.json
jq '.host_changes.files[]? | .runtime_path as $file | .sites[] | {file, export, path, hosts: [.hosts[] | {tag: .tag.value, role}]}' report.json
```

This comparison exits 2. The historical Web migration through `c67459fc` has 121 paired differences across 107 files. At 27 slots a canvas with an explicit image role becomes a canvas with no own role prop. These counts refer to syntactic positions, including conditional branches that might never run. They do not count regressions or distinct rendered elements.

### What is compared

The observation at a reached JSX call is the tag string and, where available, the explicit own `role` property of the config object. This is before React consumes the arguments. The result is always `INCONCLUSIVE` and has no effect on verification coverage or process status. Parity never evaluates application code in this analysis.

- `literal` gives a decoded string and the original byte range, including quotes. An empty role string still counts as present. Only tags of 1 to 128 UTF-8 bytes and role strings of at most 128 bytes are compared.
- `absent` means the inspected object literal has no own property named role.
- `unknown` covers dynamic roles and uncertain objects, including spreads, computed or duplicate keys, prototype setters, accessors and methods. If either role is unknown, only differing literal tags can produce an observation.

### Checking a site

1. Check both emitted module digests. Read `declarations` and `hosts` in original and candidate order. Each range is a zero-based half-open UTF-8 span. Start at the last direct return of each same-named, stable, synchronous exported function declaration.
2. Follow `path` in order. An empty path selects the returned expression itself. Ignore parentheses. `children` follows a JSX children prop and `index` selects a zero-based array slot in equal-length dense arrays without spreads. `prop` follows a same-named prop of a paired imported component, excluding key and ref. A portal step follows the first argument of a named React DOM createPortal import.
3. `consequent` and `alternate` select conditional arms with matching test text. `right` selects the right operand of matching logical operators with identical left operand text. `map_return` selects the last direct return of same-named ordinary function expressions passed as the sole argument to a direct .map call with the same receiver text. Matching text does not guarantee the same value, invocation or array behavior.
4. Oxc resolves the JSX helpers to named jsx or jsxs imports from react/jsx-runtime. The walk descends only through matching literal host tags or matching named import requests and exports with inspectable props. It stops at a changed tag. The final `call`, `tag` and any literal role give locations in the corresponding module. The path identifies argument positions. Siblings can move and keys, bindings, parent behavior and data can change.

The scan considers unsupported selector pairs containing the literal React JSX runtime module name in each output. It schedules at most 512 files within ten seconds, records at most 256 sites and reports truncation. Each module has the existing 8,192-unit syntax budget. A path longer than 32 steps or more than 16 differences in a module pair discards that pair. `skipped` lists analysis errors and over-budget pairs. Missing sites and empty reports convey no guarantee. Other props, events, implicit roles, accessible names, portals' destinations, reconciliation, visibility and DOM behavior require separate checks.

The [application fixture](../../parity-cli/applications/host_cases.py) independently compiles trusted TSX, renders it through React DOM and uses Testing Library queries in jsdom for both branches. An explicit role change can preserve an implicit role. The fixture is a test under the installed versions, with no browser or assistive technology claim.

### Role queries on changed hosts

`emission --runtime` also reports `role_checks` when it finds changed JSX host arguments. This answers a narrower question than accessibility equivalence. If both HTML elements exist below the query container, would each element belong to the result of the same [Testing Library role query](https://testing-library.com/docs/queries/byrole/)? The observation is membership of that element for each supported role. It ignores other nodes and does not count matches.

```js
queryAllByRole(container, role, { hidden: true }).includes(element);
```

```sh
target/release/parity emission --runtime --against 7a3cf79aa --root apps/web > report.json
jq '. as $r | .role_checks.pairs[]? | select(.check.relation == "different") | $r.host_changes.files[.file] as $f | [$f.runtime_path, $f.sites[.site].export, .return_pair, [.check.sides[].possible]]' report.json
target/release/parity verify-proof crates/parity-core/proofs/RoleQueries.lean
```

The web comparison exits 2. `file` and `site` index `host_changes.files[file].sites[site]`. A non-null `return_pair` indexes `host_returns.pairs` and supplies separate evidence about the returned descriptor under the initial-render contract. It does not establish mounting. Each supported side lists its role alternatives in `possible`. A single null means no mapped role. The checker compares the Cartesian product, treating the two sides independently.

| `check.relation` | Meaning under the role contract                             | Example                                                  |
| ---------------- | ----------------------------------------------------------- | -------------------------------------------------------- |
| `same`           | Every assignment agrees on every query                      | `<div role="group">` and `<fieldset>`                    |
| `different`      | Every assignment has at least one distinguishing role query | `<canvas role="img">` and `<canvas>`                     |
| `undetermined`   | The alternatives permit both agreement and disagreement     | `<div role="region">` and `<section aria-label={label}>` |
| `unsupported`    | The first unsupported side and reason are recorded          | SVG, spread props or multiple role tokens                |

The quantifier order matters. With dynamic `alt`, an `img` can have role `img` or `presentation`. A `picture` has neither in this model. Some role always distinguishes them even though the distinguishing query depends on the image's attributes. A nested image in the picture may still match.

#### Mapping and trust

The target is [DOM Testing Library 10.4.2](https://github.com/testing-library/dom-testing-library/blob/v10.4.2/src/queries/role.ts) with its resolved `aria-query` 5.3.0 mapping. Assume standard HTML attribute and selector behavior, literal and absent attributes preserved, no overrides, and ordinary query defaults except `hidden: true`. No name, description, value, state or role fallback filters are applied. This deliberately includes hidden elements. Names, visibility, focus, keyboard behavior, descendants, CSS, routing and assistive technology output are outside the observation.

- One recognized lowercase role token overrides implicit matching. Dynamic roles, case aliases for relevant keys, custom `is` attributes and ambiguous objects cannot establish a mapping. See the [finite vocabulary](../src/frontend/hosts/roles.rs).
- With no explicit role, `div` and `span` map to `generic`, `fieldset` to `group`, `output` to `status`, `progress` to `progressbar`, `tr` to `row` and a literal range input to `slider`. Button, dialog, figure and meter use their tag names. Canvas, label, picture and search have no mapping in this library version.
- A section matches `region` if either `aria-label` or `aria-labelledby` is nonempty, otherwise `generic`. This tests attribute presence and nonemptiness, without computing a name or resolving references. An image with empty `alt` maps to `presentation`. Missing or nonempty `alt` maps to `img`. Dynamic values cover absence and both string categories. Present attribute expressions carry half-open UTF-8 byte ranges in the emitted caller.
- [RoleQueries.lean](../proofs/RoleQueries.lean) proves the classifier on abstract role IDs and independent binary choices, duplicating singleton alternatives. It proves that equality of the selected optional role is equivalent to agreement on all role queries. The proof leaves JSX extraction, the HTML mapping, selector behavior and the Rust implementation trusted. Emission records the pinned digest without executing Lean. The application suite checks the mapping against the actual query library with and without hidden attributes.

Against `7a3cf79aa` at web tree `3b770303`, 84 of 121 changed slots differ under this model, 26 agree, five depend on runtime attributes and six are unsupported. Ten differing slots have initial-render evidence. `role_checks` stays `INCONCLUSIVE` and never changes a module verdict or coverage.

### Counting role matches in a subtree

`subtree_checks` accompanies `role_checks`. A wrapper can replace an image at the selected slot while retaining it as a descendant. Compare the **number of matches per role** across the root and all its descendants, below separate query containers. Two images count twice. A move or reordering that preserves counts is invisible to this observation. The report says nothing about the returned node identities, individual names, values, focus, visibility or other page content.

```sh
jq '. as $r | .subtree_checks.pairs[]? | select(.check.relation) | $r.role_checks.pairs[.role_pair] as $p | $r.host_changes.files[$p.file] as $f | [$f.runtime_path, $f.sites[$p.site].export, $p.check.relation, .check.relation, .check.counts]' report.json
target/release/parity verify-proof crates/parity-core/proofs/SubtreeQueries.lean
```

The `role_pair` index links to the element observation and its existing host, source and optional initial-return evidence. Only changed tag or explicit role slots previously paired by that pass are candidates. Equal roots with arbitrary edits deeper in a tree do not trigger a general subtree scan. Consult `host_changes.skipped` and `truncated` for upstream limits.

#### Extraction and assumptions

Each side lists literal HTML hosts in preorder with emitted call ranges and their individual role mappings. The projection follows the resolved JSX runtime constructors, static arrays and the `children` field only. It requires successful evaluation, both trees mounted once as listed and no extra elements or effects on the observation. String, number, boolean and null literals contribute no matches. A direct identifier or property read used as a child is **assumed** to supply primitive text or no element. Each such restriction is recorded under `text_inputs` as a half-open UTF-8 range. A prop carrying another JSX element is outside that domain.

Unknown components, control flow in children, raw HTML, spreads, unrecognized mappings and ambiguous configurations block the whole pair. An `unsupported` object points to the failing side and subtree range, or to the host exceeding the switch budget. Per side, the walker accepts at most 32 hosts, 128 visited child expressions including the root, and depth 16. It never counts a partial tree.

#### Joint choices and witnesses

For ambiguous roles, each switch selects alternative zero or one on the listed `[side, node]` pairs. Null `prop` denotes a fresh independent choice. A named switch requires the direct initial invocation contract below. Both sides receive the same data record. The checker follows stable parameter bindings through destructuring aliases, and shares an image choice only for a direct read of the same prop with string or nullish value and identical conversion. An empty string selects `presentation`, a missing or nonempty string selects `img`. Record-valued props, unrecognized reads and missing initial-return evidence cannot justify sharing. Independent choices may overapproximate the jointly reachable cases.

Parity enumerates up to eight switches per pair. Bit zero controls the first switch. Each role's `ranges` gives inclusive minimum and maximum counts per side, omitting roles that never match. Classification compares actual joint counts under **each assignment**. Equal ranges alone would miss independent changes. `same` means every assignment agrees, `different` means every assignment differs and `undetermined` means both occur. The overall relation applies to the full count vector. Two different roles can witness disagreement on different assignments. `witnesses` gives the first agreeing and differing abstract masks or null when absent. These are model assignments without an application reachability claim.

[SubtreeQueries.lean](../proofs/SubtreeQueries.lean) proves that counting selected role IDs yields the lengths of the matching lists. It checks uniform agreement and disagreement across arbitrary finite sequences of paired samples and queries. The trusted boundary includes extraction, mapping, shared prop identity, enumeration completeness and the Rust implementation. Emission records the rule digest. Proof verification is a separate command.

At web tree `3b770303` against `7a3cf79aa`, 60 of 121 paired slots support this projection. Nine preserve all counts, 45 differ, six depend on the choices and 61 are unsupported. `BlobImage` preserves image and presentation counts for each shared `alt`. `LiveAudioMonitor` retains one meter but gains a generic container. Matching counts leave the separate meter value and effect checks intact. The subtree report stays `INCONCLUSIVE` and adds no credit to the application verdict.

### Repeated children from Array.prototype.map

`list_checks` continues an earlier `subtree_checks` walk when the first blocker is a direct `.map(...)` child call. The original unsupported subtree observation remains available. Follow `subtree_pair` to its `role_pair` for the export, path and emitted hashes. A missing list entry gives no evidence, including when an earlier opaque child or budget prevented the walker from reaching a map.

```sh
jq '. as $r | .list_checks.pairs[]? | $r.subtree_checks.pairs[.subtree_pair] as $s | $r.role_checks.pairs[$s.role_pair] as $p | $r.host_changes.files[$p.file] as $f | [$f.runtime_path, $f.sites[$p.site].export, .check]' report.json
target/release/parity verify-proof crates/parity-core/proofs/ListQueries.lean
```

#### What the counts mean

For each role, side `i` has `fixed[i] + nᵢ * per_visit[i]` matches. The fixed part includes the selected host and all recognized siblings outside the map. The item part describes a single callback return. Both list their host and text evidence independently. Each mapping records emitted byte ranges for the call, receiver, callback and returned expression.

Here `nᵢ` is the number of completed visits on that side. Under [standard array map semantics](https://tc39.es/ecma262/#sec-array.prototype.map), an absent index skips the callback unless it is inherited. The model requires ordinary arrays, standard species and methods, stable data properties, no inherited indices and no interference. Two arrays of length three can have different visit counts. For instance, `[1,,3]` gives two visits and `[1,2,3]` gives three.

`equal_at` answers a **conditional** question. If both counts are the same natural number `n`, at which values of `n` do the observed counts agree? The field appears for the entire role vector and for each role that can contribute a match.

| Value             | Meaning                                       |
| ----------------- | --------------------------------------------- |
| `"all"`           | Counts agree for every shared visit count     |
| `{"finite": []}`  | Counts disagree for every shared visit count  |
| `{"finite": [2]}` | Counts agree only for two visits on each side |

Equal visit counts are never inferred from receiver spelling, TypeScript types or array lengths. The checker does not establish which values of `n` are reachable. Use the two separate formulas when the visit counts differ. No conclusions about order, identity, content, handlers, initialization, failure or effects follow from these results.

#### Extraction limits and trust

Both sides must contain one non-optional map with a single inline synchronous callback. Accept expression arrows or a final return preceded by at most 16 `const` declarations. The callback must complete normally on every visit. The returned markup must have fixed structure and constant role choices. All recorded text inputs, including supported template strings and choices between simple reads, must contribute no elements on every visit. Calls in initializers and other props are outside the observation. Assume successful mounting and the same role query and subtree contracts as above. The pass excludes additional mapped child groups, opaque component children, early exits, arbitrary calls as children and ambiguous roles. A failed extraction reports the first failing side and range. Each fixed and item part allows 32 hosts, depth 16 and 128 expressions.

[ListQueries.lean](../proofs/ListQueries.lean) checks the reduction from repeatedly adding one item's matches to the linear formula. If the rates differ, a crossing at `n` implies that one fixed count is at least `n`. With at most 32 fixed hosts, every possible crossing lies in 0 through 32. Equal rates imply either identical totals or a permanent difference. Thus the finite search plus the identical-coefficient check is exact over all natural visit counts for every finite list of queries. The theorem leaves extraction, role mapping, host budgets, array assumptions and Rust enumeration trusted. Emission records the proof digest and `verify-proof` checks the pinned bytes separately.

At web tree `3b770303` against `7a3cf79aa`, 27 list checks give nine matches for all shared counts, six disagreements for all shared counts and twelve unsupported pairs. `GradientStopBar` keeps one slider per visit. `AnchorPicker` replaces radios with buttons and removes a radio group. `StrengthMeter` keeps one meter but gains a generic container. The report remains `INCONCLUSIVE` and leaves application coverage unchanged.

### Counting independent map visits

`visit_checks` links each supported list formula to its receivers through `list_pair`. The two sides can have different numbers of present indices. A null `observation` means the checker could not derive both counts. It never substitutes a shared count for missing evidence.

```sh
jq '. as $r | .visit_checks.pairs[]? | $r.list_checks.pairs[.list_pair] as $l | $r.subtree_checks.pairs[$l.subtree_pair] as $s | $r.role_checks.pairs[$s.role_pair] as $p | $r.host_changes.files[$p.file] as $f | [$f.runtime_path, $f.sites[$p.site].export, .check.observation]' report.json
target/release/parity verify-proof crates/parity-core/proofs/ListVisits.lean
```

An inline array or a private top-level `const` array can supply `length - holes.length` visits. Elisions are holes. Explicit `undefined` is present. Array literals may contain up to 256 slots and no spreads. For a private binding, Oxc must resolve every reference to a direct, non-optional `.map` invocation, at most 16 uses. The binding cannot be exported or aliased. Each eligible call takes a single synchronous inline function or arrow with at most two simple parameters. A rest parameter, default, destructuring, third parameter or `arguments` reference could expose the receiver and blocks the count. Recorded ranges refer to emitted bytes.

The list and subtree contracts still apply. Require completed strict module initialization and standard array dispatch, species and prototype chains throughout each receiver's lifetime, with no inherited indices, reflection or interference. Each callback must complete normally. For each role, `matches[i]` substitutes that side's visits into the list formula. `equal` compares the resulting role counts under those assumptions. It says nothing about reachability, event handlers, ordering, accessible names or general application behavior.

For an imported binding the checker can link a direct relative import to an exported array initializer. It checks the caller digest, resolves against the corresponding emitted tree and records the provider's path, SHA-256 and initializer. Providers have a 64 KiB and 8,192 syntax-unit budget. Other consumers can mutate exported arrays. Even matching initializers supply no runtime count.

[ListVisits.lean](../proofs/ListVisits.lean) proves the arithmetic reduction for independent finite presence sequences by comparing the counts obtained from visiting present slots with the counts obtained by subtracting holes. The pinned proof is checked separately. Extraction, private use analysis, module resolution, the mapping to JSX queries and Rust evaluation remain trusted.

At web tree `3b770303` against `7a3cf79aa`, five of fifteen pairs have private arrays, six have imported initializers and four remain unresolved. Under the contracts, three of the five agree. `EpisodeListSkeleton` loses one status match and gains one generic match. `StrengthMeter` retains its meter and gains one generic match. This diagnostic stays `INCONCLUSIVE` and changes no file verdict.

### Direct invocation with mapped children

`emission --runtime` also looks for a difference in the **returned host roles** of two exported functions. `mapped_returns` records a concrete input and a role with different counts. This requires evidence that direct invocation reaches the mapped children and returns the root. An entry in `visit_checks` alone cannot establish this.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > /tmp/web.json
jq '. as $r | .mapped_returns.pairs[] | [$r.host_changes.files[.file].runtime_path, .witness]' /tmp/web.json
```

At web tree `3b770303`, `EpisodeListSkeleton` returns one `status` host before the edit and zero after it for `{"label":"sample"}`. In both versions the private array has keys 0 through 3. Each item produces five generic hosts. Removing the root's `role="status"` leaves a generic root with `aria-live="polite"` and `aria-atomic="true"`. An application can distinguish the returned descriptors. This result leaves assistive technology behavior, actual mounting and the path from a page to the component open. The overall application comparison remains `UNSUPPORTED`.

#### Checked subset and invocation contract

- Start with a paired changed root host and a supported list projection. Both functions are direct synchronous named exports with a single return. Supply an ordinary null-prototype object with own string data fields for the union of the two flat destructuring patterns. Zero parameters are also supported. Reject rest, defaults, computed property names, nested destructuring and unmodeled reads.
- The root's only child expression is one ordinary `map` call. The receiver must be a private module-scope constant with exactly one reference, the selected call. Require 1–32 distinct unsigned 32-bit decimal literals. Holes, spread, exported arrays, imported receivers and additional uses block this rule. See the [map algorithm](https://tc39.es/ecma262/#sec-array.prototype.map). Every index is present, so standard dispatch invokes the callback once per key in order.
- The callback is a synchronous function expression with one simple parameter and one return. Its root key must read exactly that binding. Permit only `div`, `span` and `button` constructors with static children, literal role, class and supported ARIA strings or a direct prop read for `aria-label`. The item subtree has at most 32 host calls and the expanded list at most 128 hosts. Calls with arbitrary work, property reads, delayed evaluation or dynamic roles are ineligible.
- Assume successful module initialization with stable bindings, standard `Array.prototype.map`, array species and prototype chains throughout the receiver lifetime, no interference, sufficient resources and inert total JSX constructors preserving the modeled host fields. Under these conditions the checked parameter reads, key reads and constructors complete normally. A DOM interpretation additionally requires each descriptor to mount once in the HTML namespace with matching attributes and structure under the recorded Testing Library contract.

#### Replaying the evidence

The `file` and `site` indices address `host_changes`. `visit_pair` addresses `visit_checks.pairs` in the runtime report. Each `witness` records the common props, query, matches and both sides of the role projection. Byte spans in each side locate the return statement, private initializer, map call and callback in the raw emission. To replay the projection, prepend `root_role` to one copy of `item_roles` per key, then count occurrences of `query`. The CLI never evaluates application modules.

[MappedReturns.lean](../proofs/MappedReturns.lean) models this restricted invocation using keyed child lists. `prove-hosts` binds the full `mapped_returns` section to the checked snapshots and regenerates each `mappedN` theorem in pair order. Lean evaluates the extracted lists and checks both counts and their inequality without external axioms. The proof trusts Oxc resolution, the Rust restrictions establishing normal completion, the mapping from tag and attributes to roles, and the translation to this projection. Lean does not verify React, the source lowering or the browser. Use `proof_artifact.mapped_theorems` for this count. `proof_artifact.theorems` counts the separate conditional host batches. Runtime emission does not run Lean.

### Which changes survive the initial render?

`emission --runtime` also checks whether a changed host occurs in the tree of descriptors returned by **directly invoking the paired exports**. For example, an image preview may allocate a canvas ref and register a drawing effect before returning a wrapper with a canvas child. Under the initial render model, the drawing callback has not run yet. A throw in the drawing callback does not prevent this return. A throw while evaluating the dependency list or a later sibling could prevent it.

```sh
jq '. as $r | .host_returns.pairs[]? | . as $p | $r.host_changes.files[$p.file] as $f | {module: $f.runtime_path, site: $f.sites[$p.site], renders: $p.renders}' report.json
```

`host_returns` is optional. It uses `parity.host-returns.v1`. The zero-based `file` and `site` indices refer to `host_changes.files[file].sites[site]` in this report. The two `renders` follow original and candidate order. Each records hook calls in order, the setup function span for effects, the return statement and the JSX constructor calls in evaluation order. Spans are half-open UTF-8 byte ranges in the identified emitted module. A missing entry gives no evidence either way. Limits of the host scan still apply.

#### Contract

For every listed pair and every input in its domain, both invocations return normally and the tag or explicit own role differs at the indicated path. The nested `NOT_EQUIVALENT` applies only to that observation. The application status and coverage do not change. Nothing here establishes that a route invokes these functions, that another component consumes its children, or that a DOM or accessibility difference follows.

- Invoke each export on the same ordinary data record with null prototype and no getters, setters or proxies. For each name in the **union** of both `record_props` lists, the corresponding own value must also be such a record. This restriction is inferred from reads such as `dimensions.width`, including aliases. Other values may be arbitrary. A concrete witness is `Object.create(null)` with an empty null-prototype record assigned to every required name. No TypeScript annotation establishes this domain.
- Assume initialized stable module bindings, sufficient resources, a fresh hook dispatcher and total inert JSX factories. `useRef(null)` returns a fresh ref. `useEffect` registers its setup without running user code. `jsx` and `jsxs` retain the supplied tag and own fields including children. Imported component types are opaque. These assumptions exclude default prop merging, development checks, ref callbacks, rendering children and commit work.
- Only synchronous named exports with no parameters or one flat object binding qualify. Rest, defaults and computed bindings are excluded. Before the final return only constant ref declarations and direct effect registrations with ordinary function expressions and explicit dependency arrays are allowed. Imports are resolved lexically. The pass checks at most 32 bindings, 16 hooks and 256 value expressions with depth at most 32 per side.

#### Why the result follows

The checker tracks initialized bindings in statement order. Destructuring and one-level static member reads are total on the specified records. Missing leaves produce undefined. A missing intermediate record is outside the domain. Dependency expressions must complete before registration. Creating a function value does not evaluate its body. Allowed data expressions consist of literals, initialized reads, dormant functions and dense arrays, plus plain object data and JSX constructors in the return expression. No spread, accessors, computed keys, coercions, arbitrary calls or branches are accepted. Configs with key, __self or __source and calls with a third argument are excluded.

By induction on these expressions, every accepted subexpression completes and each constructor is evaluated once. The checker inspects all siblings and preserves source order, including nested calls before their enclosing call. It then requires each changed site to appear in the corresponding constructor list. The remaining paths consist of child fields, ordinary props and array indices. Distinct static keys and inert factories preserve these paths into the returned tree. This is a structural argument trusted through TypeScript emission, Oxc binding resolution and the Rust checks. The separate Lean certificate below covers projected arguments only. It does not certify this initial render argument.

The [React regression test](../../parity-cli/applications/host_cases.py) uses the server renderer to exercise real hook calls with a throwing setup, a missing intermediate record and an exception in a later sibling. It executes only a fixed test fixture. The verifier never executes the submitted components.

### Detecting stale meter and progress values

An effect can keep updating the same DOM attribute after a rewrite moves the control elsewhere. For example, the original parent has `role="meter"` and a child bar with a ref. The replacement uses a plain wrapper with two children, a native `meter` and the same bar. A write to `bar.parentElement` now reaches the wrapper. If both readings start at zero and a write supplies 100, the original meter reads 100 and the native meter still reads zero.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > runtime.json
jq '. as $r | .range_writes.pairs[]? | . as $w | $r.host_returns.pairs[$w.return_pair] as $p | $r.host_changes.files[$p.file] as $f | {module: $f.runtime_path, component: $f.sites[$p.site].export, transition: $w.transition}' runtime.json
target/release/parity verify-proof crates/parity-core/proofs/RangeWrite.lean
```

`range_writes` is an optional `INCONCLUSIVE` diagnostic. A zero-based `return_pair` links to `host_returns.pairs`. Both sites record half-open UTF-8 byte spans in the emitted files for the control and the host carrying the ref. The effect records the ref allocation, setup function, captured `ref.current`, optional frame registration, write call and value argument. The parent is identified by the linked host change. `owner` selects the location read on each side. Array order is original then candidate.

#### What qualifies

- Both sides must already pass the initial render checks. The path goes through children of ordinary div or span hosts and array positions. One layout has an explicit `meter` or `progressbar` role on the parent and a single bar. The other has a wrapper without an explicit role, a direct native `meter` or `progress` and the bar, in either order. The direction may be reversed. The checker requires matching initial values, minimum zero and the same positive maximum. Initial values and bounds must be numeric literals representable as unsigned 16-bit integers.
- The ref must have precisely two resolved uses, the attachment and a direct constant capture in an effect. The analyzer resolves the receiver of `setAttribute` through that binding. The setup text and relative capture and write positions must match. The supported write is a direct statement in the setup or in a named function passed to an unshadowed `requestAnimationFrame` in the setup. The receiver uses `parentElement` and the first argument is the literal `aria-valuenow`. This analysis can identify an unreachable statement.
- Assume the indicated hosts mount in this topology. At the selected operation the captured node and parent must still be attached as shown. Assume the same decimal value is supplied to ordinary `setAttribute` on both sides, with no other writes or remounts. Parity substitutes zero and the common maximum. It does **not** evaluate the actual value expression, establish scheduling or infer that either input occurs in the app. These are test inputs for the transition model. Neither probe is a source counterexample.

#### Mathematical claim and tests

The [Lean model](../proofs/RangeWrite.lean) has two independent natural-number locations. `traceCorrect` proves a predictor that tracks only the observed value agrees with the full state machine after every write, for any finite sequence and fixed locations. `agreement` proves that reading different locations after writes to the parent gives identical traces exactly when every write equals the initial child value. The separate `verify-proof` command compares the supplied bytes with the embedded theorem and requires empty axiom reports for both results. Its `PROVEN_EQUIVALENT` verdict applies to the abstract predictor and the state machine. Ordinary runtime comparison never runs Lean for this rule.

The connection to emitted code trusts Oxc, the Rust extraction and the model assumptions. Browser behavior, accessible names, other effects, actual argument evaluation and the application remain outside this theorem. The [React test](../../parity-cli/applications/range_cases.py) mounts a fixed pair, advances queued frames, reads the meter by role and compares the observed values with the probes. This is conformance evidence under jsdom. The verifier never executes candidate code.

#### Replaying scheduled range writes

`emission --runtime` can also produce `frame_replays` with status `TESTED_ONLY`. Each `range_pair` indexes `range_writes.pairs`. Follow `return_pair`, then `file` and `site`, to recover both emitted file hashes and the component export. `callbacks` gives the two function spans. Each case records its input and a trace per side, original first. A frame reports the computed integer `write`, range reading `observed`, sample buffer length if present and span of the next registration if any. All spans are half-open UTF-8 byte offsets. A complete replay can show matching readings. It never upgrades the file or application verdict.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > /tmp/parity-web.json
jq '.frame_replays.pairs[].replay.cases[] | {input, readings: [.sides[].frames | map(.observed)]}' /tmp/parity-web.json
```

The Web migration ending at `c67459fc59bb23edbadb230d3e4129dc9e45e2db` exits with code 2 (`UNSUPPORTED`). For `LiveAudioMonitor`, the interpreter computes parent writes of 0, 100 and 92 on both sides. The original role is on the parent and follows those values. The replacement native meter reads 0 throughout. A separate run of the reviewed components under React DOM and jsdom reproduced these observations with mocked audio and canvas. CSS, actual audio, scheduling in a browser, screen reader output and reachability from a route remain open.

**Execution model.** Start with the initial render contract and mount the indicated descriptors with stable refs and parent edges. Run one effect setup to completion, then consume one pending animation callback per frame. Frame IDs start at one. Retain setup locals between frames and allocate fresh callback and block locals. The first registration and each write must reach the recorded site. The interpreter executes the remaining statements too. It refuses duplicate pending callbacks or writes. A returned cleanup function stays inert. No other work, errors, teardown or remounts occur.

- Other than required record inputs (empty null-prototype records), the exports may share one destructured prop. With no such prop, try one frame. With a scalar prop, try zero and the common maximum with fresh setups. These inputs are independent of TypeScript annotations.
- A directly attached canvas ref selects an opaque stream trial with three frames of constant samples 0, 1 and 0. The model has one successful audio context, source, analyser and Float32 buffer. The connected analyser fills it once per frame. Buffer sizes are powers of two from 32 through 2,048. Canvas dimensions start at 300 by 150, client dimensions are zero and pixel ratio is one. Drawing and style changes cannot influence the reading.
- The Rust interpreter reads resolved Oxc nodes with no source execution in a JavaScript host. It handles selected `const` and `let` declarations, assignments, guards, short-circuiting, arithmetic, direct `for ... of` over buffer entries, and a closed list of calls and properties. Numbers must stay finite. `Math.log10` is accepted only at 1. `Math.round` requires a nonnegative input. Decimal conversions require unsigned 16-bit integers. Writes must stay inside the control bounds. Assume standard globals and prototypes.
- A module pair shares one million statement and expression steps across all attempts, with depth 48 and at most 64 live bindings per execution. The replay is omitted if any required case on either side exceeds a bound, fails to reach a write, or encounters unsupported behavior. Static evidence remains available. Absence gives no assurance of agreement.

The Lean transition theorem above applies to abstract writes. Neither that theorem nor the separate JSX certificate validates extraction, callback execution or the host model.

#### From a button to an audio replay

`frame_paths` searches both emitted snapshots for callers of audio components in `frame_replays`. It runs automatically, including for unchanged callers. Use `frame_pair` as a zero-based index into `frame_replays.pairs`. Each analysis lists the number of parent candidates examined and skipped, a truncation flag and any supported paths. Every result is `INCONCLUSIVE`. No path is required to exist. Neither an empty search nor a matching projection earns verification credit.

Each path identifies an unchanged parent, a button wrapper and a custom hook by emitted path, SHA-256, named export and function declaration. Positions in `view` and `handler` refer to the parent. Positions in `button` and `hook` refer to their respective modules. Spans are half-open UTF-8 byte offsets. The child is identified by the linked replay. Parity checks both child digests, resolves named relative imports in each snapshot and requires the other three emitted files to be byte-identical in both. That check covers only those files, excluding transitive dependency behavior.

- The button must forward a destructured `onClick` binding to one literal button in the returned JSX children. The parent supplies an inline function that invokes a local async declaration. Parity records the unshadowed `navigator.mediaDevices.getUserMedia` request and early exit tests on the selected path. The fulfilled binding can be retained in a ref. It must supply both the stream setter and the adjacent hook method call.
- The hook returns a literal object exposing the method and a string-valued state cell. The method must end with a direct setter call changing the initial string. The parent computes the active flag by comparing that field with its initial literal using `!==`. It offers the trigger in the inactive branch and selects the child on `active && stream`. The same stream must be passed through the replay's prop.
- `projections` evaluates both conditionals for all four combinations of the two state values and stream presence. For `VoiceRecorder`, the button descriptor appears in the idle cases. The meter descriptor appears only with a stream and the recording state. React can batch updates. These four rows do not imply four commits.
- This is conditional data flow. Assume an enabled button, a delivered handler, false early exit tests, a successful request, reached setters and the indicated committed values. The analysis leaves errors, rejection, unmount, concurrent changes, unrelated statements, provider initialization, route activation and browser scheduling open. In particular a recorded guard can prevent execution. The React DOM test separately checks denial and retry using simulated media devices.
- The search considers audio trials among the first eight replay pairs, up to 32 potential parents and eight linked paths per pair. The text prefilter requires the child export spelling and `getUserMedia`. Each module has the existing 64 KiB and 8,192 syntax unit bounds. The extractor records at most eight early exit conditions and declines ambiguous matches.

```sh
jq '.frame_paths.pairs[].analysis.paths[] | {component:.parent.export, guards:.handler.early_exits, projections}' /tmp/parity-web.json
```

### Controlled choices over arbitrary click sequences

`emission --runtime` looks for paired controls with an array of options, a current value and a change handler. It also searches for callers that supply those props directly from a string-valued React state cell. This check runs before normalization. It can find an unchanged caller of a changed control and a changed caller of an unchanged control. Pairing requires matching emitted paths and named exports. `choice_checks` is optional and always `INCONCLUSIVE` at the source level. No model result changes a file verdict.

For the historical Web comparison above, save a comparison and check it independently. Use a fresh output path for the Lean script. The application command exits 2 because it still has unresolved changes.

```sh
jq -e '.choice_checks.analysis.pairs[] | select(.caller.export == "Recorder") | .comparison' /tmp/parity-web.json > /tmp/recorder.json
target/release/parity verify-proof /tmp/recorder.json --choice --emit-lean /tmp/recorder.lean
lean /tmp/recorder.lean
```

**Projection.** An input is a zero-based position in the ordered options list. The observations are the ordered `aria-pressed` booleans at the start and after every input, plus the optional value sent to `onChange` at each input. The checker assumes successful delivery to the corresponding enabled button, stable data and standard mapping, stable imports and hooks, reached expressions, and one committed update per notification before the next input. No competition, mutation, failure, reentry or remount occurs. It excludes labels, keys, focus, animation, layout, CSS, DOM, other JSX props, child effects and all other behavior.

**Extraction.** Each pair records the SHA-256 of both raw emitted control modules and both callers. Sites use half-open UTF-8 byte ranges within the corresponding files. The two sides are original then candidate. Named relative imports must resolve without ambiguity. The control maps its `options` to literal buttons. The supported callback compares `option.value` with `value` using strict equality or inequality. The selected flag or its negation feeds the pressed prop. The click function sends the option value or current value, unconditionally or guarded by the flag or its negation. Callers must give the matching state setter, a literal initial member, and 2 through 16 unique string values of at most 128 UTF-8 bytes each. These come from literal records or a literal string array mapped to records with the same value. A referenced module array must be a single-use constant. Direct conditional panels selected by strict equality are reported separately as import hints. Panel names, existence and behavior are outside the equivalence relation.

**Model.** `comparison.labels` is the sorted union of both option value sets. IDs in the two machines index that one table. These IDs represent strings, independent of visible button text. Each machine lists its IDs in option order. A slot is pressed if equality with the current ID agrees with `pressed_eq`. `notify_eq` and `notify_other` say when to send a notification. `use_current` selects the current ID as payload in place of the clicked ID. The next state equals the payload when present and stays unchanged otherwise. Machines must have equal arity. The search explores reachable state pairs breadth-first, starting with the two initial IDs and checking positions in increasing order.

- `distinguished` contains a shortest `clicks` sequence, the two final pressed vectors and the last two notifications. An empty sequence means the initial observations differ. A null notice indicates no notification. This is a model witness under the stated assumptions.
- `closed` contains a sorted relation of reached state pairs. The [Lean rule](../proofs/Choices.lean) checks that the relation includes the initial pair, pressed vectors agree, and every valid position gives equal notifications and related successor states. Induction then covers **all finite input sequences**, with no length bound. Ordinary emission reports the relation and rule digest without invoking Lean.

**Trust boundary.** `verify-proof comparison.json --choice` accepts a closed comparison of at most 64 KiB. The renderer inserts numeric IDs, booleans, state pairs and a hexadecimal digest into a fixed script. No option text or submitted tactics enter the proof. Lean reduces the concrete closure check and applies the general rule. Both the rule and instance must report zero axioms. `PROVEN_EQUIVALENT` applies only to those two abstract machines. The certificate and script hashes identify the checked bytes. This command does not establish authorship, bind a certificate to source files, validate Oxc extraction, or prove that clicks occur. To review the link, compare the submitted JSON to the freshly extracted pair, check the four module digests and inspect the spans.

**Limits.** The search considers up to 128 potential control modules, four matched providers, 256 potential caller files and 128 pairs, with at most 16 panel hints per site. Text filters require the control markers `aria-pressed`, `onClick`, `map` and `react/jsx-runtime`, and the caller must mention the control export and `useState`. `skipped` counts examined candidate callers with missing or unsupported matches. Unchanged pairs are omitted. A truncated search, a missing report or an unsupported shape gives no assurance of agreement.

#### Check all extracted pairs against fresh source

```sh
cargo build --release --locked -p parity-cli
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-choices --emit-lean /tmp/choices.lean --against "$base" --root apps/web > /tmp/choices.json
target/release/parity prove-choices --check-lean /tmp/choices.lean --against "$base" --root apps/web
```

Both commands also accept a pair of source directories. Use a fresh artifact path for emission. The CLI runs the runtime comparison, binds both source and emitted snapshots, compiler, profile, assumptions, spans and choice models, and renders a single Lean 4.36.0 script. The namespace contains the SHA-256 of the binding. Theorem `checkedN` uses the zero-based position in `binding.choice_checks.analysis.pairs`. If two entries have exactly the same numeric machines and relation, the later proof applies the earlier theorem within the same artifact. Each entry retains its own statement and dependency audit. The CLI checks the general theorem and each instance with an empty axiom set before writing a new file. Rechecking regenerates the expected bytes from the comparison inputs and requires an exact match before invoking Lean. Only the restricted renderer's output is checked. A modified source that still yields the same machine also changes the binding.

The [report schema](../../parity-cli/choice-proof.schema.json) references the runtime and emission schemas. Exit 0 with `PROVEN_EQUIVALENT` concerns all **listed abstract models**. Require the desired site inventory separately, including the paths, exports and application snapshots. A missing section, empty or truncated list, distinguished pair, invalid proof or exceeded budget blocks the batch with exit 2. Inspect `outcome` for model witnesses. Skipped callers are outside the quantifier. Losing a match can shrink the list in a newly generated proof. Never use a proof status as the application verdict. The inner `choice_checks` keeps its original diagnostic status. The outer `proof_artifact` identifies what Lean actually checked. Limits are 128 pairs, 64 KiB per certificate, 256 KiB of Lean source, 20 seconds and 2,048 MiB for the proof process.

A mapped string array may also come from a named import of a direct exported `const` array in a third local module. Resolve aliases by binding on each side. Require a single declarator with no references in the provider and the same literal restrictions as a local array. A mapped callback must return the element itself in the value slot. Reject mutable declarations, ambiguous imports, holes, computed elements, duplicates and barrel re-exports. In this case `site.literals` locates the imported identifier in the caller and `site.provider` identifies the provider path, export, emitted SHA-256 and the array's own `literals` span. A changed provider triggers analysis even with unchanged caller and control bytes. The unchanged-option assumption includes other consumers that could otherwise mutate an exported array. Neither immutability nor invocation is inferred from TypeScript.

#### Interleaving edits and selection

```sh
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-forms --emit-lean /tmp/forms.lean --against "$base" --root apps/web
target/release/parity prove-forms --check-lean /tmp/forms.lean --against "$base" --root apps/web
```

The [form contract](../../parity-cli/form-proof.schema.json) references the choice, runtime, emission and change schemas. The same source binding and proof budgets apply. The namespaces and scripts are distinct. A choice artifact cannot satisfy a form request. A form pair additionally requires the same initial selection ID on both sides.

[ChoiceForms.lean](../proofs/ChoiceForms.lean) defines a state with selected value and data. A pick delivers an option index to the control and commits any notification. An edit updates the data using its previous value, current selection and an arbitrary input. The view receives the data and selected value after every action, including the initial state. For any shared total update and view and equal initial data, the theorem proves identical output sequences for every finite interleaving with valid indices. Removing edits gives a valid control history. The choice theorem gives equal notifications along this history. Induction lifts this equality through each edit and pick. The kernel checks the composition and each instance with no reported axioms.

The equality of the update and view functions is a premise. The proof does not detect differences inside these functions. A pick that also resets form data, an edit that selects a different mode, or a render with competing side effects lies outside this model. Inspect the source and [production scale comparison](../../parity-cli/applications/README.md#production-aspect-ratio-check) separately. Skipped sites and module-level changes receive no credit.

#### Exercise the production choice controls

```sh
python3 -B crates/parity-cli/applications/choice_gate.py --output /tmp/choice-check
```

Use the pinned web tree, full Git history, the release binary, installed workspace dependencies, Python jsonschema, Playwright and Chromium on PATH. Use a fresh output directory outside the web root. The historical runner builds only the two reviewed revisions in temporary trees. It needs build-time font access and loopback. This is a trusted build fixture, unsuitable for unreviewed application code. Browser requests are limited to same-origin GET and HEAD. Each English page runs in a fresh en-US, UTC context with service workers blocked.

The ten required tool paths and arities are fixed in `browser_choices.py`. The checker discovers callers by module path and resolves the common control through native analysis. It requires a unique match per page, a closed machine starting at the first option and the expected selection and notification policy. The browser records the first visible group, in DOM order. Matching paths and positions are a reviewed convention. This does not prove that production executed the extracted functions.

For each page with n options a deterministic Euler circuit exercises every ordered pair of current and target option once, including self transitions. Run three consecutive circuits using pointer, Enter and Space. Observe initial state and each step after two animation frames. Compare the group label, ordered button names, disabled state, pressed state, focus, all accessible group snapshots and form element lists. Record the div and fieldset tags separately. The tag itself is outside the comparison. A fieldset inside a form can affect its controls collection. Check that the activated button is focused and selected even when both implementations agree.

A difference in complete observations yields `NOT_EQUIVALENT` with the first differing prefix of that sampled walk. A missing group, wrong arity, blocked request, page exception, incomplete schedule or shared selection failure blocks a successful comparison. Agreement yields `TESTED_ONLY` and still exits 2. Only an observed difference exits 1. See `verdict.json` and the per-page traces. Failure before a complete verdict reports `INCONCLUSIVE` on stdout. These samples do not establish arbitrary keyboard histories, notification delivery, layout, screen reader output, navigation, business results, other locales or a whole-application guarantee.

### Panel presence and delayed fulfillment

The optional `panel_checks` section follows a choice through conditional child imports. It includes changes confined to the direct child even if the control and its caller are unchanged. The resource pass below also considers unchanged owners of async panels. Other indirect changes may be missed. `analysis.pairs[].choice_pair` indexes `choice_checks.analysis.pairs`. The two `panel_indices` address `caller.sites[i].panels`. `sha256` binds the indicated raw child module bytes on each side. This is a separate projection. A control can emit exactly the same notifications and still show a different panel.

**Pairing.** Match the same resolved path and named import uniquely among the recognized guards on each side. Repeated instances, missing modules and unmatched original guards increase `skipped`. Candidate-only guards do not generate pairs. These checks compare literal strict-equality conditions. A linked child may be a re-export or never mount. Its export is checked directly when extracting an async action. The analysis stops at 128 links and inherits any choice scan truncation. Every source-level panel result is `INCONCLUSIVE`.

**Histories.** Presence starts at the initial selection. Breadth-first search follows both original choice models and tracks first entry and first removal. `distinguished` gives a shortest sequence that disagrees on the condition, possibly before any input. `closed` records all reached choice ID pairs and representative schedules when reachable. `request_after` and `cleanup_after` count committed clicks. Zero means before the first click and null means no cleanup yet. `remounted` means the panel is visible again after removal. Each schedule ends at the hypothetical fulfillment. Unreachable panels have no schedules.

**Pending work.** A non-null `pending` models one successful fulfillment. Both modules need a unique matching local async declaration with a leading constant initialized by awaiting a call, optionally at the beginning of a final try block without a finally clause. On the success path the result goes to a ref and a state setter, both originally null. Before those writes, at least one side needs a supported early exit. Its guard reads a Boolean ref, optionally negated. An empty-dependency React effect writes it during setup and first in cleanup. Only those writes and the guard may reference that binding. An optional short-circuit OR adds a strict equality or inequality between a local and a ref field. The branch calls an imported helper with a singleton array containing the fulfilled value and returns. Sites and helper hashes are evidence of syntax and binding only.

Each `outcomes` row indexes a schedule. `equal` is the supplied equality of the extra operands, or null when absent. Both inputs are explored even when one is infeasible. `early_return` gives the decisions in original and candidate order. A request starts on first entry. Leaving commits cleanup before fulfillment. Re-entry allocates fresh refs and cannot reset the old callback's flag. A null `pending` gives **no fulfillment coverage**. The analysis assumes a stable slot, standard hooks, no competing writes, reached code, inert unmodeled operations and successful effects. It does not establish event delivery, request initiation, cleanup timing, rejection behavior, Strict Mode behavior, helper semantics, disposal, or full React reconciliation.

**Checking a certificate.** For the historical Web comparison above, select the VoiceRecorder model by following the actual pair references. Use a fresh script path.

```sh
jq -e '. as $r | .panel_checks.analysis.pairs[] | . as $link |
  select($r.choice_checks.analysis.pairs[$link.choice_pair].caller.sites[0].panels[$link.panel_indices[0]].export == "VoiceRecorder") |
  .certificate' /tmp/parity-web.json > /tmp/voice-panel.json
target/release/parity verify-proof /tmp/voice-panel.json --panel --emit-lean /tmp/voice-panel.lean
lean /tmp/voice-panel.lean
```

A certificate contains the two numeric choice controls, two guard IDs and two Boolean models. IDs index the corresponding choice comparison’s shared label table. An absent literal gets ID 32, outside the valid option range. `initial` gives first presence and `selects` marks the one matching option, if any. `switches` is true when clicking a different value sends that value. Otherwise every input keeps the selection. `handler.kind` is `unknown` for presence alone, `retain` for direct retention and `guarded` for the early exit. `extra` is the equality input triggering that exit or null when absent. No action name, import path, span or code enters the proof.

[Panels.lean](../proofs/Panels.lean) compiles each model to an initial value, a pair of transitions per button and two fulfillment tables for active and removed instances. [PanelProjection.lean](../proofs/PanelProjection.lean) proves by induction that projecting the [choice semantics](../proofs/Choices.lean) to the guard preserves the full visibility history. The kernel checks that each supplied Boolean model matches the projection from its numeric control and guard, then checks definitional equality of the tables and initial value. Equal machines give identical presence lists and optional final branch decisions for every finite list of natural numbers and either equality input. Out-of-range clicks are inert. No entry or an unknown handler gives no decision. The check is sufficient and can reject equivalent machines that disagree only in unreachable states. A failed check supplies no verdict of difference. All five theorem audits must list no axioms.

`PROVEN_EQUIVALENT` here applies solely to the supplied abstract models. The pinned compiler, Oxc, extraction, the mapping of strings to numeric IDs, schedule assumptions and the connection to source remain outside the proof. Verify the model digest against the expected input. A proof of a different model provides no evidence for this one. Ordinary scans never invoke this verifier or count these models as resolved files.

### Bounded track cleanup and overlapping requests

An optional `resource_checks` section follows imported cleanup calls from `panel_checks`. The scan also examines unchanged controls and owners with a directly referenced panel containing `await`, `useRef` and `useEffect`. This lets the check cover helper-only edits and shared cleanup failures. Missing links remain unresolved. In particular, absence of a resource check gives no evidence about cleanup.

**Two separate questions.** `first_difference` indexes the first schedule with unequal ordered stop calls between the two models. `first_incomplete` gives a schedule index for each model where a granted track was missed or stopped more than once. Null means no such schedule in this enumeration. `certificate.complete` reports whether all granted tracks were stopped exactly once under every enumerated schedule on each side. This tests the number of calls through the modeled helper. It makes no statement about whether the track has actually ended.

Use the Web report from above to retrieve a shared failure. The indices are zero-based. The historical VoiceRecorder pair has both values of `complete` false even though the stop sequences agree.

```sh
jq '.resource_checks.pairs[] | select(.first_incomplete[0] != null) |
  .schedules[.first_incomplete[0]]' /tmp/parity-web.json

jq -e '. as $r | .resource_checks.pairs[] |
  select($r.panel_checks.analysis.pairs[.panel_pair].pending.sites[0].action == "startRecording") |
  .certificate' /tmp/parity-web.json > /tmp/voice-resource.json
target/release/parity verify-proof /tmp/voice-resource.json --resource --emit-lean /tmp/voice-resource.lean
lean /tmp/voice-resource.lean
```

**Bounds.** One fresh panel instance starts one or two requests before any settles. Each settles once, either rejecting or granting a distinct resource with two distinct tracks. One removal with synchronous cleanup occurs before, between or after settlements. There are 4 single-request schedules and 24 two-request schedules. The initial retained slot is empty. No remount, further request, explicit stop, cancellation, partial settlement, shared stream, or failed stop is modeled. This is separate from the previous arbitrary-length visibility theorem.

**Replay.** `panel_pair` indexes the panel evidence. Read its pending sites for the handlers and the helper path, export and raw emitted SHA-256. Each resource site's helper spans refer to that module. Remaining spans refer to its panel. `grants` is indexed by request ID in launch order. `order` lists IDs in settlement order. `leave_after` counts settlements before removal. Each `stops` entry is `[step, request, track]` in call order. Steps count settlements and removal from zero. `missing` and `repeated` contain `[request, track]` pairs. The Web witness starts two Voice requests, grants both, then leaves the panel. Each fulfillment overwrites the single retained slot. Only the most recently resolved stream reaches cleanup, in either order.

**Lowering.** This requires the panel's early exit on both sides. Each side must use a uniquely bound retained ref, clear it on removal and clear the corresponding state. The helper may also be called on the retained value before clearing it. The optional ticket pattern requires an initial zero ref, a unit increment before snapshot and strict comparisons on fulfillment and rejection. A request's ticket equals the current value exactly when it was issued last. A simple rejection can leave the retained resource alone or call a local function that clears it with optional release. A state update on rejection is distinct from a write to the retained ref. The helper accepts a singleton array. Supported bodies are empty or nested synchronous `for...of` loops over the input and `item?.getTracks() ?? []`. The inner loop calls `track.stop()` once, twice or once followed by an unconditional break. Normal returns, standard arrays and iterators, stable imports, ordinary hooks and methods and no other effects on the modeled resources are assumed. Calls such as recorder startup, abort, refresh and error reporting are outside the projection and must not fail, reenter or interfere. Rejection here means failure of the awaited acquisition itself.

**Proof.** The [Lean model](../proofs/Resources.lean) generates its own schedules and stop histories. Lean checks equality of the two tables, proves equality for every member and computes both claimed completeness flags. The CLI accepts at most 4 KiB of data with no proof code, pins Lean and audits both theorems for zero axioms. A successful run returns `BOUNDED_EQUIVALENT` and exits 2, preserving the strict unbounded gate. Check `release_complete` separately. A false claim or failed proof is inconclusive. The theorem concerns the supplied numeric and Boolean models and traversal choices. It does not validate Rust extraction, the displayed Rust traces, JSX reachability, actual device behavior or the whole application. The source report remains `INCONCLUSIVE` and adds no equivalence credit. The CI replay checks all 28 inputs on two fixture implementations using React DOM.

### Independently checked host differences

Use `prove-hosts` when you need evidence that the selected JSX **arguments** must differ, including when some props are dynamic. Use a fresh file outside both compared trees. The artifact is deterministic for the same verifier, snapshots, compiler, policy and selected sites.

```sh
target/release/parity prove-hosts --emit-lean /tmp/WebHosts.lean --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > proof.json
target/release/parity prove-hosts --check-lean /tmp/WebHosts.lean --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > checked.json
```

Both commands use the runtime emission profile. Two dedicated snapshot directories can replace the Git arguments. The optional runtime assumptions, if required, go after the artifact path and before the comparison inputs. Inspect `status` and `application_status` separately.

| Exit | Status                                     | Meaning                                                                                                                                                                     |
| ---- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `NOT_EQUIVALENT`                           | Lean checked a difference in the projected arguments of **every listed pair**, under the recorded assumptions. This is the expected exit for a successful difference proof. |
| 2    | `UNSUPPORTED`, `INCONCLUSIVE` or `TIMEOUT` | No checked claim. These include empty selections, analysis budget failures, stale artifacts, unavailable Lean and dependency audit failures.                                |

This command can never establish application equivalence. `application_status` is the independent runtime comparison result when available. For example, it stays `UNSUPPORTED` in the Web comparison above. The conditional argument theorems make no assertion that either site executes. When `binding.mapped_returns` is present, separate theorems check the returned role projections for those direct invocations. The two conditions selecting a branch could even be mutually exclusive. A downstream component might ignore a changed prop. Use ordinary `emission --runtime` for the aggregate decision.

#### Mathematical statement

The [Lean model](../proofs/JsxHosts.lean) projects a reached JSX call to its literal tag and an optional explicit role. A call contains a tag symbol and either a list of distinct static property keys or an unknown config. Each key has an optional literal value. Only role literals need a value. Values at other keys are erased. Property order has no effect on this lookup because keys are unique and argument evaluation has completed. Neither property evaluation order nor side effects are compared.

The renderer represents each decoded string as the natural number whose hexadecimal digits are `01` followed by its UTF-8 bytes, with two digits per byte. The leading byte distinguishes the empty string and leading zeros. Only valid decoded strings in the supported subset enter the proof. For example the role key is `0x01726f6c65`. Lean searches the keys for this symbol. A known missing key is absent. A known literal is present with that text. An unknown config or a dynamic role permits any role observation, including absence, a string or an arbitrary non-string token.

For each pair, `Separated` quantifies over two independent choices for the unknown observations. The tag must differ or the known role observations must differ. An unknown role is never sufficient to establish a difference by itself. `verify` proves that a successful Boolean check implies this property for every member of the batch by induction. Each generated theorem instantiates it by kernel reduction, with no native evaluation, SMT or axioms. Batches of up to eight follow the flattened file and site order in `binding.host_changes.files`. Theorem `checked0` covers the first batch.

#### Artifact integrity and trust

The [report schema](../../parity-cli/host-proof.schema.json) uses the runtime, emission and changes schema URNs. `binding_sha256` hashes the compact UTF-8 JSON serialization of `binding` in sorted key order. It includes both source, emission and comparison tree identities, the profile, assumptions, tool metadata, digests, ranges and paths. Timings are excluded. The digest names the generated namespace. `model_sha256` covers the Lean template and `proof_artifact.sha256` covers the whole script. Hashing binds metadata in the renderer. Lean does not compute these hashes or prove their relationship to the source.

Use `--check-lean` on received artifacts. It regenerates the complete file from fresh inputs and requires byte equality before invoking Lean on the regenerated text. Never pass an untrusted script directly to Lean. For independent reproduction of a trusted generated artifact, run `lean -M2048 -T200000 /tmp/WebHosts.lean` with Lean 4.36.0. Expect an empty dependency list for the generic theorem and every generated theorem. The CLI enforces a 20-second proof deadline, a 1 MiB script limit and the host scan budgets. It refuses truncated scans and skipped modules. A complete scan still excludes unsupported syntax.

The trust boundary includes TypeScript emission, the Oxc AST, decoded keys and literals, lexical resolution, the Rust path matcher, field extraction, symbol encoding, source binding and closed renderer. Lean independently checks only the supplied projections. The CLI never evaluates a candidate module or interpolates source text into Lean syntax. The artifact encodes property names, tags and role literals reversibly. Apply the same access policy as for these source details.

## Compiler boundary

- Git mode compares the selected commit with the tracked working tree and non-ignored untracked files under the root. Directory mode takes dedicated snapshots without `.git` or `node_modules`. Only paths and file bytes are modeled. Require identical inputs outside the root. Symlinks, runtime path collisions and oversize inputs fail closed.
- Each snapshot must contain runtime modules. Stage UTF-8 `.ts`, `.tsx`, `.js`, `.jsx`, `.mts` and `.mjs` files in a private temporary tree. The last two emit `.mjs`, the others `.js`. Declarations, assets, configs and other files must remain fixed. Additions, removals and renames block the aggregate.
- Copy and hash the TypeScript 7.0.2 native executable and a sorted manifest of standard library filenames and digests before running it. Generate a config with an explicit file list, ESNext target and modules, forced module detection, automatic React JSX, isolated modules, verbatim module syntax, JavaScript enabled, LF newlines, no ambient types, `noResolve`, `noCheck` and `noEmitOnError`. See `compiler.options` for the complete profile. Candidate configs, plugins and application entry points are never run.
- Require successful compilation with empty diagnostics and exactly the expected output paths. Oxc checks each emitted module for syntax and early errors. Compare output bytes directly and record SHA-256 identities for the two input and two output snapshots. Each manifest hashes the compact JSON array of triples in runtime path order, each containing the runtime key, actual relative path and file digest.
- Snapshot limits are 20,000 files, 128 MiB total and 8 MiB per file, with 64 KiB per source or emitted module. Each compiler runs with a cleared environment, two Go processors, a 1 GiB Go memory target, 3 GiB address space, 8 MiB per output file, 45 CPU seconds and a 60-second wall limit. Selector checks have separate budgets. These limits apply to the compiler process and do not sandbox compiler vulnerabilities. Trust Git, the filesystem, OS and utilities, SHA-256, the pinned compiler and libraries, Oxc, Parity and any nested trusted components.

This profile defines the observation boundary. It does not establish type correctness, declaration compatibility, import resolution, successful startup, Next.js or React Compiler behavior, deployment bundle equality, rendering or interaction traces. Projects using other transforms need independent checks against their actual artifacts. Run the project's type checks and normal build separately. Do not replace a failing source-level policy with an emission pass.

## Measurement on the Web application

`parity emission --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web` against the Web tree at `c67459fc59bb23edbadb230d3e4129dc9e45e2db` compiled 2,647 and 2,655 modules. Of 1,654 changed paths, 745 had identical emission and 909 remained unresolved. The aggregate was `UNSUPPORTED` in 11.22 seconds.

A separate controlled experiment applied only the 745 byte-identical edits to a copy of the old tree. The complete 2,668-file comparison passed in a median 10.56 seconds across three fresh processes. Adding a branch reorder in `lib/mta/live-arrivals.ts` passed by solver in 10.20 seconds (one run). Dropping the H route exception returned a replayed H → S versus H → H difference in all three runs, median 12.77 seconds. These are release CLI durations on a shared AMD EPYC 9V74 host with four CPUs of quota and 16 GiB memory, including both compiles. The selected subset measures cost and composition. Use the unfiltered run to assess coverage.

With `--runtime`, the same historical comparison classified another 298 changed modules across 302 comma offsets. The remaining 611 paths kept the aggregate `UNSUPPORTED`. Independent Acorn parsing of the two TypeScript builds reproduced each offset and canonical hash. With v3, 11 more files matched by call grouping, leaving 600 unresolved and the result `UNSUPPORTED`. Acorn independently confirmed the 11 pairs of syntax trees, byte offsets and hashes. In a controlled comparison applying only those 1,054 supported edits to the older snapshot, all three fresh release processes passed under `--runtime` with a median duration of 7.47 seconds including compilation. Exact emission left 309 unresolved. Adding a top-level `throw` to one grouped module blocked the runtime pass. These selected edits measure composition and latency. They exclude all unresolved changes from the original migration.

In the same historical comparison, opting into standard RegExp intrinsics covered 14 additional calls across 13 files. The 587 unresolved paths still blocked the aggregate and all four export differences from the string probes remained. On just the 1,067 supported edits, three fresh runtime runs with the extra assumption passed in a median 7.73 seconds. Ordinary runtime mode left 13 unresolved. Adding `i` to one changed pattern blocked the conditional pass.

The original v1 string policy covered 47 further paths, including six with binding edits, leaving 540 unresolved. With the additional standard `undefined` assumption, 538 of 1,654 changed paths remained unresolved and the aggregate stayed `UNSUPPORTED`. The four string probe differences persisted. The median wall time for that combined run was 7.93 seconds over three release CLI processes after one warmup (AMD EPYC 9V74, four CPU quota, 16 GiB, Rust 1.100.1, TypeScript 7.0.2). An independent Acorn parse verified all 91 accepted regex sites across 60 files.

As a positive control, applying just the 1,116 supported edits to the old Web tree yielded `PROVEN_EQUIVALENT` under those assumptions in a median 7.01 seconds of CLI time over three runs. With only the earlier RegExp and `undefined` assumptions, 47 edits stayed open. Changing the `split` delimiter in both versions of `social-character-counter.tsx` from `\s+` to `.` while keeping the flag change blocked exactly that file. For example, splitting `"😀"` on a wildcard consumes two delimiters in legacy mode and one in Unicode mode.

Version 2 of the string check covered four more files. Explicitly selecting Unicode 17 covered another 13. With the standard `undefined` assumption also enabled, the scan covered 1,133 changed paths and left 521 unresolved. All four differing export witnesses remained. The default `--runtime` policy still leaves 600 unresolved.

For the Web cleanup from `261b69f9477b5d0838edd5797c9c7f8c1ddd46f5` to `ea851e399f6583665780842fc352fcd1721e1530`, the compiler produced identical output on 50 of 1,586 changed paths. The standalone comment rule covered 1,136 more. An independent Acorn pass reproduced all 2,196 removed ranges and checked raw tokens and line boundaries across the 1,136 pairs. The remaining 400 paths kept the result `UNSUPPORTED`. This is a different change set from the lint migration above.
