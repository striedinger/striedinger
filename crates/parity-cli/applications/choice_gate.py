import argparse
import json
from pathlib import Path
import subprocess
from time import monotonic

from jsonschema import Draft202012Validator, ValidationError
from referencing import Registry, Resource

from browser_choices import MODES, PAGES, production, tour
from home_gate import CANDIDATE, HERE, ORIGINAL, ROOT, SNAPSHOTS, digest
from home_verdict import store


SCHEMA = "parity.browser-choices.v1"


def proof_validator(forms=False):
    names = ["changes", "emission", "runtime", "choice-proof"]
    if forms:
        names.append("form-proof")
    schemas = [json.loads((HERE.parent / (key + ".schema.json")).read_bytes())
               for key in names]
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas[:-1])
    Draft202012Validator.check_schema(schemas[-1])
    return Draft202012Validator(schemas[-1], registry=registry)


def prove(output, forms=False):
    name = "forms" if forms else "choices"
    artifact = output / (name + ".lean")
    cmd = [ROOT / "target/release/parity", "prove-" + name, "--emit-lean", artifact,
           "--against", ORIGINAL, "--root", "apps/web"]
    process = subprocess.run(cmd, cwd=ROOT, capture_output=True, timeout=300)
    (output / "proof.json").write_bytes(process.stdout)
    proof = json.loads(process.stdout)
    proof_validator(forms).validate(proof)
    if (process.returncode or proof["status"] != "PROVEN_EQUIVALENT"
            or proof["application_status"] != "UNSUPPORTED" or proof["origin"]["commit"] != ORIGINAL
            or proof["binding"]["snapshot_sha256"] != SNAPSHOTS
            or proof["binding"]["semantic_model"] != "isolated-esm-runtime-v3"
            or proof["proof_artifact"]["sha256"] != digest(artifact.read_bytes())):
        raise ValueError("Expected the checked historical choice projection")
    return proof


def select(proof):
    analysis = proof["binding"]["choice_checks"]["analysis"]
    pairs = analysis["pairs"]
    if analysis["truncated"] or len(pairs) != proof["proof_artifact"]["theorems"]:
        raise ValueError("Incomplete model inventory")
    selected = {}
    for slug, size in PAGES.items():
        paths = {slug + ".js", slug + "-tool.js"}
        links = [(i, p) for i, p in enumerate(pairs)
                 if Path(p["caller"]["path"]).parent.name == slug and Path(p["caller"]["path"]).name in paths]
        (index, pair), = links
        model = pair["comparison"]
        if (pair["control"]["path"] != "components/ios/ios-segmented-control.js"
                or model["outcome"]["kind"] != "closed"):
            raise ValueError("Unexpected control or open model " + slug)
        for site, machine in zip(pair["caller"]["sites"], model["machines"], strict=True):
            ids = machine["labels"]
            if (len(ids) != size or machine["initial"] != ids[0]
                    or [model["labels"][i] for i in ids] != site["values"]
                    or site["initial"] != site["values"][0] or not machine["pressed_eq"]
                    or machine["notify_eq"] or not machine["notify_other"] or machine["use_current"]):
                raise ValueError("Unexpected model transitions " + slug)
        selected[slug] = {"index": index, "caller": pair["caller"]["path"],
                          "values": pair["caller"]["sites"][0]["values"]}
    return selected


