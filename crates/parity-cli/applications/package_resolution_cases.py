from copy import deepcopy
from hashlib import sha256
import json
import subprocess

from jsonschema import ValidationError

from package_cases import package_validator, verify_graph


CONDITIONS = {"react-server": "./server/*.mjs", "development": "./dev/*.mjs", "default": "./client/*.mjs"}
EXPORTS = {"./*": CONDITIONS, "./alias": "./server/state.mjs"}
MANIFEST = json.dumps({"name": "@test/resolve", "type": "module", "exports": EXPORTS}).encode()
DRIVER = """
import {fileURLToPath} from "node:url";
import {relative} from "node:path";
import * as state from "@test/resolve/state";
import * as alias from "@test/resolve/alias";
const path = relative(".", fileURLToPath(import.meta.resolve("@test/resolve/state")));
const before = state.value;
state.inc();
console.log(JSON.stringify([path, before, state.value, alias.value, state.inc === alias.inc]));
"""


def compare(cli, roots, expected):
    run = subprocess.run([cli, "emission", "--package-esm", *roots], capture_output=True, timeout=45)
    report = json.loads(run.stdout)
    package_validator().validate(report)
    if (run.returncode != expected or report["status"] != ("UNSUPPORTED" if expected else "PROVEN_EQUIVALENT")):
        raise RuntimeError((run.returncode, report.get("diagnostic"), report.get("coverage")))
    return report


