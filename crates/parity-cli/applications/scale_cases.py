from copy import deepcopy
import json
import os
import subprocess

from browser_cases import reject
from browser_scale import PATH
from home_gate import ROOT, digest
from scale_gate import compare, expected


def check_ties():
    rule = (ROOT / "crates/parity-core/proofs/RoundTies.lean").read_bytes()
    if digest(rule) != "44bb8491633372c6f8b32ad0c98d51af82c1e16444e2c3ab0bd0ae65aab6d603":
        raise RuntimeError("Unexpected rounding proof")
    version = subprocess.check_output(["lean", "--version"], timeout=10)
    if not version.startswith(b"Lean (version 4.36.0,"):
        raise RuntimeError("Unpinned Lean")
    proc = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=rule, timeout=20,
                          env={k: v for k, v in os.environ.items() if k != "LEAN_PATH"},
                          check=True, capture_output=True)
    audit = "'Parity.Round.exactTie' depends on axioms: [propext, Classical.choice, Quot.sound]"
    if proc.stderr or proc.stdout.decode().splitlines() != [audit]:
        raise RuntimeError("Unexpected rounding theorem dependencies")
    print("Checked binary64 half-integer detector in Lean")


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
    check_ties()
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


def check_products(cli, folder, validator):
    before, after = [folder / ("products-" + name) for name in ("before", "after")]
    for path in (before, after):
        path.mkdir()
        (path / "tsconfig.json").write_text('{"compilerOptions":{"moduleResolution":"bundler"}}')
        (path / "sizes.ts").write_text("""
import { roundTo } from "./rounding";
export function ratio(x: number, y: number) { return roundTo(x / y, 4); }
export function pixels(x: number, y: number) { return roundTo((x * y) / 1_000_000, 2); }
""")
    provider = """
export function roundTo(x: number, decimals: number) {
    const scale = 10 ** decimals;
    const rounded = Math.round(x * scale) / scale;
    return Object.is(rounded, -0) ? 0 : rounded;
}
"""
    (before / "rounding.ts").write_text(provider)
    (after / "rounding.ts").write_text(provider.replace("x * scale", "scale * x"))
    for flag, code in (("--assume-numeric-intrinsics", 2), ("--assume-stable-math", 0)):
        result = subprocess.run([cli, "project", before, after, flag], capture_output=True, timeout=40)
        report = json.loads(result.stdout)
        validator.validate(report)
        if (result.returncode != code or report["changed_files"] != 1
                or report["project"]["affected"] != ["rounding.js", "sizes.js"]
                or report["status"] != ("UNSUPPORTED" if code else "SOLVER_VERIFIED")):
            raise RuntimeError("Incorrect imported math policy")
        if code:
            continue
        checks = [o for f in report["files"] for e in f["module"]["entries"] for o in e["observations"]]
        if (len(checks) != 3 or any(o["structural_identity"] or o["evidence_kind"] != "z3-unsat"
                or "same deterministic" not in str(o["assumptions"]) for o in checks)):
            raise RuntimeError("Missing transitive product verification")
    left, right = before / "rounding.ts", after / "rounding.ts"
    for a, b, status, code in (("10 ** x", "100", "INCONCLUSIVE", 2),
                               ("Math.hypot(x,1)", "Math.hypot(1,x)", "INCONCLUSIVE", 2),
                               ("Object.is(x,-0)", "x === -0", "NOT_EQUIVALENT", 1),
                               ("x ? 10 ** x : 0", "x ? 10 ** x : 1", "NOT_EQUIVALENT", 1)):
        left.write_text("const f=x=>" + a)
        right.write_text("const f=x=>" + b)
        result = subprocess.run([cli, "compare", left, right, "--assume-stable-math"],
                                capture_output=True, timeout=30)
        report = json.loads(result.stdout)
        if (result.returncode != code or report["status"] != status
                or (code == 2 and (report["counterexamples"] or "implementation-approximated" not in report["diagnostic"]))
                or (code == 1 and "Node" not in report["counterexamples"][0]["replay"])):
            raise RuntimeError("Unvalidated stable math witness")
    print("Checked imported products, opaque SAT controls and concrete path replay")
