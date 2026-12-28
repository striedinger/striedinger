# Verify an application against contracts

Run this from the repository root after [building Parity](../README.md#build-from-source). The app and its workspace packages share one compiler invocation.

```sh
parity verify --root apps/web --application --packages packages > report.json
jq '{status, phases, coverage, blockers: .inventory.blockers}' report.json
```

The command checks supported routines for normal return, follows imports and JSX inputs, and checks selected state updates. No function name or input domain is required. The [scalar domain](correctness.md#choose-the-contract) applies to exported functions. The site checks use facts about the actual expressions passed by callers.

**An incomplete result blocks approval.** The current web snapshot produces exit 1. The SVG preview starts with an imported string and can be cleared to null. The image metadata tool declares an uninitialized binding and assigns null on an error path. Both conflict with the selected empty-value policy. Neither finding alone establishes an application bug. Other obligations remain open. Inspect the individual checks to find a useful next requirement or unsupported language construct.

```sh
jq '.project.modules | to_entries[] | .key as $module |
    .value.checks[] | select(.status != "MODEL_CHECKED") |
    {module: $module, kind, reason, span, provider, state}' report.json
```

## Check state transitions

Start with `coverage.transitions`. A **site** is an indexed mutable binding or hook. Each row in `state.transitions` represents one potential write, setter use or optimistic rebase. A single setter use can lead to several dispatch targets. A read-only hook can have no writes. `unmapped_sites` counts sites for which the checker could not build a state table. Zero unmapped sites says nothing about code outside the inventory.

```sh
jq '.coverage.transitions' report.json
jq '.project.modules | to_entries[] | .key as $module |
    .value.checks[] | select(.state) | .span as $site |
    .state.transitions[] | select(.status != "PRESERVES") |
    {module: $module, site: $site, span, operation, input_span, output, reason}' report.json
```

Read ranges as half-open UTF-8 byte offsets in the emitted module. The site identifies the declarator or hook call. The write span identifies the binding reference or rebase, and `input_span` identifies the input expression when available. These ranges can move after recompilation.

The invariant allows one nonempty payload kind and, only for a slot that starts empty, its original empty kind. For example, `let x; x = source(); x = null` breaks this policy even if the kind returned by `source()` is unknown. No possible nonempty payload turns `null` into the original `undefined`. A deliberately nullable application can need a different contract.

| Transition    | Meaning                                                                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PRESERVES`   | Under the candidate invariant, this completed write retains the payload kind or restores the original empty kind. Another write can still block the site. |
| `VIOLATED`    | A modeled outcome conflicts with the policy. This is a static rejection. Reachability remains a separate question.                                        |
| `UNSUPPORTED` | Evidence is missing. Inspect `reason` and any nested `dispatch` records.                                                                                  |

Only `MODEL_CHECKED` **sites** establish the invariant. The analysis considers arbitrary finite sequences of the recorded normal write outcomes. It does not establish that writes complete, occur in a particular order, preserve object fields or meet the application's business requirements. For example, [numeric multiplication](https://tc39.es/ecma262/#sec-applystringornumericbinaryoperator) in `total += x * y` can produce a number or BigInt. If `total` is numeric Number state, a BigInt result makes addition throw. A completed assignment still stores a Number. In contrast, `total += x` can store a string.

Parity checks supported synchronous lazy initializers and inline, named and forwarded updaters by joining modeled normal exits. An updater receives the prior kind only when established. Conflicting exits, unsupported control flow, escaped setters and unknown input values can leave the site open. The checker indexes simple single-argument [useOptimistic](https://react.dev/reference/react/useOptimistic) calls and their rebase points without inferring a scheduling or reconciliation guarantee. Other hook shapes and dynamic access can prevent indexing.

### Follow a callback to its inputs

Consider this component and two helpers. Selecting the button calls `choose`, which supplies a number to the handler returned by `relay`.

```tsx
import { useState } from "react";

function choose(receive) {
  receive(42);
}

function relay(write) {
  return (value) => write(value);
}

export function Picker() {
  const [selected, setSelected] = useState(0);
  return <button onClick={() => choose(relay(setSelected))}>{selected}</button>;
}
```

Run `parity verify --root src --application` on a project with the supported React pin. Inspect the hook's `state.transitions[0].dispatch[0].via`. The first hop follows the setter into `relay`. The second follows its returned function into `choose`. Changing `42` to a string breaks the numeric invariant. Passing the returned function to an opaque consumer leaves the transition open. This check says nothing about whether the user clicks or React renders again.

For `choose(value => setSelected(value))`, the checker works backwards from the parameter. It requires a consistent kind across the modeled calls. Private named handlers must account for every reference, including direct calls elsewhere. An ordinary callback receives its argument unchanged. Only a React state action can interpret a supplied function as an updater. The returned-handler rule requires a same-module factory with a single tracked use of its first argument that forwards the handler's unchanged parameter. The analysis limits named inputs to 16 references and dispatch searches to eight hops and 64 visits. Exhausting the search leaves the result unresolved.

Look in `state.sources` for `callback` references and, under `--react-events`, `handler` references through component props. Under `--standard-collections`, eligible inline array callbacks can use a numeric index. Dense primitive literals of one kind also supply element kinds to those callbacks and synchronous `for...of` loops. Shared constant arrays require the [closed collection checks](#trace-a-mapped-choice-into-a-setter) and record a `closed_element` source. A typed parameter alone supplies no runtime evidence.

For numeric compound addition, the checker also follows stable bindings, branches and all supported normal returns of synchronous helpers. A possible string result, an unknown exit or an async helper blocks this numeric rule.

### Plan runtime guards for unresolved writes

Start with an untrusted value that can change an accumulator's kind.

```ts
export function total(items: { cost: number }[]) {
  let amount = 0;
  for (const item of items) amount += item.cost;
  return amount;
}
```

At runtime `total([{ cost: "4" }])` can return the string `"04"`. The annotation has been erased. A check on the exact value read from `item.cost` can enforce a numeric input, even if a getter would give a different result on the next read.

```sh
parity verify --root src --application --plan-state-guards --emit-lean /tmp/guarded.lean > plan.json
jq '{status,original:.coverage.transitions,guarded:.state_guards|{scope,sites,writes}}' plan.json
jq '.state_guards.modules | to_entries[] | {module:.key,edits:.value.edits}' plan.json
parity verify --root src --application --plan-state-guards --check-lean /tmp/guarded.lean
```

Expect a nonzero exit when the original application has open or failing obligations. Parity leaves your files alone. It builds a separate JavaScript candidate in memory, reparses the modules, resolves the graph and rechecks the targeted state sites. For ordinary input guards each edit wraps the input expression once. A numeric guard has the following effect.

```js
amount += ((v) => {
  if (typeof v !== "number") throw "Parity expected number";
  return v;
})(item.cost);
```

This changes behavior. The check accepts negative zero, infinities and NaN. It rejects strings, objects with numeric coercion, booleans and other values that may have been valid inputs. A setter guard can also reject a valid React updater function. An exception can be caught and alter later control flow. Review the contract before adapting any edit. The original snapshot, status, coverage, trace binding and gate keep their original meanings. **Never add candidate successes to original coverage.**

The primitive input rule handles non-nullable number, BigInt, string and boolean sites with an established payload and unresolved assignment or direct dispatch inputs. It also handles numeric `+=`. All unknown writes at a selected site must qualify. Sites with unresolved setter escapes use the separate adapter rule below. The input rule skips explicit updater bodies, mixed protocols, missing initial kinds and other unmodeled writes. Overlapping ranges, more than 4,096 edits, a module over 64 KiB, lost state sites, changed prior state verdicts or failed target checks block the plan. The analysis makes no claim about how often a guard succeeds.

Read `state_guards.modules[path].sites[].requires` as a conjunction of conditions on the **original program**. Every time that exact expression supplies a value to its write, the value's runtime kind must belong to `admitted`. For a direct assignment or a React data argument this means the existing primitive kind. For BigInt addition it means BigInt. For [Number addition](https://tc39.es/ecma262/#sec-applystringornumericbinaryoperator), numbers, booleans, null and undefined all produce a Number on normal completion. A string can cause concatenation. The synthesized numeric guard uses a stricter number-only check to avoid silently admitting coercions. These are sufficient conditions. Proving callers satisfy them is a separate obligation.

### Recheck state and destructuring together

Run the ordinary application check first. To explore a change, add `--plan-state-guards` and then `--guard-destructuring`. The latter option uses the resolved JavaScript parameter pattern. It works without TypeScript hints.

```sh
parity verify --root src --application --plan-state-guards --guard-destructuring > plan.json
jq '{status, original: .coverage.sites, candidate: .state_guards.coverage,
     guardedArguments: .state_guards.arguments, conflicts: .state_guards.conflicts}' plan.json
```

For `function show({ title }) { return title }` called as `show(input)`, the generated candidate evaluates `input` once. A small arrow function throws if the value compares loosely equal to null and returns the identical value otherwise. The checker verifies that each inserted test dominates the corresponding destructuring in the new emitted code. It also checks later reads which depend on that test. The argument object can still lack `title`. Getters, default expressions, rest copies and the body can still throw.

- The rule targets [object binding initialization](https://tc39.es/ecma262/#sec-destructuring-binding-patterns-runtime-semantics-bindinginitialization) for flat object parameters. Nested patterns, iterable requirements, missing arguments, spreads and outer defaults remain outside this edit. If another parameter cannot be checked, the planner skips the entire call. Existing violations stay visible.
- The guard can throw before later arguments run, change the exception or turn an async rejection into a synchronous throw. It also rejects the browser's legacy `document.all`. Review each edit before using it. No source is changed.
- `state_guards.coverage` counts the **entire guarded boundary inventory**. The original `coverage.sites`, verdict, startup checks and scalar results remain separate. The checker matches check kinds and adjusted byte ranges, re-resolves the package snapshot, preserves established verdicts and rejects new violations. It does not check behavioral equivalence or repeat a whole application execution.
- `sites` and `writes` count guarded state sites and state edits. `arguments` counts argument edits. A call may need more than one. For `mode: "destructure"`, `site` points to the original call, `input` and `write` to the original argument, and `candidate_input` to the wrapper. All ranges are half-open UTF-8 byte offsets. Reconstruct by applying edits in descending input order and checking both file digests.
- The planner processes edits in source order. Overlaps exclude the conflicting site and all co-dependent shared edits. Inspect `conflicts[file]` for excluded site ranges. The plan is deterministic and may skip other possible combinations. The limit is 4,096 proposed edits across both kinds and 64 KiB per edited module.
- The Lean artifact binds the plan digest. Its state theorems cover the extracted cells. Rust checks the argument edits and the correspondence between the two inventories. A partial certificate can coexist with unresolved checks and violations.

### Trace a write across an await

Try this example in `app/main.ts` in a scratch repository.

```ts
async function handoff(pending, consume) {
  let value;
  try {
    value = await pending;
  } catch {
    return;
  }
  consume(value);
}

async function load() {
  return { ready: true };
}

let current = null;
handoff(load(), (next) => {
  current = next;
});
```

Run the following command and inspect the `binding_state` check for `current`. Read the emitted byte ranges in `state.sources` from the consumer back to `load`.

```sh
parity verify --root app --application --standard-globals --standard-collections \
  --closed-jsx --closed-collections --immutable-data --closed-calls > report.json
jq '.project.modules["main.js"].checks[] | select(.kind == "binding_state")' report.json
```

The initializer permits `null`. Each call to this consumer supplies a record on normal completion. A rejected promise exits the helper before it calls the consumer. Remove the `return` from the catch block and `undefined` can reach the write. A separate obligation for the local variable or an export can keep the overall verdict open.

Models v43 and v44 use the following restrictions.

- A single assignment to a local `let` must immediately follow its declaration, directly or inside a single-statement `try`. A handler must end in a return or throw. Reads before completion, captured reads, additional writes and a finalizer block this inference.
- For direct inline callbacks the compiler checks each invocation of the callback parameter in the context of the originating call. A forwarded promise parameter must have only direct `await` reads. It checks fresh method records for `then`, computed keys, spreads and prototype setters before relying on ordinary promise fulfillment. It makes no guarantee of resolution or scheduling.
- Dense destructuring of a helper result requires evidence for the requested position across all modeled returns. A shallow field read can cross a chain of private readers if the argument stays confined. Writes to nested data can leave the outer field kind intact. Replacing or leaking the outer record invalidates the inference.
- Under the React and collection contracts, the compiler can check selected `Map` and `Set` reads through an audited `useRef` or a private field. It rejects replacement and escape, including a leaked return from `set` or `add`. It also recognizes direct, unconditional custom hook calls that copy an established primitive state value into another stable cell. Initialization and every direct setter call in that hook must use the same parameter. A previous render may supply a different value of that kind.
- `class_instance` groups ordinary allocations from stable base class declarations. The constructor must be absent or use only expression, declaration and throw statements. A derived class or a constructor that can explicitly return an object falls outside the rule. The kind cannot distinguish two classes or justify field reads.

The compiler is trusted for these transfers, module resolution and the absence of unmodeled aliases under the selected contracts. Lean checks preservation over the resulting table. It does not independently lower JavaScript or certify React behavior.

### Check both directions of a task callback

With the same command, keep `handoff` and replace `load` and the write above with the following example.

```ts
function createTask() {
  async function run(work) {
    try {
      const value = await work({ id: 1 });
      return value;
    } catch {
      return undefined;
    }
  }
  return { run };
}

async function load({ id }) {
  return { id };
}

const task = createTask();
let current = null;
handoff(
  task.run((context) => load(context)),
  (result) => {
    if (result) current = result;
  },
);
```

Models v45 and v46 follow two distinct paths.

1. **Into the task.** Parity resolves the factory, checks its fresh return records and audits uses of the receiver. Every called method must name a stable local function that does not depend on `this` or `super`. Every factory return must agree on the selected target. The compiler follows all calls of `work` and checks the destructuring in `load` against their inputs.
2. **Back to the write.** Parity combines the record from `load` with the `undefined` returned on failure. The existing condition excludes `undefined` at the assignment. Without that condition the compiler cannot establish the record-or-null invariant. The result concerns completed writes only.

Look for `record_return`, `allocation`, `argument`, `async_return` and `guard` ranges in the report. Passing the receiver to an unknown helper, replacing a method, exposing the callback, or returning an object with a custom `then` can block this inference. The analysis depends on the selected immutable-data and standard-runtime assumptions. It does not prove which branch runs, that a task completes, or that the fields in the returned record have the right business values.

### Audit state coverage across compiler revisions

The application conformance suite checks the web source inventory as part of its run. Save the report with `python3 crates/parity-cli/applications/check.py --output evidence` from the repository root after building the CLI. Use a new output directory. The file `web-state.json` contains the result for the application and workspace packages without a third-party package snapshot. The suite checks that the compiler accounts for each transition and that each accepted state admits its reported outputs. A passing inventory check can still describe an application with violations.

To compare two reports collected from the same inputs, run

```sh
python3 crates/parity-cli/applications/state_corpus.py before/web-state.json after/web-state.json
```

The comparison follows each original check with one unresolved write, even if the number of pending writes changes. It rejects different snapshots, compiler settings, policies, assumptions or state and write identities. Supply two package-linked reports to compare a linked deployment configuration. Comparing a linked report with an unlinked one would conflate dependency changes with compiler changes.

### Check writes to separate objects

A helper can write the same property on two different objects. Parity keeps the arguments for each call separate. Try this example in an otherwise empty `app/main.ts` inside a Git repository.

```ts
function put(box, value) {
  box.current = value;
}

export function read() {
  const label = { current: "" };
  const count = { current: 0 };
  const alias = label;
  let displayed = "";
  put(alias, "ready");
  put(count, 7);
  displayed = label.current;
  return displayed;
}
```

```sh
parity verify --root app --application --standard-globals --standard-collections \
  --closed-jsx --closed-collections --immutable-data --closed-calls > report.json
jq '.project.modules["main.js"].checks[] | select(.kind == "binding_state")' report.json
```

Follow the `allocation`, `binding`, `argument` and `field` spans in the state evidence. The initial field and every modeled assignment to it must preserve the string kind. Change `put(count, 7)` to `put(alias, 7)` to see the evidence disappear. A conflicting possible write blocks this rule even when a later write could restore the string. The analysis does not establish the final text or the order of calls.

The [field analysis](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/points.rs) starts at a private object literal. It follows stable aliases and simple parameters across direct calls, including resolved ESM imports. It checks at most 32 references per binding and stops at depth 16. Escapes, indirect writes through `arguments`, computed stores and incomplete call targets block this reasoning. Keep the closed caller and immutable data assumptions in mind when interpreting a result.

The compiler also uses the following evidence for state updates.

- A stable local condition such as `const present = value !== undefined` can narrow that same binding on the guarded path.
- A destructuring read such as `const [x] = rows[i] ?? [0]` can use a private collection of fresh rows. Every possible row and the fallback must supply the same kind. This checks a normal result and does not establish that an index is in bounds.
- A string selection can index a local or linked record when the initial key and all setter inputs form a closed set of at most 64 keys. Every key must have an own field of the same kind. An opaque callback blocks this rule.
- A component can receive a record of translated strings. Each traced message must be available through every supported loader alternative and each JSX input must agree. This says nothing about translation quality.
- With standard globals, `const { build } = await import("./provider")` can supply a call target through a resolved module and reexports. The resolver must exclude a namespace export named `then` because it can alter [dynamic import fulfillment](https://tc39.es/ecma262/#sec-finishdynamicimport). A fulfilled result gives no guarantee that loading or calling will succeed.

### Check the callers of an imported selector

Suppose a picker reads a default from a table. Save this module as `app/options.ts`.

```ts
export const rows = [
  { id: "a", label: "Red" },
  { id: "b", label: "Blue" },
];

export function choose(id) {
  return rows.find((row) => row.id === id) ?? rows[0];
}
```

Then save this caller as `app/main.ts`.

```ts
import { choose } from "./options";

export function display(id) {
  const row = choose(id);
  let label = "";
  label = row.label;
  return label;
}
```

Run the command above and inspect the binding for `label`. The [lookup analysis](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/lookups/audit.rs) checks the fallback and every possible row. Both labels are strings, so the assignment preserves the binding's kind regardless of the supplied ID. It says nothing about which label the user should see. Change the second label to a number or let another importer mutate the result of `choose` and run again. The string conclusion should disappear.

The rule requires a nonempty dense literal table, a recognized search with a first-row fallback and a closed set of readers. It can also follow a second search on a nested table, including simple row factories. It stops at 128 rows per array, a shared shape budget of 2,048 rows and properties and a traversal depth of 20. Missing fields, unchecked aliases, receiver-dependent method calls and unknown consumers can all block it.

Other sources have distinct obligations.

- A closure can retain a function parameter from an earlier call. All tracked creation sites must supply the same resolved function. A missing argument, escape or different callback blocks this inference.
- A state setter can receive either a payload or an empty value from different calls. Parity joins the possible inputs. For dependent state it can propose an array payload from a collection operation. The initializer and all updates must still preserve the joint invariant. If a dependency fails, Parity retracts conclusions that rely on it.
- Under the React event and browser assumptions, a synchronous named handler can read a supported input through its only reference in JSX. An indexed file passed to a helper can be absent. A second input path such as an unaudited drop event can invalidate file evidence.
- With standard built-ins and immutable data, a read-only `matchAll` result has a string at index zero and a numeric `index`. An unmatched capture can be `undefined`. A shared pattern requires a private single-use binding and a string receiver across callers.

### Trace the origin of a field

A string initializer is only half the evidence for a string state slot. Consider a picker that passes an entire row to its parent.

```tsx
// choices.ts
export const rows = [{ title: "One" }, { title: "Two" }];

// picker.tsx
import { rows } from "./choices";
export function Picker({ onPick }) {
  return rows.map(function render(row) {
    return <button onClick={() => onPick(row)}>{row.title}</button>;
  });
}

// view.tsx
import { useState } from "react";

import { rows } from "./choices";
import { Picker } from "./picker";
const first = rows[0];
export function View() {
  const [title, setTitle] = useState(first?.title ?? "");
  function select(item) {
    setTitle(item.title);
  }
  return <Picker onPick={select} />;
}
```

Under the pinned React profile with `--react-events --standard-globals --standard-collections --closed-jsx --closed-collections --immutable-data --closed-calls`, inspect the `hook_state` check for `title`. The initializer uses an in-range literal index. For the setter, follow `state.sources` through the JSX prop, the callback argument and the table declaration. The analysis requires one resolved JSX delivery for this callback, a dense literal table and a common primitive field across all rows. It checks the other readers of the table too. Passing a row to an unknown function, changing a field or exposing the array through a third callback parameter can invalidate that evidence. Standard globals cover the result of an unshadowed `String.raw` tag on normal completion.

Local record state has a similar check. For `const [draft, setDraft] = useState()` with only `setDraft({ text: "new" })` and `setDraft(undefined)`, a successful direct read of `draft.text` produces a string. The read can throw before a write occurs. An optional read `draft?.text` can also produce `undefined`. Parity keeps those cases separate. A missing field, functional update, escaped setter or incompatible replacement blocks this inference.

For a supported regular expression result, reading `match?.[1]` does not invalidate the full match. After a successful match, `match[0].length` is numeric even when capture 1 did not participate. The capture itself has no such guarantee. These checks establish kinds of completed writes. They leave reachability, exception freedom and the correctness of the chosen values open.

### Trace a write through a lazy import

Suppose a module has a string slot and exports a writer.

```js
let displayed = "";
export function publish(request) {
  displayed = request.title;
}
```

With standard globals and closed calls, the compiler can index both of these callers.

```js
const { publish: send } = await import("./worker");
send({ title: "first" });
import("./worker").then(({ publish }) => publish({ title: "next" }));
```

Inspect `caller_graph` in the project report. Both calls must contribute to the writer's input. Try changing the second title to a number or passing the namespace to an unknown function. The string conclusion must disappear. The [import analysis](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/dynamic.rs) checks every use of the specifier, resolves named exports and rejects a possible exported `then`. It assumes standard promise behavior. A fulfilled import supplies a caller only if execution reaches the call.

The argument may also come from a stateful hook. With the pinned React profile, closed JSX, standard collections and immutable data, Parity can follow a fresh record or null through a hook that initializes a state cell from its first argument, writes only that argument and returns the cell. After a null check, a stable local alias can carry a primitive field into a callback. The [hook analysis](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/persistent.rs) checks the other aliases, setter uses and read-only helper parameters. It requires a literal kind or an established primitive state invariant for the field. A competing setter, getter, mutation or escape can leave the write unresolved. A previous render can supply the value. The check establishes neither its freshness nor the order of callbacks.

Normal return analysis also distinguishes a helper that always throws synchronously from an async function that returns a promise. Only the former can be excluded from the possible normal values of a direct call. A successful write check says nothing about whether a call throws, rejects or terminates.

### Check a recursive field

With models v53 and v54, save this example as `app/main.ts`. It deliberately leaves one field unknown.

```ts
function label(n, other) {
  if (!n) return { text: "ready", other };
  return { text: label(n - 1, other).text.trim() };
}

export function show(n, other) {
  let message = "";
  const result = label(n, other);
  message = result.text;
  return message;
}
```

```sh
parity verify --root app --application --standard-globals --standard-collections \
  --closed-jsx --closed-collections --immutable-data --closed-calls > report.json
jq '.project.modules["main.js"].checks[] | select(.kind == "binding_state") |
    {status, reason, sources: .state.sources}' report.json
```

The base return supplies a string for `text`. A normal return from the recursive step reads that field and calls the standard string method `trim`. Parity revisits dependent reads until no set of possible kinds grows. The field stays a string even though `other` has no known kind. This checks the write to `message`. It leaves termination, exceptions, the contents of the string and unrelated obligations open.

Replace the base value with `other ? 42 : "ready"`, remove the base return, or pass `result` to an unknown consumer before the read. Each change removes the evidence needed by this rule. The analysis distinguishes bindings and return sites by module, symbol and requested field. It supports one field at a time. A fresh record with a method can also supply a field through shallow destructuring if every exit provides all requested fields and every receiver call resolves to a stable function independent of its receiver.

A recursive JSX prop uses the same worklist under `--closed-jsx`. Every delivery must have a known source, including recursive deliveries. With `--react-events` and the collection policies above, a menu can map a closed literal string array to option records and forward an option field to a callback. Parity checks each possible key against the lookup table, including the initial key when reading state. Imported arrays need a closed chain of uses. An escaped array, an unaccounted setter use or a missing own key prevents this inference. See the regression cases named `summaries_` in [the boundary tests](../tests/boundaries.rs).

### Trace a write back to its producer

Models v51 and v52 can follow a state write through a returned method. Run this two-file example in a directory named `src`.

`src/meter.ts`

```ts
export function meter() {
  let last = 0;
  return {
    sample(value) {
      last = value;
      return last;
    },
  };
}
```

`src/run.ts`

```ts
import { meter } from "./meter";

const instance = meter();
instance.sample(Date.now());
```

```sh
parity verify --root src --application --standard-globals --standard-collections \
  --closed-jsx --closed-collections --immutable-data --closed-calls > report.json
jq '.project.modules["meter.js"].checks[] | select(.kind == "binding_state")' report.json
```

Look for a numeric `state.invariant` and follow `state.sources` back to the allocation, calls and global. Add `instance.sample("later")` and the input kinds disagree. Pass the object to an untracked consumer and the argument evidence also disappears. A checked number can include NaN or either infinity. The result establishes no bound or monotonicity property for the timestamps.

The analysis requires all of the following evidence.

- The compiler can enumerate every call to the exported factory. It returns a fresh object literal with statically named methods that do not depend on `this` or `super`. The method parameter must be stable and have no default.
- Each receiver is bound to a local constant. Every use is a direct method invocation or a supported forwarding call through a local function parameter. Extracting a method, changing the receiver, using reflective arguments or exporting the object blocks this route.
- All relevant invocations supply an argument of the same established kind. For a callback parameter invoked without arguments, Parity can also follow the normal returns of inline synchronous zero-parameter functions supplied at every closed call.

For a private cache, Parity can use induction over the stored values. An initially empty Map can return `undefined` or an earlier value. If every insertion stores the same local that was read and every assignment to it preserves the inferred kind, a later lookup still has that kind or is absent. An empty array with `push` or `unshift` and `at`, `pop` or `shift` follows the same rule. A final return can publish the cache after the last internal observation. Passing it to an unknown consumer, scheduling a reader that survives publication or adding another writer loses the guarantee.

#### Host calls and method results

The browser policy assumes standard implementations and unmodified receivers. Direct creation through [Web Audio](https://webaudio.github.io/web-audio-api/) can establish the outer kind of an oscillator, stereo panner, gain node or buffer source. The compiler follows direct construction or a stable private context binding and rejects visible method replacement. Assume that indirect references such as a node’s `context` preserve those APIs. The experimental [Translator and Language Detector APIs](https://developer.mozilla.org/en-US/docs/Web/API/Translator_and_Language_Detector_APIs) must also follow their standard contracts where used. A normal `create` or `availability` call supplies only the promise kind. Feature availability, rejection and fulfillment values remain separate questions.

With `--node-builtins --standard-globals`, Parity recognizes named imports of selected [path operations](https://nodejs.org/api/path.html), `fileURLToPath` and promise-returning filesystem operations. For example, a successful `dirname` call yields a string. `path.format` remains open because its result can depend on the runtime type of the supplied base. Recognizing a promise does not establish that an operation succeeds or that its effects are safe.

#### Browser and React results

These rules require the existing host contracts. Use `--browser-globals` only with standard browser APIs, receivers and fulfillment values throughout the trace. Adding `--react-events` also requires genuine React dispatch. A method with a familiar name on an arbitrary argument supplies no evidence.

| Source                                                                                                                                | What a completed operation can produce                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [TreeWalker traversal](https://dom.spec.whatwg.org/#interface-treewalker) from `document.createTreeWalker`                            | `dom_node` or `null`                                                                                                                                              |
| [Canvas context](https://html.spec.whatwg.org/multipage/canvas.html#dom-canvas-getcontext) on a fresh HTML canvas with literal `"2d"` | `canvas_context_2d` or `null`                                                                                                                                     |
| [MediaStream tracks](https://www.w3.org/TR/mediacapture-streams/#dom-mediastream-gettracks) from recognized capture results           | A numeric literal index can produce `media_track` or `undefined`                                                                                                  |
| [Fetch](https://fetch.spec.whatwg.org/#fetch-method) and async iteration of its response body                                         | `fetch_response` on fulfillment and byte arrays on successful iteration. A body can be absent and a read can fail.                                                |
| [FileList](https://w3c.github.io/FileAPI/#filelist-section) copied by `Array.from(event.currentTarget.files ?? [])`                   | Elements have kind `file`. Destructuring can also give `undefined`. Standard name and type getters give strings. Awaiting `text()` gives a string on fulfillment. |

The compiler checks handlers and copies in the emitted graph. It can follow a synchronous input handler across a conditional spread when both sets of keys are known, disjoint from the explicit props and exclude `is`. A callback passed through JSX needs a closed delivery path. Unknown spreads, event escapes, mixed sources and later writes can block the analysis. Native drop listeners can receive synthetic events, so a property called `dataTransfer.files` alone is insufficient. For [useDeferredValue](https://react.dev/reference/react/useDeferredValue), one argument from a proven primitive state cell preserves its kind across renders. A separate initial value needs its own analysis.

A strict check against `undefined` in a conjunction can exclude that outcome on the true path. A disjunction needs the corresponding false path. An imported predicate can establish a primitive kind when its single return expression implies a strict comparison on its stable parameter. Neither a type annotation nor a function name establishes this fact. Optional RegExp captures preserve `undefined` and optional joins of standard match arrays need a fallback before Parity can conclude a string result.

### Which writes can a read observe?

Models v49 and v50 use execution order for writes to private records. Consider a counter initialized from a source Parity cannot inspect.

```js
const box = { count: readExternalValue() };
const alias = box;
alias.count = 1;
let total = 0;
total = box.count;
box.count = "done";
```

The only read of `count` sees the number. The first assignment finishes before the read and the last assignment happens afterward. This says nothing about whether the initializer throws. A read inside the right side of an assignment still sees the previous value. A branch, a captured read or a compound update can force Parity to join the possible writes instead. Exposing the record to unknown code blocks the private store analysis.

The same store can pass through a local helper when all calls supply the same binding at that parameter. For an inline arrow passed to a single call, Parity can also trace the parameters of a callback with a complete set of direct invocations. Writes through these parameters participate in the store invariant. An escaped callback, unknown caller or untracked alias blocks this path.

For an uninitialized local, Parity can combine assignments in the next `if` or `try` statement when every path reaching the following read has assigned it. A missing alternative or a catch that can fall through without assigning defeats this inference. Mutually dependent nullable state cells can be checked together when each has an established payload kind. Removing a failed hypothesis requires rechecking its dependents.

### Trace a guarded field across a call

Suppose a helper returns either a failure record or a fresh list of results.

```ts
function collect(enabled: boolean) {
  if (!enabled) return { ok: false, items: 0 };
  return { ok: true, items: [1, 2] };
}

function run(enabled: boolean) {
  let rows = [];
  const result = collect(enabled);
  if (result.ok) rows = result.items;
  return rows;
}
```

Under the immutable data policy, Parity follows the call to `collect`, inspects the own boolean field on every return and selects the true branch for the write. Look for `binding`, `return`, `guard`, `immutable_data` and `field` in `state.sources`. Changing the failure record to `{ ok: true, items: 0 }` makes the two reachable field kinds disagree. A getter, an unknown return, a replaced flag or an escaped result also prevents this inference. A helper can forward a rejected record when its own producer and the opposite guard are both checked.

Models v47 and v48 also track these sources of evidence.

- **Object literals.** In `{ ...input, n: 3 }` the final own field wins. In `{ n: 3, ...input }` the compiler cannot use the earlier value. A known suffix gives no guarantees about other keys or promise assimilation.
- **Class methods.** For a local base class used through direct calls on fresh instances, the compiler checks every constructor reference and receiver use. It joins normal returns and simple assignments across recursive calls until the set of possible kinds stops growing. An ungrounded cycle yields no fact. Extracted methods, a receiver passed to another function, `new.target`, inheritance and exported classes fall outside this rule. The analysis concerns successful returns and leaves termination open.
- **Finite keys.** A synchronous predicate over a traced array of string literals can establish membership with `includes` or `some` using strict equality. Parity follows validated strings through function parameters, async returns, fixed positions of `await Promise.all([...])` and JSX props. A lookup needs an own data field for every possible key. A missing key can read a prototype property even when followed by `??`.
- **Page loaders.** With closed calls, closed JSX, immutable data and standard globals and collections, the compiler can follow a table of literal imports through up to eight single-consumer links. It requires a fixed position for the default export and a sole JSX use. Namespace exposure, extra consumers, re-exports of the table, thenable modules and unknown props block the path. This establishes possible inputs conditional on rendering. It does not establish which route runs or whether loading succeeds.
- **Collection results.** A private array can be copied by spread and cleared by assigning zero to its length. The element analysis still joins every recorded insertion. A string split by a literal regular expression without parentheses yields strings. Capturing groups can inject `undefined`, so the rule skips patterns containing parentheses.

These are compiler inferences over emitted JavaScript. They add no runtime checks. The Lean artifact checks the state model built from the recorded kinds. Parsing, caller discovery, filtering returns and deriving those kinds remain trusted compiler work.

### Trace nullable values and mutations

Consider a counter that a callback updates through an alias.

```ts
const totals = new Map<string, number>();
const counts = totals;
for (const label of labels) {
  counts.set(label, (counts.get(label) ?? 0) + 1);
}
let displayed = 0;
displayed = totals.get("paid") ?? 0;
```

Run `parity verify --root app --application --standard-globals --standard-collections --closed-jsx --closed-collections --immutable-data` and inspect the `binding_state` check for `displayed`. The inferred kind comes from the writes. The type arguments have no effect. An empty [Map](https://tc39.es/ecma262/#sec-map.prototype.get) can return `undefined`. The first increment stores a number. Assuming that all existing values are numbers, the next increment also stores a number. Clearing the map or deleting a key preserves that result because a miss still takes the fallback. An additional `counts.set("other", "unknown")` blocks the conclusion even for the key `"paid"`. The analysis joins all keys.

To audit the result, follow `state.sources`. The `allocation` and `binding` ranges identify the original storage and its aliases. The `field` ranges include initial values and possible updates. The `collection`, `global`, `argument` and `return` ranges identify operations and helper calls used in the derivation. All positions are byte ranges in emitted JavaScript.

The compiler uses these rules in semantic models v41 and v42.

- It tracks sets of up to six possible runtime kinds through branches, default parameters, normal returns, selected optional reads and callbacks. A default parameter consumes only `undefined`. [Nullish coalescing](https://tc39.es/ecma262/#sec-binary-logical-operators) consumes both `null` and `undefined`. For example, `x ?? 0` has kind number when every possible input is a number or either empty value. A possible string blocks this result. The final state contract still requires a single payload and at most one specific empty kind.
- For a private literal record, a dense array or an initially empty Map or Set, the compiler groups stable local aliases by allocation. It joins possible writes to each existing record field, to array elements, and separately to Map keys and values. Captured writes count even when their callback might never run. Each iteration adds possible kinds until the set stops growing. An unknown effect, an escaping reference, or a failed audit blocks this inference. Indexed writes can introduce holes, so evidence for a numeric lookup with a fallback does not establish a dense iteration domain.
- Selected [Array.from](https://tc39.es/ecma262/#sec-array.from) operations, copies, typed-array factories, element callbacks and read-only arguments transfer element facts. Typed-array `map` converts each result to the destination element type. For synchronous `reduce` and `reduceRight` with an explicit seed, the compiler includes the empty-input result and checks callback exits for each newly reached accumulator kind.
- This is an upper bound on possible normal results. It omits ordering, key equality, exact lengths, relationships between fields, throwing paths and termination. A successful state check says nothing about the correct count, callback frequency, or effects. The Lean checker validates the extracted transition table. Oxc resolution, alias analysis, abstract interpretation and the configured host assumptions remain trusted.

The private store audit visits at most 64 references per allocation and accepts at most 32 literal fields or elements. Larger inputs, unsupported calls, accessors, uncertain writes or exhausted value sets can leave a check unresolved. The analysis adds no runtime guards. Keep the existing policy requirements, including standard built-ins and immutability of data projected through other consumers.

### Track a nullable value across cache hits

```ts
const cache = new Map<string, Intl.DateTimeFormat>();
export function format(locale: string) {
  let item = cache.get(locale);
  if (!item) {
    item = new Intl.DateTimeFormat(locale);
    cache.set(locale, item);
  }
  return item;
}
```

Use `--standard-globals --standard-collections`. An empty private [Map](https://tc39.es/ecma262/#sec-map.prototype.get) or WeakMap starts without entries. Each admitted store takes its value from the same tracked binding. A lookup can therefore yield the payload or `undefined` across repeated invocations. This argument requires a fresh, unexported, unaliased cache with at most 64 references, standard methods, an unused result from every store, and compatible writes to the binding. Exposing the cache, using a different writer or seeding it from an iterable blocks the rule.

A conditional initializer such as `let item = ready ? 1 : null` can establish the same two-way domain. Look for `initial_payload: true`, `initial_empty` and `invariant`. A trace can start from either admitted kind. The generated Lean table checks both starting states. The cache argument and the lowering to that table are trusted Rust analysis. The invariant says nothing about which entry a lookup returns, cache consistency, or the validity of a locale.

### Check browser-supplied writes

With `--react-events --browser-globals`, the model can follow selected synchronous inline `currentTarget` reads on standard HTML controls, media and scrolling elements. It can also follow `const [node, setNode] = useState(null)` with `<div ref={setNode} />`. The ref transition records `dom_element` and `also_empty: "null"`. This assumes genuine unmodified DOM interfaces and exclusive React dispatch, including when the element is detached. The check covers the outer kind on normal completion. It does not establish that a DOM node is mounted or that a later event read succeeds. Custom elements, spread configurations, async handlers, nested callbacks capturing the event and escaping event parameters block this rule.

With `--browser-globals --standard-collections`, a private entry selected by `entries.at(index)` in an inline [IntersectionObserver](https://w3c.github.io/IntersectionObserver/#intersection-observer-entry) callback can supply a Boolean `isIntersecting`. This requires an untouched sequence and genuine Web IDL entries. A missing entry may still cause an exception.

### Infer a state contract from a TypeScript project

Use this when the original report says `unmodeled_initializer`, `unmodeled_state_or_binding` or `unestablished_payload`. These cases include a loop counter starting at an input, a hook starting at a prop and a nullable selection with an unknown setter argument.

For an unannotated `let` without an initializer, the helper can propose a kind from direct assignments to the same compiler symbol. Conflicting or unknown right-hand sides block this fallback. Missing package declarations can reduce the suggestions. All suggestions require reanalysis.

Run the helper from the repository root on a **trusted local project** with dependencies installed. It uses the workspace TypeScript 7 checker and reads the project's actual `tsconfig.json` and declaration files. The separate native verifier continues to use isolated compiler output. Keep the generated files outside the input tree.

```sh
out=$(mktemp -d)
node crates/parity-cli/src/app/emission/state-hints.mts apps/web > "$out/hints.json"
parity verify --root apps/web --application --packages packages \
  --standard-globals --standard-collections --browser-globals \
  --plan-state-guards --state-hints "$out/hints.json" \
  --emit-lean "$out/guards.lean" > "$out/report.json"
jq '.state_guards.modules | to_entries[] | .key as $file |
    .value.sites[] | select(.proposed) | {file:$file,site,proposed,requires}' "$out/report.json"
```

Replay with the same options, replacing `--emit-lean` with `--check-lean`. A nonzero exit still reports the original verdict. A successful proposal requires a model-checked candidate and an intact original check inventory. It does **not** mean the app meets the proposed conditions.

For example, suppose a counter starts at `start` and changes via `count += amount`. A number proposal guards the initializer and checks the addition. In the original program, the initial value and every normally completed write must be numbers. With `start = "2"` and `amount = 3`, the original can concatenate to `"23"` while the candidate throws before the first addition. The contract explains why that caller needs review.

- The helper groups declarations by source-relative path and binding name. It drops conflicting types, callable types and unions without a single supported nonempty kind. A name match is only a suggestion. Generic inputs, unresolved imports and missing declarations can limit or distort inference. A structured proposal can copy an opaque class instance into a plain object and lose methods. Review every proposed domain.
- The optional file is a JSON object keyed by source path. Each value contains the source byte digest in `sha256` and a `bindings` object mapping names to payload kinds. A stale digest on a matched file or an unsupported proposed kind at a matched site stops planning. The 8 MiB limit applies before decoding. For a listed module with no hint for a particular initializer, Parity can use a consistent known nonempty write kind. Incompatible known writes block a proposal.
- Oxc supplies the actual emitted binding and initializer ranges. The native planner wraps the initializer expression, including a single returned expression in a recognized lazy initializer. For an empty seed it keeps the existing null or undefined marker. Logical assignments guard the right side only when evaluated. Map guards call [Map.prototype.has](https://tc39.es/ecma262/#sec-map.prototype.has) on the original receiver. Brand checks require standard globals, and Blob additionally requires browser globals.
- `state_guards.hints_sha256` binds the exact hint bytes through the plan digest. `sites[].proposed` names the proposed payload. A requirement with `initial` refers to the original initializer result. A requirement with `result_of` covers a completed write, including writes that need no additional edit once the seed is checked. An `initializer` edit uses the declaration or hook site for `write`. The historical `writes` counter counts edits, including initializers. All offsets are half-open UTF-8 byte ranges in emitted JavaScript.
- The Lean theorem `sourceUnderProposals` checks that each distinct proposed row belongs to the open table with an unknown payload. It fills the proposed initial kind or retains the known empty seed, checks all known outputs, and proves preservation for any finite sequence of actions satisfying the remaining conditions. A row can represent several sites. The trusted extractor binds the ranges and rows. No theorem establishes that actual callers supply the assumed values or that guards preserve application behavior.

### Which checks depend on function inputs?

A counter updated with `count += amount` can concatenate strings even when TypeScript calls `amount` a number. Parity first checks the ordinary program. The optional second pass answers what would change if specific input contracts held on every invocation. It never removes a violation, edits the source, changes the exit status or adds to primary coverage.

```bash
out=$(mktemp -d)
node crates/parity-cli/src/app/emission/state-hints.mts apps/web --parameters > "$out/inputs.json"
parity verify --root apps/web --application --packages packages \
  --standard-globals --standard-collections \
  --assume-parameters "$out/inputs.json" --emit-lean "$out/inputs.lean" > "$out/result.json"
jq '{baseline:.coverage.sites,conditional:(.parameter_analysis | {verified,violated})}' "$out/result.json"
jq '.parameter_analysis.modules | to_entries[] | .key as $file |
    .value[] | {file:$file,index,kind:.check.kind,status:.check.status,
      inputs:[(.check.sources[]?,.check.state.sources[]?) | select(.rule=="parameter_domain")]}' "$out/result.json"
```

Use the same policy and input file with `--check-lean` to replay. Run `--plan-state-guards` separately. The supplemental results cover original emitted JavaScript only.

- The helper uses the TypeScript compiler to **propose** contracts. Review the file and remove entries you cannot establish. It skips explicit nullish unions, unknowns, callables and conflicting same-name proposals where visible to the checker. Compiler settings, structural types, stale declarations and missing dependencies can all give misleading proposals. No validation runs at the application boundary.
- The file is an object keyed by snapshot source path, such as `lib/counter.ts`. Each entry contains `sha256` of the source bytes and a `parameters` object, for example `{"amount":"number","item":"record","item.id":"string","values":"array","values[]":"number"}`. Use UTF-8 JSON up to 8 MiB and at most 4,096 contracts per file. Invalid kinds, wrong source digests, unrelated source paths and guard hint files fail closed.
- Each name applies to **every matching stable formal binding in that emitted module**, including destructured bindings, callbacks and internal calls, after defaults. The array suffix requires dense homogeneous elements throughout iteration. A field contract requires a record root and the specified kind on every read across aliases, mutations and suspension. Only one field level is supported. A record is a non-null, non-callable, non-array data object. Arrays and branded objects must have their genuine standard behavior. Scalar kinds are string, number, boolean and bigint. Other kinds are array, record, map, set, promise, blob and typed_array.
- The whole manifest is one assumption. Evidence lists the named inputs used directly, with the emitted binding's byte span. Derived facts can depend on other states and callers. A single evidence list is insufficient to reconstruct all preconditions. An impossible contract can make the result vacuous. Verify actual callers or enforce and audit the boundary before relying on it.
- In `parameter_analysis.modules[file]`, `index` selects the original unsupported entry in `project.modules[file].checks`. Each supplemental `check` is a conditional success or incompatibility. Lean's `parameterPreservation` checks the resulting accepted state tables by induction. The proof binds the manifest digest and supplemental results. Translation, completeness, runtime compliance and destructuring remain outside this theorem.

### Recheck a candidate with runtime input guards

Suppose a counter starts at `0` and a caller passes the string `"1"` to `count += amount`. A TypeScript annotation will not stop concatenation. With a proposed number domain, the planner can insert `if (typeof amount !== "number") throw "Parity expected number";` at function entry. Parity then runs boundary analysis again with **no parameter domains**. The original caller can still supply a string. The candidate rejects that call, which changes observable behavior.

Use the reviewed manifest from the preceding example. Keep the same application and host flags when replaying the proof.

```sh
parity verify --root apps/web --application --packages packages \
  --standard-globals --standard-collections \
  --assume-parameters "$out/inputs.json" --plan-input-guards \
  --emit-lean "$out/guarded.lean" > "$out/guarded.json"
jq '{original:.coverage.sites,conditional:.parameter_analysis.verified,
     candidate:(.input_guards | {verified,remaining})}' "$out/guarded.json"
