from dataclasses import dataclass
from itertools import product
import json
from pathlib import Path
import re
import tempfile
from time import monotonic

from csp_runtime import CLIENT, HERE, PINS, ROUTE, compile_pinned, digest, launch, pin
from csp_traces import plan


HOSTS = {ROUTE: "grouped", CLIENT: "legacy-replace"}
NODE = "v26.13.1"
LINE = ('{"event":"csp-violation","blocked":"https://cdn.example/file","directive":"script-src",'
        '"disposition":"","document":"","line":12,"sample":"","source":""}\n')


@dataclass
class Snapshot:
    sources: dict[str, bytes]
    emitted: dict[str, str]
    variants: dict[str, int]

    def compile(self, directory, compiler, approved_modules):
        hashes = {name: approved_modules[name][v]["source_sha256"] for name, v in self.variants.items()}
        return compile_pinned(directory, compiler, self.sources, (pin(hashes), pin(self.emitted)))


def approved():
    modules = json.loads((HERE / "csp-modules.json").read_bytes())
    for i, pins in enumerate(PINS):
        for field, expected in zip(("source_sha256", "emitted_sha256"), pins, strict=True):
            if pin({name: pair[i][field] for name, pair in modules.items()}) != expected:
                raise ValueError("Untrusted CSP manifest")
    if any(len(pair) != 2 for pair in modules.values()):
        raise ValueError("Unexpected module count")
    if any((pair[0]["emitted_sha256"] != pair[1]["emitted_sha256"]) != (name in HOSTS)
           for name, pair in modules.items()):
        raise ValueError("Unexpected runtime variants")
    return modules


def closure(emitted):
    return digest(json.dumps(sorted(emitted.items()), separators=(",", ":"), ensure_ascii=False).encode())


def combinations(endpoints):
    return product(*(sorted(set(axis)) for axis in zip(*endpoints, strict=True)))


def select(report, read_blob):
    origin = report["origin"]
    if (report["semantic_model"] != "isolated-esm-runtime-v3" or any(k.startswith("assume_") for k in report)
            or origin.get("kind") != "git" or origin.get("root") != "apps/web"
            or any(not re.fullmatch("[0-9a-f]{40}(?:[0-9a-f]{24})?", origin.get(k, "")) for k in ("commit", "candidate"))):
        return None
    routes = report.get("routes", {})
    entries = [row for row in routes.get("by_entry", []) if row["path"] == ROUTE]
    if len(entries) != 1 or not set(entries[0]["unresolved"]).intersection(HOSTS):
        return None
    entry = entries[0]
    modules = approved()
    expected = {"roots": [ROUTE], "modules": sorted(modules)}
    if (entry["present"] != [True, True] or entry["modules"] != len(modules)
            or len(routes["trees"]) != 2 or any(tree["entries"].get(ROUTE) != expected for tree in routes["trees"])):
        return None
    changes = [c for c in report["changes"] if c["runtime_path"] in modules]
    edits = {c["runtime_path"]: c for c in changes}
    if sorted(edits) != entry["changed"] or len(edits) != len(changes):
        return None
    sides = []
    for i, key in enumerate(("commit", "candidate")):
        sources, emitted, variants = {}, {}, {}
        for name, pair in modules.items():
            path = name.removesuffix(".js") + ".ts"
            raw = read_blob(origin[key] + ":apps/web/" + path)
            sha = digest(raw)
            variant = next((j for j, item in enumerate(pair) if item["source_sha256"] == sha), None)
            if variant is None:
                return None
            sources[name] = raw
            variants[name] = variant
            emitted[name] = pair[variant]["emitted_sha256"]
            change = edits.get(name)
            if change and (change["paths"] != [path, path] or change["source_sha256"][i] != sha
                           or change["emitted_sha256"][i] != emitted[name]):
                return None
        sides.append(Snapshot(sources, emitted, variants))
    changed = sorted(name for name in modules if sides[0].sources[name] != sides[1].sources[name])
    targets = [name for name in changed if name in HOSTS]
    if (not targets or changed != entry["changed"] or targets != entry["unresolved"] or entry["different"]
            or entry.get("emitted_closure_sha256") != [closure(side.emitted) for side in sides]
            or any(edits[name]["status"] != ("UNSUPPORTED" if name in HOSTS else "PROVEN_EQUIVALENT")
                   for name in changed)):
        return None
    return sides, modules


