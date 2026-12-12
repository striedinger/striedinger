# Correctness review and remaining risks

The implementation was reviewed again against acceptance examples and with attention to false-positive equivalence. This was a separate review pass by the implementing agent, not an independent third-party audit.

## Findings fixed

- Initial `bv_decide` proof checking revealed a native-evaluation axiom. Replaced with bit-extensionality and exhaustive boolean cases; Lean reports only propext and Quot.sound.
- Unconstrained ToInt32 on nested bitwise intermediates prevented proving the mandatory optimization. A bitvector-root extraction now uses exact signed-32 round trips. This fixes verification coverage, not a claimed solver counterexample. Added the real-Z3 end-to-end regression.
- Function bindings named NaN, Infinity, undefined or Math could shadow trusted constants/intrinsics. Reserved function names, parameter bindings and locals are rejected, as are duplicate/substituted locals. Forward unresolved references fail closed.
- Repeated immutable-local substitution can grow exponentially. Expanded expressions are capped at 4,096 nodes before subsequent substitutions; source and AST-depth budgets also apply. Adversarial doubling chains are rejected.
- A numeric u64 JSON payload would be rounded by ordinary JavaScript JSON consumers. Number payloads now use 16-digit hex strings; NaN payloads, signed zeros and infinity round-trip exactly.
- Proof-file path checking alone permits file replacement races. Only bytes matching the embedded theorem are accepted and those same bytes are sent to Lean on stdin.
- Unbounded source reads could allocate beyond the source budget if a file changed after metadata inspection. Reads now stop at 65,537 bytes and lowering enforces the 65,536-byte limit.
- SMT SAT can be spurious under a coercion abstraction. A concrete interpreter difference and successful Node confirmation are required before NOT_EQUIVALENT; models that cannot be decoded or replayed stay inconclusive.
- Solver UNSAT handling rejects encoding diagnostics and abnormal process exits; the known model-unavailable response after an UNSAT query is allowed. The query requests reason-unknown so reported timeouts are distinguishable from other unknown results.

## Evidence

The new suite has 16 test functions, including default Proptest generation and a 6,300-evaluation Node differential test. Real-Z3 and real-Lean tests are mandatory rather than skipped when tools are missing. A direct SMT suite bypasses corpus rejection and checks that known incorrect floating/short-circuit/nullish rewrites never produce UNSAT; unknown is accepted as safe incompleteness.

Repository validation passed the existing PNPM check (11 tasks, 319 test files, 1,614 tests), the affected-crate selector's nine tests, and the Rust workspace tests excluding the separate Murmur native/audio crates (178 tests including Parity). The initial web check ran with the environment's Node 24/PNPM 11 shims despite the top-level pinned command; pinned Node 26.13.1 and PNPM 12.23.0 were then installed for final checks. Murmur's platform/audio dependencies and the Pokémon Showdown oracle integration were not provisioned or claimed tested. No web source or deployment configuration changed.

Batching all counterexample witnesses into one bounded Node process reduced measured replay latency while retaining all-witness confirmation. Standalone source corpus files use `.ts.fixture` so Knip does not treat them as unused application entry points. Final PNPM checks passed with pinned tools and the normal task cache. Three representative result classes also validated against the published JSON Schema.

## Remaining correctness risks

The source-to-IR bridge, binary64 interpreter and SMT encoding are trusted handwritten implementations. Lean is not yet the authoritative complete primitive semantics. Differential tests and Proptest are evidence, not a proof of conformance. No complete Test262 corpus, fuzz campaign, mutation campaign or independent formal frontend validation exists. The direct bitvector extraction relies on a reviewed ToInt32 round-trip lemma not yet checked in Lean.

At the initial review, the IR contained operation strings and could be constructed/deserialized by Rust consumers. Only frontend-validated IR is accepted by the CLI; public Rust callers must uphold that invariant. The December 12 revision below supersedes that API.

Replay runs re-emitted validated pure expressions rather than the complete supplied source. This tests operation semantics against Node but cannot detect every lowering bug shared by the interpreter and emitter. A general source execution fallback is deliberately absent until an OS isolation boundary exists. The proof checker likewise does not run arbitrary Lean submissions.

