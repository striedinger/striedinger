# Checked number semantics and source-bound certificates

The optional `--proof certificate.json` path proves the bitwise union identity for the exact lowered expressions. It does not use Z3 and never silently falls back to solver verification. The default comparison command retains its existing solver behavior.

```sh
cargo build --release -p parity-cli --locked
./target/release/parity compare crates/parity-core/corpus/bitwise-original.ts.fixture crates/parity-core/corpus/bitwise-candidate.ts.fixture --domain number,number --proof /tmp/union-certificate.json
./target/release/parity verify-proof /tmp/union-certificate.json
./target/release/parity verify-proof /tmp/union-certificate.json --original crates/parity-core/corpus/bitwise-original.ts.fixture --candidate crates/parity-core/corpus/bitwise-candidate.ts.fixture
```

Artifact paths must be fresh. Certificate and SMT outputs use atomic exclusive creation, so existing sources, symlinks and artifacts cannot be overwritten. The certificate carries embedded source snapshots and can be checked after those source files are removed. Supplying both source flags additionally checks exact current source bytes; changed annotations or whitespace invalidate this binding even when behavior is unchanged. A self-contained certificate proves a statement about its embedded baseline, not an independently approved baseline. Its hash is not a signature or authorization mechanism.

## Formal definitions

`proofs/NumberBridge.lean` defines a binary64 decoder and exact number semantics. `decode : BitVec 64 → Number` extracts sign, 11-bit exponent and 52-bit fraction. It maps NaN encodings to an observational NaN class, preserves infinity signs and zero signs, and maps finite numbers to signed dyadics. Normal coefficients include the implicit leading bit and exponent bias; subnormals use exponent -1074. No host floating-point arithmetic or approximate real-number rewrite occurs inside Lean.

Semantic finite values use `(negative, significand, exponent)` denoting the signed integer significand times a power of two. This permits noncanonical representations of the same mathematical value. General equality of arbitrary dyadic representations is not used as JavaScript equality: both compared programs return bitwise results through the same `ofInt32` embedding, so their proved structural output equality implies the required return-value equality. `representable` states the binary64 dyadic bounds: significand below 2^53 and exponent between -1074 and 971. The checked `decode_representable` theorem establishes those bounds for every 64-bit input.

`toIntegerOrInfinity` divides or multiplies the magnitude by a power of two, then applies its sign, preserving infinity and mapping NaN/zeros to integer zero. `toFixedSizeInteger` handles infinity as zero and applies modulo and signed/unsigned interpretation at a provably positive width. `toInt32` composes those operations at signed width 32. See the [normative audit](specification-audit.md).

`ofInt32` embeds a signed word as an exact dyadic with exponent zero and magnitude at most 2^31. The checked theorems establish:

- `toIntegerOrInfinity_ofInt32`: integer conversion recovers that signed integer exactly.
- `toInt32_ofInt32`: recoercion recovers the original bitvector.
- `ofInt32_representable`: every result satisfies the dyadic bounds.
- `word_union`: `(a & b) | (a ^ b) = a | b` for all 32-bit words.
- `bitwise_union`: the identity survives number coercions and every intermediate number result.
- `bitwise_union_binary64`: the identity applies to inputs decoded from arbitrary 64-bit patterns.

The Lean expression interpreter supports positional number inputs and &, |, ^, ~. The approved rule currently matches `(a & b) | (a ^ b)` against `a | b`, including nested bitwise operands and frontend-substituted immutable locals. It preserves operand order and does not add commutative matching. Source parameters must have explicit `number` domains; boolean or number-undefined domains are rejected by this proof path. Unsupported rules are UNSUPPORTED even if the solver could prove them.

## Certificate validation

The `parity.certificate.v3` protocol binds the following data.

