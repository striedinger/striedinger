import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from time import monotonic

from jsonschema import ValidationError

from csp_route import compile_route, execute, group_schedule, grouped_witness, scan, validate_traces
from csp_runtime import ROUTE, compile_pinned
from csp_traces import plan
from home_evidence import REMAINING, SAVE, SCRIPT
from home_gate import CANDIDATE, ENTRY, HERE, ORIGINAL, ROOT, SNAPSHOTS, digest
from home_verdict import store, validators
from repair_search import search
from web_gate import baseline, export_tree


SCHEMA = "parity.route-repair.v1"
TRIAL = "3c9eae59fffdb197f9c9241fc2362a8c9b561f83f3bb2695534492842fb4369f"
ORIGINAL_TREE = "fca8783e115a1a03c7fd5817be5856a6864106d2"
REPLAY_PINS = ("563d6d738a539d35f4016a5f331dbafe9d5ce3ac0833bfa4c0b7e3f1c80a520c",
               "a9a1a9f546684bcfd529b71868dd1d48d6ba6507e42c7e95d98f0c44c379f576")


def compare(cli, roots, validator, output, routes=False):
    flags = ["--routes"] if routes else []
    proc = subprocess.run([cli, "emission", "--runtime", *flags, *roots], cwd=ROOT,
                          capture_output=True, timeout=300)
    report = json.loads(proc.stdout)
    validator.validate(report)
    if (proc.returncode != {"PROVEN_EQUIVALENT": 0, "UNSUPPORTED": 2}[report["status"]]
            or report["semantic_model"] != "isolated-esm-runtime-v3"):
        raise ValueError("Unexpected verification profile or exit")
    output.write_bytes(proc.stdout)
    return report


def entries(report):
    result = {}
    for path in (ENTRY, ROUTE):
        entry, = (r for r in report["routes"]["by_entry"] if r["path"] == path)
        result[path] = entry
    return result


def prepare(report, roots):
    routes = entries(report)
    if (set(routes[ENTRY]["unresolved"]) != REMAINING.keys() - {SCRIPT}
            or routes[ENTRY]["different"] != [SCRIPT] or routes[ROUTE]["different"]):
        raise ValueError("Unexpected home inventory")
    targets = {path for r in routes.values() for path in r["unresolved"] + r["different"]}
    pairs = {}
    omitted = []
    for row in report["changes"]:
        name = row["runtime_path"]
        if name not in targets:
            continue
        a, b = row["paths"]
        status = "NOT_EQUIVALENT" if name == SCRIPT else "UNSUPPORTED"
        if (row["status"] != status or not b or Path(b).is_absolute() or ".." in Path(b).parts
                or str(Path(b).with_suffix(".js")) != name):
            raise ValueError("Invalid repair target")
        source = roots[1] / b
        if digest(source.read_bytes()) != row["source_sha256"][1]:
            raise ValueError("Stale edited source")
        if name == SAVE and a is None and not (roots[0] / b).exists():
            omitted.append(b)
        elif a == b and digest((roots[0] / a).read_bytes()) == row["source_sha256"][0]:
            pairs[b] = [(root / b).read_bytes().decode() for root in roots]
        else:
            raise ValueError("Unsupported source mapping")
    if omitted != ["components/save-locale.ts"] or len(pairs) != len(targets) - 1:
        raise ValueError("Unexpected rollback scope")
    return pairs, omitted


def verify(old, new, winners):
    if (new["snapshot_sha256"] != [SNAPSHOTS[0], TRIAL]
            or any(old[k] != new[k] for k in ("compiler", "assumptions", "parity", "status"))):
        raise ValueError("Mismatched snapshots, compiler or assumptions")
    previous = {r["runtime_path"]: r for r in old["changes"]}
    current = {r["runtime_path"]: r for r in new["changes"]}
    if (len(previous) != len(old["changes"]) or len(current) != len(new["changes"])
            or previous.keys() - {SAVE} != current.keys()):
        raise ValueError("Unexpected changes outside of search")
    for path, row in current.items():
        before = previous[path]
        source = before["paths"][0]
        if source in winners:
            _, info = winners[source]
            if (row["source_sha256"] != info["source_sha256"] or row["paths"] != before["paths"]
                    or row["emitted_sha256"] != info["emitted_sha256"] or row["method"] != info["method"]
                    or row["status"] != "PROVEN_EQUIVALENT"):
                raise ValueError("Local candidate failed full verification " + path)
        elif row != before:
            raise ValueError("Unrelated evidence changed " + path)
    result = {}
    prior = entries(old)
    for name, row in entries(new).items():
        original = prior[name]
        expected = sorted(set(original["changed"]) - {SAVE})
        if (row["changed"] != expected or row["present"] != [True, True] or row["unresolved"]
                or row["different"] or original["present"] != [True, True]):
            raise ValueError("Unexpected route changes")
        modules = old["routes"]["trees"][0]["entries"][name]["modules"]
        for tree in new["routes"]["trees"]:
            if tree["entries"][name]["modules"] != modules:
                raise ValueError("Changed local module closure")
        if any(current[p]["status"] != "PROVEN_EQUIVALENT" for p in expected):
            raise ValueError("Incomplete entry checks")
        result[name] = {"before": original, "trial": row, "methods": {p: current[p]["method"] for p in expected}}
    return result


