# Boolean proofs and batched replay

Use the release CLI from the repository root with Linux `timeout` and Lean 4.36.0 on PATH. Outputs must be fresh.

```sh
set -e
cargo build -p parity-cli --release --locked
parity=$PWD/target/release/parity
work=$(mktemp -d)
cd "$work"
printf '%s\n' 'function f(a:boolean,b:boolean){const ok=a&&b;return !ok;}' > original.ts
printf '%s\n' 'const g=(x,y)=>!x||!y;' > candidate.js
printf '%s\n' 'const f=(x,y,z)=>(x&y)|(x&z);' > mask.js
printf '%s\n' 'const g=(x,y,z)=>x&(y|z);' > factored.js
"$parity" compare original.ts candidate.js --domain boolean,boolean --proof flags.json
"$parity" compare mask.js factored.js --domain number,number,number --proof mask.json
"$parity" verify-batch --bind-sources --emit-lean Combined.lean \
  flags.json original.ts candidate.js mask.json mask.js factored.js
sha256sum Combined.lean
lean -M2048 -T200000 Combined.lean
```

Review generated Lean before independent execution. Check the hash against `obligation_sha256` and verify the exact dependency transcript. The CLI accepts JSON certificates for batches and constructs all Lean input itself. Batch mode never runs a supplied proof script.

## Boolean proof contract

The `primitive-boolean-v1` model covers one to four positional primitive booleans at the declared arity. A TypeScript annotation cannot establish this runtime fact. Files must satisfy Oxc's strict-module checks and the [restricted function grammar](number-certificates.md#independent-translation-validation), using optional `:boolean` annotations in TypeScript. The 512-byte limit applies per file. Expressions support only the following forms.

| Expression                                  | Meaning for boolean operands                    |
| ------------------------------------------- | ----------------------------------------------- |
| `true`, `false`, references and parentheses | Literals and lexical inputs or immutable locals |
| `!x`                                        | If x then false else true                       |
| `x && y`                                    | If x then y else false                          |
| `x \|\| y`                                  | If x then true else y                           |
| `c ? t : e`                                 | Evaluate c and only the selected arm            |

Negation binds most tightly, then logical AND, logical OR and right-associative conditional expressions. All operands must be pure and boolean, including untaken branches. The grammar excludes statement-level branching, calls, nullish operands, truthiness coercion, mixed domains and effects.

Rust rejects unequal truth tables before requesting a proof. Use ordinary `compare` for concrete witnesses. Lean independently parses the bytes into named conditionals. The `lowering_correct` theorem uses induction to link successful positional substitution to lazy interpretation in the lexical environment. Both translations must equal the claimed IR and arity. `checkedIR` splits on the four possible input positions as needed and reduces cases by reflexivity. The proof covers the entire declared domain, including unused positions. `checked` requires the same successful boolean result from both byte sequences for every input environment.

The report identifies `lean-boolean-source`, rule `boolean-cases-v1`, model digest of `Boolean.lean`, and translation digest over `Translation.lean` followed by `Boolean.lean`. The generated file includes the shared lexical and environment helpers. The final boolean theorem depends only on propext and Quot.sound. It carries no binary64 output claim. As with the [number proof](number-certificates.md), the syntax correspondence, early-error checks, domain assumption, closed renderer, source binding, toolchain and host remain trusted.

## Batch contract

`verify-batch [--bind-sources] [--emit-lean fresh.lean] ...` accepts one to eight v4 certificates in order. Place flags before paths. With `--bind-sources`, each certificate must be followed by its original and candidate paths. This compares both file contents and grammar selection to the embedded snapshots. Without the flag, only embedded snapshots are checked. A digest alone cannot establish that a baseline is authorized.

- Each certificate read is capped at 2 MiB. The combined generated script is capped at 512 KiB after local substitution. The count and byte caps bound the request independently.
- One process shares model definitions and checks every member under a distinct zero-based `Parity.CertificateN` namespace. Lean has a shared 20-second deadline, 2,048 MiB configured memory limit and `-T200000` allocation setting per task. These limits govern proof checking, excluding file I/O and the separate two-second version query.
- The verifier audits the entire ordered dependency transcript, successful exit and empty stderr. Missing, repeated or unexpected records block success. Any failure leaves `entries` empty and exits 2. Use individual rechecks to diagnose a failed batch. There is no partial success or solver fallback.
- A successful [parity.batch.v1 report](../../parity-cli/batch.schema.json) exits 0. Each entry names its certificate, domain, assumptions, evidence, theorem and namespace. The shared obligation digest covers the entire script. Preserve the order for reproduction. Schema validation alone cannot verify hashes, binding or proofs.
- Batching amortizes replay of existing certificates. Generation still checks every new certificate individually. There is no persistent process, cross-request state or cache of accepted results.