```

Read the counts as nested sets. `input_guards.verified` counts previously conditional successes re-established in the candidate. `remaining` counts the conditional successes still missing there. Neither changes the baseline verdict. No source files are written. A check can pass because a guard always throws. Review valid traffic, error handling and reachability before adopting an edit.

- The ordinary analysis follows stable bindings through terminating guards up to 32 earlier sibling statements. It also recognizes normal completion of a direct local synchronous function declaration whose first statement throws on a failed test. An earlier synchronous call destructuring an argument without a default can establish that the argument was non-null. Returns from the validator, generators, async calls, optional calls, spreads, reassignment and shadowing provide no such guarantee.
- The planner targets the emitted binding ranges in successful parameter evidence. It checks stable parameters after directives and defaults, selected loop elements and inline callback inputs. It wraps supported field reads at the use site so a getter is evaluated once per original read. It never infers that a later read will return the same value. For destructuring, a non-null check only rules out nullish input. It cannot establish record layout, identity or a built-in brand. The loose null test also rejects the browser's legacy `document.all` value.
- Primitive guards check `typeof`, so numeric guards include signed zero, infinity and NaN. Array guards require the standard globals and collections policies. A successful `Array.isArray` test alone says nothing about element kinds, holes, proxy traps or custom iteration. The planner can check actual elements as they are consumed.
- `input_guards.edits[file]` records both SHA-256 digests and ordered changes. Verify the original emitted digest. For each half-open UTF-8 byte span, emit the unchanged gap followed by `prefix`, the original slice and `suffix`. Copy the tail and check the candidate digest. An empty span inserts code. Use regenerated trusted reports only. The schema cannot authenticate executable edits.
- `input_guards.modules[file][].index` selects the original check. The enclosed check and evidence refer to **candidate** offsets. The recheck rejects changes to the inventory, lost primary verdicts or a new violation. Only matching state invariants and transition counts qualify. At most 4,096 edits are allowed with 64 KiB per emitted module. Unsupported uses can remain unresolved.
- Replace `--emit-lean` with `--check-lean` to regenerate and compare the bound proof. When present, `inputGuardPreservation` proves the accepted candidate state tables. Lean trusts the compiler, guard analysis and table extraction. The theorem says nothing about source equivalence, call patterns, totality or whether callers meet the proposed contracts.

### Follow a field through a helper

Suppose the question is whether every completed write to `width` preserves its numeric kind.

```ts
function dimensions(compact: boolean, value: number) {
  if (compact) return { width: 16 };
  return { width: value };
}

