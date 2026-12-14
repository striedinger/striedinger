# Locating async registration changes

`parity emission --runtime` can report `async_probes` on unsupported emitted modules and on modules distinguished by [static loading](emission.md#replaying-a-denied-static-module-request). Loading evidence and registration observations have independent scopes. A registration change may affect callback ordering even when both variants look like ordinary Promise use. The report helps decide what to inspect. It gives **zero verification credit**. Missing evidence says nothing about the presence or safety of async code.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > report.json
jq '.async_probes.files[] | .runtime_path as $file | .sites[] | select(.producers[0] and .producers[1] and (.producers[0].declaration_sha256 != .producers[1].declaration_sha256)) | [$file, .callback, .producers[1].path]' report.json
```

This historical comparison exits 2. The filter finds changed producer declarations behind paired callbacks. Equal bytes cannot establish that a function has unchanged dependencies, arguments or effects.

## Matching

The initial rule pairs `pending.then(function done(value) { … })` with `settle(pending, function done(value) { … })`, optionally with a second function on both sides. The imported helper must be the only statement of its module and have the following structure, allowing identifier changes.

```js
export async function settle(pending, consume, onRejected) {
  let value;
  try {
    value = await pending;
  } catch (error) {
    if (!onRejected) throw error;
    onRejected(error);
    return;
  }
  await consume(value);
}
```

The matcher uses Oxc's strict module syntax, references and symbol IDs. Only ordinary function expressions qualify as callbacks. The fulfillment callback needs a unique name among eligible sites per module on each side. Equal handler counts and matching pending expression trees are alignment hints. The same syntax can resolve to unrelated values or appear in different branches. Callback bodies, including returned values and exceptions, can differ.

Local async function declarations and named relative imports of direct async function exports supply producer hints. Lookup rejects generators, redeclarations, references that write the binding and modules referencing `eval`. Relative requests use exact `.js` or `.mjs`, or an unambiguous choice of `.js` and `/index.js` for extensionless paths. No bundler, alias, re-export, package resolution or module initialization guarantee follows. Unresolved producers remain null. Types give no runtime guarantees.

Each `files` entry identifies an emitted caller by path and both SHA-256 digests. Arrays follow original then candidate order. `calls`, `pending` and `callbacks` carry half-open UTF-8 byte ranges, with callbacks in argument order. Each `helper` (candidate) and non-null `producers` entry binds its comparison module (`sha256`) and function slice (`declaration`, `declaration_sha256`). Use the module bytes **after** any recorded runtime normalization for these declaration ranges. The declaration starts at the function, excluding the export prefix.

## Synthetic observations

A profile selects one or two handlers. If either producer resolves to a direct async call, only native controls and the instrumented native case run. `native_1` and `native_2` describe the **experiment**. Check each producer record before drawing conclusions about a caller. `unknown_1` and `unknown_2` additionally try a synchronous thenable and a throwing `then` getter. Neither is presumed reachable.

- [Promise.prototype.then](https://tc39.es/ecma262/#sec-promise.prototype.then) is reached through ordinary property access at a direct call site. A custom method may enter the callback synchronously. A getter may throw before the call.
- [Await](https://tc39.es/ecma262/#await), [PromiseResolve](https://tc39.es/ecma262/#sec-promise-resolve) and [PerformPromiseThen](https://tc39.es/ecma262/#sec-performpromisethen) permit the wrapper to suspend on an ordinary same-realm promise without calling its public `then` method. The instrumented case replaces `Promise.prototype.then` during registration to make that distinction visible.
- [Promise resolution](https://tc39.es/ecma262/#sec-promise-resolve-functions) reads a thenable's `then` and rejects on an abrupt lookup. A callable method runs through a [thenable job](https://tc39.es/ecma262/#sec-newpromiseresolvethenablejob). These are different paths from synchronous method invocation.

The fixed [replay program](../../parity-cli/src/app/emission/async.js.fixture) logs return versus throw, selected property operations, handler entry and microtask checkpoints. It drains the fixed experiments through one Node immediate. It attaches a rejection sink to the synthetic registration result. It excludes actual handler results, rejection tracking, application scheduling, effects, React state and rendered output. `different` compares only the two synthetic event arrays. A completed replay always reports `INCONCLUSIVE`. A failed replay provides a diagnostic, with `TIMEOUT` for an exhausted worker budget. Application status, obligations and coverage remain independent.

Version `parity.async-probes.v2` adds two downstream observations with a fulfilled native promise and a handler returning undefined. In `observed_fulfillment` an observer waits on the result directly. In `observed_all` it waits on [Promise.all](https://tc39.es/ecma262/#sec-promise.all) with an already fulfilled sibling and the result. Both probes enqueue a checkpoint after registration and schedule each further checkpoint from its predecessor.

| Scenario               | Original observer           | Candidate observer |
| ---------------------- | --------------------------- | ------------------ |
| `observed_fulfillment` | Between checkpoints 1 and 2 | After checkpoint 2 |
| `observed_all`         | Between checkpoints 2 and 3 | After checkpoint 3 |

The wrapper awaits the handler result even for undefined. Its extra suspension delays fulfillment of the returned promise in these runs. A slower sibling can mask this difference. The extra observer is part of the experiment, and may be absent in the application. The application suite independently replays both variants using TypeScript output on Node and Bun, including an actual `await Promise.all`.

At each matched site `result_use` gives the immediate syntactic parent on each side. A `catch_property` entry denotes a property read and says nothing about the identity of the accessed function. `await_all` contains the two half-open UTF-8 ranges of a syntactically linked `await Promise.all(...)`, with null for a missing link. The rule looks for an unshadowed `Promise` and either an inline array element (optionally a conditional arm) or a `push` into an initially empty constant array whose only two references are that push and a later group argument. This is a syntax and binding check. It does not establish actual control flow, iteration counts, native dispatch, reachability or an observable regression.

On the historical Web pair, 36 sites read `.catch` on both sides, 29 use `void` on both sides and one changes a standalone expression to `void`. Three further sites link to `await Promise.all` on both sides. Nearby chat pushes the promise returned by the `sendEncryptedMessage` registration. The video conversion and export workers conditionally include the results for `closeAudio` and `closeTrack`.

Only fixed profile names go to Node. No candidate code, source strings or callback names are evaluated. The worker shares the string probe's restricted Node invocation and limits. Trust the parser, matcher, resolver, fixed fixture, local toolchain, Node implementation and OS. This is empirical evidence. The schema checks report shape and selected consistency constraints. It cannot authenticate traces or replace replay.

The prefilter requires `then` in the original and `import` in the candidate. Scheduling stops after 10 seconds, 256 module pairs or 256 sites, with up to 128 provider modules per side. `scanned` counts prefiltered pairs attempted, `skipped` counts caller parse or budget failures and `truncated` flags scheduling, capacity or provider parse limits. Each module has a 64 KiB and 8,192 syntax unit limit. Missing, ambiguous and out-of-scope imports can still prevent matches.

## Proving discarded two-handler registrations

```sh
base=7a3cf79aa607462cf73782ca5bc2a707d70b080a
target/release/parity prove-registrations --emit-lean /tmp/Registrations.lean --against "$base" --root apps/web > /tmp/registrations.json
jq '{status,application_status,sites:[.binding.registration_checks.analysis.matches[] | [.runtime_path,.path.owner,.path.sides[0].dynamic_target]]}' /tmp/registrations.json
target/release/parity prove-registrations --check-lean /tmp/Registrations.lean --against "$base" --root apps/web
```

The optional `registration_checks` section reuses the async probe scan. Three historical functions qualify. QR logo selection calls `readLogo`, the QR scanner calls `decodeImageFile` and the iOS app switcher calls `importAppSwitcherSheet`. A successful [registration proof](../../parity-cli/registration-proof.schema.json) applies only to the listed registrations. Check the inventory and pin the artifact. The sheet implementation changed and remains a separate obligation. This check never changes `application_status` or whole-file coverage.

### Source requirements

- Require a synchronous named ordinary function ending with a direct registration expression statement, optionally under `void`. Match the parameters, exact prefix through the preceding guards, pending expression and both callback prefixes. The earlier check only pairs registration candidates. For a proof the helper must have the recognized standalone implementation, both callbacks must pass the completion checks, and every explicit return within each callback span must be a final bare or unshadowed `undefined` return. Nested returns can therefore block discovery. Throwing or diverging bodies are permitted.
- Require the same resolved producer path, name and declaration digest. Accept a direct stable async declaration on both sides, or a named import from a module containing only one stable zero-argument export returning a literal dynamic import with no options. In the second case, resolve the dynamic targets to the same local path. Reject unknown thenables, getters posing as producers, ambiguous resolution and observed promise results. In particular, returning a promise or chaining a handler can expose the extra suspension.
- The two `sides` carry emitted UTF-8 byte ranges for the owner and final statement, hashes for the prefix and pending expression, producer declarations, dynamic target paths or null, and the two callback exits in fulfillment then rejection order. `calls`, `pending` and `callbacks` are paired ranges. `checks` identifies the common handler fragments. Array positions are original then replacement. The helper is on the replacement side only.

### Observable jobs

Start after corresponding registrations succeed, assuming initialized strict modules and corresponding ordinary native promises in one realm. [Promise.prototype.then](https://tc39.es/ecma262/#sec-promise.prototype.then) and [Await](https://tc39.es/ecma262/#await) both attach reactions under standard intrinsics, constructors and species. Assume the same settlement, handler environments, external choices and FIFO scheduling. A custom thenable can call a direct handler synchronously and fails the producer rule. Even native promises with an overridden constructor or `then` are outside the assumptions. The source check does not establish those intrinsic invariants.

[Registration.lean](../proofs/Registration.lean) is appended to [Callback.lean](../proofs/Callback.lean). The generated theorem compares two records containing the owner prefix, pending expression, producer declaration and both callback prefix digests, plus the exit forms and discarded-result flags. Lean checks fragment identity and requires both results to be discarded. An arbitrary common transition can update state, record effects, enqueue jobs, throw or diverge. After a normal fulfillment handler, the helper awaits `undefined` and queues a private resumption. Its rejection branch invokes the rejection handler and returns directly. A throw skips the extra await. The proof erases the private resumption and compares jobs, arguments, effects, state and completion for every finite visible prefix by induction. Fuel counts visible jobs, with no fixed depth bound. It does not prove progress, fairness or the initial settlement order.

Trust includes Oxc, pinned emission, relative links, hash and callback extraction, the unchanged-prefix argument, ECMAScript-to-job correspondence, script generation and the Lean toolchain and kernel. Exclude rejected-promise tracking, observation of discarded promises, async hooks and context, timing, resource effects, source inspection and stack observation. In particular a thrown callback is visible as an abrupt completion, but identity and host reporting of the discarded rejected promise are outside the proof. No producer effects, component reachability, rendering, imported module behavior or application execution are proved. Synthetic probe output is excluded from the proof binding.

The scan shares the existing 256-file, 256-site, 128-provider and 10-second limits. `scanned` and `skipped` describe that scan and `duration_ms` includes shared analysis. Only positive links are listed. Skipped modules get no credit. Truncation, more than eight qualifying links, a changed snapshot or a modified proof prevents a successful recheck. Proof bounds are 256 KiB of source, 20 seconds and 2 GiB for Lean.

## Following a successful group

If `join_checks` is present, each `paths` entry points to zero-based `file` and `site` indices in `async_probes.files` and `callback_checks.files`. The linked `group`, `caller_await` and `observer` ranges use the same original and candidate emitted bytes. The matcher requires one successful callback check. Before an optional checked tail the handler must contain just a call statement, possibly under a single if with no else. On normal completion the callback returns undefined. Both sides must agree on the surrounding group bytes outside the registration, caller await if present and observer. The check rejects nested awaits and yields in the group. Two forms qualify.

- `guarded_call` pairs a sibling call and a conditional registration in a two-element array. The inactive arm calls an unshadowed `Promise.resolve()`. Here `group` is the group await. The next statement in the same block awaits a zero-argument member call, such as `output.finalize()`.
- `collected_return` links the push into a fresh local array described above to an enclosing synchronous for-of loop in an async function ending at its group await. Here `group` is that function body. A unique matching direct await of the resolved function binding is immediately followed by `return true;`. Other call sites may exist. Reaching this return statement takes one more reaction after the group resumes.

### What Lean checks

```sh
target/release/parity verify-proof crates/parity-core/proofs/Join.lean
jq '.async_probes.files as $files | .join_checks.paths[] | [$files[.file].runtime_path, $files[.file].sites[.site].callback, .path]' report.json
```

[Join.lean](../proofs/Join.lean) defines a round forecast and checks its equality with a separate list computation. `Parity.Join.sameForecast` quantifies over arbitrary finite lists of successful readiness rounds. The kernel audit permits only `propext` here. The CLI verifies the exact pinned script. `PROVEN_EQUIVALENT` on that command applies solely to the **two computations of the candidate round**. Emission records the script digest without invoking Lean. A matched source path stays `INCONCLUSIVE` even if the forecasts agree with Node.

Round zero is synchronous registration. Round one drains the initial FIFO microtask queue, and jobs enqueued by one round run in the next. These are logical generations within a microtask checkpoint. They measure neither wall time nor browser event loop turns. Assume identical group membership, readiness rounds, standard same-realm promises, untouched built-ins and iterators, ordinary values without thenable assimilation, no hooks or intervening host tasks and no schedule-changing callback effects. All operations succeed. On these assumptions the [reaction job](https://tc39.es/ecma262/#sec-newpromisereactionjob) runs one round after readiness. A direct handler returns undefined then. Awaiting that undefined under the wrapper adds a reaction. The final [resolve element](https://tc39.es/ecma262/#sec-promise.all-resolve-element-functions) collects the last fulfillment one round later. The group await resumes after another round.

For a nonempty list of migrated chains let P be the last input readiness round and S the latest unchanged sibling readiness round, using zero without siblings. Original resumption is `max(P + 1, S) + 2`. The candidate resumes one round later exactly when `S ≤ P + 1`. With no migrated chains, both sides agree on this metric. In particular an empty group is already fulfilled and its await resumes in round one. Equal rounds say nothing about within-round order.

### Concrete observations

In the nine fixed `forecasts`, `pending` lists input readiness rounds. A null `sibling` selects collection. A numeric sibling selects the guarded form, with an empty pending list for the inactive branch. `resume` gives original and candidate group rounds. Each pair in `observations` contains the downstream round and the value read from a flag set at the end of round `marker`. A [fixed Node worker](../../parity-cli/src/app/emission/join.js.fixture) queues one sentinel last in each relevant round. Only matching observed pairs produce `replay_matched`. A failed or timed-out replay leaves the forecasts as predictions. The worker never runs application code.

The [application suite](../../parity-cli/applications/join_cases.py) independently compiles trusted TypeScript fragments and checks them on Node and Bun with controlled producers. For a ready track and conversion the original calls finalize in round three, before a competing write. The candidate calls in round four, after that write. If conversion becomes ready in round two, both calls occur in round four. In chat with one ready send the return statements execute in rounds four and five. A caller awaiting the boolean can clear its draft in rounds five and six respectively. A competing microtask writing the draft at the end of round five leaves different final values.

Neither that microtask nor the chosen readiness rounds are known to occur in production. A browser dispatching a later input task is outside the experiment. Real encryption, media processing, producer changes, rejection, cancellation, framework scheduling and React commits remain open. To establish an application difference, first show a reachable producer schedule and a competing observer in the same environment.

## Application evidence

For the Web snapshot at `c67459fc59bb23edbadb230d3e4129dc9e45e2db` versus the command's baseline, 69 sites matched in 65 modules. Both producers resolved at 25 sites. At nine of those sites the producer declaration bytes changed. The remaining 44 registrations had unknown producers. Two of 93 prefiltered module pairs were skipped. All 600 previously unresolved paths remain unresolved under ordinary runtime settings.

For example, `components/tools/tool-copy-value-row.tsx` calls `copyText`. In a separate controlled replay of the two pinned click handlers and both versions of `lib/copy-text.ts`, Node and Bun recorded the same confirmation update on successful `writeText`. When the clipboard was absent or `writeText` rejected and a simulated `document.execCommand("copy")` succeeded, only the older producer led to `setCopiedAt`. Swapping the two handlers preserved that distinction. This experiment used browser substitutes and a fixed clock. It establishes no browser reachability or UI equivalence. Full verification still needs producer and callback effect summaries, module linkage, host assumptions and a relation over queued jobs.

## Isolated callback verification

The sibling `callback_checks` section answers a narrower question. Given the same invocation and environment, would replacing the callback expression preserve its result, state and effects? This check can succeed even if the surrounding async change is unsafe. A caller that never invokes the new function, passes a different value or invokes it one job later can still change the application.

```sh
jq '.callback_checks.files[] | .runtime_path as $path | .sites[] | select(all(.checks[]; .status == "PROVEN_EQUIVALENT")) | [$path, .calls]' report.json
target/release/parity verify-proof crates/parity-core/proofs/Callback.lean
```

Handler order follows `callbacks`. The first entry in `checks` describes fulfillment and the optional second describes rejection. Each entry has its own status. A successful check uses one of two structural rules.

- `identical` requires identical callback expression bytes and matching Oxc content.
- `tail_completion` requires matching function names, parameters, directives and preceding statement syntax, plus identical bytes from the start of the function through the last shared statement, last directive or opening brace. At least one function ends in a direct `return;` or `return undefined;` statement. Only ASCII whitespace can separate the compared prefix, optional terminal return and closing brace. The parser must classify the return as a direct final statement in the ordinary function body. A removed or inserted `undefined` identifier must be unresolved by Oxc. Top-level resource declarations in the body block this rule.

`common_bytes` and `common_sha256` cover the exact equal region starting at each callback's byte offset. The verifier compares bytes before hashing. `tails` records both terminal return spans, with null for absence. File digests and call and callback spans use the same coordinate system as `async_probes`. `UNSUPPORTED` includes a diagnostic and carries no proof. These checks share the matcher, scan limits, truncation flags and duration of `async_probes`. They are independent of whether the synthetic Node worker succeeds.

The rule assumes a shared strict invocation context including equivalent bindings, private names, receiver, arguments, heap and external choices. An unbound `undefined` lookup must be effect-free and yield the [standard value](https://tc39.es/ecma262/#sec-undefined). Source reflection, stack inspection, timing, instrumentation and resource exhaustion are excluded. Identical expressions can close over different values. This result provides no evidence that the actual environments or invocation schedules agree.

For an ordinary call, a normally completed body produces undefined under [ECMAScript function call semantics](https://tc39.es/ecma262/#sec-ecmascript-function-objects-call-thisargument-argumentslist). A terminal [return statement](https://tc39.es/ecma262/#sec-return-statement) with no expression or a pure undefined read delivers the same value. An earlier return, exception or divergent computation never reaches the terminal statement. The same argument does not justify removing a return in a branch or `finally` block.

The [Lean theorem](../proofs/Callback.lean) represents the shared prefix by a completion carrying arbitrary state and trace, including divergent traces. `sameCompletion` proves equality after the final statement and ordinary call boundary. `sameHistory` extends this by induction to any finite number of calls. A common driver may stop or choose the next prefix outcome using prior observations. History lists put the latest observation first. This models cancellation only when both sides make the same decision from the same history. It supplies no promise or host queue semantics. The CLI's separate proof command pins the theorem bytes, checks the kernel result and requires an empty axiom audit. Emission records the theorem digest and does not invoke Lean. Translation from JavaScript and correspondence of the formal model to ECMAScript remain trusted.

On the historical Web pair, 63 terminal returns matched and two rejection callbacks were identical. Ten handlers remained unsupported. All handlers at 59 of the 69 registrations passed the isolated check. Acorn reproduced the prefix ranges and hashes, and separate lexical analysis confirmed the 63 global references. The clipboard and cancellation examples illustrate why this leaves whole-file verification coverage unchanged.

## Changed producers

The optional `producer_probes` section groups paired registrations by their two resolved producer paths and declaration ranges. It includes only sites with both declarations resolved and different declaration digests. Use `runtime_path` and the two `calls` spans to join a registration to `async_probes` and `callback_checks`. An identical declaration can depend on changed code, so absence from this list provides no guarantee.

```sh
jq '.producer_probes.pairs[] | {producer: .producers[0].name, callers: [.registrations[].runtime_path], observation, diagnostic}' report.json
jq '.producer_probes.iteration_replay.cases[] | select(.guarded and .scenario == "immediate")' report.json
```

The section always reports `INCONCLUSIVE`. There is no change to exit codes or verification coverage. The existing async scan limits and truncation indicators apply. Each distinct pair gets one analysis on the same comparison module bytes, checked against the recorded module digests. Only direct async function exports are analyzed. A null observation has a diagnostic. Each non-null `fulfillment_guards` span identifies the test of a leading `if (parameter)` in the fulfillment handler. Oxc must resolve it to the first plain parameter with no redeclarations or writes. The caller might supply a different value or never run that handler.

### Clipboard host model

For single-function modules with a unary async export, the Rust interpreter calls each side with the string `"sample"`. At least one completed path must read the unbound global navigator's clipboard. It tries three stable host configurations.

| Scenario | Clipboard                                                   |
| -------- | ----------------------------------------------------------- |
| missing  | The property is undefined.                                  |
| success  | An awaited writeText of the sample fulfills with undefined. |
| rejected | That write rejects and can enter an enclosing catch.        |

The model supplies a document with null active element and a body, a single inert textarea, an HTMLElement constructor and a successful legacy copy command. It records write attempts, textarea creation, append, select, legacy copy and removal in order. Inert attributes and field writes are unobserved. Reads of those written fields are unsupported. The result comparison requires two fulfilled booleans. `different` compares those booleans and the recorded event sequences. This experiment does not compare clipboard contents, focus, DOM state, argument conversion, permissions or scheduling.

The interpreter follows Oxc bindings for simple parameters and constants. It handles selected primitive expressions, static properties, direct modeled calls, blocks, if, return and [try completion](https://tc39.es/ecma262/#sec-try-statement) including finally. Awaited writes use the fixed outcome with no intervening changes to state. A reached unknown operation, uncaught rejection, unsupported completion, more than 512 steps or depth above 32 excludes the scenario. An unsupported operation cannot be caught or overridden by a finally return. Partial results list `unsupported_scenarios`. A missed path gives no evidence of agreement. The CLI executes no candidate source.

### Loop scheduling

An iteration observation identifies a synchronous `for` or `for…of` statement replaced at the same top-level statement index by a for-await-of statement with matching Oxc body content. The matcher requires a unique such pair. This gives a place to inspect, with no guarantee that loop bounds, bindings, evaluation or iteration count match. If both bodies start with a direct call to `parameter.throwIfAborted()` on the same stable parameter index, the report includes its zero-based index and the call ranges. Method spelling alone cannot establish AbortSignal behavior.

Under [ForIn/OfBodyEvaluation](https://tc39.es/ecma262/#sec-runtime-semantics-forin-div-ofbodyevaluation-lhs-stmt-iterator-lhskind-labelset), asynchronous iteration awaits the next iterator result before entering the body. The fixed [Node experiment](../../parity-cli/src/app/emission/iteration.js.fixture) compares one ordinary iteration with one value yielded by an async generator. It starts at loop entry. It logs entry, optionally checks a real abort signal, starts work, awaits the item and logs completion. The driver records return, requests no cancellation, immediate cancellation or microtask cancellation, then waits for settlement. This is one shared synthetic experiment per report under the same Node restrictions as the registration worker. It receives no source data. A missing or failed worker reports a diagnostic and no cases. A process timeout is reported separately.

The Web comparison above found six changed producer pairs at nine registrations. Four handlers tested the clipboard result. Missing and rejected writes produced true through legacy fallback on the original and false on the candidate in this host model. Successful writes matched. Four loop pairs appeared in Base64 encoding, hashing, audio processing and image redaction. Only the first had the paired abort check. The remaining video producer was outside both models. All these modules remain unresolved.

## Batch iteration at export entry

`emission --runtime` also looks for a batch migration in an exported async function. The optional `batch_checks` section asks whether an isolated caller can distinguish the two declarations. This scan is independent of `.then` registrations and runs on the actual emitted bytes before normalization.

```sh
jq '.batch_checks.entries[]? | [.runtime_path, .site.export, .site.input, .counterexample]' report.json
target/release/parity verify-proof crates/parity-core/proofs/BatchEntry.lean
```

In the historical Web comparison above, 45 changed modules mentioned `processBatch` and `await`. Four modules supported five entry comparisons. The observer logs its argument and throws a fresh sentinel. Its deliberate throw keeps execution within the validated prefix.

| Direct call                                           | Original                                                                           | Batched                                                                                              |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `readPageBoxes`, `readPageTexts`, `extractTextBlocks` | Calls the observer with 1 before returning a promise. Await observes the sentinel. | Returns a promise first. Immediate cancellation skips the observer. Await observes the abort reason. |
| `findRedactions`, `exportImagesAsZip`                 | Calls the observer with 1 before returning a promise.                              | Returns a promise before calling the observer with 1. Both promises reject with the sentinel.        |

For example, a direct caller can supply `readPageBoxes` with a one-page document and a real signal. The same input construction applies independently to each implementation.

```js
const controller = new AbortController();
const sentinel = Symbol();
const log = [];
const document = {
  numPages: 1,
  getPage(n) {
    log.push(n);
    throw sentinel;
  },
};
const pending = readPageBoxes(document, controller.signal);
log.push("returned");
controller.abort();
try {
  await pending;
} catch (error) {
  log.push(
    error === sentinel ? "observer" : error === controller.signal.reason ? "abort" : "other",
  );
}
```

### Matching and evidence

- Pair direct, stable, named async exports of the same name and arity with up to eight plain parameters. Ignore TypeScript annotations. Exclude generators, default arguments, rest, directives, references to `eval` and prefix operations other than simple empty array constants. Oxc resolution ties each consumed binding to its declaration, including the loop variable. The recorded `prefixes` contain half-open UTF-8 byte ranges into the two emitted modules.
- Match synchronous `for…of` over a parameter or a counted `let` loop testing `i < doc.numPages` from zero or `i <= doc.numPages` from one. The candidate uses `for await…of` with a direct named import of `processBatch` over that parameter or the corresponding imported `range(0, doc.numPages)` or `range(1, doc.numPages + 1)`. Follow the actual import through unambiguous relative resolution, including aliases. Require the [pinned provider](../../parity-core/src/frontend/continuations/batch.js.fixture) byte for byte. A provider edit requires review. Helper spellings alone cannot establish runtime behavior.
- The first operation after an optional direct `signal.throwIfAborted()` invokes a distinct parameter or the document's `getPage`. It must be a direct expression statement or the operand of an awaited constant initializer. The argument is the loop variable, plus one for zero-based indexes. The input plan supplies `[1]` for `items` and a document with `numPages: 1` otherwise. A null `callback_parameter` selects the document method. A null `signal_parameter` omits cancellation. Parameter indices are zero-based. Other arguments are undefined. Neither the loop update nor subsequent body statements execute on this input.
- [Async function evaluation](https://tc39.es/ecma262/#sec-async-functions-abstract-operations-async-function-start) begins synchronously. A direct throw rejects the async function's promise. The original reaches the observer before returning. [Asynchronous iteration](https://tc39.es/ecma262/#sec-runtime-semantics-forin-div-ofbodyevaluation-lhs-stmt-iterator-lhskind-labelset) awaits the iterator result before the first body execution, including when the item is an ordinary number. The caller can abort during this gap. The report records observed rejection identity after awaiting each promise, separately from the synchronous return event.
- The Rust forecast must agree with [fixed Node replay](../../parity-cli/src/app/emission/batch.js.fixture) on every entry at both 0 and 16 ms of simulated clock advance. This exercises immediate and timer-backed yields. The worker receives input plans only and uses the bundled helper. It never imports the candidate. The existing probe limits apply. Replay disagreement, failure or timeout cannot establish a difference. The scan schedules at most 128 prefiltered modules, 64 pairs and five seconds of frontend work. Missing or truncated results give no assurance about other exports.
- `NOT_EQUIVALENT` here concerns the isolated export calls under initialized ESM bindings and standard host and realm assumptions. Whole-file status, application coverage, real caller reachability, initialization and UI effects remain separate. The [Lean theorem](../proofs/BatchEntry.lean) proves that execution of the abstract schedule agrees with the forecast and that the traces differ for either guard choice and any finite number of silent steps after return. The standalone `PROVEN_EQUIVALENT` compares the forecast with that schedule. It does not compare the JavaScript programs. TypeScript, Oxc, the prefix matcher, ECMAScript correspondence and concrete replay remain trusted.

### Replaying the emitted module graphs

Under the default model, `async_iteration_replay` can establish a concrete difference after a complete `batch_checks` prediction. A diagnostic or forecast alone leaves the change open. The rule follows the pinned [ECMA-262 index](../conformance/specification-index.json).

1. [InnerModuleEvaluation](https://tc39.es/ecma262/#sec-innermoduleevaluation) evaluates dependencies before the body in the supported acyclic graph. Resolve named imports, including transitive ones, in request order. Allow at most nine distinct modules, eight requests per local module, 8,192 syntax units per local file and 1 MiB for the full worker request. Reject missing, ambiguous, cyclic and multiply named local files, top-level await and unrecognized initialization. Load the raw bytes in postorder in a fresh QuickJS Wasm context with no guest filesystem, network or general module loader. A failed link cannot produce evidence.
2. Permit inert literal data, functions, regex literals and at most eight unshadowed word segmenter constructions. Node allocates each `Intl.Segmenter` with fixed arguments. QuickJS receives an opaque handle. The validated prefix never uses a segmenter. This models allocation only. The sole supported package binding is the SHA-256 pinned browser ESM of fflate 0.8.3 from the trusted workspace install. An absent or changed package blocks replay for that graph. These are explicit host choices. ECMAScript leaves package lookup, wall clocks and timers to the host.
3. Invoke each discovered export directly with the recorded positional input. [AsyncBlockStart](https://tc39.es/ecma262/#sec-asyncblockstart) begins before the promise returns. [AsyncGeneratorResume](https://tc39.es/ecma262/#sec-asyncgeneratorresume), [yield](https://tc39.es/ecma262/#sec-asyncgeneratoryield) and [Await](https://tc39.es/ecma262/#await) introduce suspension. The guest cancels immediately after return when requested, using a frozen object whose `throwIfAborted` throws a private symbol. The observer throws a different private symbol. Check exact identity on rejection, including [AsyncIteratorClose](https://tc39.es/ecma262/#sec-asynciteratorclose) after abrupt completion. A separate [Node and Bun suite](../../parity-cli/applications/batch_cases.py) uses real AbortSignals on reviewed fixtures.
4. Run six fresh guests per export. The outer index of `replay.cases[].traces` selects the original, candidate or original root with candidate dependencies. The inner index selects a clock delta of zero or 16 ms. Drain at most 64 jobs, run the one expected timer on the delayed path, then drain at most 64 more jobs. Reject leftover jobs, a missing settlement, clock disagreement, budget exhaustion or any mismatch with the prediction. The control must reproduce the original observations. This checks whether changing dependencies alone accounts for the observed difference.
5. Require all matched exports in the module to confirm. A module counts once regardless of the number of exports. `replay.graphs` records module IDs, paths and raw hashes, with the root last. Each case references a zero-based `batch_checks.entries` index. The receipt binds the confirmed rows, worker and engine. Reproduce the report from trusted inputs to check the dependency bytes. The gate cannot authenticate an arbitrary saved report.

For independent engine conformance checks, use the pinned Test262 [for-await-of tests](https://github.com/tc39/test262/tree/a0d14da652463c0e3f2c8503d0f164a39ba6787d/test/language/statements/for-await-of). The three `ticks-with-*-iter-resolved-promise-and-constructor-lookup*.js` cases exercise scheduling and constructor reads. The two `iterator-close-throw-get-method-*.js` cases exercise preservation of the incoming throw. Compare with `iterator-close-non-throw-get-method-abrupt.js` where the close error wins. These check the engines independently of Parity’s recognizer. The recognizer currently requires the pinned generator for its deferred path.

Only `NOT_EQUIVALENT` is available through this path. A witness concerns one direct call under the recorded host contract. It says nothing about which user actions reach the call, browser paint, React commits, native AbortSignal branding or other event schedules. The isolated worker, its host bridges and QuickJS implementation are trusted. The Lean schedule result above remains separate.

## Batch effects in React callers

Which export differences could reach a page request from a component? `batch_effects` follows successful `batch_checks` comparisons into direct callers, including unchanged modules. It reports conditional traces. A separate effect setup is considered for each row. A page request need never occur on initial mount.

```sh
target/release/parity emission --runtime --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web > report.json
jq '. as $r | .batch_effects.pairs[]? | [.link.component, .link.effect, $r.batch_checks.entries[.link.batch_index].site.export, .schedules]' report.json
target/release/parity verify-proof crates/parity-core/proofs/BatchEffects.lean
```

For the historical comparison (exit 2, `UNSUPPORTED`), the three linked effects give twelve paired scenarios. `PdfToTextTool.extractText` and `PdfViewerTool.indexText` invoke progress setters. `PdfViewerTool.loadPageBoxes` only requests the page. The two unguarded exports from the preceding section have no such link.

| Setup and cleanup                                                          | Original                                   | Batched                                    |
| -------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------ |
| Fresh state, disabled indexing or already cached document where applicable | Guard exits                                | Guard exits                                |
| Ready, enabled and uncached. Cleanup before any microtask                  | Optional progress, request page 1, cleanup | Cleanup, abort at reader guard             |
| Same inputs. Cleanup after request                                         | Optional progress, request page 1, cleanup | Optional progress, request page 1, cleanup |

The `mount` row relies on the imported document hook starting with an empty `useState()`. Its final flag starts with `opened !== undefined && …` and the returned document is `undefined` on the false arm. Replaying that setup during [Strict Mode](https://react.dev/reference/react/StrictMode) cannot by itself give the ready-document counterexample. The other rows assume the indicated bindings at a committed registration. React [cleans up](https://react.dev/reference/react/useEffect) on unmount and before setup with changed dependencies. Whether a particular user action causes cleanup in this window remains open.

### Checking the connection

- Pair a named effect by exported component, effect name, reader index and guard shape. Follow the document from the destructured hook result through the guard, dependency array, worker launch and awaited reader. Match an optional `useRef(undefined)` cache and `useState(false)` enable flag. Require the worker to pass the new controller's signal and the returned cleanup to abort that same controller. A progress function must call the matching state setter with the worker's document and the reader's page number. The reader must reach `await document.getPage(page)` directly or immediately after reporting progress.
- `link.sites` holds original and candidate half-open UTF-8 byte ranges into the emitted caller under `runtime_path`. Read `document_hook` ranges in its own `path` and `page_request` in the reader selected by zero-based `batch_index`. Check each against its recorded SHA-256. The scans allow 64 prefiltered callers, 32 pairs, 32 top-level function-body expression statements per caller module, an 8,192-unit caller syntax budget and five seconds to schedule work. Skipped, unmatched and truncated sites confer no guarantees.
- The [fixed Node replay](../../parity-cli/src/app/emission/batch/effects.js.fixture) uses a single-page document whose request never settles. It executes validated plans at both clock advances, with the preceding probe limits. Disagreement with the Rust forecast withholds traces. A separate [React DOM test](../../parity-cli/applications/batch_effect_cases.py) runs a trusted compiled fixture with and without Strict Mode. It checks initial inactivity, request counts on immediate unmount and visible progress before late cleanup.
- [Lean](../proofs/BatchEffects.lean) checks that the two abstract lists of event traces agree for any shared finite sequence of setups exactly when no active setup has immediate cleanup. This theorem assumes the event definitions and shared setup inputs. The CLI checks it separately. Emission trusts TypeScript, Oxc, import resolution, symbol and prefix checks, standard bindings, hook behavior, no interfering effects and the fixed replay. `INCONCLUSIVE` preserves the file verdict and coverage. It leaves reachability, state commits, subsequent fulfillment, rejection handlers and UI behavior unresolved.

## Imported metadata predicates

A changed async producer can depend on an edited predicate in another module. The optional `key_probes` section checks a specific expression in isolation. It is independent of the direct producer observations above. A producer can have a null direct observation and still have a linked expression witness.

```sh
jq '.key_probes.pairs[]? | select(.result.witness) | {producer: .producers[0].name, dependency: .providers[0].path, predicate: .sites[0].export, result: .result}' report.json
```

For example, in the historical Web comparison the `openVideo` producer checks the keys of `tags.raw ?? {}`. The original passes the imported `isLocationTag` directly to `some`. The candidate passes a function that forwards only its first parameter. In the predicate module the regular expression changed from `/xyz|loci|location|iso6709/i` to `/xyz|loci|location|iso6709/iu`. Parity generated the property name `"i\u017fo6709"` and observed false then true. The long s folds to s under Unicode-aware [Canonicalize](https://tc39.es/ecma262/#sec-runtime-semantics-canonicalize-ch). This witness leaves open whether a video library ever supplies such a tag.

### Matching and replay

1. Consider only changed producer declaration pairs found by the async scan, with `.some(` in each comparison module. Require one eligible call per producer with an unshadowed `Object.keys` receiver and matching argument syntax. Limit the search to calls with the producer as their nearest enclosing function. Syntax helps align the expressions. It cannot establish the same value at runtime.
2. Resolve the callback through Oxc references to a named relative import, directly or through an ordinary unary function expression whose entire body returns the imported function applied to its plain parameter. Require the same export and resolved path. Follow one import edge. Reject ambiguous resolution, writes, redeclarations and modules with references to eval.
3. Require a direct, synchronous unary function export whose only statement returns `/pattern/flags.test(parameter)`. Require changed regex text or flags, ASCII patterns up to 128 bytes and only flags from `imsu`. Both the forwarder and predicate ignore the additional index and array arguments supplied by [Array.prototype.some](https://tc39.es/ecma262/#sec-array.prototype.some). The matcher checks only these declarations. Other code in the modules and their initialization are outside the experiment.
4. Generate up to 256 keys with the [string probe corpus generator](string-probes.md). The fixed [Node worker](../../parity-cli/src/app/emission/keys.js.fixture) builds fresh null-prototype records with one own enumerable property equal to null, applies [Object.keys](https://tc39.es/ecma262/#sec-object.keys) and some, and repeats any difference before recording it. The record replaces the entire argument to Object.keys. The worker constructs regexes from validated data. It does not evaluate module source or execute imports.

`producers` identifies the matched declarations. In each producer file, `sites` gives the complete call, the local identifier reference and the named import specifier. In each predicate file, `providers` gives the declaration and literal. These are half-open UTF-8 ranges in the same comparison modules used by the async matcher. `ir_sha256` binds compact serialization of the two sites, providers and generated inputs. `input_count` counts generated keys. `result.completed` counts keys tested through the first difference. A null witness means no difference was found in the sample. No module, async call or application verdict follows. The section remains `INCONCLUSIVE` on success and never changes coverage.

Use only under the recorded import and intrinsic assumptions. The parent scan's truncation, site limits and 8,192-unit parser budget apply. This worker additionally limits work to 32 pairs and 512 KiB of serialized input. Check `truncated` for an incomplete batch. The subprocess uses the string worker limits, including four CPU seconds and a five-second wall timeout. `replay_ms` covers the worker phase. Worker failures leave all results absent and carry a diagnostic. Timeouts report `TIMEOUT`.

## From metadata to a conditional JSX element

When a key replay finds a difference, `render_paths` can project the two observed Booleans through state and props. The question is narrowly defined. If both values reach the indicated conditional, which side selects the JSX element and which selects null?

```sh
jq '. as $r | .render_paths.paths[]? | select(.traces) | {key: $r.key_probes.pairs[.key_pair].result.witness.key, caller, child: .traces[0].owner.target, element: .traces[0].view.element, included}' report.json
```

The Web case above gives `[false, true]` for the `IosSwitchRow` in `VideoDetailsSection`. The source chain is the `info.hasLocation` field in the object returned by `openVideo`, the `setOpened(video)` call in `VideoWorkspace`, the `info` prop and the child's conditional. Cleanup can cause the handler to dispose the video and return **before** the setter. Inspect `owner.early_exits` before drawing conclusions about the UI. The CLI never mounts a component or imports application code.

### Reading and reproducing a path

- `key_pair` indexes `key_probes.pairs` from zero. `caller` and `calls` identify the registration in `async_probes`. One changed producer can feed multiple callers. Each attempted registration has either paired traces or a diagnostic. All pairs are in original and candidate order. Compare these links and module digests with fresh output before trusting a saved report. Schema validation checks structure alone.
- `output` locates the Boolean field expression and the returned reference to its containing record in the producer. The record must be a local constant object and the result a direct object return at the end of the function or a try block without finally. The matcher rejects computed fields, spreads, getters, setters, duplicate keys and prototype setters in the selected objects.
- `owner` locates a named component, a direct React [useEffect](https://react.dev/reference/react/useEffect) registration, its ordinary callback and a [useState](https://react.dev/reference/react/useState) pair. The first operation after up to eight early return guards must call the unique setter with the first callback parameter. A direct object binding reads the same record from state and passes it through an ordinary prop to a named relative import. The handler guards are recorded without interpreting their conditions. Other control flow, including effect and parent render guards, is outside the analysis.
- `view` locates the child's prop binding, test and descriptor. The matcher follows JSX runtime calls and child arrays from the final return. It requires a direct field test or its logical negation with a JSX call and a null literal on opposite branches. It pairs the same host tag or relative import path and export. The latter identifies an import request only. The leaf implementation and the rest of the tree are unrestricted. All byte ranges are half-open UTF-8 offsets into comparison modules. Use the producer digest, `owner.sha256` and `view.sha256` respectively.
- `view.when` is the field value selecting the element. For each side `included` is equality of that side's witness Boolean and its own `when`. Inverting one test can make both selections agree despite different witness values. Agreement gives no guarantee about props, child behavior, sibling elements, effects or future updates.

This diagnostic is always `INCONCLUSIVE`. It assumes initialized stable imports, ordinary React behavior, successful fulfillment, a live handler, a committed update and a render that passes the exact value to the selected child. Oxc binding checks reject reassignment and direct assignment, update or delete through tracked record references. Alias writes, helper effects, intervening failures, scheduling, cancellation, reachability and host behavior are unproved. Even a successful match may describe an impossible path. The CLI attempts at most 32 witnessed registrations with the parent syntax budget per module. Check truncation in this section and both upstream scans. Worker failure or a null witness provides no Boolean pair to project.

The [application test](../../parity-cli/applications/producer_cases.py) compiles trusted examples independently and mounts them in React StrictMode with jsdom. It checks cancelled and committed callbacks, input controls and the resulting button presence. This is a differential test of the projection on those fixtures. It contributes no application verification credit.
