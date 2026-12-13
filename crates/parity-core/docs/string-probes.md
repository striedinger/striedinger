# Detecting changes to string handling

```sh
target/release/parity emission --runtime --against main --root apps/web > report.json
jq '.string_probes.files[] | .runtime_path as $path | .entries[]? | select(.status == "NOT_EQUIVALENT") | {path: $path, name, counterexamples}' report.json
```

The [runtime emission check](emission.md) automatically tries concrete primitive strings and flat string records on unresolved pairs of emitted modules. Inspect `string_probes` even when the enclosing command exits 2. Its evidence is separate from structural and solver coverage. No function names or assumed TypeScript parameter types are required.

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

The results describe direct calls to freshly initialized exports. A caller might constrain the input, transform it or ignore the output. Use a separate integration test to establish caller impact.

## Execution boundary

1. Only paired modules with an `UNSUPPORTED` selector comparison and an emitted `.test(`, `.startsWith(`, `.endsWith(`, `.includes(` or backtick on either side are considered. At least one side must lower a regex test, string search or untagged template. Oxc checks emitted strict ESM including regex syntax. Lowering requires closed modules containing function declarations, empty statements and optional `const` regex declarations. Imports, other initialization and directives block this pass.
2. Pair named unary function exports. Require ordinary synchronous declarations and one plain parameter. Resolve each local and helper reference to its declaration using Oxc. Each call has fresh local slots indexed by declaration start byte. Only matching direct functions and ordinary non-stateful regex calls are interpreted. A read of an uninitialized or unknown slot stops that input.
3. The typed instruction set supports local constants, blocks, branches, returns, local unary calls, Boolean negation, short-circuit operators, strict equality, conditional expressions, static record reads, primitive string trim and search, regex test, `Number.NaN` and `Number.isNaN`. Inputs can be records. Completed return values are strings, booleans, null, undefined and NaN. An unsupported operation produces a stop instruction. Reaching one on either side discards the entire pair of calls for that input. Untaken branches remain lazy. A throw, effect, unsupported coercion or exhausted instruction budget cannot substitute for a return value.
4. Generate strings from literal string search arguments, literal pattern words and simple paths through Oxc's regex AST, including alternatives, ranges, escapes and quantified terms. For case-insensitive patterns, also try replacing each ASCII s or k (either case) with long s or the Kelvin sign. Reserve room for fixed seeds including supplementary characters, whitespace and simple controls. Each of sixteen path attempts visits up to 128 terms at depth below 12, repeats at most 32 times per quantifier and produces at most 32 UTF-8 bytes. A sample need not match its pattern. Only the runtime decides whether it matches. Try the selected samples by increasing UTF-8 byte length, breaking ties lexicographically. This deterministic corpus is incomplete. It never establishes equivalence, even for a short regex.
5. Send a bounded JSON batch to a fixed Node interpreter using standard unmodified intrinsics. It receives patterns as data for `new RegExp` and never evaluates application source. The driver compares primitive results with `Object.is` and reruns a differing input before recording it. For a completed export entry, `completed` counts pairs of normal results including the first difference, and `skipped` counts attempted inputs without two supported completions. A search stops at the first difference per export.

### Records and string search

For each paired export, follow statically resolved unary calls on both sides, visiting each function once. Take the sorted union of lowered dot property names, each up to 128 UTF-8 bytes. With one to four distinct names, try additional records after the primitive strings. Assign the empty string to every field, then try each nonempty sample in one field at a time and in all fields together. Stop after 256 records per export or the first difference. A wider or empty field set disables record generation for that export. This is a search heuristic. A static read supplies a possible key and never establishes a type or an application precondition.