export function measure(compact: boolean) {
  let width = 0;
  const result = dimensions(compact, 32);
  width = result.width;
  return width;
}
```

Run `parity verify --root app --application` on a directory containing this module. Find `binding_state` in `project.modules["measure.js"].checks` if you named the file `measure.ts`. Look in `state.sources` for the producer, allocation and field ranges. The analyzer substitutes the actual argument kind for `value` and checks both normal returns. Changing the second argument to a string leaves mixed return kinds unresolved. Returning only strings produces a violation. Changing only the TypeScript annotations supplies no runtime evidence.

- [Lowering](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/lower.rs) retains individual fields of a fresh literal. [Projection](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/heap/project.rs) follows direct synchronous calls, including resolved imports, conditionals, static reads and flat object destructuring. All possible normal returns must agree. Spreads, missing fields, getters, methods, duplicate keys and thenable shapes can stop the analysis. A number can still be NaN or the wrong width.
- [Local flow](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/heap.rs) follows constant aliases and direct calls to private helpers. It checks both sides of the call for writes and escapes, including captured references. An unknown consumer, a mutated alias or an exposed helper can block an inference. The analysis limits a private helper to 16 calls and 16 parameters, an alias walk to 64 references and a projection chain to depth 24. Larger cases can remain open.
- For JSX, `--closed-jsx` with [immutable data](#follow-a-literal-key-through-a-lazy-component) can follow fields of a literal record prop from each caller. It can also check forwarded host content when a private table or conditional selects the component. It checks every possible caller configuration, including children on void elements. A dynamic key could still select a missing or inherited value, so inspect the separate `jsx_component` obligation. Exports, opaque consumers and unsafe props can block the host result.
- The observation covers normal completion. A successful field check says nothing about whether a call throws, terminates or produces the desired value. Lean checks the extracted state transitions. Oxc binding resolution, the call graph, alias analysis and field classification remain trusted. See ECMAScript [property access](https://tc39.es/ecma262/#sec-property-accessors), [binding initialization](https://tc39.es/ecma262/#sec-runtime-semantics-bindinginitialization) and [CopyDataProperties](https://tc39.es/ecma262/#sec-copydataproperties).

### Check state across callers and callbacks

The unit of verification is one indexed mutable binding or React state slot. Every normally completing initialization and write must stay within a single payload kind and, where the seed permits it, one distinct empty kind. The compiler uses binding identities and emitted byte ranges. An annotation never supplies a missing runtime fact.

```ts
function advance(start: number) {
  let cursor = start;
  let next = cursor + 1;
  cursor = next;
  next += 1;
  return cursor;
}

