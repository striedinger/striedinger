# TypeScript project checks

Use `project` when both snapshots contain a root `tsconfig.json` declaring bundler resolution. This mode adds a local resolver and a dependency graph to the [application checker](application.md). No function names or input domains are needed.

```sh
cargo build --release --locked -p parity-cli
target/release/parity project --against main --root apps/web --assume-immutable-records --assume-numeric-intrinsics > web.json
```

The web scan exits 2 because some files remain unsupported. Inspect the report even on exit 2. For two dedicated directories use `parity project before after`. Each tree gets its own resolution map and lowering cache. A config change can select a different implementation even if every function is byte-identical.

## What to inspect

```sh
jq '{status, coverage, observation_coverage, changed_files, affected: .project.affected}' web.json
jq '.project.graphs[1] | {indexed, resolved, unresolved, test_files, roots: (.route_roots | length), reachable: (.reachable | length)}' web.json
jq '.files[] | select(.status=="NOT_EQUIVALENT") | {path, entries: [.module.entries[] | select(.status=="NOT_EQUIVALENT")]}' web.json
```

The [application schema](../../parity-cli/application.schema.json) includes `project.graphs` in original and candidate order. Each graph maps runtime paths to source paths, requests, targets and diagnostics. Its Oxc scan covers static imports, re-exports and simple literal dynamic imports, including in JSX and TSX. Fully type-only statements are erased. Mixed import lists can conservatively retain dependencies. Requests are deduplicated by kind and specifier per module. An opaque dynamic request has an empty specifier and an unresolved diagnostic. CommonJS, framework-generated dependencies and computed imports can escape this graph.

- `route_roots` uses Next.js App Router filename conventions under `app/` and `src/app/`. `reachable` follows discovered edges from these roots. This is a source inventory. It cannot establish what a production build ships.
- `affected` starts at additions, removals, renames, byte changes and changes in import resolution, then follows reverse edges in the union of the two graphs. A configuration change seeds all source modules. A listed caller might behave identically. A missing edge can hide a caller. Verification still examines every file, including tests and unreachable modules.
- `test_files` counts conventional `.test.js` and `.spec.js` runtime paths. `indexed` counts sources whose requests could be read. Neither count measures semantic verification. Graph discovery allows 4,096 syntax units and 64 KiB per file, plus 100,000 requests per snapshot. Verification retains its stricter 2,048-unit limit.

## Resolution contract

Trust a stable tree and a runtime that resolves each modeled request to the recorded target. The root configuration must be strict JSON, at most 64 KiB, with explicit `compilerOptions.moduleResolution` set to `bundler`. Disjoint wildcard prefixes such as `"@/*": ["./*"]` map to single root-relative targets. Relative imports support explicit JS and MJS paths and extensionless JS files or directory indexes. An ambiguous file and index, a path escape, unsupported resolution options, external packages and missing modules fail closed. Only direct named and default imports can enter semantic linking. No candidate build scripts or configuration code execute.

The root configuration is metadata. Both hashes are retained in the snapshot manifests and `config_sha256`. A config change counts in `changed_files` even when the config is excluded from file coverage. If either root uses `extends`, inherited options are outside the snapshot contract. The configuration remains an unsupported file and prevents an aggregate pass. Local observations then assume the inherited options do not override the recorded resolution. Nested configurations, package export conditions, loaders, plugins and host transforms are outside this model. For exact ESM resolution without these assumptions use `app` or `check --against`.

Cross-check the candidate against the workspace TypeScript compiler from a trusted checkout with matching sources.

```sh
python3 crates/parity-cli/applications/resolution.py web.json apps/web
```

This script runs `tsc --traceResolution --listFilesOnly`, checks source and config digests and requires every claimed local target to match the compiler trace. It exits unsuccessfully on a missing or mismatched target. The trace format and the compiler are trusted for this diagnostic. TypeScript can resolve types differently from runtime code. The audit does not validate bundler output, missing edges, assumed runtime values or equivalence. Arbitrary reports cannot serve as proof artifacts.

## Reproduction and measurements

```sh
python3 crates/parity-cli/applications/check-web.py --project > emitted.json
python3 crates/parity-cli/applications/check-web.py --health-regression > changed.json
```

Both commands currently exit 2. The first compares tracked web sources with isolated ESNext emission, carrying the root config into the output for resolution. The second changes the private conversion factor in a temporary copy of the health calculator from 7,700 to 7,000. It leaves the working tree untouched.

At web revision `2e32ca6`, the Git scan and emission comparison both covered 2,962 files. The candidate web graph indexed 2,847 of 2,941 source modules. The other 94 exceeded the dependency scan budget. TypeScript 7.0.2 agreed on all 7,254 local requests in the working tree. 2,529 requests remained unresolved. From 80 potential route roots, 2,437 paths were reachable in the recorded graph.

Eight modules verified completely. Across 29 modules, 35 primitive constants and 22 functions contributed 63 solver-verified observations. A further 22 isolated observations carry no application guarantee. The health mutation produced a confirmed difference in `caloriesForGoal(0, 1)` from 1,100 to 1,000. Thirteen paths including the changed module and the tools page were potentially affected. Rendering remains unsupported.

Single release CLI runs took 4.26 seconds against Git, 4.60 seconds against emission and 3.74 seconds against the mutation. These measurements exclude TypeScript compilation and the separate trace audit. Linux AMD EPYC 9V74, four CPU quota, Rust 1.100.1, Node 26.13.1 and Z3 5.5.0. Timings vary with other activity. No persistent cache was used.

The next coverage priorities are validating inherited configuration and workspace package targets against build artifacts, expanding indexing under bounded parser resources, and verifying pure computations inside effectful components without assuming their enclosing UI is equivalent.
