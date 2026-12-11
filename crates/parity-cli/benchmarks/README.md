# Measured baseline — 2026-12-10

Release build: Rust 1.100.1, workspace opt-level=3 and thin LTO. Linux 6.18.64 x86_64, glibc 2.41, AMD EPYC 9V74, five visible virtual CPUs, 2.6 GHz reported BogoMIPS equivalent. Shared cloud machine; no CPU pinning, frequency control or filesystem cache flushing. Single-threaded application workloads. Z3 5.5.0, Lean 4.36.0, Node 26.13.1. No application cache or persistent solver workers.

Reproduce from repository root with these tools on PATH:

```sh
cargo build --release -p parity-cli --locked
cargo build --release -p parity-core --example benchmark --locked
python3 crates/parity-cli/benchmarks/run.py
for trial in 1 2 3; do target/release/examples/benchmark; done
```

Raw samples are [results.json](results.json) and [frontend-results.jsonl](frontend-results.jsonl). CLI samples start a fresh process, including tool-version discovery, source I/O, lowering, edge search, solver startup/checking when needed, and JSON serialization. One first-process sample and nine subsequent process samples per case. “Warm” means warm filesystem/tool pages, not persistent application state or proof cache. The first sample is not a controlled machine-cold measurement.

| Workload                                                        | First process ms | Warm median ms | Result          |
| --------------------------------------------------------------- | ---------------: | -------------: | --------------- |
| Required bitwise optimization                                   |            78.63 |          26.27 | SOLVER_VERIFIED |
| Identical arithmetic expression                                 |            17.55 |          17.09 | SOLVER_VERIFIED |
| Floating precision counterexample, including eight Node replays |           229.66 |         214.71 | NOT_EQUIVALENT  |
| Boolean routing predicate                                       |            28.23 |          17.42 | SOLVER_VERIFIED |
| Cache-key bitmask distribution                                  |            33.00 |          35.21 | SOLVER_VERIFIED |
| Boolean authentication conjunction reordering                   |            24.31 |          21.42 | SOLVER_VERIFIED |

Independent Lean proof command took 407.57 ms in one process sample, including startup, elaboration, kernel checking and axiom reporting. These tiny boolean authentication examples are not security audits of real applications.

For synthetic scale, the in-process microbenchmark repeats a selector-like bitwise function. The parse/lower phase parses and lowers each source afresh; the encoding phase reuses already lowered functions and regenerates obligations. Median of three trials:

| Functions | Parsing + lowering ms | SMT generation ms |
| --------: | --------------------: | ----------------: |
|       100 |                 0.134 |             0.136 |
|     1,000 |                 1.385 |             1.385 |
|    10,000 |                14.576 |            13.815 |

At 10,000 functions, these isolated phases correspond to approximately 686,000 lowerings/sec and 724,000 obligation generations/sec. **These are not verified functions per second**: neither phase includes Z3, replay, source dependency discovery, proof checking or serialization. The warm bitwise CLI median corresponds to about 27 comparisons/sec with separate solver processes; no monorepo verification throughput claim follows from it.

One separately measured bitwise CLI run reported 45,160 KiB maximum individual child/descendant RSS via Python `resource.getrusage(RUSAGE_CHILDREN).ru_maxrss`. This Linux wait-based measure is neither aggregate simultaneous memory nor an allocation count. To reproduce, launch the CLI as the only child of a fresh Python process and inspect that resource field after `subprocess.run`.

Coverage of the six benchmark workloads: five solver successes, one confirmed counterexample, zero unsupported and zero inconclusive. This intentionally supported corpus is not a codebase-wide coverage estimate. Arrays, reducers with heap mutation and data transformations over collections are unsupported and were not benchmarked as verified programs.

Not measured: controlled cold cache latency, cache-hit latency (no cache), allocation counts, whole-module coverage, whole-monorepo solve/proof scaling and multicore speedup (no parallel batch API). No results are estimated for those categories. Startup dominates these small CLI comparisons: final bitwise sample solver time was 29.42 ms, versus microseconds for lowering/encoding. A batch API and reusable solver contexts are therefore higher-value next experiments than aggressive IR allocation tuning. Batching all witnesses into one Node process reduced warm negative-case latency from 214.71 ms to 37.90 ms (about 5.7×) while still requiring every witness to replay successfully. Pre-optimization samples are retained in [before-batching.json](before-batching.json). The measured bitwise latency varied between runs, illustrating shared-host noise.

## Number certificate continuation — 2026-12-11

The optional source-bound number-semantics proof path was measured separately with `python3 crates/parity-cli/benchmarks/number-proof.py` after a release build. Five fresh-process generations and five independent rechecks, with no proof cache, on the same shared machine and pinned toolchains:

| Operation                                                                          | Median ms |
| ---------------------------------------------------------------------------------- | --------: |
| Compare, generate exact-IR obligation, check Lean, write certificate               |    835.68 |
| Independently revalidate certificate against both current sources and recheck Lean |    729.60 |

Maximum individual child/descendant RSS over these samples was 841,768 KiB using Linux RUSAGE_CHILDREN. This is not aggregate simultaneous memory or an allocation count. Lean's configured memory budget is 2,048 MiB. Both paths returned PROVEN_EQUIVALENT with the explicitly restricted number-semantics IR scope. These are solver-independent proof checks; no solver certificate or unchecked native evaluation is used. The implementation currently elaborates the fixed model on every invocation; compiled model reuse is a future performance experiment that must preserve toolchain/model/axiom binding. [Raw samples and evidence identities](number-proof-results.json) accompany the script.

## Additional review measurements — 2026-12-11

[review.py](review.py) compares two release binaries with twelve alternating fresh-process samples per version, checking the expected verification outcome each time. [review-results.json](review-results.json) records samples and binary SHA-256 identities. The baseline is fac7008, before explicit strict-module semantic validation, bounded binding metrics, lazy tool-version queries and the structural corpus skip.

```sh
python3 crates/parity-cli/benchmarks/review.py --before /path/to/fac7008/parity --after target/release/parity
```

| Workload                                      | Before median ms | After median ms |
| --------------------------------------------- | ---------------: | --------------: |
| Identical four-parameter arithmetic functions |            17.99 |           13.97 |
| Bitwise optimization                          |            25.98 |           21.87 |
| Precision counterexample and replay           |            32.32 |           29.90 |

The after version adds semantic syntax validation while removing redundant work; it preserves the expected results. These are warm-filesystem process measurements on the same shared host, with no application/proof cache. The roughly 21% identity and 15% bitwise reductions are observations on these workloads, not universal throughput claims. Small changes, including the counterexample difference, are sensitive to scheduling noise.

[review-frontend-results.jsonl](review-frontend-results.jsonl) holds three further trials of the existing 100/1,000/10,000-function phase benchmark. At 10,000 functions, medians were 22.00 ms for parsing/lowering including semantic validation and 13.44 ms for SMT generation. Historical frontend measurements lacked the semantic pass, so they should not be used as a controlled before/after optimization comparison.
