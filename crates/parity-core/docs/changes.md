# Verifying all edits in a fixed application

```sh
cargo build --locked --release -p parity-cli
target/release/parity changes --against main --root apps/web
target/release/parity changes before-dir after-dir --format json
python3 crates/parity-cli/applications/check-web.py --change-rewrite
python3 crates/parity-cli/applications/check-web.py --change-regression
python3 crates/parity-cli/applications/check-web.py --jsx-change
python3 crates/parity-cli/applications/check-web.py --jsx-change-regression
python3 crates/parity-cli/applications/check-web.py --jsx-nested
python3 crates/parity-cli/applications/check-web.py --jsx-nested-regression
python3 crates/parity-cli/applications/check-web.py --jsx-effects
python3 crates/parity-cli/applications/check-web.py --jsx-effects-regression
python3 crates/parity-cli/applications/check-web.py --jsx-imports
python3 crates/parity-cli/applications/check-web.py --jsx-imports-regression
python3 crates/parity-cli/applications/check-web.py --jsx-order
python3 crates/parity-cli/applications/check-web.py --jsx-order-regression
python3 crates/parity-cli/applications/check-web.py --jsx-paths
python3 crates/parity-cli/applications/check-web.py --jsx-paths-regression
python3 crates/parity-cli/applications/check-web.py --jsx-thresholds
python3 crates/parity-cli/applications/check-web.py --jsx-thresholds-regression
python3 crates/parity-cli/applications/check-web.py --jsx-guards
target/release/parity verify-proof crates/parity-core/proofs/JsxPaths.lean
target/release/parity verify-proof crates/parity-core/proofs/JsxOrder.lean
target/release/parity verify-proof crates/parity-core/proofs/JsxGuard.lean
target/release/parity verify-proof crates/parity-core/proofs/StrictSwap.lean
```

Use this gate when an application has opaque libraries, React components or module effects and the proposed patch replaces pure decision logic or preserves an operation while changing how its result selects a JSX branch. The claim is **universal substitutability of every changed body in a fixed context**. There is no domain or function-name flag. [Project mode](projects.md) answers a different question about modeled modules, exports and routes. A successful patch check leaves that coverage unchanged.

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

Oxc separately parses each changed JS, MJS, TS, MTS, JSX or TSX module. For whole-body comparisons Parity pairs top-level named function declarations in source order including private, exported and named default declarations. It checks every byte before, between and after paired brace-delimited bodies, including function signatures. Equal bodies can be opaque. Each changed body must lower completely on both sides or contain only the branch or JSX edits described below. Except for independently matched site rules, changing code outside the paired declarations, replacing a handler, inserting a directive or adding a comment within a selector fails closed.

For whole-body selector edits the argument for composition is by substitution. The same declaration is installed, retaining its binding, parameter list, name, length and construction behavior. Each changed body terminates without invoking external code, observing mutable state, writing to it or allocating observable objects. Under the assumptions below, replacing any invocation leaves the surrounding computation in the same state with the same result. Applying that step at each call preserves finite prefixes of execution even when unchanged code is effectful. This argument relies on unchanged evaluation contexts and the semantic model. Parity does not execute, typecheck or prove the opaque context.

## Async return and throw

`parity changes before after` and `parity emission --runtime before after` discover changed named async function declarations automatically. For example, these bodies qualify under the same signature.

```ts
export async function choose(x: unknown, fallback: unknown) {
  return await (x || fallback);
}
```

```ts
export async function choose(x: unknown, fallback: unknown) {
  return await (x ? x : fallback);
}
```

Deleting `await` changes the observable ordering even with two primitive arguments. Attach a fulfillment and rejection observer with `.then` immediately after calling the function. Queue a Promise reaction after registering the observer and let it queue the next checkpoint. With primitive operands the observer runs after exactly one checkpoint in the original and before the first checkpoint after deletion. The counterexample records the arguments, settlement, encoded value and checkpoint count. This is a function substitution witness. An application need never make that call or attach that observer.

### Translation and soundness

