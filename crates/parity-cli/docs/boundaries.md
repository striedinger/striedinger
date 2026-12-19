# Check an application at its module and call boundaries

Use these commands from the monorepo root after [building Parity](../README.md#build-from-source). The compiler modes require the repository's PNPM dependencies and the pinned Linux x64 TypeScript toolchain.

```sh
parity verify --root apps/web --boundaries --packages packages > boundaries.json
jq '{status, coverage, inventory}' boundaries.json
parity verify --root apps/web --compiler > functions.json
```

Each invocation takes one Git worktree snapshot. There is no function list or required domain flag. The commands answer different questions.

| Command                          | Unit                | What success establishes                                                                                            |
| -------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `verify --root DIR`              | Source file         | Every supported runtime export in every file meets the scalar policy, with strict relative ESM resolution.          |
| `verify --root DIR --compiler`   | Source file         | The same scalar obligations pass on the pinned compiler output. The root resolver supports aliases and index files. |
| `verify --root DIR --boundaries` | Boundary obligation | Every recorded module request, JSX descriptor and selected argument pattern satisfies the rules below.              |

The last two accept `--packages DIR` immediately after the mode flag. `--compiler` also accepts [scalar contracts](correctness.md#choose-the-contract) and `--finite` after the package option. Boundary mode rejects scalar flags. CI should require the intended mode, policy, input manifests and exit status. Running one mode cannot discharge the other.

## Reproduce a failing component input

In a Git worktree, save this as `sample/card.tsx`.

```tsx
export function Card({ item: { title } }) {
  return <strong>{title}</strong>;
}
```

Save the caller as `sample/page.tsx`.

```tsx
import { Card } from "./card";

export function Page() {
  return <Card item={null} />;
}
```

```sh
parity verify --root sample --boundaries > result.json
jq '.project.modules | to_entries[] | .key as $file |
  .value.checks[] | select(.status != "MODEL_CHECKED") | {file: $file, check: .}' result.json
```

Expect exit 1. The emitted factory creates a descriptor with a null `item`. Applying those props to the component's parameter pattern would attempt to destructure null. The report identifies the caller, argument index and provider declaration. Change the call to `<Card item={{ title: "Inbox" }} />` and run the same command. This small project should pass. Passing `item={value}` with only a TypeScript type to justify it leaves an unresolved obligation.

A violation is a **site contract violation**. An unreachable branch can contain one. The checker does not establish that React mounted this component or that a production user observed an exception.

## What Parity checks

### Compiler output and resolution

Parity stages tracked and non-ignored untracked JS, JSX, TS, TSX, MJS and MTS modules, excluding declaration files from emission. It rejects ambiguous emitted paths, symlinks, CommonJS files and oversized inputs. It checks a hash-pinned TypeScript 7.0.2 binary and standard libraries, compiles once with isolated ESNext ESM and automatic React JSX, verifies the output manifest, then resolves bindings with Oxc. No application code or project plugins run. This profile has `noCheck` and `noResolve` enabled. It does not perform a typecheck or reproduce Next.js transformations. Declarations and assets still contribute to the snapshot digest. The scalar file inventory retains unsupported declaration inputs.

An optional root `tsconfig.json` must be strict JSON with explicit bundler resolution. Parity applies the root's supported `paths` entries, each with a single non-overlapping wildcard prefix and a single relative wildcard target. It records `extends` without loading inherited settings. This assumes there are no additional inherited mappings. Explicit TS extensions require `allowImportingTsExtensions` and `noEmit`. Extensionless requests require a unique emitted `.js` file or `index.js`. Missing, conflicting or unsupported resolution blocks success.

The optional packages directory is a second Git snapshot. Its immediate child directories are mounted at `__packages__/NAME` for compilation. Each must declare a unique package name and an explicit exports object. Self references and `dependencies` with the exact version `workspace:*` can select an exact subpath or the longest matching trailing wildcard. Targets must name existing source files. Conditional exports, undeclared dependencies and relative imports across package roots receive no credit. The selected directory defines membership. The resolver does not invoke PNPM, consult node_modules or infer membership from YAML. Per-package tsconfig paths are outside this profile.

Each local request checks the target and required named bindings, following re-exports and star exports through a bounded search. Literal dynamic imports check the target. Nonliteral imports, unmodeled attributes, module URLs, CommonJS and unknown external packages block approval. The named automatic JSX runtime is the sole modeled external interface. The checker inspects factory bindings and assumes the runtime honors its interface. Neither evaluation order during module startup nor safe access to live bindings before initialization follows from successful linking.

### JSX factories

The checker identifies direct `jsx` and `jsxs` calls by their imported symbol. A similar local name cannot stand in for the runtime. Each factory has an emitted byte span. Accepted configurations are data object literals with static unique keys. Spreads, getters and unknown configurations block the affected obligations.

- Host tags check content rules. Void elements cannot receive non-nullish children or raw HTML. Raw HTML must be nullish or an object containing `__html`, and cannot coexist with non-nullish children. The rule checks shape only. It says nothing about HTML sanitization, accessibility, CSS, event listeners or valid DOM nesting.
- Fragments require a known configuration shape.
- Local components require a stable resolved function or constant function expression. Parity checks parameter patterns against the supplied data props after removing `key`. It assumes plain props, no defaultProps and no additional injected arguments. Imported component declarations can be reached through aliases, re-exports and workspace entry points. Dynamic tags and unrecognized components remain unresolved.

### Runtime parameter patterns

For direct calls to resolved functions with destructuring parameters, Parity checks the argument shapes available at the call. Supported cases include fresh record literals, flat array patterns over fresh arrays, nested record patterns and defaults. Missing arguments and undefined trigger defaults. Null does not. The model assumes pristine prototypes and array iterators. It checks the input requirements of parameter binding, excluding expression evaluation, exceptions from getters or proxies, body behavior and termination.

For flat object patterns Parity can also establish a non-nullish input from a dominating truthiness check, a loose comparison with null, a conditional branch, an `&&` right-hand side or an immediately preceding exit guard. It requires the same stable binding and stops at a function boundary. A guard on the outer object establishes nothing about a nested field. Type annotations and assertions never prove a guard.

The inventory counts all emitted calls. Only direct automatic JSX factories and ordinary calls with resolved pattern obligations enter call coverage. Other calls, including methods, arbitrary callbacks and unresolved callees, receive no approval. A module with no applicable checks is counted separately. A worktree with zero obligations cannot pass.

## Read the evidence

The [JSON schema](../boundaries.schema.json) describes `parity.boundaries.v1`. Each entry under `project.modules` is keyed by its emitted path. It records the source path, emitted SHA-256, requests, barriers and checks. Byte ranges are half-open UTF-8 offsets in **emitted JavaScript**. A `request` indexes the module's request list. A `provider` pairs an emitted path with a declaration span. A `guards` list records the tests used to narrow a binding.

Exit 0 requires nonempty, fully discharged boundary coverage and reports `MODEL_CHECKED`. Exit 1 reports `VIOLATED`, possibly alongside unresolved checks. Exit 2 blocks approval for unsupported, inconclusive or timed-out work. This is a finite structural analysis with trusted compiler, resolution and abstract value rules. It provides no Lean certificate or unrestricted application guarantee. Keep the full report, including assumptions and blocked sites. The [benchmark](../benchmarks/README.md#compiler-and-boundary-coverage) separates application-only results from those for additional packages.