export function read() {
  return advance(0);
}
```

Save this as `app/read.ts` inside a Git worktree. Run `parity verify --root app --application` and find the two `binding_state` checks in `project.modules["read.js"].checks`. The private call supplies a number to `start`. To justify the read of `cursor`, the compiler must validate the initializer of `next` and both later writes together. Add another caller that passes an external input to `advance` and the argument proof fails. Leaving the TypeScript annotation in place does not restore it.

Follow the evidence from a check in this order.

1. Read `state.invariant`, `initial_empty` and `initial_payload`. A helper can return either a payload or one empty value through different normal exits. A mixed seed is published only when the compiler can account for its writes. A lazy initializer that returns a record on one path and an unknown external result on another stays unresolved.
2. Follow `state.sources` by module and byte span. A private recursive helper can use the kind established at entry for later calls that pass the argument back. All call sites, including the recursive edges, must agree. An escaped helper loses this evidence. Under `--browser-globals`, a direct [animation frame callback](https://html.spec.whatwg.org/multipage/imagebitmap-and-animations.html#animation-frames) receives a numeric timestamp. Replacing or shadowing the scheduler blocks this rule.
3. Inspect every `state.transitions` entry, including `dispatch` paths into other modules. For example, a slot seeded with `null` can receive `setValue(prev => prev ?? {})`. The compiler can propose a record from the empty case. It checks both previous kinds before accepting the updater. A result that may preserve either alternative records the payload in `output` and the empty kind in `also_empty`. A third kind, an unsupported fallthrough or a missing producer can block the entire slot.
4. With `--closed-jsx`, the caller inventory includes supported arrow components, plain prop reads through nonescaping parameters and destructuring defaults. An explicit `undefined` selects the default. An absent ordinary key also needs the standard prototype guarantee of `--immutable-data`. An unknown supplied value cannot be replaced with the default. Under the same immutable data policy, a finite key set can flow from a dense literal string array through iteration, a private helper and an imported function into a local literal table. The compiler requires every selected key to be an own field of the same known kind. Missing keys, inherited properties, conflicting rows and writes to the table block this inference.
5. To check the result independently, append `--emit-lean state.lean` and rerun with `--check-lean state.lean`. Use identical flags and sources. The kernel checks `preservation` for each accepted abstract cell and `interleavedPreservation` for an arbitrary finite table of those cells and any finite sequence of single-slot writes from their extracted sets. Both allowed initial kinds are represented. The proof accepts repeated writes and arbitrary ordering. It establishes no correlations between slots, timing, termination, or application-specific correctness. The Rust compiler remains trusted for source translation, caller closure, write coverage and the mapping into those sets. An artifact can coexist with unresolved checks and violations.

The additional normal-result rules use the existing policies. The standard globals contract must hold for [Intl constructors](https://tc39.es/ecma402/#sec-intl.segmenter) including availability if a feature test selects one, and for private fresh Promise chains. A retry loop with no test and no possible exit by break can contribute explicit return values even when it might diverge. Under immutable data and standard prototypes, an unescaped private [regular expression](https://tc39.es/ecma262/#sec-regexpbuiltinexec) can yield a match array or null. An arbitrary user-defined `exec` method has no such guarantee. Numeric access to a dense homogeneous literal array includes the possibility of `undefined` even when the index has kind number.

### Follow a write across function boundaries

Save this example in `app/main.ts` in a Git worktree.

```ts
function deliver(consume: (x: number) => void, value: number) {
  consume(value);
}
function onValue(x: number) {
  let count = 0;
  count = x;
  return count;
}

export function run() {
  deliver(onValue, 3);
  deliver(onValue, 7);
}
```

```sh
parity verify --root app --application > result.json
jq '.project.modules["main.js"].checks[]
    | select(.kind == "binding_state")
    | {status, reason, state}' result.json
```

The compiler resolves the two references to `onValue`, determines which parameter of `deliver` receives it, then follows every invocation of that parameter back to the arguments at each call. Both values are numbers. Try replacing the second `7` with `"7" as any`. The assignment in `onValue` loses its single-kind justification. The TypeScript cast disappears during compilation. Passing `onValue` to an unknown registrar also breaks the closed caller inventory. An unrelated check can still make the command exit nonzero.

For a result used at a particular call, Parity keeps a frame with the caller module and unevaluated actual arguments. This lets a shared identity function return a number to one caller and a string to another. A write _inside_ that function needs agreement across all its callers. An exported function can have unknown clients even if the project contains just one import.

- A worklist propagates kinds through dependencies between stable bindings and synchronous returns, including mutually recursive helpers. A cycle needs a concrete input or return and consistent results for every dependency. A missing argument with no default supplies `undefined`. An ungrounded cycle, a conflict or an exhausted local search cannot establish a kind. The recursive analysis limits each graph to 32 cells, 80 expression visits and 16 expression levels. Other rules can still establish the same result independently.
- With `--immutable-data` and its prerequisites, the compiler can project own fields and dense elements of fresh results through destructuring and track a restricted set of local builders. It checks the initial contents and subsequent assignments to existing fields or array pushes. Unknown escapes and ambiguous nested mutations block this reasoning. For method calls, the receiver must be a closed object with known methods. A method that depends on `this` or `super` cannot supply this summary.
- The standard global and collection policies allow [integer-indexed typed array reads](https://tc39.es/ecma262/#sec-integer-indexed-exotic-objects) to distinguish Number and BigInt elements. A numeric key may miss. For example, `bytes[+i] ?? 0` can yield a number for a local `new Uint8Array(n)`. The fallback matters for an out-of-bounds or detached view. An arbitrary key could name a method.
- [Await](https://tc39.es/ecma262/#await) and inline fulfillment handlers can use summaries of supported async calls. A property named `then` alone provides no evidence of a genuine promise. The analysis concerns normal completion and makes no claim about rejection, scheduling, termination, or the order of effects.

Read the `argument`, `return`, `async_return`, `binding` and `field` entries in `state.sources` as locations in emitted JavaScript. The Lean checker verifies the extracted state table. Oxc binding resolution, the caller inventory, escape checks and transfer rules remain trusted compiler work. A checked kind does not establish that two programs return the same value.

### Trace an argument back from a callback

Suppose you are reviewing a change to a progress indicator. One helper now wraps the callback in an alias and sends a record. You want to know whether every update still writes a number.

```ts
function publish(consume, input) {
  const emit = consume;
  emit({ percent: Math.floor(input) });
}

function onProgress(row) {
  let current = 0;
  current = row.percent;
  return current;
}

export function update(input) {
  publish(onProgress, input);
}
```

Save this as `app/progress.ts` in a Git worktree and run the following command.

```sh
parity verify --root app --application --standard-globals --standard-collections --immutable-data > report.json
jq '.project.modules["progress.js"].checks[]
    | select(.kind == "binding_state")
    | {status, reason, state}' report.json
```

Parity follows the reference to `onProgress` into `publish`, resolves `emit` by symbol, then looks up the expression supplied at the invocation. Every known normal completion of the standard `Math.floor` returns a number. This includes NaN. Passing a symbol could throw before the write. Neither termination nor a percentage range follows from the state check.

To see what invalidates the argument, add `emit({ percent: "pending" })` after the first call. The two inputs no longer agree. Replacing it with `register(emit)` also leaves the write open because the compiler cannot account for future invocations. The `callback`, `argument`, `field` and `global` entries in `state.sources` identify the supporting emitted spans on a successful path. The existing callback depth and visit limits still apply.

The following rules first appear in models v35 and v36.

- The analysis keeps ordinary callback arguments separate from React state actions. A function passed as data does not become its return value. With the pinned React event profile, a direct named import of [useEffectEvent](https://react.dev/reference/react/useEffectEvent) can forward a stable callback. This assumes the React wrapper passes the invocation arguments through. It does not equate values captured in different renders.
- A previously checked slot can supply both a payload kind and its exact empty alternative to another check. A fallback such as `value ?? ""` can establish a string for a nullable string. A plain copy retains the empty possibility. A nonoptional method or property read can only finish on a non-nullish receiver. A failed or partial check supplies no such fact.
- With the corresponding standard collection and data policies, `find`, `findLast`, `at` and numeric indexed reads retain the possibility of a missing element. Parity follows numeric element kinds through supported typed array producers, including separate BigInt arrays. Arbitrary keys remain unsafe. For example, `rates[key] ?? "USD"` can return an inherited function if `key` is `"constructor"`.
- Promise resolution can invoke a user-defined `then`. For supported buffer allocations the analysis checks freshness or restricts every use of a local typed array builder, including calls to the standard `set` method. An arbitrary escaped buffer cannot supply that fulfillment guarantee.
- The browser profile covers selected DOM constructors and element creation. For audio context reads, immutable data and the standard Web Audio implementation are required. With the browser, standard global, standard collection and immutable data policies together, a single-use [Blob stream](https://w3c.github.io/FileAPI/#dom-blob-stream) supplies byte chunks. A supported [compression or decompression stream](https://compression.spec.whatwg.org/) or text encoder preserves byte output. A text decoder supplies strings. Each transform must be a recognized direct construction or come from matching closed calls. Custom streams and open transform parameters supply no chunk kind.

These rules trust the listed host implementations, unmodified methods and prototypes, and the existing immutability assumptions. Lean checks the extracted state table. Replaying the artifact also binds it to the source analysis and policy. The JavaScript frontend, call resolution and host models remain trusted.

### Follow rows and normal returns

With `--immutable-data` and its prerequisites, Parity intersects the own data fields of every row of a dense literal array. A field must be present with the same known kind on every row. This works through resolved imports, supported inline iteration callbacks, synchronous `for...of`, destructuring and direct `find`, `findLast` or `at` selection. The model considers up to 128 rows and 64 fields per row. Holes, spreads, accessors, missing keys and mixed kinds can block a result. Keep the array **and its rows** immutable through every alias. Direct write detection is incomplete.

For example, `const hit = rows.find(row => row.enabled); if (hit) setWidth(hit.width)` can establish a number write when every row has a numeric width. The array is the third argument to the predicate. Passing an opaque predicate or exposing this argument through a parameter, rest binding or `arguments` can invalidate the element facts. The analysis cannot establish a hit exists. A missing hit may still throw on an unguarded read. See the ECMAScript rules for [find](https://tc39.es/ecma262/#sec-array.prototype.find), [array entries](https://tc39.es/ecma262/#sec-array.prototype.entries) and [destructuring](https://tc39.es/ecma262/#sec-destructuring-binding-patterns).

Array rest bindings produce arrays and object rest bindings produce records on successful initialization. Standard `Object.entries` supplies arrays of pairs. `Object.keys` and `Object.getOwnPropertyNames` supply strings. Following these results or dense literal rows through a bound array requires immutable data, standard globals and standard collections. The element check rejects tracked writes and escapes. It does not infer an entry value kind from its key. Standard array entries supply numeric indices. A helper can establish a common return kind across a switch with a default and a single direct return or throw in each arm, or a try statement with a simple non-overriding finally block. Awaited direct returns of fresh ordinary data records require standard globals and exclude own or inherited thenable behavior. None of these rules establishes termination or freedom from exceptions.

### Inspect assignment guards

Model v15 can check a nullable assignment or a structured value on normal completion. `requires[].result_of` names the original write range. For every allowed previous kind, its result must belong to `admitted`. This is a condition you must establish for the original. The candidate can be stricter. For example, a guard for a number variable initialized to `undefined` rejects another `undefined` even though the abstract domain allows that reset. For a nullable number `+=`, the analyzer checks the number and empty cases separately.

- An array, record or Set assignment may produce a fresh shallow copy. This can change object identity, prototypes, iteration, holes and getters.
- Built-in receiver checks require unshadowed globals and the standard globals policy. A typed array check calls [values](https://tc39.es/ecma262/#sec-%typedarray%.prototype.values). A Promise check calls [then](https://tc39.es/ecma262/#sec-promise.prototype.then) with two handlers. This can execute a species constructor, add microtasks and suppress an unhandled rejection. A [Blob slice](https://w3c.github.io/FileAPI/#dfn-slice) check also requires the browser policy. The code keeps the original receiver on success. Never install these edits automatically.
- With standard collections, a direct assignment such as `[a,b]=[b,a]` can use the two known positions of the fresh dense right side. For two distinct unresolved primitive targets of the same kind, a `pair` edit destructures once and validates both values before either write. A failing second check can prevent the first write. Holes, defaults, repeated targets and rest patterns have no joint guard.
- A setter adapter can also handle updater functions and nullable state. It can change scheduling and reject valid resets. See [setter conditions](#when-a-setter-leaves-its-function).

Each entry of `state_guards.modules` names the emitted JavaScript file. Check `original_sha256` against the emitted bytes. Work backwards through `edits` and replace each half-open UTF-8 `input` range with `prefix`, its unchanged bytes and `suffix`. Verify `candidate_sha256` before inspecting candidate offsets. Each original `site` links to a rechecked `candidate` with its own ranges. The original and candidate are distinct programs. Only consume a plan regenerated by a trusted CLI from approved sources.

When paired with Lean, the artifact binds the generated plan via `guardDigest`. For plans containing primitive input conditions `sourceUnderInputs` proves preservation for arbitrary finite sequences in the original abstract model under the listed primitive preconditions. The separate theorem `guardedPreservation` proves kind preservation on the extracted candidate cells. The original open obligations remain in `conditionalDomains`. Parser correctness, the JavaScript guard semantics, edit construction and table extraction are trusted. Replaying with a different plan or omitting the option fails. The theorem does not establish source equivalence, exception freedom or intended application behavior.

### When a setter leaves its function

A setter may pass through a helper, an object or a component before it receives an action. Inspect the original `state.transitions` entry for each `escape`. An unknown destination leaves an obligation open even when the other references pass.

```tsx
function useDraft() {
  const [, write] = useState("");
  return { write };
}

