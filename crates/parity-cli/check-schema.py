"""Check actual CLI reports and reject mismatched evidence classifications."""
import json
from pathlib import Path
import subprocess
import tempfile

from jsonschema import Draft202012Validator

directory = Path(__file__).resolve().parent
schema = json.loads((directory / "result.schema.json").read_text())
Draft202012Validator.check_schema(schema)
validator = Draft202012Validator(schema)
cli = directory.parents[1] / "target/debug/parity"
core = directory.parent / "parity-core"


def check(code, status, *args):
    output = subprocess.run([cli, *args], capture_output=True, timeout=30)
    report = json.loads(output.stdout)
    validator.validate(report)
    if output.returncode != code or report["status"] != status:
        raise RuntimeError(report)
    if "evidence_kind" in report:
        incomplete = report.copy()
        del incomplete["evidence_kind"]
        if validator.is_valid(incomplete):
            raise RuntimeError("missing evidence kind accepted")
    return report


def pair(name, domain):
    return [
        "compare",
        core / f"corpus/{name}-original.ts.fixture",
        core / f"corpus/{name}-candidate.ts.fixture",
        "--domain",
        domain,
    ]


bitwise = pair("bitwise", "number,number")
check(0, "SOLVER_VERIFIED", *bitwise)
check(1, "NOT_EQUIVALENT", *pair("nullish", "number-undefined"))
check(2, "UNSUPPORTED", *bitwise[:-2])
check(2, "INCONCLUSIVE", *bitwise, "--domain", "number")
legacy = check(0, "PROVEN_EQUIVALENT", "verify-proof", core / "proofs/Bitwise.lean")
with tempfile.TemporaryDirectory() as folder:
    certificate = Path(folder) / "checked.json"
    check(0, "PROVEN_EQUIVALENT", *bitwise, "--proof", certificate)
    bound = check(0, "PROVEN_EQUIVALENT", "verify-proof", certificate, "--emit-lean", Path(folder) / "Checked.lean")
    incomplete = bound.copy()
    del incomplete["translation_validation"]
    if validator.is_valid(incomplete):
        raise RuntimeError("missing translation evidence accepted")
    incomplete["evidence_kind"] = "lean-number-ir"
    if validator.is_valid(incomplete):
        raise RuntimeError("source proof accepted as historical IR evidence")
    historical = dict(incomplete, proof_artifacts=[dict(incomplete["proof_artifacts"][0], format="parity.certificate.v3")])
    validator.validate(historical)
    bound["proof_artifacts"] = legacy["proof_artifacts"]
    if validator.is_valid(bound):
        raise RuntimeError("raw bitvector evidence accepted as a source certificate")
