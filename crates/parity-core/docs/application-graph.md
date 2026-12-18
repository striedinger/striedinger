# Checking an emitted application graph

Use this check for a rewrite that should be invisible to every consumer of the original emitted modules. It compares two entire trees with one fixed observation. A new public API, a new scheduling policy or a different loader needs separate evidence.

```sh
cargo build --release -p parity-cli --locked
target/release/parity emission --application before after > report.json
target/release/parity emission --application --against HEAD~1 --candidate HEAD --root apps/web > report.json
```

Use the [CLI prerequisites](../../parity-cli/README.md#build-from-source), including Lean. No function names, entry manifest or parameter types are needed. The CLI validates both source snapshots, runs the pinned TypeScript compiler with isolated ESNext output and automatic JSX, and checks the emitted JavaScript with Oxc. The graph pass is static. The CLI can also run isolated entry and dependency experiments inside QuickJS WASM. The compiler doesn't type check or consume the project's tsconfig. A Next.js build can generate different application logic.

## What success means

The unit of comparison is a **strict ESM program under the host contract in the report**. Every original path can be an entry. Corresponding executions have matching observable initialization, live bindings, reads, calls, writes, identities up to pairing, returns, throws and divergence for corresponding inputs and external choices. In particular, taking an exception halfway through a getter sequence has to preserve the effects already performed. A deferred operation must be made at the same point with the same receiver, arguments and continuation.

The host must supply matching external packages for each importer and bare specifier, stable globals and corresponding schedules. Asset loads use the same loader and effects. Neither application nor its dependencies may observe source text, engine-specific error wording, diagnostic metadata, locations, stacks, time, resource limits, instrumentation, weak reachability or module registry changes. Loading and compilation jobs are invisible. No generated code, hidden module discovery or external access to new private helpers is permitted. This is a conditional guarantee. A program that branches on a V8 error message or discovers routes by listing files violates the contract. Use a trusted baseline and check the assumptions against the intended runtime before accepting a result.

## How the rules compose

1. **Resolve both graphs.** Oxc's module records supply the names needed by static imports and re-exports. The ordered request list includes literal dynamic imports. Relative requests resolve case-sensitively by path, or uniquely via `.js` or `/index.js`. For each specifier the first static edge carries the union of required names. The resolver follows aliases and star exports, tracks visited module/name pairs, excludes star defaults and blocks missing or ambiguous names. Distinct aliases for the same underlying cell can cause a conservative rejection. Namespace access stays in the unchanged execution context. Bare requests remain explicit external interfaces. An exact side-effect import of an unchanged non-module file records its path and SHA-256. Default JSON imports with the sole `with { type: "json" }` attribute require the same asset or external interface.
2. **Match every module.** Byte identity and narrowly checked punctuation, layout or comment changes preserve the execution context. Additional rules below match one local change in a file. Unchanged code can still call changed code. The gate requires a replacement rule for every changed dependency, even in cycles, dead code and lazy branches. Cycles keep the same order and live cells. The checker does not sort or execute initializers.
3. **Check the laws.** The CLI concatenates [Application.lean](../proofs/Application.lean), [Callback.lean](../proofs/Callback.lean) and [Discard.lean](../proofs/Discard.lean) with one LF between files, invokes Lean 4.36.0 and checks the complete axiom audit for all eighteen reported theorems. The report binds the script by SHA-256. These are reusable abstract laws. Rust is trusted for recognition, ECMAScript correspondence and graph composition. Lean does not parse the sources or certify the whole application.
4. **Gate the union.** An unmatched path, unaccounted asset, blocked dependency or failed check prevents success. Changed non-module files and renamed source paths also block. No lower assurance fallback runs.

### Extract a private helper

A top-level function declaration can become a same-name import from a new dependency-free module containing only that exported declaration. Oxc checks the declaration, exact text, free references, stability and direct uses. The function may call effectful methods. It cannot capture an owner binding, expose its binding as an export, move a module-relative request or escape through another reference. Other statements and ordered requests stay paired. The new module creates its function at instantiation and contributes no executable initializer. Under the private-path contract it inserts one inert evaluation. The `insertInert` theorem captures that last step. Several owners may share the module when every inbound request has its own matching local declaration. The `share` law lifts equal invocation steps to arbitrary finite interleavings. Generator prototypes and tagged template sites can expose function or site identity, so those moves block. So do unmatched consumers, re-exports and captured bindings. Directives must stay identical in the owner and the new leaf must be directive-free.

### Compare promise consumers

```js
export async function deliver(pending, consume, reject) {
  let value;
  try {
    value = await pending;
  } catch (error) {
    if (!reject) throw error;
    reject(error);
    return;
  }
  await consume(value);
}
```

This closed protocol has two suspension points. Only rejection of the input reaches the catch. A thrown handler error rejects the returned promise. The rejection handler's normal return is discarded. Fulfillment waits for the consumer result and discards its value. Parameters may be renamed and the catch may instead use `if (reject) { reject(error); return; } throw error;`. Oxc checks the exact structures and bindings, including the absence of extra steps. The `consumerSchedule` law compares every finite prefix for a corresponding host supplying pending, normal or abrupt results. The host supplies the semantics of each await and call. The law doesn't formalize the JavaScript job queue.

Replacing `return pending.then(consume, reject)` with `return deliver(pending, consume, reject)` is a different rewrite. Try a fulfilled native promise carrying 1 and a handler returning 7. Direct chaining fulfills with 7 after one FIFO checkpoint. The helper fulfills with undefined after two. A throwing own `then` getter on a native promise also distinguishes direct property access from intrinsic await. To replay all fixed probes with standard intrinsics, run `node < crates/parity-cli/src/app/emission/consumption.js.fixture`. Rust predicts the traces and the CLI checks Node's results. The application suite checks Bun separately. The CLI never sends application code to the probe.

A direct forwarding counterexample requires a single synchronous named forwarding export on both sides with the same name, plain parameters in order, the recognized local import on the candidate side, and no dependency barriers or source asset gaps. For complex callers, the report pairs unique named handlers and matching pending expressions. These are diagnostic hints. Matching text cannot establish closure bindings, reachable inputs or whether an application observes a changed result. The inventory examines at most 512 changed importer modules and retains at most 4,096 sites. Its absence cannot establish equivalence.

### Follow the callback after registration

Consider a component that starts a load and returns a cleanup. The same code can display a result, suppress it or handle an error depending on the order in which jobs run.

```js
let live = true;
load()
  .then(function show(value) {
    if (!live) return;
    display(value);
  })
  .catch(function recover() {
    if (live) showError();
  });
return function cancel() {
  live = false;
};
```

In `graph.consumption.sites[].reactions`, the checker follows direct calls to stable local or named imported async functions. Each side records the provider digest, callback ranges and how the result is used. An attached `catch` has its own handler. Oxc follows the lexical binding of an initially true flag to a leading guard and the sole write in a returned cleanup. A shadowed parameter or another write prevents that association. These ranges identify a potential cancellation path. Whether a host runs setup and retains its cleanup remains a separate question.

The report marks ordinary callbacks whose normal results are restricted syntactically to undefined, including early bare returns and unshadowed `return undefined;`. Conditional alignment preserves the other text, handler phases and order. This conservative check can reject nested returns. A matched producer still needs equivalent effects and settlement. A matching callback can close over different bindings.

The Lean `discardReactions` law projects away an extra silent wait for undefined when the result is discarded. The effect state includes the trace. Under the recorded conditions, a fulfilled reaction invokes the same effect. If it throws, the rejection reaches the same catch after a corresponding intervening state change. `cancelBeforeCatch` checks the case where that change disables a guarded handler. For instance, cancellation between a throwing `display` and recovery suppresses `showError`. Neither law applies to observing the returned promise. They assume native promises with inert intrinsic lookup and species, matched captures and settlements, and no observation of extra silent jobs. The 15 fixed schedules exercise cancellation before, between and after reactions. Neither these tests nor `conditional_rule` discharges a module.

### Verify a discarded reaction

Suppose an effect starts a request and the caller discards the resulting promise.

```js
load(key).then(function show(value) {
  if (live) display(value);
  return undefined;
});
```

The replacement imports the closed `deliver` function above from a new private module.

```js
deliver(load(key), function show(value) {
  if (live) display(value);
});
```

Run `target/release/parity emission --application --assume-promise-intrinsics before after` **only if you can enforce the contract below**. Without the flag this rewrite stays unsupported. Keep the policy under the control of the baseline owner.

- The checker resolves the producer to a stable local async function or a direct named async export. It must construct a native promise in the same realm. Callback parameters, captures, effects and ordering must correspond. Oxc compares the pending call, including the source bytes of the arguments, and the ordinary function expressions. On a normal path the handlers can only finish with undefined. They may throw, diverge or cause further effects. Parity permits removal of a final bare return or unshadowed `return undefined;`. A following `.catch(handler)` gets the same checks.
- The registration has to be an expression statement, optionally under `void`. Parity pairs the exact surrounding statements, including setup and cleanup, with ordered slots for the verified expressions. It permits a trailing comma in an object binding. The added import must be fresh and used only for these calls. No handler or call may be moved. These constraints preserve which lexical cells the code reads and writes even when the cells change between reactions. They do not require React state or DOM operations to be pure.
- The entire dependency graph still has to pass. The verifier checks every incoming edge to the new helper. An unmatched use blocks its consumers. Replacing a producer with a different async function needs independent evidence for that module, even when both return a promise. A local plan is insufficient for approval.

**Host contract.** Throughout the run, including code in dependencies, native async results and derived promises stay in one realm with standard inert lookup and behavior for `then`, `catch`, `constructor` and `Symbol.species`. Reads of the global `undefined` are inert and yield undefined. Microtasks follow FIFO order. Discarded promises, rejection tracking, async context, job counts and additional silent turns cannot be observed. An overridden getter on `Promise.prototype.then` violates this contract. Direct chaining can call the getter where intrinsic await bypasses it. The CLI does not prove these host conditions.

**Scheduling argument.** [PerformPromiseThen](https://tc39.es/ecma262/#sec-performpromisethen) and [Await](https://tc39.es/ecma262/#await) register the corresponding reaction on the native input. On normal fulfillment, the helper additionally awaits undefined. The result is discarded and any catch on this successful path only forwards fulfillment. If the handler throws, both sides reject before that extra wait. A subsequent catch still runs behind previously queued work, including cancellation. The `fifoReactions` theorem models a queue of effectful jobs with intervening silent steps. Given the same state transitions and newly enqueued visible jobs, every finite prefix of visible jobs and resulting states agrees. This is a conditional simulation. The existing reaction laws, the Rust checks above and the host contract supply its premises. Lean does not validate the AST matcher or the entire ECMAScript execution model.

See the [benchmark and negative controls](../../parity-cli/benchmarks/README.md#discarded-reactions) for a way to separate a consumer rewrite from a change to its producer.

### Distinguish an export before checking its callers

Every original module is independently observable as an entry. If a pair contains only function declarations, has no dependency requests or local barriers and differs only by the `async` modifier on a named export, construction can distinguish the functions. ECMAScript [Reflect.construct](https://tc39.es/ecma262/#sec-reflect.construct) checks the third argument as a constructor. `Reflect.construct(Object, [], exported)` can therefore distinguish the functions without running their bodies. A recognized first property read also permits testing a synchronous throw against a rejected promise under an explicit null receiver.

Parity checks a fixed Node model and replays the **actual emitted pair** in fresh QuickJS WASM contexts with no host bindings or module loader. Only a recognized null read permits invoking the export. For an unbound receiver the probe installs that global as null, refusing a conflicting global. For a parameter it passes null arguments. Each context has an 8 MiB heap, a 256 KiB stack, an interrupt budget and up to four jobs. The restricted Node worker has a five second deadline and a four CPU second budget. Disagreement prevents a verdict from that probe. See the [ECMAScript async function algorithms](https://tc39.es/ecma262/#sec-async-function-definitions).

A witness for such a closed export refutes the universal application claim even when a different entry is unsupported. The report keeps those unresolved paths. The witness establishes neither a route to that invocation nor a failure in production.

### Find repeated changes

Start with the places the normal graph rules could not decide. Oxc collects information during the graph's existing semantic pass. It uses the resolved import binding for an automatic JSX factory, even if the local name changes. A parameter named `jsx` does not count as that import. The classifier uses these signals to choose experiments.

| Signal                | Comparison                                                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `regexp_flags`        | Ordered RegExp literal flag sets, including added or removed literals                                                                                                  |
| `jsx_factory`         | Ordered emitted source slices of calls bound to `jsx` or `jsxs` from `react/jsx-runtime`, including their arguments                                                    |
| `async_iteration`     | Number of `for await...of` statements                                                                                                                                  |
| `async_functions`     | Number of async functions, including nested callbacks and arrows                                                                                                       |
| `async_modifier`      | Opposite async modifiers on a paired direct function export                                                                                                            |
| `promise_consumption` | A recognized await-helper registration paired with an earlier reaction                                                                                                 |
| `module_url`          | Ordered literal specifiers passed to a global URL constructor with the module URL as base                                                                              |
| `local_call`          | Changed module with a paired parameterized export containing a local function reference as callee or first argument, including an unchanged caller of a changed helper |
| `conditional`         | A changed same-arity direct function with at least one parameter and an if, switch or conditional expression, when the other module signals do not already select it   |

A module can have several signals. Equal counts can hide edits. Changing a nested expression can also change the surrounding JSX slice. These are search hints, never equivalence rules or automatic attributions of cause. For current gaps, intersect `graph.patterns` with `graph.modules[path].rule == "unsupported"`. Added and removed modules have no paired syntax to classify.

### Generate inputs for branches

Suppose two implementations disagree only for a particular combination of arguments.

```js
export function price({ account: { id } }, n) {
  return id === "rare" && 40 < n && n < 42 ? -0 : 2;
}
```

The compiler resolves `id` to the first argument's `account.id` and `n` to slot one. The comparison supplies the string and the two strict integer bounds suggest 41. The worker tries `[{"account":{"id":"rare"}},41]` on both programs. Changing `-0` to `0` gives distinct number observations. A match leaves the obligation open.

The CLI requests suggestions only for eligible paired declarations after checking both dependency closures. The frontend reads both emitted modules in canonical source order. It follows Oxc binding identities through destructuring, simple aliases, static properties, for-of variables and the element parameter of common array callbacks. It harvests literal comparisons, switch arms, string operations and bounded examples from the existing Oxc RegExp sampler. Numeric suggestions intersect lower and upper integer hints, try nearby boundaries, and reverse the inequality for a direct if-return or if-throw guard. String lengths count UTF-16 units. These are search heuristics. Branches can conflict, aliases can change and methods can be replaced. No algebraic identity, runtime type restriction or path feasibility follows from this analysis.

A declaration contributes up to 64 roots and 64 paths, with at most five keys per path and four RegExp samples. Index keys zero through three suggest a dense array. Numeric literals are integral with magnitude at most one million. String literals and keys use at most 64 UTF-8 bytes. The search shares eight distinct argument vectors across targets and sides. Vectors use JSON values and have no aliasing or cycles. A missing suggestion, exhausted budget or unsuccessful replay provides no evidence of equivalence.

### Follow calls from an export

A private edit can leave the exported declaration byte-identical. The `local_call` signal can select that public entry when the compiler finds a reference to a local function declaration or function-valued variable, including through an alias chain. The input search then indexes local declarations, stable aliases and functions passed as parameters. It uses resolved binding identities. A name shared by an import and a shadowing local does not join those bindings.

```js
function accepts({ level }) {
  return level === "staff";
}

function any(rows, predicate) {
  return rows.some(predicate);
}

export function run(request) {
  return any(request.members, accepts);
}
```

The compiler maps `rows` to argument zero's `members`, resolves `predicate` to `accepts`, and models the first callback argument as element zero. It can pass `{ "members": [{ "level": "staff" }] }` to `run`. It never invokes the private function directly. A different callback can occupy the same formal parameter at another call site. Separate frames preserve those alternatives.

The search handles positional arguments, destructuring, function expressions, arrows, callback forwarding and selected array methods. It can prefer the case literal or branch outcome enclosing a call. A split followed by an array method can suggest a string input. Helper guards can also supply solver queries within the existing shared limit. The compiler keeps at most six novel concrete vectors per pair, prioritizing a first sample from each visited context. It explores at most 32 contexts, six call edges per chain, six alias steps per lookup and 32,768 indexed node visits. It stops at recursion, unknown callees, unsupported parameter forms or exhausted budgets. Each helper has at most eight ordinary parameters. The analysis is local to one emitted module.

These suggestions are opportunistic. A method called `some` may be user-defined, mutations can invalidate a path and a branch can be infeasible. The observed events may precede the suggested call. Only concrete replay can distinguish the two implementations.

### Search for inputs that satisfy several guards

Oxc supplies resolved bindings for parameters, destructuring and simple aliases. The search combines a branch with enclosing branches, short-circuit conditions and earlier top-level guards that exit. It looks at up to 16 candidate tests per declaration, 32 preceding statements and 16 ancestors. It tries both outcomes and can drop the prefix when it cannot translate it. Up to six prefix conditions and a 48-node formula budget constrain each attempt.

Z3 receives up to four queries per pair, each at most 4,096 bytes and six fields. They use bounded integers from −1,000,000 to 1,000,000 encoded with a positive offset, addition, subtraction, multiplication by a constant, comparison, Boolean connectives, string lengths from zero to 64 and finite choices for strings, null and booleans. String lengths materialize as repetitions of `a`. Only generated slot names and numeric terms enter SMT. Literal choices are decoded locally.

These are **input hints**. Aliases can change, a length can refer to an array, JavaScript addition can concatenate and numeric operations can round. The search can miss a feasible path or suggest an infeasible one. The CLI discards duplicate vectors and observes both concrete executions in isolation. No solver response can approve an edit, declare a branch unreachable or establish a difference on its own.

### Check synchronous events

Consider an edit from `/a/.test(x)` to `/a/u.test(x)`. Both expressions can return true on the input `"a"`. ECMAScript [RegExpExec](https://tc39.es/ecma262/#sec-regexpexec) reads the receiver's `exec` property. A host getter can observe the [Unicode flag](https://tc39.es/ecma262/#sec-get-regexp.prototype.unicode) and then return the original intrinsic. The recorded events differ even when the final match agrees.

For JSX the observation is a call to the imported factory. Replacing a `section` with an `aside` changes the tag. Replacing a role with ARIA attributes changes the ordered keys. An external registration function can inspect whether a callback has its own `prototype` property. For iteration, [ForIn/OfBodyEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-forin-div-ofbodyevaluation-lhs-stmt-iteratorrecord-iterationkind-lhskind-labelset) can [suspend](https://tc39.es/ecma262/#await) before the first loop body. A callback invoked before returning a promise and one first invoked after returning are distinguishable to the caller.

The CLI runs each experiment in fresh QuickJS WASM contexts with the real emitted entry and its static local dependencies. The loader uses the graph's request edges. Barriers, non-module assets, missing links or unsupported initialization prevent credit. The search does not exercise dynamic loading. Both sides use the same synthetic external interfaces. No installed application package or candidate code runs in the Node coordinator.

- The JSX runtime exposes `jsx`, `jsxs` and a fragment symbol. A factory logs the operation, a string tag when present, and ordered own enumerable string keys paired with string data values up to 64 UTF-16 units. Other values project to null. It returns an object with `type` and `props`.
- In the default host, each requested name of another bare package is a function. It observes each function argument's index and own `prototype` presence and returns a fresh empty array proxy with string fallback for missing fields. The function name in the trace is the imported name. External packages are synthetic, including React. The experiment does not establish what a particular provider or browser will display.
- In a separate tuple experiment the compiler identifies named imports called directly in array destructuring declarations. For the selected external bindings on both sides a call logs its imported name and argument count, then returns a fresh pair of its first argument and an inert function. Other imports retain the default host behavior. This tests an explicit external choice and does not implement a framework's state or scheduling model.
- Generated argument vectors run as ordinary data first. A separate experiment recursively wraps object and array arguments in read-observing proxies. The get trap logs the root argument slot and string property key, then delegates with `Reflect.get`. On ordinary synchronous returns the generated trials distinguish null, undefined, booleans, Number values including signed zero and NaN, and strings up to 64 UTF-16 units. Other returned values share a generic return marker. No object equality is inferred.
- A method call on a resolved argument can select a receiver trial. For each selected export and slot the host uses the first vector for that export in the pass. It replaces that slot with a callable proxy over a fresh arrow function. Own properties read normally. Primitive conversion returns 1 and iteration yields one child. Other missing properties and calls return fresh children, with undefined at depth eight. Calls log the argument slot. If the first argument is callable and has an own data property `name` containing at most 64 UTF-16 units, the receiver also logs those units as `callback`. This observes a [function name](https://tc39.es/ecma262/#sec-setfunctionname) without reading source. A difference on this host need not occur on an ordinary array or browser object.
- The host permits initialization that constructs an unused text codec. It logs a zero-argument `new TextEncoder()` or a `new TextDecoder()` with the default or literal `"utf-8"` label and optional options object. It reads the decoder options in dictionary order. Instances are opaque. Access, invocation of codec methods or reflection through their proxy traps invalidates the whole observation even when the error is caught. Other labels, subclass construction and extra arguments are rejected. This synthetic interface makes no claim about [Encoding Standard](https://encoding.spec.whatwg.org/) byte conversion or full browser APIs.
- For modules with a RegExp flag signal the host installs the inherited `exec` getter after module evaluation. The controlled clock reads zero. The worker refuses traces that touch its guards for Date, random numbers or function source inspection.
- The host selects a paired, stable direct exported function declaration with matching arity and no generator or rest parameter. For a modifier change it observes the export's own `prototype` without calling it. Other trials call the export once with undefined receiver and the [recorded input profile](../../parity-cli/docs/api.md#inspect-a-language-effect). Events include initialization. The caller can record a successful synchronous return, including an async function returning a pending promise. No promise jobs are drained. Missing markers, timeouts, incomplete execution and unequal trace lengths alone cannot distinguish the pair.

The observer requires two **different recorded events at the same position** after an equal prefix. It repeats the complete observation in reverse order before reporting the difference. The witness applies to that entry on that host. It says nothing about production reachability or developer intent. The compiler, linker, worker, QuickJS implementation and correctness of the host model remain trusted. A match or a skipped probe cannot make any graph pass.

### Discard a private helper's result

```js
function update(item) {
  if (!item) return;
  item.n++;
}
export function run(item) {
  update(item);
}
```

Changing the early exit to `return item;` and adding a final `return item;` preserves this caller's behavior. Every resolved reference to the helper must be a direct, non-optional standalone call. The helper must be private, ordinary and synchronous. The returned identifier must resolve to a stable plain parameter. Parity checks the erase ranges and requires exactly the same remaining text. Returning a property could invoke a getter. Exporting the helper, passing it as a value or consuming a call result can expose the edit. All block this rule.

[Discard.lean](../proofs/Discard.lean) proves `sameCalls` for every finite call depth with matching effects and state, including throws, divergence and a common cutoff. The application gate checks the law alongside the other rules. Rust checks all use sites and the connection between the emitted code and this model. The [expression statement](https://tc39.es/ecma262/#sec-expression-statement) itself has a completion value. The private call result must never reach an observable value in the enclosing strict module or function.

### Observe an async producer

Compare a change to an exported async operation even when every caller returns the same Boolean. For example, run the following from the repository root.

```sh
work=$(mktemp -d)
mkdir "$work/old" "$work/new"
echo 'export async function save(x) { await storage.write(x); return true }' > "$work/old/main.ts"
echo 'export async function save(x) { await storage.remove(x); return true }' > "$work/new/main.ts"
target/release/parity emission --application "$work/old" "$work/new" > "$work/report.json"
jq '.counterexample.cases[0]' "$work/report.json"
```

Expect exit 1. The synthetic storage host observes a read and call of `write` on the left and `remove` on the right with argument `"sample"`. Both promises fulfill with true on that trial. The host can also reject a call or throw from a read. The latter happens **before** argument evaluation. Both modules use corresponding choices. A different trace on just one admissible host refutes the universal claim.

Rust interprets concrete paths through directly exported async function declarations in dependency-free, function-only modules. Each of up to four plain parameters gets the same string. The interpreter tracks bindings, branches, receiver reads, arguments, awaits, catch and finally completions. The clipboard trials model absent, rejecting and successful clipboard access with a null active element, inert DOM operations and successful legacy copy. When those yield no difference, service trials supply up to four free globals as distinct proxy objects with stable async methods. They record property reads and calls with up to two string arguments. Methods resolve to true or reject with a unique token. In the throwing trial, a getter throws that token. The only reported completions are fulfillment with true, false or undefined and rejection with that token.

The CLI confirms all proposed differences for a pair against the complete emitted files in separate fresh QuickJS WASM contexts. The worker refuses existing global names, unknown outcomes, unfinished jobs and mismatched traces. An unconfirmed forecast earns no credit. Each context permits 16 jobs, an 8 MiB heap, a 256 KiB stack and 128 interrupt checks. A batch shares a five second deadline and four CPU seconds. The search considers up to 128 eligible unresolved modules, 16 declarations per module, one differing export per module and four pairs with up to three distinguishing trials each. The interpreter bounds a path at 512 steps, depth 32 and 32 recorded events. Unsupported paths may be skipped. Agreement on the samples never proves equivalence.

A registration link requires both producer paths, declaration spans and module hashes to agree with the recorded pair. It says where to inspect next. To demonstrate a user-visible effect, separately establish the caller, input, schedule and rendering behavior on an appropriate host.

### Move a terminal Boolean return

```js
export async function save(x) {
  try {
    await storage.write(x);
    return true;
  } catch {
    return false;
  }
}
```

Moving `return true` immediately after this try/catch preserves the await, its receiver and every path through the handler. In the original, successful evaluation produces a return completion with an inert literal. After the move, normal fallthrough produces that same return. The catch cannot fall through. The symmetric rule moves the catch result when the try body ends in a return. Both directions require an ordinary async function, a terminal try/catch, no finalizer, identical surrounding code and unchanged paired statements. The matcher excludes direct resource declarations in the two blocks and destructured catch parameters. A moved lookup, call or await could throw or read a different binding.

Lean's `tryResult` and `catchResult` use `Step S V (Option A)` to distinguish normal fallthrough from a return while threading state, throws and divergence. The unchanged arm must have no normal exit. Already executed effects, including any suspension and resumption, are part of the paired steps. Rust establishes applicability against the emitted AST under [TryStatement evaluation](https://tc39.es/ecma262/#sec-try-statement-runtime-semantics-evaluation) and [return completion](https://tc39.es/ecma262/#sec-return-statement-runtime-semantics-evaluation). The abstract proof alone cannot validate the parser, matcher or host.

### Preserve a call or deferred callback

```js
async function save(api, x) {
  const result = await api.store(x);
  return result;
}
```

The compact tail `return await api.store(x)` keeps the same call, including receiver, lookup, argument evaluation, mutations, rejection and suspension. Only a fresh immutable temporary with exactly one resolved read disappears. A closure or earlier read of the temporary would make that invalid. Removing `await`, switching to `.then` or detaching the receiver fails. Other accepted tails include a final guarded return pair becoming a conditional with the same three operands, and an explicit bare return becoming fallthrough. The latter uses the callback history law for arbitrary finite sequences of invocations selected from previous outcomes.

These checks can apply inside an effect, event handler, lazy loader or server function. They preserve the surrounding operation and callback registration. The checker does not simulate React's reconciler, a browser event loop, a Next server action transport or a different promise scheduler. A changed registration, dependency list, cleanup or job boundary needs another rule.

A receiver temporary can also disappear in `const t = api.get(); return t.commit(prepare());`. The receiver stays before lookup and arguments. The method stays attached to that receiver. Arrow callbacks may replace a single return block with the same expression, including emitted JSX. Statement-level guards may become short-circuit evaluation when their result is discarded.

For example, an effect ending in `if (enabled) return subscribe(id);` can end in `return enabled ? subscribe(id) : void 0;`. The setup produces the same cleanup or undefined. `sameLifecycle` threads the installed cleanup through finite sequences of keep, commit and unmount, including cleanup before replacement and abrupt steps. The surrounding hook order, dependency expression and host decisions must agree. Integration tests run React against jsdom for repeated renders, dependency changes, deactivation and unmount. They supply runtime evidence for selected schedules. The rule cannot justify different dependencies, batching decisions, hydration or cleanup order.

### Move a component binding

```js
export function View({ title = "missing", ...rest }) {
  return render(title, rest);
}
```

The other side can take `input` and start with `const { title = "missing", ...rest } = input`. The same flat keys, primitive defaults, rest and body must remain. Strict ordinary functions have unmapped arguments. The added input is read once and cannot capture a reference in the body. Bound names have no writes or redeclarations. No computed key, effectful default or direct eval can observe partially initialized bindings. The local read and changed slot writability are invisible under these constraints.

`relocate` compares ordered object checks, lookups, fallback on undefined and rest copying, threading state and abrupt outcomes. This handles proxies, inherited values and nullish throws under the diagnostic exclusion. It works independently of whether a caller uses JSX, an alias or a callback. Individual caller traces in `prove-props` have a different contract and remain unchanged.

## Follow worker requests

By default a literal `new URL("./worker.ts", import.meta.url)` is indexed and blocks approval. With `emission --application --bundler-urls` the caller explicitly selects an additional host contract. Every such relative URL must identify the recorded module, and source extensions must match the exact original source path. The worker and its transitive dependencies join the comparison. A non-relative package path such as `pkg/dist/worker.mjs` denotes the same external package asset in each run. This convention differs from resolving a relative URL in a browser. Use it only when the host implements those mappings. The result records `bundler_urls` and the additional assumption. A gate should pin that choice before comparing candidates.

The pattern requires an unshadowed `URL` reference and a direct second argument. Computed names, general uses of `import.meta` and missing relative workers still block. The checker assumes corresponding creation, scheduling and messaging, including any effects of URL construction. It does not verify worker isolation, transforms, network responses or arbitrary communication protocols.

For negative replay only, URL targets are separate from eager ESM imports. The compiler records half-open byte ranges in `url_bases`, in request order for `module_url` edges. The worker input replaces only the matched `import.meta.url` expressions with a parenthesized double-quoted string containing `https://parity.invalid/` followed by the lowercase SHA-256 of the emitted relative path in UTF-8. This keeps each path stable in both worlds. Both receive the same synthetic URL and Worker constructors if either closure has sites. The URL constructor records the literal request and base for a known pair and throws a private token. The trace stops at that call even if user code catches the token. Unknown requests, direct Worker construction or failed module initialization invalidate the observation. No URL resolution, worker execution, messaging or network access takes place. A dispatch difference describes a host-visible request, even if real assets might coincide.

## Pin JSON and build inputs

`--bundler-json` separately admits a relative default JSON import without attributes, such as `import config from "./config.json"`. The exact path and digest must agree across both snapshots. Named imports, missing files and ambiguous JavaScript fallback paths block. The host supplies the same loading effects, failures and identity sharing. This is a bundler assumption. Standard ESM hosts can require an explicit type attribute.

`--artifacts OLD NEW` adds an independent file equality requirement. Supply stable trusted directories outside the source roots. Each manifest hashes the sorted JSON map of relative UTF-8 names to SHA-256 digests, with null denoting a directory. Scanning rejects links, special files and trees without files. Per tree, the limits are 250,000 entries, depth 64, 1,024 bytes per relative path, 128 MiB per file and 8 GiB total. A changed chunk, manifest or directory blocks approval. Different bytes may still behave identically. The byte comparison alone cannot authenticate build provenance, metadata or external services. The CLI does not execute artifact files.

[Signed build pairs](../../parity-cli/docs/api.md#authenticate-a-build-pair) bind both artifact manifests to the source and emitted snapshots, compiler configuration, host assumptions, semantic model, proof script and an external build inputs digest. The builder must independently establish which revisions, dependencies, recipes, tools and environment produced both outputs. Keep its signing key and the gate's trust configuration outside candidate control. A valid signature covers the specified bytes. It cannot attest a fact that the signer never checked.

## Read a failure

```sh
jq '.coverage, .artifact_gaps' report.json
jq '.graph.modules | to_entries[] | select(.value.rule == "unsupported")' report.json
jq '.graph.trees[] | to_entries[] | select(.value.barriers | length > 0)' report.json
```

`unresolved` counts module paths without a decision across the union. `different` counts distinct modules with a confirmed entry counterexample. They are excluded from the unresolved count. Inspect both `counterexample` and `additional_counterexamples`. `blocked_module_sides` counts modules with one or more barriers separately in each tree. They overlap. An identity row with an unmodeled `import.meta`, direct eval, an unknown dynamic request, unsupported attributes or an unresolved local still blocks. The inventory counts syntactic sites, including direct named React JSX runtime calls. It does not count executions. An unsupported change might be equivalent or observably different. Use a narrower comparison to seek a counterexample. Validate [the report schema](../../parity-cli/application-graph.schema.json) for compatibility and rerun the checker on trusted inputs for assurance. A valid JSON structure alone cannot authenticate the report.

## Specification and remaining work

See ECMA-262 [module linking and evaluation](https://tc39.es/ecma262/#sec-source-text-module-records), [function declaration instantiation](https://tc39.es/ecma262/#sec-functiondeclarationinstantiation), [binding initialization](https://tc39.es/ecma262/#sec-destructuring-binding-patterns), [CopyDataProperties](https://tc39.es/ecma262/#sec-copydataproperties), [call evaluation](https://tc39.es/ecma262/#sec-evaluatecall) and [Await](https://tc39.es/ecma262/#await). The immutable specification revision is recorded in each report.

The next steps are validating build-generated dependency edges against trusted manifests, proving producer and capture correspondence across changed contexts, and validating changes to framework scheduling and effects against explicit host semantics. Each needs counterexamples for incorrect rewrites and independent checks of the correspondence between emitted code and the abstract operations.