- Exact original/candidate source text and SHA-256 identities.
- Each source grammar and a SHA-256 digest of the ordered grammar pair and source hashes. Current-file rechecking requires matching grammar and bytes, even for files that parse identically in both languages.
- Exact owned semantic IR, arity and positional number domains.
- Approved rule identifier and formal semantic model version.
- SHA-256 of the embedded Lean definitions and theorem library.
- Required Lean release 4.36.0 and the exact ECMA-262 draft revision.

SHA-256 reuses the workspace's existing dependency version. Every field is regenerated from the embedded sources and current verifier before checking. Unknown fields are rejected, including unknown nested function fields. No user tactics, Lean script, source identifier or source text is interpolated into the proof. Rendering emits only fixed constructor names and validated in-range numeric input indices. Proof IR depth is capped at 48, allowing certificates to round-trip within serde_json's default nesting budget. Artifact reads are limited to 2 MiB; source snapshots remain limited to 64 KiB each.

The generated Lean obligation names the actual baseline and candidate expressions and states their equality for all raw binary64 input environments. Its proof instantiates the library theorem. Lean checks that its conclusion matches those exact expressions: mutation of the rendered candidate is rejected by Lean itself even without the Rust rule matcher. The report includes certificate, formal-model, obligation and source hashes.

The checker requires Lean 4.36.0, a successful process exit and an exact dependency audit for `Parity.Certificate.checked`. Its allowed axioms are only propext, Classical.choice and Quot.sound. There are no sorry/admit declarations, additional axioms, native_decide/native evaluation proofs or external solver assumptions. Classical.choice is part of the standard Lean logic; it is explicitly reported. Only the fixed model and generated closed obligation execute through Lean; arbitrary supplied Lean files remain rejected except the legacy byte-identical bitvector theorem.

Lean has a 20-second process deadline, a 2,048 MiB configured memory budget, and `-T200000` deterministic per-task allocation setting. The first 512 MiB experiment rejected valid elaboration and remained inconclusive; the larger explicit budget passes. These are Lean/runtime limits, not a claim about aggregate system RSS. Artifacts are written only after proof checking succeeds; a write failure cannot retain PROVEN_EQUIVALENT status. A proof timeout is TIMEOUT; any other checking or audit failure is INCONCLUSIVE.

## Scope and trust that remain

PROVEN_EQUIVALENT here means **equivalence of the exact lowered bitwise IR under the checked number model**, conditional on the declared runtime domains and isolated function scope. Parsing, name resolution and source-to-IR lowering remain trusted. Source hashes bind bytes but do not prove that lowering preserves their meaning. The restricted certificate validator, IR-to-Lean renderer, Lean toolchain/standard libraries and operating system remain trusted components.

The signed result embedding is a semantic dyadic, not a canonical binary64 output encoding. Its exact integer value and dyadic representability bounds are proved; an encoder/decoder correspondence theorem for the actual output bits is not implemented. Correspondence between the formal dyadic definitions and the ECMAScript specification and runtime remains part of the documented semantic-model trust boundary. No claim is made about full JavaScript arithmetic, effects, module behavior or unbounded input types.

Tests kernel-check 142 Node-derived concrete ToInt32 results, including NaN, infinities, signed zero, subnormal boundaries, safe-integer edges and pseudorandom raw bit patterns. Concrete examples use ordinary `decide` and kernel reduction, with explicit recursion/exponent limits raised for large finite exponents; they introduce no native-evaluation proof axiom. Additional tests corrupt the generated Lean conclusion, source snapshots, current source files, hashes, model, IR, domains, rules and toolchains. These conformance tests are evidence for the specification correspondence, not a universal runtime proof.

The next trust-boundary reductions are a checked binary64 output codec, a certificate for source-to-IR translation, and proofs linking independently validated runtime coercion implementations to these definitions. Broader proof search should follow those rather than expanding the accepted certificate language prematurely.

Versions 1 and 2 lack the current grammar binding and must be regenerated. The mathematical number model remains v2. The result protocol is v2. The raw theorem accepts the same pinned Lean release and requires the exact single expected dependency record. Source-bound proofs require the full expected dependency transcript, including model lemmas.
