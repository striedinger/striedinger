# Verifying all edits in a fixed application

```sh
cargo build --locked --release -p parity-cli
target/release/parity changes --against main --root apps/web
target/release/parity changes before-dir after-dir --format json
python3 crates/parity-cli/applications/check-web.py --change-rewrite
python3 crates/parity-cli/applications/check-web.py --change-regression
python3 crates/parity-cli/applications/check-web.py --jsx-change
python3 crates/parity-cli/applications/check-web.py --jsx-change-regression
```

Use this gate when an application has opaque libraries, React components or module effects and the proposed patch only replaces pure decision logic. The claim is **universal substitutability of every changed body in a fixed context**. There is no domain or function-name flag. [Project mode](projects.md) answers a different question about modeled modules, exports and routes. A successful patch check leaves that coverage unchanged.

For example, a helper used from any number of routes can replace

```ts
return route === "GS" || route === "FS" || route === "H" ? "S" : route;
```

with

```ts
if (route === "H") return "S";
return route === "FS" || route === "GS" ? "S" : route;
```

A non-string object passes through by identity. Removing the early return fails the replacement obligation for `"H"`. This alone says nothing about whether the real transit feed ever supplies that value.

## What is fixed

The directory command inventories regular files under dedicated roots. Git mode resolves a commit and compares its selected subtree with tracked and non-ignored untracked working files. Both use the [application snapshot](application.md) limits and reject symlinks and runtime path collisions. Each path and SHA-256 content digest must match or appear in the change list. Renames, extensions, additions, deletions, assets and configuration edits all block success. The manifest hash covers ordered triples of runtime key, actual path and digest. File metadata, empty directories, ignored files and inputs outside the chosen scope are outside this model.

Oxc separately parses each changed JS, MJS, TS, MTS, JSX or TSX module. Parity pairs top-level named function declarations in source order including private, exported and named default declarations. It checks every byte before, between and after paired brace-delimited bodies, including function signatures. Equal bodies can be opaque. Each changed body must lower completely on both sides or contain only the JSX edits described below. Changing code outside the paired declarations, replacing a handler, inserting a directive or adding a comment within a selector fails closed.

The argument for composition is by substitution. The same declaration is installed, retaining its binding, parameter list, name, length and construction behavior. Each changed body terminates without invoking external code, observing mutable state, writing to it or allocating observable objects. Under the assumptions below, replacing any invocation leaves the surrounding computation in the same state with the same result. Applying that step at each call preserves finite prefixes of execution even when unchanged code is effectful. This argument relies on unchanged evaluation contexts and the semantic model. Parity does not execute, typecheck or prove the opaque context.

## JSX expressions inside opaque components

For JSX and TSX the gate can pair outer JSX expression containers inside a named declaration. Oxc visits the function body and identifies non-overlapping source ranges. Parity compares every intervening byte, including the surrounding component, event handlers, tag names, attribute names, imports and rendered branches. It skips unchanged expressions and accepts only two kinds of edits.

| Obligation kind | What may change                                                           | What must match                                                |
| --------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `jsx_condition` | The test of a direct ternary inside a JSX expression container            | ToBoolean result for every binding valuation                   |
| `jsx_value`     | A supported scalar expression inside a container without a direct ternary | SameValue, including the exact selected object and signed zero |

For example, the episode playback icon uses `{isCurrent && isPlaying ? (...) : (...) }`. Swapping the operands of that condition preserves its truth value for any two JavaScript values. With the same operands in a prop such as `active={isCurrent && isPlaying}`, swapping them can change the returned operand. Returning the same truth value would be insufficient there.

Only identifiers that Oxc resolves to parameters of the enclosing top-level declaration are eligible, including simple names bound by object destructuring. The checker compares binding spans, so a shadowing local with the same spelling fails. The function body is entered after parameter initialization. Destructuring and any getters it invoked are unchanged. At the point of evaluating the expression, the reads are of initialized lexical bindings. The supported expression cannot run user code, suspend, mutate, throw or reenter a getter between those reads. For a conditional, equal truth values therefore select the identical opaque branch in the same state. For a general value, the identical value reaches its unchanged consumer. A container nested inside another JSX expression does not receive its own independent replacement range.

These checks assume the JSX compiler and runtime preserve this substitution, including the evaluation of unchanged expressions. They do not model changes to hooks, React scheduling, memoization, event dispatch or DOM rendering. A rewrite that changes generated code behavior through source-sensitive optimization lies outside the guarantee.

## Selector IR and verification

