from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

here = Path(__file__).resolve().parent


def check_data_props(cli, folder, validator, emission):
    base = folder / "data-props"
    roots = [base / role / "source" for role in ("original", "candidate")]
    flag = "--assume-data-props"
    fields = '{marker, title = "💡", count = 1, ...rest}'
    tail = 'return () => [title, count, rest, arguments.length, arguments[1]];'
    driver = (here / "data-props.js.fixture").read_bytes()

    def compare(options, code, status):
        run = subprocess.run([cli, "emission", "--runtime", *options, *roots], capture_output=True, timeout=30)
        report = json.loads(run.stdout)
        validator.validate(report)
        if run.returncode != code or report["status"] != status:
            raise RuntimeError(report)
        return report

    emitted = []
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        prefix = "input: Props) { const " + fields + " = input;" if i else fields + ": Props) {"
        (root / "entry.mts").write_text("export function View(" + prefix + tail + "}")
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        emitted.append((root.parent / "out/entry.mjs").read_bytes())

    strict = compare([], 2, "UNSUPPORTED")
    obligation, = strict["data_props_obligations"]
    report = compare([flag], 0, "PROVEN_EQUIVALENT")
    row, = report["changes"]
    binding = row["binding"]
    if (row["method"] != "data_props_equivalence" or obligation["binding"] != binding
            or obligation["required_assumption"] not in report["assumptions"]
            or report["coverage"]["data_props_equivalence"] != 1 or binding["parameter_side"] != 0
            or binding["defaults"] != 2 or not binding["rest"] or binding["properties"] != ["marker", "title", "count"]
            or row["emitted_sha256"] != [hashlib.sha256(b).hexdigest() for b in emitted]
            or emitted[0][slice(*binding["patterns"][0])] != emitted[1][slice(*binding["patterns"][1])]
            or emitted[1][slice(*binding["input"])] != b"input"):
        raise RuntimeError(report)
    for key in ("assume_data_props", "data_props_rule", "coverage", "status", "scope", "assumptions", "binding"):
        altered = deepcopy(report)
        if key == "binding":
            del altered["changes"][0]["binding"]["initializer"]
        elif key == "coverage":
            altered["coverage"]["data_props_equivalence"] = 0
        elif key == "assumptions":
            altered[key].remove(obligation["required_assumption"])
        elif key == "scope":
            altered["semantic_model"] = strict["semantic_model"]
        elif key == "status":
            altered["evidence_kind"] = "runtime_syntax_identity"
        else:
            del altered[key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered data props evidence for {key}")
    for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
        errors = [subprocess.check_output(engine, input=data + driver, cwd=base, timeout=15) for data in emitted]
        with_defaults = [subprocess.check_output(engine, input=data.replace(b"marker, ", b"") + driver, cwd=base, timeout=15)
                         for data in emitted]
        if engine[0] == "node" and (errors[0] == errors[1] or with_defaults[0] != with_defaults[1]):
            raise RuntimeError("Expected distinct Node diagnostics outside the data props domain")
    for i, root in enumerate(roots):
        (root / "other.mts").write_text("export const test = x => /a/" + ("u" if i else "") + ".test(x)")
    mixed = compare(["--assume-regexp-intrinsics", flag], 0, "PROVEN_EQUIVALENT")
    if mixed["coverage"]["regexp_equivalence"] != 1:
        raise RuntimeError(mixed)
    (roots[1] / "entry.mts").write_text((roots[1] / "entry.mts").read_text().replace(tail, "return input"))
    compare([flag, "--assume-regexp-intrinsics"], 2, "UNSUPPORTED")
    print("Checked 1728 data props combinations in both emitted forms on Node and Bun, nullish errors and policy isolation")