- [Evaluation](https://tc39.es/ecma262/#sec-async-function-definitions-runtime-semantics-evaluation) obtains the operand with [GetValue](https://tc39.es/ecma262/#sec-getvalue). The [lowering](../src/frontend/jsx/changes/completion.rs) accepts the pure selector grammar with plain parameters and optional leading scalar constants, followed by a return or throw with zero through eight enclosing awaits. Empty bodies and bare returns yield undefined. Pure early returns without awaits also qualify. No generators, destructuring, suspension in a branch or initializer, cleanup handlers, or general calls. Other independent site rules may still cover a narrower replacement. Async helpers cannot be inlined as synchronous predicates.
- [Await](https://tc39.es/ecma262/#await) uses [PromiseResolve](https://tc39.es/ecma262/#sec-promise-resolve) and [PerformPromiseThen](https://tc39.es/ecma262/#sec-performpromisethen). A failed constructor lookup can produce an abrupt completion immediately. A rejected promise resumes the function by throwing. Both skip remaining awaits. The [Rust interpreter](../src/async_exit.rs) accepts a transition with mutable state for each wait. A normal reply supplies the next operand, an abrupt reply requests rejection and a suspended reply leaves the computation pending at the observation boundary.
- [AsyncBlockStart](https://tc39.es/ecma262/#sec-asyncblockstart) dispatches the completion to the fresh promise capability. Resolution can itself run code or enqueue jobs under [CreateResolvingFunctions](https://tc39.es/ecma262/#sec-createresolvingfunctions). In particular, resolving with a thenable can read its getter synchronously and invoke a callable later. Rejection passes the reason directly. The equivalence rule preserves the request and argument identity, including objects and native promises. It assumes corresponding state, environments, host choices and fresh allocations. It does not require a pure getter or a terminating thenable.
- In `selector-async-v1`, each `async_function` obligation stores the two exit records in `ir.async_exits`. Z3 looks for unequal operands under the universal SameValue abstraction, different completion kinds or different await counts. UNSAT gives `SOLVER_VERIFIED`. Equal operands and exits imply the same sequence of requests under the shared transition. On SAT, only a confirmed primitive difference on the restricted Node interpreter earns `NOT_EQUIVALENT`. Checkpoints use standard intrinsics and FIFO jobs. The primitive forecast does not apply to objects. The fixture receives IR only.
- Run `target/release/parity verify-proof crates/parity-core/proofs/AsyncExit.lean`. The [theorem](../proofs/AsyncExit.lean) relates recursive operand evaluation to iterative resumption by induction for arbitrary depths, transitions and states. State may include all effects to date. The second theorem evaluates a primitive transition that advances one reaction step. The command checks the exact artifact and both axiom audits. Source pairing, scalar abstraction, SMT, correspondence of the transition to ECMAScript, and host scheduling remain trusted. A comparison reports the theorem digest without invoking Lean.

The [pinned clause index](../conformance/specification-index.json) records the normative sources. The [conformance suite](../../parity-cli/applications/async_completion_cases.py) directly checks TypeScript emission on Node and Bun, including overwritten public methods, constructor and then getters, throwing thenables and multiple settlement attempts. It covers the concerns of Test262 [interleaving](https://github.com/tc39/test262/blob/a0d14da652463c0e3f2c8503d0f164a39ba6787d/test/language/expressions/await/async-await-interleaved.js) and [public then lookup](https://github.com/tc39/test262/blob/a0d14da652463c0e3f2c8503d0f164a39ba6787d/test/language/expressions/await/await-monkey-patched-promise.js) with independently written cases.

## Promise reactions in async returns

The `selector-promise-v1` extension compares ordered method calls on a pure operand within a named async function. It works in both `changes` and `emission --runtime`. No domain or function name is needed.

```js
export async function choose(p, q, ok, fail) {
  return await (p || q).then(ok).catch(fail);
}
```

Replacing `p || q` by `p ? p : q` is solver-verifiable here. This holds even if `then` is an accessor, the method invokes its arguments synchronously, or the receiver is null. The same operations see the same receiver and arguments. Changing `p.then(ok)` to `ok(await p)` requires a separate analysis.

### Ordered operations

The [frontend](../src/frontend/jsx/changes/completion.rs) records a receiver selector, up to eight direct `.then()`, `.then(ok)`, `.then(ok, fail)` or `.catch(fail)` calls, an optional `callback(await value)` and any remaining awaits before return. Eight awaits total are permitted. Callback arguments must be plain parameter references. The [IR](../src/promise.rs) encodes their zero-based slots in evaluation order. Optional chains, spreads, computed keys, inline closures, arbitrary statements, method results under throw and changed surrounding declarations remain outside this rule.

- [EvaluateCall](https://tc39.es/ecma262/#sec-evaluatecall) retains the receiver, lookup, argument count, values and call order. Parameter reads here are effect-free. Strict simple parameters cannot be rebound by code in this grammar. In particular, reading the callee of `ok(await p)` before evaluating the argument yields the same stored parameter. Corresponding handler and receiver values preserve aliasing.
- Matching plans require a universal SameValue check on the pure operand. Equal plans and equal operands pass through the same arbitrary transitions, including getter effects, state, abrupt completion, divergence and pending reactions. No native Promise assumption applies to this positive check. SAT on the operand alone is inconclusive because a continuation may mask a difference.
- Different plans bypass the operand solver and its query cache. A counterexample requires a common direct input parameter distinct from every handler, different predictions and exact agreement with a [restricted Node worker](../../parity-cli/src/app/changes/promise.js.fixture). The worker receives structured data only. Without a witness the result stays inconclusive. Successful substitutions under this rule remain `SOLVER_VERIFIED`. Changes to callback bodies or imported producers are separate obligations.

### Counterexample semantics

The engine tries an already fulfilled native promise with 1, a fulfilled native promise with a throwing own `then` getter, and a rejected native promise with 2. A handler in slot i logs its slot, argument and checkpoint count and either adds i + 1 or throws −10 − i. The getter increments a counter and throws −1. The observer attaches immediately after the async call and then starts a chain of FIFO microtask checkpoints. A terminal observation includes the exact callback log, getter count, fulfillment or rejection value and checkpoint count.

1. [Promise.prototype.then](https://tc39.es/ecma262/#sec-promise.prototype.then) uses the receiver's public method and [SpeciesConstructor](https://tc39.es/ecma262/#sec-speciesconstructor) under standard dispatch. [Promise.prototype.catch](https://tc39.es/ecma262/#sec-promise.prototype.catch) uses [Invoke](https://tc39.es/ecma262/#sec-invoke) on `then`. Conversely [Await](https://tc39.es/ecma262/#await) can reuse the same-realm promise without reading its public `then`.
2. [PerformPromiseThen](https://tc39.es/ecma262/#sec-performpromisethen) schedules a job for a settled promise or records a reaction for later settlement. With these primitive handler outcomes, each link advances one generation. Missing handlers propagate the original outcome and a thrown handler rejects the next promise under [NewPromiseReactionJob](https://tc39.es/ecma262/#sec-newpromisereactionjob).
3. Awaiting the final chain adds one generation before resumption. Rejection skips later awaits. Directly returning the promise instead reads `then` and enqueues a [thenable job](https://tc39.es/ecma262/#sec-newpromiseresolvethenablejob). With n links and standard dispatch the outer promise settles after max(1, n) + 1 generations. The observer's checkpoint count is the settlement generation. In particular `return p.then(ok)` and `return ok(await p)` can both fulfill with 3 while the first observer sees two checkpoints and the second sees one.

Run `target/release/parity verify-proof crates/parity-core/proofs/Reaction.lean` to check the [abstract theorems](../proofs/Reaction.lean) for continuation flattening and the adoption forecast. They quantify over arbitrary lengths. The forecast assumes one generation per reaction and a one-generation adoption job. The Lean audit covers both results without axioms. Trust remains in the language correspondence, parser, parameter mapping, lowering, SMT and concrete replay. Neither the theorem nor the replay establishes caller reachability. The [cross-engine test](../../parity-cli/tests/reactions.rs) checks 918 native schedules per engine and [TypeScript controls](../../parity-cli/applications/reaction_cases.py) independently replay the emitted sources in both directions.

## Changes to async exports

Run `target/release/parity emission --runtime --routes --against BASE --candidate HEAD --root apps/web` for TypeScript. Direct `changes` analysis of this rule accepts JavaScript `.js` and `.mjs` files. For example, removing `async` from `export async function load(x) { return x.api.read() }` changes the public API in two observable ways.

- The ordinary export can serve as the third argument of `Reflect.construct(Object, [], load)`. The async export produces a TypeError there. This checks construction without invoking the body. ECMA-262 calls MakeConstructor for [ordinary declarations](https://tc39.es/ecma262/#sec-runtime-semantics-instantiateordinaryfunctiondeclaration). [Async declaration instantiation](https://tc39.es/ecma262/#sec-runtime-semantics-instantiateasyncfunctiondeclaration) omits that step. [Reflect.construct](https://tc39.es/ecma262/#sec-reflect.construct) checks IsConstructor on its newTarget.
- Calling `load(null)` throws synchronously in the ordinary version. In the async version [AsyncBlockStart](https://tc39.es/ecma262/#sec-asyncblockstart) rejects the returned promise. The first static read throws before evaluating arguments to the method. Wrapping the call in `await` can hide this distinction from a particular consumer.

The [matcher](../src/frontend/async_export.rs) parses both strict modules with Oxc. It requires the same bytes except for one literal `async ` at the start of a direct named exported function declaration. It checks declaration boundaries, rejects generators and accepts up to 16 simple parameters. Only function declarations and directives may appear at module level. Imports, aliases, reassignments and executable initialization block this rule. Observe the fresh export immediately after isolated static module initialization with standard intrinsics.

A call observation requires one return statement whose expression begins with a non-optional static member chain, optionally invoked. Both sides must resolve the first receiver to the same parameter index or the same free identifier. The witness supplies null for each argument. For a free identifier it additionally supplies a null global lexical binding in a host permitting that binding. For instance, a null `crypto` binding models an alternate environment. This is separate from malformed input in a browser with Web Crypto. Without a validated first read, the witness covers constructibility alone.

Look in `selector_evidence.changes[].obligations[]` for `async_export` under `selector-exports-v1` (omit the first path segment for `changes`). The record gives both UTF-8 declaration byte ranges, the zero-based async side, optional `null_read`, observation pair, Node version and replay program digest. The [fixed Node program](../../parity-cli/src/app/changes/async-export.js.fixture) runs once per comparison using the existing restricted process limits. It checks representative function declarations and a null read. Parity trusts the Oxc lowering and the correspondence to these representatives. It never executes candidate bodies. A mismatch or unavailable replay blocks classification. This counterexample rule cannot verify any file as equivalent. There is no SMT or Lean claim. A failure of universal export substitution leaves UI reachability and effects at actual callers open.

## Destructured parameters and JSX alternatives

`selector-bindings-v1` adds two independent rules to `changes` and its use on emitted modules. Neither needs the function name, a caller contract or an inferred TypeScript domain.

### One object parameter

```ts
export function pick({ value: x, fallback }) {
  return x ? x : fallback;
}
```

Changing this return to `x || fallback` preserves the result for every JavaScript argument list. The signature must be byte-identical. [Binding initialization](https://tc39.es/ecma262/#sec-destructuring-binding-patterns-runtime-semantics-bindinginitialization) runs first. Missing, undefined and null arguments throw on both sides. Reads can invoke proxies and getters, throw or diverge. The binding prefix is the same. Once it completes, Parity proves the pure body replacement for **arbitrary** resulting local values, including aliases. It never moves, omits or repeats a read.

An `object_function` has one flat pattern with one to eight distinct static identifier or string keys and unique stable identifier bindings. Defaults, rest, computed names, nested patterns and `__proto__` are outside this rule. Imported predicate inlining still requires a simple parameter. `object_input` maps keys to local names in read order. `parameters` lists these locals. A failing `x ?? fallback` substitution can use `{value: false, fallback: undefined}`. The witness has one `data_record` argument. Create a null-prototype object and install the tagged `fields` as own data properties. The CLI replays the bound values in Node on validated IR. The application suite additionally checks this construction on trusted TypeScript output with Node and Bun.

### Strict comparison with exchanged arms

```tsx
{
  detail !== undefined ? <span>{detail}</span> : null;
}
{
  detail === undefined ? null : <span>{detail}</span>;
}
```

A `strict_branch_swap` covers one edit per module in a direct JSX expression container or array element, including emitted `children` arrays. The first differing byte must be the strict operator. The rule requires the same parent kind and span, matching expression and operand ranges, matching operand and moved-arm bytes and syntax, a literal `null` changing sides and an unchanged suffix. The other arm must be parenthesized or JSX. Only ASCII whitespace can surround the operator and conditional separators. Reported offsets are half-open UTF-8 byte ranges. `arm_sha256` binds the moved expression.

ECMA-262 [equality evaluation](https://tc39.es/ecma262/#sec-equality-operators-runtime-semantics-evaluation) evaluates the same left then right operand, with GetValue, before complementing [IsStrictlyEqual](https://tc39.es/ecma262/#sec-isstrictlyequal) for `!==`. In particular `NaN` differs from itself and zero signs compare equal. [Conditional evaluation](https://tc39.es/ecma262/#sec-conditional-operator) executes only the selected arm. The IR compares the decision to select the moved arm for arbitrary normal `$left` and `$right` completions. This covers effectful operands by preserving evaluation order and context. It makes no claim that the moved expression returns a non-null value or that React commits a render.

The [Lean theorem](../proofs/StrictSwap.lean) takes arbitrary left evaluation, right continuation, pure Boolean test and arm continuations. It checks preservation of the result, state, trace, abrupt completion and divergence under test complementation and arm exchange. `verify-proof` requires the pinned artifact and an empty axiom audit. The application result remains `SOLVER_VERIFIED`. Oxc matching, ECMAScript correspondence, TypeScript lowering where used, the finite abstraction and Z3 remain trusted. Source text, positions and source-sensitive transforms are excluded.

## Imported predicates in ordinary branches

`selector-branches-v1` extends the [local predicate rule](#linking-a-local-predicate-in-a-jsx-test) to a decision in a named function. For example, given the pure `hasText` implementation in `apps/web/lib/values.ts`, compare

```text
return hasText(forwardedAddress) ? normalizeClientAddress(forwardedAddress) : "unknown";
```

with

```text
return typeof forwardedAddress === "string" && forwardedAddress !== "" ? normalizeClientAddress(forwardedAddress) : "unknown";
```

Keep whitespace outside the test identical when using `changes`. The [emission check](emission.md) compares the compiler's output and accounts for any changes to emitted imports.

After any leading variable declarations, the first statement must be an [if statement](https://tc39.es/ecma262/#sec-if-statement) or a direct return of a [conditional expression](https://tc39.es/ecma262/#sec-conditional-operator). At least one side must link a supported unary helper with an identifier argument. All reads resolve to initialized parameters or preceding initialized `const` and `let` bindings, apart from the linked import and global `undefined`. Generators, function directives, comments inside the test, unknown calls, getter arguments and changes to the surrounding bytes fail this rule. Both arms can contain opaque operations.

The `branch_condition` obligation compares ToBoolean on both tests for every combination of current values. The tests terminate synchronously without side effects. Under the same history they select the same unchanged continuation if the SMT query is unsatisfiable. An earlier `await` can supply an arbitrary result or reject before the decision. Parity makes no claim about the scheduling of tasks or the values produced by external code.

A replayed disagreement gives `INCONCLUSIVE` with `branch_difference`. Its `inputs` follow `parameters` in order and denote site bindings, which can include local variables. For example, accepting the empty string can change the branch even if every reachable call supplies a nonempty string. The CLI replays the decision IR alone. It does not call the application, infer reachability or conclude that the enclosing return value changed.

## JSX expressions inside opaque components

For JSX and TSX the gate can pair nested and top-level JSX expression containers inside a named declaration. Oxc visits the function body and identifies non-overlapping source ranges. Parity compares every intervening byte, including the surrounding component, event handlers, tag names, attribute names, imports and rendered branches. It skips unchanged expressions. There are two ways to check scalar substitutions, plus the preserved evaluation rules below.

| Obligation kind | What may change                                                           | What must match                                                |
| --------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `jsx_condition` | The test of a direct ternary inside a JSX expression container            | ToBoolean result for every binding valuation                   |
| `jsx_value`     | A supported scalar expression inside a container without a direct ternary | SameValue, including the exact selected object and signed zero |

For example, the episode playback icon uses `{isCurrent && isPlaying ? (...) : (...) }`. Swapping the operands of that condition preserves its truth value for any two JavaScript values. With the same operands in a prop such as `active={isCurrent && isPlaying}`, swapping them can change the returned operand. Returning the same truth value would be insufficient there.

Except for the standard global `undefined`, each scalar identifier must resolve by Oxc symbol and binding span to one of the following.

- A parameter of an enclosing function or arrow whose body contains the expression, including bindings introduced by rest, defaults and destructuring. Its body can only run after parameter initialization.
- A binding from an enclosing function’s directly preceding body-level `const` or `let` statement with an initializer. All declarators in that statement must precede the statement containing the JSX. This includes destructuring such as `const [active] = useState(false)`. Reaching the next statement implies completion of the whole declaration. Parity excludes reads of enclosing body locals from inside directly hoisted function declarations because those functions can run earlier. For example, `const v = render(); const x = 1; function render() { return <b>{x}</b> }` can throw before initializing `x`.

Initializers and any getters, hooks or calls they execute stay fixed. At each expression, Parity quantifies independently over the **current** values, including after assignments. No relation between two values is inferred from the initializer. Earlier bindings can have changed, and not every witness is reachable. Same-name shadowing, ambient declarations, imported bindings, reads during initialization and unmodeled block scope cannot justify a scalar substitution. See ECMA-262 [block evaluation](https://tc39.es/ecma262/#sec-block) and [lexical declarations](https://tc39.es/ecma262/#sec-let-and-const-declarations).

A supported scalar cannot run user code, suspend, mutate, throw or reenter a getter between reads. Equal decisions select the same branch in the same state. For a value, the identical value reaches its unchanged consumer. Parity indexes containers in source order. For a direct ternary it considers only the test, otherwise the entire expression. When this range contains another JSX container, only the inner sites are eligible. The remaining ranges are disjoint. Every gap and the trailing bytes must match, including surrounding callbacks, property access, branches and attributes. An outer test and edits nested in its branches can therefore be compared independently.

For example, the app switcher uses the following pattern.

```tsx
{
  tools.map(function renderTool(entry) {
    const href = getToolHref(entry);
    return <Link aria-current={href === currentHref ? "page" : undefined} />;
  });
}
```

The comparison can become `currentHref === href`. The current callback’s initialized `href` and the enclosing function’s parameter `currentHref` are arbitrary values. Reading either binding is pure. Parity checks the decision at every invocation, leaving the call to `getToolHref` and the behavior of `map` fixed. It cannot use this reasoning to swap a pair of property reads. Each body has its own initialization check, including the exclusion for hoisted functions. A site in a parameter default cannot rely on that function’s body bindings. Oxc must resolve each reference to the exact eligible declaration.

The `--jsx-nested` workload edits two selectors, podcast playback and rank, the current link and two preferred-action checks in the alert dialog. The regression variant reverses the current-link decision. These are temporary patches to the tracked application.

### Comparing decisions after the same operation

A `jsx_effect_condition` obligation compares two direct JSX ternary tests inside a paired function. For example, an image optimizer can change `item.status === "done"` to `"done" === item.status`. A podcast player can replace the test `player.isPlaying` with `player.isPlaying ?? false`. In both cases there is exactly one read, even if it invokes a proxy. A call such as `hasText(message)` can also become `hasText(message) && true` in a test. The value produced by that last expression may differ when used directly as a prop, so the rule applies only to branch selection.

Parity looks for one shared expression that must always execute. It follows parentheses and logical NOT, either operand of strict equality or inequality, the left operand of a logical expression, or the test of a conditional expression. This follows the evaluation rules for [equality](https://tc39.es/ecma262/#sec-equality-operators), [short-circuiting](https://tc39.es/ecma262/#sec-binary-logical-operators) and [conditionals](https://tc39.es/ecma262/#sec-conditional-operator). A property access, call or optional chain ends the search. Everything inside that expression is opaque, including argument evaluation and method binding. Both its source bytes and its Oxc tree must match. Other expressions in the test must lower completely as closed pure scalars. Reading even a previously initialized local outside the operation could observe a mutation made by a getter and is excluded.

The shared operation runs once in the same state. If it throws, suspends or diverges, both versions share that behavior. On normal completion the remaining calculation is total and effect-free. Parity substitutes a single symbolic `$completion` input for the operation and asks Z3 whether the two decisions differ for any result. The slot must be consumed exactly once. The proof for this rule trusts source pairing, ECMAScript evaluation order and the scalar encoding. It is independent of any particular implementation of the operation. Changing `obj.ready` into `enabled && obj.ready`, changing the property, repeating a call or replacing a method call with an unbound call fails closed.

The report includes `preserved_operation` with the exact operand digest and both byte ranges. A satisfying model alone need not exhibit a possible result of the operation.

- For a chain of static properties rooted in an initialized site binding, the report records the binding and path in `receiver`. The path admits optional access and a final zero-argument call. The Node replay constructs a fresh null-prototype object at each step with a getter for the specified property. Optional accesses take the non-null path. For a call the final value is a function returning the proposed completion. Parity checks the getter and invocation counts and replays both decisions. A direct call on a binding needs no path. The limit is 16 properties of up to 256 UTF-8 bytes each. The witness describes a possible value of the binding at the site. It makes no claim about whether an initializer or caller actually supplies it.
- Otherwise `receiver` is null. For instance, an imported predicate may always return false. If the continuations disagree only for certain results, Parity records a `continuation_difference` and reports `INCONCLUSIVE` with no source counterexample. The same restriction applies when the operation may never complete normally.

The `--jsx-effects` workload extends the nested patch with the image optimizer, podcast playback sheet and MTA location controls. The regression changes two optimizer decisions from completed to queued status.

### Linking a local predicate in a JSX test

Consider a loading indicator that uses `aria-busy={hasText(message) ? undefined : true}`. The helper tests `typeof value === "string" && value.length > 0`. Replacing the call with `typeof message === "string" && message !== ""` preserves the decision for every current value of the binding. Dropping the second conjunct changes the decision for the empty string. The two `--jsx-imports` workloads apply these edits to the podcast placeholder alongside the effect workload. They also exercise a simultaneous change to the helper definition and a separate MTA call site.

For a direct, unconditionally evaluated call in a ternary test, Parity can follow one named value import, including a local alias. It checks the callee's Oxc binding against the actual import specifier and resolves the module separately in each snapshot. The rule assumes standard [module bindings](https://tc39.es/ecma262/#sec-module-environment-records) and the recorded case-sensitive resolution after type erasure. Confirm that the build uses those providers. Resolver overrides, mocks, module replacement and transforms that change linkage are outside this guarantee.

- Only relative paths inside the snapshot qualify. Runtime `.js` and `.mjs` keys may correspond to TypeScript sources. Explicit `.ts` and `.mts` paths must match exactly. Extensionless imports require a direct file without competing runtime, JSON or package entries. Index lookup, re-exports, dynamic imports and external dependencies cannot supply a linked definition.
- Providers contain only function declarations, erased interfaces or type aliases and empty statements. Module directives and references to `eval` exclude a provider. The selected function must have a unique direct export, no references in the provider that could rebind it, one plain parameter and a supported pure selector body. The verifier conservatively excludes read references too. Each snapshot caches up to 128 provider analyses for this run. Each linked body is limited to 2,048 UTF-8 bytes, 64 lowering steps and eight local constants.
- Following [argument evaluation](https://tc39.es/ecma262/#sec-argumentlistevaluation), the first IR local holds the argument value. The remaining locals hold the helper's constants and result. A binding argument uses the current site value. A member or optional-chain argument must match the shared operation rule above. Only its single completion feeds the helper, even if the parameter is read repeatedly. Expanding a getter into multiple evaluations fails the rule.
- If linkage fails, the whole call can still qualify as an opaque shared operation. Such a check does not depend on the call returning a boolean. A difference for a hypothetical return value alone is inconclusive.

The `linked_helpers` pair records the original and candidate links, with null on an unlinked side. It includes the specifier, export name, provider path and SHA-256, the provider body range and the call and argument ranges in the caller. All ranges are half-open UTF-8 byte offsets. A changed provider must separately pass its own file obligations. Reuse of a solver answer requires the identical lowered query in this run. The provider digest binds evidence to the source even if two different bodies yield the same query.

### Comparing a dynamic value to a Number literal

A `jsx_order_condition` compares direct JSX ternary decisions such as `completed.length > 1` and `1 < completed.length`. Both tests must evaluate the same operand once, then compare against an unsigned decimal integer literal in the u32 range with `<`, `<=`, `>` or `>=`. The two thresholds may differ. An identifier, member, call or optional chain can supply the operand. The preserved operation rules apply to its syntax, evaluation position and the closed continuation. In particular, removing conversion, skipping a read, or comparing two dynamic operands is outside this rule.

[ECMA-262 relational operators](https://tc39.es/ecma262/#sec-relational-operators) evaluate their operands in source order. Moving a literal across the dynamic operand introduces no effects. [IsLessThan](https://tc39.es/ecma262/#sec-islessthan) converts that value to a primitive with a number hint exactly once. Code in a getter, proxy or conversion method can mutate state, throw or diverge. Both versions share the same evaluation and conversion in the same state. A Symbol produces the same TypeError. This reasoning would fail for a general swap of dynamic operands.

Because the other operand is a Number, the two-string and BigInt/string special cases cannot apply. On normal completion, ToNumeric yields a Number or BigInt. For the two Number thresholds, the relevant information is precisely the resulting order relative to each threshold. Mixed BigInt/Number comparison uses mathematical order without rounding the BigInt to binary64. Both signs of zero compare equal, infinities fall outside the thresholds and NaN is unordered. All four operators return false for unordered inputs. Thus `!(v <= 0)` and `v > 0` differ on NaN. A property named length may return a fraction. For example, `v > 0` and `v >= 1` differ on 0.5.

The two entries of `ir.numeric_order` record the operator, threshold and literal position. Z3 uses a single integer rank. Rank 0 denotes unordered, 1 below both thresholds, 2 the lower threshold, 3 between, 4 the higher threshold and 5 above both. For identical thresholds the only ranks are 0 through 3, with 3 above the sole threshold. The continuation's `$completion` is bound to the boolean decision calculated from that rank. Only this boolean can be observed after the conversion. Queries with identical rank formulas may reuse a verified answer in the same run.

Every rank has a binary64 representative. The integer endpoints, the midpoint between distinct endpoints and half steps outside them are exact in this range. For a difference, Node replays the original operators on the representative and tries the thresholds themselves for a simpler witness. The reported input is the operand value **before** conversion. For an initialized identifier the receiver path is empty with no invocation. For other receivers the normal synthetic read or call rules apply. An opaque operand with no reconstructed receiver can yield an inconclusive difference only. This check does not prove that a specific array, object or caller reaches the witness.

The [Lean theorem](../proofs/JsxOrder.lean) checks the guarded rank formula against abstract relational decisions at every position for both threshold choices, every operator and both operand directions. For a single threshold use the lower bound and the first four positions. The separate proof check requires the pinned script and an empty axiom audit. It does not cover Oxc, evaluation order, the concrete conversion argument, the Rust emitter or Z3. The changes command reports solver evidence.

The `--jsx-order` workload adds comparisons from the image optimizer, transit route icon and podcast home screen to the imported predicate patch. The regression makes the bulk download button appear with just one completed image.

### Same-module comparison limits

A `jsx_module_order_condition` retains a read of an immutable top-level binding. For example, a file list can replace `files.length > rowLimit` with `(files.length > rowLimit) === true` when the module declares `const rowLimit = 500`. The binding must be a direct, possibly exported, simple `const` with an exact unsigned decimal Number literal in the u32 range. Parity resolves the identifier with Oxc on both sides, checks the root binding and declaration span, and excludes redeclarations, ambient declarations, imports and shadowed names. It records the name and UTF-8 byte ranges for the binding identifier, initializer and use in each `ir.numeric_order[].module_read`. Module declarations remain in the fixed source context.

[Module GetBindingValue](https://tc39.es/ecma262/#sec-module-environment-records-getbindingvalue-n-s) can throw before initialization. A cyclic import can call an exported function before the module evaluates even its first statement. Parity therefore requires both comparisons to read the same binding in the same operand position, even for a constant textually above the function. It rejects inlining and swapping the read past a getter. The fixed CI fixture exercises a real ESM cycle in Node with TypeScript-emitted JSX.

By [ECMA-262 evaluation order](https://tc39.es/ecma262/#sec-relational-operators-runtime-semantics-evaluation), the left operand is evaluated and its value obtained before the right, and both precede conversion. If the dynamic operand runs first, its effects, abrupt completion or divergence are shared. If the binding is uninitialized at the read, both sides throw at that same point. Otherwise it produces the recorded primitive Number. Only this last case reaches the rank comparison and witness replay described above. A witness assumes an initialized binding at the site. The [Lean rank proof](../proofs/JsxOrder.lean) covers the comparison abstraction. Module initialization, name resolution and evaluation order remain outside that proof.

The `--jsx-thresholds` workload adds eleven checks in calculators, data and file tools, developer references, image processing, PDFs and text tools to the short-circuit patch. The regression changes the batch renamer’s notice from `>` to `>=` at exactly 500 files.

### Short-circuit decisions and effects

A direct JSX ternary test can change from `enabled && item.ready` to `(enabled ? item.ready : false)`. The parentheses group the new test. Either expression reads `item.ready` precisely when `enabled` is truthy. Returning the same decision alone is insufficient. Both `enabled && item.ready && false` and `(enabled || item.ready) && false` select the false branch on normal completion, but they run a getter under opposite conditions.

When both scalar lowerings fail, `jsx_path_condition` handles parentheses, boolean literals, `!`, [logical AND and OR](https://tc39.es/ecma262/#sec-binary-logical-operators) and [conditional expressions](https://tc39.es/ecma262/#sec-conditional-operator). At least one side must contain a logical operator in this grammar. Every other expression is one opaque operand. Parity requires 2–8 occurrences in the same syntactic order, identical source bytes and Oxc trees at corresponding positions, matching replay descriptors and no internal comments. Each side allows 48 nodes and depth 12. The rule is restricted to boolean contexts because `&&` and `||` can return their operands unchanged.

The IR records both byte ranges and SHA-256 per occurrence in `path_atoms`. A numeric `prop` indexes that array. Even two reads of the same getter have independent symbolic truth values. Z3 searches for a difference in either the decision or any occurrence's visit condition. An AND visits its right operand when its parent is active and its left decision is true. OR uses the opposite decision. A ternary visits exactly its selected arm when active. Each visit depends only on earlier results. All visits follow increasing occurrence order.

If no difference is possible, the two executions start at the same operand and stay in step. Complete any missing truth values arbitrarily. Equal guards force equal visits, and each visit performs the identical evaluation in the same state after the same effects. A shared throw, suspension or divergence therefore stops or suspends both sides together. Otherwise record its actual truth value and continue. After the final visit both decisions agree. This argument does not assume that a getter is pure, repeatable or total.

[JsxPaths.lean](../proofs/JsxPaths.lean) proves the abstract step for arbitrary ordered indices, pointwise equal visit and decision functions and a shared transition. State can carry the trace and a stopping outcome can carry an exception or divergence trace. The pinned proof uses no axioms. Source correspondence, guard generation, the mapping to ECMAScript and the Z3 answer remain trusted. Successful source obligations are `SOLVER_VERIFIED`.

A satisfying assignment might be impossible. Parity first rechecks that abstract difference. It then tries the model and up to 256 truth vectors to construct one consistent synthetic environment per side. Replay supports initialized bindings, static getter paths and zero-argument calls, optionally tested by strict equality or inequality to a supported literal or by comparison to an unsigned decimal threshold. An opaque operand with a null `probe` must be skipped during replay. No application code runs. Repeated reads share a receiver and the synthetic getters return stable values. Incompatible paths on one binding can prevent replay.

Witness `inputs` follow sorted `parameters`. A `receiver` input records a getter path, an invocation flag and a tagged result. The two `visited` lists record operand indices. The `effects` lists record each getter or call with the root binding and path. Only a differing branch or an actual trace difference establishes a site counterexample. A difference confined to abstract visits gives `INCONCLUSIVE` with `path_difference` and no witness. This search limit never justifies a success.

The `--jsx-paths` workload adds image descriptions, chat translation and podcast recommendations to the order patch. Its regression inverts the list-length decision for new listeners. Both commands use temporary copies of the entire tracked Web tree.

### Preserving a test under double negation

A distinct whole-file rule recognizes insertion or removal of `!!` or `!!(...)` around the **test** of a direct JSX ternary. It can cover an arrow component, a top-level JSX initializer or nested JSX, including tests involving opaque calls and property access. For example, `{next().ready ? <Go /> : <Wait />}` may use `!!(next().ready)` instead. The same rule cannot justify wrapping a prop or a child value where the selected value itself is observable.

Parity pairs non-overlapping tests in both parsed modules. It requires byte-identical surroundings, exact unary operator spans, matching operand bytes and Oxc structural equality of the retained expression. Both sides must perform exactly the same operand evaluation and GetValue once. The rule requires this correspondence for every changed site in the file. Otherwise only the independently validated selector rules can apply. It never licenses duplicating a getter, reordering calls or changing either branch.

Under ECMA-262 [conditional evaluation](https://tc39.es/ecma262/#sec-conditional-operator) and [logical NOT](https://tc39.es/ecma262/#sec-logical-not-operator), a shared evaluation that throws or diverges has identical effects and completion. For normal evaluation, ToBoolean observes the value without invoking user code. Applying logical NOT twice restores that decision. Each `jsx_guard` obligation records the operand SHA-256, both half-open UTF-8 byte ranges, and the number of added negations on each side. The name uses the original test offset. The IR input `$completion` denotes any normal value returned by that shared evaluation. There is no new function parameter.

The [Lean theorem](../proofs/JsxGuard.lean) checks this last step for arbitrary pure truth functions and outcomes with state, effects, abrupt completion and divergence. The CLI requires the pinned script and an empty axiom audit. Its standalone result is scoped to the abstract theorem. The source check still trusts Oxc, paired spans and the correspondence to JavaScript. Its success is `SOLVER_VERIFIED`. It does not invoke Lean for each test. Use `--jsx-guards` on the web harness to reproduce the double-negation workload in temporary copies of every tracked web file.

These checks assume the JSX compiler and runtime preserve this substitution, including the evaluation of unchanged expressions. They do not model changes to hooks, React scheduling, memoization, event dispatch or DOM rendering. A rewrite that changes generated code behavior through source-sensitive optimization lies outside the guarantee.

## Selector IR and verification

A replacement accepts one flat object pattern or up to eight plain parameters. For plain parameters, missing arguments are undefined, extras are ignored and annotations give no evidence about runtime values. Each body consists of leading initialized scalar constants, zero or more `if (test) return value;` decisions, then a final return. Values can use earlier bindings, strings with paired surrogates, unsigned decimal u32 literals, null, booleans, ternaries, `!`, `&&`, `||`, `??` and strict equality or inequality between supported scalar expressions. Unresolved `undefined` denotes the [standard global value](https://tc39.es/ecma262/#sec-undefined). A resolved binding named `undefined` must follow the same rules as any other identifier. Other free variables, arbitrary property access, calls and coercive equality are rejected.

`typeof x === "string"` and its strict negation are boolean tests. The exact conjunction `typeof x === "string" && x.length > 0` is one nonempty-string test on the same binding. Only primitive strings reach the length read. Their own length is the UTF-16 code unit count and is zero exactly for the empty string. This rule does not permit reading a getter on an object or a boxed string.

The JSON IR reuses the scalar part of the [JSX model](jsx.md). The two declarations carry byte ranges, ordered locals and a single return leaf. A `prop` references an argument by name. `string_test` carries the operand and a nonempty flag. State and event lists are empty. All supported branches are pure, so SMT conditionals merge them without losing effects.

The abstraction preserves every observable distinction for this grammar.

- Null, undefined, false, true, NaN, positive zero, negative zero and the empty string have separate codes. Strict equality matches equal codes except NaN, and also matches the two zero codes to one another. SameValue on returns and props distinguishes zero signs and equates NaN with itself. For instance, `x === y ? x : y` can differ from `y` precisely when the inputs are opposite signed zeros.
- Each distinct named nonempty string and positive numeric literal gets a separate code. With n referenced parameters, n fresh nonempty strings suffice for all unnamed strings, including those with lone surrogates.
- There are also n fresh truthy non-string codes and n falsy non-nullish non-string codes. These include room for all distinct argument identities, including objects, functions, symbols, BigInts and legacy browser objects with IsHTMLDDA. Aliases may share a code.
- For any one call, map the other distinct inputs in each class injectively to fresh codes. The language can only select existing values, produce named constants or return booleans. Each allowed test preserves this map. Induction over locals and expressions gives the same selected code as concrete evaluation. Thus a concrete SameValue difference implies a satisfying assignment. See ECMA-262 [ToBoolean](https://tc39.es/ecma262/#sec-toboolean), [SameValue](https://tc39.es/ecma262/#sec-samevalue), [strict equality](https://tc39.es/ecma262/#sec-isstrictlyequal) and [String exotic objects](https://tc39.es/ecma262/#sec-string-exotic-objects).

Z3 checks existence of distinct results. UNSAT is solver evidence. SAT must reproduce a difference under Node on the validated IR. Replay uses fresh negative integers for unnamed truthy non-strings and 0n for additional falsy codes. A model relying on multiple distinct additional falsy values may collapse in replay and produce an inconclusive result. No candidate source executes. The trusted CI oracle separately runs fixed reference functions directly in Node.

## Evidence and limits

The [parity.changes.v1 schema](../../parity-cli/changes.schema.json) describes the report. `coverage` counts union file keys. Each changed file includes paths, hashes and either a diagnostic or ordered obligations. The selector-only semantic model is `selector-js-v2`. Reports with module comparison limits use `selector-jsx-v8`. Otherwise reports with short-circuit paths use `selector-jsx-v7`. Otherwise reports with numeric comparisons use `selector-jsx-v6`. Otherwise reports with linked helpers use `selector-jsx-v5`. Other JSX reports use `selector-jsx-v4`. The schema also accepts prior versions of the evidence. For scalar JSX obligations `site_bindings` lists the binding kind, declaration identifier byte span and initialization boundary on each side. For a preserved test `preserved_test` records the source correspondence instead. For `function` obligations, witness inputs follow parameter order. For scalar JSX sites, `name` names the enclosing function and `parameters` lists the referenced lexical bindings in sorted order. For operation continuations, the only input is the binding value or final getter or call result. Interpret `inputs` as those bindings at the expression, without assuming a corresponding component call or reachable UI state. Condition witnesses report the two boolean decisions. Node tries boolean inputs and retains them only when they also reproduce a difference. Number payloads use big-endian binary64 hex. BigInts use decimal strings.

- Exit 0 requires a nonempty set of changes with every obligation `SOLVER_VERIFIED`.
- Exit 1 means at least one replayed universal replacement failure with no unresolved file.
- Exit 2 covers unsupported, inconclusive and timeout results, including empty diffs. A blocked report may still include useful nested counterexamples.

Trust includes Git, stable filesystem reads and SHA-256, Oxc parsing and spans, lowering, the abstraction argument, Z3, and Node for replay. The independent Lean theorems cover abstract double negation, guarded execution and the numeric rank formula only. Run independently from a trusted verifier and baseline. JSON schema validation cannot authenticate evidence. Recompute it against the intended snapshots.

Assume valid strict modules after type erasure, equivalent surrounding builds, identical dependencies, loaders, external inputs and environment, and no source-sensitive behavior. Reflection such as Function.prototype.toString, stack locations, reading the source or bundle, compile-time instrumentation, resource exhaustion, timing, GC observations and NaN payload inspection can distinguish substitutions. Exclude these observations. Run the actual build and typecheck separately. This check does not validate a Next.js build, effects in changed code, DOM behavior, or whether a changed helper is reachable.

The gate caps changed modules at 64 KiB and 8192 syntax units each. Whole-body pairing caps named functions at 128 per module. The scalar limits are 256 nodes per body or site and depth 32. Run limits are 4096 replacements, 131072 lowered nodes, 256 solver invocations and a 120-second scheduling deadline with separate process limits. All files are hashed. Only changed modules are parsed.

Every change is lowered and checked for eligibility independently. Within this invocation only, when two complete SMT queries match byte for byte, an UNSAT answer can discharge both. The cache never reuses SAT, timeouts, errors, prior runs or a digest alone. `resource_usage` reports solver invocations, reuse and node cost. Each query still has its own source evidence. An exhausted budget cannot produce a pass.