A replacement accepts up to eight plain parameters. Missing arguments are undefined, extras are ignored and annotations give no evidence about runtime values. Each body consists of leading initialized scalar constants, zero or more `if (test) return value;` decisions, then a final return. Values can use earlier bindings, strings with paired surrogates, unsigned decimal u32 literals, null, booleans, ternaries, `!`, `&&`, `||`, `??` and strict equality or inequality with a literal on the right. Free variables, arbitrary property access, calls and coercive equality are rejected.

`typeof x === "string"` and its strict negation are boolean tests. The exact conjunction `typeof x === "string" && x.length > 0` is one nonempty-string test on the same binding. Only primitive strings reach the length read. Their own length is the UTF-16 code unit count and is zero exactly for the empty string. This rule does not permit reading a getter on an object or a boxed string.

The JSON IR reuses the scalar part of the [JSX model](jsx.md). The two declarations carry byte ranges, ordered locals and a single return leaf. A `prop` references an argument by name. `string_test` carries the operand and a nonempty flag. State and event lists are empty. All supported branches are pure, so SMT conditionals merge them without losing effects.

The abstraction preserves every observable distinction for this grammar.

- Null, undefined, false, true, NaN, positive zero, negative zero and the empty string have separate codes. Strict equality to zero matches both signs. Return equality distinguishes them.
- Each distinct named nonempty string and positive numeric literal gets a separate code. With n referenced parameters, n fresh nonempty strings suffice for all unnamed strings, including those with lone surrogates.
- There are also n fresh truthy non-string codes and n falsy non-nullish non-string codes. These include room for all distinct argument identities, including objects, functions, symbols, BigInts and legacy browser objects with IsHTMLDDA. Aliases may share a code.
- For any one call, map the other distinct inputs in each class injectively to fresh codes. The language can only select existing values, produce named constants or return booleans. Each allowed test preserves this map. Induction over locals and expressions gives the same selected code as concrete evaluation. Thus a concrete SameValue difference implies a satisfying assignment. See ECMA-262 [ToBoolean](https://tc39.es/ecma262/#sec-toboolean), [SameValue](https://tc39.es/ecma262/#sec-samevalue), [strict equality](https://tc39.es/ecma262/#sec-isstrictlyequal) and [String exotic objects](https://tc39.es/ecma262/#sec-string-exotic-objects).

Z3 checks existence of distinct results. UNSAT is solver evidence. SAT must reproduce a difference under Node on the validated IR. Replay uses fresh negative integers for unnamed truthy non-strings and 0n for additional falsy codes. A model relying on multiple distinct additional falsy values may collapse in replay and produce an inconclusive result. No candidate source executes. The trusted CI oracle separately runs fixed reference functions directly in Node.

## Evidence and limits

The [parity.changes.v1 schema](../../parity-cli/changes.schema.json) describes the report. `coverage` counts union file keys. Each changed file includes paths, hashes and either a diagnostic or ordered obligations. The selector-only semantic model is `selector-js-v1`. Reports containing JSX obligations use `selector-jsx-v1`. For `function` obligations, witness inputs follow parameter order. For JSX sites, `name` names the enclosing function and `parameters` lists the referenced lexical bindings in sorted order. Interpret `inputs` as those bindings at the expression, without assuming a corresponding component call or reachable UI state. Condition witnesses report the two boolean decisions. Node tries boolean inputs and retains them only when they also reproduce a difference. Number payloads use big-endian binary64 hex. BigInts use decimal strings.

- Exit 0 requires a nonempty set of changes with every obligation `SOLVER_VERIFIED`.
- Exit 1 means at least one replayed universal replacement failure with no unresolved file.
- Exit 2 covers unsupported, inconclusive and timeout results, including empty diffs. A blocked report may still include useful nested counterexamples.

Trust includes Git, stable filesystem reads and SHA-256, Oxc parsing and spans, lowering, the abstraction argument, Z3, and Node for replay. There is no Lean certificate for this model. Run independently from a trusted verifier and baseline. JSON schema validation cannot authenticate evidence. Recompute it against the intended snapshots.

Assume valid strict modules after type erasure, equivalent surrounding builds, identical dependencies, loaders, external inputs and environment, and no source-sensitive behavior. Reflection such as Function.prototype.toString, stack locations, reading the source or bundle, compile-time instrumentation, resource exhaustion, timing, GC observations and NaN payload inspection can distinguish substitutions. Exclude these observations. Run the actual build and typecheck separately. This check does not validate a Next.js build, effects in changed code, DOM behavior, or whether a changed helper is reachable.

The gate caps changed modules at 64 KiB and 4096 syntax units each, 128 named functions per module, 256 scalar nodes per body, depth 32, and 256 replacements per run. Scheduling stops after 120 seconds with separate process and solver limits. It hashes all files but only parses changed modules. No prior solver result is reused.
