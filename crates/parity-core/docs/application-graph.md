# Checking an emitted application graph

Use this check for a rewrite that should be invisible to every consumer of the original emitted modules. It compares two entire trees with one fixed observation. A new public API, a new scheduling policy or a different loader needs separate evidence.

```sh
cargo build --release -p parity-cli --locked
target/release/parity emission --application before after > report.json
target/release/parity emission --application --against HEAD~1 --candidate HEAD --root apps/web > report.json
```

Use the [CLI prerequisites](../../parity-cli/README.md#build-from-source), including Lean. No function names, entry manifest or parameter types are needed. The CLI validates both source snapshots, runs the pinned TypeScript compiler with isolated ESNext output and automatic JSX, and checks the emitted JavaScript with Oxc. It never loads either application's code. The compiler doesn't type check or consume the project's tsconfig. A Next.js build can generate different application logic.

## What success means

The unit of comparison is a **strict ESM program under the host contract in the report**. Every original path can be an entry. Corresponding executions have matching observable initialization, live bindings, reads, calls, writes, identities up to pairing, returns, throws and divergence for corresponding inputs and external choices. In particular, taking an exception halfway through a getter sequence has to preserve the effects already performed. A deferred operation must be made at the same point with the same receiver, arguments and continuation.

The host must supply matching external packages for each importer and bare specifier, stable globals and corresponding schedules. Asset loads use the same loader and effects. Neither application nor its dependencies may observe source text, engine-specific error wording, diagnostic metadata, locations, stacks, time, resource limits, instrumentation, weak reachability or module registry changes. Loading and compilation jobs are invisible. No generated code, hidden module discovery or external access to new private helpers is permitted. This is a conditional guarantee. A program that branches on a V8 error message or discovers routes by listing files violates the contract. Use a trusted baseline and check the assumptions against the intended runtime before accepting a result.

## How the rules compose

1. **Resolve both graphs.** Oxc's module records supply the names needed by static imports and re-exports. The ordered request list includes literal dynamic imports. Relative requests resolve case-sensitively by path, or uniquely via `.js` or `/index.js`. For each specifier the first static edge carries the union of required names. The resolver follows aliases and star exports, tracks visited module/name pairs, excludes star defaults and blocks missing or ambiguous names. Distinct aliases for the same underlying cell can cause a conservative rejection. Namespace access stays in the unchanged execution context. Bare requests remain explicit external interfaces. An exact side-effect import of an unchanged non-module file records its path and SHA-256. Default JSON imports with the sole `with { type: "json" }` attribute require the same asset or external interface.
2. **Match every module.** Byte identity and narrowly checked punctuation, layout or comment changes preserve the execution context. Additional rules below match one local change in a file. Unchanged code can still call changed code. The gate requires a replacement rule for every changed dependency, even in cycles, dead code and lazy branches. Cycles keep the same order and live cells. The checker does not sort or execute initializers.
3. **Check the laws.** The CLI concatenates [Application.lean](../proofs/Application.lean), one LF and [Callback.lean](../proofs/Callback.lean), invokes Lean 4.36.0 and checks the complete axiom audit for all six theorems. The report binds the script by SHA-256. These are reusable abstract laws. Rust is trusted for recognition, ECMAScript correspondence and graph composition. Lean does not parse the sources or certify the whole application.
4. **Gate the union.** An unmatched path, unaccounted asset, blocked dependency or failed check prevents success. Changed non-module files and renamed source paths also block. No lower assurance fallback runs.

### Extract a private helper

A top-level function declaration can become a same-name import from a new single-consumer module containing only that exported declaration. Oxc checks the declaration, exact text, free references, stability and direct uses. The function may call effectful methods. It cannot capture an owner binding, expose its binding as an export, move a module-relative request or escape through another reference. Other statements and ordered requests stay paired. The new module creates its function at instantiation and contributes no executable initializer. Under the private-path contract it inserts one inert evaluation. The `insertInert` theorem captures that last step. A changed initializer, extra importer or new dependency blocks this rule.

### Preserve a call or deferred callback

```js
async function save(api, x) {
  const result = await api.store(x);
  return result;
}
```

The compact tail `return await api.store(x)` keeps the same call, including receiver, lookup, argument evaluation, mutations, rejection and suspension. Only a fresh immutable temporary with exactly one resolved read disappears. A closure or earlier read of the temporary would make that invalid. Removing `await`, switching to `.then` or detaching the receiver fails. Other accepted tails include a final guarded return pair becoming a conditional with the same three operands, and an explicit bare return becoming fallthrough. The latter uses the callback history law for arbitrary finite sequences of invocations selected from previous outcomes.

These checks can apply inside an effect, event handler, lazy loader or server function. They preserve the surrounding operation and callback registration. The checker does not simulate React's reconciler, a browser event loop, a Next server action transport or a different promise scheduler. A changed registration, dependency list, cleanup or job boundary needs another rule.

### Move a component binding

```js
export function View({ title = "missing", ...rest }) {
  return render(title, rest);
}
```

The other side can take `input` and start with `const { title = "missing", ...rest } = input`. The same flat keys, primitive defaults, rest and body must remain. Strict ordinary functions have unmapped arguments. The added input is read once and cannot capture a reference in the body. Bound names have no writes or redeclarations. No computed key, effectful default or direct eval can observe partially initialized bindings. The local read and changed slot writability are invisible under these constraints.

`relocate` compares ordered object checks, lookups, fallback on undefined and rest copying, threading state and abrupt outcomes. This handles proxies, inherited values and nullish throws under the diagnostic exclusion. It works independently of whether a caller uses JSX, an alias or a callback. Individual caller traces in `prove-props` have a different contract and remain unchanged.

## Follow worker requests

By default a literal `new URL("./worker.ts", import.meta.url)` is indexed and blocks approval. With `emission --application --bundler-urls` the caller explicitly selects an additional host contract. Every such relative URL must identify the recorded module, and source extensions must match the exact original source path. The worker and its transitive dependencies join the comparison. A non-relative package path such as `pkg/dist/worker.mjs` denotes the same external package asset in each run. This convention differs from resolving a relative URL in a browser. Use it only when the host implements those mappings. The result records `bundler_urls` and the additional assumption. A gate should pin that choice before comparing candidates.

The pattern requires an unshadowed `URL` reference and a direct second argument. Computed names, general uses of `import.meta` and missing relative workers still block. The checker assumes corresponding creation, scheduling and messaging, including any effects of URL construction. It does not verify worker isolation, transforms, network responses or arbitrary communication protocols.

## Read a failure

```sh
jq '.coverage, .artifact_gaps' report.json
jq '.graph.modules | to_entries[] | select(.value.rule == "unsupported")' report.json
jq '.graph.trees[] | to_entries[] | select(.value.barriers | length > 0)' report.json
```

`unresolved` counts module paths across the union. `blocked_module_sides` counts modules with one or more barriers separately in each tree. They overlap. An identity row with an unmodeled `import.meta`, direct eval, an unknown dynamic request, unsupported attributes or an unresolved local still blocks. The inventory counts syntactic sites, including direct named React JSX runtime calls. It does not count executions. An unsupported change might be equivalent or observably different. Use a narrower comparison to seek a counterexample. Validate [the report schema](../../parity-cli/application-graph.schema.json) for compatibility and rerun the checker on trusted inputs for assurance. A valid JSON structure alone cannot authenticate the report.

## Specification and remaining work

See ECMA-262 [module linking and evaluation](https://tc39.es/ecma262/#sec-source-text-module-records), [function declaration instantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation), [binding initialization](https://tc39.es/ecma262/#sec-destructuring-binding-patterns), [CopyDataProperties](https://tc39.es/ecma262/#sec-copydataproperties), [call evaluation](https://tc39.es/ecma262/#sec-evaluatecall) and [Await](https://tc39.es/ecma262/#await). The immutable specification revision is recorded in each report.

The next steps are binding host-generated dependencies to a build manifest, relating changed initializer and call sequences, and validating changes to framework scheduling and effects against explicit host semantics. Each needs counterexamples for incorrect rewrites and independent checks of the correspondence between emitted code and the abstract operations.
