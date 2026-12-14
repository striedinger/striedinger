import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
from time import perf_counter

from pr_gate import WEB, gate, git, validators


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WEB_TREE = "3b77030365913ef4873f7479dc36d30af97c66ff"
BASELINE = "95e65eadc4b2ef846a60de412c5bcc1460d7dfd02db319dda382e9fc150b1185"
QUEUE = "app/[locale]/podcasts/now-playing-queue.tsx"
CONDITION = b"queue.length === 0"
CASES = {
    "safe": (b"0 === queue.length", "SOLVER_VERIFIED", 0),
    "regression": (b"queue.length === 1", "NOT_EQUIVALENT", 1),
    "opaque": (b"globalThis.confirm()", "UNSUPPORTED", 2),
}


def queue_witness(obligation):
    receiver = obligation["preserved_operation"]["receiver"]
    witness, = obligation["counterexamples"]
    if (receiver != {"binding": "queue", "invoke": False, "path": ["length"]}
            or witness["inputs"] != [{"kind": "number", "payload": "0000000000000000"}]
            or witness["original"] != {"kind": "boolean", "payload": True}
            or witness["candidate"] != {"kind": "boolean", "payload": False}
            or "Node" not in witness["replay"]):
        raise RuntimeError((receiver, witness))
    return witness


def check_emitted_conditions(cli, folder, validator):
    roots = [folder / "compiled-children" / name for name in ("before", "after")]
    template = (b"export function View({queue}){return <section><h3>Queue</h3>"
                b"{queue.length === 0 ? <i>Empty</i> : <ul/>}</section>}")
    for i, directory in enumerate(roots):
        directory.mkdir(parents=True)
        for name, (test, _, _) in CASES.items():
            (directory / f"{name}.tsx").write_bytes(template.replace(CONDITION, test) if i else template)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=90)
    report = json.loads(proc.stdout)
    validator.validate(report)
    coverage = report["coverage"]
    if (proc.returncode != 2 or report["status"] != "UNSUPPORTED"
            or [coverage[k] for k in ("changed", "solver_verified", "different", "unresolved")] != [3, 1, 1, 1]):
        raise RuntimeError(coverage)
    entries = {row["runtime_path"]: row["status"] for row in report["changes"]}
    if entries != {f"{name}.js": case[1] for name, case in CASES.items()}:
        raise RuntimeError(entries)
    for edit in report["selector_evidence"]["changes"]:
        if edit["paths"][0] == "regression.js":
            queue_witness(edit["obligations"][0])
            break
    else:
        raise RuntimeError("Missing emitted queue counterexample")
    print("Checked compiled JSX queue decisions and blocked the mixed patch")


def baseline(destination):
    export_tree(destination, WEB_TREE)


def export_tree(destination, tree_id):
    archive = destination.with_suffix(".tar")
    subprocess.run(["git", "--no-replace-objects", "archive", "--format=tar",
                    f"--output={archive}", tree_id], cwd=ROOT, check=True, timeout=60)
    with tarfile.open(archive, "r:") as tree:
        for entry in tree:
            if entry.isdir():
                continue
            path = Path(entry.name)
            if not entry.isfile() or path.is_absolute() or ".." in path.parts:
                raise RuntimeError(entry.name)
            target = destination / path
            target.parent.mkdir(exist_ok=True, parents=True)
            with tree.extractfile(entry) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)


def commit(repo, parent=None):
    tree = git(repo, "write-tree").strip()
    args = ["-p", parent] if parent else []
    env = os.environ.copy()
    for role in ("AUTHOR", "COMMITTER"):
        for key, value in [("NAME", "Fixture"), ("EMAIL", "test@example.invalid"), ("DATE", "2000-01-01T00:00:00Z")]:
            env[f"GIT_{role}_{key}"] = value
    return git(repo, "commit-tree", tree, *args, "-m", "Web control", env=env).decode().strip()