No solver certificate is independently checked. Z3 UNSAT remains SOLVER_VERIFIED. PROVEN_EQUIVALENT from verify-proof is scoped to a 32-bit theorem and cannot be used as a source-level success without inspecting scope. There is no automatic association of arbitrary source pairs with Lean artifacts.

The implementation does not meet the eventual whole-codebase definition of done: SDK, named functions, general CFG/SSA, state, loops, dependency-aware baselines, persistent caching, parallel verification, automatic rewriting and generalized proof generation remain future milestones. The supported vertical slice is real, usable and tested; widening its guarantees requires more formal and adversarial work.

## Continuation: source-bound number proofs

The ToInt32 round-trip bridge and exact bitwise IR rule are now checked in Lean, including finite-result dyadic bounds and all raw binary64 input environments. PROVEN_EQUIVALENT for `--proof` is explicitly scoped to this formal IR model. Full source translation and an actual output-bit encoder theorem remain unproved. See [number-certificates.md](number-certificates.md) for the current contract, which supersedes the initial bitvector-only limitations above.

The review added source/model/rule/toolchain hash binding, rejection of unknown nested fields, generated-obligation mutation tests, and rechecking against current source files. Proof IR depth is limited to preserve JSON round trips. Artifact creation is exclusive, so source files and existing artifacts cannot be overwritten through --proof or --emit-smt. Proof checking uses temporary result state until artifact writing succeeds. Resource failures remain fail closed.

The previous PR's main CI and Murmur Rust checks succeeded. Murmur's separate macOS build failed in the restored llama-cpp CMake build with a missing OpenSSL::SSL target. No Parity code is linked into Murmur; that workflow was triggered by Cargo.lock. This continuation does not modify the unrelated app or its build settings.

Final continuation validation passed strict Rust formatting/Clippy and 31 Parity tests, including the real Lean and Z3 subprocess tests. The existing PNPM check again passed all 11 tasks. Three representative result classes and the new number-certificate result were checked against the updated result schema.

## Additional correctness and performance review — 2026-12-11

This was another implementation-agent review pass, not an independent third-party audit. Both workflows at fac7008 were green, including Murmur's macOS build; the earlier OpenSSL/CMake failure did not recur. Passing CI did not prevent this pass from finding defects.

### Findings fixed

1. **Unreported source-mode assumption and missing early-error validation.** Oxc's `SourceType::ts()` auto-selected script mode for isolated snippets, and parsing alone did not check all semantic syntax errors. Consequently `const f=(eval)=>eval` could receive SOLVER_VERIFIED while being invalid when consumed as an ECMAScript module. It is valid as a sloppy script, so this was specifically a strict-module applicability failure rather than a counterexample to that script's identity behavior. The frontend now explicitly uses module mode, runs Oxc's compiler semantic checker and rejects all diagnostics. Results report `source_mode: "strict module"`. Existing evidence involving strict-invalid sources must be rerun; certificates reparse their snapshots and now reject such inputs.
2. **Timeout status was lost during proof creation.** Proof checks populated a temporary result before artifact writing. An early error return discarded TIMEOUT, leaving INCONCLUSIVE. Timeout status and proof duration now propagate without retaining any success status. The legacy Lean path and solver also preserve process deadline results. A fault-injection test exercises the timeout path without a 20-second wait.
3. **Substitution limits were incomplete and repeatedly traversed IR.** Only individual result size and source AST depth were checked. Long local-variable chains could produce deeper expanded IR, and many retained copies could consume memory beyond the intended expression budget. Binding metrics now bound expanded depth at 128, result nodes at 4,096 and aggregate retained local nodes at 16,384 before cloning. Budget accounting replaces recursive subtree-size scans at every AST node.
4. **Solver success parsing was too permissive.** The previous handler accepted UNSAT followed by unexpected extra status lines if no generic error was seen. The handler now requires the complete expected UNSAT/reason/model-unavailable protocol, no unexpected stderr and an allowed exit status. Fault tests reject contradictory, truncated and malformed responses. Real Z3 tests remain mandatory.
5. **Early subprocess exit could lose status and leave a child uncollected.** Stdin-write errors now still wait for the child. Incomplete delivery never becomes success, while a real process-timeout exit remains TIMEOUT.