Every generated record is frozen, has a null prototype and has only own enumerable string data properties. To replay a parsed `string_record` argument in trusted code use `Object.freeze(Object.assign(Object.create(null), argument.payload))`. Parse the JSON first so that `__proto__` is an ordinary key. The interpreter checks the receiver against the generated input and requires an own property. See ECMA-262 [ordinary object internal methods](https://tc39.es/ecma262/#sec-ordinary-object-internal-methods-and-internal-slots) and [Object.freeze](https://tc39.es/ecma262/#sec-object.freeze). Getters, proxies, computed reads, writes, returning the record and coercing it to a string stop a path. Nested reads cannot traverse a string field.

[String.prototype.startsWith](https://tc39.es/ecma262/#sec-string.prototype.startswith), [endsWith](https://tc39.es/ecma262/#sec-string.prototype.endswith) and [includes](https://tc39.es/ecma262/#sec-string.prototype.includes) require a primitive string receiver and one primitive string argument. The fixed interpreter uses the standard intrinsics, including their default positions and UTF-16 semantics. It never calls a method taken from an input object.

### String construction

[Untagged template literals](https://tc39.es/ecma262/#sec-template-literals-runtime-semantics-evaluation) use Oxc's cooked segments. The interpreter evaluates and converts each substitution to a string before evaluating the next. For [binary `+`](https://tc39.es/ecma262/#sec-addition-operator-plus), both operands must be supported primitives and at least one must already be a string. Both are evaluated left to right before conversion. On this domain the standard `String` function agrees with `ToString`. The interpreter never calls an application binding named `String`.

Tagged templates, lone surrogates in cooked segments, object coercion and numeric addition stop a path. Limit each template to 16 substitutions and each cooked segment to 256 UTF-8 bytes. Each concatenation or interpolation must fit in 256 UTF-16 code units, including intermediate results.

## Reading and reproducing evidence

The [runtime schema](../../parity-cli/runtime.schema.json) accepts legacy `parity.string-probes.v1` results and the current `parity.string-probes.v2` section. V2 adds `string_record` input witnesses and a `records` object on each entry. Its `fields` list identifies the generated shape and `attempted` counts record attempts, including skipped ones. `completed` and `skipped` count all inputs. Rerun with the same Git trees, CLI, compiler, Node version and assumptions. The interpreter digest binds the trusted JS driver. The IR digest hashes the compact serialized Rust probe for that module, including both modules, export list and input corpus. Source spans are half-open UTF-8 byte ranges in the original emitted modules. Tagged values distinguish Booleans from strings. NaN uses the canonical hex payload `7ff8000000000000` for SameValue comparison.

- `NOT_EQUIVALENT` here identifies a concrete difference on at least one direct unary export. It leaves the surrounding unresolved module and aggregate verification status unchanged.
- Per-export `TESTED_ONLY` means some pairs completed and no difference was found. `UNSUPPORTED` means no pair completed. An overall probe status of `INCONCLUSIVE` grants no credit. Check diagnostics for worker failures and `truncated` for scheduling or batch limits.
- The trusted base includes Oxc parsing and symbol resolution, Parity lowering, the trusted tool search path, Linux process limits, the fixed JS interpreter, V8 regex semantics and Unicode tables. No SMT or Lean claim follows from this pass. CI independently compiles trusted fixtures, checks the reported declaration spans and runs the witnesses against the emitted functions on Node and Bun.

Each module has a limit of 8,192 syntax units and 32 functions. Patterns are ASCII with at most 128 bytes and flags from `imsu`. The pass tracks at most 32 patterns per module. Global and sticky flags are excluded because `lastIndex` is observable state. Expression and statement nesting limits are 24 and 12 respectively. A batch covers up to 32 module pairs and 512 KiB of IR with a 10-second scheduling deadline. Each module pair receives up to 256 strings and each export up to 256 additional records, with 512 instructions and eight call frames per side per attempt. The Node worker uses permission mode with no filesystem grants, cleared environment except PATH, disabled string code generation and interpreted regexes. It has a 64 MiB old-space limit, 4 GiB address space, four CPU seconds and a five-second wall timeout. A failed worker invalidates the batch. These limits do not protect against vulnerabilities in the trusted runtime.
