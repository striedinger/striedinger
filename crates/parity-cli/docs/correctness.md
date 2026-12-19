# Checking correctness with Parity

A rewrite can preserve an old bug. Start by writing the property you care about, run it against the current implementation, then check any repair against the same requirement. The commands below use the [native CLI](../README.md#build-from-source) and print [versioned JSON](../correctness.schema.json).

## Find a violation

Save this implementation in `old.ts`.

```ts
export function cap(n: number) {
  return n;
}
```

Save the requirement in `spec.ts`. For every number except NaN, the result must be at most 100.

```ts
export function requires_cap(n: unknown) {
  return typeof n === "number" && n === n;
}

export function ensures_cap(result: number) {
  return result <= 100;
}
```

```sh
parity verify old.ts --spec spec.ts > result.json
jq '.entries[].obligations[] | {kind, status, witness, counterexamples}' result.json
```

Expect exit 1 and `VIOLATED`. Positive infinity satisfies the precondition and fails the postcondition. Numbers in a witness are hexadecimal IEEE 754 binary64 bit patterns. For example, `7ff0000000000000` means positive infinity. Null, undefined and booleans have distinct tags.

## Check a repair

Save this implementation in `new.ts`.

```ts
export function cap(n: number) {
  return typeof n === "number" && n > 100 ? 100 : n;
}
```

```sh
parity verify new.ts --spec spec.ts
parity refine old.ts new.ts --spec spec.ts
```

Both should return `SOLVER_VERIFIED`. Changing the implementation to always return 100 still satisfies the postcondition. Refinement rejects it because it changes previously valid outputs such as zero.

For each input in the runtime domain, let P be the precondition and Q be normal completion with a postcondition that returns exactly true. Refinement requires both:

- When P holds, the candidate satisfies Q.
- When P is false or the original satisfies Q, both completions agree in kind and value under `Object.is`. This includes primitive throws and the sign of zero.

This allows a change precisely on inputs where P holds and the old implementation fails Q. A weak Q leaves the replacement considerable freedom on those inputs. Keep the spec, baseline, domain and intrinsic flags under trusted review. This command records their identities and assumptions. It does not authenticate them.

## Choose the contract

- `parity verify file.ts` asks whether every supported call returns normally. A reachable explicit primitive throw violates this policy even if the author intended it. The check can pass for a function that returns an incorrect value.
- `--finite` additionally requires a finite number. JavaScript permits infinities and NaN, so use this policy only where appropriate.
- `--spec spec.ts` requires an exported `ensures_NAME(result)` or `ensures_NAME(result, ...inputs)` per runtime export. The latter spells out every input as a separate parameter. An optional `requires_NAME(...inputs)` takes exactly the original parameters. Use `default` for a default export. Unknown, missing and extra specification exports block success. Private pure helpers are allowed.
- A precondition must return a Boolean everywhere. Parity checks that separately, then requires a concrete replayed input where it holds. Empty or undecidable preconditions block verification. Without a precondition every input is in scope.
- Each parameter independently ranges over all binary64 numbers, booleans, null and undefined by default. TypeScript types never restrict the runtime domain. Optional `--domain number,boolean` and the [scalar intrinsic flags](api.md) have the same meaning as in `compare`. A domain list must match every export.
- The [scalar subset](../../parity-core/README.md#supported-subset) applies to all declarations. Each function has at most four inputs, including the result parameter for a postcondition. Every path needs an explicit return or a primitive throw. Local helpers can throw primitive values. Parity propagates the first abrupt completion in evaluation order, including discarded initializers, arguments, short-circuited expressions and nested calls. Specification predicates must be nonthrowing. String labels can terminate a computation but cannot feed numeric or Boolean operations. Objects, exceptions from arbitrary calls, loops, mutation and asynchronous functions are outside this contract.

## Check a nullable field

Save the following in `read.ts` and run `parity verify read.ts --nullable-field count`.

```ts
export const read = (x: { count: number }) => x.count;
```

Parity reports a `TypeError` for both null and undefined. Replace `x.count` with `x?.count ?? 0` and check again. The function now returns normally. Adding `--finite` still finds counterexamples because the field can be NaN or infinite.

This mode requires one argument per export. The argument is null, undefined or an ordinary object with the specified immutable own data field. Its value ranges over the default scalar domain. Missing properties, getters, proxies, other keys and object identity are outside the contract. Parity supports direct and optional reads, negation of the receiver and strict checks against null or undefined. Internally the first scalar encodes absence and the second encodes the field. Counterexamples reconstruct the actual argument shape. Observable failure here is a property access TypeError, excluding error identity, message and stack. Use only result-only postconditions. Explicit throws, custom domains, preconditions and refinement cannot be combined with this mode.

## Check a state machine

Save this reducer in `step.ts` and the properties in `progress.ts`.

```ts
export function step(state: number, ready: boolean) {
  return ready ? 1 : state;
}
```

```ts
export const initial_step = () => 0;
export const invariant_step = (s: number) => s === 0 || s === 1;
export const eventually_step = (s: number) => s === 1;
```

```sh
parity model step.ts --spec progress.ts --boolean-actions > model.json
jq '.entries[] | {obligations, graph}' model.json
```

The invariant passes. The eventual property fails because `false` can repeat forever. The trace lists state and event indices into `graph.states` and `graph.events`. Start at state zero. For each event index k at state i, follow `graph.successors[i][k]`. A non-null `repeat_from` is the trace position where the infinite loop starts.

Each reducer is checked independently, starting at its zero-argument initializer. It consumes the current state and Boolean event parameters and returns the next state. Supply at least one property or select `--infer`. Invariants must hold initially and after every transition. An eventual property must hold at least once on every infinite event stream, possibly initially. Events arrive forever with no fairness assumption. There is no implicit stuttering or browser event loop. Use explicit tasks for interleavings.

Parity enumerates reachable states breadth first using `Object.is` equality. It checks every event tuple at each state. The eventual check starts with states satisfying the goal and repeatedly adds states whose successors are all included. Outside that set there is always a successor avoiding the goal. Following these edges until a state repeats constructs a counterexample. Reaching a 129th distinct state before closure yields `INCONCLUSIVE`. Matching a finite prefix earns no positive verdict.

## Infer reachable values and certify a reducer

State can be a scalar, a flat record with static identifier keys or a dense array. Each transition must return the same shape, including key order. The state and event arguments together must fit in four scalar slots. Use direct field reads or constant numeric indices. A new value replaces the entire state at each tick. There is no heap, mutation, sparse array, nested object or identity observation.

Save this reducer as `switch.ts`.

```ts
export const step = (s, event) => ({ active: !s.active, n: event ? 1 : 0 });
```

Save its obligations as `switch-spec.ts`.

```ts
export const initial_step = () => ({ active: false, n: 0 });
export const invariant_step = (s) => s.n >= 0;
export const eventually_step = (s) => s.active;
```

```sh
parity model switch.ts --spec switch-spec.ts --boolean-actions --infer --emit-lean switch.lean > result.json
jq '.entries[].inferred, .proof_artifacts' result.json
parity model switch.ts --spec switch-spec.ts --boolean-actions --infer --check-lean switch.lean
```

The four reachable states have `active` in {false, true} and `n` in {0, 1}. With `--infer`, the initializer alone suffices. The result lists exact per-slot sets in shape order after closure. The Cartesian product can include unreachable combinations. Node regenerates the Boolean event tuples from the lowered signatures and checks the initial state, reachable graph, each recorded successor, predicate tables and membership in both directions. No inferred domain is used to prune exploration. This establishes what the model reaches under the supplied initializer and event assumptions. Those assumptions still require validation against the application.

Both Lean flags require a successful closed model. Emission creates a fresh file. Checking regenerates the bytes from the same source paths, hashes, graph and policy, compares the file and runs only regenerated text. The proof uses case analysis for safety and inferred membership. A decreasing natural-number rank proves eventual reachability on every infinite event stream, including streams that leave the goal after visiting it. The pinned Lean kernel checks the theorems and Parity requires an empty axiom audit. A mismatch, timeout or failed proof blocks approval. The verdict remains `MODEL_CHECKED`. The theorem covers the finite transition and predicate tables. It trusts their construction from source. A digest binds the artifact to its inputs without authenticating who approved them.

## Find a lost update

Model suspension points explicitly. Save these phases in `tasks.ts`. The shared array contains the current value, A's saved copy and a count of committed increments.

```ts
export const start_a = (s) => [s[0], s[0], s[2]];
export const resume_a = (s) => [s[1] + 1, s[1], s[2] + 1];
export const start_b = (s) => [s[0] + 1, s[1], s[2] + 1];
export const resume_b = (s) => [s[0], s[1], s[2]];
```

Save this specification in `tasks-spec.ts`.

```ts
export const initial_shared = () => [0, 0, 0];
export const invariant_shared = (s) => s[0] === s[2];
```

```sh
parity model tasks.ts --spec tasks-spec.ts --boolean-actions --tasks > race.json
jq '.entries[].schedule' race.json
```

A starts, B increments and A resumes from its stale copy. The count reaches two while the value is one. Switching A to read the current value removes this witness. The counters then grow without bound, so exploration hits the limit. A larger application needs an inductive argument or a justified finite abstraction.

Each of one to eight named tasks exports a matching `start_NAME` and `resume_NAME` of identical arity. Every tick chooses one task with fresh Boolean parameters. One pending bit per task selects the phase. Store any data that must survive suspension explicitly. Bit positions follow the task order in `implementation`. Use `invariant_shared` and/or `eventually_shared` to check shared state. All interleavings are considered, including starvation. JavaScript promises, automatic extraction of async bodies, fairness, timers, cancellation and host queue ordering are outside this model.

## Scan a Git worktree

```sh
parity verify --root apps/web > coverage.json
jq '.coverage, [.files[] | .entries[]? | select(.status == "VIOLATED")]' coverage.json
```

This checks the default normal-return policy for isolated exports. Add `--finite` or `--spec ../requirements.ts` for stronger requirements. Keep requirements outside the scanned tree. A specification applies to every matching export name across files. Share predicates through private helpers. Missing or unused specifications block success.

The linker resolves named and default imports through acyclic relative `.js` and `.mjs` paths, mapping `.ts` and `.mts` sources to their emitted names. Parity substitutes the actual scalar helper body into callers. It never assumes another export's postcondition. Verify any precondition needed by a caller as part of its own requirement. Reassignment, throwing imports, custom loaders, package aliases and unsupported module initialization block linked verification.

The inventory includes tracked and non-ignored untracked JS, TS, MJS, MTS, JSX, TSX, CJS and CTS files. JSX, CommonJS, declarations, empty export sets and unsupported syntax block success. Other assets contribute to the snapshot hash only. A new file check cannot start after 90 seconds. File counts and nested export counts are separate. This mode excludes application startup, dynamic dispatch, UI behavior and business rules.

To check the pinned TypeScript output, use `--compiler` immediately after the root. For import, JSX and argument obligations use `--boundaries`. See [how the two policies differ](boundaries.md).

## Read evidence and gaps

Exit 0 requires every export to pass. Exit 1 reports a witnessed violation, potentially alongside unresolved work. Exit 2 indicates no confirmed violation and incomplete verification. Always inspect coverage. `UNSUPPORTED`, `TIMEOUT` and `INCONCLUSIVE` all block approval.

`SOLVER_VERIFIED` relies on Z3 UNSAT for the universal obligations. `WITNESSED` supplies only an example satisfying the precondition. `MODEL_CHECKED` relies on closed state exploration. Node checks the lowered expressions for scalar witnesses and checks the initializer, recorded transitions and predicates for state models. It never loads user source. The interpreter supplies completion details. Parsing, binding resolution, lowering, contract composition, binary64 modeling, solver encoding, graph exploration and the toolchain remain trusted. None of these verdicts supplies a Lean source proof. The schema checks report structure. Consumers should rerun verification against trusted inputs to establish authenticity.
