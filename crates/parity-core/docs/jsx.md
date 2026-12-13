# JSX descriptor checks

`parity jsx` compares the trees constructed by named function components. It pairs declarations by local name, without requiring a function selector, explicit domain or installed React runtime.

```sh
cargo build --locked --release -p parity-cli
target/release/parity jsx before.tsx after.tsx > view.json
target/release/parity project --against main --root apps/web > web.json
jq '.project | {jsx, differences, affected_routes}' web.json
```

Exit 0 on the focused command requires a nonempty selection and Z3 UNSAT for every selected declaration. A confirmed difference exits 1. Unsupported, inconclusive and timeout results without a confirmed difference exit 2. A change in exports or the addition of a component written in an unselected form can escape this comparison. Read `scope` in the [JSON contract](../../parity-cli/jsx.schema.json).

Project mode automatically considers paired JSX and TSX sources in unsupported files, after the linked and isolated function checks. Inspect `files[].jsx.entries` and `project.differences` with scope `jsx`. The JSX and local passes count some of the same names under different contracts. Do not add their coverage numbers. JSX results never upgrade a file or application verdict. An emitted JS file with JSX already compiled away is outside this pass.

## Observation and assumptions

The observation is a tree **before rendering**. Each node represents either a primitive value or an element with a tag, ordered explicit attribute pairs and ordered child trees. Host names are literal. An imported tag is a symbolic pair of source specifier and imported export name. Local renaming does not affect this identity. Matching tokens say nothing about changes to the imported implementation, resolution or package version. Changing a token or attribute order can distinguish descriptors even when a browser renders identical pixels.

Compare primitives with `Object.is` semantics, collapsing NaN payloads. In particular, false, null, undefined, the empty string and zero are distinct children. A short-circuit expression preserves the value JavaScript returns. A component returning null can differ from one returning false under this contract.

Assume initialized stable module bindings, an isolated call with one immutable null-prototype data record and no getters, proxies, external mutation or transforms altering the expression. All read properties independently range over arbitrary UTF-16 strings, binary64 numbers, booleans, null and undefined. Type annotations have no role in this choice. A witness may fall outside an intended application-specific type. It establishes a difference under the reported domain only. Object-valued children, callbacks, identity, component execution, React reconciliation, scheduling, hydration, events, CSS, accessibility and DOM effects are outside the claim.

## Accepted syntax

- Top-level named synchronous function declarations starting with an ASCII uppercase letter, including named default declarations. Zero parameters or one props identifier or flat object binding pattern with optional aliases. No defaults, rests or decorators. Arrows, wrapped components and anonymous defaults are outside the selection.
- A return statement, optionally preceded by early `if (test) return expression` statements. At least one element must occur. JSX may contain nested host elements or direct default or named value imports. Boolean shorthand attributes, simple quoted attributes and scalar expressions are supported.
- Primitive leaves and tests support direct props, string, boolean and null literals, negation, and strict equality or inequality against supported literals. Conditional expressions and short-circuit `&&` and `||` may choose child or result trees. Calls, hooks, arbitrary captures, arithmetic and nested property access fail closed.
- Reject spreads, fragments, event attributes, keys, refs, explicit children attributes, raw HTML injection, duplicate attributes, entities and mixed multiline text. Ignore whitespace-only indentation containing line breaks. Preserve single-line text including spaces.

## Why finite symbols suffice

The serializable IR distinguishes scalar reads and literals, tests, tree choices and constructed elements. Each pair shares one table of prop names, one of literal strings and disjoint constructor fields for tag and attribute identity. No source identifier or string is interpolated into SMT commands. A tree is an algebraic datatype in Z3. The obligation asks whether the two constructed terms can differ for any shared assignments.

The integer codes 0 through 7 represent null, undefined, false, true, NaN, positive zero, negative zero and the empty string. Code 3 and all codes above 7 are truthy. Each distinct nonempty literal has its own code. For _n_ read properties the encoder reserves _n_ additional distinct codes with fresh nonempty string representatives.

For any concrete input, keep the distinguished values and named literals fixed. Map each other distinct truthy value in the input tuple to a different fresh code, sharing a code exactly when the values are the same. There are at most _n_ such values. This renaming preserves truthiness, every permitted literal test and equality of output leaves. Choice, element and ordered list construction preserve the relation inductively. Conversely each assignment has a concrete representative. This argument relies on rejecting comparisons between arbitrary inputs, numeric tests, string operations, type inspection and coercive operators. Extending the syntax requires revisiting the partition.

Z3 UNSAT gives `SOLVER_VERIFIED`. The partition argument is not independently mechanized in Lean. The trusted base includes Oxc, semantic scoping, the Rust translation and the solver. On SAT the CLI checks model bindings, constructs a tagged input and independently evaluates both validated trees with Node. If an all-empty-string input also distinguishes them it reports that simpler replay. A spurious or undecodable model cannot establish a difference. Node runs a fixed interpreter with JSON data on stdin, without evaluating the supplied source.

The frontend allows 64 KiB and 2,048 syntax units per source, 32 declarations per side, eight referenced properties per pair, a depth budget of 32 and 256 lowering steps per component. The focused command schedules up to 32 queries and project mode schedules 256, changed files first, within the shared 120-second scheduling deadline. A query gets a 5-second Z3 timeout, a 512 MiB memory setting and a 10 million resource limit. Node replay has two seconds and a 64 MiB heap setting. Limits govern verification work and never narrow property values.

## Reproduce a web regression

```sh
python3 crates/parity-cli/applications/check-web.py --jsx-regression > changed.json
jq '.files[].jsx.entries[]? | select(.status == "NOT_EQUIVALENT") | {name, counterexamples}' changed.json
```

The script makes a temporary web copy and adds a “No comments” fallback to CaptionPreview for an empty first comment. At `55f2805`, the all-empty-string input changes the last child from null to the fallback text. The tools page appears in the static impact set. The overall check exits 2 because coverage is incomplete. CI also compares the interpreter with TypeScript's JSX factory emission on 13 known inputs in a trusted synthetic fixture. That differential test exercises translation and primitive edge cases without executing application code.

The next useful extension is pure local declarations inside components, with explicit lexical binding and effect checks. Hooks need a separate state and effect contract. Imported component implementations need validated dependency links before any claims about their rendered output.
