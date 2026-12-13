# JSX descriptor checks

`parity jsx` compares the trees constructed by named function components. It pairs declarations by local name, without requiring a function selector, explicit domain or installed React runtime.

```sh
cargo build --locked --release -p parity-cli
target/release/parity jsx before.tsx after.tsx > view.json
target/release/parity project --against main --root apps/web > web.json
jq '.project | {jsx, differences, affected_routes}' web.json
```

Exit 0 on the focused command requires a nonempty selection and Z3 UNSAT for every selected declaration. A confirmed difference exits 1. Unsupported, inconclusive and timeout results without a confirmed difference exit 2. A change in exports or the addition of a component written in an unselected form can escape this comparison. The JSX report is now `parity.jsx.v2`, including inside project reports. Consumers of v1 should update their schema and read `scope` in the [JSON contract](../../parity-cli/jsx.schema.json).

[Project mode](projects.md#complete-jsx-applications) first attempts to verify all exports of closed component modules when both projects explicitly select the standard React JSX transform. The isolated pass then considers paired JSX and TSX sources in unsupported files, after the linked and isolated function checks. Inspect `files[].jsx.entries` and `project.differences` with scope `jsx`. The JSX and local passes count some of the same names under different contracts. Do not add their coverage numbers. Isolated JSX results never upgrade a file or application verdict. Linked results appear separately in `files[].linked_jsx`. An emitted JS file with JSX already compiled away is outside this pass.

## Observation and assumptions

The observation is a tree **before rendering**. Each node represents either a primitive value or an element with a tag, ordered explicit attribute pairs and ordered child trees. Host names are literal. Shorthand fragments have a distinct tag. An imported tag is a symbolic pair of source specifier and imported export name. Local renaming does not affect this identity. Matching tokens say nothing about changes to the imported implementation, resolution or package version. Changing a token or attribute order can distinguish descriptors even when a browser renders identical pixels.

Compare primitives with `Object.is` semantics, collapsing NaN payloads. In particular, false, null, undefined, the empty string and zero are distinct children. A short-circuit expression preserves the value JavaScript returns. A component returning null can differ from one returning false under this contract.

Assume initialized stable module bindings, a fresh isolated mount of each implementation and one immutable null-prototype data record and no getters, proxies, external mutation or transforms altering the expression. All read properties independently range over arbitrary UTF-16 strings, binary64 numbers, booleans, null and undefined. Type annotations have no role in this choice. A witness may fall outside an intended application-specific type. It establishes a difference under the reported domain only. Object-valued children, arbitrary callbacks, function identity, imported code execution, React reconciliation, scheduling, hydration, event dispatch, CSS, accessibility and DOM effects are outside the claim.

## Accepted syntax

- Top-level named synchronous function declarations starting with an ASCII uppercase letter, including named default declarations. Zero parameters or one props identifier or flat object binding pattern with optional aliases. No defaults, rests or decorators. Arrows, wrapped components and anonymous defaults are outside the selection.
- Zero or more leading initialized `const` declarations followed by a return statement, optionally preceded by early `if (test) return expression` statements. At least one element must occur. JSX may contain nested host elements or direct default or named value imports. Boolean shorthand attributes, simple quoted attributes and scalar expressions are supported.
- Primitive leaves and tests support direct props, earlier primitive locals, state, string, boolean, null and unsigned decimal integer literals through 4294967295, negation, and strict equality or inequality against supported literals. Scalars also support conditionals and value-preserving `&&`, `||` and `??`. Conditional expressions and short-circuit `&&` and `||` may choose child or result trees. Unmodeled calls and hooks, arbitrary captures, arithmetic and nested property access fail closed.
- Reject spreads, event attributes other than supported button clicks, keys, refs, explicit children attributes, raw HTML injection, duplicate attributes, entities and mixed multiline text. Ignore whitespace-only indentation containing line breaks. Preserve single-line text including spaces.

## State and local calculations

```tsx
import { useMemo, useState } from "react";

function Panel({ title }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => false);
  const label = title ?? "empty";
  const text = useMemo(() => (seen ? label : "hidden"), [seen, label]);
  const toggle = () => {
    setOpen(!open);
    setOpen(!open);
    setSeen(open);
  };
  return <button onClick={toggle}>{text}</button>;
}
```

Both calls to `setOpen` read the same captured value. Replacing the two calls with a single `setOpen(v => !v)` preserves the transition. Two functional toggles would cancel. Replacing `setSeen(open)` with `setSeen(false)` breaks the example after two invocations. With `title="one"`, the original shows "one" and the mutant still shows "hidden". Inspect `entries[].counterexamples[].clicks` for the trace, here `[0, 0]`. An empty trace means mount. Use the accompanying props throughout replay.

- The IR stores scalar locals in declaration order with references by index. A local in a render becomes an SMT let binding. Unused initializers still pass through the same purity checks.
- Both hooks require direct value imports from `react`, including aliases, and execute in a fixed prefix. Assume standard hook behavior and stable state slots across renders. Each side mounts independently. This does not check hot swapping code into an existing instance.
- `useMemo(() => expression, [dependencies])` requires a pure primitive result. Every read of a prop field, local or state slot must appear directly in the dependency array. If all dependencies are SameValue-equal, recomputing this calculation gives the same primitive, so lowering as a local is sound even if React evicts the cache. Missing dependencies fail closed.
- `useState` accepts a primitive literal or zero-argument lazy arrow returning one. Destructure a state and setter. Handlers are zero-argument arrows, inline or bound to a local constant, containing only direct setter calls. Each write reads captured state and locals from before the event. A functional updater can additionally read the pending value of its own slot, including earlier queued writes. The whole queue commits before the next invocation. No transitions depending on prop values, event parameters or external effects.
- Only unconditional host `button` targets participate. Their `onClick` descriptors are tokens indexed in preorder, starting at zero. Target counts must match. The observation includes the location of each token. Invoke a current handler directly, even if the element would be disabled or hidden in a browser. No bubbling, retained callbacks, reentrancy or scheduling claims.

The verifier explores pairs of state vectors breadth first, starting at the two initial vectors. For every pair it applies each same-index action on both sides and adds unseen successors. Each scalar in a reachable state is a literal or a boolean result. Reading a prop in a required transition produces an unknown and stops verification. Prop-dependent render locals remain symbolic. Consequently the set of reachable pairs is independent of props, which may vary between renders.

After closure the query asks for a reachable pair and shared props that distinguish the two descriptor trees. UNSAT establishes equal observations after every finite action sequence by induction on its length. It does not require equal state layouts. `ir.reachable_pairs` counts the complete relation. The solver may select any distinguishing pair. The stored trace is a shortest path to that pair. A SAT model must replay from mount in a separate JavaScript interpreter before the CLI reports a difference. The replay runs validated IR only.

The limits are four slots and eight buttons per component, eight writes per handler and 64 reachable pairs. Exceeding a limit produces `UNSUPPORTED`. No prefix of an unfinished search receives verification credit. State exploration, memo dependency validation, event alignment and snapshot semantics are part of the Rust trusted base. There is no Lean certificate for these claims.

The model follows React's [state snapshots](https://react.dev/learn/state-as-a-snapshot), [queued updates](https://react.dev/learn/queueing-a-series-of-state-updates) and [memo dependencies](https://react.dev/reference/react/useMemo). The application conformance suite mounts three trusted synthetic fixtures with React Strict Mode and jsdom, clicks buttons, varies props and compares the displayed text with the interpreter across eight renders per fixture. This differential check is evidence about the model and does not run project sources.

## Why finite symbols suffice

The serializable IR distinguishes scalar reads and literals, tests, tree choices and constructed elements. Each pair shares one table of prop names, one of literal strings and positive integers and disjoint constructor fields for tag and attribute identity. No source identifier or string is interpolated into SMT commands. A tree is an algebraic datatype in Z3. The obligation asks whether the two constructed terms can differ for any shared assignments.

The integer codes 0 through 7 represent null, undefined, false, true, NaN, positive zero, negative zero and the empty string. Code 3 and all codes above 7 are truthy. Each distinct nonempty string or positive integer literal has its own code. A literal zero uses code 5. A strict equality test against zero accepts both 5 and 6. Negative codes denote handlers and are outside the prop domain. For _n_ read properties the encoder reserves _n_ additional distinct codes with fresh nonempty string representatives.

For any concrete input, keep the distinguished values and named literals fixed. Map each other distinct truthy value in the input tuple to a different fresh code, sharing a code exactly when the values are the same. There are at most _n_ such values. This renaming preserves truthiness, every permitted literal test and equality of output leaves. Choice, element and ordered list construction preserve the relation inductively. Conversely each assignment has a concrete representative. This argument relies on rejecting comparisons between arbitrary inputs, numeric ordering, string operations, type inspection and coercive operators. Extending the syntax requires revisiting the partition.

Z3 UNSAT gives `SOLVER_VERIFIED`. The partition argument is not independently mechanized in Lean. The trusted base includes Oxc, semantic scoping, the Rust translation and the solver. On SAT the CLI checks model bindings, constructs a tagged input and independently evaluates both validated trees with Node. If an all-empty-string input also distinguishes them it reports that simpler replay. A spurious or undecodable model cannot establish a difference. Node runs a fixed interpreter with JSON data on stdin, without evaluating the supplied source.

The frontend allows 64 KiB and 2,048 syntax units per source, 32 declarations per side, eight referenced properties per pair, a depth budget of 32 and 256 lowering steps per component. The focused command schedules up to 32 queries and project mode schedules 256, changed files first, within the shared 120-second scheduling deadline. A query gets a 5-second Z3 timeout, a 512 MiB memory setting and a 10 million resource limit. Node replay has two seconds and a 64 MiB heap setting. Limits govern verification work and never narrow property values.

## Reproduce a web regression

```sh
python3 crates/parity-cli/applications/check-web.py --jsx-regression > changed.json
jq '.files[].jsx.entries[]? | select(.status == "NOT_EQUIVALENT") | {name, counterexamples}' changed.json
```

The script makes a temporary web copy and adds a “No comments” fallback to CaptionPreview for an empty first comment. At `55f2805`, the all-empty-string input changes the last child from null to the fallback text. The tools page appears in the static impact set. The overall check exits 2 because coverage is incomplete. CI also compares the interpreter with TypeScript's JSX factory emission on 13 known inputs in a trusted synthetic fixture. That differential test exercises translation and primitive edge cases without executing application code.

To exercise the state checker against a full inventory, run the following command from the repository root.

```sh
python3 crates/parity-cli/applications/check-web.py --state-regression > toggles.json
jq '.files[].jsx.entries[]? | select(.status == "NOT_EQUIVALENT") | {name, clicks:.counterexamples[0].clicks}' toggles.json
```

This adds a synthetic comment toggle to both temporary copies of the real CaptionPreview component. One side always sets visibility to true. The other inverts the pending value. Both show the comment after one click when it is present. After two clicks the button labels differ even if the comment is empty. The tracked web sources stay unchanged.

The next useful extensions are validated immutable record reads, prop-dependent transitions with explicit input histories and effect traces for callbacks. External component implementations still need validated dependency links.
