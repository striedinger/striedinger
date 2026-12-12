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
    earlier = bound.copy()
    del earlier["output_encoding"]
    if validator.is_valid(earlier):
        raise RuntimeError("checkedOutput missing its codec evidence")
    old_artifact = dict(bound["proof_artifacts"][0], theorem="Parity.Certificate.checked")
    earlier["proof_artifacts"] = [old_artifact]
    validator.validate(earlier)
    if validator.is_valid(dict(bound, proof_artifacts=[old_artifact])):
        raise RuntimeError("historical v4 proof accepted with output encoding evidence")
    if validator.is_valid(dict(legacy, output_encoding=bound["output_encoding"])):
        raise RuntimeError("raw bitvector theorem accepted with output encoding evidence")
    incomplete = earlier.copy()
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
    original = Path(folder) / "original.ts"
    candidate = Path(folder) / "candidate.js"
    boolean = Path(folder) / "bool.json"
    original.write_text("const f=(x:boolean,y:boolean)=>x?true:y;")
    candidate.write_text("const g=(x,y)=>x||y;")
    logical = check(0, "PROVEN_EQUIVALENT", "compare", original, candidate,
                    "--domain", "boolean,boolean", "--proof", boolean)
    if validator.is_valid(dict(logical, output_encoding=bound["output_encoding"])):
        raise RuntimeError("boolean proof mislabeled as a binary64 output proof")
    if validator.is_valid(dict(logical, input_domain=["number", "boolean"])):
        raise RuntimeError("mixed domains accepted for boolean theorem")

    batch_schema = json.loads((directory / "batch.schema.json").read_text())
    Draft202012Validator.check_schema(batch_schema)
    batch_validator = Draft202012Validator(batch_schema)
    for paths, code in [([boolean, certificate], 0), ([boolean, candidate], 2)]:
        run = subprocess.run([cli, "verify-batch", *paths], capture_output=True, timeout=30)
        batch = json.loads(run.stdout)
        batch_validator.validate(batch)
        if run.returncode != code:
            raise RuntimeError(batch)
        if code == 0:
            if batch_validator.is_valid(dict(batch, entries=[])):
                raise RuntimeError("empty proof batch accepted")
            batch["entries"][0]["proof_artifacts"] = batch["entries"][1]["proof_artifacts"]
            if batch_validator.is_valid(batch):
                raise RuntimeError("batch accepted an inconsistent boolean theorem")