def replay(output, report, trial):
    harness = (HERE / "csp.mjs.fixture").read_bytes()
    names = entries(report)[ROUTE]["changed"]
    schedule = plan()
    grouped = group_schedule(schedule)
    store(output / "requests.json", schedule)
    store(output / "grouped.json", grouped)
    traces, groups = [], []
    for index, label in enumerate(("original", "candidate", "trial")):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            if index == 2:
                sources = {name: (trial / Path(name).with_suffix(".ts")).read_bytes() for name in names}
                modules = compile_pinned(root, report["compiler"], sources, REPLAY_PINS)
            else:
                modules = compile_route(root, report["compiler"], names, index)
            traces.append(execute(root / "replay", modules, schedule, harness))
            groups.append(execute(root / "grouped", modules, grouped, harness))
            store(output / (label + ".json"), {"traces": traces[-1], "grouped": groups[-1]})
    if traces[0] != traces[2] or groups[0] != groups[2] or traces[0]["node"] != "v26.13.1":
        raise ValueError("Unexpected Node observations")
    return {"status": "TESTED_ONLY", "node": traces[0]["node"], "harness_sha256": digest(harness),
            "scope": "Sequential CSP POST module, fresh instances, local rate limiter, fixed clock, no Next transport.",
            "requests_per_side": sum(map(len, schedule["sequences"])) + 1,
            "historical_subscriber": validate_traces(schedule, traces[:2]),
            "historical_group": grouped_witness(groups[:2], traces[:2])}


def run(output):
    start = monotonic()
    old, _ = scan(output, False)
    scanned = monotonic()
    validator = validators()["runtime"]
    cli = ROOT / "target/release/parity"
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        roots = root / "original", root / "trial"
        export_tree(roots[0], ORIGINAL_TREE)
        baseline(roots[1])
        pairs, omitted = prepare(old, roots)
        winners, stats = search(pairs, root / "search", lambda paths: compare(
            cli, paths, validator, output / "search.json"))
        for path, (text, _) in winners.items():
            (roots[1] / path).write_bytes(text.encode())
        for path in omitted:
            (roots[1] / path).unlink()
        searched = monotonic()
        new = compare(cli, roots, validator, output / "repair-runtime.json", routes=True)
        changes = verify(old, new, winners)
        store(output / "sources.json", {p: text for p, (text, _) in winners.items()})
        verified = monotonic()
        observations = replay(output, new, roots[1])
    return {"schema_version": SCHEMA, "status": old["status"], "trial_status": new["status"],
            "scope": "Partial rollback experiment on two local dependency inventories under default emission assumptions.",
            "limitations": ["No production or whole-route guarantee. Restored changes do not verify the historical diff.",
                            "Restores lint-sensitive operations. No approval to apply, merge or deploy the proposed tree."],
            "commits": [ORIGINAL, CANDIDATE], "assumptions": old["assumptions"],
            "trusted_computing_base": new["trusted_computing_base"] + ["Git, Python, Node and CSP replay harness"],
            "snapshot_sha256": [*SNAPSHOTS, new["snapshot_sha256"][1]],
            "coverage": [old["coverage"], new["coverage"]], "routes": changes,
            "search": stats, "selected": {p: info for p, (_, info) in winners.items()}, "omitted": omitted,
            "replay": observations, "seconds": {"historical": scanned - start, "search_and_stage": searched - scanned,
                "full_recheck": verified - searched, "compile_and_replay": monotonic() - verified},
            "files_sha256": {p.name: digest(p.read_bytes()) for p in sorted(output.glob("*.json"))}}


def main():
    parser = argparse.ArgumentParser(description="Search and recheck a temporary partial rollback on two pinned routes")
    parser.add_argument("--output", required=True, type=Path)
    output = parser.parse_args().output.resolve()
    try:
        if output.is_relative_to(ROOT / "apps/web"):
            raise ValueError("Choose a fresh directory outside apps/web")
        output.mkdir(parents=True)
        result = run(output)
        store(output / "verdict.json", result)
        print(json.dumps(result, indent=2))
    except (ValueError, RuntimeError, KeyError, TypeError, IndexError, OSError, ValidationError,
            subprocess.SubprocessError) as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": str(error)[:1000]}))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
