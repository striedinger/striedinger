# TypeScript project checks

Use `project` when both snapshots contain a root `tsconfig.json` declaring bundler resolution. This mode adds a local resolver and a dependency graph to the [application checker](application.md). No function names or input domains are needed.

```sh
cargo build --release --locked -p parity-cli
target/release/parity project --against main --root apps/web --assume-immutable-records --assume-numeric-intrinsics > web.json
```

The web scan exits 2 because some files remain unsupported. Inspect the report even on exit 2. For two dedicated directories use `parity project before after`. Each tree gets its own resolution map and lowering cache. A config change can select a different implementation even if every function is byte-identical.

## What to inspect

```sh
jq '{status, coverage, observation_coverage, changed_files, differences: .project.differences, routes: .project.affected_routes, locals: .project.locals}' web.json
jq '.project.graphs[1] | {indexed, resolved, unresolved, test_files, roots: (.route_roots | length), reachable: (.reachable | length)}' web.json
jq '.files[] | select(.status=="NOT_EQUIVALENT") | {path, entries: [.module.entries[] | select(.status=="NOT_EQUIVALENT")]}' web.json
```

The [application schema](../../parity-cli/application.schema.json) includes `project.graphs` in original and candidate order. Each graph maps runtime paths to source paths, requests, targets and diagnostics. Its Oxc scan covers static imports, re-exports and simple literal dynamic imports, including in JSX and TSX. Fully type-only statements are erased. Mixed import lists can conservatively retain dependencies. Requests are deduplicated by kind and specifier per module. An opaque dynamic request has an empty specifier and an unresolved diagnostic. CommonJS, framework-generated dependencies and computed imports can escape this graph.

- `route_roots` uses Next.js App Router filename conventions under `app/` and `src/app/`. `reachable` follows discovered edges from these roots. This is a source inventory. It cannot establish what a production build ships.
- `affected` starts at additions, removals, renames, byte changes and changes in import resolution, then follows reverse edges in the union of the two graphs. A configuration change seeds all source modules. A listed caller might behave identically. A missing edge can hide a caller. Verification still examines every file, including tests and unreachable modules.
- `test_files` counts conventional `.test.js` and `.spec.js` runtime paths. `indexed` counts sources whose requests could be read. Neither count measures semantic verification. Graph discovery allows 4,096 syntax units and 64 KiB per file, plus 100,000 requests per snapshot. Verification retains its stricter 2,048-unit limit.

## Complete JSX applications

When both root configurations explicitly select `"jsx": "react-jsx"` and bundler resolution, `project` attempts to link local TSX and JSX components automatically. The model compares **expanded host descriptors**, including button transitions, for every public component. A file can receive a verdict only after validation of its module and reachable value imports. The [isolated JSX pass](jsx.md) remains separate.

