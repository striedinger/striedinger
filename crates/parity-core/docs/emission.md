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
