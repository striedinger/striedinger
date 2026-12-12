"""Derive all displayed medians from committed process samples."""
import json
from pathlib import Path
from statistics import median

directory = Path(__file__).resolve().parent


def read(name):
    return json.loads((directory / name).read_text())


def table(headers, rows):
    print("| " + " | ".join(headers) + " |")
    print("|" + "---|" * len(headers))
    for row in rows:
        cells = (f"{cell:.2f}" if isinstance(cell, float) else str(cell) for cell in row)
        print("| " + " | ".join(cells) + " |")
    print()


cli = read("verified-cli.json")
proof = read("verified-proof.json")
if cli["revision"] != proof["revision"] or cli["binary_sha256"] != proof["binary_sha256"]:
    raise RuntimeError("CLI and proof measurements must share the same binary")

print("# Parity measurements\n")
print(f'Engine revision `{cli["revision"]}` using `{cli["model"]}` and `{proof["model"]}`. See [methodology](README.md).\n')
print("## Release CLI\n")
print("Source [verified-cli.json](verified-cli.json). The warm median excludes the first sample. All latencies are in milliseconds.\n")
table(["Workload", "First", "Warm median", "Status"], [
    [name, case["samples_ms"][0], median(case["samples_ms"][1:]), case["status"]]
    for name, case in cli["cases"].items()
])
print("## Checks with Lean\n")
print(f'Source [verified-proof.json](verified-proof.json). Maximum individual child or descendant RSS was {proof["maximum_individual_child_descendant_rss_kib"]:,} KiB. The raw bitvector theorem took {cli["lean_proof"]["process_ms"]:.2f} ms in one separate CLI sample.\n')
table(["Operation", "Median ms"], [
    [name, median(row[key] for row in proof["samples"])]
    for name, key in [("Create certificate", "creation_ms"), ("Recheck against both sources", "verification_ms")]
])
print("## In-process phases\n")
print("Source [verified-frontend.jsonl](verified-frontend.jsonl). Each cell is the median of three trials, excluding solver time.\n")
samples = [json.loads(line) for line in (directory / "verified-frontend.jsonl").read_text().splitlines()]
table(["Functions", "Parse and lower ms", "Encode SMT ms"], [
    [size, *(median(s[key] for s in samples if s["functions"] == size) for key in ("parsing_lowering_ms", "smt_encoding_ms"))]
    for size in sorted({s["functions"] for s in samples})
])
print("## Historical runs\n")
print("The batching experiment compares [before-batching.json](before-batching.json) with [results.json](results.json). Both columns use warm process medians in milliseconds.\n")
before = read("before-batching.json")["cases"]
after = read("results.json")["cases"]
table(["Workload", "Before batching", "After batching"], [
    [name, median(before[name]["samples_ms"][1:]), median(after[name]["samples_ms"][1:])]
    for name in before
])
print("The subsequent paired review experiment uses [review-results.json](review-results.json). Each column includes all twelve samples for that binary in milliseconds.\n")
table(["Workload", "Before review", "After review"], [
    [name, *(median(item["ms"] for item in case["samples"][key]) for key in ("before", "after"))]
    for name, case in read("review-results.json")["cases"].items()
])
