from copy import deepcopy
import json
import subprocess

from browser_choices import MODES, PAGES, tour
from choice_gate import compare, proof_validator
from home_gate import digest


def check_tours():
    for size in range(2, 17):
        vertices = [0, *tour(size)]
        if (len(vertices) != size * size + 1 or vertices[-1] != 0
                or set(zip(vertices, vertices[1:])) != {(a, b) for a in range(size) for b in range(size)}):
            raise RuntimeError("Missing interactions")
    slug = "aspect-ratio"
    size = PAGES[slug]
    steps = []
    for event in [None] + [[m, t] for m in MODES for t in tour(size)]:
        buttons = [{"name": str(i), "pressed": str(i == (event[1] if event else 0)).lower(),
                    "focused": bool(event and i == event[1]), "disabled": False,
                    "tag": "BUTTON", "type": "button"} for i in range(size)]
        steps.append({"action": event, "observation": {"buttons": buttons, "groups": ["Scale"], "forms": []}})
    left = {"slug": slug, "path": "/tools/" + slug, "steps": steps, "tag": ["DIV", "group", "Scale"]}
    right = dict(left, tag=["FIELDSET", None, "Scale"])
    if compare(slug, [left, right])["status"] != "TESTED_ONLY":
        raise RuntimeError("Unexpected evidence tier")
    for field, value in (("focused", False), ("pressed", "false"), ("name", "changed"), ("groups", ["hidden"]),
                         ("forms", [["fieldset"]])):
        bad = deepcopy(right)
        observation = bad["steps"][-1]["observation"]
        target = observation if field in ("forms", "groups") else observation["buttons"][0]
        target[field] = value
        result = compare(slug, [left, bad])
        if (result["status"] != "NOT_EQUIVALENT"
                or result["counterexample"]["actions"] != [v["action"] for v in steps[1:]]):
            raise RuntimeError("Lost a late interaction change")
    for altered in (steps[1:], steps[::-1], steps + steps[:1], []):
        try:
            compare(slug, [left, dict(right, steps=altered)])
        except ValueError:
            continue
        raise RuntimeError("Incomplete browser observations accepted")


def check_choice_proofs(cli, folder):
    check_tours()
    validator = proof_validator()
    roots = [folder / "proof-choices" / side for side in ("before", "after")]
    artifact = folder / "choices-batch.lean"
    provider = 'export const keys = ["x", "y"];'
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        (root / "keys.ts").write_text(provider)
        (root / "row.tsx").write_text("""
export function Row({value, options, onChange}) {
  return <div>{options.map(function render(o) {
    const pressed = o.value === value;
    return <button aria-pressed={pressed} key={o.value} onClick={function pick(){
      if(!pressed) onChange(o.value);
    }}>{o.value}</button>;
  })}</div>;
}
""" + ("export const extra = 1;" if i else ""))
        (root / "tools.tsx").write_text("""
import {useState} from "react";
import {Row} from "./row";
import {keys as units} from "./keys";
export function Tool(){
 const [mode, setMode] = useState("x");
 return <Row value={mode} options={units.map(function opt(key){return {value:key}})} onChange={setMode}/>;
}
export function Other(){
 const [value, setValue] = useState("one");
 return <Row value={value} options={[{value:"one"},{value:"two"}]} onChange={setValue}/>;
}
""")

    forms = proof_validator(forms=True)

    def run(action, status, form=False):
        command = "prove-forms" if form else "prove-choices"
        process = subprocess.run([cli, command, action, artifact, *roots], capture_output=True, timeout=75)
        result = json.loads(process.stdout)
        (forms if form else validator).validate(result)
        if result["status"] != status or process.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2):
            raise RuntimeError(result.get("diagnostic", result["status"]))
        return result

    first = run("--emit-lean", "PROVEN_EQUIVALENT")
    checked = run("--check-lean", "PROVEN_EQUIVALENT")
    receipt = checked["proof_artifact"]
    raw = artifact.read_bytes()
    if (receipt["theorems"] != 2 or receipt["axioms"] or receipt["sha256"] != digest(raw)
            or checked["binding"] != first["binding"] or checked["application_status"] != "UNSUPPORTED"):
        raise RuntimeError("Invalid proof binding")
    pairs = checked["binding"]["choice_checks"]["analysis"]["pairs"]
    site, = (p["caller"]["sites"][0] for p in pairs if p["caller"]["export"] == "Tool")
    if site["provider"]["path"] != "keys.js" or site["values"] != ["x", "y"]:
        raise RuntimeError(site)
    for key in ("proof_artifact", "binding_sha256", "assumptions"):
        if validator.is_valid({k: v for k, v in checked.items() if k != key}):
            raise RuntimeError("Accepted missing " + key)
    run("--check-lean", "INCONCLUSIVE", True)
    original_artifact = artifact
    artifact = folder / "forms-batch.lean"
    form = run("--emit-lean", "PROVEN_EQUIVALENT", True)
    replay = run("--check-lean", "PROVEN_EQUIVALENT", True)
    if (form["binding"] != checked["binding"] or form["binding"] != replay["binding"]
            or form["proof_artifact"]["theorems"] != 2 or validator.is_valid(form)
            or forms.is_valid(checked) or form["proof_artifact"]["axioms"]):
        raise RuntimeError("Missing agreement for every listed form")
    artifact.write_bytes(artifact.read_bytes().replace(b"composition _ _ rfl", b"sorry"))
    run("--check-lean", "INCONCLUSIVE", True)
    artifact = original_artifact
    artifact.write_bytes(raw.replace(b"rfl events valid", b"sorry"))
    run("--check-lean", "INCONCLUSIVE")
    artifact.write_bytes(raw)
    (roots[1] / "keys.ts").write_text(provider + "\n")
    run("--check-lean", "INCONCLUSIVE")
    (roots[1] / "keys.ts").write_text(provider.replace('"x", "y"', '"y", "x"'))
    changed = run("--check-lean", "INCONCLUSIVE")
    outcomes = [p["comparison"]["outcome"]["kind"] for p in changed["binding"]["choice_checks"]["analysis"]["pairs"]]
    if sorted(outcomes) != ["closed", "distinguished"] or validator.is_valid(dict(
            checked, binding=changed["binding"], binding_sha256=changed["binding_sha256"])):
        raise RuntimeError("Failed to block a distinguished pair in a proof batch")
    print("Checked source-bound choice proofs, stale providers, coverage of every directed transition and late browser witnesses")
