# Parity

Parity checks [correctness requirements](../parity-cli/docs/correctness.md) on JavaScript or TypeScript functions and asks whether a rewrite preserves a specific observation. For a pure function that can mean returning the same value for every allowed input. For a React component it might mean taking the same branch and passing the same properties to a child. A successful check applies only to the observation and assumptions in its report.

[CLI quickstart](../parity-cli/README.md) · [Commands and JSON](../parity-cli/docs/api.md) · [Rust API](docs/api.md) · [Supported subset](#supported-subset) · [Contributing a rule](#contributing-a-rule)

For whole-tree checks, the [application graph guide](docs/application-graph.md) follows shared helper extraction, async calls, JSX and effect cleanup through the compiler, binding resolver and Lean rules. It explains why moving an existing await helper can pass while replacing a direct `.then` with that helper can change the result. It also explains how cleanup can suppress error handlers and when one public export can refute a whole-tree equivalence claim.

## How a comparison works

Consider replacing `x || 100` with `x ?? 100`. At `x = 0` the first expression takes the fallback and the second preserves zero. A test suite that used only positive numbers could miss this change.

1. **Parse and resolve names.** Oxc reads each source in its own language. The frontend rejects constructs it cannot model. A parameter's TypeScript annotation does not establish its runtime values.
2. **Lower to operations.** The [IR](docs/architecture.md) records which expression runs first and when evaluation stops. The two conditions above use truthiness and nullishness respectively.
3. **Look for a difference.** The scalar engine tries edge inputs and replays witnesses against the validated IR in Node. If none distinguish the functions, it can ask Z3 whether differing results are possible.
4. **Read the evidence.** A concrete difference, an unsatisfiable solver query and a checked Lean certificate answer different questions. The [verification contract](#verification-contract) describes what each one warrants.

For a tree of files, start with [change verification](docs/changes.md) or [TypeScript emission](docs/emission.md). Those commands also check which paths were added, removed or left unresolved. The [JSX tutorial](../parity-cli/docs/api.md#walk-through-a-jsx-proof) shows how a particular call can pass even while its enclosing application remains blocked.

### How application code gets checked

TypeScript emits JavaScript, then Oxc parses it and resolves each identifier. For JSX binding proofs, the [ordered expression IR](docs/architecture.md#ordered-expression-evaluation-for-application-proofs) carries that information through caller guards, imported helpers and prop values. For example, `enabled && format(data.title)` must skip both the getter and the call when `enabled` is falsy. Lean checks the evaluation order and how exceptions stop later steps. The implementation of an external `format` is an assumption. Look for `assumed_expression_calls` in the [JSON report](../parity-cli/docs/api.md#walk-through-a-jsx-proof).

[Caller flow](proofs/CallerFlow.lean) checks which bindings are available at each step from parameter initialization to a selected JSX config. See the [worked example](../parity-cli/docs/api.md#check-a-changed-caller) for a changed caller and a getter that must run before an early return.

Callback values have their own [closure conversion pass](docs/architecture.md#closure-conversion). A property such as `onClick={function save() { submit(data.value) }}` captures two bindings while rendering. Only invoking the handler reads `data.value`. The proof keeps those stages separate and reports calls that still depend on external behavior.

## Run

Follow the [tool setup](../parity-cli/README.md#build-from-source) and run these commands from the repository root. To embed the library, start with the [compiled Rust example](docs/api.md#find-a-change-in-behavior).

```sh
cargo build --release -p parity-cli --locked
./target/release/parity compare crates/parity-core/corpus/bitwise-original.ts.fixture crates/parity-core/corpus/bitwise-candidate.ts.fixture
./target/release/parity compare crates/parity-core/corpus/nullish-original.ts.fixture crates/parity-core/corpus/nullish-candidate.ts.fixture
./target/release/parity verify-proof crates/parity-core/proofs/Bitwise.lean
```

The first comparison returns `SOLVER_VERIFIED`. The second returns `NOT_EQUIVALENT` with zero and NaN witnesses confirmed by Node. Proof verification returns `PROVEN_EQUIVALENT` **with scope restricted to the named bitvector theorem**. For the bitwise union rewrite, add `--proof certificate.json` to a comparison. Lean independently parses both source snapshots, checks translation to the claimed IR and proves the same successful return and the unique binary64 bit pattern for that result for every input in the restricted language. See [number certificates](docs/number-certificates.md) for the 512-byte grammar, trust boundaries and standalone `verify-proof certificate.json --emit-lean Checked.lean` export. Certificate and SMT output paths must be fresh. Exit codes: 0 verified, 1 concrete difference, 2 unsupported, inconclusive, timeout, or operational failure. JSON is the default and only output format; `--format json` is accepted.

The scalar result protocol is [parity.result.v2](../parity-cli/result.schema.json). Consumers should check `evidence_kind`, `semantic_model`, `source_languages`, `input_domain`, assumptions and scope. Successful solver, replay, raw theorem and source-bound checks have distinct evidence kinds. Regenerate pre-v4 certificates from the intended files. Require `translation_validation` and the correct evidence kind for the selected model. Recheck prior JavaScript comparisons, especially those made with the Math assumption or repeated flags. The review found that interpreting JavaScript comparisons as TypeScript type arguments could previously yield false equivalence.

Use `--proof` with one to four `boolean` domains to check short-circuit and conditional rewrites. For a boolean flag followed by numeric arguments, see [checked numeric selections](docs/guarded-numbers.md). `parity verify-batch --bind-sources` rechecks up to eight certificates against current files in one Lean process. See [the mixed JS/TS example and batch contract](docs/boolean-and-batch.md).

## Checking an application

```sh
target/release/parity changes --against main --root apps/web
target/release/parity emission --against main --root apps/web
target/release/parity jsx before.tsx after.tsx
target/release/parity project --against main --root apps/web
target/release/parity check --against main --root apps/web
target/release/parity app original-dir candidate-dir
```

[The web PR gate](docs/emission.md#a-web-pr-gate-for-compiled-jsx-conditions) checks compiled JSX child decisions and includes a reproducible whole-web acceptance benchmark.

[The web batch gate](../parity-cli/applications/README.md#build-a-verified-web-patch) collects supported edits from two trusted revisions. It uses compiler diagnostics to narrow the patch, applies it to a clean baseline, repeats verification and runs a fresh production build.

[The homepage verdict](docs/emission.md#get-one-homepage-verdict) combines the pinned production replay, module inventory, checked Lean obligations and unresolved behaviors in a single report.

[Server script proofs](docs/emission.md#prove-the-server-rendered-json-ld-body) compare JSON-LD payloads across raw HTML and JSX children with a source-bound Lean artifact.

[Lazy import proofs](docs/emission.md#prove-lazy-import-callbacks) compare promise chaining and async loaders under shared import outcomes. The loaded components remain separate obligations.

[TypeScript emission](docs/emission.md) checks every module under a pinned ESNext and React JSX compiler profile. By default its structural `PROVEN_EQUIVALENT` result means exact emitted byte identity. The [optional runtime policy](docs/emission.md#runtime-comparison-of-bindings-and-standalone-comments) also recognizes optional trailing commas in destructured objects when source reflection is excluded. A mixed result can also include solver checks on changed JavaScript. The profile excludes framework builds and type checking.

[Change verification](docs/changes.md) checks every edit across a fixed application tree. It accepts pure selector replacements for all JavaScript arguments and checks JSX values and branch conditions over initialized bindings. It can compare branch decisions following a preserved property read or call. A separate double-negation rule has a [standalone Lean theorem](proofs/JsxGuard.lean) for the abstract continuation. A successful result covers those substitutions under explicit context assumptions. Other edits block success.

[JSX descriptor checks](docs/jsx.md) compare element trees, props and child selection at mount and after sequences of supported button handlers. The isolated model covers pure local calculations, `useMemo` and finite `useState` transitions. [Closed JSX projects](docs/projects.md#complete-jsx-applications) can verify all exported components across local files, including independent stateful child instances. [Project checks](docs/projects.md) trace local bundler imports, config changes and potentially affected callers, including TSX consumers. Project mode also discovers isolated named functions inside unsupported modules and indexes counterexamples in `project.differences`. [Application checks](docs/application.md) inventory the whole selected tree, follow supported local ESM imports and compare all exported operations. A change in a library can affect an unchanged caller. Read the per-file coverage and diagnostics. The web app includes JSX and effects and currently exits 2. The complete checkout example verifies under its stated input and numeric contracts.

## Checking a build or module

```sh
target/release/parity check src dist
target/release/parity compare src/pricing.ts dist/pricing.js
target/release/parity compare crates/parity-cli/applications/playback.ts.fixture crates/parity-cli/applications/playback-regression.js.fixture --assume-immutable-records
```

The first two commands use your own ESM output and match exports by public name. The last example runs on this repository and detects a changed reducer field and a changed array element. Each report includes coverage. Added, missing and unsupported exports prevent success. See [module selection, build layout, observations and JSON schemas](docs/modules.md) before interpreting a pass. The guarantee concerns isolated calls with stable, initialized bindings. It excludes module loading and application effects.

## Checking a function in an application

```sh
target/release/parity compare apps/web/lib/spotify/parse-listening-state.ts crates/parity-cli/applications/rewrites.ts.fixture --function readNumber --assume-numeric-intrinsics
```

`--function NAME` selects the same top-level local declaration in both files, including directly exported functions and single-binding const arrows. Parity parses both entire modules and checks the chosen bodies in isolation. Direct calls to pure helpers declared in the same module are checked and inlined. Imports and captured module data are unsupported. Selection excludes module initialization, reassignment of live bindings, export resolution and call sites. The report pairs each source with its whole-file SHA-256 and half-open UTF-8 declaration byte range. The independent Lean parser cannot bind a selected module declaration, so `--function` with `--proof` fails closed.

See [application checks](../parity-cli/applications/README.md) for the live TypeScript, emitted JavaScript, refactor and regression suite.

## Checking an immutable selector

```sh
target/release/parity compare 'apps/web/app/[locale]/podcasts/podcast-progress.ts' crates/parity-cli/applications/rewrites.ts.fixture --function getEpisodeDurationSeconds --assume-immutable-records
```

The original determines the shape. Here the episode is required and the saved progress may be undefined. Each duration field ranges independently over every supported scalar value. Inspect `record_layout` and `declarations[].helpers` in the report. The [record contract](docs/records.md) requires frozen null-prototype data records without accessors or proxies. Only the immutable input view and primitive return are checked. Neither the real caller's runtime shape nor the podcast storage effects are verified.

## Choosing inputs

```sh
parity compare original.ts candidate.js
parity compare original.ts candidate.js --domain number,number
parity compare original.ts candidate.js --proof certificate.json
```

The first command checks each argument independently over **all modeled inputs**. Every argument can be any binary64 number, either boolean, null or undefined. The CLI reads the arity from the functions. Both functions must have the same arity. TypeScript annotations never narrow the search. JSON reports include `domain_source` (`default` or `explicit`), the effective `input_domain` and the runtime assumptions.

For example, `(x: number) => x` and `x => +x` agree on numbers. By default Parity reports a difference because the first returns null for null and the second returns positive zero. The second command above illustrates narrowing a two-argument comparison when the caller actually guarantees two numbers. For the one-argument example use `--domain number`.

The third command requests an independently checked proof over the same default inputs. The [primitive proof model](docs/architecture.md#default-inputs) covers the five bitwise rules and guard swaps. Rules that depend on all arguments being booleans still require an explicit boolean domain. If no approved rule covers the requested inputs, proof mode returns `UNSUPPORTED` without creating a certificate. Omit `--proof` for ordinary solver verification and counterexamples.

## Supported subset

Each source is parsed as a strict module. The CLI selects JavaScript for `.js` and `.mjs`, TypeScript for `.ts` and `.mts`, and the preceding extension for repository `.fixture` files. It rejects unknown extensions, declaration files, CommonJS and JSX. The Rust frontend requires an explicit `Language`. Oxc semantic early errors are rejected before lowering. An exact top-level `"use strict"` directive is redundant and accepted in this mode. Generic intrinsic calls are rejected. Automatic selection matches exported functions. With no exports, each file must contain exactly one synchronous function declaration or one `const` arrow function. There are at most four identifier parameters, and either an expression body or a block with immutable `const` locals and explicit returns on every path. Parameter names are positional; alpha-renaming and local substitution preserve structural identity. Local function names are unobserved after selection. TypeScript annotations are erased and never establish input domains.

Optional `--domain` accepts a comma-separated list with one entry per argument.

- `number-boolean-null-undefined` covers the full modeled set at that position. This is the default.

- `number`: every primitive IEEE binary64 number, including NaN, infinities, both zeros, subnormals and unsafe integers.
- `number-undefined`: those numbers plus undefined.
- `boolean`: primitive true and false.

For zero arguments omit the flag or pass `--domain ''`. Empty entries in a nonempty list and repeated flags are errors. Use a path such as `./--proof` for an artifact name resembling an option.

The reported domains are **assumptions about callers**. Parity does not validate application boundaries. Claims apply only when the exact argument count and declared runtime domains hold. The primitive mode excludes objects, boxed numbers, strings, symbols and BigInts. Only the separate immutable-record option accepts restricted record and indexed array inputs. No unrestricted runtime-input claim is made.

Supported expressions are numeric/boolean/null literals; parameters and immutable locals; unshadowed `undefined`, `NaN`, `Infinity`; parentheses; unary `!`, `+`, `-`, `~`; binary `+`, `-`, `*`, `/`, `&`, `|`, `^`, `>`, `<`, `>=`, `<=`, `===`, `!==`; lazy `&&`, `||`, `??`; and lazy ternary expressions. `Math.max(a,b)` accepts `--assume-math-max`, explicitly assuming pristine Math and Math.max with no getters or proxies. Primitive-only inputs ensure coercions cannot execute code. The default domain includes null as both a literal and a possible argument.

A statement `if` must return on every path through its taken arm. Its alternative is either a returning `else` or the remaining statements. Nested arms may use blocks, branch-local constants and early returns. The guard `typeof expression === "number"` needs a supported operand. String literals of up to 16 printable ASCII characters are allowed as terminal return labels. `--assume-numeric-intrinsics` opts into pristine `Math.max`, `Math.abs`, `Math.floor`, `Math.round`, `Number.NaN`, `Number.isFinite` and `Number.isSafeInteger`. It cannot be combined with the narrower Math flag or with proof mode.

Unsupported syntax in the selected declaration yields `UNSUPPORTED` even for identical functions. This includes arbitrary calls, effects, mutation, assignment, fallthrough branches, loops, recursion, closures, exceptions, async, defaults, destructuring, rest parameters, shadowing locals, assertions such as `as`, loose equality, shifts, remainder, exponentiation, general objects and arrays, general string operations, heap and stateful API observations. Function metadata, stack traces, allocation exhaustion, execution timing, source reflection, extra arguments and effects at call sites are outside the observation model. A supported function always terminates in the mathematical model.

## Verification contract

The observation is ECMAScript `Object.is` equality for each primitive return component. NaN payloads are unobservable and positive and negative zero differ. Pure validated functions cannot produce exceptions or external effects within the domain. This restricted return observation does not establish general module or API parity.

1. Oxc parses the selected grammar in explicit module mode and rejects parser and semantic syntax diagnostics. Lowering accepts an explicit syntax whitelist and rejects ambient dependencies. Parameters become positional identities and immutable locals are substituted.
2. Structural identity is recorded and skips redundant edge-corpus evaluation. The solver's trivial equality simplification still checks identity; there is no separate unchecked rewriting pass.
3. Up to 4,096 deterministic edge input combinations search for differences. The search tries every edge on each input individually before mixed combinations, stopping after eight witnesses. Successful testing never establishes equivalence.
4. Z3 checks the negation of return equality. Number arithmetic uses the SMT floating-point theory, binary64 and round-nearest-ties-to-even, never real-number algebra. Conditionals merge paths with `ite`. Typed primitive values use a sum datatype; explicit coercion and truthiness functions preserve operand-valued short circuit results.
5. `ToInt32` is a shared uninterpreted function, an **overapproximation**, not an exact encoding. Any actual ToInt32 interpretation is included, so UNSAT implies equivalence under the modeled source semantics. SAT can be spurious and is never sufficient for `NOT_EQUIVALENT`. For bitwise-root comparisons, results are compared as 32-bit vectors, using exact signed-number conversion injectivity and ToInt32 idempotence on signed 32-bit numbers. Intermediate bitwise chains preserve those vector values. General nested bitwise expressions may remain inconclusive.
6. Decodable solver models are evaluated concretely. Node must confirm both reported values and their difference using Object.is. Otherwise the result stays `INCONCLUSIVE`.
7. An explicit `--proof` request selects a bitwise rule, exhaustive boolean proof or guarded swap, binds the source snapshots and exact IR, and checks a generated closed obligation. It never falls back to a weaker verification strategy.

Replay re-emits **only validated primitive IR** with positional inputs and fixed operation names. It never evaluates supplied source, imports, user property accesses or arbitrary calls. Number constants use DataView bit reconstruction. Return labels are validated and JSON escaped as data. Node gets a two-second process deadline and a 64 MiB V8 heap limit. This prevents execution of arbitrary candidate code by construction; it is not a general-purpose sandbox for future language extensions. V8 heap limits do not cap total process RSS. Such extensions require OS filesystem, network, secret, CPU and total memory isolation before execution is enabled.

The Linux subprocess backend has a five-second solver timeout, seven-second process deadline, 512 MiB solver budget and ten-million solver resource units. Each source is limited to 64 KiB and 2,048 syntax units before Oxc runs. Each ASCII alphanumeric/underscore/dollar run counts once. Every other non-ASCII-whitespace byte counts once, including punctuation, comment contents and UTF-8 bytes. This conservative proxy can reject valid sources. For named comparisons, record mode or above 96 units, parsing and semantic analysis use a scoped thread with a 64 MiB stack reservation. This is a practical guard against deep input, without a formal stack bound for all parser paths. Lowered expression depth is capped at 128, expanded result IR is at most 4,096 nodes, and all retained local bindings together are capped at 16,384 nodes. Metrics cached with bindings enforce these limits before substitution clones. Tool-version subprocesses have a two-second deadline and are queried only when used; unused tools are reported as `not_used`. Budget rejection is explicit. Resource exhaustion never becomes equivalence. `TIMEOUT` denotes a reported timeout; other resource exhaustion is `INCONCLUSIVE`.

## Evidence and trust

See the [specification audit](docs/specification-audit.md), [architecture and IR](docs/architecture.md), [research decisions](docs/research.md), [correctness review](docs/review.md), and [measured benchmarks](../parity-cli/benchmarks/README.md).

For the default comparison, the trusted computing base includes Oxc parsing; Rust lowering, evaluation, bitwise extraction and SMT emission; Rust/compiler/hardware binary64 behavior; the Z3 implementation for `SOLVER_VERIFIED`; Node for replay; toolchain and subprocess resolution; and operating-system execution. The restricted scalar source certificates independently check translation. JSX prop proofs trust the Rust source projection. Differential tests reduce risk but do not prove conformance.

Lean checks the bitvector theorem with ordinary kernel reduction and case analysis. `#print axioms` reports only `propext` and `Quot.sound`; there is no sorry, admit, native evaluation axiom or external solver assumption. The legacy raw-Lean artifact mode accepts only byte-identical copies of its embedded audited theorem, feeds those bytes to Lean on stdin, checks successful exit, and audits the dependency output. The source-bound JSON certificate mode instead regenerates a closed obligation from validated IR and decimal source bytes. It is intentionally not a verifier for arbitrary supplied Lean scripts, whose elaborators can execute code.

The optional number certificate now checks the ToInt32 round-trip bridge, signed-result dyadic bounds and bitwise IR identity in Lean for all raw binary64 input environments. It explicitly reports standard Classical.choice alongside propext and Quot.sound. Oxc still checks strict-module validity. Mapping the Lean grammar and dyadic model to ECMAScript, selecting the grammar and binding file bytes remain trusted. The `Parity.Certificate.checkedOutput` theorem also proves the unique exact binary64 encoding of every signed 32-bit result. Recheck existing v4 certificates to obtain the new `output_encoding` evidence. See [the exact definitions, certificate contract and limits](docs/number-certificates.md).

## Contributing a rule

Start with a pair of programs that should agree and a one-token edit that should break the claim. Identify the relevant [ECMA-262 clauses](docs/specification-audit.md), the observation, and the first unsupported operation. Write down what can throw, what can be skipped and what a caller can observe.

For an example across layers, follow the [JSX scanner](src/frontend/prop_links.rs) through [declaration pairing](src/frontend/prop_links/slots.rs), [caller initialization](src/frontend/prop_links/initialize.rs), [direct helper resolution](src/frontend/prop_links/initialize/callee.rs), [Lean binding and call semantics](proofs/Initialize.lean), [slot renaming](proofs/SlotMap.lean) and [CLI rendering](../parity-cli/src/proof/prop_links.rs). Add [frontend cases](tests/prop_links.rs) and [end-to-end checks](../parity-cli/applications/prop_link_cases.py) for success, changed behavior, missing coverage and stale evidence. Update the relevant schema and document how to recheck the artifact. A new diagnostic alone earns no verification credit.

## Validation

```sh
cargo fmt --all --check
cargo clippy -p parity-core -p parity-cli --all-targets --locked -- -D warnings
cargo test -p parity-core -p parity-cli --locked
python3 crates/parity-core/conformance/check-typescript.py
python3 crates/parity-cli/check-schema.py
python3 crates/parity-cli/applications/check.py
cargo run --release -p parity-core --example benchmark --locked
python3 crates/parity-cli/benchmarks/run.py
```

The compiler check needs the root PNPM dependencies. The schema check uses Python jsonschema with Draft 2020-12 support. Both run after the debug CLI is built by Cargo integration tests. Tests require real Z3, Lean, Node and Bun and fail if unavailable. Tests include all six acceptance scenarios; concrete signed-zero, NaN, infinity, coercion and strict equality checks; unsupported and malformed source; expansion budgets; lossless JSON; arbitrary-u64 Proptest inputs; 8,424 generated Node differential evaluations; direct adversarial solver checks; solver-discovered witnesses outside the edge corpus; and forged-proof rejection. The specification corpus includes 72 cases with pinned clause references, eleven BSD-attributed Test262-derived assertions, 28,672 coercion checks against Node/V8 and Bun/JavaScriptCore, and 104 direct SMT checks. It does not run or claim conformance to the full Test262 suite. The optional proof path additionally checks exact IR obligations, 142 kernel-reduced Node conformance examples, stale-source/model rejection, artifact tampering, and exclusive artifact creation. Targeted mutations exercise independent source translation checks. A cargo-fuzz target and systematic mutation campaign remain open.

## Next milestones

1. Compose checked numeric branch swaps with per-arm bitwise rules and extend the grammar to compound boolean guards. Prove rounding and signed-zero behavior before certifying floating-point arithmetic. Keep default solver verification separate from checked proofs.
2. Expand randomized frontend/encoder differential tests, solver protocol failure injection and fuzzing. Audit floating-point and budget semantics independently before widening support.
3. Add exact ToInt32 SMT refinements; then extend returning branches to shared continuations with SSA blocks.
4. Expose a TypeScript SDK and schema-backed capability queries. Extend the project graph to inherited configs and workspace packages, validating links against bundler output.
5. Profile batched generation before persistent solver workers, bounded parallelism and content-addressed caching. Cache keys must include source, dependencies, domain, assumptions, semantic model, lowering version, solver and proof toolchains, proof rules and budgets. There is currently no persisted proof reuse, so stale-cache acceptance is impossible.
6. Extend immutable inputs to outputs and state relations only after effect and identity observations are defined. Keep AI rewriting, CEGIS and equality saturation behind a verification policy; no agent can currently submit transformations or weaken a stored baseline because neither mechanism exists yet.
