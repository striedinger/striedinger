# Parity measurements

Engine revision `70dc51ad8e29b27975f1960fe4621fbd2e862a88` using `primitive-js-v1` and `binary64-bitwise-number-v2`. See [methodology](README.md).

## Release CLI

Source [verified-cli.json](verified-cli.json). The warm median excludes the first sample. All latencies are in milliseconds.

| Workload          | First | Warm median | Status          |
| ----------------- | ----- | ----------- | --------------- |
| bitwise           | 31.92 | 25.00       | SOLVER_VERIFIED |
| structural        | 15.00 | 14.95       | SOLVER_VERIFIED |
| counterexample    | 43.24 | 31.50       | NOT_EQUIVALENT  |
| routing-boolean   | 16.23 | 17.40       | SOLVER_VERIFIED |
| cache-key-bitmask | 23.19 | 22.05       | SOLVER_VERIFIED |
| authentication    | 15.86 | 17.69       | SOLVER_VERIFIED |

## Checks with Lean

Source [verified-proof.json](verified-proof.json). Maximum individual child or descendant RSS was 845,112 KiB. The raw bitvector theorem took 436.49 ms in one separate CLI sample.

| Operation                    | Median ms |
| ---------------------------- | --------- |
| Create certificate           | 732.42    |
| Recheck against both sources | 697.72    |

## In-process phases

Source [verified-frontend.jsonl](verified-frontend.jsonl). Each cell is the median of three trials, excluding solver time.

| Functions | Parse and lower ms | Encode SMT ms |
| --------- | ------------------ | ------------- |
| 100       | 0.25               | 0.13          |
| 1000      | 2.54               | 1.57          |
| 10000     | 35.19              | 16.91         |

## Historical runs

The batching experiment compares [before-batching.json](before-batching.json) with [results.json](results.json). Both columns use warm process medians in milliseconds.

| Workload          | Before batching | After batching |
| ----------------- | --------------- | -------------- |
| bitwise           | 26.27           | 37.39          |
| structural        | 17.09           | 18.28          |
| counterexample    | 214.71          | 37.90          |
| routing-boolean   | 17.42           | 18.28          |
| cache-key-bitmask | 35.21           | 25.00          |
| authentication    | 21.42           | 25.76          |

The subsequent paired review experiment uses [review-results.json](review-results.json). Each column includes all twelve samples for that binary in milliseconds.

| Workload                 | Before review | After review |
| ------------------------ | ------------- | ------------ |
| identity-four-parameters | 18.43         | 14.59        |
| bitwise                  | 26.55         | 22.59        |
| counterexample           | 33.35         | 32.71        |
