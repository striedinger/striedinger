# Parity benchmarks

## Source translation in Lean

[Five v4 proof runs](translation-proof.json) at `a0f0da7` measured a median **1,173.39 ms to create** the certificate and **1,127.95 ms to recheck** it against the two files. The example rewrites `(a & b) | (a ^ b)` to `a | b`. Each certificate was 1,559 bytes. The largest individual child or descendant used 857,248 KiB peak RSS. Model elaboration and kernel checking dominate the elapsed time. Each run starts Lean from scratch and verifies that the certificate and translation metadata agree.

The [earlier measurements](measurements.md) include the previous v3 IR proof, CLI and frontend workloads, witness batching experiment and paired code review runs. The recorded v3 medians were 732.42 ms to create and 697.72 ms to recheck. The runs used the same example on a shared host at different times. The figures give an approximate cost comparison. They do not isolate the translation overhead.

## Reproduce

Use the pinned tools on PATH at the repository root. Run on a clean checkout so the recorded revision identifies the measured engine. To reproduce the source translation measurement, run the following commands.

```sh
cargo build --release -p parity-cli --locked
python3 crates/parity-cli/benchmarks/number-proof.py > /tmp/translation-proof.json
```

To repeat the full historical table workflow, use the revision recorded in [verified-cli.json](verified-cli.json). Running the workflow on a newer checkout replaces all three inputs with measurements of that revision.

```sh
set -e
d=crates/parity-cli/benchmarks
cargo build --release -p parity-cli --locked
cargo build --release -p parity-core --example benchmark --locked
python3 "$d/run.py" > "$d/verified-cli.json"
python3 "$d/number-proof.py" > "$d/verified-proof.json"
for trial in 1 2 3; do target/release/examples/benchmark; done > "$d/verified-frontend.jsonl"
python3 "$d/report.py" > "$d/measurements.md"
pnpm exec oxfmt "$d/measurements.md" "$d/verified-cli.json" "$d/verified-proof.json"
```

## Method and limits

The December 12 run used Linux x86_64, AMD EPYC 9V74, five visible virtual CPUs, Rust 1.100.1 with the workspace release profile, Node 26.13.1, Z3 5.5.0 and Lean 4.36.0. The cloud host was shared. There was no CPU pinning, frequency control, filesystem cache flush or persistent application cache.

Each CLI sample starts a fresh process including source reads, parsing, lowering, any edge search, tool startup, solving or replay, and JSON serialization. Warm refers to subsequent processes with warm filesystem pages. The initial sample does not measure a controlled cold host. Every sample must return the expected status and exit code. The source-bound proof run also checks that both files match and the generated and rechecked artifacts agree. Linux RUSAGE_CHILDREN maximum RSS describes the largest individual child or descendant. It does not measure aggregate simultaneous memory.

The microbenchmark repeats a selector-like function, parsing each source afresh and reusing already lowered IR for SMT generation. Its timings cannot establish verified functions per second. The six CLI cases exercise primitives, including routing, cache masks and authentication-like predicates. They do not estimate codebase coverage. There is no batch solver, multicore scaling study, cache-hit measurement, allocation profile or collection benchmark. Tool process startup and Lean model elaboration are substantial costs. A future reuse experiment must retain model, toolchain and proof dependency checks.

The historical [v1 number proof samples](number-proof-results.json), [original frontend trials](frontend-results.jsonl), and [frontend review trials](review-frontend-results.jsonl) predate grammar-bound certificates. Historical paired CLI samples used fac7008 as the baseline. To repeat a paired experiment, use `python3 crates/parity-cli/benchmarks/review.py --before /path/to/old/parity --after target/release/parity`. Scheduling noise limits small-difference interpretation.
