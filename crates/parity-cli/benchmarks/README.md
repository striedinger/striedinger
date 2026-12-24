# Parity benchmarks

## Compiler and boundary coverage

Build the release CLI and run `python3 crates/parity-cli/benchmarks/boundaries.py /tmp/parity-boundaries 3` from the monorepo root with an unused output directory. The [harness](boundaries.py) starts fresh processes, includes compilation and JSON output, checks snapshot stability and saves the raw reports and median wall times. Compare source and emitted file totals separately from site counts. The workspace case also reports just the original app sites so adding packages cannot inflate that comparison.

### Package resolution in v16

Use Python 3.11+ from the monorepo root. Run `python3 crates/parity-cli/benchmarks/packages.py` to list archive filenames and registry URLs for the benchmark pins. Supply those archives in `$ARCHIVES`. The helper verifies each SHA-512 against the checked-out pnpm lockfile before extracting JavaScript and JSON into a fresh directory. It also copies the workspace development manifest. The workspace patches for these packages affect declarations only.

```bash
d=$(mktemp -d)
python3 crates/parity-cli/benchmarks/packages.py "$ARCHIVES" "$d/packages"
ui="$d/packages/@base-ui/react"
target/release/parity verify --root apps/web --application --packages packages \
  --dependency "$d/packages/cnfast" \
  --esm-interface "$ui" drawer --esm-interface "$ui" menu \
  --esm-interface "$ui" alert-dialog --esm-interface "$ui" select \
  --package-snapshot "$d/packages" --react-runtime "$d/packages/next/dist/compiled/react" \
  --react-events --standard-globals --standard-collections --browser-globals \
  --bundler-urls --node-builtins --closed-jsx --closed-collections \
  --framework-startup --deferred-loaders --require-initialization > "$d/report.json"
jq '{status, module: .coverage.sites.by_kind.module, sites: .coverage.sites}' "$d/report.json"
```

