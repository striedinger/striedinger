import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from time import monotonic

from batch_types import CHECKER, install, select
from browser_build import NEXT, compile_web, dependencies, environment, manifest, stage
from home_gate import CANDIDATE, ORIGINAL, ROOT, SNAPSHOTS, digest, git
from home_verdict import store, validators
from web_gate import WEB_TREE, export_tree


CLI = ROOT / "target/release/parity"
REFERENCE = "fca8783e115a1a03c7fd5817be5856a6864106d2"
SUCCESS = {"PROVEN_EQUIVALENT", "SOLVER_VERIFIED"}


def inventory(root):
    result = {}
    for item in root.rglob("*"):
        if item.is_symlink():
            raise ValueError("Unexpected symlink in source snapshot")
        if item.is_file():
            result[item.relative_to(root).as_posix()] = digest(item.read_bytes())
    return result


def verify_sources(web, expected):
    for name, sha in expected.items():
        path = web / name
        if path.resolve() != path or digest(path.read_bytes()) != sha:
            raise ValueError("Project input changed: " + name)


def compare(left, right, output, validator):
    proc = subprocess.run([CLI, "emission", "--runtime", "--routes", left, right],
                          cwd=ROOT, capture_output=True, timeout=300)
    output.write_bytes(proc.stdout)
    report = json.loads(proc.stdout)
    validator.validate(report)
    if (proc.returncode != (0 if report["status"] in SUCCESS else 2)
            or report["semantic_model"] != "isolated-esm-runtime-v3"
            or any(name.startswith("assume_") for name in report)):
        raise ValueError("Unexpected CLI result or assumptions")
    return report


def index(report, before, after):
    rows = {}
    changed = {key for key in before.keys() | after.keys() if before.get(key) != after.get(key)}
    for row in report["changes"]:
        left, right = row["paths"]
        key = left or right
        if (key not in changed or key in rows
                or left != (key if key in before else None) or right != (key if key in after else None)
                or row["source_sha256"] != [before.get(key), after.get(key)]):
            raise ValueError("Stale, duplicated or unpaired source evidence")
        rows[key] = row
    if (changed != rows.keys() or len(changed) != report["coverage"]["changed"]
            or len(before.keys() | after.keys()) != report["coverage"]["files"]):
        raise ValueError("Incomplete change inventory")
    return rows


def verify(history, report, original, selected, before, proposed):
    if (not selected or report["status"] not in SUCCESS or report["coverage"]["unresolved"]
            or report["coverage"]["different"] or report["snapshot_sha256"][0] != SNAPSHOTS[0]
            or any(history[key] != report[key] for key in ("compiler", "parity", "semantic_model",
                                                            "assumptions", "observable_equivalence"))
            or any(entry["unresolved"] or entry["different"] for entry in report["routes"]["by_entry"])):
        raise ValueError("Unresolved changes or altered verification scope")
    rows = index(report, before, proposed)
    if rows.keys() != selected:
        raise ValueError("Rechecked a different selection")
    for path, row in rows.items():
        if row["status"] not in SUCCESS or any(row[key] != original[path][key] for key in
                ("status", "method", "runtime_path", "emitted_sha256", "source_sha256")):
            raise ValueError("Changed evidence for " + path)


def patch(selected):
    if not selected:
        raise ValueError("Refusing an empty patch")
    return git("--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--no-renames",
               "--src-prefix=a/", "--dst-prefix=b/", "--binary", "--full-index", ORIGINAL, CANDIDATE,
               "--", *("apps/web/" + path for path in sorted(selected)))


def apply(reference, destination, raw, expected):
    shutil.copytree(reference, destination)
    subprocess.run(["git", "apply", "--no-index", "--whitespace=nowarn", "-p3", "-"], cwd=destination,
                   input=raw, check=True, capture_output=True, timeout=60)
    if inventory(destination) != expected:
        raise ValueError("Applied patch did not reproduce the selection")


def typegen(web, home, log):
    env = environment(str(home))
    with log.open("x") as stream:
        subprocess.run([*NEXT, "typegen"], cwd=web, env=env, stdout=stream, stderr=subprocess.STDOUT,
                       timeout=90, check=True)
    return env


