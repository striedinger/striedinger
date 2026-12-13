# Checking application changes after TypeScript emission

Use this check when the artifact of interest is JavaScript produced by the fixed `isolated-esm-v1` profile. A type-only edit in a React component can disappear completely at runtime. A changed import may run code at module initialization. Parity compares the actual outputs of both compilations, including modules whose inputs did not change.

```sh
pnpm install --frozen-lockfile
cargo build --locked --release -p parity-cli
target/release/parity emission --against main --root apps/web > report.json
target/release/parity emission before/ after/ --format json
```

Install tools in a trusted checkout. Linux x86-64, executable temporary storage under `/tmp`, GNU timeout and util-linux prlimit under `/usr/bin` are required. The default compiler location comes from the build checkout's pnpm install. A relocated CLI can use an absolute `PARITY_TYPESCRIPT_LIB` path to the installed `@typescript/typescript-linux-x64/lib` directory. Both paths require the same SHA-256 pins. Have Z3 and Node available for [selector checks](changes.md). No function names, input annotations or user-supplied compiler options are required.

## How to read the result

The [report schema](../../parity-cli/emission.schema.json) references [parity.changes.v1](../../parity-cli/changes.schema.json) by its declared URN. A policy should bind the command, root, commits, profile and trusted verifier version, then run verification on stable snapshots. A JSON file alone is editable. Schema validation cannot authenticate evidence or recompute hashes.

| Exit | Status                                   | Evidence and scope                                                                                                                                                                                                                                                   |
| ---- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | `PROVEN_EQUIVALENT`                      | `emitted_byte_identity` means the two complete emitted trees have identical paths and bytes. Other files are unchanged by path and SHA-256. This structural check uses no SMT or Lean proof. Identical nonempty module trees also qualify when there are zero edits. |
| 0    | `SOLVER_VERIFIED`                        | At least one emitted change needs a universal selector check. Every remaining change is covered by that check or byte identity. Read the additional assumptions in `selector_evidence`.                                                                              |
| 1    | `NOT_EQUIVALENT`                         | A replacement fails for a concrete selector input. Node replays validated IR. Whether the application reaches that input remains open.                                                                                                                               |
| 2    | `UNSUPPORTED`, `INCONCLUSIVE`, `TIMEOUT` | At least one change or verification step remains unresolved. Inspect diagnostics and any individual counterexamples even when the aggregate is blocked.                                                                                                              |

The argument for byte identity is reflexivity. Under the same runtime, dependencies, initial state and external inputs, the two sides provide the very same program to the consumer. This works even for unchanged code with effects, proxies, closures or hooks. For different emitted bytes the [change verifier](changes.md) instead checks permitted substitutions in a fixed surrounding context. Its exclusions include source reflection, locations, timing and instrumentation. Locations in the nested report refer to **emitted JavaScript**. For example, changing a JSX child from `hello` to `changed` leaves different JSX runtime calls. Without a supported substitution, that difference blocks verification.

## Runtime comparison of bindings and standalone comments

```sh
target/release/parity emission --runtime --against main --root apps/web
target/release/parity emission --runtime before/ after/
```

Select this observation policy only if the program and its consumers cannot observe emitted source text, locations, stack traces, timing, resource usage, instrumentation or source-sensitive transforms. For example, `Function.prototype.toString.call(View)` can reveal the comma in `function View({ x, }) {}`. The CLI reports this assumption and does not prove its applicability. The default emission policy retains exact byte identity as its only structural rule.

The compiler profile stays fixed. For different outputs at the same source and runtime paths, Parity parses both strict ESM files with Oxc, checks early errors, compares AST content and visits object bindings. Only the ASCII comma immediately after the last property of a nonempty object binding without rest is eligible. Only ASCII whitespace may separate that comma from the closing brace. Removing these bytes from each module must produce exactly the same byte sequence. AST equality alone is insufficient. Strings, regular expressions, comments, array holes, assignment targets and object literals receive no punctuation rule. The structural check has an 8,192-unit pre-parser limit per module. Pairs it cannot establish remain available to the existing change verifier in their original form.