### Measured optimization and validation

Tool versions are queried lazily only for tools actually used, with two-second version-query deadlines. Structurally identical IR skips redundant deterministic counterexample enumeration but still requires the solver check. There is no new proof cache, unchecked rewrite or weaker fallback.

Twelve alternating fresh-process samples per version on the same shared cloud host measured median latency before/after as 18.43/14.59 ms for identical four-parameter functions, 26.55/22.59 ms for the bitwise law, and 33.35/32.71 ms for the precision counterexample. Outcomes are asserted by the benchmark script. Shared-host noise limits small-difference interpretation. The before binary is fac7008; binary hashes and raw samples are stored with the results.

The revised frontend includes semantic validation, so historical parse-only measurements are not a controlled speed comparison. Its three-trial median parsing/lowering time for 10,000 repeated selector-like functions was 22.00 ms; median SMT generation was 13.44 ms. Those phases exclude solver/proof checking. Lean startup/model elaboration remain the dominant proof-path cost; repeated elaboration and roughly 0.8 GiB individual-process RSS remain known performance limitations. No global optimality or bug-free claim follows from these measurements.

Validation passed 40 Parity tests, strict Clippy, rustfmt and all 11 existing PNPM tasks. Tests cover the strict-mode source rejection, proof and subprocess timeout propagation, malformed solver success responses, expanded/local IR budgets and unused-runtime avoidance, alongside the existing real-solver/proof and differential corpus. Formal source translation, output-bit encoding, a larger fuzz/mutation campaign and a genuinely independent audit remain outstanding.

## Specification-directed audit — 2026-12-11

The supported runtime operations were reviewed against pinned ECMA-262 draft clauses, Node 26.13.1's bundled V8 sources, JavaScriptCore source and official TypeScript documentation. The clause/source index, explicit boundaries and reproduction instructions are in [specification-audit.md](specification-audit.md).

No runtime discrepancy was found in the new checked subset. Rust, Node/V8 and Bun/JavaScriptCore agreed on 72 golden cases and 28,672 ToInt32 patterns checked against exact-integer reference arithmetic. Direct SMT checks independently required UNSAT for 52 correct constant cases and SAT for 52 wrong results. The 20 bitwise golden cases remain outside that exact SMT test lane because the solver encoding deliberately overapproximates coercion.

The audit did identify an abstraction boundary worth correcting: the former Lean `truncate` helper fused integer conversion with infinity-to-zero handling. This was correct for its only caller, ToInt32, but did not model the separate ToIntegerOrInfinity operation and would be unsafe to reuse as that operation. It now preserves infinity in an explicit extended-integer type until fixed-width conversion. Zero, NaN, infinity and round-trip lemmas are checked; the full certificate theorem still uses only the standard approved Lean axioms. Certificate/model v2 explicitly binds the normative draft revision and rejects stale v1 bindings.

SameValue is now one shared primitive observation method rather than separate copies in the CLI and core consumers. TypeScript 7.0.2's compiler confirmed erasure of annotations/assertions and runtime enum emission in a selected explicit fixture, run on Node and Bun. Assertions/enums remain unsupported by Parity. New tests reject effectful/object coercions while independently checking the standard's evaluation-order examples on the actual engines. CI provisions checksum-verified Bun and pinned Node for those tests.

These are focused conformance checks, not a complete Test262 run, an independent third-party audit or a proof of whole-language/runtime correctness. Source-to-IR translation, the output-bit codec, complete effect/exception modeling and broader fuzzing remain outstanding.

## December 12 review fixes

The review reproduced a false `SOLVER_VERIFIED` for JavaScript `x => Math.max < x > (1,2)` compared to `x => Math.max(1,2)`. Node and Bun evaluating a reviewed .mjs fixture returned false and 2 at zero. TypeScript mode had erased the comparison as a generic argument. Replaying the same IR could also confirm a spurious difference. The frontend now selects each grammar explicitly, rejects generic calls and checks grammar-bound certificates. The affected comparison is unsupported. Previous reports need rechecking.

