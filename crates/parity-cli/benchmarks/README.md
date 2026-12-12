# Parity benchmarks

[Measurements generated from the raw samples](measurements.md) include the current release build, the historical witness batching experiment and the paired code review runs. Each table links to its own input. The current CLI and proof files record the engine commit, executable SHA-256, model and tools.

## Reproduce

Use the pinned tools on PATH at the repository root. The commands below replace the three current measurement files and regenerate the tables. Run on a clean checkout so the recorded revision identifies the measured engine.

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
