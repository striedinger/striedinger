from copy import deepcopy
import json
import subprocess

from browser_cases import reject
from browser_scale import PATH
from scale_gate import compare, expected


def check_scale_observations():
    original = {"chromium": "test", "path": PATH, "steps": expected()}
    mutant = dict(original, steps=expected(floor=True))
    if (compare(original, original)["status"] != "TESTED_ONLY"
            or compare(original, mutant)["counterexample"]["actions"] != [["scale", "8"]]):
        raise RuntimeError("Lost the width rounding witness")
    for key, value in (("chromium", ""), ("path", "/"), ("steps", original["steps"][:-1])):
        reject(compare, original, dict(original, **{key: value}))
    changed = deepcopy(original)
    observation = changed["steps"][-1]["observation"]
    observation["result"] = None
    reject(compare, changed, changed)
    witness = compare(original, changed)["counterexample"]
    if len(witness["actions"]) != len(original["steps"]) - 1:
        raise RuntimeError("Missing late result change")
    observation["fields"].pop()
    reject(compare, original, changed)


def check_rounding(cli, folder, validator):
    check_scale_observations()
    original, candidate = [folder / ("scale-" + suffix + ".ts") for suffix in ("original", "candidate")]
    source = """
export function resize(r, x) {
    return {width: x, height: Math.round((x * r.height) / r.width)};
}
"""
    original.write_text(source)
    for operation, code in (("Math.round", 0), ("Math.floor", 1)):
        candidate.write_text(source.replace("Math.round", operation).replace("resize(r, x)", "resize(r, x: number)"))
        result = subprocess.run([cli, "compare", original, candidate, "--assume-immutable-records",
                                 "--assume-numeric-intrinsics"], capture_output=True, timeout=60)
        report = json.loads(result.stdout)
        validator.validate(report)
        entry, = report["entries"]
        width, height = entry["observations"]
        if (result.returncode != code or width["status"] != "SOLVER_VERIFIED"
                or height["status"] != ("NOT_EQUIVALENT" if code else "SOLVER_VERIFIED")
                or height["observation_path"] != ["height"] or height["domain_source"] != "default"
                or (code and "Node" not in height["counterexamples"][0]["replay"])):
            raise RuntimeError("Unexpected scale result")
    original.write_text("const f=x=>Math.round(x === 42 ? -0.5 : 0);")
    candidate.write_text("const g=x=>0;")
    result = subprocess.run([cli, "compare", original, candidate, "--assume-numeric-intrinsics"],
                            capture_output=True, timeout=40)
    report = json.loads(result.stdout)
    witness, = report["counterexamples"]
    if (result.returncode != 1 or witness["origin"] != "solver-model"
            or witness["inputs"] != [{"kind": "number", "payload": "4045000000000000"}]
            or witness["original"]["payload"] != "8000000000000000"
            or witness["candidate"]["payload"] != "0000000000000000"):
        raise RuntimeError("Lost the symbolic negative zero witness")
    print("Checked scale output histories, numeric record projections, rounding and signed-zero SMT replay")
