# Detecting changes to string handling

```sh
target/release/parity emission --runtime --against main --root apps/web > report.json
jq '.string_probes.files[] | .runtime_path as $path | .entries[]? | select(.status == "NOT_EQUIVALENT") | {path: $path, name, counterexamples}' report.json
```

The [runtime emission check](emission.md) automatically tries concrete primitive strings and flat string records on unresolved pairs of emitted modules. Inspect `string_probes` even when the enclosing command exits 2. Its results can trigger a separate raw module replay with the default runtime profile. No function names or assumed TypeScript parameter types are required.

## Web counterexamples

The Web data tools changed `/^false$/i` to `/^false$/iu`. The string `"fal\u017fe"` contains the long s character ſ. In Unicode mode, case-insensitive matching uses simple or common Unicode folding, which maps ſ to s. Legacy case-insensitive matching prevents a non-ASCII character from being converted to an ASCII character in this way. See ECMA-262 [Canonicalize](https://tc39.es/ecma262/#sec-runtime-semantics-canonicalize-ch), [RegExpBuiltinExec](https://tc39.es/ecma262/#sec-regexpbuiltinexec) and [RegExp.prototype.test](https://tc39.es/ecma262/#sec-regexp.prototype.test).

For the Web tree at `c67459fc59bb23edbadb230d3e4129dc9e45e2db` compared to `7a3cf79aa607462cf73782ca5bc2a707d70b080a`, Parity found the following export-level witnesses on that input.

| Function in `data/shared/infer-cell-value.ts` | Original   | Candidate   |
| --------------------------------------------- | ---------- | ----------- |
| `classifyCell`                                | `"string"` | `"boolean"` |
| `inferCellValue`                              | `"falſe"`  | `false`     |

The same comparison changed the URL scheme guard in `utilities/qr-generator/qr-payloads.ts` from `/^[a-z][a-z\d+.-]*:/i` to `/^[a-z][a-z\d+.-]*:/iu`. Parity generated `"ſ:"` from the range and delimiter. The old `normalizeLink` returned `"https://ſ:"` via a template literal. The new guard accepts the input and returns `"ſ:"`. A separate replay of both revisions on Node and Bun also found this difference in `buildQrPayload("url", { ...initialQrFields, url: "ſ:" }).payload`.

The image filter in `images/batch-shared/is-image-file.ts` tests the MIME type before checking the filename extension. The same migration added `u` to its case-insensitive extension regex. Parity generated this argument and found a change from `false` to `true`.

```json
{ "kind": "string_record", "payload": { "name": ".ſvg", "type": "" } }
```

In a separate replay, Node and Bun agreed both on the reported data record and on `new File([], ".ſvg", { type: "" })`. An `image/png` type made the first condition true on both sides, masking the difference. The interpreter does not implement `File`, image decoding or React state.

The text encoder changed `/[a-z]/gi` to `/[a-z]/giu`. The candidate includes ſ and K in ROT13. The generated export witness is `rot13("ſ")`, which changes from "ſ" to "n". Applying the candidate again gives "a". See the [production check](../../parity-cli/applications/README.md#production-text-encoder-check) for the browser actions and separate conditional repair.

## Confirm a module difference

Use a trusted Linux x86-64 checkout with Node 26.13.1, the pinned pnpm workspace dependencies (including root dev dependencies), and a CLI built from that checkout. The ordinary command needs no extra flags.

```sh
mkdir -p /tmp/parity-cell/before /tmp/parity-cell/after
echo 'export function cell(s: string) {return /^false$/i.test(s) ? false : s}' > /tmp/parity-cell/before/cell.ts
echo 'export function cell(s: string) {return /^false$/iu.test(s) ? false : s}' > /tmp/parity-cell/after/cell.ts
target/release/parity emission --runtime /tmp/parity-cell/before /tmp/parity-cell/after > /tmp/parity-cell.json
```

Expect exit 1. Inspect the returned evidence with

```sh
jq '. as $r | .changes[] | select(.method=="string_replay") | .replay as $p | $p.entries[] as $i | $r.string_probes.files[$p.file].entries[$i] | {name,counterexamples}' /tmp/parity-cell.json
```

The Rust CLI uses two execution paths for direct unary exports.

1. Oxc and the Node interpreter search for a concrete input and predict two distinct primitive results using the restricted IR below. This is the diagnostic stage.
2. The [native verifier](../../parity-cli/src/app/emission/replay.rs) requires an unresolved, paired module and rehashes both emitted sources. The [trusted worker](../../parity-cli/src/app/emission/replay.mts) runs each complete emitted module in a fresh QuickJS runtime, calls the named export with undefined `this`, and uses [SameValue](https://tc39.es/ecma262/#sec-samevalue) inside the guest to check its actual return against that side's prediction. It constructs values before module evaluation, including frozen null-prototype records with own data fields. It never appends a driver to the emitted text. Embedded NUL in module source and non-ASCII export identifiers are declined.

Both sides of every reported difference must match before any file changes status. Each changed file counts once, including files with several differing exports. `changes[].replay.file` and `entries` index the zero-based probe arrays. The nested `selector_evidence` keeps the selector pass's original result. The aggregate and route inventory include confirmed module differences. If other files remain unresolved the aggregate still blocks with exit 2. A matching sample never establishes equivalence. Missing dependencies, exceptions, invalid results, a failed cross-check or a resource limit leave the affected files unresolved. Explicit assumption profiles retain diagnostic probes alone. In particular, this engine has no attestation of the requested Unicode 17 runtime profile.

**Trust and isolation.** The MIT-licensed [QuickJS WebAssembly build](https://github.com/justjake/quickjs-emscripten) wraps [QuickJS f1139494](https://github.com/bellard/quickjs/commit/f1139494d18a2053630c5ed3384a42bb70db3c53) with quickjs-emscripten 0.32.0. The worker hashes the exact binary given to WebAssembly. The root lockfile pins the JS bindings and their integrity. An engine upgrade requires reviewing those bindings, the binary digest, runtime schema and conformance results. Trust extends to the tool search path, workspace packages, OS process limits, Node, the WebAssembly implementation and QuickJS semantics. This is concrete execution evidence. It does not prove that every engine or host makes the same observation.

The guest receives no module loader, exported host functions, filesystem, process, environment or network API. Only the trusted host reads the QuickJS packages. Node's permission mode is defense in depth. Untrusted module text is data to Node and executes only in the guest. Each batch has at most 64 witnesses, 1 MiB of serialized input, 5 seconds wall time, 4 CPU seconds, 4 GiB address space and 64 MiB of Node old space. Each side gets an 8 MiB QuickJS heap limit, 256 KiB stack limit and 128 interrupt checks. A timeout or incomplete batch cannot certify a difference. Guest memory limits do not include the whole WebAssembly instance.

On the pinned web comparison the five exports above settle four changed modules. Before [receiver dispatch replay](emission.md#observing-a-regexp-through-an-ordinary-receiver) the default native tally was 1,066 equivalent, eight different and 580 unresolved. Separate CSP replay brought that to ten different and 578 unresolved. These are direct module claims. A difference in `isImageFile` on a string record, for example, says nothing by itself about whether a file chooser accepts that name.

## Following witnesses into callers

When `string_probes` finds a differing export, `emission --runtime` also searches modules that may consume it. This includes unchanged files. A change in an imported binding can affect a caller even when its own emitted bytes are identical. The optional `string_consumers` report is always `INCONCLUSIVE`. It projects a concrete witness through an identified expression under stated assumptions and gives no application verification credit.

```sh
jq '.string_consumers.files[] | .runtime_path as $caller | .uses[] | [$caller, .pair.context, .observations]' report.json
```

Each use links to `string_probes.files[file].entries[entry].counterexamples[0]` using zero-based indices. Compare `pair.provider` and `pair.export` against that entry. The caller's `comparison_sha256` identifies the two runtime comparison modules after any reported normalization. `sites` gives original and candidate locations in those bytes. `binding` is the byte offset of the local import name. `reference` and `expression` are half-open UTF-8 byte ranges of the use and the observed syntax. For a push the latter spans both statements, and for a tagged return it spans the first case. For a switch argument it spans the selected case.

Oxc resolves named imports and local references. Requests use relative ESM resolution with exact JS or MJS paths, or unambiguous extensionless JS files or directory indexes. The matcher rejects modules referencing `eval`, writes to the import and duplicate matches for a provider, export, enclosing function name, operand and operation. The operand is a bound name or one static field read. Matching names do not prove matching runtime bindings, inputs or control flow. Independent guard values and ordinary, effect-free property reads are assumptions. Some fixed arguments are rejected syntactically. There is no general reachability or alias analysis.

| Operation         | What is compared                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conditional`     | A gate chooses the imported call or the same input binding. Report both enabled and disabled controls.                                                                                                                                                                                                                                                                                        |
| `equals`          | [Strict equality](https://tc39.es/ecma262/#sec-isstrictlyequal) with the same literal string on the right.                                                                                                                                                                                                                                                                                    |
| `filter`, `map`   | Dense singleton [filter](https://tc39.es/ecma262/#sec-array.prototype.filter) or [map](https://tc39.es/ecma262/#sec-array.prototype.map) results. A direct callback or an ordinary function returning the imported call on its sole parameter qualifies. `forwarded` records the latter. Assume standard arrays and species, no callback observation of additional arguments and no mutation. |
| `push_argument`   | The argument passed to `push` immediately after storing the imported call result in a constant. No assertion about later array contents.                                                                                                                                                                                                                                                      |
| `tagged_return`   | A synchronous exported function switches on parameter one. A matching first string case calls the import on an own field of parameter two and returns a tagged record selected by [truthiness](https://tc39.es/ecma262/#sec-toboolean) of the local result. Supply the indicated case and a fresh record containing the witness in the indicated field.                                       |
| `switch_argument` | A synchronous export ends in a switch on its second parameter. In the selected string arm it returns an imported wrapper applied to the provider on its first parameter. Compare only the argument reaching the wrapper. The wrapper import request and name identify the expression. Earlier statements, reachability and the wrapper result are outside the projection.                     |

`values` lists the two projected observations. `different` compares primitive values, array elements and own fields, excluding identity and property order. Only boolean or string provider results qualify. No caller source is executed. Failure to find a match gives no safety information. The scan takes up to 32 differing exports and 256 caller pairs with literal import and export-name text in the original. Escaped spellings may be missed. Each module has the 64 KiB and 8,192 syntax unit bounds with at most 64 distinct matching contexts. The scan stops scheduling after five seconds or 128 reported pairs. `skipped` counts failed module pairs or unsupported witness values. `truncated` indicates an outer budget limit.

### Historical Web comparison

The five witnesses above linked to nine expressions in eight modules. The eleven local observations include controls.

- `buildQrPayload("url", {url: "ſ:"})` returns ready records with different payloads. In a separate replay the project's `uqr` encoder at error correction M and border 4 produced two matrices. Rasterizing their square modules and decoding with `jsQR` recovered `https://ſ:` and `ſ:` respectively.
- The CSV and XML conversion gates pass through `"falſe"` when inference is disabled. When enabled the original yields a string and the candidate yields boolean false. The analyzer pushes different column kinds, and the chart maps different kinds. Both chart comparisons against `"date"` still produce false.
- In the ROT13 case of `runTextCodec` the argument to `succeed` changes from "ſ" to "n". An independent browser run tests the path from the English text encoder.
- On the single record `{name: ".ſvg", type: ""}` the image filter changes from an empty array to a one-element array. With a second PNG and one free slot, the first file eligible for decoding can change. Decoding and UI state remain outside this model.

The [integration test](../../parity-cli/applications/consumer_cases.py) compiles trusted fixtures independently with TypeScript and replays the projected values on Node and Bun. The QR decoding and two-file controls are separate experiments. No end-to-end browser or framework guarantee follows.

## Execution boundary

1. Only paired modules with an `UNSUPPORTED` selector comparison and an emitted `?.`, `??`, `.exec(`, `.replaceAll(`, `.test(`, `.startsWith(`, `.endsWith(`, `.includes(` or backtick on either side are considered. At least one side must lower optional access, coalescing, a regex replacement, test or exec call, string search or untagged template. Oxc checks emitted strict ESM including regex syntax. Lowering requires closed modules containing function declarations, empty statements and optional `const` regex declarations. Imports, other initialization and directives block this pass.
2. Pair named unary function exports. Require ordinary synchronous declarations and one plain parameter. Resolve each local and helper reference to its declaration using Oxc. Each call has fresh local slots indexed by declaration start byte. Only matching direct functions and non-stateful regex tests and matches and fresh global replacements are interpreted. A read of an uninitialized or unknown slot stops that input.
3. The typed instruction set supports local constants, blocks, branches, returns, local unary calls, Boolean negation, short-circuit operators, strict equality, conditional expressions, statically keyed data reads, primitive string trim and search, regex test and exec, `Number.NaN` and `Number.isNaN`. Inputs can be records. Completed return values are strings, booleans, null, undefined and NaN. An unsupported operation produces a stop instruction. Reaching one on either side discards the entire pair of calls for that input. Untaken branches remain lazy. A throw, effect, unsupported coercion or exhausted instruction budget cannot substitute for a return value.
4. Generate strings from literal string search arguments, literal pattern words and simple paths through Oxc's regex AST, including alternatives, ranges, escapes and quantified terms. For case-insensitive patterns, also try replacing each ASCII s or k (either case) with long s or the Kelvin sign. Reserve room for fixed seeds including supplementary characters, whitespace and simple controls. Each of sixteen path attempts visits up to 128 terms at depth below 12, repeats at most 32 times per quantifier and produces at most 32 UTF-8 bytes. A sample need not match its pattern. Only the runtime decides whether it matches. Try the selected samples by increasing UTF-8 byte length, breaking ties lexicographically. This deterministic corpus is incomplete. It never establishes equivalence, even for a short regex.
5. Send a bounded JSON batch to a fixed Node interpreter using standard unmodified intrinsics. It receives patterns as data for `new RegExp` and never evaluates application source. The driver compares primitive results with `Object.is` and reruns a differing input before recording it. For a completed export entry, `completed` counts pairs of normal results including the first difference, and `skipped` counts attempted inputs without two supported completions. A search stops at the first difference per export.

### Property access and fallbacks

Consider changing `return /(a)?/.exec(x)?.[1] ?? "missing"` to `return /(a?)/.exec(x)?.[1] ?? "missing"`. With the empty input, both regular expressions match the empty string. The first leaves capture 1 undefined. The second sets capture 1 to the empty string. The first export returns `"missing"` and the second returns `""`. Replacing the fallback with `""` hides this particular difference. The verifier must observe the caller's own result.

The [pinned clauses](../conformance/specification-index.json) guide the interpreter.

- [RegExpBuiltinExec](https://tc39.es/ecma262/#sec-regexpbuiltinexec) produces null or a fresh match with own entries, including undefined captures. Non-global, non-sticky RegExp literals and stable module constants are supported. Match values can flow through locals, unary helpers, branches, templates and strict comparisons. A nonparticipating capture shadows any inherited entry. A missing own entry stops this path, since [OrdinaryGet](https://tc39.es/ecma262/#sec-ordinaryget) could follow the prototype or call a getter.
- The IR represents one [optional chain](https://tc39.es/ecma262/#sec-optional-chaining-evaluation) as a base expression and ordered property steps with individual optional bits. Each base is evaluated once. A nullish optional receiver yields undefined for the rest of that chain. Parentheses start a separate access. On null, `m?.groups.name` produces undefined and `(m?.groups).name` would throw. The latter path stops. Required reads must reach own data descriptors on generated records, match arrays or group objects. Supported keys are identifiers, nonempty string literals up to 128 UTF-8 bytes and integer literals from 0 through 65,535. Dynamic keys, calls within the chain and private fields are excluded.
- [Coalescing](https://tc39.es/ecma262/#sec-binary-logical-operators-runtime-semantics-evaluation) evaluates the right operand only for null or undefined. Strict inequality negates strict equality. Finite numeric literals and numeric fields such as match indices can feed comparisons. The witness format excludes numeric returns other than NaN and strings containing unpaired surrogates. Those results skip the input. [Direct match replay](emission.md#replaying-a-returned-regexp-match) separately supports raw UTF-16 units in a returned match array.

[CaptureProjection.lean](../proofs/CaptureProjection.lean) models an optional indexed read on supplied match entries and a constant string fallback. For an accepted read the supplied inherited value is immaterial. The fallback merges unequal captures exactly when one is undefined and the other equals the fallback. The [application suite](../../parity-cli/applications/property_cases.py) checks the pinned source digest and all four axiom reports. The theorems cover the abstract projection. Parsing, matching, lowering, actual prototype behavior, execution and replay remain trusted. CLI counterexamples remain concrete execution evidence.

### Records and string search

For each paired export, follow statically resolved unary calls on both sides, visiting each function once. Take the sorted union of initial property keys on identifier bases, each up to 128 UTF-8 bytes. With one to four distinct names, try additional records after the primitive strings. Assign the empty string to every field, then try each nonempty sample in one field at a time and in all fields together. Stop after 256 records per export or the first difference. A wider or empty field set disables record generation for that export. This is a search heuristic. A static read supplies a possible key and never establishes a type or an application precondition.

Every generated record is frozen, has a null prototype and has only own enumerable string data properties. To replay a parsed `string_record` argument in trusted code use `Object.freeze(Object.assign(Object.create(null), argument.payload))`. Parse the JSON first so that `__proto__` is an ordinary key. The interpreter checks the receiver against the generated input and requires an own property. See ECMA-262 [ordinary object internal methods](https://tc39.es/ecma262/#sec-ordinary-object-internal-methods-and-internal-slots) and [Object.freeze](https://tc39.es/ecma262/#sec-object.freeze). Getters, proxies, dynamic keys, writes, returning the record and coercing it to a string stop a path. Nested reads cannot traverse a string field.

[String.prototype.startsWith](https://tc39.es/ecma262/#sec-string.prototype.startswith), [endsWith](https://tc39.es/ecma262/#sec-string.prototype.endswith) and [includes](https://tc39.es/ecma262/#sec-string.prototype.includes) require a primitive string receiver and one primitive string argument. The fixed interpreter uses the standard intrinsics, including their default positions and UTF-16 semantics. It never calls a method taken from an input object.

### String construction

[Untagged template literals](https://tc39.es/ecma262/#sec-template-literals-runtime-semantics-evaluation) use Oxc's cooked segments. The interpreter evaluates and converts each substitution to a string before evaluating the next. For [binary `+`](https://tc39.es/ecma262/#sec-addition-operator-plus), both operands must be supported primitives and at least one must already be a string. Both are evaluated left to right before conversion. On this domain the standard `String` function agrees with `ToString`. The interpreter never calls an application binding named `String`.

Tagged templates, lone surrogates in cooked segments, object coercion and numeric addition outside a replacement callback stop a path. Limit each template to 16 substitutions and each cooked segment to 256 UTF-8 bytes. Each concatenation or interpolation must fit in 256 UTF-16 code units, including intermediate results.

### Global replacement

For [replaceAll](https://tc39.es/ecma262/#sec-string.prototype.replaceall), require a string, an inline global literal and an ordinary function expression with one plain parameter. Construct a fresh RegExp for each call. The fixed Node driver uses [@@replace](https://tc39.es/ecma262/#sec-regexp.prototype-%symbol.replace%) to choose the matches. It passes only the matched string into fresh locals. Reads of outer local slots and the arguments object stop the path. An unsupported callback body can remain unexecuted when there are no matches.

Only inside this callback, allow numeric addition, subtraction, remainder, `<=`, string `codePointAt` with a numeric index and unshadowed `String.fromCodePoint` with one scalar value. Use JS primitive operations. Require a string result for every callback and a well-formed output of at most 256 UTF-16 units. The callback consumes the same instruction and call-depth budgets as its caller. The [fixture](../../parity-cli/applications/rotation_cases.py) also compares match values, offsets, input strings, replacement results and abrupt completion on Node and Bun, including isolated surrogate code units.

## Reading and reproducing evidence

The [runtime schema](../../parity-cli/runtime.schema.json) accepts legacy `parity.string-probes.v1` results and the current `parity.string-probes.v2` section. V2 adds `string_record` input witnesses and a `records` object on each entry. Its `fields` list identifies the generated shape and `attempted` counts record attempts, including skipped ones. `completed` and `skipped` count all inputs. Rerun with the same Git trees, CLI, compiler, Node version and assumptions. A successful `parity.string-replay.v2` receipt binds the complete `string_probes.files` array with `witnesses_sha256` over compact UTF-8 JSON with sorted object keys. The schema accepts historical v1 receipts. The live gate requires v2. These hashes detect changes against a fresh trusted run. They do not authenticate a report against someone able to replace both payload and hashes. The interpreter digest binds the trusted JS driver. The IR digest hashes the compact serialized Rust probe for that module, including both modules, export list and input corpus. Source spans are half-open UTF-8 byte ranges in the original emitted modules. Tagged values distinguish Booleans from strings. NaN uses the canonical hex payload `7ff8000000000000` for SameValue comparison.

- `NOT_EQUIVALENT` here identifies a concrete difference on at least one direct unary export. Only a separate successful `string_replay` can turn this evidence into a module verdict.
- Per-export `TESTED_ONLY` means some pairs completed and no difference was found. `UNSUPPORTED` means no pair completed. An overall probe status of `INCONCLUSIVE` grants no credit. Check diagnostics for worker failures and `truncated` for scheduling or batch limits.
- The trusted base includes Oxc parsing and symbol resolution, Parity lowering, the trusted tool search path, Linux process limits, the fixed JS interpreter, V8 regex semantics and Unicode tables. No SMT or Lean claim follows from this pass. CI independently compiles trusted fixtures, checks the reported declaration spans and runs the witnesses against the emitted functions on Node and Bun.

Each module has a limit of 8,192 syntax units and 32 functions. Patterns are ASCII with at most 128 bytes and flags from `imsu` plus mandatory `g` for replacement. The pass tracks at most 32 patterns per module. For regex tests and exec calls global and sticky flags are excluded because `lastIndex` is observable state. Expression and statement nesting limits are 24 and 12 respectively. A batch covers up to 32 module pairs and 512 KiB of IR with a 10-second scheduling deadline. Each module pair receives up to 256 strings and each export up to 256 additional records, with 512 instructions and eight call frames per side per attempt. The Node worker uses permission mode with no filesystem grants, cleared environment except PATH, disabled string code generation and interpreted regexes. It has a 64 MiB old-space limit, 4 GiB address space, four CPU seconds and a five-second wall timeout. A failed worker invalidates the batch. These limits do not protect against vulnerabilities in the trusted runtime.
