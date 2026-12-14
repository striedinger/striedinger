import json
from pathlib import Path
import tempfile
from time import monotonic

from csp_runtime import HERE, compile_pinned, digest, launch, pin
from csp_witness import NODE


WORKER = "app/[locale]/tools/_tools/images/batch-shared/worker-runner.js"
TRANSLATOR = "app/[locale]/chat/message-translation-service.js"
HELPER = "lib/consume-result.js"
HOSTS = {WORKER: "worker", TRANSLATOR: "translator"}
SOURCE = {
    WORKER: ["84457999111d5f6019dfbd7c61ec76b225fa70f4c20b973f838a389b884e6ff3",
             "5b1848eaed97f6b140c312fc3514906ce21c44694039fd5a7bbd2af200dc4d4f"],
    TRANSLATOR: ["e83c0ba78d387238fa8f50ed819cad2222bea0c6e6f8038fcf986faa6defda51",
                 "8ecbf990a988fdf5e6f6c4e921360eb2290e6cd9ca2514a7f8229edd1cb1eee2"],
    HELPER: "e0db0eac7dfef3615b20bc2d79d6be8b5f4d8cbd201fae62bbcb3317f959cce2",
}
EMITTED = {
    WORKER: ["a4c82b5df6699a012af6009fc0adef990b757049bf4f08278a406ba95b113edd",
             "b8e53f4f84d8d002d0725acd38c7551c0de0592eb8cbdf06fdedf9dc7402f38d"],
    TRANSLATOR: ["07d2259bde947aada850084f0e221f49cb252ee6a784ddaac0610926d9001fd4",
                 "7b2d618504daf42efe814a27a724f1403e517bb87a8b41b736060b9c4545c3d6"],
    HELPER: "b0e6fc10407d3b64b8fa7603d4be6d6c275721ce07b4308287e54d2b958d84c9",
}
SITES = {
    WORKER: "6e8758f2a8e21d409b5bacf4e5f6ef04061db6092ab30bcc324a4c1de7a08db7",
    TRANSLATOR: "97e7bdf33c2c18fad68f3ebdd1b046b8f180ba4c93c9d86327816615957a5d1b",
}


def source_name(name):
    return name.removesuffix(".js") + ".ts"


def select(report):
    probes = report.get("async_probes", {})
    if (report["semantic_model"] != "isolated-esm-runtime-v3" or any(k.startswith("assume_") for k in report)
            or probes.get("truncated", True) or probes.get("node") != NODE):
        return {}
    selected = {}
    for row in report["changes"]:
        name = row["runtime_path"]
        if (name not in HOSTS
                or (row["status"], row["method"]) not in (("UNSUPPORTED", "selector"), ("NOT_EQUIVALENT", "loading_replay"))
                or row["paths"] != [source_name(name)] * 2 or row["source_sha256"] != SOURCE[name]
                or row["emitted_sha256"] != EMITTED[name]):
            continue
        matches = [f for f in probes["files"] if f["runtime_path"] == name]
        if (len(matches) != 1 or matches[0]["emitted_sha256"] != EMITTED[name]
                or pin(matches[0]["sites"]) != SITES[name] or name in selected):
            raise ValueError("Missing or stale Promise site")
        selected[name] = matches[0]["sites"][0]
    return selected


def build(root, compiler, selected, origin, read_blob):
    def fetch(name, key, expected):
        raw = read_blob(origin[key] + ":apps/web/" + source_name(name))
        if digest(raw) != expected:
            raise ValueError("Unreviewed Promise source")
        return raw

    helper = fetch(HELPER, "candidate", SOURCE[HELPER])
    builds = []
    for i, key in enumerate(("commit", "candidate")):
        sources = {name: fetch(name, key, SOURCE[name][i]) for name in selected}
        originals = {name: SOURCE[name][i] for name in selected}
        outputs = {name: EMITTED[name][i] for name in selected}
        sources[HELPER], originals[HELPER], outputs[HELPER] = helper, SOURCE[HELPER], EMITTED[HELPER]
        builds.append(compile_pinned(root / str(i), compiler, sources, (pin(originals), pin(outputs))))
    return builds


