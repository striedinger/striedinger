from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

here = Path(__file__).resolve().parent
methods = "map filter some every find findIndex findLast findLastIndex flatMap".split()
provider = """let observe;
export function configure(next) {observe = next}
export function visit(value: unknown) {return observe(value, this)}
"""


def check_array_callbacks(cli, folder, validator, emission):
    base = folder / "array-callbacks"
    roots = [base / side / "source" for side in ("original", "candidate")]
    flag = "--assume-array-intrinsics"
    wrapper = "function forward(value) {return send(value)}"
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        (root / "provider.mts").write_text(provider)
        head = 'import {visit as send, configure} from "./provider.mjs";export {configure};'
        calls = [f"export function run_{m}(xs){{return xs.{m}({wrapper if i else 'send'})}}" for m in methods]
        (root / "entry.mts").write_text(head + "\n".join(calls))
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts", "source/provider.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)

    def compare(options, verified=False):
        run = subprocess.run([cli, "emission", "--runtime", *options, *roots], capture_output=True, timeout=30)
        data = json.loads(run.stdout)
        validator.validate(data)
        if (run.returncode, data["status"]) != ((0, "PROVEN_EQUIVALENT") if verified else (2, "UNSUPPORTED")):
            raise RuntimeError(data)
        return data

    deferred = compare([])
    obligation, = deferred["array_callback_scan"]["obligations"]
    full = ["--assume-data-props", "--assume-string-intrinsics=unicode-17", "--assume-global-undefined", flag]
    for options in ([flag], full, full[::-1]):
        report = compare(options, True)
        row, = report["changes"]
        sites = row["array_callbacks"]
        if (row["method"] != "array_callback_equivalence" or report["coverage"]["array_callback_equivalence"] != 1
                or sites != obligation["array_callbacks"] or obligation["required_assumption"] not in report["assumptions"]
                or [site["method"] for site in sites] != methods or report["array_callback_scan"]["obligations"]):
            raise RuntimeError(report)
        for side, root in enumerate(roots):
            out = root.parent / "out"
            caller = (out / "entry.mjs").read_bytes()
            target = (out / "provider.mjs").read_bytes()
            for site in sites:
                link = site["provider"]
                if (site["wrapped_side"] != 1 or link["path"] != "provider.mjs" or link["export"] != "visit"
                        or link["emitted_sha256"][side] != hashlib.sha256(target).hexdigest()
                        or caller[slice(*site["references"][side])] != b"send"
                        or not target[slice(*site["declarations"][side])].startswith(b"function visit(")):
                    raise RuntimeError(site)
    for key in ("method", "provider", "assumptions", "coverage", "array_callback_rule", "assume_array_intrinsics"):
        altered = deepcopy(report)
        if key in ("method", "provider"):
            del altered["changes"][0]["array_callbacks"][0][key]
        elif key == "assumptions":
            altered[key].remove(obligation["required_assumption"])
        elif key == "coverage":
            altered[key]["array_callback_equivalence"] = 0
        else:
            del altered[key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered callback forwarding evidence for {key}")
    driver = base / "run.mjs"
    driver.write_bytes((here / "array-callbacks.js.fixture").read_bytes())
    for engine in (["node", "--permission", f"--allow-fs-read={base}"], ["bun"]):
        subprocess.run([*engine, driver], check=True, cwd=base, timeout=15)
    (roots[1] / "provider.mts").write_text(provider.replace("observe(value, this)", "arguments.length"))
    mutant = compare([flag])
    if mutant["coverage"]["array_callback_equivalence"] != 0:
        raise RuntimeError(mutant)
    print("Checked 576 array callback schedules per runtime on Node and Bun, custom dispatch and changed providers")