export function Editor() {
  const { write: save } = useDraft();
  return <input onChange={(event) => save(event.currentTarget.value)} />;
}
```

With [React event assumptions](#what-the-event-contract-assumes), Parity can follow this private factory to the destructured field. In `dispatch[].via`, `input.result` names the returned field. The call is the sole direct call to the private function. The reference is a use of the caller's binding. Parity requires a plain returned record, a stable constant destructuring pattern without rest or defaults and a complete bounded walk of the references. A sibling function is eligible as a forwarding adapter only when the factory has a single final return preceded by declarations or expressions. Untracked consumers and reassignment block the affected inference.

For an opaque consumer such as `external(save)`, run `--plan-state-guards`. The `requires` entries containing `result_of` refer to **original setter references** by emitted byte span. Every data action and every normally completing updater through each reference must produce one of the `admitted` kinds for every permitted previous state. The initial null or undefined kind, if present, is allowed. `sourceUnderActions` checks the corresponding induction over abstract data actions and partial updater functions. Proving that callers meet those conditions remains open. A kind can represent many concrete values and behaviors.

The separate candidate replaces the unknown setter references at a selected site with adapters. A string adapter behaves like this.

```js
const checked = (action) =>
  write((previous) => {
    const value = typeof action === "function" ? action(previous) : action;
    if (typeof value !== "string") throw "Parity expected string";
    return value;
  });
```

An edit with `mode: "setter"` uses `input` for the reference itself and `candidate_input` for the whole replacement. `setter_use` distinguishes shorthand object fields from ordinary values in eligible argument or property positions. The adapter also wraps unresolved direct calls and updaters at that same site. The planner checks the raw setter binding, mapped span, operation and inferred output of every replacement on the regenerated graph.

Review these changes before considering any adoption. An adapter creates a new function per evaluation, can change scheduling and error handling, and can reject resets to the initial empty state. With `--standard-globals`, structured adapters construct shallow snapshots via array spread, object spread or `new Set`. These can invoke getters and iterators, lose prototypes, densify holes, change identity and reject cross-realm sets. The record adapter accepts non-null non-array objects and copies enumerable properties. None of these checks establishes the input object's brand, field contents or business meaning. The checker never installs a candidate in the app.

### Check the origin of a field

For a private helper called directly with fresh records or dense array literals, Parity can follow an own data field across the calls. A differing kind, missing key, accessor, spread, mutation, escape or access through `arguments` can invalidate the inference. The `argument`, `allocation` and `field` sources show the chain. A single-use constant can also supply a row array to a selection callback.

An unaliased [literal regular expression match](https://tc39.es/ecma262/#sec-regexpbuiltinexec) has a string whole match and input, plus numeric index and length, on successful reads. A missing match may still cause a throw. Capture groups may be absent. For a fresh typed array with a literal length, a literal nonnegative index in bounds gives the element kind under `--standard-globals`. Following that fresh integer array through [getRandomValues](https://w3c.github.io/webcrypto/#Crypto-method-getRandomValues) additionally requires `--browser-globals`. Parity makes no inference about the actual bytes.

### Replay completed writes

Supply ordered observations from a trusted harness with [the trace schema](../state-trace.schema.json). For example, a run for a slot initialized to null and reset after a numeric write has this shape. Replace the binding and ranges with the values from your report.

```json
{
  "binding": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "runs": [
    {
      "module": "picker.js",
      "site": [80, 94],
      "initial": "null",
      "writes": [
        { "span": [143, 149], "output": "number" },
        { "span": [202, 208], "output": "null" }
      ]
    }
  ]
}
```

```sh
parity verify --root apps/web --application --packages packages --state-trace trace.json > replay.json
jq '{status, diagnostic, state_trace}' replay.json
```

Copy `state_binding` from a fresh report with the same input roots and flags. It binds the compiler, snapshots, policy, assumptions and project evidence. The digest cannot authenticate who recorded the observations. Each run describes one site. Report the **stored kind after an update**, including any updater call. Use the indexed root setter span for a forwarded write. All runs for a site must agree on its initial kind and share one payload policy. The CLI reads up to 8 MiB, 8,192 nonempty runs and 65,536 writes in total. It rejects stale bindings, unknown kinds, ambiguous locations and writes from another site.

The monitor checks the supplied sequence without executing application code. A compatible observation yields `state_trace.status = TESTED_ONLY` and leaves static coverage unchanged. A kind outside the policy yields `VIOLATED` in the trace. A conflict with static evidence or a missing payload leaves the trace `INCONCLUSIVE`. Inspect the first failure's zero-based run and write indices. Failed or invalid observations block approval and certificate generation. A prior static violation remains visible. Omitted writes, instrument accuracy, exceptions, concurrency and whether React commits the requested update are outside this check.

## Check startup across imports

```sh
parity verify --root apps/web --application --packages packages --require-initialization > startup.json
jq '.coverage.initialization, .project.modules["messages/video/en.js"].initialization' startup.json
```

Consider `import { id } from "./util"` followed by `export const config = id({ active: true })`. A declaration `export function id(x) { return x }` in the provider lets Parity check this call. Changing the helper to throw blocks the importer. Adding a separate top-level effect in the provider leaves the call recognizable but blocks the dependency chain.

Read the two results in each emitted module's `initialization` entry separately.

- **Local** checks the [top-level evaluation plan](../../parity-core/src/frontend/application_graph/boundaries/calls/startup.rs) with already initialized imports. Supported forms include function declarations, simple bindings with available inputs, function values, literals, dense arrays, plain data records, selected unary operators and calls to stable synchronous unary identity functions. Plain records admit static names and integral numeric literals in the array index range 0 to 4,294,967,294. The checker compares normalized property names for duplicates, visits each value in source order and rejects computed keys, accessors, spreads and `__proto__`. Function bodies are deferred. The checker follows re-exports and checks the identity declaration, including its parameters. With `--standard-globals`, it also accepts empty Map, Set, WeakMap and WeakSet construction and Set from a fresh dense array. This assumes standard iteration and insertion. The plan permits fresh allocations and binding initialization. It rejects unknown eager calls, top-level await, effect statements and potentially premature reads.
- **Closure** requires local success and the same property for every static dependency. A worklist starts with dependency-free modules and admits each importer only when its last provider passes. Missing links, externals including framework imports, cycles and paths to blocked modules stay open. This sufficient condition rejects some legal [ECMAScript module graphs](https://tc39.es/ecma262/#sec-cyclic-module-records). A dynamic request inside a deferred body or a module URL is outside this graph. The separate site policy still checks those requests.

The startup checker propagates number and string kinds through initialized stable constants. For example, it can check a path built from a local string and a numeric suffix. It admits Number arithmetic and bitwise operations without deriving any numeric equalities. It checks [template substitutions](https://tc39.es/ecma262/#sec-template-literals-runtime-semantics-evaluation) and string addition only for known strings and Numbers. This excludes objects with conversion hooks. A conservative bound of 65,536 UTF-16 units per join uses the source byte width for literals, 32 units per formatted Number and nine for `typeof`. The checker stops if it cannot establish that bound.

[Class evaluation](https://tc39.es/ecma262/#sec-runtime-semantics-classdefinitionevaluation) permits declarations with static names on instance fields and methods. Computed names, decorators, static members and arbitrary superclasses stay open. Method bodies, instance initializers and plain object methods are deferred. RegExp literals require a target that implements the accepted grammar. As elsewhere, assume sufficient runtime resources.

With `--standard-globals`, startup also recognizes inheritance from unshadowed Error, BigInt of a finite integral numeric literal and Map from a fresh dense list of fresh dense pairs. Adding `--browser-globals` permits default TextEncoder and TextDecoder construction and [encoding](https://encoding.spec.whatwg.org/#interface-textencoder) a known string with a fresh encoder. These contracts cover standard built-ins and iteration. They establish safe initialization only.

Use `span` to find a blocked local statement or initializer, `blocked_request` to index the module's `requests`, and `identities` to inspect each call range, provider path and declaration range. `intrinsics` lists assumed constructor sites. The `order` of a closed module is higher than each provider's rank. It witnesses acyclicity and need not be the engine's execution order. A local plan allows 8,192 expression nodes, depth 24, 64 calls requiring linking and 64 intrinsic sites. Counters on a blocked plan may describe a prefix.

Every application report includes these counts when analysis completes. Add `--require-initialization` to gate the verdict on full static closure. This gate does not turn a JSX site check into a rendering guarantee or a module initialization result into a proof of its exported functions.

### Rank blocked modules by impact

To prioritize work on a large graph, run `python3 crates/parity-cli/benchmarks/startup.py startup.json > ranking.json` from the repository root. The [report reader](../benchmarks/startup.py) follows static dependencies in topological order. Each module inherits no blocker, one distinct blocker or several. A diamond through two imports of the same blocked module still has one blocker.

- `only_blocker_for` counts the modules that would become eligible if that module's own local and link issues were resolved with unchanged static dependencies. It includes the module itself when eligible.
- `multiple_blockers` counts modules that require at least two fixes. `cycles_or_dependents` lists modules the worklist cannot order even if all local and link issues are resolved.
- The ranking is a planning estimate. It cannot change the verdict or discharge a proof obligation. Recheck the program after each fix because the graph and obligations can change.

### Read a client module with mixed exports

Consider an emitted module with a client directive, a table, a scalar helper and a component.

```tsx
"use client";

export const sizes = ["small", "large"];
export function enabled(hidden) {
  return !hidden;
}
export function Label() {
  return <span>Size</span>;
}
```

Use `--application --framework-startup --require-initialization` with the [host contract](#separate-host-initialization-from-application-code) below. No guard plan is needed. TypeScript emits a named import from `react/jsx-runtime`. Parity follows Oxc symbols, including renamed imports. Every `jsx` or `jsxs` reference must be a direct, non-optional call with two or three ordinary arguments. An imported `Fragment` must occupy the tag argument of such a call. Namespace access, escaping factories, spreads in the argument list and mixed client/server directives prevent certification. A single literal `"use client"` in the directive prologue can accompany `"use strict"`. The model concerns the emitted client module. It does not model the server-component transform, transport or hydration.

After checking the whole static initialization graph and module links, Parity checks each export independently. Unused framework imports no longer prevent the scalar pass. The bindings stay in scope. A scalar helper that calls an opaque import or reads an unknown constant stays unresolved. Normal scalar linking runs first where possible. The isolated pass retains only established local scalar constants and helpers. The standalone comparison API keeps its usual strict ESM requirements.

| Export    | Result            | What the result covers                                                                            |
| --------- | ----------------- | ------------------------------------------------------------------------------------------------- |
| `sizes`   | `MODEL_CHECKED`   | The non-callable export initializes normally. No guarantee about the elements or later mutations. |
| `enabled` | `SOLVER_VERIFIED` | Normal return over the reported scalar domain.                                                    |
| `Label`   | `UNSUPPORTED`     | The JSX site can pass its content check while component execution remains open.                   |

In this example the **file remains unresolved**. A file made up entirely of checked entries gets `MODEL_CHECKED` if any entry uses the data rule. For large data modules the compiler can use its existing Oxc inventory directly. Every runtime export must match a local binding and have a checked non-callable result. Re-exports, missing bindings and a single unclassified export prevent the shortcut. Explicit `--spec` and `--finite` checks always use the ordinary obligations. A function stored in a record is outside the initialization guarantee.

```sh
jq '.files[] | select(.path == "view.tsx") | .entries[] |
    {name,status,initialized_data,diagnostic}' report.json
jq '.project.modules["view.js"].initialization' report.json
```

The byte offset in `initialized_data` points to the binding in emitted JavaScript. Match it to `initialization.data_exports[name]` and require `closure == "MODEL_CHECKED"`. Startup details may describe a successful local plan whose dependencies are still open. The Lean initialization theorem checks the extracted dependency order. Rust checks the directives, export inventory, intrinsic preconditions, callback bodies, value classification and binding correspondence.

### Check eager computations

The [startup evaluator](../../parity-core/src/frontend/application_graph/boundaries/calls/startup.rs) tracks initialized symbols, bounded strings, Numbers, plain records and dense arrays. It evaluates arguments in order, checks eager callbacks even when their results are discarded, and gives each helper call a fresh binding frame. Missing arguments supply undefined. Unsupported patterns, default parameters, recursive calls, mutation and unknown coercions block the plan. The evaluator can follow a sequence of simple declarations and a final return. It leaves deferred function bodies alone.

- `--standard-globals` covers selected numeric Math operations, fresh Date construction from two to seven Numbers, finite integral or short decimal BigInt construction and a callable cleanup function for a new FinalizationRegistry. This checks normal completion. It establishes no numeric equality, time-zone independence or cleanup schedule.
- With `--standard-collections`, a plan can follow bounded dense spreads, slicing, splitting, joins, selected typed arrays, Object enumeration and synchronous `map`, `filter` and `flatMap` callbacks. For example, a Map built from a mapped string split requires a dense pair on each modeled callback exit. Object.fromEntries requires text pairs. Both [Map construction](https://tc39.es/ecma262/#sec-map-iterable) and [array mapping](https://tc39.es/ecma262/#sec-array.prototype.map) rely on the reported standard iteration, species and prototype assumptions. An array bound is an upper limit. A pair requires an exact two-element construction.
- `--browser-globals` with standard globals also permits literal supported TextDecoder labels with plain Boolean `fatal` and `ignoreBOM` options. Unknown labels and accessors stay unresolved.
- With `--immutable-data`, the worklist can retry a blocked importer once, after every static provider has closed. It transfers stable primitive, record and dense-array facts and restricted summaries of directly exported functions. A summary must work for opaque arguments or for a checked single plain-record argument. It cannot depend on unknown captured values. A cycle cannot bootstrap its own facts.
- `--closed-jsx` allows host content checks to follow literal spreads and both arms of a conditional. A local const used this way may only escape through object spreads. Unknown keys, getters, mutation, raw HTML or possible children on a void element block this rule.

`eager_calls` pairs a call span with its local declaration span. `imported_calls` adds the provider path between those spans. Each `imported_data` triple gives the local binding offset, provider path and provider binding offset used to seed a retry. Counters describe abstract evaluation work, so a mapped callback can account for one analysis across many runtime elements. Each evidence list has a 64-entry limit. Summary construction has a separate 8,192-node budget and at most 128 hoisted bindings per module.

### Separate host initialization from application code

First run the default profile. It treats a framework import like every other external dependency for startup, even when its interface passes a site check. Inspect `initialization.blocked_request` and look up that index in the module's `requests` array.

Only if you control how the runtime is loaded, select an additional contract.

```sh
parity verify --root apps/web --application --packages packages --framework-startup --require-initialization > host.json
jq '.project.modules | to_entries[] | select(.value.initialization.host_requests) |
    {module: .key, imports: [.value as $m | $m.initialization.host_requests[] | $m.requests[.].specifier]}' host.json
