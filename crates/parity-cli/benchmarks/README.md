# Parity benchmarks

## Application graph

[Reproduce the measurement](application-graph.py) from the repository root with both historical commits available and an unused output directory.

```sh
cargo build --release -p parity-cli --locked
python3 crates/parity-cli/benchmarks/application-graph.py /tmp/parity-graph-run
```

The full comparison uses `apps/web` at `7a3cf79aa607462cf73782ca5bc2a707d70b080a` and `c67459fc59bb23edbadb230d3e4129dc9e45e2db`. The controlled comparisons take only the 12 parameter relocations from the candidate and keep all other files at the baseline. Each includes the providers' transitive local dependencies. The last two also include all 109 direct importers and their dependencies, including literal worker targets. The harness checks every emitted module digest against its historical counterpart.

| Comparison                          | Modules before / after | Result            | Total ms | Graph ms | Lean ms |
| ----------------------------------- | ---------------------- | ----------------- | -------: | -------: | ------: |
| Full Git revisions                  | 2,647 / 2,655          | NOT_EQUIVALENT    |   12,041 |    1,042 |   1,896 |
| Providers                           | 172 / 172              | PROVEN_EQUIVALENT |    1,930 |        8 |   1,139 |
| With importers                      | 822 / 822              | UNSUPPORTED       |    5,066 |      170 |   1,337 |
| With importers and `--bundler-urls` | 822 / 822              | PROVEN_EQUIVALENT |    5,335 |      172 |   1,566 |

