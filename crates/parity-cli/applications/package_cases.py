from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from jsonschema import Draft202012Validator, ValidationError
from referencing import Registry, Resource


MANIFEST = {"name": "@test/counter", "type": "module",
            "exports": {".": "./index.mjs", "./current": "./current.mjs"}}
BODY = """export let value = 2;
export function inc() { ++value; }
"""
DRIVER = """import * as root from "@test/counter";
import * as view from "@test/counter/current";
const first = view.current;
root.inc();
console.log(JSON.stringify([first, view.current, root.value, view.add === root.inc]));
"""


def package_validator():
    parent = Path(__file__).parents[1]
    base = [json.loads((parent / f"{name}.schema.json").read_bytes()) for name in ("emission", "initialization")]
    schema = json.loads((parent / "package.schema.json").read_bytes())
    Draft202012Validator.check_schema(schema)
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in base)
    return Draft202012Validator(schema, registry=registry)


def verify_package(report, outputs, manifest, validator):
    validator.validate(report)
    if report["manifest_sha256"] != sha256(manifest).hexdigest():
        raise ValueError("Wrong manifest")
    expected = json.loads(manifest)["exports"]
    if isinstance(expected, str):
        expected = {".": expected}
    graph = report["graph"]
    if report["coverage"] != {"public_entries": len(expected), "modules": list(map(len, outputs)), "unresolved": 0}:
        raise ValueError("Wrong entry inventory")
    verify_graph(graph, outputs, sorted((key, path[2:]) for key, path in expected.items()))


def verify_graph(graph, outputs, entries):
    left, right = graph["modules"]
    if [(x["subpath"], x["source"]) for x in graph["entries"]] != entries:
        raise ValueError("Missing public entry")
    for modules, emitted in zip((left, right), outputs, strict=True):
        if [m["path"] for m in modules] != sorted(emitted):
            raise ValueError("Missing emission")
        for m in modules:
            data = emitted[m["path"]]
            if (sha256(data).hexdigest() != m["emitted_sha256"] or m["body_start"] > len(data)
                    or sha256(data[m["body_start"]:]).hexdigest() != m["body_sha256"]):
                raise ValueError("Mismatched emission")
    mapping = dict(graph["bodies"])
    for i, modules in enumerate((left, right)):
        ids = sorted(pair[i] for pair in graph["bodies"])
        if ids != [k for k, m in enumerate(modules) if m["body_sha256"] != sha256(b"").hexdigest()]:
            raise ValueError("Partial body correspondence")
    for a, b in mapping.items():
        if left[a]["body_sha256"] != right[b]["body_sha256"] or left[a]["inert"] != right[b]["inert"]:
            raise ValueError("Unmatched bodies")
    for entry in graph["entries"]:
        source = entry["source"]
        runtime = str(Path(source).with_suffix(".mjs" if source.endswith((".mts", ".mjs")) else ".js"))
        a, b = entry["roots"]
        for i, (tree, root) in enumerate(((left, a), (right, b))):
            if root >= len(tree) or tree[root]["path"] != runtime:
                raise ValueError("Wrong public root")
            ordered = [k for k in tree[root]["postorder"] if not tree[k]["inert"]]
            if entry["evaluation"][i] != ordered:
                raise ValueError("Wrong entry schedule")
        if [mapping[i] for i in entry["evaluation"][0]] != entry["evaluation"][1]:
            raise ValueError("Different schedules")
        exports = {k: {"module": mapping[t["module"]], "binding": t["binding"]}
                   for k, t in left[a]["record"]["exports"].items()}
        if exports != right[b]["record"]["exports"]:
            raise ValueError("Different public cells")


def check_package_entries(cli, folder, emission):
    validator = package_validator()
    manifest = json.dumps(MANIFEST).encode()

    def build(label, moved):
        base = folder / "package" / label
        src = base / "source"
        src.mkdir(parents=True)
        (src / "package.json").write_bytes(manifest)
        (src / "current.mjs").write_text('export { value as current, inc as add } from "./index.mjs";')
        (src / "index.mjs").write_text('export { value, inc } from "./private.mjs";' if moved else BODY)
        if moved:
            (src / "private.mjs").write_text(BODY)
        config = base / "config.json"
        config.write_text(json.dumps({"include": ["source/*.mjs"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        out = base / "out"
        files = {p.name: p.read_bytes() for p in out.glob("*.mjs")}
        (out / "package.json").write_bytes(manifest)
        driver = out / "driver.mjs"
        driver.write_text(DRIVER)
        for runtime in ("node", "bun"):
            if json.loads(subprocess.check_output([runtime, driver], timeout=20)) != [2, 3, 3, True]:
                raise RuntimeError("Lost shared public bindings")
        return src, files

    def compare(a, b, success):
        p = subprocess.run([cli, "emission", "--package-esm", a[0], b[0]], capture_output=True, timeout=60)
        result = json.loads(p.stdout)
        validator.validate(result)
        if success:
            if p.returncode:
                raise RuntimeError(result)
            verify_package(result, [a[1], b[1]], manifest, validator)
        elif p.returncode != 2 or result["status"] != "UNSUPPORTED":
            raise RuntimeError(result)
        return result

    left, right = build("left", False), build("right", True)
    good = compare(left, right, True)
    compare(right, left, True)
    for path, value in (
            (("observable_equivalence",), "all browser executions"),
            (("graph", "bodies"), []),
            (("graph", "entries", 0, "roots"), [1, 0]),
            (("graph", "entries", 1, "evaluation", 0), []),
            (("graph", "modules", 1, 0, "record", "exports", "add", "binding"), "value"),
            (("graph", "entries"), good["graph"]["entries"][:1]),
            (("manifest_sha256",), "0" * 64),
            (("package_rule", "checked_during_emission"), True)):
        altered = deepcopy(good)
        obj = altered
        for key in path[:-1]:
            obj = obj[key]
        obj[path[-1]] = value
        try:
            verify_package(altered, [left[1], right[1]], manifest, validator)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(path)
    for name, mutation in (
            ("private.mjs", BODY.replace("++", "--")),
            ("current.mjs", 'export { value as current, value as add } from "./index.mjs";'),
            ("package.json", '{"exports":"./index.mjs"}')):
        path = right[0] / name
        previous = path.read_bytes()
        path.write_text(mutation)
        compare(left, right, False)
        path.write_bytes(previous)
    (right[0] / "extra.txt").write_text("unverified")
    compare(left, right, False)
    print("Verified literal package entries, shared live cells and blocked manifest and evidence mutations")
