import hashlib
import json
from pathlib import Path
import posixpath


PROOF = Path(__file__).resolve().parents[2] / "parity-core/proofs/ModuleLoading.lean"
PIN = "7c024453c86e9c7d2562707712d6fe08ffbabf0fb91d26a4a7bd3441f383e7a9"


FUNCTION_PROOF = PROOF.with_name("FunctionInstantiation.lean")
FUNCTION_PIN = "fdde2177af45416aa74242ba14246a896e92f2140931309b3f5676f09ef44c34"
METHODS = ("loading_replay", "function_replay")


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


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def verify_batches(receipt, changes):
    batches = receipt["batches"]
    if digest(batches) != receipt["batches_sha256"]:
        raise ValueError("Changed loading batch records")
    attempted = synthetic = 0
    previous = -1
    confirmed = []
    for batch in batches:
        indices = batch["indices"]
        for index in indices:
            if type(index) is not int or not previous < index < len(changes):
                raise ValueError("Duplicate, missing or unordered loading subject")
            previous = index
            row = changes[index]
            if (row["method"], row["status"]) not in {
                    ("selector", "UNSUPPORTED"), ("loading_replay", "NOT_EQUIVALENT"),
                    ("function_replay", "NOT_EQUIVALENT")}:
                raise ValueError("Invalid loading trial subject")
        successes = [i for i in indices if changes[i]["method"] in METHODS]
        if successes != batch.get("confirmed", []):
            raise ValueError("Loading outcomes disagree with batch membership")
        if batch["status"] == "COMPLETED":
            if digest([changes[i] for i in successes]) != batch["witnesses_sha256"]:
                raise ValueError("Changed loading batch witnesses")
        count = sum("providers" in changes[i]["replay"] for i in successes)
        if not count <= batch["synthetic_trials"] <= len(indices) - len(successes) + count:
            raise ValueError("Wrong number of provider trials")
        attempted += len(indices)
        synthetic += batch["synthetic_trials"]
        confirmed.extend(successes)
    if (attempted != receipt["attempted_modules"] or synthetic != receipt["synthetic_trials"]
            or confirmed != [i for i, row in enumerate(changes) if row["method"] in METHODS]):
        raise ValueError("Incomplete loading batches")
    timeout = any(batch["status"] == "TIMEOUT" for batch in batches)
    expected = "NOT_EQUIVALENT" if confirmed else ("TIMEOUT" if timeout else "INCONCLUSIVE")
    if receipt["status"] != expected:
        raise ValueError("Wrong loading batch status")


def prediction(declaration):
    start, end = declaration["span"]
    if not start < end:
        raise ValueError("Invalid declaration span")
    length = 0
    for initialized in declaration["initializers"]:
        if initialized:
            break
        length += 1
    asynchronous, generator = declaration["asynchronous"], declaration["generator"]
    if generator:
        kind = "async_generator" if asynchronous else "generator"
    else:
        kind = "async" if asynchronous else "ordinary"
    return {"name": declaration["name"], "length": length, "kind": kind,
            "own_prototype": generator or not asynchronous}


def verify_function(replay, records):
    observations = replay["observations"]
    pair = [prediction(d) for d in replay["declarations"]]
    if (list(records[0].items()) != list(records[1].items()) or pair[0] == pair[1]
            or observations["original_graph"] != pair or observations["candidate_graph"] != pair):
        raise ValueError("Unconfirmed function properties or inconsistent contexts")


def verify_loading(report):
    receipt = report.get("loading_replay", {})
    rows = [row for row in report["changes"] if row["method"] in METHODS]
    version = receipt.get("schema_version")
    if version == "parity.loading-replay.v4":
        if receipt["function_rule"]["sha256"] != FUNCTION_PIN:
            raise ValueError("Mismatched function rule")
    elif any(row["method"] == "function_replay" for row in rows):
        raise ValueError("Missing function rule")
    if version in ("parity.loading-replay.v3", "parity.loading-replay.v4"):
        verify_batches(receipt, report["changes"])
    elif receipt:
        if any(len(graph) > 16 or any(len(module["requests"]) > 16 for module in graph)
               for row in rows for graph in row["replay"]["graphs"]):
            raise ValueError("Loading graph exceeds the legacy limits")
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
    worker_pin = hashlib.sha256(worker.read_bytes()).hexdigest()
    if version != "parity.loading-replay.v4":
        worker_pin = "075e15cf435ca40f37fe68cd973c4d5a3ba7636dee2984869ebb8ec231f4768b"
    if (not rows or len(rows) != receipt["confirmed_modules"] or len(rows) > receipt["attempted_modules"]
            or receipt["abstract_rule"]["sha256"] != PIN
            or receipt["worker_sha256"] != worker_pin
            or receipt["witnesses_sha256"] != digest(rows)):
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
        if row["method"] == "function_replay":
            verify_function(replay, records)
            continue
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
