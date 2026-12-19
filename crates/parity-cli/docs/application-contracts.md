# Verify an application against contracts

Run this from the repository root after [building Parity](../README.md#build-from-source). The app and its workspace packages share one compiler invocation.

```sh
parity verify --root apps/web --application --packages packages > report.json
jq '{status, phases, coverage, blockers: .inventory.blockers}' report.json
```

The command checks every supported runtime export for normal return, follows imports and JSX inputs, and checks selected state updates. No function name or input domain is required. The [scalar domain](correctness.md#choose-the-contract) applies to exported functions. The site checks use facts about the actual expressions passed by callers.

**An incomplete result blocks approval.** The web app currently produces exit 2. Inspect the individual checks to find a useful next requirement or unsupported language construct.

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

- **Framework imports.** Only the app root receives conditional credit for the named client exports of React 19.3.1 and the default export of Next 16.5.0's `next/dynamic`. The exact versions must appear in `dependencies`. A manifest declares the intended interface. Parity cannot authenticate the installed package, prove which server or client condition a bundler chose, or infer that calling the imported function is safe. The automatic JSX runtime retains its separate assumption. Suspense, StrictMode and Fragment checks cover plain configuration shape.
- **Lazy components.** For direct calls to imported React `lazy` or Next `dynamic`, a zero-argument loader returning a literal import must resolve to a known default function. Next also supports the two-statement form `const m = await import("./view"); return m.View;` inside an async loader. A stable wrapper binding carries the provider's parameter requirements to JSX consumers across modules. Unknown options, stars on the loaded module, a namespace exporting `then`, indirect callees and missing providers block credit. The model assumes fulfilled imports, standard promises, no custom thenable or default properties on functions, and unchanged forwarding of props. Loading failures, rendering and Suspense scheduling are outside the contract.
- **Return values.** A direct call used as an argument or component property can supply a fresh data shape or forward an input. Summaries use synchronous, single-return functions with stable simple parameters, no defaults and at most 16 inputs. Parity follows unchanged argument lists through up to 12 declarations, including imported helpers. The `returns` field lists consulted declarations. Missing arguments are undefined. A summary is conditional on normal completion and stable input data through binding. It gives no termination or purity guarantee.
- **State.** A directly assigned `let` binding or a direct named `useState` call destructured into a local constant pair must preserve its initializer's Boolean, string or number kind. Parity checks all recorded writes, including closures. Each supported transition maps the whole kind back into itself, so induction covers arbitrary finite update sequences. A known different kind violates this site policy even if the write is unreachable or an intentional type change. Unknown initializers, unknown updates, escaped setters and unmodeled hook protocols remain open. A Boolean successor pair gives the output for previous false and true respectively. A null pair carries no exact value claim. Numeric kind includes NaN and infinities. The policy excludes object mutation, callback ordering, hook placement, initialization effects and exceptions before a write.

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

In the JSON report, `state.transitions[].dispatch` lists the writes or unresolved uses found from a setter reference. Each `via` hop records the call in the preceding module and the input, declaration and reference in the provider module. An `argument` identifies the value supplied by the last caller. An `event` identifies the handler, HTML element and field in the final module. Byte ranges use emitted JavaScript. Require the approved `policy.react_events` value and semantic model `compiled-application-contracts-v2` in CI. The schema also reads earlier v1 reports.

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
