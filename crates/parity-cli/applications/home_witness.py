import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from time import monotonic

from csp_witness import NODE
from home_evidence import ERROR, SAVE, SELECT, changed_modules
from home_gate import CANDIDATE, HERE, ORIGINAL, ROOT, SNAPSHOTS, adapters, digest, stage


REACT = "19.3.1"
TARGETS = (ERROR, SELECT)
EN = ["view", "en", "locale=en"]
ES = ["view", "es", "locale=es"]
PUSH = ["push", "/es?from=test#intro"]
EXPECTED = {
    ERROR: [[["console", True], ["retry"]], [["window", True], ["retry"]]],
    SELECT: [[EN, PUSH, ES, ES, ["writes"]], [EN, EN, PUSH, ES, ["writes", "es"]]],
}


def observe(root, context, name):
    command = ["/usr/bin/prlimit", "--cpu=10", "--as=8589934592", "--nofile=128", "--",
               shutil.which("node"), "--max-old-space-size=192", "--permission",
               "--allow-fs-read=" + str(root), "--allow-fs-read=" + str(ROOT / "node_modules"),
               "probe.mjs", str(context), name.removesuffix(".js")]
    proc = subprocess.run(command, cwd=root, env={"NODE_ENV": "production", "TZ": "UTC"},
                          capture_output=True, check=True, timeout=15)
    if proc.stderr:
        raise ValueError("Unexpected component replay output")
    return json.loads(proc.stdout)


def check_runs(name, runs):
    expected = [{"node": NODE, "version": REACT, "events": events} for events in EXPECTED[name]]
    if json.dumps(runs, sort_keys=True) != json.dumps([expected, expected], sort_keys=True):
        raise ValueError("Unconfirmed or context-dependent component observations")


def probe(root, name, hashes):
    relative = name.removesuffix(".js")
    paths = [root / str(side) / relative for side in range(2)]
    inputs = [path.read_bytes() for path in paths]
    if [digest(raw) for raw in inputs] != hashes or hashes[0] == hashes[1]:
        raise ValueError("Stale component pair")
    runs = []
    for context, path in enumerate(paths):
        pair = []
        try:
            for raw in inputs:
                path.write_bytes(raw)
                pair.append(observe(root, context, name))
        finally:
            path.write_bytes(inputs[context])
        runs.append(pair)
    check_runs(name, runs)
    return runs


def confirm_home(report):
    if (report["origin"] != {"kind": "git", "root": "apps/web", "commit": ORIGINAL, "candidate": CANDIDATE}
            or report["snapshot_sha256"] != SNAPSHOTS or report["semantic_model"] != "isolated-esm-runtime-v3"
            or any(k.startswith("assume_") for k in report)):
        raise ValueError("Expected the reviewed default homepage comparison")
    start = monotonic()
    harness = (HERE / "home-witness.mjs.fixture").read_bytes()
    witnesses = []
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        adapters(root)
        (root / "probe.mjs").write_bytes(harness)
        files = [stage(report, i, revision, root / str(i)) for i, revision in enumerate((ORIGINAL, CANDIDATE))]
        changes = changed_modules(report, files)
        if SAVE in files[0] or SAVE not in files[1]:
            raise ValueError("Unexpected locale action")
        action = SAVE.removesuffix(".js")
        (root / "0" / action).write_bytes((root / "1" / action).read_bytes())
        for name in TARGETS:
            row = changes[name]
            if (row["status"], row["method"]) not in {
                    ("UNSUPPORTED", "selector"), ("NOT_EQUIVALENT", "loading_replay")}:
                raise ValueError("Expected paired component with a pending or corroborated observation")
            runs = probe(root, name, row["emitted_sha256"])
            witnesses.append({"path": name, "source_sha256": row["source_sha256"], "emitted_sha256": row["emitted_sha256"],
                              "runs": runs, "original": runs[0][0]["events"], "candidate": runs[0][1]["events"]})
    return {
        "schema_version": "parity.home-witness.v1", "status": "NOT_EQUIVALENT", "origin": report["origin"],
        "scope": "Direct production React mounts with jsdom and controlled framework adapters. No App Router, browser or visitor reachability claim.",
        "semantic_model": report["semantic_model"], "assumptions": report["assumptions"],
        "trusted_computing_base": report["trusted_computing_base"] + [
            "Python, Node, React DOM, jsdom, pinned Git and TypeScript outputs, framework adapters and component harness"],
        "observable_equivalence": "Same ordered error channel and identity, retry callback, document language and cookie, router pushes and Cookie Store writes.",
        "inputs": {
            ERROR: "Mount with Error('demo') and digest demo, then click Try again.",
            SELECT: "Mount in English at /?from=test#intro with locale=en. Choose null, invalid, then es. Observe synchronously, release the pending Cookie Store write and observe after setImmediate.",
        },
        "contexts": "Rows hold fixed local dependencies from each checkout. Columns vary only the component. Both supply the same candidate save-locale, unused on the Cookie Store path.",
        "emitted": files, "compiler": report["compiler"], "node": NODE, "react": REACT, "harness_sha256": digest(harness),
        "adapter_source_sha256": digest((HERE / "home_gate.py").read_bytes()),
        "resource_budget": {"per_process_seconds": 15, "cpu_seconds": 10, "address_space_mib": 8192,
                            "node_heap_mib": 192, "node_processes": 8},
        "counterexamples": witnesses, "wall_s": monotonic() - start,
    }
