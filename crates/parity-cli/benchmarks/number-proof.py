"""Measure source-bound proof creation and independent rechecking using real Lean."""
import argparse
import hashlib
import json
import platform
import resource
import statistics
import subprocess
import tempfile
import time
from pathlib import Path


def timed(binary, *args):
    start = time.perf_counter()
    process = subprocess.run(
        [binary, *args], capture_output=True, text=True, check=True, timeout=30
    )
    elapsed = (time.perf_counter() - start) * 1000
    report = json.loads(process.stdout)
    if report["status"] != "PROVEN_EQUIVALENT" or report["evidence_kind"] != "lean-bitwise-source":
        raise RuntimeError("source proof checking did not succeed")
    return report, elapsed


def check_sources(binary, artifact, original, candidate):
    report, elapsed = timed(
        binary, "verify-proof", artifact, "--original", original, "--candidate", candidate
    )
    if not report["current_sources_checked"]:
        raise RuntimeError("missing source binding")
    return report, elapsed


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--baseline", type=Path, help="trusted v4 checker before the output theorem")
args = parser.parse_args()
binary = Path("target/release/parity").resolve()
results = {
    "platform": platform.platform(),
    "method": "five fresh-process generations and independent checks; no proof cache; shared cloud host",
    "samples": [],
    "revision": subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
    "binary_sha256": hashlib.sha256(binary.read_bytes()).hexdigest(),
}
if args.baseline:
    args.baseline = args.baseline.resolve()
    if args.baseline == binary:
        parser.error("the baseline must be a separate pre-codec checker")
    results["baseline_sha256"] = hashlib.sha256(args.baseline.read_bytes()).hexdigest()
    results["method"] += "; alternating order of rechecks on each identical v4 certificate"

with tempfile.TemporaryDirectory() as directory:
    original = Path(directory) / "original.ts"
    candidate = Path(directory) / "candidate.ts"
    original.write_text("const original=(a:number,b:number)=>(a&b)|(a^b);")
    candidate.write_text("const candidate=(a:number,b:number)=>a|b;")
    for trial in range(5):
        artifact = Path(directory) / f"proof-{trial}.json"
        creation, creation_ms = timed(
            binary, "compare", original, candidate, "--domain", "number,number", "--proof", artifact
        )
        evidence = creation["proof_artifacts"][0]
        if evidence["theorem"] != "Parity.Certificate.checkedOutput":
            raise RuntimeError("missing binary64 proof")
        sample = {
            "creation_ms": creation_ms,
            "lean_checking_ms": creation["proof_checking_ms"],
            "artifact_bytes": artifact.stat().st_size,
        }
        checkers = [binary, args.baseline] if args.baseline else [binary]
        if trial % 2:
            checkers.reverse()
        for checker in checkers:
            verification, elapsed = check_sources(checker, artifact, original, candidate)
            if creation["translation_validation"] != verification["translation_validation"]:
                raise RuntimeError("inconsistent translation evidence")
            if checker == binary:
                for key in ["output_encoding", "proof_artifacts"]:
                    if creation[key] != verification[key]:
                        raise RuntimeError(f"inconsistent {key}")
                sample["verification_ms"] = elapsed
            else:
                prior = verification["proof_artifacts"][0]
                if prior["theorem"] != "Parity.Certificate.checked" or "output_encoding" in verification:
                    raise RuntimeError("expected a pre-codec v4 baseline")
                if prior["certificate_sha256"] != evidence["certificate_sha256"]:
                    raise RuntimeError("different certificate identities")
                results["baseline_obligation_sha256"] = prior["obligation_sha256"]
                sample["baseline_verification_ms"] = elapsed
        results["samples"].append(sample)
        results["tools"] = creation["tool_versions"]
        results["model"] = creation["semantic_model"]
        results["output_encoding"] = creation["output_encoding"]
        results["translation_validation"] = creation["translation_validation"]
        results["evidence_identity"] = {key: value for key, value in evidence.items() if key != "path"}

for key in ["creation_ms", "verification_ms", "baseline_verification_ms"]:
    if key in results["samples"][0]:
        results[f"median_{key}"] = statistics.median(sample[key] for sample in results["samples"])
results["maximum_individual_child_descendant_rss_kib"] = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
print(json.dumps(results, indent=2))