def build(proposal, selected, expected, listing, output):
    start = monotonic()
    with tempfile.TemporaryDirectory(dir=ROOT / "target") as tmp, tempfile.TemporaryDirectory() as home:
        root = Path(tmp) / "build"
        if stage(root, ORIGINAL) != listing:
            raise ValueError("Changed build project")
        web = root / "apps/web"
        install(web, proposal, selected)
        verify_sources(web, expected)
        env = typegen(web, home, output / "build-typegen.log")
        with (output / "typecheck.log").open("x") as stream:
            subprocess.run([CHECKER, "--noEmit", "--incremental", "false"],
                           cwd=web, env=env, stdout=stream, stderr=subprocess.STDOUT, timeout=120, check=True)
        compile_web(web, output / "production.log", home)
        verify_sources(web, expected)
        return {"seconds": monotonic() - start, **manifest(web)}


def run(output):
    start = monotonic()
    output.mkdir(parents=True)
    versions = dependencies()
    versions["tsrs"] = subprocess.check_output([CHECKER, "--version"], text=True, timeout=10).strip()
    versions["cli_sha256"] = digest(CLI.read_bytes())
    validator = validators()["runtime"]
    if [git("rev-parse", rev + ":apps/web").decode().strip() for rev in (ORIGINAL, CANDIDATE)] != [REFERENCE, WEB_TREE]:
        raise ValueError("Unexpected Git trees")
    with tempfile.TemporaryDirectory() as tmp:
        left, right, proposal = [Path(tmp) / key for key in ("reference", "candidate", "proposal")]
        export_tree(left, REFERENCE)
        export_tree(right, WEB_TREE)
        before, after = inventory(left), inventory(right)
        history = compare(left, right, output / "history.json", validator)
        if history["snapshot_sha256"] != SNAPSHOTS or history["status"] != "UNSUPPORTED":
            raise ValueError("Expected the reviewed historical comparison")
        original = index(history, before, after)
        eligible = {name for name, row in original.items()
                    if row["status"] in SUCCESS and name in before and name in after}
        with tempfile.TemporaryDirectory(dir=ROOT / "target") as project, tempfile.TemporaryDirectory() as home:
            root = Path(project) / "search"
            listing = stage(root, ORIGINAL)
            web = root / "apps/web"
            verify_sources(web, before)
            env = typegen(web, home, output / "search-typegen.log")
            selected, deferred, runs = select(web, left, right, eligible, env, output)
            expected = {key: after[key] if key in selected else sha for key, sha in before.items()}
            verify_sources(web, expected)
        store(output / "search.json", runs)
        raw = patch(selected)
        apply(left, proposal, raw, expected)
        report = compare(left, proposal, output / "batch.json", validator)
        verify(history, report, original, selected, before, expected)
        production = build(proposal, selected, expected, listing, output)
    if versions["cli_sha256"] != digest(CLI.read_bytes()):
        raise ValueError("CLI changed during verification")
    if eligible != selected | deferred.keys() or selected & deferred.keys():
        raise ValueError("Incomplete type deferral accounting")
    blocked = sorted(original.keys() - eligible)
    (output / "batch.patch").write_bytes(raw)
    verdict = {
        "schema_version": "parity.web-batch.v1", "status": report["status"],
        "scope": "Reapplied patch on the historical web tree under the recorded runtime model. Production compilation and typecheck passed. No browser or full candidate guarantee.",
        "baseline": ORIGINAL, "candidate": CANDIDATE, "source_listing_sha256": listing,
        "historical": {"status": history["status"], "coverage": history["coverage"],
                       "snapshots": SNAPSHOTS, "duration_ms": history["duration_ms"]},
        "coverage": report["coverage"], "snapshots": report["snapshot_sha256"],
        "assumptions": report["assumptions"], "semantic_model": report["semantic_model"],
        "selected": sorted(selected), "type_deferred": deferred, "blocked": blocked,
        "search_checks": len(runs), "verification_ms": report["duration_ms"], "production": production,
        "versions": versions, "duration_s": monotonic() - start,
        "files_sha256": {p.name: digest(p.read_bytes()) for p in sorted(output.iterdir())}}
    store(output / "verdict.json", verdict)
    summary = {k: verdict[k] for k in ("status", "scope", "historical", "coverage", "duration_s")}
    summary.update(blocked=len(blocked), type_deferred=len(deferred), patch_sha256=digest(raw))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Construct and build a checked subset of the pinned historical web changes.")
    parser.add_argument("--output", type=Path, required=True)
    try:
        run(parser.parse_args().output.resolve())
    except Exception as error:
        print(json.dumps({"status": "INCONCLUSIVE", "diagnostic": str(error)[:512]}))
        raise SystemExit(2)