The [application suite](../../parity-cli/applications/check.py) assembles a small interactive app from the web app’s actual RegexGroupValue and two fixture modules. One page mounts two independent expandable matches. Run from the repository root with the [CLI prerequisites](../README.md#run), pnpm dependencies and Python jsonschema. Choose an unused evidence directory.

```sh
cargo build --release --locked -p parity-cli
python3 crates/parity-cli/applications/check.py --release --output /tmp/parity-views
views=/tmp/parity-views/linked-views
target/release/parity project "$views/original" "$views/rewrite" > rewrite.json
target/release/parity project "$views/original" "$views/mutant" > mutant.json
jq '.files[] | {path, status, exports: [.linked_jsx.entries[] | {name, pairs:.ir.reachable_pairs, clicks:.counterexamples[0].clicks}]}' mutant.json
```

The first comparison exits 0. It checks a direct setter against a functional update and an inverted conditional in the leaf. The second exits 1. The mutant removes the ∅ marker for an empty match. The leaf differs immediately, while the parent and page require opening a match. All three exports have witnesses even though the page and parent sources are unchanged. A different public export set, unresolved initialization or unsupported file prevents a whole-project pass.

### What the linker validates

- Use a self-contained root config without `extends`, compiler plugins, aliases for `react/jsx-runtime`, custom JSX settings or `outFile`. The recorded bundler resolution and standard automatic React transform are assumptions. Source pragmas containing `@jsx` fail closed. No loaders, server directives, bootstrap effects or package code are evaluated.
- Each JSX module has only direct, named, uppercase function component declarations exported by name or as a named default, explicit erased types, supported imports and empty statements. Local value imports must resolve to JSX components in this snapshot. Reject cycles, missing exports, side-effect imports, unmodeled runtime statements, namespace imports and re-exports. The only allowed external value imports are direct `useState` and `useMemo` imports from `react`. The static graph still counts these as external requests. The component linker records those bindings in `files[].imports` and assumes the standard hook runtime. No arbitrary package resolution is inferred.
- Pair the same runtime module and public export on both sides. Expand every local component reference in each snapshot separately. Primitive attributes and an optional single primitive child become immutable local slots before the child's own calculations. Omitted fields read as undefined. Reject special and inherited prop names. Assume ordinary data props and pristine Object.prototype. Import aliases and local names of default exports can change.
- Every static instance gets separate state and pending writes. Reindex its handlers in preorder in the expanded tree. Conditional descendants with state are rejected. Stateless descendants can be expanded under a choice because their computations are pure and total. No component identity, component boundaries or memo invocation count is observed. The [state relation and limits](jsx.md) apply to the entire expanded export. Each export allows 256 lowering steps summed over instances, 262,144 bytes of function spans, tree depth 32, four slots and eight click targets. Exploration has to close within 64 state pairs.
- The reasoning is by induction on the acyclic import graph. In each instance, substituting the caller’s evaluated fields preserves every scalar read. The instance’s state slots are disjoint from all other instances, so one handler updates exactly its own slots. The resulting expanded tree and transitions reduce the export comparison to the existing JSX solver obligation. Rust substitution and linking, the hook model, Oxc and Z3 are trusted. There is no independently checked Lean proof of this translation.

A linked observation is one exported component with all reachable paired states. See `files[].linked_jsx` with `linkage` equal to `closed-react-jsx-v1`. Each such observation consumes one of the 2,048 project observations. Pure non-JSX modules continue to use their scalar contracts. The snapshot digests bind both graphs, while the nested source hashes identify the two roots. Never reuse a root verdict based only on its source hashes. The application result covers public operations under their stated contracts. It makes no claim about browser events, DOM behavior, CSS, network access, bundler output, deployment or arbitrary external consumers.

## Finding changes inside a partial check

Read `project.differences` even when the overall result is `UNSUPPORTED`. Each entry has a runtime path, name and scope. Look up `files[].<scope>.entries[]` by path and name for observations, exact domains, assumptions, source byte ranges and replayed inputs.

| Scope        | What changed                                                          |
| ------------ | --------------------------------------------------------------------- |
| `module`     | An operation or primitive export under the linked module contract     |
| `isolated`   | A public declaration checked separately after linking failed          |
| `locals`     | A named function paired by local binding in an unsupported file       |
| `linked_jsx` | An exported component after expansion of local component dependencies |
| `jsx`        | A [JSX descriptor](jsx.md) constructed by a named function component  |

`project.affected_routes` intersects the affected set with route roots from either snapshot. This list includes potential consumers of all changes. It cannot show that a particular input reaches a changed function. An empty difference list can simply mean a change was outside the supported semantics.

### Isolated declarations

After the main checks, the CLI visits pairs of readable JS, TS, JSX and TSX sources with file status `UNSUPPORTED`, changed files first. Oxc parses each complete source with its own grammar. The scanner matches top-level named functions (including named default declarations) and single-binding `const` arrows. It skips already observed declaration pairs by comparing both byte ranges, even for renamed exports. Anonymous callbacks, nested functions, destructured parameters and JSX expressions are outside this pass.

The verifier assumes successful initialization, stable bindings and an isolated call at exact arity under the reported input contract. It can follow bounded pure helpers in the same file. It evaluates supported primitive `const` initializers in declaration order using the same IR interpreter as the linker. Initializers with unknown inputs, writes or unsupported operations provide no binding. References must resolve to the expected symbols. Imported runtime values are unavailable to this pass. Rendering, hooks, effects, module execution, function identity and callers are excluded. A counterexample describes the declared operation under these assumptions. Node replays validated IR and never loads the component.

`project.locals` counts additional declarations and primitive observations separately from application coverage. `scanned_files` includes files with no eligible names. `skipped_files` counts attempted source pairs blocked by parsing, selection or resource limits. See `local_diagnostic` for those failures and `locals.entries` for per-name results. Missing pairs, non-sources and unreadable inputs stay in the primary inventory. Limits are 32 names per side, 64 observations per pair, 1,024 additional observations per invocation and the shared 120-second scheduling deadline. Local results cannot change any file verdict, application status or exit code. The schema permits older reports without this index.

## Resolution contract

Trust a stable tree and a runtime that resolves each modeled request to the recorded target. The root configuration must be strict JSON, at most 64 KiB, with explicit `compilerOptions.moduleResolution` set to `bundler`. Disjoint wildcard prefixes such as `"@/*": ["./*"]` map to single root-relative targets. Relative imports support explicit JS and MJS paths and extensionless JS files or directory indexes. With both `allowImportingTsExtensions` and `noEmit` set to true, TS, TSX and MTS requests require an exact source path match. A similarly named emitted JS file cannot satisfy that request. An ambiguous file and index, a path escape, unsupported resolution options, external packages and missing modules fail closed. Only direct named and default imports can enter semantic linking. No candidate build scripts or configuration code execute.

The root configuration is metadata. Both hashes are retained in the snapshot manifests and `config_sha256`. A config change counts in `changed_files` even when the config is excluded from file coverage. If either root uses `extends`, inherited options are outside the snapshot contract. The configuration remains an unsupported file and prevents an aggregate pass. Local observations then assume the inherited options do not override the recorded resolution. Nested configurations, package export conditions, loaders, plugins and host transforms are outside this model. For exact ESM resolution without these assumptions use `app` or `check --against`.

Cross-check the candidate against the workspace TypeScript compiler from a trusted checkout with matching sources.

```sh
python3 crates/parity-cli/applications/resolution.py web.json apps/web
```

This script runs `tsc --traceResolution --listFilesOnly`, checks source and config digests and requires every claimed local target to match the compiler trace. It exits unsuccessfully on a missing or mismatched target. The trace format and the compiler are trusted for this diagnostic. TypeScript can resolve types differently from runtime code. The audit does not validate bundler output, missing edges, assumed runtime values or equivalence. Arbitrary reports cannot serve as proof artifacts.

## Compare the inventory with a Next.js build

Use a trusted checkout, a fresh production build of the candidate and the matching project report. Building a Next.js application runs application code. The separate audit only reads files. Never run a candidate build from an untrusted checkout in an environment with ambient credentials.

```sh
pnpm --filter web build
python3 crates/parity-cli/applications/next_manifest.py web.json apps/web > next.json
jq '{application_status, counts, missing_from_graph, missing_from_typegen, missing_from_manifest}' next.json
jq '.routes["/[locale]/tools/[slug]/page"]' next.json
```

The audit checks recorded candidate file digests, the root config and the snapshot manifest. It compares the source graph with page, layout and handler imports in `.next/types/validator.ts` and entries in `.next/server/app-paths-manifest.json`. It records both build file hashes. These checks assume trusted reports and a stable checkout. They cannot prove that the build is fresh, detect every unrecorded input or authenticate the generated files. The validator reader targets the observed Next 16.5 import syntax. Future format changes can cause gaps or rejection.

- `direct` matches a source entry to its emitted filename. `metadata_convention` and `asset_convention` are tentative matches based on filename conventions, including generated wrappers for Open Graph images. Competing candidates are `ambiguous`. Unmatched entries stay visible. None of these labels grant verification credit.
- `static_imports` follows recorded local edges from the matched source, including literal dynamic imports. The counts include the entry itself and may overlap between routes. They omit implicit layouts, framework-generated edges and unmodeled packages. `listed_in_affected` only indicates membership in the source impact report.
- A successful audit means inventory comparison completed. Check the gaps and the original application status. Only Parity's operation reports carry behavioral results.

At web revision `2e32ca6`, Next 16.5.0 generated 50 page, layout and handler type imports, all present in the graph. Of 55 build entries, 30 matched directly, 22 matched metadata conventions and one matched a static icon. The generated global-error and not-found pages remained unmatched. No conclusion about rendering follows from these counts.

## Reproduction and measurements

```sh
python3 crates/parity-cli/applications/check-web.py --project > emitted.json
python3 crates/parity-cli/applications/check-web.py --health-regression > changed.json
python3 crates/parity-cli/applications/check-web.py --clock-regression > clock.json
jq '.project | {differences, affected_routes}' clock.json
jq '.files[] | select(.path | endswith("/zone-converter.js")) | .locals.entries[] | select(.name == "isWorkingHour") | .observations[0].counterexamples' clock.json
```

All three checks currently exit 2. The first compares tracked web sources with isolated ESNext emission, carrying the root config into the output for resolution. The second changes the private conversion factor in a temporary copy of the health calculator from 7,700 to 7,000. The third changes `hour < 18` to `hour <= 18` inside the world clock. Both mutations leave the working tree untouched.

At web revision `2e32ca6`, the Git scan and emission comparison both covered 2,962 files. The candidate web graph indexed 2,847 of 2,941 source modules. The other 94 exceeded the dependency scan budget. TypeScript 7.0.2 agreed on all 7,254 local requests in the working tree. 2,529 requests remained unresolved. From 80 potential route roots, 2,437 paths were reachable in the recorded graph.

Eight modules verified completely. Across 29 modules, 35 primitive constants and 22 functions contributed 63 solver-verified observations. A further 22 isolated observations carry no application guarantee. The health mutation produced a confirmed difference in `caloriesForGoal(0, 1)` from 1,100 to 1,000. Thirteen paths including the changed module and the tools page were potentially affected. Rendering remains unsupported.

The additional pass scanned 2,607 pairs in both the Git and emission checks. Another 326 exceeded the syntax budget. It solver-verified 81 declarations across 69 files, including 27 declarations in TSX. All 94 additional return observations had identical lowered IR in the emission comparison. Another 3,482 declaration pairs or unmatched names remained unresolved. The clock mutation produced a solver witness at 18 (binary64 `4032000000000000`) for `isWorkingHour`, changing false to true. The graph flagged eight paths, including `app/[locale]/tools/[slug]/page.js`. The page itself remains unverified.

Single release CLI runs took 5.06 seconds against Git, 5.15 seconds against emission, 5.17 seconds against the health mutation and 4.94 seconds against the clock mutation. These measurements include the diagnostic pass and exclude TypeScript compilation and the separate trace audit. Linux AMD EPYC 9V74, four CPU quota, Rust 1.100.1, Node 26.13.1 and Z3 5.5.0. Rust tests were running concurrently. No persistent cache was used.

The [JSX pass](jsx.md) handles a subset of immutable destructured inputs separately. Other priorities include checking inherited configuration and workspace targets against build artifacts and expanding bounded indexing.