Regression coverage in `parity-cli/tests/review.rs` exercises both engine oracles, stale or changed grammar bindings, malformed policy flags, pre-parser budgets for source and certificate inputs, and subprocess errors. Fault injection checks that contradictory Lean diagnostics, an abnormal zero-argument Z3 exit and wrong individual replay values never produce success. Replay timeouts remain TIMEOUT. The schema check distinguishes raw bitvector evidence from formal number IR evidence. Neither establishes frontend correctness.

Core tests exercise invalid deserialized operators, indices and input lengths. Each parameter now receives single-coordinate edge cases before the mixed search, including a fourth-position bitwise counterexample previously missed. TypeScript emission and schema checks run in affected CI. [Generated measurements](../../parity-cli/benchmarks/measurements.md) keep historical runs separate and check each new workload outcome before timing results are accepted.

The syntax preflight is conservative and the larger parsing stack is an engineering limit. The frontend still runs in-process. General untrusted source execution remains disabled. Future syntax expansion requires further parser resource testing and independent translation checks.

## Independent validation of bitwise source translation

The v3 checker recomputed the claimed IR with the same frontend that produced it. A deterministic translation error could survive that check. In v4, Lean also parses the exact byte lists and verifies arity, positional input references and ordered immutable substitution against the IR. A general induction theorem connects named interpretation to the positional evaluator.

Three mutations leave the standalone IR proof valid while changing a candidate operator, parameter reference or arity. Lean rejected all three translation obligations. The first run showed Lean tactic error recovery could misclassify a translation mismatch as unsupported syntax. The diagnostic now requires a direct term showing parser rejection. The tests distinguish a grammar refusal from a conflicting translation. Both outcomes prevent a certificate.

The suite checks all nine binary operator precedence pairs, malformed syntax, forward references, line terminators, duplicate bindings, wrong language, old formats, translation model changes and a standalone mixed JS/TS proof with typed locals. These checks address the restricted proof language only. The interpreter's correspondence to ECMAScript, strict early errors, caller-selected grammar and domain, and the general SMT frontend remain trust boundaries.

## Signed integer output proof

The original certificate established equal dyadic returns. A successful ToInt32 round trip alone would miss a faulty encoder that returned negative zero, truncated fractions or integers offset by a multiple of 2^32. The new theorem compares exact magnitudes and signs, proves uniqueness across all 64-bit patterns and separately establishes the ToInt32 round trip.

In a mutation test, changing the encoder's zero branch to emit negative zero leaves the source theorem intact but causes Lean to reject the output theorem. Additional tests check 182 exact conversions in Rust, V8, JavaScriptCore and Lean. The report schema separates historical source proofs from proofs with checked encoding. The proof remains conditional on the formal decoder's correspondence to the specification.

## Batch verification and boolean cases

The checker constructs each obligation from a fully regenerated certificate. It never splices supplied scripts. Each position receives distinct theorem names, including repeated certificates. A missing entry or a duplicate audit transcript cannot account for a different position. Tests force both transcript faults and a timeout, reject a stale second source, and exercise a Lean-only grammar rejection after a valid first entry. The CLI returns no proof entries in every failed case.

A separate mutation changes a boolean branch in both source and IR. Its translation still checks, but the kernel rejects equivalence. The tested input budget also covers short source files whose substituted boolean locals produce an oversized combined script. Limits apply to the entire batch, so one difficult member can prevent any result. Smaller batches and standalone checks remain available.

## Optional input domains and guarded values

A mixed-input SAT response could previously use a wrong binding name or selector width and still be reported as a solver witness. The positional decoder extracted bit literals from anywhere in stdout. A test returned `r1` for a one-argument function and a one-bit selector for a two-bit input. Concrete evaluation and Node still confirmed the real difference at 42. The issue was incorrect attribution of evidence to a malformed model.

The CLI now requires the exact SAT header and ordered name/value pairs with the widths requested by the emitter. Missing, duplicate, malformed or trailing fields leave the result inconclusive without starting Node. Genuine witnesses still require concrete evaluation and replay. Default and explicit comparisons use the same decoder.