def compile_package(root, emission):
    config = root.parent / "tsconfig.json"
    config.write_text(json.dumps({"include": ["source/**/*"],
                                  "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
    subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
    out = root.parent / "out"
    return {p.relative_to(out).as_posix(): p.read_bytes() for p in out.rglob("*") if p.is_file()}


def check_conditions(roots):
    for root in roots:
        for flags, path, value in [
            ([], "client/state.mjs", 3),
            (["development"], "dev/state.mjs", 2),
            (["react-server"], "server/state.mjs", 1),
            (["development", "react-server"], "server/state.mjs", 1),
        ]:
            cmd = ["node", "--permission", f"--allow-fs-read={root}", *[f"--conditions={k}" for k in flags],
                   "--input-type=module", "-"]
            output = subprocess.check_output(cmd, input=DRIVER, cwd=root, text=True, timeout=15)
            if json.loads(output) != [path, value, value+1, 2 if value == 1 else 1, value == 1]:
                raise RuntimeError((flags, output))


def verify_resolution(report, outputs, validator):
    validator.validate(report)
    if (report["manifest_sha256"] != sha256(MANIFEST).hexdigest()
            or report["coverage"] != {"public_entries": 2, "modules": list(map(len, outputs)), "unresolved": 0}):
        raise ValueError("Incorrect package inputs")
    expected = []
    cases = [("./alias", "./alias", None, EXPORTS["./alias"])]
    cases.extend(("./state", "./*", k, v) for k, v in CONDITIONS.items())
    for subpath, key, condition, target in cases:
        source = target[2:].replace("*", "state")
        expected.append(dict(subpath=subpath, key=key, condition=condition, target=target,
                             source=source, runtime=source,
                             emitted_sha256=[sha256(data[source]).hexdigest() for data in outputs]))
    if report["resolution"] != expected:
        raise ValueError("Changed export targets, order or evidence")
    verify_graph(report["graph"], outputs, sorted((row["subpath"], row["source"]) for row in expected))


def tamper(report, outputs, validator):
    for kind in ("rule", "condition", "key", "digest", "missing", "order", "coverage", "branch", "model", "observation"):
        bad = deepcopy(report)
        if kind == "observation":
            bad["observable_equivalence"] = "all browser executions"
        elif kind == "rule":
            bad["resolution_rule"]["checked_during_emission"] = True
        elif kind == "condition":
            bad["resolution"][1]["condition"] = "browser"
        elif kind == "key":
            bad["resolution"][0]["key"] = "./*"
        elif kind == "digest":
            bad["resolution"][1]["emitted_sha256"][0] = "0"*64
        elif kind == "missing":
            bad["resolution"].pop()
        elif kind == "order":
            bad["resolution"].reverse()
        elif kind == "coverage":
            bad["coverage"]["public_entries"] += 1
        elif kind == "branch":
            bad["graph"]["entries"].pop()
        else:
            bad["semantic_model"] = "closed-package-esm-v1"
        try:
            verify_resolution(bad, outputs, validator)
        except (ValidationError, ValueError):
            continue
        raise RuntimeError(f"Accepted invalid resolution evidence for {kind}")


def check_identity(cli, folder, emission):
    roots = []
    manifest = json.dumps({"exports": {"./*": "./src/*.tsx"}}).encode()
    for i, annotation in enumerate(("", ": number")):
        root = folder / "public-identity" / str(i) / "source"
        roots.append(root)
        (root / "src").mkdir(parents=True)
        (root / "package.json").write_bytes(manifest)
        (root / "src/x.tsx").write_text("export function render(n"+annotation+"){return <i>{n}</i>}")
    report = compare(cli, roots, 0)
    outputs = [compile_package(root, emission) for root in roots]
    item, = report["artifacts"]
    entry, = report["resolution"]
    digest = sha256(outputs[0]["src/x.js"]).hexdigest()
    if (report["evidence_kind"] != "package_emitted_identity" or outputs[0] != outputs[1]
            or item["source_sha256"] != [sha256((r/"src/x.tsx").read_bytes()).hexdigest() for r in roots]
            or item["emitted_sha256"] != digest or entry["emitted_sha256"] != [digest, digest]
            or entry["subpath"] != "./x" or entry["source"] != "src/x.tsx" or entry["runtime"] != "src/x.js"):
        raise RuntimeError("Missing public TSX identity")
    validator = package_validator()
    for key in ("resolution_rule", "artifacts", "resolution"):
        bad = deepcopy(report)
        del bad[key]
        if validator.is_valid(bad):
            raise RuntimeError("Missing package identity evidence")
    (roots[1] / "src/x.tsx").write_text("export function render(n: number){return <b>{n}</b>}")
    compare(cli, roots, 2)


def check_package_resolution(cli, folder, emission):
    validator = package_validator()
    roots = []
    for i in range(2):
        root = folder / "export-map" / str(i) / "source"
        root.mkdir(parents=True)
        roots.append(root)
        (root / "package.json").write_bytes(MANIFEST)
        for value, target in enumerate(CONDITIONS.values(), 1):
            path = root / target.replace("*", "state")
            path.parent.mkdir()
            body = f"export let value = {value};export function inc(){{++value;}}"
            if i and value == 1:
                (root/"shared.mjs").write_text(body)
                body = 'export {value, inc} from "../shared.mjs";'
            path.write_text(body)
    outputs = [compile_package(root, emission) for root in roots]
    check_conditions(roots)
    for pair, data in [(roots, outputs), (roots[::-1], outputs[::-1])]:
        report = compare(cli, pair, 0)
        verify_resolution(report, data, validator)
        tamper(report, data, validator)
    for target, mutation in [
        ("dev/state.mjs", "export let value = 9;"),
        ("server/state.mjs", 'export {inc as value, value as inc} from "../shared.mjs";'),
        ("package.json", json.dumps({"exports": {"./*": dict(reversed(list(CONDITIONS.items())))}})),
    ]:
        path = roots[1] / target
        original = path.read_bytes()
        path.write_text(mutation)
        compare(cli, roots, 2)
        path.write_bytes(original)
    (roots[1] / "dev/new.mjs").write_text('export { value } from "../shared.mjs";')
    compare(cli, roots, 2)
    check_identity(cli, folder, emission)
    print("Verified wildcard entry expansion, conditional live cells, own package resolution, TSX emission and evidence mutations")
