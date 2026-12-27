import json
import subprocess
import sys
from collections import Counter
from pathlib import Path


def inventory(report):
    rows = {}
    writes = Counter()
    for path, module in report["project"]["modules"].items():
        for index, check in enumerate(module["checks"]):
            state = check.get("state")
            if state is None:
                continue
            transitions = state["transitions"]
            status = check["status"]
            outputs = {state["invariant"], state.get("initial_empty")}
            pending = 0
            signatures = []
            for write in transitions:
                signatures.append([write.get(k) for k in ("span", "input_span", "operation", "setter_use")])
                writes[write["status"]] += 1
                pending += write["status"] == "UNSUPPORTED"
                if status == "MODEL_CHECKED":
                    if write["status"] != "PRESERVES" or write["output"] not in outputs:
                        raise ValueError(f"uncertified write in {path} at {write['span']}")
                    if "also_empty" in write and write["also_empty"] != state.get("initial_empty"):
                        raise ValueError(f"inconsistent empty kind in {path} at {write['span']}")
                    if any(edge["output"] not in outputs for edge in write.get("dispatch", [])):
                        raise ValueError(f"inconsistent dispatch in {path} at {write['span']}")
            identity = [module["sha256"], check["kind"], check["span"], signatures]
            rows[path, index] = (identity, status, pending, check["reason"])
    counts = report["coverage"]["transitions"]
    if not rows or sum(writes.values()) != counts["total"]:
        raise ValueError("missing state inventory or write count mismatch")
    for status, field in [("UNSUPPORTED", "unresolved"), ("VIOLATED", "violated"), ("PRESERVES", "preserves")]:
        if writes[status] != counts[field]:
            raise ValueError(f"incorrect {field} count")
    return rows


def summarize(report):
    rows = inventory(report)
    open_sites = [row for row in rows.values() if row[1] == "UNSUPPORTED"]
    print("State corpus", json.dumps({
        "model": report["semantic_model"],
        "package_snapshot": report["policy"].get("package_snapshot", False),
        "verdict": report["status"],
        "states": len(rows),
        "checked": sum(row[1] == "MODEL_CHECKED" for row in rows.values()),
        "unresolved": len(open_sites),
        "violated": sum(row[1] == "VIOLATED" for row in rows.values()),
        "open_writes": report["coverage"]["transitions"]["unresolved"],
        "one_open_write": Counter(row[3] for row in open_sites if row[2] == 1),
    }, sort_keys=True))
    return rows


def compare(before, after):
    for key in ("snapshot", "emitted_snapshot", "packages", "compiler", "assumptions", "policy"):
        if before.get(key) != after.get(key):
            raise ValueError(f"cannot compare different {key}")
    for key in ("package_files", "interfaces", "dependencies"):
        if before["project"].get(key) != after["project"].get(key):
            raise ValueError(f"different project {key}")
    previous = summarize(before)
    current = summarize(after)
    if previous.keys() != current.keys():
        raise ValueError("different state inventories")
    cohort = Counter()
    changes = Counter()
    for key, (identity, status, pending, _) in previous.items():
        other, result, _, _ = current[key]
        if other != identity:
            raise ValueError(f"changed state or write identity at {key}")
        if status == "UNSUPPORTED" and pending == 1:
            cohort[result] += 1
        if status != result:
            changes[f"{status} to {result}"] += 1
    print("Original one-write group", json.dumps(cohort, sort_keys=True))
    print("All state status changes", json.dumps(changes, sort_keys=True))


def check_web_states(cli, root, folder):
    options = [
        "--react-events", "--standard-globals", "--standard-collections", "--browser-globals",
        "--bundler-urls", "--node-builtins", "--closed-jsx", "--closed-collections",
        "--immutable-data", "--closed-calls", "--framework-startup", "--deferred-loaders",
        "--require-initialization",
    ]
    result = subprocess.run(
        [cli, "verify", "--root", "apps/web", "--application", "--packages", "packages", *options],
        cwd=root, capture_output=True, timeout=240,
    )
    path = folder / "web-state.json"
    path.write_bytes(result.stdout)
    report = json.loads(result.stdout)
    if result.returncode not in (0, 1, 2) or "project" not in report:
        raise ValueError(f"missing compiler report: {report.get('diagnostic', report.get('status'))}")
    if (result.returncode == 1) != (report["status"] == "VIOLATED"):
        raise ValueError("unexpected verification exit code")
    if any(key in report for key in ("input_guards", "state_guards", "parameter_analysis")):
        raise ValueError("unexpected input restrictions")
    summarize(report)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: python3 state_corpus.py BEFORE.json AFTER.json")
    compare(*(json.loads(Path(path).read_bytes()) for path in sys.argv[1:]))
