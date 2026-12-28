# Checking application logic

To check a whole tree without picking functions, start with the [application graph CLI](../docs/api.md#gate-every-emitted-module). The [application integration tests](application_graph_cases.py) compile both sides of a shared-helper, JSX and effect rewrite. They exercise recovery, getters, method receivers and microtasks on Node and Bun, then use React and jsdom on Node to check cleanup during updates and unmount. They also mutate dependencies, await boundaries and build files to check rejection. Additional cases reverse an async export change, check an isolated entry beside unrelated broken imports, verify a fresh Ed25519 signature and reject a different key, policy, input manifest, source or pair of outputs. The [larger benchmark](../benchmarks/README.md#shared-continuations) keeps historical changes separate from controlled extractions.

| Goal                   | Starting point                                                         | How to read the outcome                                                       |
| ---------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Learn how proofs work  | [Two-file JSX tutorial](../docs/api.md#walk-through-a-jsx-proof)       | Inspect the binding, the caller path and what stays assumed.                  |
| See a real regression  | [Calculator example](#compare-a-live-function)                         | A changed threshold produces a concrete input and two results.                |
| Check a whole web edit | [Web gate](#gate-a-web-rewrite)                                        | A passing gate must cover every change in the selected tree under its policy. |
| Measure the verifier   | [Pinned comparison](#measure-progress-against-the-historical-baseline) | Unresolved changes are expected. Compare the same revisions and assumptions.  |
| Automate a check       | [JSON API](../docs/api.md#consume-a-report)                            | Validate the command's schema, scope, evidence and exit code.                 |

## Compare a live function

The [manifest](modules.json) points at nine live TypeScript declarations in eight web modules. A separate [subscription selector fixture](settings.ts.fixture) exercises two optional nested records. The [refactors](rewrites.ts.fixture) and [deliberate regressions](regressions.ts.fixture) stay outside the web app. No application source needs editing or copying.

Run from the repository root with [Parity prerequisites](../../parity-core/README.md#run), installed PNPM dependencies and Python jsonschema.

```sh
cargo build --locked --release -p parity-cli
health='apps/web/app/[locale]/tools/_tools/calculators/health-calculator/health.ts'
target/release/parity compare "$health" crates/parity-cli/applications/rewrites.ts.fixture --function bmiCategory
target/release/parity compare "$health" crates/parity-cli/applications/regressions.ts.fixture --function bmiCategory
python3 crates/parity-cli/applications/check.py --release --output /tmp/parity-evidence
```

The second comparison exits 1. The solver finds binary64 `4039000000000000` (25) where changing `<` to `<=` returns `"healthy"` instead of `"overweight"`. Use a fresh directory for each run. Omit `--output` to keep the results temporary. The suite exits unsuccessfully on a missing declaration, unsupported result, timeout, wrong evidence, changed behavior of a refactor, or missed mutation.

| Application declaration              | Refactor                                                             | Deliberate change detected                                    |
| ------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| Spotify `readNumber`                 | Drop a redundant typeof check and return early                       | A truthiness fallback loses negative zero                     |
| CSP reports `readLine`               | Split the range guard from the integer check                         | Finite fractional line numbers pass                           |
| Apple Podcasts `positiveInteger`     | Return early for negative safe integers                              | A strict lower bound drops zero                               |
| Aspect ratio `isValidSize`           | Reject nonpositive dimensions before checking finiteness             | Infinite dimensions pass                                      |
| Contrast `getApcaLevel`              | Group the thresholds into a decision tree                            | Magnitude 90 drops from body-preferred to body                |
| Health `bmiCategory`                 | Partition around 30, then classify each side                         | BMI 25 changes category                                       |
| Percentage `percentChange`           | Flip the guard and name the delta                                    | A negative starting value reverses the sign                   |
| Percentage `percentDifference`       | Replace an early return with a conditional expression                | A zero mean need not imply strict equality, e.g. false and +0 |
| Podcasts `getEpisodeDurationSeconds` | Read optional progress and delegate the fallback to two pure helpers | A saved zero incorrectly suppresses the episode duration      |
| Fixture `selectLimit`                | Move the nullish fallback into a helper                              | A zero limit incorrectly selects the default                  |

## Complete application

The suite also checks [checkout](checkout.ts.fixture), [pricing](pricing.ts.fixture) and the live percentage calculator as one strict TypeScript application. It compares emitted JavaScript, a [pricing rewrite](pricing-rewrite.js.fixture) and a deliberately broken library. The [application checker](../../parity-core/docs/application.md) must follow imports through both callers and resolve all eleven observations. This mode supports strict direction predicates. The isolated module check below retains its smaller grammar. Run `python3 crates/parity-cli/applications/check-web.py > web-build.json` for a separate full web emission coverage report after a release build. It exits 2 while unsupported files remain.

## Check record flow across a React refactor

After building the release CLI, run the four [record flow controls](record_flow.py) ten times against fixed Git snapshots.

```sh
python3 -B crates/parity-cli/applications/record_flow.py --output /tmp/parity-records
python3 -B crates/parity-cli/applications/record_flow.py --web --output /tmp/parity-records-web
```

The first command uses a three-file fixture and independently replays the recorded regression in Node with production React. The second adds the same three fixture files on both sides of the pinned 2,676-file web tree before making edits. It tests discovery and gate behavior at application scale. These are synthetic controls. They provide no evidence of production reachability or new historical file approvals.

| Change                                                                        | Expected gate result                                            |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Move private destructuring in a parent and child using local record producers | Both pass under default assumptions                             |
| Also hide the parent section                                                  | Parent HTML witness, child passes, exit 1                       |
| Route both records through an unknown transformation                          | Both blocked, exit 2                                            |
| Hide both sections                                                            | Child HTML witness, parent depends on the changed child, exit 2 |

Review `summary.json` for medians, commits and report hashes, and each trial's `runtime.json` for the paired call sites and observations. The regression uses a caller-selected input. The mixed case keeps the gate blocked when the parent difference cannot be isolated under both child implementations. The standard application suite runs one small iteration plus a separate [closed ESM test](initialization_cases.py) that follows a factory through a re-export, exercises both branches in Node and Bun and requires the default host to block.

## Measure progress against the historical baseline

Run this after building the release CLI in a trusted Linux checkout with Git history, the pinned compiler and Node, pnpm dependencies and Python jsonschema. Choose a new output directory.

```sh
python3 -B crates/parity-cli/applications/web_audit.py --output /tmp/parity-audit
```

[The audit](web_audit.py) compares all of `apps/web` at `7a3cf79aa607462cf73782ca5bc2a707d70b080a` and `c67459fc59bb23edbadb230d3e4129dc9e45e2db`. It cross-checks the pinned source snapshots, Git changed paths, schemas, exit codes, unique per-file verdicts and the route inventories. Each profile has its own raw report and a projection onto the union of each entry's local dependencies. A module shared by ten routes counts once in app coverage. The route view lists potential dependencies. It cannot establish production reachability, framework behavior or full route equivalence.

Read `summary.json` for the profile counts, assumptions, wall times, report hashes, remaining changes outside any entry and progress from 598 unresolved by default and 467 under four explicit flags. `default.json` preserves the native result. The default profile includes the reviewed PR gate witnesses and the two pinned component replays below. A reduction in unresolved changes can mean more known differences. Track the equivalent count separately. `four.json` measures a separate policy using array intrinsics, data props, Unicode 17 string intrinsics and global undefined. It has no influence on the default coverage. Exit 2 blocks unresolved work or an incomplete audit. Exit 1 requires at least one difference and no remaining unknowns under defaults. Only a complete default success exits 0. This historical measurement includes additions and removals. The PR gate separately enforces its web-only edit policy.

The default summary also checks the [JSX prop caller inventory](../../parity-core/docs/emission.md#prove-the-binding-move-for-a-particular-jsx-caller) against independent SHA-256 pins. For each pinned tree, TypeScript emitted all modules with the reported options. Babel parser 7.29.11 and traverse 7.29.10 inspected every module, resolved direct named relative imports of the twelve relocated exports, and enumerated their binding references. Each pin hashes sorted arrays of provider path, caller path, identifier start byte and exclusive end byte in compact UTF-8 JSON. The audit requires every reference exactly once across paired sites and gaps. It rejects missing or duplicate entries even when the counts look right. A pin authenticates this specific inventory only. Read `prop_callers.evaluation` by starting point. `from_bindings` uses a shared binding layout. `mapped_bindings` uses a checked slot map across changed modules and assumes corresponding read transitions. `caller_flow` derives config results across a changed caller path. `paired_values` assumes the field results already agree. The separate `prove-props` command checks the theorems in Lean. Pass `--require-arguments` immediately after the command name to block partial inventories, mapped bindings and paired-value matches. The `prop_callers.entry` counts distinguish paths with no fragments, paths needing explicit assumptions for earlier code and matches without a path. Use `--require-entry` in place of `--require-arguments` to additionally require a path from caller body entry without fragments at every site. This still assumes corresponding caller inputs, live imports and primitive transitions. Neither step establishes that these are all possible consumers of an exported component.

### What the pinned JSX proof establishes

The two pinned revisions produce 117 paired sites. The compiler lowers the config expression on both sides at all 117. The table separates the assumptions at the start of each proof from the stronger path evidence some sites also carry.

| Evaluation mode   | Sites | With complete `flow` | What the argument proof needs                                                            |
| ----------------- | ----: | -------------------: | ---------------------------------------------------------------------------------------- |
| `from_bindings`   |    40 |                   10 | Matching surrounding code and corresponding lexical reads                                |
| `mapped_bindings` |     8 |                    0 | A checked correspondence between slots in different modules and corresponding live reads |
| `caller_flow`     |     4 |                    4 | Corresponding arguments, imports and external operations                                 |
| `paired_values`   |    65 |                    0 | Matching field values and branch choices supplied by the caller                          |

Read `prop_callers.both_entries_planned` first. The compiler can construct both paths for 90 sites. It retains 42 paired paths, including 28 with fragments. Of the 14 with complete flow, four depend on shared zero-argument initializer behavior. They include the changed caller in `ios-app-switcher-sheet.js`. None of the new expression statement paths alone establishes a matched React effect.

`prop_callers.flow_blockers` counts the first failed check for each of the other 103 pairs. Start with the 27 missing paths and 25 mismatched capture layouts. The other checks stop at 25 unavailable input environments, 21 opaque fragments, three incompatible input lists and two incompatible actions. Addressing the first failure can reveal a second. Use the [diagnostic fields](../docs/api.md#find-the-first-caller-flow-blocker) to locate the affected side. A mismatch can represent a genuine behavior change.

For example, both button paths in `stock-detail-actions.js` include a hoisted async function and an iterator binding from `useState(null)`. They rely on corresponding hook behavior and stop before user interaction. The [flow policy](../docs/api.md#check-a-changed-caller) requires closed flow at every observed site. It still blocks this comparison.

Use `prop_callers.initialization` to inspect the separate prefix proof. Of 19 plans, ten have no remaining fragments, six have remaining fragments and three assume agreement of the intervening code. The other 98 lack a supported initialization plan. To require checked initialization with no unresolved steps, run [`prove-props --require-initialization`](../docs/api.md#walk-through-a-jsx-proof). No caller count changes a file verdict.

The [expression counters](../docs/api.md#diagnose-an-expression-gap) help locate the remaining assumptions. The audit records 187 assumed expression calls at 39 sites and 39 potential conversions. Across 23 sites it records 34 modeled closures with 38 deferred calls. Eight additional functions have allocation evidence only. Counts include earlier caller actions and both arms of a conditional. A callback created for an earlier sibling can occur again in a later path. The [callback walkthrough](../docs/api.md#follow-a-deferred-callback) explains which reads happen later.

Use `prop_callers.capture_layout` to count direct function declarations with checked lexical targets available for proof. The pinned audit finds 36 sites in 27 modules, including 23 sites in changed modules. Three have a full flow plan. The 36 sites collectively report 149 declarations with 463 local, 137 imported, 24 module and 73 global captures per side. Counts repeat declarations shared by several paths. A layout can coexist with `paired_values` or unmodeled statements. See [how to read a capture](../docs/api.md#check-a-closure-after-moving-its-caller).

Read `prop_callers.initializer_calls` for the per-site call count, distinct emitted provider paths and unresolved reasons. All 15 prefix calls at 12 sites have body plans in the pinned audit. Twelve use a guard that can throw, two use a nullish fallback and one forwards the result directly. These calls go through four local helpers to React. [Require linked calls](../docs/api.md#check-an-imported-initializer) to block unmodeled helpers. External operations and corresponding module state remain explicit assumptions.

The historical audit additionally emits two files.

- [Direct component witnesses](home_witness.py) in `home-witnesses.json` require the two approved dependency manifests, raw TypeScript output hashes and eight fresh Node processes. Each row of a two-by-two matrix fixes one historical dependency set including its i18n implementation. Each column supplies one version of the component. Both contexts make the candidate's `save-locale` available. The Cookie Store path never calls it. Production React DOM runs in jsdom with controlled Next and UI adapters. Both contexts must reproduce the same distinct pair of event sequences. Only the two previously unresolved components are classified as different. Their inclusion in another entry's dependency inventory says nothing about which visitors reach them. The normal PR gate does not run these historical fixtures.
- [Loader registration](loader_witness.py) in `loader-registrations.json` is a separate observation contract with **zero credit** in either comparison. The check recompiles and rehashes the reviewed modules at 20 matched sites in 17 files. A parser process collects static requests without executing sources. A separate permission-limited Node worker runs each raw module in a fresh QuickJS Wasm guest. Both sides get the same synthetic bindings. The React adapter delegates to the pinned production `lazy`, reads the uninitialized descriptor and supplies the stored callback as `newTarget` to [Reflect.construct](https://tc39.es/ecma262/#sec-reflect.construct). Ordinary functions permit construction and async functions reject it with TypeError. This depends on React's private descriptor layout. There is no invocation of the loader or claim of visible UI change. The [loader proof](../../parity-core/docs/emission.md#prove-lazy-import-callbacks) explicitly excludes this observation.

## Verify a shared helper and test production builds

With the full workspace installed, the release CLI, Lean, Python Playwright, Chromium on PATH and the network access needed by the Next font build, run the following from a trusted checkout.

```sh
python3 -B crates/parity-cli/applications/home_rewrite.py --output /tmp/parity-home-rewrite
```

This separate [positive control](home_rewrite.py) uses the second pinned revision as its baseline. It changes only the guarded nonempty string test in `lib/values.ts` from `value.length > 0` to `value !== ""`. It constructs a temporary Git commit and submits the whole tree to the ordinary PR gate. Look in `gate/runtime.json` for the solver result and `has-text.patch` for the proposed edit. The checkout remains unchanged.

The [Lean model](../../parity-core/proofs/HasText.lean) represents primitive strings as lists of UTF-16 code units, including lone surrogates. The shared `typeof value === "string"` guard short-circuits all other values, including boxed strings. For primitive strings, the built-in [string exotic length](https://tc39.es/ecma262/#sec-string-exotic-objects) counts code units, and strict equality with the empty string holds exactly at zero length. The kernel checks the abstract equation without axioms. The mapping from emitted source to these definitions remains trusted.

The command then stages two fresh Next builds using only reviewed sources and the fixed edit. It compares projected prerendered content, text and JSON-LD, visits all eight localized homepages, opens their language pickers and checks native, fallback and aborted persistence paths in Chromium. The aborted fallback is expected to stay in English on both sides. The comparison can preserve an existing bug. It does not validate arbitrary PRs, pixels, all interactions, server effects or deployment. A successful test run exits 0 with `TESTED_ONLY` at the production level. Read the solver, Lean and bounded page results separately. A reported production difference exits 1 and incomplete checks block with exit 2. This control has no effect on historical counts.

## Gate a web rewrite

From a trusted Linux checkout containing both commits, build the release CLI as above. Supply the approved base and the proposed merge as full object IDs. Use a fresh output directory. For example, to inspect a local two-parent merge at HEAD with the first parent as the approved base, run

```sh
python3 -B crates/parity-cli/applications/pr_gate.py --base "$(git rev-parse HEAD^1)" --candidate "$(git rev-parse HEAD)" --output /tmp/parity-pr
```

The [gate](pr_gate.py) takes no function names, domains or optional assumptions. It checks Git's whole-repository raw diff. It blocks empty patches, changes outside `apps/web`, additions, deletions, renames, submodules and mode changes. For eligible edits it inventories both entire web trees and runs [runtime verification](../../parity-core/docs/emission.md) including route attribution. It validates the schema, resolved commits, changed paths, per-file statuses, aggregate counts and exit code. Only a nonempty patch with every changed file classified as `PROVEN_EQUIVALENT` or `SOLVER_VERIFIED` passes. Exit 1 indicates a classified difference. Exit 2 blocks incomplete or out-of-policy comparisons, including mixed patches with both differences and unresolved files. Treat all other failures as blocked.

Read `summary.json` for the commit pair, time and verdict. If verification ran, use the recorded SHA-256 to identify `runtime.json`. Inspect its assumptions, evidence, scope and `selector_evidence.changes[].obligations[].counterexamples` where available. The gate compares the specified isolated TypeScript output under the default contract. Binding and emission identities depend on trusted analyses. A successful result leaves framework execution, builds, types, deployment and browser behavior outside its guarantee. Route attribution only identifies potential dependents. Run type checks, production builds and behavior-specific checks separately.

For [string export counterexamples](../../parity-core/docs/string-probes.md#confirm-a-module-difference), read the `string_replay` receipt and the per-file `replay` indices into `string_probes`. The gate checks the worker and interpreter hashes, the v2 receipt digest over all probe files, module pair, counts, distinct results and exact export indices against a fresh run. [Property access and fallbacks](../../parity-core/docs/string-probes.md#property-access-and-fallbacks) can expose or hide a match difference in the caller. A diagnostic by itself gives no coverage. Install the pinned root dev dependencies and rebuild the release CLI when the embedded worker changes.

The [private binding rule](../../parity-core/docs/emission.md#proving-a-private-destructuring-move-from-its-callers) verifies moves between parameter and local object patterns when every call supplies a fresh literal with all requested fields, directly or through a [verified record producer](../../parity-core/docs/emission.md#record-return-summaries). Inspect `closed_binding_rule` and each `closed.sites` pair. The gate checks key coverage, corresponding calls, ranges and digests. Public exports still require a separate data props contract.

The [guarded call rule](../../parity-core/docs/emission.md#inferring-an-argument-type-from-every-private-call) infers a primitive argument domain at a private helper under the default runtime policy. The gate checks the call evidence, emitted digests and selected branch. No application-level assumption is added. Run [guarded_cases.py](guarded_cases.py) through the regular application suite for independent TypeScript emission, Node and Bun effects, blocked escapes and tampered evidence.

For a [returned RegExp match](../../parity-core/docs/emission.md#replaying-a-returned-regexp-match), run `target/release/parity emission --runtime before after` on two directories. The default and `--assume-regexp-intrinsics` modes can return `capture_replay`. Look for the export, UTF-8 byte ranges (end exclusive), literal text and flags in each change's `replay`. Call the export once in each fresh module with `String.fromCharCode(...replay.input)`. Compare null or the index, input, full match at `values[0]`, up to 16 numbered captures and ordered named groups with ASCII identifier names. Strings use UTF-16 code units. An empty groups list represents undefined groups. The gate checks the worker and row digests, input slices and capture consistency. [Capture tests](capture_cases.py) independently replay the reviewed cases in Node and Bun and check tampering. Matching samples never close an unresolved change.

The default comparison checks [RegExp arguments](../../parity-core/docs/emission.md#observing-a-regexp-through-an-ordinary-receiver) with caller-owned methods and [RegExp receivers](../../parity-core/docs/emission.md#observing-a-regexp-receiver-through-exec) with a caller-supplied replacement for `RegExp.prototype.exec`. The gate checks the v2 receipt, caller mode, row digest, opposite token indices and worker digest. The pinned pair yields 20 own-method differences and one exec override. The latter distinguishes `quoteBash("a")` under the default policy. With standard RegExp methods the same edit passes the direct RegExp rule. There is no evidence that the application replaces this method.

For [RegExpExec through string methods](../../parity-core/docs/emission.md#following-regexpexec-through-string-methods), inspect `regexp_exec_replay` and the linked change rows. The default policy permits the caller to replace `RegExp.prototype.exec`. Each witness binds exact arguments, dependencies and two distinct escaped tokens. A difference under this caller says nothing about production use of overrides. All optional intrinsic policies disable this replay.

For [inherited RegExp property reads](../../parity-core/docs/emission.md#observing-a-regexp-property-read), inspect `regexp_get_replay` under default assumptions. The witness uses the same caller-installed getter on each side and records which private object escaped. Compare the predicted Unicode flag at each site with `escaped_unicode`. The counterexample applies to that accessor environment. The [ordering tests](regexp_get_cases.py) exercise direct and symbol properties on Node and Bun and independently check the pinned Lean rule.

For [async iteration](../../parity-core/docs/async-probes.md#replaying-the-emitted-module-graphs), inspect the default profile’s `async_iteration_replay` receipt. Each confirmed row gives the raw graph bindings and six event traces for every matched export. The gate checks the provider, control root, input, clock schedules, rejection identities and worker digest. The `batch_checks` forecast and React caller projections alone earn no coverage.

For [static loading](../../parity-core/docs/emission.md#replaying-a-denied-static-module-request), inspect `loading_replay`. Both roots must link in their own and a shared dependency context. A denial limited to one direct request must then reject exactly one side with the host's private token. The worker never evaluates a module. The default gate can distinguish request additions even when [closed initialization](../../parity-core/docs/emission.md#closed-synchronous-initialization) separately proves equivalence with infallible loading.

The [shared host](../../parity-core/docs/emission.md#external-imports-under-a-shared-host) can also supply synthetic external modules. The [v4 receipt](../../parity-core/docs/emission.md#bounded-loading-batches) records the ordered trials, synthetic counts, resource limits, input digest and confirmed cases for each independent worker. Read each witness's `providers` table to see the exact host used for both versions. These witnesses say nothing about whether the production loader would deny that request.

The same receipt covers [function properties at linkage](../../parity-core/docs/emission.md#observing-an-instantiated-function-export). A `function_replay` change records the exported name, declaration inputs and observations from fresh links under both dependency snapshots. Look for differing function names, lengths, intrinsic prototypes or own prototype presence. These results concern the linked namespace before evaluation. They make no claim about the function body or browser reachability.

The pinned historical comparison under defaults has 1,066 equivalent, 264 distinguished and 324 unresolved changes in the native report. Ten differences are static HTML witnesses from single modules. Another 47 persist under both linked provider graphs. Thirty use literal host changes and 17 use [parameter binding discovery](../../parity-core/docs/emission.md#finding-component-inputs-from-parameter-bindings). These distinguish concrete component calls under the recorded renderer. Four pairs exceed 8,192 UTF-8 bytes. Twelve of these witnesses need [function entry checks](../../parity-core/docs/emission.md#distinguishing-module-suspension-from-function-entry), including two with [default parameters](../../parity-core/docs/emission.md#checking-parameters-before-a-body-guard). Production caller reachability remains open. One earlier witness uses a predicted RegExp property read. Another 28 distinguish escaping tokens from inherited exec getters after initialization. One requires returning the captured intrinsic on the first read. Four require an ordinary object argument in the recorded search. One additional caller distinguishes callback names by replacing an array prototype method. The 132 linkage witnesses include 126 request denials and six function differences. Of the six, four change function kind and two change length. One additional trial failed its unrestricted link control and earns no credit. Two Promise witnesses and one mounted interaction corroborate existing differences. Three supplemental witnesses add new coverage. This leaves 321 unresolved with 267 distinguished. The separate four-assumption comparison has 1,206 equivalent, one distinguished and 447 unresolved. Of the 321 open under defaults, 110 have equivalence evidence only with additional assumptions. The other 211 remain open in both profiles. Both audits block.

The historical `apps/web` scope fixes dependencies outside the tree. The two commits share a lockfile but differ in workspace package sources. A package-level check must resolve the exports against each revision, compare actual emissions, then account for module initialization and live bindings. Treat unresolved imports as blockers for rendering. Syntactic references alone establish neither execution nor a difference.

For [callback name observations](../../parity-core/docs/emission.md#observing-a-callback-through-its-name), inspect the `linked_callback_replay` receipt. Each witness records the shared array input policy, own or inherited method installation, descriptor names and the private token labels. This caller falls outside the optional array intrinsic contract.

For [linked RegExp calls](../../parity-core/docs/emission.md#following-an-inherited-exec-getter-through-linked-calls), inspect the `linked_exec_replay` receipt. Each v3 witness records the argument list, both dependency graphs and the ordered Unicode bits in forward and monitored reverse order. The caller-installed getter returns the saved intrinsic for `forwarded_unicode` and throws a private token on the next read. Only the last bit may differ between roots. Check `escaped_unicode` for the pair of token identities. When present, `record_input` identifies the single own property and where the search found that name. A discovery site gives no assurance of reachability.

For [linked render differences](../../parity-core/docs/emission.md#distinguishing-jsx-roots-with-linked-dependencies), inspect the `linked_render_replay` receipt. Each v5 witness binds the original emissions, provider graphs, concrete props and unequal HTML. Check the first differing UTF-8 byte and both SHA-256 digests against the full strings. Each string is limited to 32 KiB and the compact JSON pair to 128 KiB. Both roots must produce their respective results under each set of fixed providers. A change in a dependency alone cannot discharge the root.

For [static HTML differences](../../parity-core/docs/emission.md#comparing-static-html-from-jsx), inspect the `static_render_replay` receipt and the matching rows in `changes`. Each witness supplies the export, concrete props, repeated rendered strings and first unequal UTF-8 byte. This checks the component on one input. A matching output cannot close a change. The `host_changes` diagnostics remain available independently.

For [JSON-LD JSX changes](../../parity-core/docs/emission.md#distinguish-returned-jsx-from-server-html), read the `descriptor_replay` receipt. A per-file `replay` records the named export, concrete argument and distinct channels observed in the returned React elements. The gate checks the zero-based `match` against `script_checks.analysis.matches`, both module digests and the worker. A component can fail substitution while its server script content separately passes a Lean check.

A [namespace replay](../../parity-core/docs/emission.md#observe-module-namespace-keys) checks for a changed set of export names using a static namespace import and `Object.keys`. Inspect the per-file name lists and linked dependency hashes. An exported name can disappear even if the application's current callers no longer use it. There is no positive verdict from a matching list.

When an unresolved patch contains one of two [reviewed CSP changes](../../parity-core/docs/emission.md#check-the-csp-collector-as-a-stateful-route), the gate can also return `route-witnesses.json`. Check its SHA-256 against `route_witnesses_sha256`. In that case `native_status` and `native_coverage` retain the raw result. The summary's `coverage` moves only individually replayed differences from unresolved to different. The grouped console and synthetic RegExp cases have different preconditions. Inspect `hosts`, `runs` and `counterexamples` before interpreting them. No successful replay can turn a failed gate green. Unreviewed input never runs in this harness.

For two [reviewed Promise migrations](promise_witness.py), inspect `promise-witnesses.json` and `promise_witnesses_sha256`. Both source and emitted pairs, the sole matched Oxc registration site and the candidate helper must match the forward migration pins. A fresh permission-limited Node process runs each side and mode under CPU, memory and elapsed time limits. The same helper is available on both sides. The original has no imports. The candidate imports the helper. The witness applies only to the caller and gives no credit for an added helper. The harness accepts only the reviewed outputs. Synthetic registration diagnostics alone never change coverage.

The [host](promise-witness.mjs.fixture) supplies an image worker callback or a translator session and observes delivery or cleanup. With an ordinary Promise the samples agree. On a genuine same-realm Promise with an own `then` property, a direct method call invokes it. Under the [ECMAScript Await operation](https://tc39.es/ecma262/#await), PromiseResolve can reuse the Promise with the same intrinsic constructor and PerformPromiseThen attaches reactions internally. A forwarding method exposes the skipped call. A throwing method changes the worker's reply and the translator's destruction. The translator test installs the method after a successful translation. These are direct API counterexamples in a controlled environment. They establish neither a browser failure nor equivalence in the ordinary cases. The two witnesses together with CSP can only classify previously unsupported files as different. Unknown edits continue to block.

The [Parity workflow](../../../.github/workflows/parity.yml) opts in with the `parity` PR label. It checks the event's base and head against the synthetic merge parents, builds the verifier from the base, reads candidate blobs without checking them out and retains evidence for seven days. It needs a base containing the gate. Trust the runner, workflow definition, Git configuration, base checkout, installed tools and dependencies. Re-run against a fresh merge when the base advances. A skipped job supplies no evidence. Enforce workflow integrity, label policy, required checks and the approved base independently in protected CI. No branch protection is configured by this script.

To exercise the [six positive and negative controls](../../parity-core/docs/emission.md#reproduce-the-six-acceptance-checks) on the pinned full web tree, run `python3 -B crates/parity-cli/applications/web_gate.py --output /tmp/parity-controls`. This command tests the verifier itself.

## Build a verified web patch

```sh
python3 -B crates/parity-cli/applications/batch_gate.py --output /tmp/parity-web-batch
```

Use the release CLI, full Git history, the shared pinned pnpm install, Python with jsonschema and a fresh output directory. The production build needs its font assets. The command runs project tools and Next in temporary directories. It accepts only the trusted historical pair `7a3cf79aa607462cf73782ca5bc2a707d70b080a` and `c67459fc59bb23edbadb230d3e4129dc9e45e2db`. All changes outside `apps/web` are excluded. Builds use the original workspace packages. Never execute arbitrary submissions in this environment.

**Exit 0 covers only the generated patch** under the runtime report's default assumptions. The original comparison stays blocked. Read `verdict.json` before using `batch.patch`. Exit 2 or a missing verdict means inconclusive. A build cannot establish browser behavior, type-level API compatibility for external clients or deployment readiness.

1. `history.json` compares the complete trees through the [native runtime checker](../../parity-core/docs/emission.md). Match both input hashes, the changed-file set and each source digest. Select only paired changes at the same path with `PROVEN_EQUIVALENT` or `SOLVER_VERIFIED`. Testing and diagnostics never promote an edit.
2. `search.json` and `types-*.log` record the workspace typechecks. Start with all eligible files. Restore original files at compiler error or related declaration locations. If these locations are unchanged, ask TypeScript to resolve imports from failing files. Test groups of edited dependencies using one bit of their sorted one-based index at a time. A disappearing diagnostic suggests a provider. Ambiguous signals may defer multiple files. These trials guide selection only.
3. Retry deferred edits individually while the budget permits. Every proposed set must pass a final typecheck. The search uses at most 32 checker invocations of up to 120 seconds each, with at most 256 candidate imports per group search. A stalled search, unexpected compiler exit or empty set blocks success. This greedy process has no maximality guarantee.
4. Construct a binary-capable Git diff and reapply it to a clean baseline. Require exact file membership and contents. `batch.json` rechecks the entire result. Require unchanged scope, compiler, assumptions, evidence methods and hashes for all selected changes and zero unresolved changes. Build a fresh project from the patch result with separate Next type generation, nonincremental `tsrs --noEmit` and production compilation. Check tracked web inputs again after the build.
5. `parity.web-batch.v1` separates `selected`, `type_deferred` and `blocked` paths. The last group stays in `history.json`. Each deferred entry references the zero-based search run and any retry. The verdict binds the two reports, Git patch, type logs and build logs by SHA-256. Treat this as a local record from a trusted runner. Reproduce it from the pins to validate results independently.

An initial run started with 1,066 eligible edits among 1,654 changes. It kept 1,050 after 26 typechecks, with 16 type deferrals and 588 blocked paths. The 2,668-file patch comparison had 731 identical emissions, 317 structural edits and two solver checks. The historical union has eight additional paths. The full run took 145 seconds on Linux x86-64 with a four-CPU quota on an AMD EPYC 9V74, Node 26.13.1, TypeScript 7.0.2 for emission, tsrs 0.20.1 with TypeScript 7.1 beta for typechecking and Next 16.5.0. These are observations from one run.

## Production text encoder check

Reproduce a historical ROT13 regression from automatic discovery to the English text encoder. Use the trusted `apps/web` tree `3b770303` with full Git history, its pnpm install, Chromium, Python Playwright, Lean 4.36.0 and the release CLI. The Next builds need access to their font assets. Use a fresh output path. This runner executes the two pinned historical applications and a fixed one-literal repair in temporary directories. Keep arbitrary submissions out of this environment.

```sh
python3 -B crates/parity-cli/applications/rotation_gate.py --output /tmp/rotation-check
```

- `history.json` compares the entire web tree against `7a3cf79aa607462cf73782ca5bc2a707d70b080a` with default assumptions. It must link a [string witness](../../parity-core/docs/string-probes.md) through the unchanged switch to the argument of `succeed`. The default checker also requires an independent QuickJS replay of the emitted provider. The module is different. Reachability and the remaining dependencies of the dynamic route stay open.
- `before`, `after` and `repair` hold production build manifests, browser traces and screenshots. On `/tools/text-encoder` select ROT13, fill "ſ" and click Swap. The candidate at `c67459fc` shows "n" then "a". The original preserves "ſ". The twelve observations per build also exercise K, ASCII, mixed text, supplementary characters and ROT47. The repair must agree on every step. Browser agreement is `TESTED_ONLY`.
- `isolated.json` compares two copies of the candidate web tree. Only the provider differs, with the historical file on one side and `repaired.ts` on the other. [String intrinsics](../../parity-core/docs/emission.md#ascii-letter-replacement) are explicit assumptions here. `letters.json` separately checks the abstract scan theorem. Neither check discharges the actual historical edit.
- The expected `verdict.json` reports `NOT_EQUIVALENT` for the historical schedule and exits 1. A missing witness, failed control, stale pin or execution error gives `INCONCLUSIVE` on stdout with exit 2. The routine suite checks the matcher, evidence and mutations without building the production apps.

## Production choice checks

The [choice runner](../../parity-core/docs/emission.md#exercise-the-production-choice-controls) combines a source-bound Lean check with browser samples for ten English tool pages. Run it only on the trusted historical fixture. Use the pinned web checkout with Chromium, Python Playwright, full Git history and the release CLI.

```sh
python3 -B crates/parity-cli/applications/choice_gate.py --output /tmp/choice-check
```

Read `proof.json` for all listed abstract models and `verdict.json` for the browser observations. The first historical run visited every transition of the first group on ten tools using pointer, Enter and Space. Each build took 294 actions. Agreement is `TESTED_ONLY` and exits 2. This cannot approve the app. The routine application suite runs proof regeneration, tampering, provider change and trace checks without production builds.

## Production Aspect Ratio check

Use the trusted historical checkout, full Git history, the workspace install and Parity prerequisites including Lean 4.36.0, Z3, Python jsonschema, Playwright and Chromium on PATH. Build-time fonts require network access. Run from the repository root and specify a fresh output directory outside the application.

```sh
cargo build --release --locked -p parity-cli
python3 -B crates/parity-cli/applications/scale_gate.py --output /tmp/parity-scale
```

The runner compares the original `7a3cf79aa` and the web tree at `c67459fc5`. A third Next build uses the reviewed candidate with one controlled edit to the width calculation. The test changes rounding to floor. The harness rejects a different starting file by SHA-256. These temporary builds use the installed workspace dependencies. Run only against the reviewed sources. This harness cannot safely execute untrusted PRs.

Read `verdict.json` in the output directory. The following evidence has distinct scopes.

- `runtime.json` is the default whole-tree comparison. The calculator, parent component and number input have identical TypeScript emission in the pinned pair. The selector, copy row and shared color module remain unresolved. The app still blocks.
- `forms.lean` and `proof.json` bind the [abstract form theorem](../../parity-core/docs/emission.md#interleaving-edits-and-selection) to the listed controls. The site index in `links` identifies the calculator instance. This theorem requires identical data updates and output functions. Changing a calculation can violate that premise even when every button behaves identically.
- `candidate.json` and `floor.json` compare all exports of the two calculator variants with the baseline using explicit numeric intrinsic and immutable record assumptions. The solver checks each scaled dimension separately, including primitive conversion and signed zero. These conditional results do not establish the assumptions on actual React objects. In particular, the solver models frozen null-prototype records. The real calculator constructs ordinary object literals. The native witness is replayed on the checked IR in Node.
- Each build gets a fresh Chromium context in English and UTC. A fixed sequence of 57 edits, swaps and clicks includes each axis, empty and zero fields, ties, and size changes. Observe the initial state and each subsequent state after two animation frames. Compare button labels and pressed values, numeric field labels and input strings, and the scaled-size button text or absence. Browser requests are restricted to same-origin GET and HEAD. Clipboard behavior, other outputs, timing, error paths, untested locales and arbitrary event delivery remain outside this comparison.
- The independent reference uses integer quotient and remainder for this small input set. It substitutes 16 by 9 for invalid source dimensions and hides invalid results. Positive inputs are integers at most 65,535. Reducing the ratio by its GCD preserves the exact fraction. Products fit in 32 unsigned bits. A non-tie is at least 1/(2 × 65,535) from a half integer, larger than the maximum rounding error for binary64 division at this magnitude. Exact half integers here are representable. This reasoning does not generalize to arbitrary binary64 inputs.
- The first edit changes the width target to 8. In the original 16 by 9 ratio the result is 8 × 5. The controlled edit produces 8 × 4. See `before/rounding.png`, `after/rounding.png` and `floor/rounding.png`. Require a reproduced control and the complete scheduled histories. The browser witness and the native witness can use different inputs.

A sampled match produces `TESTED_ONLY` with exit 2. A historical browser difference produces `NOT_EQUIVALENT` with exit 1. A missing verdict, `INCONCLUSIVE` or any unexpected exit blocks approval. The rounding control is reported separately. The routine application suite exercises the model, comparison and mutation logic without launching Next.

## Imported calculator arithmetic

With full history, the workspace install, Python jsonschema, Node, Bun, Z3 and a release build, run the following from the repository root.

```sh
python3 -B crates/parity-cli/applications/product_gate.py --output /tmp/parity-products
target/release/parity project /tmp/parity-products/baseline /tmp/parity-products/swap --assume-immutable-records --assume-stable-math
```

The first command runs all cases. The second command repeats the positive refactor with the local CLI. Use a fresh output directory. The runner checks the four Git blob digests before extracting reviewed declarations. It records the original UTF-8 byte ranges and retains the actual relative import and decimal precision constant. This manual selection is part of the trusted boundary. Automatic project discovery and linking apply within the two resulting modules. The [stable math contract](../../parity-core/docs/architecture.md#stable-math-contract) and immutable record contract apply to all comparisons. No TypeScript annotation supplies a domain.

Read `summary.json` alongside the detailed JSON for each comparison. Historical means `7a3cf79aa` to `c67459fc5`. The swap changes one product in the width calculation and one in the imported rounding helper. Require the helper and both of its callers to have changed IR. Each successful run covers 13 return observations across seven calculator functions and one helper. The divide-first control must produce a Node-replayed difference. Separate TypeScript compilation and Node and Bun execution test four outputs per variant, including a floor mutation in the helper. For example, the width target 3.3 on a 3 by 5 ratio produces 6 before and 5 after dividing first.

The calculator also exports two lookup tables, nearest-ratio search, formatting and simplification. The runner omits them and the rest of the color library. It assumes successful initialization and stable bindings. The full color module has changed regexes and a contrast calculation. These checks cannot close its whole-tree obligation. The routine CI suite exercises imported products, policy isolation, signed zero, opaque SAT results and concrete replay without requiring historical Git objects.

On Linux x86-64 with an AMD EPYC 9V74, four CPU quota, Rust 1.100.1 release and Z3 5.5.0, the linked swap took 270 ms and the divide-first control 255 ms in one run. For the solver comparison, use the original unsliced calculator file and a copy of the candidate with only `width * ratio.height` swapped. Run `parity compare before.ts after.ts --assume-immutable-records --assume-numeric-intrinsics` in fresh processes and inspect the height observation of `scaleToWidth`. All three runs at `9674b5169` exhausted the 512 MiB solver budget (2.70–3.52 s). Five runs after product sharing verified the observation in 11.84–14.05 ms of solver time (median 12.49 ms). Other exports still block that unsliced module. These timings include solver process startup and exclude compilation.

## Partial rollback experiment

Run the [controlled JSX gate](web_gate.py) separately. For the historical homepage and CSP report collector, use a trusted checkout with both pinned commits, the pinned web tree, Node 26.13.1, the workspace dependencies, Linux prlimit and Python with jsonschema. Use a fresh output path outside the app.

```sh
cargo build --release --locked -p parity-cli
python3 -B crates/parity-cli/applications/repair_routes.py --output /tmp/route-repair
```

The expected exit is 2. Require a completed `verdict.json` using `parity.route-repair.v1`. A missing verdict or `INCONCLUSIVE` means the experiment failed. Both native application verdicts remain `UNSUPPORTED`. This command never edits the checkout. It reads `7a3cf79aa` and the web tree from `c67459fc5`, checks the live comparison snapshot, and proposes edits in temporary directories only.

- Discover unresolved and differing changes in the two local dependency inventories. Omit the added save-locale server action from the temporary proposal. The six paired files are limited to 64 KiB and 2,048 lines each. Enumerate subsets of at most eight line edits per file, splitting inserted import lines. Skip restored linter directives, exact source reversions, unchanged proposals and an unused React namespace import pattern. The search accepts at most eight files and 32 MiB of aggregate trial inputs. A parser filter discards malformed proposals. The verifier may replay matching exports in isolated QuickJS guests. No trial app is launched.
- The first successful trial per file in order of increasing restored edits and then source position wins. Only identical emission, comment identity or [inter-property comment layout](../../parity-core/docs/emission.md#comments-between-object-literal-properties) qualifies. These local checks guide search only. The proposal must pass a separate whole-tree recheck at real paths with the same assumptions, compiler, expected snapshot, unchanged unrelated rows and the original local dependency sets for both entries. Check the two full reports in `runtime.json` and `repair-runtime.json`.
- Inspect `sources.json` and `selected` in the verdict. Each restored range is a pair of half-open, zero-based line intervals in original and candidate order. This bounded search has no global optimality guarantee. The included sources are review data. The harness executes only the three explicitly pinned CSP source and emission sets. It replays 1,734 sequential POSTs each, requires the historical subscriber and console-group differences, and checks exact agreement of observed results for the proposed repair. See `requests.json`, `grouped.json` and the three trace files. These samples exclude production transport and concurrency.

Before receiver dispatch replay, the historical native comparison had 580 unresolved changes and eight differences. Restoring behavior and omitting one addition left 574 unresolved and seven differences in a **different** comparison. The trial closes 14 changed homepage modules and six CSP modules with one shared module, under the default emitted-ESM contract. This provides no evidence of whole-app equivalence, browser behavior or release readiness. The proposal reintroduces policy violations including console calls, direct cookie writes and raw HTML insertion. Keep the app gate blocked.

## Project resolution

The same suite checks a three-file session timeout with an alias, an extensionless import and a derived constant. It requires agreement with TypeScript resolution, accepts the equivalent 300,000 ms initializer and detects the 300,001 ms regression in both unchanged callers. The [project guide](../../parity-core/docs/projects.md) covers reproducing the full web scan, compiler cross-check and temporary health calculator mutation.

The suite also reads the live world-clock TSX file, rewrites the comparisons in its private `isWorkingHour` helper and changes the closing boundary in a second copy. The rewrite must verify under the default input domain and the regression must produce a replayed witness at 18. Both files must remain unsupported at module scope. To run the regression against the entire web tree use `python3 crates/parity-cli/applications/check-web.py --clock-regression > clock.json` after a release build. This intentionally exits 2.

The suite exercises the [Next.js inventory audit](../../parity-core/docs/projects.md#compare-the-inventory-with-a-nextjs-build) using a small project and generated manifest fixtures. It checks missing and ambiguous mappings and rejects stale files and duplicate keys. Production build comparison is a separate local command for trusted checkouts.

The [JSX checks](../../parity-core/docs/jsx.md) compare two forms of a conditional component, confirm a string mutation and cross-check descriptor construction against the TypeScript JSX emitter. The only emitted code executed is a fixed synthetic fixture from the test suite. To exercise an empty-string regression on a temporary copy of the live caption preview, use `python3 crates/parity-cli/applications/check-web.py --jsx-regression > changed.json`.

## Automatic selection

The runner also typechecks and emits the [playback fixture](playback.ts.fixture) with strict TypeScript. It compares the source and output directories and checks the module against the emitted code, [rewrite](playback-rewrite.js.fixture) and [regression](playback-regression.js.fixture). All three exports must pass on emission and rewrite. The regression must change exactly the reducer’s `playing` field and the first preview element. The live percentage calculator is a coverage test. Four exported functions verify against the build. The two functions that compare string directions remain unsupported and the module must exit 2. These checks supply no function names. See [build checks](../../parity-core/docs/modules.md).

## Focused checks

For each live declaration the runner first uses the workspace TypeScript compiler to emit ESNext JavaScript with no type checking or import resolution. Parity requires identical lowered IR and Z3 UNSAT for that pair. The runner then requires Z3 UNSAT for the refactor and at least one concretely replayed difference for the regression. Finally it checks the result schema, hashes and byte ranges. The workflow runs this suite on Parity changes and when the selected modules change. A product change that intentionally alters behavior needs review of the corresponding examples.

No run supplies a domain. Each scalar independently ranges over binary64 numbers, booleans, null and undefined. Even `unknown` parameters exclude strings, objects and other unmodeled values. Seven primitive examples explicitly assume pristine numeric intrinsics. The podcast duration and subscription selectors use the [immutable-record contract](../../parity-core/docs/records.md). The fixture has no compiler-emission check, giving 29 focused comparisons. The observation is the result of an isolated, exact-arity call. Module initialization, storage, networking, user interface state, live exports and actual caller contracts are outside this check. No test executes arbitrary source files. Node replays the validated IR. Both sides share Oxc and Parity lowering, so agreement after TypeScript emission is a differential check and cannot rule out shared frontend bugs. These are solver results and witnesses. Existing Lean certificates cover a separate grammar.

## Historical primitive measurements

On an AMD EPYC 9V74 x86-64 Linux container limited to four CPU equivalents and 16 GiB, a release run on the application sources at `68aa9cd` used Rust 1.100.1, TypeScript 7.0.2, Node 26.13.1 and Z3 5.5.0. Medians across the eight different declarations were 55.84 ms for emitted JavaScript, 67.75 ms for refactors and 92.23 ms for detecting regressions. Each comparison starts a fresh CLI. These are single-run `duration_ms` values including parsing and tool subprocesses, excluding the outer Python harness, TypeScript compilation and CLI startup. The sample describes these selected functions only. It estimates neither repository coverage nor sustained throughput.

### Public package entry checks

Run `python3 crates/parity-cli/applications/check.py --release` after building the release CLI. [The package cases](package_resolution_cases.py) use native Node imports with multiple condition sets to check a live counter through aliases in both directions. They also check missing and changed branches, export swaps, added subpaths, changed JSX output and evidence mutations. See [the supported resolution rules and pinned package comparison](../../parity-core/docs/emission.md#patterns-and-ordered-conditions). Package results stay separate from the web gate.
