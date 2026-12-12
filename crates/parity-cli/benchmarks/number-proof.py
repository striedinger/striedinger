"""Measure source-bound proof creation and independent rechecking using real Lean."""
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
results = {"platform": platform.platform(), "method": "five fresh-process generations and independent checks; no proof cache; shared cloud host", "samples": []}
results["revision"] = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
results["binary_sha256"] = hashlib.sha256(binary.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory() as directory:
    original = Path(directory) / "original.ts"
    candidate = Path(directory) / "candidate.ts"
    original.write_text("const original=(a:number,b:number)=>(a&b)|(a^b);")
    candidate.write_text("const candidate=(a:number,b:number)=>a|b;")
    for trial in range(5):
        artifact = Path(directory) / f"proof-{trial}.json"
        start = time.perf_counter()
        creation = subprocess.run([str(binary), "compare", str(original), str(candidate), "--domain", "number,number", "--proof", str(artifact)], capture_output=True, text=True, check=True, timeout=30)
        creation_ms = (time.perf_counter()-start)*1000
        creation = json.loads(creation.stdout)
        start = time.perf_counter()
        verification = subprocess.run([str(binary), "verify-proof", str(artifact), "--original", str(original), "--candidate", str(candidate)], capture_output=True, text=True, check=True, timeout=30)
        verification_ms = (time.perf_counter()-start)*1000
        verification = json.loads(verification.stdout)
        if creation["status"] != "PROVEN_EQUIVALENT" or verification["status"] != "PROVEN_EQUIVALENT":
            raise RuntimeError("proof checking did not succeed")
        if not verification["current_sources_checked"] or creation["evidence_kind"] != "lean-bitwise-source" or creation["proof_artifacts"] != verification["proof_artifacts"]:
            raise RuntimeError("inconsistent source-bound evidence")
        if creation["translation_validation"] != verification["translation_validation"]:
            raise RuntimeError("inconsistent translation evidence")
        results["translation_validation"] = creation["translation_validation"]
        results["samples"].append({"creation_ms": creation_ms, "verification_ms": verification_ms, "lean_checking_ms": creation["proof_checking_ms"], "artifact_bytes": artifact.stat().st_size})
        results["tools"] = creation["tool_versions"]
        results["model"] = creation["semantic_model"]
        results["evidence_identity"] = {key: value for key, value in creation["proof_artifacts"][0].items() if key != "path"}
results["median_creation_ms"] = statistics.median(sample["creation_ms"] for sample in results["samples"])
results["median_verification_ms"] = statistics.median(sample["verification_ms"] for sample in results["samples"])
results["maximum_individual_child_descendant_rss_kib"] = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
print(json.dumps(results, indent=2))