```

- `--framework-startup` requires React 19.3.1 in root dependencies. The host must initialize the selected client exports before the application and have no dependencies back into it. The checker uses the same named interfaces as the site checks, including the canonical JSX runtime. It validates React DOM and Next pins separately. Under this contract a workspace can consume the same pinned React client interface at startup if it declares a required React peer of `19.3.1`, `^19.3.1` or `^19.0.0`, has no direct or optional React dependency or peer metadata and has no conflicting development version. The host must actually supply that runtime. This rule gives no extra credit for hook calls. External side-effect imports, unknown names and arbitrary package imports still block closure. This option alone gives no credit for calling a framework function.
- `--framework-startup --deferred-loaders` additionally assumes recognized `lazy` and `dynamic` registrations just allocate wrappers and return normally without invoking the supplied function during startup. Each entry in `initialization.deferred` gives the call range, linked target module and function range. This requires the same loader resolution as a passing loader site. Leave this switch off for hosts that may preload, reenter the application or perform observable work at registration. Dependency pins alone cannot establish deferral.

The static graph still includes every local provider. In the certificate, rank zero represents the assumed initialized host. When dependencies are supplied, rank one represents checked ESM leaves and local ranks start at two. Otherwise local ranks start at one. `proof_artifacts[0].host_edges` counts edges to that terminal and is included in `edges`. No Lean theorem verifies the host implementation. Each assumption becomes part of the artifact binding.

### Resolve external component and host links

For a JSX tag like `<Menu.Item />`, TypeScript emits a member read on a runtime value. An import type or a matching name cannot identify the function. Give Parity the exact installed package snapshot and the public subpath you use. For example, with the pinned web dependencies installed, run this from the repository root.

```bash
parity verify --root apps/web --application --packages packages \
  --esm-interface apps/web/node_modules/@base-ui/react menu > links.json
jq '.project.interfaces.modules["@base-ui/react/menu"] | {version,entry,files,namespaces}' links.json
```

Expect a nonzero exit while other obligations remain open. The reader follows the explicit import target in `package.json`, an [ES module namespace export](https://tc39.es/ecma262/#sec-resolveexport), named forwards and immutable bindings to a function declaration or a supported React wrapper. It parses the supplied sources without running them. Check the module hashes against approved bytes. The owner must declare the package at the supplied version, optionally prefixed with `^` or `~`. Parity compares the numeric version exactly and does no range solving. The CLI accepts up to 16 subpaths. Each traversal has limits of 128 modules, 4 MiB total, 64 KiB per file and eight forwarding steps.

A successful check means the selected declaration accepts a plain argument binding, assuming successful module initialization, unmodified client React including `forwardRef` and `memo`, stable exports and no remapping. It says nothing about prop requirements inside the body, rendering, effects, dependency provenance or startup. Inspect `initialization.closure` separately. Destructured or defaulted parameters, generators, async declarations, missing members and uncertain wrappers remain open.

Two independent host switches can expand import coverage. Use them only when their assumptions hold for the modules being checked.

| Switch                                     | Required host contract                                                                                                                                                                           | Remaining obligations                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `--bundler-urls` after `--browser-globals` | The bundler maps a literal relative `new URL(path, import.meta.url)` to the exact listed source within the same package.                                                                         | Asset delivery, workers, their execution and messages. An extension substitution gives no credit. |
| `--node-builtins`                          | The importing modules use stock Node 26.13.1 [built-in ESM exports](https://nodejs.org/api/esm.html#builtin-modules) without aliases, loaders or mocks. A finite allowlist checks named imports. | Every API call and its effects. A browser build needs its own evidence.                           |

### Check React registrations at startup

A call like `const get = cache(() => fetch(url))` has two different times of interest. Startup evaluates the argument and calls `cache`. Later the wrapper may perform I/O. The checker verifies only the first step. Writing `cache(fetch(url))` would instead call `fetch` eagerly and block the local check.

Supply a read-only snapshot of the actual production distribution after any `--dependency` flags. For a Next build that resolves to its bundled React, use the following command from the monorepo root.

```sh
parity verify --root apps/web --application --packages packages \
  --react-runtime apps/web/node_modules/next/dist/compiled/react \
  --framework-startup --require-initialization > registrations.json
jq '.project.react_runtime, (.project.modules | to_entries[] |
    select(.value.initialization.registrations) |
    {module: .key, registrations: .value.initialization.registrations})' registrations.json
```

The [runtime checker](../../parity-core/src/frontend/application_graph/boundaries/runtime.rs) pins five SHA-256 digests per distribution. It accepts npm React 19.3.1 or the React bundled in Next 16.5.0, with matching root dependency pins. The manifest, default and react-server wrappers and both production bodies must match one distribution. Oxc checks the eager statements of the named CommonJS exports and records their byte spans and result shapes. No supplied JavaScript is executed.

- Direct named imports, including aliases, must take one checked argument at the call site. `cache`, `memo` and `forwardRef` must produce the supported wrapper or record shape in both entries.
- `createContext` links fresh objects in the default entry and is absent from the server entry. Its caller needs an emitted `"use client"` directive without `"use server"`. An unmarked caller stays open even when a client module imports it.
- The host must supply initialized, unchanged exports and captured bindings from the selected build. Verify the bundler aliases, channel, production condition and client boundary separately. The host profile remains a client contract. Checking both registration bodies does not establish server rendering, development mode, scheduling, later cache behavior or framework startup itself.

Without this option no registration summary is inferred from a package name. The report records the distribution and five hashes in `project.react_runtime`. Each `initialization.registrations` item contains the emitted call range, original export name and checked entry scope (`both` or `client`). Pin the hashes along with the policy when replaying evidence.

### Verify package and asset links

A module check asks whether a request selects an entry and its requested static names under the declared resolver. For example, if a package re-exports `parse` from a second file, deleting that binding must reopen the check even when the entry still exists. Add `--package-snapshot DIR` after all `--esm-interface` arguments and before the runtime or policy flags. The flag selects model v16. Omitting it preserves v15.

```sh
parity verify --root apps/web --application --packages packages \
  --package-snapshot "$DIR" > links.json
jq '.project.modules | to_entries[] | .key as $file | .value.checks[] |
    select(.kind == "module" and (.link or .status != "MODEL_CHECKED")) |
    [$file, .request, .reason, .link]' links.json
```

Supply a frozen, case-sensitive directory containing `pkg/package.json`, `@scope/name/package.json` and their package trees. [Build the web benchmark snapshot](../benchmarks/README.md#package-resolution-in-v16) from locked archives. The verifier reads UTF-8 files without running dependencies. Symlinks inside this directory are rejected. Keep it immutable during the run. The caller owns provenance, version selection and the correspondence with the deployed bundler configuration. Do not use this contract for multiple installed versions of the same package or loader remapping.

- **Ownership.** The importing package must declare the dependency, development dependency or peer. An optional `DIR/package.json` supplies hoisted development dependencies when the owner has no declaration. Release triples, caret and tilde triples are supported. Workspace names, aliases, dependency and interface inputs take precedence.
- **Resolution.** Ordered export conditions use `import` and `default`, exact keys before the most specific wildcard. Null blocks a path. Without an export map the bundler prefers `module` over `main`, then `index.js`. Extensionless legacy and relative requests support a file, a JS suffix or a directory index. Array targets, cycles on the searched path and unknown star contributors can leave a check open.
- **Evidence.** A `snapshot_link` check records the rule, entry and static binding providers. Oxc validates JavaScript and follows direct, renamed, namespace and star exports. Distinct star providers conflict. A dynamic import only establishes its literal entry. Namespace imports do not establish particular property values. CommonJS assumes default interop. Named CommonJS evidence requires the [reviewed file digests and names](../../parity-core/src/frontend/application_graph/boundaries/catalog/commonjs.json). Oversized parser inputs require a reviewed digest and still undergo parsing.
- **Hosts.** Relative side-effect CSS, valid JSON defaults and literal text URLs use the exact application assets. URL rules require `--browser-globals --bundler-urls`. Under `--node-builtins`, emitted MJS can use the modeled Node filename comparison, URL base and literal package resolution with Node import conditions. A computed directory URL establishes only availability of the base. Next 16.5.0 with React 19.3.1 assumes the compiler replaces the exact Google font and root parameter stubs. The checked evidence is the pinned catalog entry or the single dynamic root layout with a default export. Font generation, component placement and actual host behavior remain assumptions.
- **Replay.** Inspect `project.package_files.hashes` and `absent` for SHA-256 identities and negative regular-file lookups. These participate in the existing state certificate binding. Changes to relevant bytes or resolution require regeneration. The limits are 4,096 paths, 4 MiB per file, 64 MiB total, depth 24 and 250,000 binding steps.

A successful link can coexist with a throwing package initializer. Inspect `initialization`, scalar exports, state checks and the top-level verdict separately. Linking preserves the original source barriers. It never approves startup, invocation, successful dynamic import, computed URL destinations, all internal dependencies or the application's behavior. The Lean state certificate trusts the linker and host inputs.

### Check a package entry without executing it

A static import requires two separate checks. The imported module must finish initializing, and any factory called by the importer must itself return safely. A `sideEffects: false` entry in a manifest establishes neither property.

From the repository root with dependencies installed, compare these two runs.

```sh
parity verify --root apps/web --application --packages packages \
  --standard-globals --standard-collections --require-initialization > baseline.json

parity verify --root apps/web --application --packages packages \
  --dependency packages/ui/node_modules/cnfast \
  --standard-globals --standard-collections --require-initialization > linked.json

jq '.project.dependencies.modules.cnfast,
    .project.modules["__packages__/ui/src/lib/utils.js"].initialization' linked.json
```

The second run checks the JavaScript at the package's root export using Oxc. The CLI reads the supplied package directory even when it is an ignored pnpm symlink. It canonicalizes that directory, rejects symlinks below it and reads only the manifest and selected entry. It never runs a package script or imports the module into a JS runtime.

**What you must establish.** The directory must contain the exact bytes the runtime selects for every listed owner. Verify that mapping against the installation and build, including overrides, platform conditions and transformations. Parity does not install packages, validate the lockfile or attest to a deployed bundle. Supply distinct package names. Leave out any package for which a single snapshot is ambiguous. Without this option, external imports retain their previous treatment.

**Resolution.** Supply up to 16 `--dependency DIR` options before the host flags. Both standard global and collection contracts are required. The [resolver](../../parity-core/src/frontend/application_graph/boundaries/dependency.rs) accepts only declared runtime dependencies whose numeric release matches the declared exact version or the literal base of a caret or tilde range. For example, version `1.2.3` matches `^1.2.3`. An installed `1.2.4` is outside this rule. This intentionally narrow comparison does not implement npm range resolution.

- Only bare root imports are eligible. An explicit `exports` string, root map or unambiguous `import` and `default` selection must point to a relative `.mjs` or a `.js` in a module package. The runtime profile excludes `types` and `require`. Ambiguous condition order, subpath imports, collisions with workspace names, and alias overrides receive no credit.
- Each file is limited to 64 KiB. The entry also has a 32,768-unit pre-parser budget, counting ASCII word runs and individual non-whitespace punctuation or other bytes. A malformed or ambiguous input fails the command. A valid but unsupported entry records the failing byte span in `blocked`.
- The direct external module receives its own summary. It does not enter the application module denominator or provide scalar return-value facts.

**How to read the evidence.** The [evaluator](../../parity-core/src/frontend/application_graph/boundaries/dependency/evaluate.rs) walks eager expressions in order, using Oxc binding identities. For example, in `const make = f => () => f()`, the inner call is deferred. In `const make = f => (f(), () => 0)`, it is eager. Only the first form can establish this factory contract for an unknown argument.

1. Check the owner map, manifest hash, entry path and source hash under `project.dependencies`. The entry must be self-contained. Imports, re-exports from other modules, top-level await and arbitrary effects block startup.
2. Read `startup` and `exports`. A `dependency_export` site requires checked entry startup and presence of the requested names. That alone gives no guarantee about calling those exports.
3. Look up `factories[exportName]`. This requires a synchronous constant arrow function that accepts one opaque argument and returns a fresh function without exposing an eager effect. Each summary starts with a fresh heap and drops shared object information. It can follow direct constant helpers, allocate ordinary data, initialize bounded typed arrays, attach data fields to fresh functions and recognize a [counted fresh array fill](../../parity-core/src/frontend/application_graph/boundaries/dependency/evaluate/repeat.rs). The checker rejects unknown calls, unknown field reads, mutation of caller values, unsupported coercions and unproved iteration.
4. In the importing module, `factory_calls` lists each call range, package and export. `dependency_requests` identifies the checked static edges by request index. A consumer inherits closure only if all of its other dependencies also pass.

The analysis permits 65,536 expression evaluations per package, depth 32, eight arguments per internal call and at most 65,536 counted loop iterations and typed elements per summary. Work counters describe the abstraction and can include both alternatives of a conditional. The model assumes pristine intrinsics and prototypes, standard Map insertion and iteration, Error construction without host hooks and sufficient resources. Deferred function bodies, including the behavior of the function returned to the app, remain outside this startup guarantee.

## Check the accepted tables in Lean

Use a fresh directory outside both input trees. Keep the input roots, policy flags, compiler and source files identical for replay. The web example exits 1 on the existing state violation even when the proof checks.

```sh
out=$(mktemp -d)
parity verify --root apps/web --application --packages packages --require-initialization --emit-lean "$out/app.lean" > "$out/first.json"
parity verify --root apps/web --application --packages packages --require-initialization --check-lean "$out/app.lean" > "$out/replay.json"
jq '{status, phases, proof_artifacts}' "$out/replay.json"
lean "$out/app.lean"
```

The [Lean definitions](../../parity-core/proofs/ApplicationSafety.lean) cover four finite tables. Only nonempty tables generate theorems.

- `preservation` covers all finite sequences of recorded writes to an accepted cell. A row consists of a payload kind, optional empty kind, initial kind and set of possible completed writes including dispatched writes. Zero means unknown, one means undefined and two means null. Distinct payloads have distinct codes above two. Identical rows share a proof. `state_sites` counts covered sites before deduplication.
- `conditionalDomains` covers `conditional_sites` in the open table. Fill in the missing initial and payload kinds and any remaining write kinds. The completed table passes exactly when its layout is valid and every reachable abstract state is accepted. This theorem does not supply the missing facts.
- `incompatible` checks the rejected rows counted by `incompatible_sites`. The `noCompletion` theorem rules out every extension that keeps the seed, empty kind, any established payload and all known write kinds. For example, an initial string and a recorded null write already conflict. More precise analysis of other writes alone cannot change that verdict. Reachability of the conflicting write in the running application remains a separate question.
- `initialization` proves that no nonempty path in the accepted static edge table returns to its starting rank. Isolated modules contribute no edges. This theorem alone says nothing about whether evaluating an initializer will throw.

The CLI binds the regenerated script to hashes of the snapshots, compiler information, semantic model, assumptions, policy and project evidence. It compares every byte on replay and runs only regenerated code with pinned Lean 4.36.0. It requires an empty axiom list for each theorem. The limits are 1,024 distinct cells, 8,192 edges and 1 MiB of script. Beyond 1,024 edges, Lean checks batches of 512 and proves their concatenation satisfies the same decreasing-rank predicate. The theorem covers the entire accepted edge table, including paths crossing batches. `dependency_edges` counts edges to source-checked leaves. The evaluator and its extraction of the edge table remain trusted. An entirely empty set of tables, mismatched artifact, existing output path, exceeded limit or failed Lean check blocks success. Use the CLI to authenticate the binding before running a script obtained elsewhere.

A certificate can accompany an incomplete or violated report. Only the preservation theorem grants state credit. The certificate excludes source translation, extraction of the tables, scalar obligations, reducer graphs and the completeness of the inventory. Those remain separate responsibilities. CI must check the intended policy and the overall exit code even when an artifact exists.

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

- **Definitions and calls.** The compiler records stable symbols, links named bindings through ESM exports, substitutes the actual arguments of direct synchronous calls and joins all modeled normal exits. Omitted arguments are undefined. Branches can return or throw. The checker includes returns from loops, switch arms and try/catch blocks. It conservatively considers loop and switch fallthrough possible. Implicit function fallthrough, generators, finally clauses and unknown or conflicting return kinds block the summary.
- **Guards and awaiting.** A strict literal comparison, agreeing Boolean alternatives or a strict `typeof` guard on a stable parameter or constant can establish a string, number, Boolean or BigInt on the selected branch or after an early exit. Under `--standard-globals`, a positive test by the unshadowed `Number.isFinite`, `Number.isInteger`, `Number.isSafeInteger` or `Number.isNaN` also establishes a number. A direct awaited helper can supply a primitive when every modeled normal exit agrees. A bare async call cannot supply its fulfilled value. Unconstrained objects and arrays remain open across await because [thenable assimilation](https://tc39.es/ecma262/#sec-await) can replace them. There is no guarantee about scheduling, rejection or progress. The same expression analysis runs inside supported setter callbacks, with evidence in the state slot's `sources`. Directly invoked private function declarations, constant arrows and anonymous function expressions can also supply a parameter kind inside the body if every reference is a supported call and all inputs agree. An export, escape, reassignment or spread prevents this inference.
- **State dependencies.** Zero-argument synchronous inline initializers with consistent normal exits and recognized named lazy initializers can establish a hook seed. A checked nonempty state invariant may supply another check. Up to three rounds publish newly established invariants before the final checks. These rounds use earlier facts. [Joint induction](#prove-a-state-kind-from-its-producers) can also establish cycles with dependent seeds. A non-null binding may justify flat object destructuring. It cannot prove field contents or iteration safety.
- **Host assumptions.** The existing standard-prototype contract covers selected operations on established primitive receivers, such as string trimming. The separate `--standard-globals` contract assumes the [recognized unshadowed bindings and members](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/lower.rs) have their standard meaning, including [Math](https://tc39.es/ecma262/#sec-math-object), [Number](https://tc39.es/ecma262/#sec-number-objects), BigInt, Date, Array and Object operations. Do not enable it in a host that intercepts or replaces these operations. The checker uses the normal result kind only. For example, this says nothing about when a BigInt conversion throws, whether a number is finite or whether two calls to `Date.now` agree.
- **Limits and evidence.** A linked query has 256 evaluation steps and 24 levels. Summaries allow 16 parameters, 16 exits, 128 statements and 16 levels of blocks. Private parameter inference examines up to 16 call sites. `state.sources` and the optional check-level `sources` list up to 64 distinct consulted origins with emitted module and byte range, classified as `binding`, `return`, `argument`, `state`, `guard`, `async_return`, `global`, `collection`, `browser`, `allocation` or `field`, plus `prop` for closed JSX inputs. These lists aid review. They are not replayable proofs. A missing required fact leaves the site unresolved. Exhausting the shared project budget aborts analysis.

### Prove a state kind from its producers

Consider an archive reader that initializes a counter from a binary header and later adjusts it. The useful question for a rewrite is whether every normal write to that counter still produces a number.

```ts
async function header(buffer: ArrayBuffer) {
  return new DataView(buffer);
}

