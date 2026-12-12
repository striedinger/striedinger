# Checking a complete application tree

These commands discover modules and public functions without a manifest, a function selector or hand-written input domains. Use a trusted checkout and the [CLI prerequisites](../README.md#run).

```sh
cargo build --locked --release -p parity-cli
target/release/parity check --against main --root apps/web --assume-immutable-records --assume-numeric-intrinsics > web.json
python3 crates/parity-cli/applications/check-web.py > web-build.json
```

Both web commands currently exit 2. The first compares the local Git baseline with the working tree. The second copies the tracked web files and emits ESNext modules with the workspace TypeScript compiler, JSX transformation, no type checking and no dependency resolution. It checks the entire source tree against that emission including missing assets. This measures compiler-emission coverage, excluding Next.js bundling, rendering and deployment. The two assumption flags require [immutable record inputs](records.md) where used and pristine numeric intrinsics.

For a complete supported example, use a fresh output path. The [application suite](../../parity-cli/applications/README.md) typechecks and emits a three-module checkout using the web percentage calculator.

```sh
python3 crates/parity-cli/applications/check.py --release --output /tmp/evidence
target/release/parity app /tmp/evidence/checkout /tmp/evidence/rewritten --assume-numeric-intrinsics
target/release/parity app /tmp/evidence/compiled /tmp/evidence/broken --assume-numeric-intrinsics
```

The rewrite verifies all nine public functions and eleven result components. In the last command only the percentage library changes. Changing a divisor from 100 to 10 makes the unchanged caller's `quote(1, 10, 0, 0).payable` return false instead of true. Inverting the direction test also changes the calculator's behavior. Eight observations differ across three files. Node replays generated code for validated IR with reconstructed inputs, never the application itself.

For extensionless imports, aliases, JSX dependency discovery and TypeScript trace validation see [project checks](projects.md).

## What a pass means

Each snapshot must be a closed acyclic graph of strict ESM modules with effect-free initialization. Every runtime module path and public binding must match. Primitive exports compare by `Object.is` after initialization. Compare exact-arity calls under each operation's reported assumptions. Fresh outputs have matching ordered data keys or dense length and each primitive component compares by `Object.is`. Purity, termination and absence of persistent state make this relation compositional over finite sequences of independent calls. The model excludes identity, namespaces, reflection, constructors, stacks, host-specific transforms, UI, state, async behavior, exceptions and external effects. It does not validate that actual callers respect input contracts.

Oxc parses and checks bindings on each side. The linker allows function declarations, const arrows, local named exports, default functions or arrows, erased types and relative named or default imports with explicit `.js` or `.mjs` paths. It rejects cycles, path escapes, package imports, namespace imports, runtime re-exports and unknown top-level computation. Resolution uses exact case-sensitive paths with type erasure. A module needs public operations. Private unreachable function bodies have no observations. Top-level const bindings can also contain supported primitive expressions. The linker lowers them in initialization order to closed IR and evaluates them with the primitive interpreter, preserving binary64 rounding and signed zero. An initializer may read prior constants and imported primitive bindings. It cannot call a function, read a property or access an uninitialized binding. Constant references in function bodies must resolve to the module symbol. A primitive export has shape `constant` and a zero-input value observation. A zero-argument function is a different shape. Node replay checks the folded IR, so constant evaluation is trusted. Static nested array and object literals containing data alone are safe to initialize. Their values remain opaque. Exporting or reading those tables leaves that operation unsupported. Type assertions do not freeze data or grant access to it.

Each imported call must resolve to a pure scalar function with primitive arguments. Inlining checks arity and retains eager argument checks even when the callee discards the argument. A snapshot-local cache shares lowered helpers. Caller verification always uses the corresponding dependency graph, including when caller bytes match. Nothing persists across runs.

Each ordinary argument independently admits all binary64 values, booleans, null and undefined, regardless of annotations. Application mode also models a strict test of a parameter against one printable ASCII label of at most 16 bytes. At such a position the domain additionally contains every UTF-16 string. The only permitted observation of that input is equality or inequality to the same label. Both sides must respect that restriction. The Boolean quotient is exact because every allowed observation factors through that test and both classes are inhabited. Replay chooses the matching label or undefined and recomputes equality. Arithmetic, raw returns of that input, multiple labels per position, mixing predicates with record reads and forwarding a string input to an imported primitive function fail closed.

## Inventory, evidence and trust

- `app` takes two stable dedicated directories. It rejects symlinks, special files, dependency and Git directories, and ambiguous runtime paths. It pairs TS with JS and MTS with MJS. JSX and TSX are inventoried against JS but remain unsupported. Even identical assets and declaration files count as gaps.
- `check --against REV` defaults to the current directory. Git pins the commit before reading blobs. The candidate includes tracked worktree files and non-ignored untracked files under the selected root. Deletions and additions remain visible. Ignored untracked files, the index as a separate version, modes and files outside the root are outside scope. Trust Git, local config, the selected root and a stable filesystem. Use dedicated directories for builds that consume ignored files. Pin an approved commit externally in protected CI.
- [parity.application.v1](../../parity-cli/application.schema.json) records both SHA-256 manifests, source hashes, direct import edges for linked modules and nested [module evidence](modules.md). Each manifest hashes compact JSON of sorted triples of runtime path, source path and lowercase SHA-256. `changed_files` includes renames and byte changes. `coverage` counts file verdicts. `observation_coverage` separates linked component results from isolated diagnostics. Unsupported declarations may produce no components. Always inspect file and entry coverage too.
- Exit 0 requires every file and observation to pass. Exit 1 indicates a witnessed difference with all files classified. A file with a confirmed difference can also contain unresolved exports. A file lacking a verdict blocks the aggregate even if another file has a witness. Inspect `files` for those witnesses. Exit 2 includes incomplete analysis and inventory errors. Failures before inventory completion use the scalar diagnostic envelope. Isolated declaration comparisons after a linking failure can never verify a file.
- Trust the snapshot reader, Oxc, type erasure, binding and import resolution, substitution, domain projections and the [scalar verification stack](../README.md#evidence-and-trust). Results are solver evidence. Lean certificates cover separate grammars. JSON schemas constrain report structure. They cannot authenticate a baseline or establish validity of externally supplied results.
- Limits per tree include 20,000 files, 128 MiB total, 8 MiB per file, 32 import levels, 32 runtime import bindings per module and one million cached IR nodes. Directory traversal allows 40,000 entries. Git commands use a 60 second timeout. Module analysis retains the 64 KiB, 2,048 syntax-unit and scalar IR limits. A run allows 2,048 observations and stops scheduling files after 120 seconds of analysis. This deadline excludes inventory and allows an in-progress file to finish under individual solver and replay budgets.

## Historical measurements before project resolution

A release run on Linux (AMD EPYC 9V74, four CPU quota, Rust 1.100.1, Node 26.13.1, TypeScript 7.0.2, Z3 5.5.0) took 487 ms for checkout emission comparison, 681 ms for the rewrite and 1,857 ms for the broken candidate against TypeScript. These are single CLI runs excluding compilation. At web revision `2e32ca6` both Git and TypeScript emission checks inventoried 2,962 files. Three modules verified completely, covering eight linked observations. Another 36 isolated observations were diagnostic only. The largest groups of blockers were 1,244 JSX files, 745 unsupported import paths and 492 modules with unverified initialization. See [project measurements](projects.md#reproduction-and-measurements) for current coverage.