Single samples from the v3 release CLI while other tests were running on the shared host described below. Each invocation starts a fresh process. Total includes Git access in the full comparison and excludes final JSON output. The graph and proof columns exclude compilation and input preparation. The two importer runs differ by the [URL host contract](../../parity-core/docs/application-graph.md#follow-worker-requests) covering 13 module URL sites. Their timing difference cannot isolate the cost of that contract.

The historical rewrite removed `async` from the named public export `importMessageKey`. The replacement can serve as a constructor. With a null `crypto` global, a call also throws synchronously where the original returned a rejected promise. The restricted worker confirms these observations against both emitted modules in QuickJS. That v3 run stopped at one witness and still lists 429 changed executions, 142 dependency changes and eight new modules without a decision. The observation includes every original module as an entry. A route-level failure would require evidence that a caller reaches the difference.

## Shared continuations

Run this from the repository root after building the release CLI with the [pinned tools](../README.md#build-from-source). Both Git objects from the application graph benchmark must be present. Use a fresh output directory.

```sh
python3 -B crates/parity-cli/benchmarks/shared-continuations.py /tmp/parity-continuations
```

The [driver](shared-continuations.py) first compares the actual historical snapshots with both bundler contracts. It then creates a controlled baseline **from the later revision**. Each of the 66 direct importers gets its own private copy of the existing await helper in place of the import. The provider file is omitted on that side. The candidate retains the exact later revision. Fixture generation replaces one exact import per owner selected from compiler edges. The verification pipeline reparses both trees and checks all candidate module digests against the original compilation.

| Comparison                                                                                                  | Original → candidate modules | Result                                                                                              |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------: | --------------------------------------------------------------------------------------------------- |
| Historical, both contracts                                                                                  |                2,647 → 2,655 | Two confirmed differences, 578 unresolved paths, 12 blocked module instances and four artifact gaps |
| Controlled, 468 reverse-reachable modules including the helper and their forward dependencies, URL contract |                2,363 → 2,364 | All obligations closed                                                                              |
| Controlled, every emitted module outside `scripts/` and all requested local assets, both contracts          |                2,643 → 2,644 | 2,577 identities, 66 extractions and one shared provider                                            |

The last row ran in 7,384, 7,437 and 10,438 ms while other validation work shared the host. Median reported duration was 7,437 ms with separate medians of 3,895 ms for both compiler invocations combined, 521 ms for graph analysis and 1,438 ms for Lean. The graph and snapshot hashes agreed across all three runs. Durations come from the CLI before final output serialization and exclude fixture construction. Measurements used a shared Linux x86-64 AMD EPYC 9V74 host with four CPUs of quota, Rust 1.100.1 release, TypeScript 7.0.2, Node 26.13.1 and Lean 4.36.0. Each sample starts a fresh process without clearing the filesystem cache. These are measurements for one extraction with substantial unchanged code.

The historical input includes 72 new direct calls aligned to earlier `.then` sites. For 61 the handler comparison found a common prefix with conditional undefined completion. Eleven remain unresolved at that step. The separate analysis of all handlers including attached catches aligned 66 sets of callbacks with undefined normal returns. It found linked async producers at 25 sites, conditional discard rules at 23 sites and cleanup guards at 21 sites. These counts overlap. No such match proves that the surrounding schedule, bindings or observations agree. The controlled web comparison excludes 11 script modules and unrequested assets. It establishes the extraction under the [reported host assumptions](../../parity-core/docs/application-graph.md). It does not certify the historical rewrite or a production deployment.

The v5 control run first restores the `async` modifier in a temporary copy of the historical candidate. The emitted chat module becomes identical and the clipboard difference remains. Restoring the baseline clipboard source as well leaves 578 unresolved paths, 12 blocked module instances and four declaration-file gaps. The untouched Git comparison took 7,587 ms, the first repair took 10,149 ms and the second took 8,626 ms. Only the last returned `UNSUPPORTED`. Both repairs use temporary directories.

## Discarded reactions

Run the [driver](discarded-reactions.py) from the repository root with the release CLI and the two Git objects listed above.

```sh
python3 -B crates/parity-cli/benchmarks/discarded-reactions.py /tmp/parity-reactions
```

The driver finds callers of the new private await helper whose **entire enclosing modules** match the [discarded reaction rule](../../parity-core/docs/application-graph.md#verify-a-discarded-reaction). In the full historical comparison these still have an unaccounted consumer of the same helper. The controlled run starts from the earlier revision, takes only those 12 later callers and the new helper, and keeps every other module at the earlier revision. The group contains 13 registrations. Git supplies the exact source files. Each positive run checks emitted module hashes against their respective historical compiles.

| v5 comparison                                    | Original → candidate modules | Result            | Total ms |
| ------------------------------------------------ | ---------------------------: | ----------------- | -------: |
| Full historical snapshots                        |                2,647 → 2,655 | NOT_EQUIVALENT    |    6,779 |
| Callers and dependencies, default Promise policy |                      78 → 79 | UNSUPPORTED       |    1,352 |
| Same inputs with intrinsic Promise contract      |                      78 → 79 | PROVEN_EQUIVALENT |    1,304 |
| Also replace the clipboard producer              |                      78 → 79 | NOT_EQUIVALENT    |    1,648 |
| Controlled non-script web tree, median of three  |                2,636 → 2,637 | PROVEN_EQUIVALENT |    5,666 |

All runs enable both bundler contracts. Only the second row omits `--assume-promise-intrinsics`. The last row includes every emitted baseline module outside `scripts/` and all requested local assets. Three fresh processes took 5,790, 5,666 and 5,374 ms. Snapshots and graph outputs agreed. Separate medians were 3,063 ms for both compiles combined, 252 ms for graph analysis and 932 ms for Lean. The other rows are single samples. Times exclude fixture preparation and final JSON serialization. A shared Linux x86-64 AMD EPYC 9V74 host with four CPUs of quota also ran validation work. Filesystem caches were retained. Tool versions were Rust 1.100.1 release, Node 26.13.1, TypeScript 7.0.2 and Lean 4.36.0.

The two historical witnesses involve `importMessageKey` and `copyText`. Of 578 unresolved paths, 428 changed execution, 130 changed dependencies, 12 have unaccounted consumers and eight are new modules. The search examined seven eligible pairs and confirmed one async producer with four registration links. Both the full run and the 78-module control replay missing and rejected clipboard access under a [synthetic host](../../parity-core/docs/application-graph.md#observe-an-async-producer). The original uses a successful legacy fallback and fulfills with true. The candidate skips it and fulfills with false. These observations establish a difference under the host contract. They do not establish intent, browser compatibility or caller reachability.

## Mixed proof replay

[Four paired trials](proof-batch.json) at `b02417d` measured a **2.74× speedup** for the same four source-bound proofs in one invocation. Both modes verified current file contents and grammars. The samples included a factored mask, a complemented bitwise conjunction and two boolean control-flow rewrites.

| Release CLI mode                          | Median per four proofs |         Range |
| ----------------------------------------- | ---------------------: | ------------: |
| Four sequential `verify-proof` processes  |                15.51 s | 15.14–15.59 s |
| One `verify-batch --bind-sources` process |                 5.65 s |   5.06–6.45 s |

The batch took 63.5% less median elapsed time. Check order alternated, with one warm filesystem and a fresh CLI and Lean process per invocation. The harness verifies all four ordered certificate identities, the deterministic combined script digest, and successful results. Creation is excluded from latency. The maximum individual child or descendant RSS of 892,716 KiB includes setup and both modes. The Linux x86_64 host exposed five AMD EPYC 9V74 CPUs with a four-CPU quota. The build used Rust 1.100.1 and Lean 4.36.0. Host load and the mix of proofs can change these timings.

```sh
cargo build --release -p parity-cli --locked
python3 crates/parity-cli/benchmarks/proof-batch.py > /tmp/proof-batch.json
```

## Exact signed output encoding

[Five paired runs](output-proof.json) at `7964442` rechecked each newly created v4 certificate with both the current release and the prior release from `a0f0da7`. The baseline executable digest matches [the earlier record](translation-proof.json). The check order alternated. Both checkers required matching files, certificate identity and translation metadata. The current release additionally required the `checkedOutput` theorem and matching output evidence.

| Operation                             | Median ms |
| ------------------------------------- | --------: |
| Create with output encoding           |  3,793.57 |
| Recheck with output encoding          |  4,498.73 |
| Recheck with source translation alone |  2,712.08 |

All five certificates were 1,559 bytes each. The largest single child or descendant across both versions reached 890,732 KiB RSS. This shared host had five visible CPUs and a four-CPU quota. The current recheck ranged from 2.88 to 5.90 seconds. Host variation also affected the previous binary, so use the paired results when estimating the added cost. Fresh Lean elaboration and proof checking dominate creation. Amortizing library checks across a batch merits measurement provided each source obligation still receives a kernel check.

## Source translation in Lean

[Five v4 proof runs](translation-proof.json) at `a0f0da7` measured a median **1,173.39 ms to create** the certificate and **1,127.95 ms to recheck** it against the two files. The example rewrites `(a & b) | (a ^ b)` to `a | b`. Each certificate was 1,559 bytes. The largest individual child or descendant used 857,248 KiB peak RSS. Model elaboration and kernel checking dominate the elapsed time. Each run starts Lean from scratch and verifies that the certificate and translation metadata agree.

The [earlier measurements](measurements.md) include the previous v3 IR proof, CLI and frontend workloads, witness batching experiment and paired code review runs. The recorded v3 medians were 732.42 ms to create and 697.72 ms to recheck. The runs used the same example on a shared host at different times. The figures give an approximate cost comparison. They do not isolate the translation overhead.

## Reproduce

Use the pinned tools on PATH at the repository root. Run on a clean checkout so the recorded revision identifies the measured engine. To reproduce the paired output measurement, first build `parity-cli` in a separate checkout at `a0f0da7` with the same release command and save its binary as `/tmp/parity-a0f0da7`. Omit the baseline option for current-only measurements.

```sh
cargo build --release -p parity-cli --locked
python3 crates/parity-cli/benchmarks/number-proof.py --baseline /tmp/parity-a0f0da7 > /tmp/output-proof.json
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
