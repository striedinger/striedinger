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

The IR contains operation strings and can be constructed/deserialized by Rust consumers. Only frontend-validated IR is accepted by the CLI; public Rust callers must uphold that invariant. Unknown constructed operations panic rather than silently acquiring semantics. Future stable SDK APIs should make invalid IR unrepresentable and validate deserialized obligations.

Replay runs re-emitted validated pure expressions rather than the complete supplied source. This tests operation semantics against Node but cannot detect every lowering bug shared by the interpreter and emitter. A general source execution fallback is deliberately absent until an OS isolation boundary exists. The proof checker likewise does not run arbitrary Lean submissions.

No solver certificate is independently checked. Z3 UNSAT remains SOLVER_VERIFIED. PROVEN_EQUIVALENT from verify-proof is scoped to a 32-bit theorem and cannot be used as a source-level success without inspecting scope. There is no automatic association of arbitrary source pairs with Lean artifacts.

The implementation does not meet the eventual whole-codebase definition of done: SDK, named functions, general CFG/SSA, state, loops, dependency-aware baselines, persistent caching, parallel verification, automatic rewriting and generalized proof generation remain future milestones. The supported vertical slice is real, usable and tested; widening its guarantees requires more formal and adversarial work.

## Continuation: source-bound number proofs

The ToInt32 round-trip bridge and exact bitwise IR rule are now checked in Lean, including finite-result dyadic bounds and all raw binary64 input environments. PROVEN_EQUIVALENT for `--proof` is explicitly scoped to this formal IR model. Full source translation and an actual output-bit encoder theorem remain unproved. See [number-certificates.md](number-certificates.md) for the current contract, which supersedes the initial bitvector-only limitations above.

The review added source/model/rule/toolchain hash binding, rejection of unknown nested fields, generated-obligation mutation tests, and rechecking against current source files. Proof IR depth is limited to preserve JSON round trips. Artifact creation is exclusive, so source files and existing artifacts cannot be overwritten through --proof or --emit-smt. Proof checking uses temporary result state until artifact writing succeeds. Resource failures remain fail closed.

The previous PR's main CI and Murmur Rust checks succeeded. Murmur's separate macOS build failed in the restored llama-cpp CMake build with a missing OpenSSL::SSL target. No Parity code is linked into Murmur; that workflow was triggered by Cargo.lock. This continuation does not modify the unrelated app or its build settings.

Final continuation validation passed strict Rust formatting/Clippy and 31 Parity tests, including the real Lean and Z3 subprocess tests. The existing PNPM check again passed all 11 tasks. Three representative result classes and the new number-certificate result were checked against the updated result schema.
