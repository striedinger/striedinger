import difflib
import itertools
import json
from pathlib import Path
import subprocess

from home_gate import ROOT, digest, write


MAX_EDITS = 8
MAX_FILES = 8
MAX_BYTES = 32 * 1024 * 1024
FILTER = """
const {parseSync}=require("oxc-parser");
const files=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
console.log(JSON.stringify(files.map(([name,source])=>{
    const parsed=parseSync(name,source,{sourceType:"module"});
    return parsed.errors.length===0;
})));
"""


def variants(before, after):
    if max(len(before.encode()), len(after.encode())) > 65536:
        raise ValueError("Source exceeds repair budget")
    a, b = (text.splitlines(keepends=True) for text in (before, after))
    if max(len(a), len(b)) > 2048:
        raise ValueError("Source exceeds repair budget")
    edits = []
    for kind, start, end, x, y in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if kind == "equal":
            continue
        if kind == "insert" and all(not line.strip() or line.startswith("import ") for line in b[x:y]):
            edits.extend((start, end, i, i + 1) for i in range(x, y))
        else:
            edits.append((start, end, x, y))
    if not 0 < len(edits) <= MAX_EDITS:
        raise ValueError("Expected one to eight source edits")
    for count in range(1, len(edits) + 1):
        for subset in itertools.combinations(edits, count):
            lines = b.copy()
            for start, end, x, y in reversed(subset):
                lines[x:y] = [line for line in a[start:end] if not line.lstrip().startswith(
                    ("// oxlint-disable-next-line ", "{/* oxlint-disable-next-line "))]
            text = "".join(lines)
            if 'import type * as React from "react";' in text and "React." not in text:
                continue
            if text != after and text != before and len(text.encode()) <= 65536:
                yield text, subset


def candidates(pairs):
    if not 0 < len(pairs) <= MAX_FILES:
        raise ValueError("Invalid search size")
    total = 0
    inputs = []
    trials = {}
    for path, (before, after) in sorted(pairs.items()):
        suffix = Path(path).suffix
        if suffix not in (".ts", ".tsx", ".js", ".jsx"):
            raise ValueError("Unsupported repair input")
        for proposal, subset in variants(before, after):
            total += len(before.encode()) + len(proposal.encode())
            if total > MAX_BYTES:
                raise ValueError("Search exceeds byte budget")
            stem = f"trial{len(inputs):04d}"
            inputs.append((stem + suffix, proposal))
            trials[stem] = (path, proposal, subset)
    output = subprocess.check_output(["node", "-e", FILTER], input=json.dumps(inputs).encode(),
                                     cwd=ROOT, timeout=30)
    valid = json.loads(output)
    if len(valid) != len(inputs) or not all(type(v) is bool for v in valid):
        raise ValueError("Invalid parser output")
    return {k: t for (k, t), ok in zip(trials.items(), valid, strict=True) if ok}, len(inputs)


def search(pairs, folder, compare):
    trials, generated = candidates(pairs)
    if not trials:
        raise ValueError("No parseable variants")
    roots = (folder / "original", folder / "trials")
    for stem, (path, text, _) in trials.items():
        for root, source in zip(roots, (pairs[path][0], text), strict=True):
            write(root / (stem + Path(path).suffix), source)
    report = compare(roots)
    rows = {item["runtime_path"]: item for item in report["changes"]}
    if len(rows) != len(trials) or len(rows) != len(report["changes"]):
        raise ValueError("Missing or ambiguous trial results")
    winners = {}
    for stem, (path, text, subset) in trials.items():
        row = rows[stem + ".js"]
        if row["source_sha256"] != [digest(t.encode()) for t in (pairs[path][0], text)]:
            raise ValueError("Stale trial inputs")
        method = row["method"]
        eligible = method in ("byte_identity", "comment_identity") or (
            method == "layout_identity" and row["layout"]["model"] == "esm-property-comment-v1")
        if row["status"] == "PROVEN_EQUIVALENT" and eligible and path not in winners:
            winners[path] = text, {"trial": stem, "method": method, "restored_ranges": subset,
                                   "emitted_sha256": row["emitted_sha256"], "source_sha256": row["source_sha256"]}
    if sorted(winners) != sorted(pairs):
        raise ValueError("No verified local candidate for " + str(sorted(set(pairs) - set(winners))))
    return winners, {"generated": generated, "parsed": len(trials), "trial_ms": report["duration_ms"]}
