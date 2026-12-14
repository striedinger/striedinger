import hashlib
import json
from pathlib import Path
import posixpath


PROOF = Path(__file__).resolve().parents[2] / "parity-core/proofs/ModuleLoading.lean"
PIN = "7c024453c86e9c7d2562707712d6fe08ffbabf0fb91d26a4a7bd3441f383e7a9"


def verify_target(owner, edge):
    name = edge["specifier"]
    parts = name.split("/")
    if "" in parts or parts[-1] in (".", ".."):
        raise ValueError("Invalid static request")
    base = posixpath.normpath(posixpath.join(posixpath.dirname(owner), name))
    target = edge["target"]
    if (base.startswith("../") or base.endswith((".ts", ".mts", ".tsx", ".jsx"))
            or (target != base if base.endswith((".js", ".mjs")) else target not in (base+".js", base+"/index.js"))):
        raise ValueError("Invalid local request target")


def verify_graph(row, graph, side, changes, sources, providers):
    root = row["runtime_path"]
    if graph[0]["path"] != root or graph[0]["sha256"] != row["emitted_sha256"][side]:
        raise ValueError("Wrong loading root")
    reached = [root]
    for index, entry in enumerate(graph):
        path, sha = entry["path"], entry["sha256"]
        if (index >= len(reached) or reached[index] != path or path.startswith(("/", "../"))
                or posixpath.normpath(path) != path or not path.endswith((".js", ".mjs"))):
            raise ValueError("Unexpected module graph order")
        if (sources.setdefault((side, path), entry) != entry
                or (path in changes and changes[path]["emitted_sha256"][side] != sha)
                or (path not in changes and sources.setdefault((1-side, path), entry) != entry)):
            raise ValueError("Inconsistent module records")
        names = set()
        last = 0
        for edge in entry["requests"]:
            start, end = edge["span"]
            if start < last or end - start < len(edge["specifier"]) + 2 or edge["specifier"] in names:
                raise ValueError("Invalid static request span or duplicate")
            last = end
            names.add(edge["specifier"])
            if "imports" in edge:
                if edge["imports"] != sorted(set(edge["imports"])):
                    raise ValueError("Noncanonical external imports")
                providers.setdefault(edge["specifier"], set()).update(edge["imports"])
                continue
            verify_target(path, edge)
            if edge["target"] not in reached:
                reached.append(edge["target"])
    if len(reached) != len(graph):
        raise ValueError("Missing module")
    return {edge["specifier"]: edge.get("target") for edge in graph[0]["requests"]}


def verify_loading(report):
    receipt = report.get("loading_replay", {})
    rows = [row for row in report["changes"] if row["method"] == "loading_replay"]
    if receipt:
        synthetic = receipt.get("synthetic_trials", 0)
        local = receipt["attempted_modules"] - synthetic
        matches = sum("providers" in row["replay"] for row in rows)
        if (not matches <= synthetic <= 64 or not len(rows) - matches <= local <= 64):
            raise ValueError("Inconsistent loading trial counts")
    if receipt.get("status") != "NOT_EQUIVALENT":
        if rows:
            raise ValueError("Missing module loading replay")
        return
    worker = Path(__file__).resolve().parents[1] / "src/app/emission/loading.js.fixture"
    encoded = json.dumps(rows, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    if (not rows or len(rows) != receipt["confirmed_modules"] or len(rows) > receipt["attempted_modules"]
            or receipt["abstract_rule"]["sha256"] != PIN
            or receipt["worker_sha256"] != hashlib.sha256(worker.read_bytes()).hexdigest()
            or receipt["witnesses_sha256"] != hashlib.sha256(encoded).hexdigest()):
        raise ValueError("Invalid loading replay receipt")
    changes = {r["runtime_path"]: r for r in report["changes"]}
    selectors = {s["paths"][0]: s for s in report["selector_evidence"]["changes"]}
    sources = {}
    for row in rows:
        path = row["runtime_path"]
        item = selectors.get(path)
        if (not item or item["paths"] != [path, path] or item["sha256"] != row["emitted_sha256"]
                or item["status"] != "UNSUPPORTED" or row["emitted_sha256"][0] == row["emitted_sha256"][1]):
            raise ValueError("Invalid module loading subject")
        replay = row["replay"]
        providers = {}
        records = [verify_graph(row, graph, i, changes, sources, providers)
                   for i, graph in enumerate(replay["graphs"])]
        if replay.get("providers", {}) != {s: sorted(names) for s, names in providers.items()}:
            raise ValueError("External provider set disagrees with the two graphs")
        side = replay["side"]
        if type(side) is not int:
            raise ValueError("Invalid side")
        larger, smaller = records[side], records[1-side]
        expected = ["linked", "linked"]
        expected[side] = "denied"
        actual = replay["observations"]
        if (not smaller.items() < larger.items()
                or any(larger[name] is None for name in larger.keys() - smaller.keys())
                or next(key for key in larger if key not in smaller) != replay["denied"]
                or actual["restricted"] != expected or actual["shared_restricted"] != expected):
            raise ValueError("Wrong denial or mismatched dependency context")
