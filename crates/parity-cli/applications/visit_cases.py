from copy import deepcopy
import json
import subprocess

from role_cases import here


def literal(shape):
    return "[" + "".join("undefined," if bit == "1" else "," for bit in shape) + "]"


def component(binding, receiver, side):
    start, end = ('<div role="group">', '</div>') if side == 0 else ('<fieldset>', '</fieldset>')
    child = "{" + receiver + ".map(function cell(x){return <button>{x}</button>})}"
    return binding + "export function View(){return " + start + child + end + "}"


def check_observation(check, pair, shapes):
    for origin, expected, shape in zip(check["origins"], pair, shapes, strict=True):
        source = origin["initializer"]
        present = [i for i in range(source["length"]) if i not in source["holes"]]
        if source["length"] != len(shape) or present != expected["visits"]:
            raise RuntimeError((origin, expected))
    left, right = (item["counts"] for item in pair)
    counts = [dict(role=name, matches=[left[i], right[i]]) for i, name in enumerate(["button", "group"])]
    expected = dict(visits=[len(item["visits"]) for item in pair], counts=counts, equal=left == right)
    if check["observation"] != expected:
        raise RuntimeError((check, expected))


def check_list_visits(cli, folder, validator):
    roots = [folder / "visits" / side for side in ("before", "after")]
    cases = [(f"{i:05b}", f"{(13*i+3)%32:05b}") for i in range(32)]
    cases.extend([("", "000"), ("001", "10"), ("1", "00"), ("1" * 256, "0" * 256)])
    for i, root in enumerate(roots):
        root.mkdir(parents=True)
        for n, pair in enumerate(cases):
            array = literal(pair[i])
            source = component("const xs=" + array + ";", "xs", i) if i == 0 else component("", array, i)
            (root / f"shape{n}.tsx").write_text(source)
        (root / "provider.ts").write_text("export const data=[1,,3];data.length=0")
        (root / "imported.tsx").write_text(component("import {data as xs} from './provider';", "xs", i))
        (root / "escaped.tsx").write_text(component("const xs=[1,2];xs.map((x,i,a)=>a.pop());", "xs", i))
    script = (here / "list-visits.js.fixture").read_text()
    observed = json.loads(subprocess.check_output(["node", "-e", script], input=json.dumps(cases),
                                                  text=True, timeout=30))
    proc = subprocess.run([cli, "emission", "--runtime", *roots], timeout=60, capture_output=True)
    report = json.loads(proc.stdout)
    validator.validate(report)
    if proc.returncode != 2 or report["status"] != "UNSUPPORTED":
        raise RuntimeError(report["coverage"])
    rows = report["visit_checks"]["pairs"]
    seen = set()
    for index, row in enumerate(rows):
        mapped = report["list_checks"]["pairs"][row["list_pair"]]
        subtree = report["subtree_checks"]["pairs"][mapped["subtree_pair"]]
        role = report["role_checks"]["pairs"][subtree["role_pair"]]
        name = report["host_changes"]["files"][role["file"]]["runtime_path"]
        seen.add(name)
        check = row["check"]
        if name.startswith("shape"):
            n = int(name[5:-3])
            check_observation(check, observed[n], cases[n])
        elif check["observation"] is not None:
            raise RuntimeError(check)
        elif name == "imported.js":
            if any(p["initializer"]["holes"] != [1] for p in check["providers"]):
                raise RuntimeError(check)
            imported = index
        elif name != "escaped.js" or any(o["kind"] != "unresolved" for o in check["origins"]):
            raise RuntimeError(check)
    if len(seen) != len(cases) + 2 or len(rows) != len(seen):
        raise RuntimeError(seen)
    for key in ("rule", "list_checks", "assumptions", "observation"):
        altered = deepcopy(report)
        section = altered["visit_checks"]
        if key == "list_checks":
            del altered[key]
        elif key == "observation":
            section["pairs"][imported]["check"][key] = next(r["check"][key] for r in rows if r["check"][key])
        else:
            del section[key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted altered visit evidence for {key}")
    print("Checked", len(cases), "sparse JSX receiver pairs and rejected escaped and imported count claims")
