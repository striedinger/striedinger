"""Measure real CLI latency, including tool startup and counterexample replay."""
import json
import platform
import statistics
import subprocess
import tempfile
import time
from pathlib import Path

binary = Path("target/release/parity").resolve()
results = {"platform": platform.platform(), "cases": {}, "method": "one cold-process sample then nine fresh processes; warm filesystem, no application cache"}
for tool in ["rustc", "z3", "lean", "node"]:
    results[tool] = subprocess.check_output([tool, "--version"], text=True).strip()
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
            reports.append(json.loads(output.stdout))
        results["cases"][name] = {"first_process_ms": samples[0], "warm_process_median_ms": statistics.median(samples[1:]), "status": reports[-1]["status"], "solver_ms": reports[-1].get("solver_ms"), "samples_ms": samples}
    proof = Path("crates/parity-core/proofs/Bitwise.lean")
    start = time.perf_counter()
    output = subprocess.run([str(binary), "verify-proof", str(proof)], capture_output=True, text=True, timeout=20, check=False)
    results["lean_proof"] = {"process_ms": (time.perf_counter()-start)*1000, "result": json.loads(output.stdout)}
print(json.dumps(results, indent=2))
