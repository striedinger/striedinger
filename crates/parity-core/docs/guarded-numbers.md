# Checked numeric selections

This page describes an explicit domain. Omit `--domain` for [all modeled inputs](architecture.md#default-inputs), including booleans, null and undefined.

The `guarded-swap-v1` rule exchanges two numeric branches and inverts a primitive boolean guard. For example, a rewrite can put the cached response first while preserving the live result when requested.

From the repository root with the [CLI prerequisites](../README.md#run), run the following.

```sh
set -e
cargo build -p parity-cli --release --locked
parity=$PWD/target/release/parity
work=$(mktemp -d)
cd "$work"
printf '%s\n' 'const pick=(enabled:boolean,live:number,cached:number)=>enabled?live:cached;' > pick.ts
printf '%s\n' 'const pick=(useLive,x,y)=>!useLive?y:x;' > swap.js
"$parity" compare pick.ts swap.js --domain boolean,number,number --proof pick.json
"$parity" verify-proof pick.json --original pick.ts --candidate swap.js --emit-lean Pick.lean
```

Expect `PROVEN_EQUIVALENT` with evidence kind `lean-guarded-source`. To see a counterexample, try a candidate that inverts the guard but leaves the branches in place.

```sh
printf '%s\n' 'const pick=(useLive,x,y)=>!useLive?x:y;' > broken.js
"$parity" compare pick.ts broken.js --domain boolean,number,number
```

This exits 1 with `NOT_EQUIVALENT`. Explicit proof requests for an unmatched rule exit 2 with `UNSUPPORTED`. Use the ordinary comparison path to seek differences.

## Checked language and assumptions

- Require exactly one primitive boolean followed by one to three primitive numbers. Callers must establish the runtime types. TypeScript annotations are optional and cannot establish the domain.
- Each file contains a single `const` arrow with parenthesized parameters, an expression body and an optional final semicolon. The TS parser accepts optional `:boolean` on the flag, `:number` on number parameters and an optional `:number` return annotation. The [proof language limits](number-certificates.md) apply, including 512 bytes per file.
- The test must be the first parameter or its direct negation. The arms can contain references to the numeric parameters, parentheses and the bitwise operations `~`, `&`, `^` and `|`. Neither arm can reference the guard. There are no calls, locals, arithmetic, nested conditionals, numeric guards or effectful expressions. Both arms must type check even if a caller expects only one to run.
- Both directions of the swap are supported. After positional renaming the arms must match exactly in reverse order. The rule does not combine algebraic simplifications with the swap.

## Evidence

[Guarded.lean](../proofs/Guarded.lean) uses a typed choice with a polarity and two numeric expressions. Its byte parser reuses the independent bitwise grammar. It checks the flag name and excludes it from the numeric environment. Numeric input positions start at one. Named source execution negates the flag when requested and interprets only the selected arm. The positional evaluator selects the first arm when the flag differs from the polarity.

`translation_correct` proves that successful translation preserves named execution, using `Source.lowering_correct` for the numeric arm. The kernel checks both source translations against the claimed arity and IR. It checks the exact swapped structure and applies `swap_correct`, proved once for both guard values and both polarities with arbitrary numeric arms. This avoids reducing nested binary64 conversions in each new proof. The final `checked` theorem quantifies over the flag and every binary64 input pattern. It establishes a common successful modeled return. The audited final dependencies are propext and Quot.sound.

The `guarded-binary64-v1` model digest covers NumberBridge.lean followed by Guarded.lean. The `guarded-source-v1` translation digest covers Translation.lean followed by Guarded.lean. Both are recorded in v4 certificates. Single and [batch](boolean-and-batch.md) checks regenerate obligations from snapshots. Bind both current files to check a working tree. The trust boundaries include strict module validity, agreement of the restricted grammar and number model with ECMAScript, the source and domain binding, the renderer, Lean kernel, toolchain and host.

The observation is Object.is on numeric returns. The decoder distinguishes signed zeros and merges NaN payloads. A branch may return any input number directly, so there is no signed integer output encoding claim. This rule proves neither floating-point identities nor the validity of an application's runtime input assumptions.
