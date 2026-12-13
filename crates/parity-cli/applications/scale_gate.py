import argparse
import json
from pathlib import Path
import subprocess
from time import monotonic

from jsonschema import ValidationError

from browser_scale import (DIRECTORY, PATH, PICK, ROUTINE, SOURCE, change_rounding, production, schedule)
from choice_gate import prove, select
from home_gate import CANDIDATE, ORIGINAL, ROOT, SNAPSHOTS, digest, git
from home_verdict import store


SCHEMA = "parity.browser-scale.v1"
CALLER = DIRECTORY + "aspect-ratio-tool.js"
IDENTICAL = (CALLER, DIRECTORY + "aspect-ratio.js", "components/tools/tool-number-row.js")
BOUNDARIES = ("components/ios/ios-segmented-control.js", "components/tools/tool-copy-value-row.js",
              "app/[locale]/tools/_tools/design/shared/color.js")


def expected(floor=False):
    w, h, scale, mode = "1920", "1080", "1280", 0
    steps = []
    for action in [None, *schedule()]:
        if action:
            kind, value = action
            if kind == "swap":
                w, h = h, w
            elif kind == "pick":
                mode = value
            elif kind == "scale":
                scale = value
            elif kind == "Width":
                w = value
            elif kind == "Height":
                h = value
            else:
                raise ValueError("Unexpected calculator input")
        x, y, n = (int(v or "0") for v in (w, h, scale))
        if min(x, y, n) < 0 or max(x, y, n) > 65535:
            raise ValueError("Outside the small integer oracle")
        if not x or not y:
            x, y = 16, 9
        multiplier, divisor = (x, y) if mode else (y, x)
        whole, remainder = divmod(n * multiplier, divisor)
        if (mode or not floor) and 2 * remainder >= divisor:
            whole += 1
        width, height = (whole, n) if mode else (n, whole)
        obs = {"buttons": [[name, "true" if i == mode else "false"] for i, name in enumerate(PICK)],
               "fields": [["Width", w], ["Height", h], [PICK[mode], scale], ["Screen diagonal", "27"]],
               "result": ["Scaled size", f"{width} × {height}"] if width and height else None}
        steps.append({"action": action, "observation": obs})
    return steps


def compare(left, right):
    reference = expected()
    for trace in (left, right):
        if (trace["path"] != PATH or not trace["chromium"] or trace["chromium"] != left["chromium"]
                or [s["action"] for s in trace["steps"]] != [row["action"] for row in reference]):
            raise ValueError("Incomplete or mismatched calculator run")
    witness = None
    unexpected = [[], []]
    for i, ref in enumerate(reference):
        pair = [trace["steps"][i]["observation"] for trace in (left, right)]
        for index, obs in enumerate(pair):
            if (set(obs) != {"buttons", "fields", "result"}
                    or len(obs["buttons"]) != 2 or len(obs["fields"]) != 4
                    or any(not isinstance(v, list) or len(v) != 2 or any(type(x) is not str for x in v)
                           for v in obs["buttons"] + obs["fields"])
                    or any(v[1] not in ("true", "false") for v in obs["buttons"])
                    or (obs["result"] is not None and (not isinstance(obs["result"], list)
                        or len(obs["result"]) != 2 or not all(isinstance(x, str) and x for x in obs["result"])))):
                raise ValueError("Malformed calculator observation")
            if obs != ref["observation"]:
                unexpected[index].append(i)
        if pair[0] != pair[1] and witness is None:
            witness = {"actions": [s["action"] for s in reference[1:i + 1]], "observations": pair}
    if witness is None and any(unexpected):
        raise ValueError("Both browsers disagree with the reference")
    return {"status": "NOT_EQUIVALENT" if witness else "TESTED_ONLY",
            "counterexample": witness, "oracle_mismatches": unexpected}


def verify_sources(proof, runtime):
    site = select(proof)["aspect-ratio"]
    if (proof["schema_version"] != "parity.form-proof.v1" or proof["status"] != "PROVEN_EQUIVALENT"
            or site["caller"] != CALLER or site["values"] != ["width", "height"]
            or proof["binding"]["choice_checks"] != runtime["choice_checks"]
            or proof["binding"]["compiler"] != runtime["compiler"]
            or proof["binding"]["emitted_snapshot_sha256"] != runtime["emitted_snapshot_sha256"]
            or runtime["snapshot_sha256"] != SNAPSHOTS or runtime["origin"]["commit"] != ORIGINAL):
        raise ValueError("Missing source link")
    rows = {}
    for name in IDENTICAL + BOUNDARIES:
        row, = (r for r in runtime["changes"] if r["runtime_path"] == name)
        if name in IDENTICAL and (row["method"] != "byte_identity" or row["status"] != "PROVEN_EQUIVALENT"
                                   or row["emitted_sha256"][0] != row["emitted_sha256"][1]):
            raise ValueError("Expected unchanged emission for " + name)
        rows[name] = row
    if rows[IDENTICAL[1]]["source_sha256"][1] != SOURCE:
        raise ValueError("Unexpected calculator source")
    return {"site": site, "modules": rows, "historical_coverage": runtime["coverage"]}