The expected exit is 1. Compare with the same command without `--package-snapshot` on `a534ccc`. Check that source and emitted snapshot identities agree, and compare checks by module and request index. Only the [module contract](../docs/application-contracts.md#verify-package-and-asset-links) gains coverage. Count any remaining violations and unsupported sites against the original denominator.

The v16 run at `20d3966` used six rotations of three release commands on the same checkout. Each sample launched a fresh CLI, compiled the TypeScript, checked the application and produced JSON. The filesystem cache was warm. Lean checking ran separately. Hardware was a Xeon Platinum 8573C with a four CPU quota and 16 GiB memory limit on Linux x86-64. Tool versions were Rust 1.100.1, Node 26.13.1, TypeScript 7.0.2, Z3 5.5.0 and Lean 4.36.0.

| Profile                        | Module checks accepted | Boundary sites accepted | Median wall time |
| ------------------------------ | ---------------------: | ----------------------: | ---------------: |
| v15 baseline                   |                 10,545 |                  22,490 |          7.899 s |
| v16 with package snapshot      |                 10,785 |                  22,730 |          8.032 s |
| v16 plus `--plan-state-guards` |                 10,785 |                  22,730 |          9.148 s |

The 240 additional checks include 129 static imports, 93 literal dynamic entries and 18 host or asset checks. Of 23,662 sites, 930 remain open and two violate the state contract. The measured median difference includes compiler and host variability. The plan adds no credit to the original application.

### Application links and state guards in v15

Compare against `f7bc455` on the same Git worktree. Use the v14 registration inputs and flags for both builds. For the third column, add these optional host and package assumptions to v15. Use the installed `@base-ui/react` 1.9.0 from the lockfile and check the [scope of each link](../docs/application-contracts.md#resolve-external-component-and-host-links).

```bash
ui=apps/web/node_modules/@base-ui/react
target/release/parity verify --root apps/web --application --packages packages \
  --dependency packages/ui/node_modules/cnfast \
  --esm-interface "$ui" drawer --esm-interface "$ui" menu \
  --esm-interface "$ui" alert-dialog --esm-interface "$ui" select \
  --react-runtime apps/web/node_modules/next/dist/compiled/react \
  --react-events --standard-globals --standard-collections --browser-globals \
  --bundler-urls --node-builtins --closed-jsx --closed-collections \
  --framework-startup --deferred-loaders --require-initialization \
  --plan-state-guards > guarded.json
```

| Original application              |    v14 | v15 with the same inputs | v15 with extra links |
| --------------------------------- | -----: | -----------------------: | -------------------: |
| Accepted boundary sites of 23,662 | 22,352 |                   22,354 |               22,490 |
| Accepted state sites of 2,969     |  2,154 |                    2,156 |                2,156 |
| Preserving writes of 4,695        |  3,590 |                    3,596 |                3,596 |
| Incompatible writes               |      2 |                        2 |                    2 |

Extra links cover 54 JSX uses, six namespace imports, 43 local URLs and 33 Node imports. The new destructuring rule independently establishes six writes at two state sites. All three runs still return exit 1. Only one of 2,753 files passes the independent export gate. The three coverage measures overlap and cannot be summed.

With the extra links and `--plan-state-guards`, every one of the 357 sites classified as `unresolved_transition` has a rechecked candidate. There are 471 edits across 222 emitted modules. This denominator excludes 454 other unresolved state sites and both violations. Guard planning gives the original zero additional passes. Inspect [the behavioral costs](../docs/application-contracts.md#inspect-assignment-guards) before considering any change.

### Array origins in v14

Compare against `879381e` with the same `registrations` inputs and switches as v13. Inspect [the additional assumptions](../docs/application-contracts.md#where-the-array-comes-from) about Promise resolution, object prototypes and fulfilled browser sequences before comparing results.

| Original application                            |   v13 |   v14 |
| ----------------------------------------------- | ----: | ----: |
| Accepted sites from the 21 selected row setters |    16 |    18 |
| All accepted state sites                        | 2,148 | 2,154 |
| Open state sites                                |   819 |   813 |
| Preserving writes                               | 3,581 | 3,590 |
| Unresolved writes                               | 1,112 | 1,103 |
| Incompatible writes                             |     2 |     2 |

The microphone and codec selectors and four related state sites gained evidence. Three CSV setters still read arrays originating in external data. The ordinary application report remains `VIOLATED`. With `--plan-state-guards` the separate candidate has 401 edits for 306 sites in 197 modules. Two receiver edits cover all three CSV setters. The guard plan can change behavior and gives the original no credit.

### Selected row writes in v13

Use the same `registrations` inputs as v12, including the Next runtime, and compare against `7acc8b6`. Join hook and binding checks by emitted module and half-open byte range. The [selected field rule](../docs/application-contracts.md#check-a-selected-field-against-an-event) requires ordinary collection prototypes with no inherited indexed properties. The CLI now makes this part of the host assumption explicit.

| Original application                             |    v12 |    v13 |
| ------------------------------------------------ | -----: | -----: |
| Accepted sites from the original 85 setter sites |     28 |     44 |
| All accepted state sites                         |  2,129 |  2,148 |
| Open state sites                                 |    838 |    819 |
| Preserving writes                                |  3,562 |  3,581 |
| Unresolved writes                                |  1,131 |  1,112 |
| Incompatible writes                              |      2 |      2 |
| Accepted boundary obligations                    | 22,327 | 22,346 |

Sixteen of the 21 pending selectors now have a direct `matched_row` witness. The other five still require array origins through table history, media device enumeration or a computed codec lookup. The additional three accepted sites use the matched value as a callback input. For those, follow `state.sources` from the argument to the handler. The application still reports `VIOLATED`. These totals exclude all proposed guard edits.

### Escaped setters in v12

Compare against `94f1be3` with the same `registrations` profile and Next bundled React. Match state sites by module, kind and emitted span. The v11 group consists of the 85 sites with reason `unresolved_transition` and at least one unknown `escape` write. These sites contain 87 such writes.

| Evidence on that group                                           | Sites |
| ---------------------------------------------------------------- | ----: |
| Private result records and forwarded actions                     |    14 |
| Destructuring, rest props, conditional spreads and event aliases |     9 |
| Closed array and mapped row analysis                             |     5 |
| Still open, with a separately rechecked setter adapter           |    57 |

The original application gains 28 accepted hooks, for 2,129 accepted sites, 838 open and two incompatible. Of 4,695 writes, 3,562 preserve their kind, 1,131 remain unresolved and two conflict. The app still reports `VIOLATED` with 22,327 of 23,662 boundary obligations accepted.

The [guard plan](../docs/application-contracts.md#when-a-setter-leaves-its-function) now includes 58 sites with setter adapters. One is outside the original 85 because it previously lacked an established payload. The 69 adapter edits cover 60 escapes, seven direct calls and two explicit updaters. The 272 sites with input guards remain separate. Together those are 330 candidate sites across 211 emitted files. All 330 remain open on the original program.

### State input contracts in v11

Use the v10 profile below on the same web and package snapshots as `bef013d`. Six additional sites meet the original policy, including five of the 415 sites blocked by unresolved transitions. Ten more writes preserve their kind.

| Original state inventory  |   v10 |   v11 |
| ------------------------- | ----: | ----: |
| Accepted mutable bindings |   910 |   912 |
| Accepted hooks            | 1,185 | 1,189 |
| Open sites                |   872 |   866 |
| Incompatible sites        |     2 |     2 |
| Preserving writes         | 3,524 | 3,534 |
| Unresolved writes         | 1,169 | 1,159 |

Add [`--plan-state-guards`](../docs/application-contracts.md#plan-runtime-guards-for-unresolved-writes) before the proof options for a separate experiment. Of the 410 sites still blocked by a transition, 272 have sufficient primitive input conditions on every pending write. These cover 149 mutable bindings and 123 hooks. The candidate checks 359 inputs across 181 emitted modules, including 170 dispatches, 105 assignments and 84 additions. The other 138 sites require further modeling. The original report still rejects the same two state policies with 22,299 of 23,662 boundary checks accepted. Guarded results cannot be counted toward that total.

### Callback inputs and state transitions in v10

Compare with `ef6029e` using the same `registrations` profile and Next bundled React as v9. Match state sites by module, check kind and emitted span. All 2,021 accepted sites retained credit. Of 483 sites previously blocked by an unresolved transition, 68 now pass. Five more established the payload and one established the initializer. The two incompatible sites still fail.

| State inventory           |    v9 |   v10 |
| ------------------------- | ----: | ----: |
| Accepted mutable bindings |   908 |   910 |
| Accepted hooks            | 1,113 | 1,185 |
| Open sites                |   946 |   872 |
| Preserving writes         | 3,442 | 3,524 |
| Unresolved writes         | 1,251 | 1,169 |

There are 4,695 indexed transitions across 2,969 sites. A site can have several writes. The [callback rules](../docs/application-contracts.md#follow-a-callback-to-its-inputs) concern completed writes under the selected host assumptions. The whole application still reports `VIOLATED`, with 22,293 of 23,662 boundary checks accepted.

### State transitions in v9

Use the `registrations` profile in the next section with Next's bundled React and compare with `d85b0cc` on identical app and package sources. Count by emitted module, check kind and site span. All 2,969 state sites matched across both versions.

| State sites               |    v8 |    v9 |
| ------------------------- | ----: | ----: |
| Accepted mutable bindings |   892 |   908 |
| Accepted hooks            | 1,089 | 1,113 |
| Open                      |   987 |   946 |
| Incompatible              |     1 |     2 |

Of 519 sites previously blocked by a transition, 37 now pass and 482 remain open. One formerly unknown initializer now exposes an unresolved write, bringing that category to 483. Three additional sites passed from other categories. The second rejection is an uninitialized local assigned null in an exception handler. All previously accepted state sites retained credit.

The [transition inventory](../docs/application-contracts.md#check-state-transitions) covers 4,695 potential writes, setter references and optimistic rebases. Of these, 3,442 preserve the candidate kind, 1,251 lack evidence and two conflict. This includes partial evidence from open sites. The overall result remains `VIOLATED` with 22,219 of 23,662 boundary checks accepted.

Lean 4.36.0 checks preservation at 2,021 sites, conditional domains for 946 open sites, rejection of two incompatible sites and acyclicity over 5,565 static edges. Only the first group earns state credit. The benchmark harness includes TypeScript compilation and report serialization. Run the certificate command separately to measure Lean.

### Startup expressions and production React in v8

Use the v7 dependency profile below, keeping deferred loaders enabled, to compare startup on the same 2,745 emitted modules. With the pinned packages installed, run the following from the repository root.

```sh
python3 crates/parity-cli/benchmarks/boundaries.py /tmp/parity-runtime 3 \
  packages/ui/node_modules/cnfast --react-runtime apps/web/node_modules/next/dist/compiled/react
```

Compare `linked_deferred` and `registrations`. To check the npm distribution independently, change the output directory and pass `apps/web/node_modules/react` instead. Establish which distribution and conditions your build actually selects before relying on either [runtime profile](../docs/application-contracts.md#check-react-registrations-at-startup).

| Engine and inputs                 |   Median |           Range | Local startup | Closed startup |
| --------------------------------- | -------: | --------------: | ------------: | -------------: |
| v7 at `ccdbd65`                   | 7,880 ms |  5,217–9,620 ms |         2,371 |          1,732 |
| v8 with the same inputs           | 6,020 ms |  5,678–7,568 ms |         2,462 |          1,893 |
| v8 plus React 19.3.1              | 6,582 ms | 5,703–18,681 ms |         2,501 |          2,079 |
| v8 plus Next 16.5.0 bundled React | 7,507 ms |  6,885–7,685 ms |         2,501 |          2,079 |

Each release CLI ran three times in rotating order with potentially warm filesystem caches on shared x86-64 Linux, Intel Xeon Platinum 8573C, four-CPU quota, Rust 1.100.1, TypeScript 7.0.2 and Z3 5.5.0. Times include compilation of the input and JSON output. The overlapping ranges do not establish a speed gain.

The language rules closed 161 more graphs. Either runtime snapshot closed a further 186, with identical module evidence across the two builds. The 40 registrations included 33 calls to `cache`, six to `createContext` and one to `memo`. The remaining 666 graphs include 216 with multiple blockers. The individually checked sites stayed at 22,179 of 23,662 with one SVG state violation. The scalar checker still covered one of 2,753 files.

Lean 4.36.0 ran separately. The Next certificate checks kind preservation at 1,981 accepted sites and acyclicity for 5,565 static edges, including 1,310 assumed host edges and one checked package edge. Replaying with the npm snapshot instead failed the binding check. The kernel trusts the supplied tables as data. Their extraction, the selected runtime and future callback behavior remain outside the proof.

### Dependency startup in v7

The [dependency checker](../docs/application-contracts.md#check-a-package-entry-without-executing-it) processed the same 2,745 emitted modules and 23,662 application sites as the baseline. We used the v6 deferred loader profile below, then supplied the cnfast 0.2.0 ESM entry from the tarball matching the repository's pnpm lockfile integrity value. Its entry SHA-256 was `04f9da6c9fa347ad918199a5f43a7894a1babf73c9d9a4ad61503f49cdd93ed1`. With that release installed, run `python3 crates/parity-cli/benchmarks/boundaries.py /tmp/parity-deps 3 packages/ui/node_modules/cnfast` and compare the last two profiles.

| Engine and inputs       |   Median |          Range | Checked sites | Open sites | Local startup | Closed startup |
| ----------------------- | -------: | -------------: | ------------: | ---------: | ------------: | -------------: |
| Prior CLI at `d65908e`  | 4,754 ms | 4,671–4,875 ms |        22,178 |      1,483 |         2,370 |          1,299 |
| Current CLI, same flags | 4,742 ms | 4,097–4,946 ms |        22,178 |      1,483 |         2,370 |          1,299 |
| Add dependency snapshot | 4,617 ms | 4,381–5,295 ms |        22,179 |      1,482 |         2,371 |          1,732 |

At identical flags, the project evidence and input hashes matched the previous CLI. The package snapshot discharged one direct import and established safe construction of the shared UI utility. That allowed 433 modules, including the utility itself, to satisfy the static startup check. Independently replacing the factory with an eager argument call or an unchecked property read, adding an eager throw, or removing the selected export each lost exactly those 433 closures. Restoring the bytes reproduced the original project. The SVG editor state violation remained in all runs. The scalar checker still covered one of 2,753 files.

Lean separately checked the 1,981 state sites and 3,534 static edges, including 953 assumed host edges and one checked dependency edge. This proves properties of the accepted tables. It does not validate dependency selection, the eager evaluator or the behavior of returned functions.

Three rounds rotated the three profiles on a shared x86-64 Linux host with an Intel Xeon Platinum 8573C, a four-CPU quota, Rust 1.100.1, TypeScript 7.0.2, Z3 5.5.0 and Lean 4.36.0. Each fresh release process included compiler emission and JSON output, with potentially warm filesystem caches. The timing excludes Lean. The ranges overlap and do not establish a speed improvement.

### Control flow and startup coverage in v6

Both releases processed the same web app and workspace packages, with identical source and compiler output hashes. We started with React events, standard globals, standard collections, browser globals, closed JSX and required initialization. Each subsequent row adds one [host or collection assumption](../docs/application-contracts.md#separate-host-initialization-from-application-code). Compare the two initial rows to isolate the engine change. The harness above exercises the four v6 policies as its final four cases.

| Cumulative policy          |   Median |          Range | Checked sites | Open sites | Local startup | Closed startup |
| -------------------------- | -------: | -------------: | ------------: | ---------: | ------------: | -------------: |
| v5 at `ac5e6c3`            | 4,690 ms | 4,566–5,730 ms |        22,078 |      1,583 |         2,196 |            970 |
| v6, same options           | 4,763 ms | 4,339–4,870 ms |        22,149 |      1,512 |         2,203 |            973 |
| Add `--closed-collections` | 5,382 ms | 4,989–5,715 ms |        22,178 |      1,483 |         2,203 |            973 |
| Add `--framework-startup`  | 5,033 ms | 4,510–6,678 ms |        22,178 |      1,483 |         2,203 |          1,144 |
| Add `--deferred-loaders`   | 4,561 ms | 4,432–6,080 ms |        22,178 |      1,483 |         2,370 |          1,299 |

All profiles retained one state-kind violation in the SVG editor and an overall `VIOLATED` verdict. The same 23,662 sites appeared across all five runs. At unchanged settings, 53 more hook states, 16 mutable bindings and two call patterns passed. The closed collection assumption added 29 hook states. The last two policies affected only initialization. The last two columns count modules out of 2,745 emitted modules. The separate scalar verifier still accepted one of 2,753 source files. These measurements do not establish whole-application correctness.

Each sample used a fresh release process including TypeScript emission, analysis and JSON output. We rotated the order over three rounds on a shared Linux x86-64 Intel Xeon Platinum 8573C host with a four-CPU quota, Rust 1.100.1, TypeScript 7.0.2 and Z3 5.5.0. Filesystem caches could be warm. Lean checking was excluded from these samples. The ranges are too wide to infer a speedup.

### State, JSX and startup coverage in v5

The [application checker](../docs/application-contracts.md#check-startup-across-imports) and the previous release at `7c02901` processed the same app, packages and emitted bytes. Three fresh processes per profile ran in rotating order on Linux x86-64, Intel Xeon Platinum 8573C, a four-CPU quota, Rust 1.100.1 release, TypeScript 7.0.2 and Z3 5.5.0. Wall time includes compilation and JSON output. Filesystem caches could be warm. These small samples do not establish a speedup. No reducer specification or Lean invocation was timed.

| Cumulative policy                         |   Median |          Range | Checked sites | Violations |  Open |
| ----------------------------------------- | -------: | -------------: | ------------: | ---------: | ----: |
| v4 React events and standard globals      | 4,246 ms | 3,815–4,300 ms |        21,889 |          1 | 1,772 |
| v5 default                                | 3,768 ms | 3,716–3,885 ms |        21,144 |          1 | 2,517 |
| v5 React events and standard globals      | 3,894 ms | 3,728–4,051 ms |        21,923 |          1 | 1,738 |
| Add standard collections                  | 4,035 ms | 3,966–4,540 ms |        21,965 |          1 | 1,696 |
| Add browser globals                       | 3,833 ms | 3,663–4,338 ms |        21,996 |          1 | 1,665 |
| Add closed JSX and require initialization | 3,883 ms | 3,777–4,260 ms |        22,078 |          1 | 1,583 |

All 23,662 sites matched by module, kind, emitted range and request. All previously passing checks still passed at the same settings. Of the 189 additional sites in the last row, 34 required no new assumptions. The remaining gains were 42 from standard collections, 31 from browser globals and 82 from closed JSX. The separate scalar check still accepted just one of 2,753 files.

Of 2,745 emitted modules, 2,196 passed local startup and 970 passed transitive startup. External or unverified links blocked 1,118, unsupported top-level constructs blocked 335, unverified initializer calls blocked 214 and blocked dependencies or cycles accounted for 108. Replacing a shared identity helper with a throw in a disposable checkout removed exactly 80 approvals. Restoring it recovered all 80. Lean separately checked 29 distinct rows representing 1,883 accepted state sites and 328 static dependency edges.

### Compiled application contracts

The same harness also runs `verify --root apps/web --application --packages packages`. On the December 19 snapshot `95e65eadc4b2ef846a60de412c5bcc1460d7dfd02db319dda382e9fc150b1185` three fresh release processes per case gave the following median times. The shared Linux x86-64 host used AMD EPYC 9V74, four CPU equivalents, Rust 1.100.1, Node 26.13.1, TypeScript 7.0.2 and Z3 5.5.0. Filesystem pages could be warm. No user reducer specification was selected.

| Policy                              |   Median | Result                                      |
| ----------------------------------- | -------: | ------------------------------------------- |
| Source exports                      |   526 ms | 1 of 2,663 files                            |
| Compiled exports                    | 2,659 ms | 1 of 2,663 files                            |
| App boundaries                      | 2,213 ms | 16,017 of 20,151 sites                      |
| Boundaries with packages            | 2,301 ms | 18,886 of 20,522 sites                      |
| Application contracts with packages | 2,978 ms | 20,663 of 23,662 sites and 1 of 2,753 files |

Every overall verdict was `UNSUPPORTED`. For a like-for-like comparison, omit package modules and the three new kinds `loader`, `binding_state` and `hook_state`. The same 20,151 app obligations then have 18,619 successes in the workspace boundary run and 19,545 in the combined run. The latter assumes client framework interfaces. Including the new kinds and package files exposes 2,999 unresolved sites. Counts measure the specified checks only.

### State updates through callbacks

On the same web snapshot with packages, we compared commit `ab241d0` with the callback analysis. Each row uses three fresh release processes in rotating order, with a warm filesystem on Linux x86-64, Intel Xeon Platinum 8573C, four CPU equivalents, Rust 1.100.1, Node 26.13.1, TypeScript 7.0.2 and Z3 5.5.0. Run the harness above to repeat the two current policies. The event case adds `--react-events` to the application command.

| Application policy                                                                               |   Median | Verified sites of 23,662 | Verified hook sites of 1,586 | Open sites |
| ------------------------------------------------------------------------------------------------ | -------: | -----------------------: | ---------------------------: | ---------: |
| Previous default                                                                                 | 4,253 ms |                   20,663 |                          162 |      2,999 |
| Current default                                                                                  | 4,706 ms |                   20,669 |                          162 |      2,993 |
| With [React event assumptions](../docs/application-contracts.md#what-the-event-contract-assumes) | 4,431 ms |                   21,081 |                          574 |      2,581 |

Each process returned `UNSUPPORTED` with one of 2,753 files passing the export policy. Source, package and emitted digests matched across all nine runs. The timing ranges overlap. The default median rose by 453 ms in this sample, and more runs would be needed to isolate the cost of callback analysis. The additional 412 checks depend on the event contract. In a disposable copy, replacing `event.currentTarget.valueAsNumber` with `event.currentTarget.value` in the shared number input produced 135 state policy violations in 50 modules. Replacing it with `event.target.valueAsNumber` instead left 1,139 hook sites unresolved and zero violations.

### Initially empty state and collection reads

We compared the v2 checker at `328c12a` with the [v3 state rules](../docs/application-contracts.md#check-state-that-starts-empty) on the same web and packages snapshots. We used the Intel host and toolchain above, with four rounds rotating the order of the four release configurations. Wall time includes TypeScript emission and JSON output. The samples overlap and do not establish a speed improvement.

| Application policy   |   Median | Open sites of 23,662 | Verified hooks of 1,586 |
| -------------------- | -------: | -------------------: | ----------------------: |
| v2 default           | 4,120 ms |                2,993 |                     162 |
| v3 default           | 4,153 ms |                2,747 |                     326 |
| v2 with React events | 4,033 ms |                2,581 |                     574 |
| v3 with React events | 4,052 ms |                2,187 |                     886 |

The event policy closed 312 hook checks and 82 local binding checks. All configurations returned `UNSUPPORTED` overall. Only one of 2,753 files passed the scalar export policy. The additional record and array checks establish outer kinds only.

To test a loss of evidence, use a disposable checkout and change the click handler in `apps/web/components/ios/ios-segmented-control.tsx`. Insert `option.value = false` before the conditional call to `onChange`. The event check withdrew 87 hook approvals. Starting again from the original, replacing `onChange(option.value)` with `onChange(false)` produced 100 state violations across 92 modules. These experiments use isolated compiler emission and deliberately include changes that a separate type checker can reject.

### State and component checks across modules

We compared v3 at `c18d2d8` with the [v4 application checker](../docs/application-contracts.md#follow-a-value-across-modules) on the same web and packages snapshot above. Five rounds rotated the order of five release configurations on the Intel host described above. Each sample started a fresh process with a warm filesystem and included TypeScript emission and the full JSON output. To exercise the current policies, run `python3 crates/parity-cli/benchmarks/boundaries.py /tmp/parity-v4 5`. The timing samples do not establish a speedup.

| Application policy                        |   Median |     Min to max | Checked sites | Violations | Unresolved |
| ----------------------------------------- | -------: | -------------: | ------------: | ---------: | ---------: |
| v3 default                                | 4,599 ms | 3,824–5,710 ms |        20,915 |          0 |      2,747 |
| v4 default                                | 4,248 ms | 3,935–5,346 ms |        21,125 |          1 |      2,536 |
| v3 with React events                      | 4,419 ms | 4,033–5,655 ms |        21,475 |          0 |      2,187 |
| v4 with React events                      | 4,652 ms | 4,242–5,139 ms |        21,704 |          1 |      1,957 |
| v4 with React events and standard globals | 4,861 ms | 4,159–6,103 ms |        21,889 |          1 |      1,772 |

We matched the same 23,662 obligations by module, emitted range and request, including four React Activity uses reclassified as built-in components. All 171 loader sites passed their target checks. One of 2,753 files satisfied the separate export policy. The v4 runs exit 1 because an SVG editor slot starts with a string imported from a sibling module and is deliberately cleared to null. This violates the one-kind policy even though the source type permits it. The v3 runs exit 2.

In a disposable archive with both options enabled, replacing the shared timer clamp's return with a string produced three additional violations. Making its result mixed or opaque left all three timer writes open. Separately, replacing the SVG clear with an empty string removed the one violation while leaving the application unresolved. These tests measure sensitivity to changes and do not establish that either change is desirable.

## Correctness checks

Build the release CLI and run the [correctness benchmark](correctness.py) from the repository root with Git, Node, Z3 and the pinned Lean toolchain on PATH.

```sh
cargo build --release --locked -p parity-cli
python3 crates/parity-cli/benchmarks/correctness.py 5
```

The argument selects repetitions per case. Each sample starts a fresh process and includes tool discovery, analysis, subprocesses, replay and JSON output. The script checks the expected verdict before reporting samples and medians in milliseconds. It covers two linked TypeScript modules, a nullable read, four-state inference, rechecking a previously emitted Lean certificate and finding a lost update. Fixture preparation and initial certificate emission are outside the timed runs. File system caches can be warm.

## Application graph

[Reproduce the measurement](application-graph.py) from the repository root with both historical commits available and an unused output directory.

```sh
cargo build --release -p parity-cli --locked
python3 crates/parity-cli/benchmarks/application-graph.py /tmp/parity-graph-run
```

The full comparison uses `apps/web` at `7a3cf79aa607462cf73782ca5bc2a707d70b080a` and `c67459fc59bb23edbadb230d3e4129dc9e45e2db`. The controlled comparisons take only the 12 parameter relocations from the candidate and keep all other files at the baseline. Each includes the providers' transitive local dependencies. The last two also include all 109 direct importers and their dependencies, including literal worker targets. The harness checks every emitted module digest against its historical counterpart.

| Comparison                          | Modules before / after | Result            | Total ms | Graph ms | Lean ms |
| ----------------------------------- | ---------------------- | ----------------- | -------: | -------: | ------: |
| Full Git revisions                  | 2,647 / 2,655          | NOT_EQUIVALENT    |   12,041 |    1,042 |   1,896 |
| Providers                           | 172 / 172              | PROVEN_EQUIVALENT |    1,930 |        8 |   1,139 |
| With importers                      | 822 / 822              | UNSUPPORTED       |    5,066 |      170 |   1,337 |
| With importers and `--bundler-urls` | 822 / 822              | PROVEN_EQUIVALENT |    5,335 |      172 |   1,566 |

Single samples from the v3 release CLI while other tests were running on the shared host described below. Each invocation starts a fresh process. Total includes Git access in the full comparison and excludes final JSON output. The graph and proof columns exclude compilation and input preparation. The two importer runs differ by the [URL host contract](../../parity-core/docs/application-graph.md#follow-worker-requests) covering 13 module URL sites. Their timing difference cannot isolate the cost of that contract.

The historical rewrite removed `async` from the named public export `importMessageKey`. The replacement can serve as a constructor. With a null `crypto` global, a call also throws synchronously where the original returned a rejected promise. The restricted worker confirms these observations against both emitted modules in QuickJS. That v3 run stopped at one witness and still lists 429 changed executions, 142 dependency changes and eight new modules without a decision. The observation includes every original module as an entry. A route-level failure would require evidence that a caller reaches the difference.

## Call paths and module initialization

Run the [language effects driver](language-effects.py) from the repository root with a release build, both Git objects and a fresh output directory.

```sh
python3 -B crates/parity-cli/benchmarks/language-effects.py /tmp/parity-call-inputs
```

The v9 comparison at `a1e7d1f` of the historical web snapshots uses both bundler contracts and intrinsic Promises. It preserves all 252 earlier witnesses from v8 at `6543673`. Of 322 previously unresolved modules, 18 now have concrete counterexamples and 304 remain open.

| Change in the search                                              | Additional witnesses |
| ----------------------------------------------------------------- | -------------------: |
| Public input generated from a call path                           |                    3 |
| Module can construct a codec it never uses during the observation |                   14 |
| Previously unclassified local call                                |                    1 |

Of the 81 previously unresolved RegExp paths scheduled in v8, 16 now have witnesses, 12 failed during module initialization and 53 still lack a witness after scheduling. A flag signal can lead to a different observation elsewhere in the entry. The three call-derived witnesses observed Unicode mode on a regular expression. This is observable to a host with a custom RegExp execution getter.

The compiler supplied 616 call-derived vectors for 167 of the 492 scheduled pairs. The worker can stop at an earlier witness. The driver rejects truncated runs and failed batches, checks source binding for the first call site and requires identical graphs and counterexamples across three fresh processes. The separate private-helper control must still pass.

Fresh process times were 38,970, 38,650 and 38,519 ms. The **38,650 ms median** compares with 30,308 ms on the earlier v8 run. Separate medians were 3,659 ms compiling, 873 ms analyzing the graph, 998 ms checking Lean laws and 30,862 ms searching for language effects. The private-helper positive control passed in 6,977 ms. Shared Linux x86-64, AMD EPYC 9V74 with four CPUs of quota, Rust 1.100.1, Node 26.13.1 and Z3 5.5.0. Earlier development runs lost batches to worker limits. The final runs skipped redundant attempts after failed module initialization, with the same worker deadlines. The measurements include extra inputs and 20 more scheduled pairs. They cannot isolate the cost of any one change.

In a follow-up run at `51dc7b9`, the first sample reproduced all 270 witnesses. Two workers failed in the second sample, dropping 22 witnesses. The benchmark rejected that run. To reduce work per worker, the current scheduler limits each batch to 16 pairs, down from 24. Deadlines, the 32-batch cap and the 512-pair limit are unchanged. A byte-limited batch can fill before reaching 16 pairs, so check `truncated` when measuring large jobs.

## Receiver and path search

Run the [language effects driver](language-effects.py) with the release CLI and both historical revisions available locally. Use a fresh output directory.

```sh
python3 -B crates/parity-cli/benchmarks/language-effects.py /tmp/parity-path-search
```

With both bundler contracts and intrinsic Promises selected, v8 compared the same emitted snapshots as v7 at `8ef4f2e`. All 236 earlier witnesses survived. The three runs agreed on every module decision and witness.

| Earlier gap                    | Previously open | Newly distinguished | Still open |
| ------------------------------ | --------------: | ------------------: | ---------: |
| Replay attempted               |             214 |                   5 |        209 |
| First blocker was a module URL |              48 |                  11 |         37 |
| Other                          |              76 |                   0 |         76 |
| Total                          |             338 |                  16 |        322 |

Only 24 of the 48 URL-blocked pairs fit the other replay limits. The new differences appeared before any worker request. Five changed JSX factory observations, four changed external callback observations and seven required a synthetic method receiver. They describe public emitted entries on the specified host. They do not establish user-visible regressions.

Z3 attempted 269 queries and contributed 208 distinct additional vectors for 84 pairs. No extra historical witness required Z3 after the cheaper probes. The [integration tests](../applications/application_graph_cases.py) exercise branches that require simultaneous constraints. The positive control covering 15 private helpers in six modules still passed with zero unresolved modules.

The three fresh processes took 30,308, 30,758 and 30,164 ms. Median total latency was **30,308 ms** compared with the earlier 28,423 ms. Separate medians were 3,214 ms compiling, 572 ms in graph analysis, 890 ms checking Lean laws and 23,360 ms in language search. The samples ran on shared Linux x86-64, AMD EPYC 9V74 with four CPUs of quota, Rust 1.100.1, Node 26.13.1 and Z3 5.5.0. This comparison cannot attribute the timing change to any single feature.

## Compiler-generated inputs

Run the [language effects driver](language-effects.py) from the repository root after the release build above. It starts three fresh CLI processes on the historical Git revisions and checks that all module decisions, emitted trees and counterexamples agree. The final invocation isolates six verified private-helper edits.

```sh
python3 -B crates/parity-cli/benchmarks/language-effects.py /tmp/parity-guided
```

The v7 run used both bundler contracts and the intrinsic Promise assumption. Against the v6 report at `1ed8420`, compiler options, assumptions, input and output hashes and Lean script digest matched. All 192 prior witnesses retained their observations. Of the 382 open paths, 44 now have a distinguishing event and **338 remain open**. No new path received equivalence credit. The full rewrite remains `NOT_EQUIVALENT`.

| Source of the new observation                                      | Modules |
| ------------------------------------------------------------------ | ------: |
| Generated JSON arguments with the default host                     |      17 |
| Generated arguments with observable property reads                 |       1 |
| Generated arguments with synthetic imported tuple results          |      25 |
| Existing callable profile on a newly classified conditional export |       1 |

The compiler reached 41 of the 215 previously scheduled pairs without a witness. Three other findings came from exports without a prior signal. Of the 44 new observations, 25 first differed at JSX dispatch, 14 exposed a RegExp Unicode flag, three exposed an external call difference and two differed on a property read versus a return. These are [specific host observations](../../parity-core/docs/application-graph.md#generate-inputs-for-branches). A synthetic function returning its argument and an inert callback does not establish how any particular package behaves.

The new inventory scheduled 448 pairs in 19 batches without truncation or failed batches. Of the remaining 338 paths, 214 were scheduled without a witness, 42 had no signal and 23 had no eligible export pair. The static closure walk first encountered module URLs on 48 paths, the module limit on ten and a JSON asset on one. By graph reason, 216 have changed execution, 102 changed dependencies, 12 unaccounted consumers and eight added modules. Twelve blocked module instances and four declaration gaps remain separate.

The three runs took 28,423, 32,061 and 26,439 ms on a shared Linux x86-64 AMD EPYC 9V74 host with four CPUs of quota. Median latency was **28,423 ms**, including Git extraction and excluding final serialization. Separate medians were 3,537 ms for compilation, 948 ms for graph analysis, 954 ms for Lean and 20,928 ms for language search. The controlled 2,636-module comparison completed in 5,818 ms with zero unresolved paths. The v6 median below was 21,048 ms. Both sessions ran concurrent validation and retained filesystem caches, so these timings do not isolate the cost of input generation. Tool versions were Rust 1.100.1 release, TypeScript 7.0.2, Node 26.13.1 and Lean 4.36.0.

## Language effects

Run the [three-sample driver](language-effects.py) with the release CLI and the same Git objects as above. It requires stable decisions, graph contents, snapshot hashes and witness details across fresh processes. It checks witness counts and resolves recorded declaration pairs and dependency digests back to the compiled trees.

```sh
python3 -B crates/parity-cli/benchmarks/language-effects.py /tmp/parity-language
```

The v6 run uses both bundler contracts and the explicit intrinsic Promise contract. The source, emitted snapshot and compiler hashes, as well as the assumptions, matched the v5 run at `b17ecd1`. Of its **578 unresolved paths**, six now satisfy the private-result rule, 190 have additional public entry counterexamples and 382 remain unresolved. The two previous witnesses still apply. There are 12 blocked module instances and four declaration-file gaps.

| Compiler signal among the original 578 paths | Paths | With a new witness | Still open |
| -------------------------------------------- | ----: | -----------------: | ---------: |
| RegExp flags                                 |   226 |                105 |        121 |
| JSX factory                                  |   176 |                 70 |        106 |
| Promise consumption                          |    66 |                  4 |         62 |
| Async iteration                              |    47 |                  8 |         39 |
| Async function count                         |    34 |                 16 |         18 |
| Export async modifier                        |     5 |                  4 |          1 |

Counts overlap. Some paths have no recognized signal. A witness may expose an earlier difference in the same module. For example, an external package can inspect a callback before the function returns any JSX. The complete v6 inventory includes the previously witnessed async export, so its last two rows each count one more path. The [language search](../../parity-core/docs/application-graph.md#check-synchronous-events) scheduled 405 pairs in 17 batches without truncation or failed batches. The 382 remaining paths comprise 253 changes to execution, 109 dependency changes, 12 unaccounted consumers of a helper and eight added modules.

Of those 382 open paths, 92 had no recognized signal and 23 had no eligible export pair. Replaying the static import walk on the remaining paths shows 42 first encountered a module URL, nine reached the 32-module limit with dependencies left, and one needed a JSON asset. The other 215 were scheduled without a confirmed difference. Among those, 95 showed a RegExp flag change and 79 a JSX factory change. These are candidates for better input generation. Increasing the graph size limit alone would address at most nine initial blockers.

Three runs took 21,048, 22,267 and 18,575 ms. The median was **21,048 ms** including Git reads, prior probes and the new search. Separate medians were 4,214 ms for compilation, 845 ms for graph analysis, 1,249 ms for Lean and 10,600 ms for language replay. The shared host also ran validation work. The two-worker cap was chosen after a separate comparison with the earlier worker at `2c1c3f5` on the same input. Serial replay took 11,332 ms and two workers took 6,285 ms with the same graph and witnesses. Those two measurements are single observations. All times exclude final serialization. Filesystem cache was retained on a Linux x86-64 AMD EPYC 9V74 host with four CPUs of quota. Tools were Rust 1.100.1 release, TypeScript 7.0.2, Node 26.13.1 and Lean 4.36.0.

The final positive control starts with the 2,636 emitted baseline modules outside `scripts/` and their required assets. It substitutes only the six historical source files with private-result evidence, checks every emitted digest and compares both trees with the two bundler flags. All 15 edited private helpers passed the use-site checks and the full controlled graph returned `PROVEN_EQUIVALENT` in 7,158 ms (one sample). This isolates the positive rule from the unrelated behavior changes in the full historical diff.

## Shared continuations

Run this from the repository root after building the release CLI with the [pinned tools](../README.md#build-from-source). Both Git objects from the application graph benchmark must be present. Use a fresh output directory.

```sh
python3 -B crates/parity-cli/benchmarks/shared-continuations.py /tmp/parity-continuations
```

The [driver](shared-continuations.py) first compares the actual historical snapshots with both bundler contracts. It then creates a controlled baseline **from the later revision**. Each of the 66 direct importers gets its own private copy of the existing await helper in place of the import. The provider file is omitted on that side. The candidate retains the exact later revision. Fixture generation replaces one exact import per owner selected from compiler edges. The verification pipeline reparses both trees and checks all candidate module digests against the original compilation.

| Comparison                                                                                                  | Original → candidate modules | Result                                                                                          |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------: | ----------------------------------------------------------------------------------------------- |
| Historical, both contracts                                                                                  |                2,647 → 2,655 | 192 witnessed modules, 382 unresolved paths, 12 blocked module instances and four artifact gaps |
| Controlled, 468 reverse-reachable modules including the helper and their forward dependencies, URL contract |                2,363 → 2,364 | All obligations closed                                                                          |
| Controlled, every emitted module outside `scripts/` and all requested local assets, both contracts          |                2,643 → 2,644 | 2,577 identities, 66 extractions and one shared provider                                        |

The last row ran in 7,123, 6,645 and 6,344 ms while other validation work shared the host. Median reported duration was 6,645 ms with separate medians of 3,556 ms for both compiler invocations combined, 274 ms for graph analysis and 976 ms for Lean. The graph and snapshot hashes agreed across all three runs. Durations come from the CLI before final output serialization and exclude fixture construction. Measurements used a shared Linux x86-64 AMD EPYC 9V74 host with four CPUs of quota, Rust 1.100.1 release, TypeScript 7.0.2, Node 26.13.1 and Lean 4.36.0. Each sample starts a fresh process without clearing the filesystem cache. These are measurements for one extraction with substantial unchanged code.

The historical input includes 72 new direct calls aligned to earlier `.then` sites. For 61 the handler comparison found a common prefix with conditional undefined completion. Eleven remain unresolved at that step. The separate analysis of all handlers including attached catches aligned 66 sets of callbacks with undefined normal returns. It found linked async producers at 25 sites, conditional discard rules at 23 sites and cleanup guards at 21 sites. These counts overlap. No such match proves that the surrounding schedule, bindings or observations agree. The controlled web comparison excludes 11 script modules and unrequested assets. It establishes the extraction under the [reported host assumptions](../../parity-core/docs/application-graph.md). It does not certify the historical rewrite or a production deployment.

The v6 control restores the `async` modifier and then the baseline clipboard implementation in temporary copies. The untreated Git comparison took 17,544 ms with 192 witnessed modules. After the first change 191 remained (14,513 ms). After both changes 190 remained (14,250 ms), all from the language observer. Each run returned `NOT_EQUIVALENT` with 382 unresolved paths. Restoring those two behaviors alone cannot certify this rewrite.

## Discarded reactions

Run the [driver](discarded-reactions.py) from the repository root with the release CLI and the two Git objects listed above.

```sh
python3 -B crates/parity-cli/benchmarks/discarded-reactions.py /tmp/parity-reactions
```

The driver finds callers of the new private await helper whose **entire enclosing modules** match the [discarded reaction rule](../../parity-core/docs/application-graph.md#verify-a-discarded-reaction). In the full historical comparison these still have an unaccounted consumer of the same helper. The controlled run starts from the earlier revision, takes only those 12 later callers and the new helper, and keeps every other module at the earlier revision. The group contains 13 registrations. Git supplies the exact source files. Each positive run checks emitted module hashes against their respective historical compiles.

| v6 comparison                                    | Original → candidate modules | Result            | Total ms |
| ------------------------------------------------ | ---------------------------: | ----------------- | -------: |
| Full historical snapshots                        |                2,647 → 2,655 | NOT_EQUIVALENT    |   20,883 |
| Callers and dependencies, default Promise policy |                      78 → 79 | UNSUPPORTED       |    4,092 |
| Same inputs with intrinsic Promise contract      |                      78 → 79 | PROVEN_EQUIVALENT |    2,523 |
| Also replace the clipboard producer              |                      78 → 79 | NOT_EQUIVALENT    |    2,493 |
| Controlled non-script web tree, median of three  |                2,636 → 2,637 | PROVEN_EQUIVALENT |    9,261 |

All runs enable both bundler contracts. Only the second row omits `--assume-promise-intrinsics`. The last row includes every emitted baseline module outside `scripts/` and all requested local assets. Three fresh processes took 10,100, 6,288 and 9,261 ms. Snapshots and graph outputs agreed. Separate medians were 5,150 ms for both compiles combined, 246 ms for graph analysis and 1,484 ms for Lean. The other rows are single samples. Times exclude fixture preparation and final JSON serialization. A shared Linux x86-64 AMD EPYC 9V74 host with four CPUs of quota also ran validation work. Filesystem caches were retained. Tool versions were Rust 1.100.1 release, Node 26.13.1, TypeScript 7.0.2 and Lean 4.36.0.

The original two historical witnesses involve `importMessageKey` and `copyText`. The search examined seven eligible pairs and confirmed one async producer with four registration links. Both the full run and the 78-module control replay missing and rejected clipboard access under a [synthetic host](../../parity-core/docs/application-graph.md#observe-an-async-producer). The original uses a successful legacy fallback and fulfills with true. The candidate skips it and fulfills with false. These observations establish a difference under the host contract. They do not establish intent, browser compatibility or caller reachability.

## Mixed proof replay

[Four paired trials](proof-batch.json) at `b02417d` measured a **2.74× speedup** for the same four source-bound proofs in one invocation. Both modes verified current file contents and grammars. The samples included a factored mask, a complemented bitwise conjunction and two boolean control-flow rewrites.

| Release CLI mode                          | Median per four proofs |         Range |
| ----------------------------------------- | ---------------------: | ------------: |
| Four sequential `verify-proof` processes  |                15.51 s | 15.14–15.59 s |
| One `verify-batch --bind-sources` process |                 5.65 s |   5.06–6.45 s |

The batch took 63.5% less median elapsed time. Check order alternated, with one warm filesystem and a fresh CLI and Lean process per invocation. The harness verifies all four ordered certificate identities, the deterministic combined script digest, and successful results. Creation is excluded from latency. The maximum individual child or descendant RSS of 892,716 KiB includes setup and both modes. The Linux x86_64 host exposed five AMD EPYC 9V74 CPUs with a four-CPU quota. The build used Rust 1.100.1 and Lean 4.36.0. Host load and the mix of proofs can change these timings.

```sh
cargo build --release -p parity-cli --locked
python3 crates/parity-cli/benchmarks/proof-batch.py > /tmp/proof-batch.json
```

## Exact signed output encoding

[Five paired runs](output-proof.json) at `7964442` rechecked each newly created v4 certificate with both the current release and the prior release from `a0f0da7`. The baseline executable digest matches [the earlier record](translation-proof.json). The check order alternated. Both checkers required matching files, certificate identity and translation metadata. The current release additionally required the `checkedOutput` theorem and matching output evidence.

| Operation                             | Median ms |
| ------------------------------------- | --------: |
| Create with output encoding           |  3,793.57 |
| Recheck with output encoding          |  4,498.73 |
| Recheck with source translation alone |  2,712.08 |

All five certificates were 1,559 bytes each. The largest single child or descendant across both versions reached 890,732 KiB RSS. This shared host had five visible CPUs and a four-CPU quota. The current recheck ranged from 2.88 to 5.90 seconds. Host variation also affected the previous binary, so use the paired results when estimating the added cost. Fresh Lean elaboration and proof checking dominate creation. Amortizing library checks across a batch merits measurement provided each source obligation still receives a kernel check.

## Source translation in Lean

[Five v4 proof runs](translation-proof.json) at `a0f0da7` measured a median **1,173.39 ms to create** the certificate and **1,127.95 ms to recheck** it against the two files. The example rewrites `(a & b) | (a ^ b)` to `a | b`. Each certificate was 1,559 bytes. The largest individual child or descendant used 857,248 KiB peak RSS. Model elaboration and kernel checking dominate the elapsed time. Each run starts Lean from scratch and verifies that the certificate and translation metadata agree.

The [earlier measurements](measurements.md) include the previous v3 IR proof, CLI and frontend workloads, witness batching experiment and paired code review runs. The recorded v3 medians were 732.42 ms to create and 697.72 ms to recheck. The runs used the same example on a shared host at different times. The figures give an approximate cost comparison. They do not isolate the translation overhead.

## Reproduce

Use the pinned tools on PATH at the repository root. Run on a clean checkout so the recorded revision identifies the measured engine. To reproduce the paired output measurement, first build `parity-cli` in a separate checkout at `a0f0da7` with the same release command and save its binary as `/tmp/parity-a0f0da7`. Omit the baseline option for current-only measurements.

```sh
cargo build --release -p parity-cli --locked
python3 crates/parity-cli/benchmarks/number-proof.py --baseline /tmp/parity-a0f0da7 > /tmp/output-proof.json
```

To repeat the full historical table workflow, use the revision recorded in [verified-cli.json](verified-cli.json). Running the workflow on a newer checkout replaces all three inputs with measurements of that revision.

```sh
set -e
d=crates/parity-cli/benchmarks
cargo build --release -p parity-cli --locked
cargo build --release -p parity-core --example benchmark --locked
python3 "$d/run.py" > "$d/verified-cli.json"
python3 "$d/number-proof.py" > "$d/verified-proof.json"
for trial in 1 2 3; do target/release/examples/benchmark; done > "$d/verified-frontend.jsonl"
python3 "$d/report.py" > "$d/measurements.md"
pnpm exec oxfmt "$d/measurements.md" "$d/verified-cli.json" "$d/verified-proof.json"
```

## Method and limits

The December 12 run used Linux x86_64, AMD EPYC 9V74, five visible virtual CPUs, Rust 1.100.1 with the workspace release profile, Node 26.13.1, Z3 5.5.0 and Lean 4.36.0. The cloud host was shared. There was no CPU pinning, frequency control, filesystem cache flush or persistent application cache.

Each CLI sample starts a fresh process including source reads, parsing, lowering, any edge search, tool startup, solving or replay, and JSON serialization. Warm refers to subsequent processes with warm filesystem pages. The initial sample does not measure a controlled cold host. Every sample must return the expected status and exit code. The source-bound proof run also checks that both files match and the generated and rechecked artifacts agree. Linux RUSAGE_CHILDREN maximum RSS describes the largest individual child or descendant. It does not measure aggregate simultaneous memory.

The microbenchmark repeats a selector-like function, parsing each source afresh and reusing already lowered IR for SMT generation. Its timings cannot establish verified functions per second. The six CLI cases exercise primitives, including routing, cache masks and authentication-like predicates. They do not estimate codebase coverage. There is no batch solver, multicore scaling study, cache-hit measurement, allocation profile or collection benchmark. Tool process startup and Lean model elaboration are substantial costs. A future reuse experiment must retain model, toolchain and proof dependency checks.

The historical [v1 number proof samples](number-proof-results.json), [original frontend trials](frontend-results.jsonl), and [frontend review trials](review-frontend-results.jsonl) predate grammar-bound certificates. Historical paired CLI samples used fac7008 as the baseline. To repeat a paired experiment, use `python3 crates/parity-cli/benchmarks/review.py --before /path/to/old/parity --after target/release/parity`. Scheduling noise limits small-difference interpretation.
