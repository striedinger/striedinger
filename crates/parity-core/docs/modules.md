# Checking source and emitted ESM

Use a trusted build system to emit JavaScript into a separate directory. Parity reads both snapshots. It does not run the build, load a config, follow imports or evaluate user code.

```sh
target/release/parity check src dist
target/release/parity compare src/pricing.ts dist/pricing.js
target/release/parity compare src/pricing.ts dist/pricing.js --function subtotal
```

## Selection

- `check` walks two stable, dedicated directory trees. It maps relative paths from `.ts` to `.js` and `.mts` to `.mjs`, preserving JavaScript extensions. It ignores declaration files and their maps and JS/MJS source maps. Other file types, symlinks, special files, collisions and empty inventories fail closed. Keep build configs, dependency trees and unrelated assets outside these roots. Concurrent filesystem modification is outside the trust model.
- `compare` accepts a single file pair. With exports on either side, Parity matches the union of public names, including local aliases, default functions, default arrows and default identifiers. Both sides need exports. An ordinary private helper can change its name and move. Same-module calls are resolved and inlined independently. Explicit type-only exports and interface and type alias declarations have no runtime observations. A type-only module cannot pass.
- Without exports, `compare` still accepts one isolated function or const arrow on each side, even if renamed. The optional `--function` selects one top-level **local** name on both sides. It deliberately bypasses export discovery. This selection is useful for focused diagnostics and private declarations.
- Data exports, duplicate names, reassignments, ambiguous bindings and unsupported function bodies cannot pass. Runtime re-exports, export stars, classes, destructured declarations and other unrecognized export forms can block discovery for an entire file. CommonJS, minified bundles with changed public names, tree shaking and cross-module resolution are outside this model.

The core API `lower_comparison` parses each file once with Oxc, checks syntax and scope, and owns only the lowered drafts after the parser arena is dropped. It returns an isolated entry or a sorted map of public names to entries or diagnostics. Limits are 32 runtime exports per side, 64 primitive observations per file pair and, for directory checks, 256 filesystem entries and 32 modules per tree with 128 observations across all matched files. Each observation has the ordinary solver and replay limits. The 64 KiB and 2,048 syntax-unit source limits still apply. Excess work produces a diagnostic.

## What a pass means

Assume successful initialization, stable bindings and the reported runtime contracts. For each selected pair, at exact arity, all modeled calls terminate and yield equal observations. Input domains are independent per declaration. No domain flag is required. An explicit domain can narrow one declaration in a file comparison. A directory comparison accepts only the assumption flags and JSON format. Any required numeric intrinsics or immutable inputs still need explicit approval through the corresponding flags.

The check excludes module initialization, live binding changes, top-level side effects, function metadata, imports, call sites, unmodeled runtime inputs and state across calls. A module that throws at load time can have equivalent declarations under this definition. Build checks do not certify the bundler, deployment or application. Review source hashes, scope and assumptions before relying on a result. A passing report is solver evidence, not a Lean proof. Artifact generation stays on the isolated scalar path.

### Return observations

An entry carries a shape, shared input projection and one pair of primitive functions per position. A scalar has one empty observation path. A fresh object literal has one to eight distinct identifier keys in source order. Only ordinary data properties and shorthand are supported. Each output key is at most 64 UTF-8 bytes. Computed, numeric, duplicate and `__proto__` keys, accessors, methods and spreads are rejected. A fresh array literal is dense with one to eight elements. Each component is a primitive expression. Returning an input object, nested structures or a product from an inlined helper is unsupported.

The [object initializer](https://tc39.es/ecma262/#sec-object-initializer) creates own data properties. Identifier keys in this subset cannot be integer indices. Their [own key order](https://tc39.es/ecma262/#sec-ordinaryownpropertykeys) follows creation order. For [arrays](https://tc39.es/ecma262/#sec-array-initializer), fixing the dense element count fixes the indices and length. Both sides and all paths must have the same shape and order. Mismatches are unsupported. Conditional results become a vector of scalar selects with a common guard. Duplicating that guard and verifying components separately is justified only because the guard and every component are pure and total on the same input domain. The conjunction of all component equalities is equality of these finite observations. One replayed difference refutes it.

Results are observed immediately as immutable data using Object.is per component. Identity, prototypes, later mutation and allocation failures are excluded. The literals themselves are ordinary fresh JavaScript values. A reducer check covers a single transition. It does not prove that a returned object satisfies the frozen input contract for a subsequent call or that all operation sequences agree.

### Indexed inputs

`--assume-immutable-records` also enables reads such as `queue[0]` and `state.items?.[1]`. The original's numeric literal index establishes an array position in `record_layout.arrays`, a subset of the object paths in `record_layout.records`. These positions require frozen null-prototype arrays with primitive data elements, no accessors or proxies. Ordinary mutable arrays do not meet the contract. Optional positions may be undefined. Numeric index literals must resolve to integers from 0 through 65535. Arbitrary indexing, mixing named properties with indices, length reads at indexed positions, iterators, methods and element writes are excluded. A named field such as `r.length` by itself establishes a record, never an array. Check the reported contract against real callers.

No bound on runtime array length is added. Each distinct observed index maps to one scalar variable. Missing elements, holes and out-of-range reads return undefined with the null prototype. Every permitted input induces a valuation. Conversely every valuation is realized by assigning just the defined elements to those indices in an initially empty array. The precise length is unobservable. Witnesses use `kind: array` with sparse `fields` and Node reconstructs that representative for replay. See the [record model](records.md) for presence bits and eager safety checks.

## Reports and trust

Directory reports use [parity.build.v1](../../parity-cli/build.schema.json). File discovery and structured returns use [parity.module.v1](../../parity-cli/module.schema.json). Each observation contains a [parity.result.v2](../../parity-cli/result.schema.json) result scoped to its `observation_path`. A counterexample describes that component only. Compare its parent shape and all sibling results. Scalar isolated results and failures before discovery use the existing result format. Register the three schemas by their URNs for offline validation.

Coverage counts files at build level and declarations at module level. Exit 0 requires a nonempty set of successful checks at every level. A replayed difference takes precedence and exits 1, even with other coverage gaps. Otherwise timeout, inconclusive or unsupported reports exit 2. These reports are diagnostics. Schema validation cannot authenticate evidence or enforce every cross-field invariant. Rerun on trusted snapshots with a trusted binary. In addition to the scalar and record trust boundaries, this trusts directory pairing, export resolution, shape lowering, aggregation and the selected runtime assumptions.
