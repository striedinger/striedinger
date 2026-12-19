# Verify an application against contracts

Run this from the repository root after [building Parity](../README.md#build-from-source). The app and its workspace packages share one compiler invocation.

```sh
parity verify --root apps/web --application --packages packages > report.json
jq '{status, phases, coverage, blockers: .inventory.blockers}' report.json
```

The command checks every supported runtime export for normal return, follows imports and JSX inputs, and checks selected state updates. No function name or input domain is required. The [scalar domain](correctness.md#choose-the-contract) applies to exported functions. The site checks use facts about the actual expressions passed by callers.

**An incomplete result blocks approval.** The current web snapshot produces exit 1. One state slot starts with an imported string and is later cleared to null. The application explicitly permits this, but the selected policy only allows an empty value when the slot started empty. Other obligations remain open. Inspect the individual checks to find a useful next requirement or unsupported language construct.

```sh
jq '.project.modules | to_entries[] | .key as $module |
    .value.checks[] | select(.status != "MODEL_CHECKED") |
    {module: $module, kind, reason, span, provider, state}' report.json
```

## Require a property that spans multiple calls

In a Git worktree, save this reducer in `sample/step.ts`.

```ts
export function step(active: boolean, ready: boolean) {
  return ready ? !active : active;
}
```

Save this requirement in `progress.ts` outside the sample directory.

```ts
export const initial_step = () => false;
export const eventually_step = (active: boolean) => active;
```

```sh
parity verify --root sample --application --boolean-reducer step.ts progress.ts > result.json
jq '.phases, .reducers[0].entries[0].graph' result.json
```

The export can return normally and still fail the progress requirement. An infinite stream of false events keeps the state false. Expect exit 1 and a trace with a repeating state. Replace the body with `return !active;` and repeat. Both checks should pass. This change enforces the stated requirement and also changes the behavior on false events. Review the requirement before accepting any repair.

Each `--boolean-reducer SOURCE SPEC` selects one **original** module path relative to the scanned root and a specification path relative to the working directory. Specify up to 16 distinct modules after the optional packages flag and before scalar flags. The checker uses the same emitted module bytes as the export check. It checks every reducer in that module using the [state machine rules](correctness.md#check-a-state-machine). At least one invariant or eventual requirement per reducer is mandatory. The initial state and Boolean event domain are assumptions. Graph closure, Node replay, a 128-state limit and the absence of a fairness assumption apply. Use the standalone model command to generate a Lean graph certificate.

Add `--spec requirements.ts` to require scalar contracts as well. A scalar specification must cover every runtime export. A reducer specification covers only its selected file. The two policies are independent.

## What the additional checks mean

These rules extend the [compiler, workspace and boundary model](boundaries.md). All ranges use emitted JavaScript byte offsets. The program under inspection never runs.

- **Framework imports.** Only the app root receives conditional credit for the [listed client exports](../../parity-core/src/frontend/application_graph/boundaries/framework.rs) of React 19.3.1, React DOM 19.3.1 and Next 16.5.0. React DOM and Next also require the React pin. Next covers selected names from `next/navigation` and default imports from `next/dynamic`, `next/link`, `next/form` and `next/image`. The exact versions must appear in `dependencies`. A manifest declares the intended interface. Parity cannot authenticate the installed package, prove which server or client condition a bundler chose, or infer that calling the imported function is safe. The automatic JSX runtime retains its separate assumption. Suspense, StrictMode, Activity and Fragment checks cover plain configuration shape. For local components, a configuration object with spreads can establish a non-null outer object for flat parameter binding. It supplies no evidence about nested properties, host element content or evaluation of a spread.
- **Lazy components.** For direct calls to imported React `lazy` or Next `dynamic`, a zero-argument loader returning a literal import must resolve to a known default function. Next also supports the two-statement form `const m = await import("./view"); return m.View;` inside an async loader. React accepts the corresponding `return { default: m.View };`. Either selection may await a stable zero-argument synchronous helper returning a literal dynamic import, including a helper reached through re-exports. The request resolves relative to the helper. A stable wrapper binding carries the provider's parameter requirements to JSX consumers across modules. Unknown options, stars on the loaded module, a namespace exporting `then`, indirect callees and missing providers block credit. The model assumes fulfilled imports, standard promises, no custom thenable or default properties on functions, and unchanged forwarding of props. Loading failures, rendering and Suspense scheduling are outside the contract.
- **Return values.** A direct call used as an argument or component property can supply a fresh data shape or forward an input. Summaries use synchronous, single-return functions with stable simple parameters, no defaults and at most 16 inputs. Parity follows unchanged argument lists through up to 12 declarations, including imported helpers. The `returns` field lists consulted declarations. Missing arguments are undefined. A summary is conditional on normal completion and stable input data through binding. It gives no termination or purity guarantee.
- **State.** Each assigned simple `let` binding and supported local `useState` pair must retain one outer kind after every modeled update. An initially empty slot may return to its original empty value.

## Check state that starts empty

Suppose a user can select an item and clear the selection.

```tsx
import { useState } from "react";

function choose(send, rows) {
  const match = rows.find((row) => row.enabled);
  if (match) send(match.id);
}

export function Editor() {
  const [id, setId] = useState(null);
  function selectFirst() {
    choose(setId, [
      { id: 1, enabled: true },
      { id: 2, enabled: false },
    ]);
  }
  return (
    <>
      <button onClick={selectFirst}>Choose</button>
      <button onClick={() => setId(null)}>Clear {id}</button>
    </>
  );
}
```

The default application check follows the positional arguments. Both IDs are numbers, and the button restores `null`. The inferred invariant allows the kinds `null` and `number`. The JSON fields `state.initial_empty` and `state.invariant` report them separately. JSX still blocks the separate scalar export check.

| Change                                          | State check   | Reason                                                                                           |
| ----------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------ |
| Replace the clear operation with `setId(false)` | `VIOLATED`    | A second payload kind conflicts with the numeric writes.                                         |
| Change one ID to a string                       | `UNSUPPORTED` | The field has no uniform kind. The checker does not predict which row the predicate will select. |
| Pass the array to an unknown helper             | `UNSUPPORTED` | The helper might replace an element or change its ID.                                            |

Parity checks every recorded write, including closures. An initializer of `null` or `undefined` establishes the empty value. An omitted hook argument or uninitialized local starts at `undefined`. Loop iteration bindings receive values from the loop and are excluded from this rule. Parity requires evidence for one nonempty payload kind. Without it, the check remains `UNSUPPORTED` with reason `unestablished_payload`. A slot initialized with a payload cannot later acquire an empty value. A definite conflict violates this site policy even if the write is unreachable or the type change is intentional.

The permitted kinds are Boolean, string, number, BigInt, record and array. Numeric kind includes NaN, signed zero and infinities. Record and array mean the outer value produced by an object or array literal or a recognized operation with that result kind. Their properties, element kinds, identity, mutation and alias relationships are outside this invariant. Two records with different fields can pass. A Boolean successor pair reports the output for previous false and true respectively. A null pair carries no exact value claim.

The analysis uses normal results of expressions, including immutable bindings, supported arithmetic, literal allocations, array and string length, and branches with matching kinds. The local expression pass visits up to 128 nodes through ten levels. A second pass can link multiple expressions as described below. Each accepted write preserves the invariant for every allowed previous kind, which covers arbitrary finite update sequences by induction. Checks do not establish safe reads before assignment, reachability, hook placement, callback order, initialization effects or absence of exceptions.

### Follow a value across modules

Save the first function in `limits.ts` and the component in `editor.tsx` in the same project with the supported React pin.

```ts
export function clamp(value: number) {
  if (value < 0) return 0;
  return Math.min(value, 60);
}
```

```tsx
import { useState } from "react";

import { clamp } from "./limits";

export function Editor() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(clamp(count + 1))}>{count}</button>;
}
```

By default, the checker cannot assume what `Math.min` does. If the host guarantees standard ECMAScript globals, use the additional option below. With both optional flags, put `--react-events` first.

```sh
parity verify --root apps/web --application --packages packages --react-events --standard-globals > linked.json
jq '.project.modules[].checks[] | select(.state.sources) | {status, span, state}' linked.json
```

Under that assumption, both normal returns produce a number. Changing **both** exits to return strings violates the numeric slot policy. Changing just one leaves an unresolved join. The analysis does not use the parameter annotation, prove the range of the value or require either branch to be reachable.

- **Definitions and calls.** The compiler records stable symbols, links named bindings through ESM exports, substitutes the actual arguments of direct synchronous calls and joins all modeled normal exits. Omitted arguments are undefined. Branches can return or throw. Implicit fallthrough, generators, async helpers, try/finally and unknown return kinds block that return summary. Directly invoked private function declarations can also supply a parameter kind inside the body if every reference is a supported call and all inputs agree. An export, escape, reassignment or spread prevents this inference.
- **State dependencies.** Zero-argument inline initializers with a single return and recognized named lazy initializers can establish a hook seed. A checked nonempty state invariant may supply another check. Up to three rounds publish newly established invariants before the final checks. Each round can read only earlier facts. A cycle without independent evidence stays open. A non-null binding may justify flat object destructuring. It cannot prove field contents or iteration safety.
- **Host assumptions.** The existing standard-prototype contract covers selected operations on established primitive receivers, such as string trimming. The separate `--standard-globals` contract assumes the [recognized unshadowed bindings and members](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/lower.rs) have their standard meaning, including [Math](https://tc39.es/ecma262/#sec-math-object), [Number](https://tc39.es/ecma262/#sec-number-objects), BigInt, Date, Array and Object operations. Do not enable it in a host that intercepts or replaces these operations. The checker uses the normal result kind only. For example, this says nothing about when a BigInt conversion throws, whether a number is finite or whether two calls to `Date.now` agree.
- **Limits and evidence.** A linked query has 256 evaluation steps and 24 levels. Summaries allow 16 parameters, 16 exits, 128 statements and 16 levels of blocks. Private parameter inference examines up to 16 call sites. `state.sources` and the optional check-level `sources` list up to 64 distinct consulted origins with emitted module and byte range, classified as `binding`, `return`, `argument`, `state` or `global`. These lists aid review. They are not replayable proofs. A missing required fact leaves the site unresolved. Exhausting the shared project budget aborts analysis.

### How collection reads are checked

The caller must supply a fresh dense array literal of 1 to 64 fresh record literals with up to 16 plain fields each. Each field read must be an own data property of every row. All values of the selected field must share a known kind. Parity uses the standard [ECMAScript array operations](https://tc39.es/ecma262/#sec-array.prototype.map) under the reported unmodified-prototype assumption. It inspects all uses of the collection and element bindings, including captures. Supported uses include read-only length, inline single-parameter callbacks to `map`, `find` and `findIndex`, and a stable local holding the result of `find`. A missing match may throw on an unguarded access. The state check only concerns completed writes.

The checker allows up to 16 uses of the collection and 64 references per element binding. Holes, spreads in the input, getters, reassignment, leaking a row, exposing the callback's array argument and unsupported references prevent selection credit. In `state.transitions[].dispatch[].selection`, `array` marks the caller's literal, `iteration` marks the provider's operation, and `input`, `field` and `length` identify the data source. The React event contract is required for JSX props.

## Trace a setter from a caller to a write

The default application check now follows stable positional parameters across direct calls and re-exports. It recognizes signed numeric literals and local constant aliases of primitive literals. For `function assign(cb, value) { cb(value) }`, Parity checks each actual argument at its own call site. Passing a string to a Boolean slot violates the selected state policy. A parameter annotated `boolean` with no runtime evidence leaves the write open.

For React components, you can additionally select the HTML event contract. Use this only for a tree where the assumptions below hold.

```sh
parity verify --root apps/web --application --packages packages --react-events > events.json
jq '.project.modules | to_entries[] | .key as $caller |
    .value.checks[] | select(.kind == "hook_state") |
    .state.transitions[]? | select(.dispatch) |
    {caller: $caller, setter: .span, output, dispatch}' events.json
```

Consider a numeric state slot and a field component.

```tsx
import { useState } from "react";

function Amount({ commit }) {
  return <input type="number" onChange={(event) => commit(event.currentTarget.valueAsNumber)} />;
}

export function Order() {
  const [amount, setAmount] = useState(0);
  return <Amount commit={setAmount} />;
}
```

With React pinned to `19.3.1` in the root dependencies and `--react-events` enabled, Parity connects `setAmount` to `commit` by symbol. The HTML getter returns a number, including NaN for an empty or invalid input. Changing the getter to `value` produces a string and violates this slot's invariant. An opaque event, an escaped callback or a handler that calls an unknown helper leaves the affected use unresolved. JSX execution still blocks the separate scalar export check.

### What the event contract assumes

- React alone consumes the modeled descriptors and dispatches the registered handlers. Application code does not inspect, clone, replace or manually invoke those props. This assumption covers the complete scan, including libraries that receive children.
- The host dispatches genuine synchronous [React events](https://react.dev/reference/react-dom/components/common#react-event-object). The receiver is the matching HTML element with standard, unmodified Web IDL getters. Parity recognizes direct inline `onChange` and `onInput` handlers that immediately pass one `event.currentTarget` property to the callback. It does not infer a type from `event.target`, a TypeScript annotation or a component name.
- The [input interface](https://html.spec.whatwg.org/multipage/input.html#htmlinputelement) supplies string `value`, Boolean `checked` and numeric `valueAsNumber`. Only string `value` is modeled on [select](https://html.spec.whatwg.org/multipage/form-elements.html#htmlselectelement) and [textarea](https://html.spec.whatwg.org/multipage/form-elements.html#htmltextareaelement). A type check says nothing about a value's validity, range or business meaning.

The checker records each stable callback reference and follows forwarded bindings for up to eight calls. The 64-node search budget includes the initial reference. Exhaustion blocks credit. Passing callbacks through unverified functions, aliasing a callback, accessing `arguments` in a provider, or exceeding a search limit can block the analysis. A reference to `eval` blocks all state checks in its module because dynamic code could introduce hidden writes. Only the sites that pass the checks receive credit. The verifier makes no prediction that a particular user interaction occurs.

In the JSON report, `state.transitions[].dispatch` lists the writes or unresolved uses found from a setter reference. Each `via` hop records the call in the preceding module and the input, declaration and reference in the provider module. An `argument` identifies the value supplied by the last caller. An `event` identifies the handler, HTML element and field in the final module. Byte ranges use emitted JavaScript. Require the approved values of `policy.react_events` and `policy.standard_globals` and semantic model `compiled-application-contracts-v4` in CI. The schema also reads v1 through v3 reports. Compare checks by module, emitted range and request index where applicable. Array ordering can change as new loaders resolve.

## Gate a change

Use the [application contract schema](../application-contracts.schema.json). Check the snapshot hashes, selected package roots, policy, toolchain and specification hashes against trusted values. A schema validates structure. Rerun the checker on trusted inputs to establish authenticity.

| Field                                 | Meaning                                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `phases.exports`                      | Every file must pass all scalar solver obligations. Missing and unsupported exports block success.                      |
| `phases.sites`                        | All recorded site contracts must pass. No recorded sites yields `NOT_APPLICABLE`.                                       |
| `phases.reducers`                     | Every selected model must close and satisfy its requirements. Omission yields `NOT_APPLICABLE`.                         |
| `coverage.files` and `coverage.sites` | Separate denominators. The total call inventory also includes calls outside the selected site policy.                   |
| `status`                              | Exit 0 requires `MODEL_CHECKED` for the conjunction. Exit 1 means a violation. Exit 2 means verification is incomplete. |

A passing report trusts compilation, binding resolution, abstract state and shape rules, solver results, graph construction and replay. It does not establish a Lean source theorem or general application correctness. Missing guarantees include module startup, framework transformations, arbitrary effects, heap aliases and requirements that no one specified.
