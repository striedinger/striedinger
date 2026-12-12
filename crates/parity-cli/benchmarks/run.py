"""Measure real CLI latency, including tool startup and counterexample replay."""
import hashlib
import json
import platform
import statistics
import subprocess
import tempfile
import time
from pathlib import Path

binary = Path("target/release/parity").resolve()
results = {"platform": platform.platform(), "cases": {}, "method": "one initial process then nine fresh processes; warm filesystem, no application cache"}
for tool in ["rustc", "z3", "lean", "node"]:
    results[tool] = subprocess.check_output([tool, "--version"], text=True).strip()
results["revision"] = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
results["binary_sha256"] = hashlib.sha256(binary.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory() as directory:
    original = Path(directory) / "original.ts"
    candidate = Path(directory) / "candidate.ts"
    for name, left, right in [
        ("bitwise", "(x&y)|(x^y)", "x|y"),
        ("structural", "x+y", "x+y"),
        ("counterexample", "(x+1)-1", "x"),
        ("routing-boolean", "x ? y : false", "x && y"),
        ("cache-key-bitmask", "(x&255)|(y&255)", "(x|y)&255"),
        ("authentication", "x && y", "y && x"),
    ]:
        domain = "boolean,boolean" if name in ["routing-boolean", "authentication"] else "number,number"
        original.write_text(f"const f=(x,y)=>{left};")
        candidate.write_text(f"const f=(x,y)=>{right};")
        samples = []
        reports = []
        for _ in range(10):
            start = time.perf_counter()
            output = subprocess.run([str(binary), "compare", str(original), str(candidate), "--domain", domain], capture_output=True, text=True, timeout=20, check=False)
            samples.append((time.perf_counter()-start)*1000)
            report = json.loads(output.stdout)
            expected = ("NOT_EQUIVALENT", 1) if name == "counterexample" else ("SOLVER_VERIFIED", 0)
            if (report["status"], output.returncode) != expected or report["semantic_model"] != "primitive-js-v1":
                raise RuntimeError(f"{name} sample failed: {report}")
            results["model"] = report["semantic_model"]
            reports.append(report)
        results["cases"][name] = {"first_process_ms": samples[0], "warm_process_median_ms": statistics.median(samples[1:]), "status": reports[-1]["status"], "solver_ms": reports[-1].get("solver_ms"), "samples_ms": samples}
    proof = Path("crates/parity-core/proofs/Bitwise.lean")
    start = time.perf_counter()
    output = subprocess.run([str(binary), "verify-proof", str(proof)], capture_output=True, text=True, timeout=20, check=False)
    duration = (time.perf_counter()-start)*1000
    proof_report = json.loads(output.stdout)
    if output.returncode != 0 or proof_report["status"] != "PROVEN_EQUIVALENT" or proof_report["evidence_kind"] != "lean-bitvector":
        raise RuntimeError("bitvector proof failed")
    results["lean_proof"] = {"process_ms": duration, "result": proof_report}
print(json.dumps(results, indent=2))