The rule follows the [object binding grammar](https://tc39.es/ecma262/#sec-destructuring-binding-patterns) at the [pinned ECMA-262 revision](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html). [BindingInitialization](https://tc39.es/ecma262/#sec-runtime-semantics-bindinginitialization) uses one production with an optional trailing comma. Both forms perform [PropertyBindingInitialization](https://tc39.es/ecma262/#sec-destructuring-binding-patterns-runtime-semantics-propertybindinginitialization) on the same property list, value and environment, propagating abrupt completions. Computed keys, getter calls and defaults retain their order and conditions. The rule needs no purity assumption about these operations.

The [runtime schema](../../parity-cli/runtime.schema.json) references both emission and changes schemas. Register all three by URN. A `binding_identity` row retains both raw emitted hashes, two lists of zero-based UTF-8 byte offsets (`comma_bytes`) and a common `canonical_sha256`. Delete the listed commas in descending order to reproduce the canonical bytes. Only matched pairs are replaced in memory. `emitted_snapshot_sha256` identifies the actual compiler results. `comparison_snapshot_sha256` identifies the exact trees passed to any nested selector checks. Their locations refer to the unmodified modules in which those checks ran.

A structural pass using this rule reports `PROVEN_EQUIVALENT` with `runtime_binding_identity`. This depends on Oxc parsing and spans, the grammar rule and Parity byte comparison. It carries no Lean certificate. A pass that also uses Z3 remains `SOLVER_VERIFIED`. Unresolved edits block the aggregate as usual. Verification policy should pin the command and expected schema, since selecting runtime observations changes the claim.

### Standalone comment lines

`--runtime` now emits `isolated-esm-runtime-v2` in the `semantic_model` field of `parity.runtime.v1`. The schema continues to read v1 model reports. Consumers pinning the earlier rule set should reject the new model until reviewed. The observation exclusions above remain necessary, including for licenses, build annotations, source maps, coverage tools or optimizers that read comments.

On modules the comma rule does not match, Parity checks strict ESM syntax and Oxc AST content equality, rejects hashbangs and takes comment spans from the parser. It may remove a line or block comment only when it starts at the beginning of the file or after LF, with optional spaces or tabs, and ends before an LF with optional spaces or tabs. The range includes the following LF. Both remaining byte sequences must match exactly. These two rules do not combine within a single module. No rule ignores arbitrary whitespace, inline comments or embedded text in strings, regexes or template literals.

Under ECMA-262 [lexical grammar](https://tc39.es/ecma262/#sec-ecmascript-language-lexical-grammar), [comments](https://tc39.es/ecma262/#sec-comments) can contribute a line terminator, which matters for [automatic semicolon insertion](https://tc39.es/ecma262/#sec-automatic-semicolon-insertion) and restricted productions. For example, a line break inside a block comment between `return` and an expression causes an empty return. Here a preceding LF remains between any surrounding tokens, even for consecutive removed lines. At the start of the file there is no preceding token. Oxc recognizes the comment in its original lexical context. The rule preserves the token spellings, their order and the presence of line terminators between them. AST comparison is an additional check.

`comment_identity` rows retain the two emitted hashes. `removed_lines` lists the half-open UTF-8 byte ranges in each emitted module. Removing ranges in descending order must give `canonical_sha256` on both sides. A structural pass using any such row reports `runtime_syntax_identity`. This is a grammar argument trusted through Oxc and the Rust span checks. It has no independent Lean certificate.

For still-unsupported modules, [string probes](string-probes.md) can find concrete differences in exported functions in modules with regular expression tests, string searches or template literals. The optional `string_probes` section records these separately and leaves verification coverage unchanged.

## Compiler boundary

- Git mode compares the selected commit with the tracked working tree and non-ignored untracked files under the root. Directory mode takes dedicated snapshots without `.git` or `node_modules`. Only paths and file bytes are modeled. Require identical inputs outside the root. Symlinks, runtime path collisions and oversize inputs fail closed.
- Each snapshot must contain runtime modules. Stage UTF-8 `.ts`, `.tsx`, `.js`, `.jsx`, `.mts` and `.mjs` files in a private temporary tree. The last two emit `.mjs`, the others `.js`. Declarations, assets, configs and other files must remain fixed. Additions, removals and renames block the aggregate.
- Copy and hash the TypeScript 7.0.2 native executable and a sorted manifest of standard library filenames and digests before running it. Generate a config with an explicit file list, ESNext target and modules, forced module detection, automatic React JSX, isolated modules, verbatim module syntax, JavaScript enabled, LF newlines, no ambient types, `noResolve`, `noCheck` and `noEmitOnError`. See `compiler.options` for the complete profile. Candidate configs, plugins and application entry points are never run.
- Require successful compilation with empty diagnostics and exactly the expected output paths. Oxc checks each emitted module for syntax and early errors. Compare output bytes directly and record SHA-256 identities for the two input and two output snapshots. Each manifest hashes the compact JSON array of triples in runtime path order, each containing the runtime key, actual relative path and file digest.
- Snapshot limits are 20,000 files, 128 MiB total and 8 MiB per file, with 64 KiB per source or emitted module. Each compiler runs with a cleared environment, two Go processors, a 1 GiB Go memory target, 3 GiB address space, 8 MiB per output file, 45 CPU seconds and a 60-second wall limit. Selector checks have separate budgets. These limits apply to the compiler process and do not sandbox compiler vulnerabilities. Trust Git, the filesystem, OS and utilities, SHA-256, the pinned compiler and libraries, Oxc, Parity and any nested trusted components.

This profile defines the observation boundary. It does not establish type correctness, declaration compatibility, import resolution, successful startup, Next.js or React Compiler behavior, deployment bundle equality, rendering or interaction traces. Projects using other transforms need independent checks against their actual artifacts. Run the project's type checks and normal build separately. Do not replace a failing source-level policy with an emission pass.

## Measurement on the Web application

`parity emission --against 7a3cf79aa607462cf73782ca5bc2a707d70b080a --root apps/web` against the Web tree at `c67459fc59bb23edbadb230d3e4129dc9e45e2db` compiled 2,647 and 2,655 modules. Of 1,654 changed paths, 745 had identical emission and 909 remained unresolved. The aggregate was `UNSUPPORTED` in 11.22 seconds.

A separate controlled experiment applied only the 745 byte-identical edits to a copy of the old tree. The complete 2,668-file comparison passed in a median 10.56 seconds across three fresh processes. Adding a branch reorder in `lib/mta/live-arrivals.ts` passed by solver in 10.20 seconds (one run). Dropping the H route exception returned a replayed H → S versus H → H difference in all three runs, median 12.77 seconds. These are release CLI durations on a shared AMD EPYC 9V74 host with four CPUs of quota and 16 GiB memory, including both compiles. The selected subset measures cost and composition. Use the unfiltered run to assess coverage.

With `--runtime`, the same historical comparison classified another 298 changed modules across 302 comma offsets. The remaining 611 paths kept the aggregate `UNSUPPORTED`. Independent Acorn parsing of the two TypeScript builds reproduced each offset and canonical hash. The expression `coverage.identical_emission + coverage.binding_identity` counts paths established by the two structural rules.

For the Web cleanup from `261b69f9477b5d0838edd5797c9c7f8c1ddd46f5` to `ea851e399f6583665780842fc352fcd1721e1530`, the compiler produced identical output on 50 of 1,586 changed paths. The standalone comment rule covered 1,136 more. An independent Acorn pass reproduced all 2,196 removed ranges and checked raw tokens and line boundaries across the 1,136 pairs. The remaining 400 paths kept the result `UNSUPPORTED`. This is a different change set from the lint migration above.
