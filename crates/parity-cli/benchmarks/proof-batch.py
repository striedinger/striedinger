"""Compare four source-bound checks with one mixed Lean batch."""
import hashlib
import json
import platform
import resource
import statistics
import subprocess
import tempfile
import time
from pathlib import Path

binary = Path("target/release/parity").resolve()
cases = [
    ("mask", "number", "x,y,z", "(x&y)|(x&z)", "x&(y|z)"),
    ("flags", "number", "x,y", "~(x&y)", "~x|~y"),
    ("auth", "boolean", "user,admin,allowed", "user?admin||allowed:false", "user&&(admin||allowed)"),
    ("route", "boolean", "ready,logged", "!(ready&&logged)", "!ready||!logged"),
]


def checked(root, *args):
    start = time.perf_counter()
    process = subprocess.run(
        [binary, *args], cwd=root, capture_output=True, text=True, check=True, timeout=30
    )
    elapsed = (time.perf_counter() - start) * 1000
    report = json.loads(process.stdout)
    if report["status"] != "PROVEN_EQUIVALENT" or report["tool_versions"].get("z3", "not_used") != "not_used":
        raise RuntimeError(report)
    if args[0] != "compare" and not report["current_sources_checked"]:
        raise RuntimeError("missing source binding")
    return report, elapsed


def prepare(root):
    triples, identities = [], []
    for name, domain, params, before, after in cases:
        cert, left, right = f"{name}.json", f"{name}.ts", f"{name}.js"
        names = params.split(",")
        typed = ",".join(f"{key}:{domain}" for key in names)
        (root / left).write_text(f"const f=({typed})=>{before};")
        (root / right).write_text(f"const g=({params})=>{after};")
        report, _ = checked(root, "compare", left, right, "--domain",
                            ",".join([domain] * len(names)), "--proof", cert)
        triples.append((cert, left, right))
        identities.append(report["proof_artifacts"][0]["certificate_sha256"])
    return triples, identities


def measure(root, triples, identities, trial):
    result = {"order": ["separate", "batch"] if trial % 2 == 0 else ["batch", "separate"]}
    for mode in result["order"]:
        if mode == "separate":
            times = []
            for triple, identity in zip(triples, identities, strict=True):
                report, ms = checked(root, "verify-proof", triple[0], "--original", triple[1],
                                     "--candidate", triple[2])
                if report["proof_artifacts"][0]["certificate_sha256"] != identity:
                    raise RuntimeError("single certificate mismatch")
                times.append(ms)
            result["individual_ms"] = times
            result["separate_ms"] = sum(times)
        else:
            args = [item for triple in triples for item in triple]
            report, ms = checked(root, "verify-batch", "--bind-sources", *args)
            entries = report["entries"]
            if [e["proof_artifacts"][0]["certificate_sha256"] for e in entries] != identities:
                raise RuntimeError("batch membership mismatch")
            result["batch_ms"] = ms
            result["batch_lean_ms"] = report["proof_checking_ms"]
            result["obligation_sha256"] = report["obligation_sha256"]
            result["lean"] = report["tool_versions"]["lean"]
    return result


with tempfile.TemporaryDirectory() as folder:
    directory = Path(folder)
    paths, ids = prepare(directory)
    samples = [measure(directory, paths, ids, i) for i in range(4)]
if len({s["obligation_sha256"] for s in samples}) != 1:
    raise RuntimeError("nondeterministic batch obligation")
print(json.dumps({
    "revision": subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
    "binary_sha256": hashlib.sha256(binary.read_bytes()).hexdigest(),
    "platform": platform.platform(),
    "method": "four alternating trials, fresh CLI processes, both files bound, no proof cache or timed creation",
    "workloads": [c[0] for c in cases],
    "certificate_sha256": ids,
    "samples": samples,
    "median_separate_ms": statistics.median(s["separate_ms"] for s in samples),
    "median_batch_ms": statistics.median(s["batch_ms"] for s in samples),
    "maximum_individual_child_descendant_rss_kib": resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
}, indent=2))
