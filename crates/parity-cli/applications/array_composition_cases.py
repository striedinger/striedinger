from copy import deepcopy
import hashlib
import json
import subprocess


def check_array_composition(cli, folder, validator, emission):
    base = folder / "array-composition"
    roots = [base / side / "source" for side in ("left", "right")]
    array = "--assume-array-intrinsics"
    regexp = "--assume-regexp-intrinsics"
    wrapper = "function forward(value) {return functionality(value)}"
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        arg, flag = (wrapper, "u") if i else ("functionality", "")
        chain = f"xs.filter({arg})"
        if i:
            chain = chain.replace(".", "\n  .")
        source = f"""
function functionality(x: string) {{return /[0-9]/{flag}.test(x)}}
export function run(xs: string[]) {{
  return {chain}
}}
"""
        (root / "entry.mts").write_text(source)
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)

    def compare(*options, verified=False):
        run = subprocess.run([cli, "emission", "--runtime", *options, *roots], capture_output=True, timeout=30)
        data = json.loads(run.stdout)
        validator.validate(data)
        if (run.returncode, data["status"]) != ((0, "PROVEN_EQUIVALENT") if verified else (2, "UNSUPPORTED")):
            raise RuntimeError(data)
        return data

    for options in ([], [array]):
        if compare(*options)["array_callback_scan"]["obligations"]:
            raise RuntimeError("Unexpected pattern assumption")
    pending = compare(regexp)
    obligation, = pending["array_callback_scan"]["obligations"]
    proof = compare(array, regexp, verified=True)
    row, = proof["changes"]
    steps = row["composition"]
    if steps != obligation["composition"] or row["method"] != "array_callback_equivalence":
        raise RuntimeError(row)
    site, = row["array_callbacks"]
    pattern, = steps["regexp_sites"]
    if pattern["method"] != "test" or not steps["removed"][1]:
        raise RuntimeError(steps)
    for i, root in enumerate(roots):
        data = (root.parent / "out/entry.mjs").read_bytes()
        if i == site["wrapped_side"]:
            start, end = site["arguments"][i]
            data = data[:start] + data[slice(*site["references"][i])] + data[end:]
        if hashlib.sha256(data).hexdigest() != steps["direct_sha256"][i]:
            raise RuntimeError(site)
        for start, end in reversed(steps["removed"][i]):
            data = data[:start] + data[end:]
        if hashlib.sha256(data).hexdigest() != steps["layout_sha256"][i]:
            raise RuntimeError(steps)
        if i == pattern["unicode_side"]:
            end = pattern["literals"][i][1]
            data = data[:end - 1] + data[end:]
        if hashlib.sha256(data).hexdigest() != steps["common_sha256"]:
            raise RuntimeError(pattern)
    for key in ("layout_sha256", "direct_sha256", "common_sha256", "removed", "method", "case_folding", "model"):
        altered = deepcopy(proof)
        evidence = altered["changes"][0]["composition"]
        if key == "method":
            evidence["regexp_sites"][0]["method"] = "match"
        elif key == "case_folding":
            evidence["regexp_sites"][0]["case_folding"] = "17.0.0"
        elif key == "model":
            altered["semantic_model"] = proof["semantic_model"].replace("array-callbacks-v2", "array-callbacks-v1")
        else:
            del evidence[key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered composition for {key}")
    driver = base / "check.mjs"
    driver.write_text("""
import {run as left} from "./left/out/entry.mjs";
import {run as right} from "./right/out/entry.mjs";
import assert from "node:assert/strict";
for (const x of ["0", "💡", "\\ud800", "9", ""]) {
  for (const y of ["1", "\\udfff", "", "٤"]) {
    assert.deepEqual(left([x,,y]), right([x,,y]));
  }
}
""")
    for engine in (["node", "--permission", f"--allow-fs-read={base}"], ["bun"]):
        subprocess.run([*engine, driver], check=True, cwd=base, timeout=15)
    candidate = roots[1] / "entry.mts"
    candidate.write_text(candidate.read_text().replace("[0-9]", "[1-9]"))
    if compare(array, regexp)["coverage"]["array_callback_equivalence"]:
        raise RuntimeError("Changed predicate survived composition")
    print("Checked composed callback evidence, profile gates and sparse arrays on Node and Bun")