def compare(slug, traces):
    size = PAGES[slug]
    schedule = [None] + [[m, t] for m in MODES for t in tour(size)]
    for side, trace in enumerate(traces):
        if (trace["slug"] != slug or trace["path"] != "/tools/" + slug or not trace["tag"][2]
                or trace["tag"][:2] != (["DIV", "group"] if side == 0 else ["FIELDSET", None])
                or [s["action"] for s in trace["steps"]] != schedule):
            raise ValueError("Missing or misordered observations " + slug)
    witness = None
    unexpected = []
    for index, action in enumerate(schedule):
        observations = [t["steps"][index]["observation"] for t in traces]
        expected = action[1] if action else 0
        for side, observation in enumerate(observations):
            buttons = observation["buttons"]
            if (not observation["groups"] or not observation["groups"][0]
                    or not isinstance(observation["forms"], list) or len(buttons) != size
                    or any(not b["name"] or b["type"] != "button" or b["tag"] != "BUTTON"
                           or b["disabled"] is not False or b["pressed"] not in ("true", "false")
                           or type(b["focused"]) is not bool for b in buttons)):
                raise ValueError("Incomplete control data " + slug)
            if ([i for i, b in enumerate(buttons) if b["pressed"] == "true"] != [expected]
                    or (action and not buttons[expected]["focused"])):
                unexpected.append([side, index])
        if witness is None and (observations[0] != observations[1] or traces[0]["tag"][2] != traces[1]["tag"][2]):
            witness = {"actions": schedule[1:index + 1], "labels": [t["tag"][2] for t in traces],
                       "observations": observations}
    if unexpected and witness is None:
        raise ValueError("Both traces deviate from expected selection or focus " + slug)
    return {"status": "NOT_EQUIVALENT" if witness else "TESTED_ONLY",
            "actions_per_side": len(schedule) - 1, "counterexample": witness, "unexpected_states": unexpected}


def verdict(output, proof, versions, builds):
    links = select(proof)
    for item, ref in zip(builds, (ORIGINAL, CANDIDATE), strict=True):
        if (item["build"]["revision"] != ref or item["build"]["chromium"] != builds[0]["build"]["chromium"]
                or [row["slug"] for row in item["traces"]] != list(PAGES)):
            raise ValueError("Mismatched production inputs")
    cases = {slug: {**links[slug], **compare(slug, [side["traces"][i] for side in builds])}
             for i, slug in enumerate(PAGES)}
    different = any(case["counterexample"] for case in cases.values())
    return {"schema_version": SCHEMA, "status": "NOT_EQUIVALENT" if different else "TESTED_ONLY",
            "application_status": proof["application_status"], "snapshot_sha256": SNAPSHOTS,
            "scope": "First visible group on ten pinned English tool pages. One continuous walk per fresh page.",
            "observations": "First-group label, button text, pressed state, focus, all group accessibility snapshots and form elements.",
            "limitations": ["Two animation frames after each delivery. No general schedule, layout, form or application proof.",
                            "Page-to-model correspondence is a reviewed path and position convention. No browser notification instrumentation.",
                            "Lean checks abstract pressed vectors and notifications only. Other groups, focus and browser behavior are sampled."],
            "assumptions": proof["assumptions"], "trusted_computing_base": proof["trusted_computing_base"] +
            ["Trusted pinned workspace, Next, React, Chromium, Playwright and Python observer"],
            "versions": versions, "builds": [b["build"] for b in builds], "modes": MODES,
            "model_proof": proof["proof_artifact"], "binding_sha256": proof["binding_sha256"], "cases": cases,
            "actions_per_side": sum(c["actions_per_side"] for c in cases.values()),
            "files_sha256": {p.relative_to(output).as_posix(): digest(p.read_bytes())
                             for p in sorted(output.rglob("*")) if p.is_file()}}


def main():
    parser = argparse.ArgumentParser(description="Compare the two reviewed Next builds and check their abstract choice models")
    parser.add_argument("--output", type=Path, required=True)
    output = parser.parse_args().output.resolve()
    start = monotonic()
    try:
        from playwright.sync_api import Error
    except ImportError as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": str(error)}))
        return 2
    try:
        if output.is_relative_to(ROOT / "apps/web"):
            raise ValueError("Keep evidence outside apps/web")
        output.mkdir(parents=True)
        proof = prove(output)
        select(proof)
        result = verdict(output, proof, *production(output))
        result["seconds"] = monotonic() - start
        store(output / "verdict.json", result)
    except (Error, OSError, ValueError, TypeError, KeyError, RuntimeError, IndexError, ValidationError,
            subprocess.SubprocessError) as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": str(error)[:1000]}))
        return 2
    print(json.dumps(result, indent=2))
    return 1 if result["status"] == "NOT_EQUIVALENT" else 2


if __name__ == "__main__":
    raise SystemExit(main())
