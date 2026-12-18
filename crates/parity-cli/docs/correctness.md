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
- The [scalar subset](../../parity-core/README.md#supported-subset) applies to all declarations. Each function has at most four inputs, including the result parameter for a postcondition. Every path needs an explicit return or a primitive throw. Helpers and spec functions cannot throw. String labels can terminate a computation but cannot feed numeric or Boolean operations. Objects, exceptions from arbitrary calls, loops, mutation and asynchronous functions are outside this contract.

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

Each reducer is checked independently, starting at its zero-argument initializer. It consumes the current primitive state and zero to three Boolean event parameters and returns the next state. Supply at least one property. Invariants must hold initially and after every transition. An eventual property must hold at least once on every infinite event stream, possibly initially. Events arrive forever with no fairness assumption. There is no implicit stuttering, browser event loop or concurrency model.

Parity enumerates reachable states breadth first using `Object.is` equality. It checks every event tuple at each state. The eventual check starts with states satisfying the goal and repeatedly adds states whose successors are all included. Outside that set there is always a successor avoiding the goal. Following these edges until a state repeats constructs a counterexample. Reaching a 129th distinct state before closure yields `INCONCLUSIVE`. Matching a finite prefix earns no positive verdict.

## Scan a Git worktree

```sh
parity verify --root apps/web > coverage.json
jq '.coverage, [.files[] | .entries[]? | select(.status == "VIOLATED")]' coverage.json
```

This checks the default normal-return policy for isolated exports. The inventory includes tracked and non-ignored untracked JS, TS, MJS, MTS, JSX, TSX, CJS and CTS files. JSX, CommonJS, declarations, empty export sets and unsupported syntax block success. Other assets contribute to the snapshot hash only. A new file check cannot start after 90 seconds. File counts and nested export counts are separate. This mode excludes application startup, dynamic dispatch, UI behavior and business rules.

## Read evidence and gaps

Exit 0 requires every export to pass. Exit 1 reports a witnessed violation, potentially alongside unresolved work. Exit 2 indicates no confirmed violation and incomplete verification. Always inspect coverage. `UNSUPPORTED`, `TIMEOUT` and `INCONCLUSIVE` all block approval.

`SOLVER_VERIFIED` relies on Z3 UNSAT for the universal obligations. `WITNESSED` supplies only an example satisfying the precondition. `MODEL_CHECKED` relies on closed state exploration. Node checks the lowered expressions for scalar witnesses and checks the initializer, recorded transitions and predicates for state models. It never loads user source. The interpreter supplies completion details. Parsing, binding resolution, lowering, contract composition, binary64 modeling, solver encoding, graph exploration and the toolchain remain trusted. None of these verdicts supplies a Lean source proof. The schema checks report structure. Consumers should rerun verification against trusted inputs to establish authenticity.