function read(view: DataView, start = 0) {
  let offset = view.getUint32(start, true);
  offset += 4;
  return offset;
}

export async function decode(buffer: ArrayBuffer) {
  return read(await header(buffer));
}
```

Run `parity verify --root <project> --application --standard-globals --standard-collections` and inspect the `binding_state` check for `offset`. Parity follows every private call to `read` and finds a freshly constructed view on every normal return from `header`. Standard [DataView getters](https://tc39.es/ecma262/#sec-getviewvalue) return numbers, except for the two BigInt getters. Reading past the end can throw before the assignment. The state check says nothing about whether decoding succeeds, the byte order is correct or the offset stays in range.

Exporting `read` or adding a caller with an unknown receiver removes the private-call evidence. Removing both annotations leaves the same runtime argument. Missing arguments and explicit `undefined` select a parameter default. Passing `null` skips it. Unknown inputs stay unknown.

**Mutual dependencies.** For `let a = 0, b = 1` followed by `a = b` and `b = a`, each initializer independently establishes a number. Parity first publishes checked facts for up to three rounds. It can then try nonempty invariants together. Initializers, prior outputs and arithmetic operators may suggest a candidate. Each round checks the initializer, every write and linked setter against the same provisional facts. A candidate must reproduce its own nonempty kind and cannot admit a second initial kind. A failed slot leaves the group and all survivors are rechecked. Only a whole passing group is published. If eight rounds run out the provisional group is discarded. An unknown initializer cannot bootstrap its own proof. Each `state` source points back to a consulted declaration, so a pair of references can form a cycle. The Rust analysis is trusted for that induction and for the completeness of the write inventory. Lean checks closure of the resulting kind tables.

**Values and effects.** An [async function](https://tc39.es/ecma262/#sec-async-function-definitions) or dynamic import produces a promise on normal return even when the body has no usable return summary. A promise tells you nothing about rejection, termination or the fulfilled value. Under `--standard-globals`, Parity recognizes one direct `then`, `catch` or `finally` call on a fresh async call or import. The host must preserve the standard promise methods, constructor and species. A saved promise, a user thenable and a generator do not qualify for this rule. Function literals stored in mutable bindings and stable resolve or reject arguments from standard inline Promise executors have kind `function`. These stored functions do not supply ordinary value facts to React, which can invoke functions as lazy initializers or updaters.

**Host requirements.** Enable the example flags only when standard constructors and methods are intact. Recognized views must retain standard byte metadata and numeric getters, including across aliases, with no thenable interception. Standard globals also cover a direct `new Date(...).getTime()`. With `--browser-globals`, direct TextEncoder and TextDecoder operations and AudioContext and OffscreenCanvas construction use the standard browser contracts. With all three flags, successful direct awaits of `createImageBitmap`, `navigator.mediaDevices.getUserMedia` and `getDisplayMedia` use the standard non-thenable results. These assumptions appear in the report and affect its proof binding. Do not enable these flags for patched receivers, proxies or replacement globals.

**Reading a conditional write.** With `let item = null` followed by `item = ready ? {} : null`, one emitted assignment has two possible results. The transition reports `output: "record"` and `also_empty: "null"`. Both kinds enter the certificate and either can occur in a trace. The alternate must match that slot's initial empty value. A different sentinel or an unknown branch cannot establish the invariant. Consumers must inspect both fields.

### Follow records, arrays and forwarded props

For `const a = { count: 1 }; const b = a; const { count } = b; setCount(count)`, the checker follows both aliases back to one allocation. It needs a constant binding, an own data field and a complete inventory of read-only uses. Passing the object to unknown code, reading an inherited property, mutating through a second alias or exporting the object blocks that fact. Dense arrays support literal indices. This analysis inspects up to 64 references and 64 fields. Under `--standard-globals`, a direct `Object.freeze` on a fresh eligible literal can supply an exported field. Only the outer object is frozen. An object with spreads can still be non-null for flat destructuring without establishing any field value.

Additional assumptions are independent. Enable only contracts that hold across the selected app and workspace packages.

| Option                   | What the check may use                                                                                                                                                                                                                                    | What would invalidate it                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `--standard-globals`     | Standard constructor results such as Map, Set, typed arrays, dates, promises, buffers and regular expressions, plus selected constants and shallow freezing                                                                                               | Replaced global bindings, intercepted operations or modified intrinsic behavior                                  |
| `--standard-collections` | [Selected array method results](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/operations.rs) on established arrays, plus string iteration, Map and Set sizes, typed array length and byte metadata, and ArrayBuffer byte length | Shadowed getters, custom iterators, own method overrides, exotic species or callbacks changing these assumptions |
| `--browser-globals`      | Browser result kinds including [numeric timer handles](https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#timers), URL, Blob and Worker                                                                                                  | Node timer objects, replaced or shadowed globals, host interception                                              |
| `--closed-jsx`           | Consistent direct JSX inputs can establish a destructured prop kind. Caller ranges in `callers` can justify `forwarded_host_content` on a non-void host such as `<div {...props} />`                                                                      | Any unenumerated consumer, injected or cloned props, or changes to props before the spread                       |

For prop inference, Parity joins every enumerated direct call of an eligible function declaration with one destructured parameter. A missing, defaulted, reserved, reassigned or conflicting field blocks inference. This assumes the component is only invoked at the indexed calls with those inputs.

For host forwarding, Parity requires a synchronous function declaration with one simple props parameter used only in the spread, at least one direct caller and at most 128. Each caller must supply a plain configuration. A raw HTML or `is` key, unknown spread, visible escape or dynamic access blocks credit. Consumers outside the analyzed graph remain a closed-world assumption. This contract covers only host content conflicts. It cannot establish that the component renders successfully.

### Trace a mapped choice into a setter

```ts
function choose(send, rows) {
  const hit = rows.find((row) => row.available);
  if (hit) send(hit.id);
}

function change(send) {
  const keys = ["small", "large"];
  choose(
    send,
    keys.map((key) => ({ id: key, available: true })),
  );
}
```

For a setter passed to `change`, Parity follows the argument to `choose`, the selected row and the expression that created its `id`. Under `--standard-collections` this write has kind string. Replacing `key` in the returned field with the map index changes that kind to number. Mixing strings and numbers in the source leaves the element kind unresolved.

The [mapping analysis](../../parity-core/src/frontend/application_graph/boundaries/calls/dispatch/mapped.rs) accepts fresh dense literals of up to 64 elements or eligible single-use constant bindings. With `--standard-globals`, [Object.keys](https://tc39.es/ecma262/#sec-object.keys) supplies strings even when the keys are unknown. Supported helpers can return those keys directly or after an inline filter. Callbacks have at most two simple parameters, no rest, defaults or `arguments` access. Map must directly return a fresh record. Reads through the consumer still have to meet the collection rules below.

Adding `--closed-collections` after `--closed-jsx` (or after the other selected collection and browser options) requires `--standard-collections`. It attests that every consumer of the selected arrays is in the emitted graph. The [cross-module use check](../../parity-core/src/frontend/application_graph/boundaries/calls/dispatch/closed.rs) follows named imports and re-exports of homogeneous primitive array literals. It permits up to 64 uses per binding through selected standard observers. A write in another module, alias, unsupported use, namespace access, unindexed request or dynamic import can revoke the inference. Parity retains a closed collection if every dynamic access to its module selects only direct function exports through `return (await import(specifier)).fn` or a single destructured `.then(({ fn }) => …)` parameter. An escaping namespace, rest pattern or `arguments` access in that callback blocks this exception. Mapped row callbacks may bind up to eight preceding constant declarations before returning the row. External code must have no hidden access to these arrays. A TypeScript `readonly` annotation cannot justify this assumption.

Follow `state.transitions[].dispatch[].selection.mapping` in the report. A synchronous helper can supply the row array directly from a single return, including across a resolved import. In that case `selection.producer` identifies the module and declaration. Interpret the mapping ranges in that module, otherwise use the caller that supplied the array. An optional `filter` range identifies the predicate call before `map`. Filtering removes any fixed length guarantee. `provider` points to the linked key helper or array literal where applicable. `rule` is `literal`, `object_keys` or `closed_array`. Only fixed-size sources carry `selection.length`. This evidence covers the kind of completed writes. It cannot establish that a match exists, that a particular item was chosen or that a callback terminates.

### Follow a literal key through a lazy component

A state setter such as `setError(labels["offline"])` needs evidence about a particular field. A record-shaped prop alone says nothing about that field. To check an immutable dictionary pipeline, add `--immutable-data` after the four prerequisite switches.

```sh
parity verify --root apps/web --application --packages packages \
  --standard-globals --standard-collections --closed-jsx --closed-collections \
  --immutable-data > report.json

jq '.project.modules | to_entries[] | .key as $path |
    .value.checks[] | select(any(.state.sources[]?; .rule == "immutable_data")) |
    {path: $path, span, status, state}' report.json
