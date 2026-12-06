# Monorepo Guidelines

These guidelines apply to the entire monorepo. Update this file as the project’s conventions evolve.

## Workspace and tooling

- Maintain the web workspace as a TypeScript monorepo orchestrated by Turborepo.
- The Pokémon collection engine and CLI use the root Cargo workspace, with all Rust crates under top-level `crates/`, including the CLI in `crates/pkmn-tcg-dex-cli`. Use Cargo, rustfmt, Clippy, and native Rust tests for those crates. Browser typography and browser translation integration apply to web applications.
- Use pnpm exclusively for JavaScript/TypeScript dependencies. Keep the root `packageManager` field and `pnpm-lock.yaml` authoritative; do not introduce npm or Yarn lockfiles.
- Target the latest Node.js LTS release and keep `.node-version`, `.nvmrc`, and the `engines.node` ranges in the root and `apps/web` manifests aligned. Vercel builds from `apps/web` and takes its Node.js version from that manifest.
- Vercel's dependency-free build gate (`apps/web/scripts/ignore-build.mjs`, configured in `apps/web/vercel.json`) skips native-only and repository-documentation changes. Unknown inputs build conservatively. CI's web lint, typecheck, test, and build steps use the same rules (`affectsWebChecks`); formatting and the comment check always run because they cover the whole repository. If the web app starts consuming a local Rust crate, update the exclusions and regression tests before wiring it in.
- Keep reusable TypeScript code in focused workspace packages and web applications under `apps/`. Keep Rust libraries and CLI applications under `crates/`.
- Put every Rust crate under the top-level `crates/` directory, as a member of the root Cargo workspace (`Cargo.toml`). Name crate directories and packages in kebab-case. Applications under `apps/` consume crates; they do not contain Rust code themselves.
- Use Tailwind CSS utilities for application styling; do not introduce CSS Modules for ordinary component styling.
- `pnpm check` runs formatting, the comment check, Oxlint, typechecks, Vitest, and knip as cached, parallel Turborepo tasks; register new repository-wide checks as root tasks (`//#name`) in `turbo.json` rather than chaining scripts. `next typegen` is its own cached `typegen` task that lint and typecheck depend on.
- Run the relevant package typechecks after changes and run a production build when changes affect Next.js compilation, routing, server actions, metadata, or shared styles.
- Use Oxlint for repository-wide linting and Oxfmt for formatting, import ordering, Tailwind class ordering, and package manifest ordering. Do not introduce parallel ESLint or Prettier configurations.
- Keep shared compiler strictness in `tsconfig.base.json`, which every package extends, and keep Oxlint on its correctness, suspicious, perf, and pedantic categories. Turn off only rules that enforce style rather than behavior. Fix violations instead of suppressing them; when a suppression is unavoidable, use `oxlint-disable-next-line <rule> -- <reason>` with a specific reason.
- Keep React Compiler enabled for the web app and treat compiler diagnostics as correctness failures. Prefer compiler-friendly React patterns over manual memoization added without profiling evidence. The compiler memoizes context values and derived data, so `react/jsx-no-constructed-context-values` is off; pass plain objects instead of wrapping them in `useMemo`.
- CI runs only what a change affects: `.github/scripts/rust-affected.py` picks the Rust crates a change touches, with their dependents, and `affectsWebChecks` decides whether the web steps run. When `pkmn` is selected, CI records reference battles with `apps/pkmn-oracle` and runs its differential test with `PKMN_REQUIRE_SHOWDOWN=1`. List a crate's non-Rust inputs, as the oracle is for `pkmn`, in `NON_RUST_INPUTS`.
- Do not create commits or push branches unless the user explicitly requests that action.

## Rust crates

- The root Cargo workspace shares dependency versions, the release profile, and, for crates that opt in with `workspace = true`, the edition, MSRV, and lints. Commit `Cargo.lock`.
- `rust-toolchain.toml` pins the Rust toolchain for local work and CI, and the workspace `rust-version` matches it. Bump both together when adopting a new release.
- CI saves caches only from pushes to `main`; pull requests restore from them. Add new caches with `actions/cache/restore` and a `main`-only `actions/cache/save`.
- Keep Clippy's pedantic group enabled through `[workspace.lints]` and fix warnings instead of allowing them. Format with `cargo fmt`.
- After Rust changes, run `cargo fmt --all --check`, then `cargo clippy -p <crate> --all-targets --locked -- -D warnings` and `cargo test -p <crate> --locked` for each changed crate. `murmur-core` also needs the ALSA and libclang headers its workflow installs. Before its first build in a target directory, create `target/<profile>/deps` (or `target/<triple>/<profile>/deps`): `sherpa-rs-sys` copies its native libraries there, and Cargo 1.100's build-directory layout no longer creates it. `apps/murmur/scripts/build-mac.sh` and the Murmur workflows do this.
- Keep engine crates free of I/O and presentation: they take inputs and return data or events, and frontends render them.
- Treat Pokémon Showdown as the reference for `pkmn` mechanics: match its formulas, ordering, and random-number consumption, and document any deliberate difference.

## Testing

- Use Vitest for unit tests and React Testing Library for UI component behavior.
- Test observable behavior, state transitions, and meaningful outcomes rather than implementation details.
- Avoid tests that merely assert forwarded prop values, CSS classes, static styles, or snapshots without a specific regression they protect.
- Keep each test focused and add coverage where failure would affect users or important application logic.

## Conventions

- Prefer function declarations over functions assigned to constants, including arrow functions, when either form is appropriate.
- Choose clear, descriptive names for variables, functions, components, and types. Names should communicate purpose without requiring surrounding context.
- Extract shared components and utilities when the same behavior or implementation is used in more than one place.
- Keep components focused. Split a component when doing so creates a meaningful, reusable unit or makes the parent substantially easier to understand.
- Define one component per file. Move additional components into their own files and import them where needed. Premade or generated component libraries, such as shadcn components, may retain their upstream file structure.
- Use kebab-case for filenames and directory names, except when a framework or tool requires a specific name.
- Keep simple, one-off logic close to where it is used when it remains readable.
- Do not write comments. Name things so the code explains itself. The only comments allowed are doc comments on APIs (Rust `///` and `//!`, TSDoc `/** */`, Swift `///`), tool directives (lint suppressions with reasons, `@ts-expect-error`, `/// <reference>`, `@vitest-environment`, shebangs, `swift-tools-version`), Rust `// SAFETY:` notes, license or attribution notices, and version tags after SHA-pinned actions. `pnpm comments` enforces this as part of `pnpm check`; `pnpm comments:fix` removes the rest.

## Avoid

- Premature abstractions that are used once and do not improve clarity, testability, or separation of concerns.
- Wrapper components or helper functions that only rename an existing API without adding meaningful behavior.
- Excessive fragmentation. A new file, component, or function should create a clear boundary or make the code easier to understand.
- Dense inline logic. Extract logic when repetition or complexity makes the surrounding code harder to read.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