def check_math(output, links):
    original, candidate, floor = (output / (name + ".ts") for name in ("baseline", "candidate", "floor"))
    hashes = links["modules"][IDENTICAL[1]]["source_sha256"]
    for ref, path, expected_hash in zip((ORIGINAL, CANDIDATE), (original, candidate), hashes, strict=True):
        raw = git("cat-file", "blob", ref + ":apps/web/" + ROUTINE)
        if digest(raw) != expected_hash:
            raise ValueError("Wrong math source")
        path.write_bytes(raw)
    floor.write_bytes(change_rounding(candidate.read_bytes()))
    comparisons = {}
    for path, code in ((candidate, 2), (floor, 1)):
        proc = subprocess.run([ROOT / "target/release/parity", "compare", original, path,
                               "--assume-immutable-records", "--assume-numeric-intrinsics"],
                              capture_output=True, timeout=90, cwd=ROOT)
        report = json.loads(proc.stdout)
        (output / (path.stem + ".json")).write_bytes(proc.stdout)
        if (proc.returncode != code or report["selection"] != "exports"
                or report["source_sha256"] != [hashes[0], digest(path.read_bytes())]
                or report["status"] != ("UNSUPPORTED" if code == 2 else "NOT_EQUIVALENT")):
            raise ValueError("Unexpected module comparison")
        entries = {e["name"]: e for e in report["entries"]}
        for name in ("isValidSize", "getOrientation", "scaleToHeight", "scaleToWidth"):
            different = code == 1 and name == "scaleToWidth"
            if entries[name]["status"] != ("NOT_EQUIVALENT" if different else "SOLVER_VERIFIED"):
                raise ValueError("Unexpected declaration outcome " + name)
        height, = (v for v in entries["scaleToWidth"]["observations"] if v["observation_path"] == ["height"])
        if code == 1 and "Node" not in height["counterexamples"][0]["replay"]:
            raise ValueError("Missing replay")
        comparisons[path.stem] = {"status": report["status"], "coverage": report["coverage"],
                                  "assumptions": height["assumptions"], "duration_ms": report["duration_ms"],
                                  "witness": next(iter(height["counterexamples"]), None)}
    return comparisons


def check_builds(samples):
    before, after, floor = samples
    raw = git("cat-file", "blob", CANDIDATE + ":apps/web/" + ROUTINE)
    mutation = {"path": ROUTINE, "sha256": [SOURCE, digest(change_rounding(raw))]}
    if ([info["revision"] for info, _ in samples] != [ORIGINAL, CANDIDATE, CANDIDATE]
            or "mutation" in before[0] or "mutation" in after[0] or floor[0]["mutation"] != mutation
            or after[0]["source_listing_sha256"] != floor[0]["source_listing_sha256"]):
        raise ValueError("Unreviewed production input")
    result = compare(before[1], after[1])
    control = compare(before[1], floor[1])
    if (control["status"] != "NOT_EQUIVALENT" or control["counterexample"]["actions"] != [["scale", "8"]]
            or floor[1]["steps"] != expected(floor=True)):
        raise ValueError("Failed to reproduce the rounding regression")
    return result, control


def run(output):
    start = monotonic()
    if output.is_relative_to(ROOT / "apps/web"):
        raise ValueError("Keep evidence outside apps/web")
    output.mkdir(parents=True)
    proof = prove(output, forms=True)
    process = subprocess.run([ROOT / "target/release/parity", "emission", "--runtime", "--routes",
                              "--against", ORIGINAL, "--root", "apps/web"], cwd=ROOT, capture_output=True, timeout=300)
    (output / "runtime.json").write_bytes(process.stdout)
    runtime = json.loads(process.stdout)
    if process.returncode != 2 or runtime["status"] != "UNSUPPORTED":
        raise ValueError("Unexpected historical application status")
    links = verify_sources(proof, runtime)
    math = check_math(output, links)
    versions, samples = production(output)
    result, control = check_builds(samples)
    return {"schema_version": SCHEMA, **result, "application_status": runtime["status"],
            "scope": "English Aspect Ratio scale form. One fixed history in each production build.",
            "actions_per_build": len(schedule()), "rounding_control": control, "links": links, "math": math,
            "snapshot_sha256": SNAPSHOTS, "versions": versions, "chromium": samples[0][1]["chromium"],
            "builds": [dict(info, visit_seconds=trace["seconds"]) for info, trace in samples],
            "model_proof": proof["proof_artifact"], "binding_sha256": proof["binding_sha256"],
            "assumptions": proof["assumptions"], "trusted_computing_base": proof["trusted_computing_base"] +
            ["Reviewed Next builds, workspace dependencies, React, Chromium, Playwright and Python observer"],
            "limitations": ["Lean quantifies over shared pure updates and views. It does not establish their equality in JavaScript.",
                            "The link from labels to delivered events is reviewed manually. Two animation frames per observation.",
                            "Only selection, field labels, input strings and scaled size are compared. No clipboard or effect checks."],
            "files_sha256": {p.relative_to(output).as_posix(): digest(p.read_bytes())
                             for p in sorted(output.rglob("*")) if p.is_file()}, "seconds": monotonic() - start}


def main():
    parser = argparse.ArgumentParser(description="Compare pinned production calculators and detect a rounding mutation")
    parser.add_argument("--output", required=True, type=Path)
    output = parser.parse_args().output.resolve()
    try:
        from playwright.sync_api import Error
    except ImportError as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": str(error)}))
        return 2
    try:
        result = run(output)
        store(output / "verdict.json", result)
    except (Error, OSError, RuntimeError, ValueError, KeyError, IndexError, TypeError,
            ValidationError, subprocess.SubprocessError) as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": str(error)[:1000]}))
        return 2
    print(json.dumps(result, indent=2))
    return 1 if result["status"] == "NOT_EQUIVALENT" else 2


if __name__ == "__main__":
    raise SystemExit(main())