```

**Use this only when the traced data stays immutable.** Parity detects some direct writes and escapes. It relies on the caller to exclude mutation through aliases, callbacks, caches and external consumers. The model requires standard prototypes, iteration, promise fulfillment and built-ins. React cache may reuse only results of the selected producer. The indexed JSX calls must exhaust the component's inputs and wrappers must preserve props. The switch is off by default and appears in `policy.immutable_data`. A report using it should be reviewed separately from one obtained with fewer assumptions.

The [lowering pass](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/dictionary/lower.rs) matches operations and resolved symbols in emitted modules. The [evaluator](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/dictionary.rs) works backward from the requested key.

1. Find every direct or resolved lazy JSX caller, following forwarded destructured props. Reject opaque namespace uses, escapes, missing props and unknown configs. Scalar props can also use the lazy caller set.
2. Recognize a projection of the form `Object.fromEntries(keys.map(function pair(k) { return [k, lookup(k)] }))`. Follow direct argument forwarding, including permutations. Require the requested key in a dense sequence of literal strings and checked spreads.
3. Resolve the awaited lookup factory through local calls, ESM bindings and an optional pinned React cache wrapper. Check the closure reads its own argument from the merged record. Check that the ordered destructuring of `await Promise.all([...])` agrees with the arguments to the fresh `Object.assign` merge.
4. For each async switch loader, resolve every returning dynamic import to its selected export. A throwing exit contributes no returned value. Require an explicit default and reject fallthrough. Only literal string records, verified identity wrappers and recursively checked record spreads participate. At least one loader must supply the key on **every** returning branch. Every other loader must either omit the key or supply a string. This conservative rule allows overwrites that preserve the kind.

For example, if one locale omits `offline` and no other loader always provides it, the write stays unresolved. A string in every locale still cannot justify a key omitted by the projection. A successful check establishes the kind of a completed write. It leaves translation accuracy, rendering, exceptions and the choice of locale open.

The pass limits each literal to 4,096 entries, each spread list to 64, a switch to 32 cases, a composition to 16 loaders and a caller set to 128 entries. It shares the 24-level, 256-step value budget and 64-source evidence limit. The evidence includes the loader ranges and matching declarations. The compiler is trusted to inspect the other branches. Lean independently checks the extracted state tables. It does not check the JavaScript lowering or discharge the immutability assumption.

### Check parameter and host inputs

A completed required member read can establish that a stable local or parameter is non-nullish when it reaches a later destructuring call. For example, `inspect(x.id, read(x))` evaluates `x.id` before `read(x)`. An optional read, a conditional branch that can be skipped or a read in another function cannot supply that fact. Helper return summaries can establish the outer shape of an argument. A flat array pattern additionally needs standard collection semantics when the evidence comes from a result kind.

For the pinned React and Next interfaces, Parity recognizes plain configs on context providers, ViewTransition and the selected default Link, Form and Image imports. It checks parameter patterns on supported inline memo callbacks and recognizes React Component subclasses with implicit constructors. These checks cover input binding only. They leave framework-specific prop validation, class field execution, render behavior and effects open.

With `--closed-jsx`, the host check can follow a single-use rest binding from an initial object destructuring of the component input. A void element also needs every caller to omit children. Raw HTML, custom element selection, escaping props or an unknown caller shape block the forwarding rule.

### Check a selected field against an event

A choice can contain a field of unknown kind. Sometimes the comparison that selects the row gives a stronger fact about the write.

```tsx
function Choice({ rows, send }) {
  return (
    <select
      onChange={(event) => {
        const found = rows.find((row) => row.id === event.currentTarget.value);
        if (found) send(found.id);
      }}
    >
      {rows.map((row) => (
        <option value={row.id} key={row.id} />
      ))}
    </select>
  );
}
```

Consider a caller that passes `rows={entries.map(item => ({ id: item.code }))}` and a string setter as `send`. With `--react-events --standard-collections --closed-collections`, a normal call to that setter requires all of the following.

1. The host supplies a genuine synchronous [select change event](#what-the-event-contract-assumes). The HTML select value is a string.
2. Standard [Array.prototype.find](https://tc39.es/ecma262/#sec-array.prototype.find) returns the row for which the predicate succeeded. [Strict equality](https://tc39.es/ecma262/#sec-isstrictlyequal) cannot match a number or an object to that string. When no row matches, the handler skips the write.
3. The second read gets the same value. The [row analysis](../../parity-core/src/frontend/application_graph/boundaries/calls/dispatch/search/rows.rs) checks fresh object literals, own data properties and read-only uses. A getter could return a string for the comparison and a number for the write. A loose comparison could select a numeric field. Both defeat this rule.

The [receiver analysis](../../parity-core/src/frontend/application_graph/boundaries/calls/dispatch/search/receivers.rs) tracks constant arrays across named imports and re-exports, direct read-only consumers and established array state. A mapped source element can have unknown fields. The returned record must be fresh. The standard collection assumption includes ordinary prototypes without inherited indexed properties, throughout callbacks. Code that replaces a method, exposes an array through a namespace or passes it to an unknown consumer can block the check.

The [resolver](../../parity-core/src/frontend/application_graph/boundaries/calls/dispatch/search.rs) pairs the setter with the exact input at each call. It can follow a single-use prop, a private constant shared with the same component input, a synchronous builder with one return, and a restricted loop that appends fresh records. It checks up to 16 uses of a shared row array, 64 literal elements, eight spread maps, 16 fields per record and 64 uses per element binding. Open receivers, mismatched fields, escaped rows and unrecognized exits remain unresolved.

Inspect `state.transitions[].dispatch[].matched_row` when this rule supplies the string kind. `input.prop` names the collection. The handler, search and comparison ranges in `predicate` belong to the last provider in `via`. Each `sources` entry lists a module, an emitted UTF-8 byte range and the rule used there. A `state` source points to a separately established invariant. A `builder` step names a helper declaration. `forward` and `shared` identify call sites. The remaining steps locate arrays and row construction.

This result only constrains completed writes. It leaves the possible choices, the validity of each identifier, handler termination and the reachability of a match open. Lean checks the resulting state tables. The event, alias and control-flow analyses remain trusted Rust code.

### Where the array comes from

A call to `rows.map(...)` does not imply that `rows` is an array. A worker message can contain an object with a different method. A TypeScript interface, a matching request ID and a success flag leave that question open. Inspect the [origin rules](../../parity-core/src/frontend/application_graph/boundaries/calls/origins.rs) with the following profile on an application that pins the supported React runtime.

```sh
parity verify --root apps/web --application --react-events --standard-globals --standard-collections --browser-globals --closed-collections --plan-state-guards
```

The checker uses a fresh literal directly. Under the standard global and collection assumptions and closed collection policy, it can also follow these paths.

- **History.** For `const current = history.at(-1) ?? { items: [] }`, a read of `current.items.map(...)` requires an array field in the fallback and every admitted snapshot. The seed may be empty. A direct setter may append a fresh snapshot via `prev => [...prev, {items: [item]}].slice(-4)` or take a slice for undo. Parity checks every setter use and every reference to the history, updater parameter and selected record. An opaque append or an escaped history breaks the argument. The invariant holds for any number of accepted updates. It imposes no domain on the elements of `items`.
- **Returned records.** A direct call to a resolved function declaration can expose a field of its final plain record. The checker requires one return, no own `then`, named data fields and restricted uses of the result. A returned array field needs a fresh literal or a single reference to an independently established array. A method called on the record must resolve to a stable declaration that does not use `this`.
- **Finite keys.** Given `const groups = {a: ['x'], b: ['y']}`, the checker requires a closed table of dense string literals and evidence that each key belongs to the table. For state this includes the seed and every setter call. Keys can come from literal alternatives, a returned field, or a checked JSX callback over a finite literal list. An unknown key could select an inherited property. A `find` result needs a presence check or a supported fallback to establish a string. A `filter` result supplies an array. The limits include 32 keys, 64 elements per list and 16 setter uses.
- **Asynchronous data.** With the additional browser profile, a fulfilled [enumerateDevices](https://w3c.github.io/mediacapture-main/#dom-mediadevices-enumeratedevices) call on unshadowed `navigator.mediaDevices` supplies an ordinary [sequence array](https://webidl.spec.whatwg.org/#es-sequence). This says nothing about permissions, fulfillment, order or individual device fields. Awaited array helpers must produce fresh arrays on every modeled normal exit, including standard array `filter`, `slice` and `map` results. [Promise resolution](https://tc39.es/ecma262/#sec-promise-resolve-functions) can adopt a thenable. These rules assume unmodified Promise machinery and ordinary array and object prototypes with no inherited `then`, including across suspension. An aliased array with its own `then` cannot use the fresh result rule.

In `matched_row.sources`, `history` marks the selection and `snapshot` marks a seed or update. `record` names the producing declaration and `array_field` the source of the field. `finite_lookup` records the checked access. `fresh` locates a literal receiver. Related state sources include `record_return`, `finite_lookup`, `media_sequence` and `fresh_array`. These are trusted compiler analyses. Lean checks their extracted transition tables.

### Check a receiver in a separate candidate

If one unresolved mapped receiver blocks an otherwise supported selector, `dispatch[].array_input` can identify the receiver in emitted JavaScript. With standard globals and an unshadowed `Array`, the planner can replace that expression with a checked copy. For example, `table.columns.map(...)` becomes a map over the following expression.

```js
[
  ...((v) => {
    if (!Array.isArray(v)) throw "Parity expected array";
    return v;
  })(table.columns),
];
```

The receiver is evaluated once. Copying prevents an own `map` override from choosing the callback result. It also allocates, fills holes, may invoke getters, proxies or a custom iterator, and may throw. A non-array is explicitly rejected. This is a proposed change to review. It does not validate worker messages or prove equivalent behavior.

An edit with `mode: "receiver"` has `kind: "array"` and a `shared` list of additional `[site, write]` range pairs. A single edit can cover several setters. `state_guards.writes` counts distinct edits and `sites` counts rechecked sites. Each site retains its original `result_of` obligation and has a separate candidate check with a fresh receiver witness at the shifted range. The planner reanalyzes the emitted project in memory. It never edits the source or upgrades the original verdict.

### How collection reads are checked

For the direct literal rule the caller must supply a fresh dense array literal of 1 to 64 fresh record literals with up to 16 plain fields each. Each field read must be an own data property of every row. All values of the selected field must share a known kind. Parity uses the standard [ECMAScript array operations](https://tc39.es/ecma262/#sec-array.prototype.map) under the reported unmodified-prototype assumption. It inspects all uses of the collection and element bindings, including captures. Supported uses include read-only length, inline single-parameter callbacks to `map`, `find` and `findIndex`, and a stable local holding the result of `find`. A missing match may throw on an unguarded access. The state check only concerns completed writes.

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
- The host dispatches genuine synchronous [React events](https://react.dev/reference/react-dom/components/common#react-event-object). The receiver is the matching HTML element with standard, unmodified Web IDL getters. Parity recognizes direct inline `onChange` and `onInput` handlers that pass one `event.currentTarget` property directly or through one stable local constant. A component may destructure its sole input once and spread the unused props once onto the host. The exact caller must omit `is`, `onChange` and `onInput`. A conditional spread into a component is eligible for explicit fields only if both branches are plain objects whose keys do not overlap any explicit key or another spread. It does not infer a type from `event.target`, a TypeScript annotation or a component name.
- The [input interface](https://html.spec.whatwg.org/multipage/input.html#htmlinputelement) supplies string `value`, Boolean `checked` and numeric `valueAsNumber`. Only string `value` is modeled on [select](https://html.spec.whatwg.org/multipage/form-elements.html#htmlselectelement) and [textarea](https://html.spec.whatwg.org/multipage/form-elements.html#htmltextareaelement). A type check says nothing about a value's validity, range or business meaning.

The checker records each stable callback reference and follows forwarded bindings for up to eight calls. The 64-node search budget includes the initial reference. Exhaustion blocks credit. Passing callbacks through unverified functions, aliasing a callback, accessing `arguments` in a provider, or exceeding a search limit can block the analysis. A reference to `eval` blocks all state checks in its module because dynamic code could introduce hidden writes. Only the sites that pass the checks receive credit. The verifier makes no prediction that a particular user interaction occurs.

In the JSON report, `state.transitions[].dispatch` lists the writes or unresolved uses found from a setter reference. Each `via` hop records the call in the preceding module and the input, declaration and reference in the provider module. An `argument` identifies the value supplied by the last caller. An `event` identifies the handler, HTML element and field in the final module. Byte ranges use emitted JavaScript. Require the exact approved policy, including the collection and startup switches, and semantic model `compiled-application-contracts-v14` in CI. The schema also reads v1 through v13 reports. Compare checks by module, emitted range and request index where applicable. Array ordering can change as new loaders resolve.

## Gate a change

Use the [application contract schema](../application-contracts.schema.json). Check the snapshot hashes, selected package roots, policy, toolchain and specification hashes against trusted values. A schema validates structure. Rerun the checker on trusted inputs to establish authenticity.

| Field                                 | Meaning                                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `phases.exports`                      | Every file must pass all scalar solver obligations. Missing and unsupported exports block success.                      |
| `phases.sites`                        | All recorded site contracts must pass. No recorded sites yields `NOT_APPLICABLE`.                                       |
| `phases.initialization`               | Present when required. Every emitted module must pass startup including its static dependencies.                        |
| `phases.reducers`                     | Every selected model must close and satisfy its requirements. Omission yields `NOT_APPLICABLE`.                         |
| `coverage.files` and `coverage.sites` | Separate denominators. The total call inventory also includes calls outside the selected site policy.                   |
| `status`                              | Exit 0 requires `MODEL_CHECKED` for the conjunction. Exit 1 means a violation. Exit 2 means verification is incomplete. |

A passing report trusts compilation, binding resolution, abstract state and shape rules, solver results, graph construction and replay. It does not establish a Lean source theorem or general application correctness. Missing guarantees include arbitrary module effects, framework transformations, arbitrary effects, heap aliases and requirements that no one specified.

## Follow a value across modules and JSX

Consider a table of products. A parent passes the table to a component and each row contributes to a running total. The question here is whether adding the price keeps the total numeric. An accidental change from `9` to `"9"` would make JavaScript concatenate strings.

Put the following in `app/prices.ts`.

```ts
export const prices = [{ item: { price: 9 } }, { item: { price: 12 } }];
```

In `app/page.tsx`, use the project's supported React pin.

```tsx
import { prices } from "./prices";

function Total({ rows }) {
  let total = 0;
  for (const row of rows) total += row.item.price;
  return total;
}

function Cart({ items }) {
  return <Total rows={items} />;
}

export function Page() {
  return <Cart items={prices} />;
}
```

Run the following from the directory containing `app`. Use the closed-world options only when you can establish their assumptions.

```sh
parity verify --root app --application --standard-globals --standard-collections \
  --closed-jsx --closed-collections --immutable-data > report.json
jq '.project.modules["page.js"].checks[] | select(.kind=="binding_state") |
    {status, invariant:.state.invariant, evidence:.state.sources}' report.json
```

The binding check reports `MODEL_CHECKED` with a `number` invariant. The overall report can still be `UNSUPPORTED` because it includes other checks.

In models v37 and v38 the compiler starts at the write and asks for `item.price` on **every** iterated row. It resolves each prop to its caller configurations and the imported binding to its defining module. Source ranges refer to emitted JavaScript bytes. For a missing price or a mixture of numbers and strings, the common kind is unresolved. A known writer in a different module can invalidate the imported table even if the component itself only reads it.

### What crosses a boundary

- [Access paths](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/transfer.rs) carry named fields, fixed tuple positions and iteration steps through destructuring, arguments and normal returns. Direct calls supply their own arguments. A private helper checked across calls needs consistent evidence at every relevant call. An exported function can still have unknown callers.
- [Collection producers](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/provenance.rs) include mapped dense arrays, selected fresh array factories and entry pairs. `Object.entries(source)` supplies string keys even when the values are unknown. A direct property read on the result of `find` may use row evidence on normal completion. An unsuccessful search can still return `undefined`. Optional reads and missing rows need separate treatment.
- A lookup such as `labels[key]` can use a [finite set of returned keys](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/keys.rs). All possible keys must be accounted for. A null return may be excluded only with an appropriate guard already in the source. The compiler never assumes that an arbitrary string names an own property.
- Fulfillment analysis distinguishes native async results from arbitrary thenables. With browser and standard global and collection assumptions, a fulfilled `Notification.requestPermission()` supplies a permission string. Rejection handlers do not receive that guarantee. Under the React event and browser assumptions a direct host ref can appear alongside spreads. React can call the ref with the element or `null`, or a spread can replace it so it is never called. This does not certify the spread's contents.
- The existing budgets apply to each query, including 256 evaluation steps, depth 24, eight access steps and 64 source records. Forwarding through a chain of single-use JSX values is limited to eight links. Ambiguous links, opaque calls and exhausted local budgets can leave a result unsupported.

The evidence depends on immutable data across aliases and callbacks, the closed sets of JSX and collection consumers, and standard host behavior where selected. The compiler rejects detected writes and escapes. It cannot prove general heap immutability or protect against an unindexed consumer. Lean checks preservation in the extracted state table. Rust remains responsible for resolving the source graph, deriving kinds and rejecting unsupported paths. The result says nothing about whether the displayed total is the right price.

## Audit exported function callers

An export can be called from another bundle or by a host. Seeing only numeric arguments in the repository cannot rule out a caller passing a string. The default verifier keeps that possibility open. Use `--closed-calls` for a separate conditional result when the emitted modules account for **every invocation of each traced export**. The option does not insert guards or use TypeScript annotations as evidence.

For example, put this in `app/step.ts` inside a Git repository.

```ts
export function advance(step: number) {
  let position = 0;
  position += step;
  return position;
}
```

In `app/main.ts` import and call it.

```ts
import { advance as move } from "./step";

move(2);
```

Run both policies on the same files.

```sh
parity verify --root app --application --standard-globals --standard-collections \
  --closed-jsx --closed-collections --immutable-data > open.json
parity verify --root app --application --standard-globals --standard-collections \
  --closed-jsx --closed-collections --immutable-data --closed-calls > closed.json
jq '.project.caller_graph["step.js"], (.project.modules["step.js"].checks[] |
  select(.kind=="binding_state") | {status, state})' open.json closed.json
```

The first binding check is `UNSUPPORTED`. The second is `MODEL_CHECKED` under the recorded assumptions. Replace the call with `move("2")` to get a `VIOLATED` transition under the second policy. JavaScript produces the string `"02"`. Keeping both calls leaves the common input kind unresolved. A project verdict also includes all other checks. Use the JSON even when the command exits with 1 or 2.

### Read the caller graph

Each row groups one stable indexed exported function definition by emitted module. `definition` and each `[module, span]` pair in `calls` refer to half-open UTF-8 byte offsets in emitted code. Multiple export names for one binding share a row. The inventory excludes functions the frontend could not bind, such as anonymous default expressions. These rows are diagnostics and do not add to coverage totals.

| Reason                | Interpretation                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `direct_calls`        | All indexed references passed the direct-call audit. Check each caller before relying on the closed-world assumption. |
| `entry_point`         | The provider is a recognized framework entry, script or workspace package.                                            |
| `opaque_module`       | Namespace access, a dynamic import, re-export from an open module or an indexing barrier prevents closure.            |
| `arguments_access`    | The definition contains an access to `arguments`.                                                                     |
| `untracked_reference` | An importer or the definition has an unsupported use, escape, declaration or local budget exhaustion.                 |
| `call_limit`          | More than 32 calls across the collected bindings.                                                                     |
| `no_calls`            | No call sites supplied evidence.                                                                                      |

The [compiler pass](../../parity-core/src/frontend/application_graph/boundaries/calls/kinds/application.rs) checks Oxc symbol references, follows private constant aliases and links imports through the existing ESM resolver. It bounds each local walk to 16 bindings and 32 pending uses, each call to 16 arguments, and the combined caller set to 32 calls. It rejects spreads, optional invocation, indirect invocation and escaping aliases. Blocked rows omit partial caller lists. A direct-call row can still have unknown arguments.

For a state or destructuring check, follow `application_argument` sources from the definition to the actual arguments. Each caller gets its own lexical environment. Missing arguments supply `undefined` for simple parameters, and defaults apply only to `undefined`. Record fields and array elements require the immutable-data rules. Recursive scalar dependencies use a bounded fixed point. Unseeded cycles, disagreements and incomplete paths cannot establish a kind. Numeric typed-array reads can also preserve the element kind through in-place operations, with `undefined` possible outside the buffer.

Framework discovery is incomplete. Do not enable this option if another application, framework hook, plugin, reflection or generated loader can invoke a traced export outside the listed calls. Inspect entry conventions and resolved module identities before promoting a conditional result. The compiler, closure assumption and argument inference remain trusted. Lean checks the extracted state table. Regenerating the project with another policy changes the state binding and invalidates the artifact.