def observe(root, modules, harness, request, host, versions):
    proc = launch(root, modules, {"request": request, "host": host}, harness, 1)
    observation = json.loads(proc.stdout)
    observation["stderr"] = proc.stderr.decode()
    result = {"status": 204, "headers": [], "body": ""}
    stderr = "  " + LINE if host == "grouped" and versions[ROUTE] == 0 else LINE
    if host == "legacy-replace" and versions[CLIENT] == 1:
        result, stderr = {"rejection": "Unicode replacement unavailable"}, ""
    if observation != {"node": NODE, "result": result, "stderr": stderr}:
        raise ValueError("Unexpected CSP replay")
    return observation


def confirm(report, read_blob):
    start = monotonic()
    selected = select(report, read_blob)
    if not selected:
        return None
    sides, approved_modules = selected
    compiler = json.loads((HERE.parent / "emission.schema.json").read_bytes())["properties"]["compiler"]["const"]
    if report["compiler"] != compiler:
        raise ValueError("Unexpected compiler profile")
    harness = (HERE / "csp-witness.mjs.fixture").read_bytes()
    request = plan()["requests"]["legacy"]
    endpoints = [tuple(side.variants[k] for k in HOSTS) for side in sides]
    matrix = {}
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        builds = [side.compile(root / str(i), compiler, approved_modules) for i, side in enumerate(sides)]
        for pair in combinations(endpoints):
            versions = dict(zip(HOSTS, pair, strict=True))
            modules = dict(builds[0])
            for name, variant in versions.items():
                build = builds[0] if variant == sides[0].variants[name] else builds[1]
                modules[name] = build[name]
            matrix[pair] = {host: observe(root / f"{pair[0]}-{pair[1]}-{host}", modules, harness, request, host, versions)
                            for host in ("ordinary", *HOSTS.values())}
    witnesses = attribute(endpoints, matrix)
    coverage = report["coverage"]
    count = len(witnesses)
    if not count or count > coverage["unresolved"]:
        raise ValueError("Inconsistent witness count")
    return {
        "coverage": dict(coverage, different=coverage["different"] + count, unresolved=coverage["unresolved"] - count),
        "schema_version": "parity.csp-witness.v1", "status": "NOT_EQUIVALENT", "origin": report["origin"],
        "scope": "Isolated emitted POST with fixed local dependencies. No Next transport or production claim.",
        "semantic_model": report["semantic_model"], "assumptions": report["assumptions"],
        "trusted_computing_base": report["trusted_computing_base"] + [
            "Node 26.13.1, Python, reviewed module manifest, module substitutes and POST harness"],
        "observable_equivalence": "Same HTTP status, headers, body bytes, rejection and stderr bytes per POST.",
        "hosts": {"ordinary": "Fresh Node with NODE_ENV=production, local limiter, fixed clock, empty server-only, no subscriber or ambient headers.",
                  "grouped": "Ordinary with one open console group.",
                  "legacy-replace": "Synthetic host whose RegExp @@replace rejects Unicode patterns with RangeError."},
        "compiler": compiler, "node": NODE, "harness_sha256": digest(harness),
        "emitted_closure_sha256": [closure(side.emitted) for side in sides],
        "modules": [side.emitted for side in sides], "request": request,
        "source_sha256": [{name: digest(raw) for name, raw in side.sources.items()} for side in sides],
        "runs": [{"modules": {name: approved_modules[name][v]["emitted_sha256"]
                             for name, v in zip(HOSTS, pair, strict=True)}, "observations": runs}
                 for pair, runs in matrix.items()],
        "counterexamples": witnesses, "wall_s": monotonic() - start,
    }


def attribute(endpoints, matrix):
    if set(combinations(endpoints)) != set(matrix) or endpoints[0] == endpoints[1]:
        raise ValueError("Incomplete counterfactuals")
    witnesses = []
    for index, (path, host) in enumerate(HOSTS.items()):
        if endpoints[0][index] == endpoints[1][index]:
            continue
        a, b = (matrix[pair][host] for pair in endpoints)
        if a == b or any(runs[host] != (a if pair[index] == endpoints[0][index] else b)
                         or runs["ordinary"] != matrix[endpoints[0]]["ordinary"] for pair, runs in matrix.items()):
            raise ValueError("Ambiguous route counterexample")
        witnesses.append({"path": path, "host": host, "original": a, "candidate": b})
    return witnesses