def compare(repo, base, candidate, mode, validator, case, output):
    _, status, code = CASES[case]
    cli = ROOT / "target/release/parity"
    start = perf_counter()
    if mode == "source":
        proc = subprocess.run([cli, "changes", "--against", base, "--candidate", candidate,
                               "--root", WEB], cwd=repo, capture_output=True, timeout=300)
        raw, actual = proc.stdout, proc.returncode
    else:
        folder = (output or repo) / case
        summary = gate(cli, repo, base, candidate, folder)
        if summary["status"] != status:
            raise RuntimeError(summary)
        raw, actual = (folder / "runtime.json").read_bytes(), summary["exit"]
    elapsed = perf_counter() - start
    if output:
        (output / f"{mode}-{case}.json").write_bytes(raw)
    report = json.loads(raw)
    validator.validate(report)
    if (actual != code or report["status"] != status
            or report["origin"] != {"kind": "git", "root": WEB, "commit": base, "candidate": candidate}):
        raise RuntimeError((case, mode, actual, report["status"]))
    coverage = report["coverage"]
    expected = {"files": 2676, "changed": 1, "unchanged": 2675, "unresolved": int(code == 2),
                "different": int(code == 1), "verified" if mode == "source" else "solver_verified": int(code == 0)}
    if any(coverage[k] != n for k, n in expected.items()):
        raise RuntimeError(coverage)
    edit, = report["changes"]
    if edit["paths"] != [QUEUE, QUEUE] or edit["status"] != status or report["snapshot_sha256"][0] != BASELINE:
        raise RuntimeError("Unexpected queue snapshots or verdict")
    evidence = report
    if mode == "compiled":
        if edit["emitted_sha256"][0] == edit["emitted_sha256"][1] or edit["method"] != "selector":
            raise RuntimeError("Expected distinct emitted modules and selector evidence")
        evidence = report["selector_evidence"]
    row, = evidence["changes"]
    if row["status"] != status:
        raise RuntimeError(row)
    result = {"case": case, "mode": mode, "status": status, "exit": code, "wall_s": elapsed,
              "cli_ms": report["duration_ms"], "snapshot": report["snapshot_sha256"][1],
              "report_sha256": hashlib.sha256(raw).hexdigest()}
    if mode == "compiled":
        routes = report["routes"]
        paths = [edit["runtime_path"]]
        affected = [entry for entry in routes["by_entry"] if entry["changed"]]
        if (routes["unattributed"] or len(routes["by_entry"]) != 30 or len(affected) != 7
                or any(not entry["path"].startswith("app/[locale]/podcasts/")
                       or entry["changed"] != paths or entry["present"] != [True, True]
                       or entry["different"] != (paths if code == 1 else [])
                       or entry["unresolved"] != (paths if code == 2 else [])
                       for entry in affected)):
            raise RuntimeError("Unexpected podcast entry attribution")
        result["entries"] = [entry["path"] for entry in affected]
    if code != 2:
        obligation, = row["obligations"]
        if obligation["kind"] != "jsx_effect_condition" or obligation["status"] != status:
            raise RuntimeError(obligation)
        result["query"] = obligation["query_sha256"]
        if code == 1:
            result["witness"] = queue_witness(obligation)
    return result


def run(folder, output):
    schemas = validators()
    modes = {"source": schemas["changes"], "compiled": schemas["runtime"]}
    git(folder, "init", "-q")
    tree = folder / WEB
    tree.parent.mkdir(parents=True)
    baseline(tree)
    git(folder, "add", "-f", "--", WEB)
    base = commit(folder)
    if git(folder, "rev-parse", base + ":" + WEB).decode().strip() != WEB_TREE:
        raise RuntimeError("Unexpected control tree")
    original = (tree / QUEUE).read_bytes()
    if original.count(CONDITION) != 1:
        raise RuntimeError("Missing or ambiguous queue test")
    checks = []
    for name, (replacement, _, _) in CASES.items():
        (tree / QUEUE).write_bytes(original.replace(CONDITION, replacement))
        git(folder, "add", "--", WEB + "/" + QUEUE)
        candidate = commit(folder, base)
        (tree / QUEUE).write_bytes(original)
        pair = [compare(folder, base, candidate, mode, v, name, output) for mode, v in modes.items()]
        if any(pair[0].get(k) != pair[1].get(k) for k in ("snapshot", "query", "witness")):
            raise RuntimeError("Source and compiled evidence disagree")
        checks.extend(pair)
    return {"web_tree": WEB_TREE, "baseline": BASELINE, "files": 2676, "passed": len(checks),
            "scope": "Controlled single-condition edits. No UI reachability or application equivalence claim.",
            "checks": checks}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Exercise the pinned whole-web JSX gate with six expected outcomes.")
    parser.add_argument("--output", type=Path, help="Create a new directory for reports")
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True)
    with tempfile.TemporaryDirectory() as temp:
        summary = json.dumps(run(Path(temp), args.output), indent=2)
    if args.output:
        (args.output / "summary.json").write_text(summary + "\n")
    print(summary)