def expected(host, mode, side):
    if host == "worker":
        before = [["handle", 41]]
        reply = {"id": 7, "error": "reject"} if mode == "reject" else {"id": 7, "response": 42}
        after = ["post", reply]
    elif host == "translator":
        before = [["create", {"sourceLanguage": "en", "targetLanguage": "es"}],
                  ["translate", "hello"], ["result", "hola"]]
        after = ["destroy"]
    else:
        raise ValueError("Unknown Promise host")
    if side == 0 and mode in ("throw", "forward"):
        before.append(["then"])
        if mode == "throw":
            return before + [["threw", "own then"]]
    return before + [["returned"], after]


def observe(folder, name, modules, mode, harness, side):
    host = HOSTS[name]
    schedule = {"path": name.removesuffix(".js"), "host": host, "mode": mode}
    inputs = {key: modules[key] for key in (name, HELPER)}
    proc = launch(folder, inputs, schedule, harness, 1)
    actual = json.loads(proc.stdout)
    if proc.stderr or actual != {"node": NODE, "host": host, "mode": mode, "events": expected(host, mode, side)}:
        raise ValueError("Unexpected Promise trace")
    return actual["events"]


def confirm_promises(report, read_blob):
    start = monotonic()
    selected = select(report)
    if not selected:
        return None
    origin = report["origin"]
    compiler = json.loads((HERE.parent / "emission.schema.json").read_bytes())["properties"]["compiler"]["const"]
    if origin["kind"] != "git" or origin["root"] != "apps/web" or report["compiler"] != compiler:
        raise ValueError("Unexpected Promise replay profile")
    harness = (HERE / "promise-witness.mjs.fixture").read_bytes()
    witnesses = []
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        builds = build(root, compiler, selected, origin, read_blob)
        for name, site in selected.items():
            host = HOSTS[name]
            modes = ["ordinary", "forward", "throw"]
            if name == WORKER:
                modes.append("reject")
            traces = {mode: [observe(root / f"{host}-{mode}-{i}", name, modules, mode, harness, i)
                             for i, modules in enumerate(builds)] for mode in modes}
            for mode, (before, after) in traces.items():
                if (before != after) != (mode in ("forward", "throw")):
                    raise ValueError("Unconfirmed Promise observations")
            witnesses.append({"path": name, "host": host, "source_sha256": SOURCE[name], "site": site,
                              "emitted_sha256": EMITTED[name], "mode": "throw", "original": traces["throw"][0],
                              "candidate": traces["throw"][1], "runs": traces})
    return {
        "schema_version": "parity.promise-witness.v1", "status": "NOT_EQUIVALENT", "origin": origin,
        "scope": "Direct emitted APIs in a controlled host. No browser, scheduling or production reachability claim.",
        "semantic_model": report["semantic_model"], "assumptions": report["assumptions"],
        "trusted_computing_base": report["trusted_computing_base"] + [
            "Python, Node 26.13.1, reviewed source and output pins, Promise hosts and trace comparison"],
        "observable_equivalence": "Same ordered callback, own then, return, throw, postMessage and destroy events through the first setImmediate.",
        "hosts": {
            "worker": "serveWorkerRequests with id 7, request 41 and handle returning Promise.resolve(42) or Promise.reject(Error('reject')).",
            "translator": "retainTranslators then translateMessage('hello','en','es') returning hola. Instrument the cached create Promise only before release.",
        },
        "modes": {"ordinary": "Native Promise", "reject": "Native rejection",
                  "forward": "Own then logs and forwards to Promise.prototype.then",
                  "throw": "Own then logs and throws the sentinel Error('own then')"},
        "dependency": {"path": HELPER, "source_sha256": SOURCE[HELPER], "emitted_sha256": EMITTED[HELPER],
                       "scope": "Candidate helper supplied unchanged to both hosts. Only the candidate imports it."},
        "resource_budget": {"per_process_seconds": 60, "cpu_seconds": 40, "address_space_mib": 8192,
                            "node_heap_mib": 384, "max_processes": 14},
        "compiler": compiler, "node": NODE, "harness_sha256": digest(harness),
        "counterexamples": witnesses, "wall_s": monotonic() - start,
    }
