# Parity CLI

Parity checks JavaScript and TypeScript against explicit requirements or an existing implementation. You can start with one module, a Git worktree, or two versions of a program. Each report lists the scope, assumptions, verification results and remaining gaps.

[Command and JSON API](docs/api.md) · [Rust library](../parity-core/docs/api.md) · [Supported language](../parity-core/README.md#supported-subset) · [Application examples](applications/README.md) · [Benchmarks](benchmarks/README.md)

## Verify one implementation or check a bug fix

Run `parity verify file.ts` to check for reachable primitive throws in supported exports. Add `--spec spec.ts` to check explicit preconditions and postconditions. Use `parity refine old.ts new.ts --spec spec.ts` to enforce the same contract while preserving previously valid behavior. Use `--nullable-field count` to include nullish receiver errors. Run `parity verify --root src --spec requirements.ts` to follow supported relative imports across a Git worktree.

For scalar, record and array reducers, `parity model step.ts --spec progress.ts --boolean-actions` checks invariants and eventual progress. The [correctness walkthrough](docs/correctness.md) shows how to infer reachable values, reproduce a lost update across two tasks and independently check a finite graph in Lean.

## Check one application

Run `parity verify --root apps/web --application --packages packages` for a combined verdict on emitted exports, imports, component inputs, supported state updates and optional reducer requirements. The [application contract guide](docs/application-contracts.md) demonstrates a progress failure that passes a single-call return check.

Run `parity verify --root apps/web --boundaries --packages packages` to check local imports, JSX content and destructuring inputs across the app and its workspace packages. Run `parity verify --root apps/web --compiler` for scalar contracts against emitted JavaScript. The [application walkthrough](docs/boundaries.md) explains which obligations each command can discharge and how to reproduce a failing component input.

When an update reads a helper result such as `width = dimensions(compact, 32).width`, [follow the field back to its callers and returns](docs/application-contracts.md#follow-a-field-through-a-helper). The walkthrough shows how to read the evidence and why a mixed return can leave the check open.

To understand how Parity checks state without editing the application, [trace a private caller, two related bindings and a nullable React updater](docs/application-contracts.md#check-state-across-callers-and-callbacks).

If a setter runs inside a callback, [trace the value across an `await`](docs/application-contracts.md#trace-a-write-across-an-await). The example shows why a catch block that falls through can invalidate a state check.

For `task.run(callback)`, [check the input and the result separately](docs/application-contracts.md#check-both-directions-of-a-task-callback). A task can always pass a record to the callback and still return `undefined` on failure.

For `if (result.ok) rows = result.items`, [see how Parity selects the applicable returns](docs/application-contracts.md#trace-a-guarded-field-across-a-call). The same guide covers recursive methods, validated table keys and dynamically loaded pages.

For an update such as `count = totals.get(key) ?? 0`, [trace the allocation and its writes](docs/application-contracts.md#trace-nullable-values-and-mutations). See how an alias, a missing key or a callback that writes a different type affects the result.

For a write inside an exported helper, [audit every caller](docs/application-contracts.md#audit-exported-function-callers). The optional closed-caller analysis follows named imports, aliases and re-exports. Use it only when you can account for callers outside the repository.

To investigate an unresolved state update, [follow a callback to its inputs](docs/application-contracts.md#follow-a-callback-to-its-inputs). Start with `coverage.transitions`, then inspect the hook’s `state.sources` and each write’s `dispatch` path. A passing kind invariant still allows two different numbers to be stored. Use an explicit contract to check which number is correct.

To see how many checks would remain after adding runtime guards, [compare the original and candidate inventories](docs/application-contracts.md#recheck-state-and-destructuring-together). Use `--plan-state-guards --guard-destructuring` to include flat object parameters. The candidate can change when the app throws. Only the original inventory describes the code you have today.

For an unknown primitive write or an escaped React setter, add [`--plan-state-guards`](docs/application-contracts.md#plan-runtime-guards-for-unresolved-writes). This generates and rechecks an in-memory candidate. Guards can throw on inputs your app currently accepts. Setter adapters also change identity and can copy structured state. See the [setter contract](docs/application-contracts.md#when-a-setter-leaves-its-function) before using them. The original verdict stays in force. For state initialized from props, nullable hooks and unknown local initializers, [generate candidate contracts with the TypeScript checker](docs/application-contracts.md#infer-a-state-contract-from-a-typescript-project).

When a check depends on a parameter, [compare the original with a runtime-guarded candidate](docs/application-contracts.md#recheck-a-candidate-with-runtime-input-guards). Pass `--assume-parameters FILE --plan-input-guards` to recheck the edited JavaScript without the proposed parameter assumptions. Rejecting inputs can change behavior. The candidate has its own results and leaves the app untouched.

For a client module with helpers, JSX and data exports, see [how to read a mixed result](docs/application-contracts.md#read-a-client-module-with-mixed-exports). Under the pinned client host contract, `--framework-startup --require-initialization` checks the dependency graph before isolating scalar helpers. A checked data binding guarantees normal initialization only. Compare `coverage.files`, `coverage.initialization.closure` and `coverage.sites` separately.

To [check module startup](docs/application-contracts.md#check-startup-across-imports), add `--require-initialization`. Inspect `coverage.initialization.local` for individual modules and `coverage.initialization.closure` for complete static dependency chains. Append `--emit-lean /tmp/app.lean` with an unused path to certify accepted state and dependency tables. Replay with `--check-lean /tmp/app.lean`. An artifact can cover part of a failing report. Always inspect the overall verdict.

If an external import blocks startup, [check its installed ESM entry and factory calls](docs/application-contracts.md#check-a-package-entry-without-executing-it) with `--dependency DIR`. The report includes source hashes, the checked exports and any startup work that remains unsupported.

For React apps, [check startup calls to cache, memo, forwardRef and createContext](docs/application-contracts.md#check-react-registrations-at-startup) against the selected production runtime. A safe registration leaves later callback behavior unchecked.

For components that pass setters through helpers, [trace a mapped choice](docs/application-contracts.md#trace-a-mapped-choice-into-a-setter) to its array literal or key producer. To investigate unresolved framework imports, [separate the host from application startup](docs/application-contracts.md#separate-host-initialization-from-application-code). These optional assumptions need independent justification in your deployment.

See [how Parity follows values across modules](docs/application-contracts.md#follow-a-value-across-modules) for a React example and the optional `--standard-globals` assumption. Check the individual site verdicts and their source ranges even when the application verdict blocks approval.

Inspect `coverage.transitions` to [find every indexed write and replay observations](docs/application-contracts.md#check-state-transitions). The report separates writes that preserve a proposed state kind from sites where every update has been checked.

See [how to check state that starts empty](docs/application-contracts.md#check-state-that-starts-empty) for an example with a list selection and a reset. See [how to trace a setter](docs/application-contracts.md#trace-a-setter-from-a-caller-to-a-write) to follow state updates through helpers and opt into the React event contract for HTML inputs.

## Check a whole emitted tree

Run `target/release/parity emission --application before after` to compare every original module and account for every candidate file. Use `--against REV --candidate REV --root path` in place of the directories for Git snapshots. This mode checks local imports, live bindings, selected effectful rewrites and unchanged assets under a fixed host and external packages. It blocks on unsupported changes. See the [worked examples, host assumptions and failure diagnostics](../parity-core/docs/application-graph.md) before using it as a gate. A successful check covers the pinned TypeScript output. Use `--artifacts old-build new-build` before the source arguments to require matching build directories too. You can also [require a signed build pair](docs/api.md#authenticate-a-build-pair) from a trusted builder. Framework transforms and deployments require separate validation.

To prioritize unresolved code, inspect `jq '.language_search, .coverage' report.json`. The compiler groups changes by RegExp flags, JSX factory calls, async iteration, promise consumption, async functions, literal module URL requests and conditional branches. For eligible exports it [generates arguments from the emitted code](../parity-core/docs/application-graph.md#generate-inputs-for-branches) and replays them on synthetic hosts. Parity also [follows local calls and callbacks](../parity-core/docs/application-graph.md#follow-calls-from-an-export). If `run(rows)` calls `rows.some(isEnabled)` and the helper checks `row.mode === "live"`, the compiler can try `[{ "mode": "live" }]` as the argument to `run`. Inspect `call_path` to see where the input came from. When the initial samples miss a branch, Parity asks Z3 for more inputs. For example, a branch guarded by `a + b === 91 && 3 * a - b === 17` needs two arguments that work together. Parity can try `[27, 64]` in both implementations. Only a difference that repeats in isolated replay becomes a witness. Inspect `profile`, `arguments` and `receiver_slot` to see which values the host supplied. The optional `--bundler-urls` contract also lets replay reach exports whose dependencies refer to workers. It never launches a worker. A matching sample leaves the path unresolved. See [how to list the remaining gaps by pattern](docs/api.md#inspect-a-language-effect) and [what each observation means](../parity-core/docs/application-graph.md#check-synchronous-events).

For an async rewrite, start with `jq '.coverage, .counterexample, .additional_counterexamples' report.json`. Parity can [detect changed reads, calls or settlements](../parity-core/docs/application-graph.md#observe-an-async-producer) under a synthetic host and [verify moving a terminal Boolean return](../parity-core/docs/application-graph.md#move-a-terminal-boolean-return) across a try/catch. Changing a public function from async to ordinary can turn a rejection into a synchronous throw. The verifier checks construction and eligible first reads in isolated copies of the emitted modules. A direct forwarding export can expose a concrete difference in fulfillment value and microtask order. Inside a larger callback, a matching call site is a lead for investigation. Parity can also check [discarded async reactions](../parity-core/docs/application-graph.md#verify-a-discarded-reaction) under an explicit Promise contract. The [reproducible application benchmark](benchmarks/README.md#shared-continuations) compares both situations.

## Build from source

Run the examples from the monorepo root in a trusted Linux x86-64 checkout. Use the repository's Rust toolchain, Node and pnpm versions. The CLI invokes external tools by name. Use a trusted `PATH`.

| Tool                                     | When you need it                                   |
| ---------------------------------------- | -------------------------------------------------- |
| Rust and Cargo                           | Build the native CLI with the workspace lockfile   |
| GNU `timeout`, Node.js, Z3 5.5.0         | Scalar solver checks and witness replay            |
| pnpm dependencies and `/usr/bin/prlimit` | Pinned TypeScript emission and runtime comparisons |
| Lean 4.36.0                              | Generate and recheck proof artifacts               |
| Bun 1.4.5 and Python with `jsonschema`   | Run the full conformance and application suites    |

[CI setup](../../.github/workflows/ci.yml) pins the solver package (`z3-solver==5.5.0.0`), Lean and Bun. Make sure the executables are on your path. Install the workspace dependencies before using emission.

```sh
pnpm install --frozen-lockfile
cargo build --release --locked -p parity-cli
export PATH="$PWD/target/release:$PATH"
```

## Compare two functions

Start with a rewrite that preserves the result. The fixtures replace `(a & b) | (a ^ b)` with `a | b`.

```sh
corpus=crates/parity-core/corpus
parity compare "$corpus/bitwise-original.ts.fixture" "$corpus/bitwise-candidate.ts.fixture"
```

Expect exit 0 and `SOLVER_VERIFIED`. Parity lowers both functions, asks Z3 for any input that makes their results differ and finds none in the reported domain. The command discovers the functions and their arity. Without `--domain` each input independently ranges over numbers, booleans, null and undefined. A TypeScript annotation alone cannot narrow that runtime set.

Now try replacing `x || 100` with `x ?? 100`.

```sh
parity compare "$corpus/nullish-original.ts.fixture" "$corpus/nullish-candidate.ts.fixture"
```

Expect exit 1 and `NOT_EQUIVALENT`. The first witness is `+0`. The original returns `100` and the candidate returns `+0`. NaN is another witness. Node replays the validated expression IR. The CLI never needs to import the two files as executable modules for this check.

## Get a checked proof

For supported rewrites, request a certificate explicitly. Recheck it against both files so that a subsequent edit invalidates the evidence. Keep the certificate with the revision it describes.

```sh
evidence=$(mktemp -d)
parity compare "$corpus/bitwise-original.ts.fixture" "$corpus/bitwise-candidate.ts.fixture" --proof "$evidence/union.json"
parity verify-proof "$evidence/union.json" --original "$corpus/bitwise-original.ts.fixture" --candidate "$corpus/bitwise-candidate.ts.fixture"
```

Both commands should report `PROVEN_EQUIVALENT`. The [certificate model](../parity-core/docs/number-certificates.md) explains the restricted grammar, JavaScript integer conversion and trust boundary. Output paths must be fresh. An unsupported proof request blocks even if an ordinary solver comparison would succeed.

## Check a change across a tree

```sh
parity emission --runtime --routes --against main --root apps/web > "$evidence/web.json"
```

This compares the local Git revision `main` with the working tree under `apps/web`. Use `--candidate REV` for a second fixed revision. An empty diff exercises no rewrite. For a local example with a known good rewrite, a regression and an unsupported edit, run [the web gate](applications/README.md#gate-a-web-rewrite).

Read `status` and `coverage` first. Then inspect `changes` for each affected path and `routes` for attribution. A module-level difference may be unreachable in the UI. Some checks can verify a specific observation while the aggregate tree remains blocked. For example, [the JSX prop tutorial](docs/api.md#walk-through-a-jsx-proof) proves what a component receives at a call site. Use `prove-props --require-initialization` to trace those values back to caller arguments and named imports. When the caller reads its props from a helper, [check the helper body](docs/api.md#check-an-imported-initializer) with `--require-linked-calls`. The example changes a dependency while leaving the page untouched. The surrounding app verdict stays separate.

For a JSX rewrite that changes an enclosing function, [check the path from caller arguments](docs/api.md#check-a-changed-caller) with `parity prove-props --require-flow`. The report shows the guards and earlier effects that decide whether the element is reached. [Follow a destructured value](docs/api.md#follow-a-destructured-value) to see where iterator effects enter the proof, then [inspect a closure after moving its caller](docs/api.md#check-a-closure-after-moving-its-caller) to distinguish a captured binding from its runtime value.

A call such as `format(data.title, [active && data.detail])` can appear inside a prop. Parity checks the order of reads, short-circuit decisions and throws. Inspect [the call evidence](docs/api.md#read-expression-call-evidence) before relying on the result. The proof assumes the external formatter behaves correspondingly in both versions. For event handlers, [follow a deferred callback](docs/api.md#follow-a-deferred-callback) to see how Parity separates rendering from a later invocation.

## If a command blocks

| Symptom                              | Next check                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNSUPPORTED`                        | Read the diagnostic and unresolved paths. Check the [supported subset](../parity-core/README.md#supported-subset) for the chosen command.           |
| `INCONCLUSIVE` or `TIMEOUT`          | Check tool versions, the reported budget and stderr from setup. A failed recheck can also mean the source or proof changed.                         |
| A result surprises you               | Inspect the effective domain, assumptions, observation and scope. Verify the exact source hashes. Test a deliberate mutation with the same options. |
| A proof succeeds while the app fails | Inspect `application_status`, the list of checked sites, gaps and skipped inspections. Gate the tree separately.                                    |

For CI, consume the [versioned JSON contract](docs/api.md#consume-a-report) and block on unrecognized output. To contribute a rule, start with the [verification pipeline](../parity-core/README.md#verification-contract) and [validation commands](../parity-core/README.md#validation).
