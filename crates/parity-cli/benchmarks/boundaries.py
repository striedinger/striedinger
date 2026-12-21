import collections
import json
import platform
import statistics
import subprocess
import sys
import time
from pathlib import Path

root = Path(__file__).resolve().parents[3]
binary = root / "target/release/parity"
out = Path(sys.argv[1])
out.mkdir()
runs = int(sys.argv[2]) if len(sys.argv) > 2 else 3
if runs <= 0:
    raise ValueError("positive sample count required")
snapshot = None
summary = {"host": platform.platform(), "runs": runs, "cases": {}}


def sample(name, options):
    global snapshot
    samples = []
    previous = None
    for _ in range(runs):
        start = time.perf_counter_ns()
        result = subprocess.run([binary, "verify", "--root", "apps/web", *options],
                                cwd=root, capture_output=True, timeout=180)
        samples.append(round((time.perf_counter_ns() - start) / 1e6, 2))
        report = json.loads(result.stdout)
        if result.returncode not in (0, 1, 2) or "coverage" not in report:
            raise RuntimeError((name, report.get("diagnostic")))
        if snapshot is None:
            snapshot = report["snapshot"]
        if snapshot != report["snapshot"]:
            raise RuntimeError("worktree changed during measurement")
        evidence = [report.get(field) for field in ("status", "packages", "emitted_snapshot", "project", "coverage")]
        if previous is not None and evidence != previous:
            raise RuntimeError(f"unstable evidence in {name}")
        previous = evidence
    (out / f"{name}.json").write_bytes(result.stdout)
    record = {"samples_ms": samples, "median_ms": statistics.median(samples),
              "status": report["status"], "coverage": report["coverage"]}
    if "project" in report:
        checks = [check for module in report["project"]["modules"].values()
                  if not module["source"].startswith("__packages__/") for check in module["checks"]]
        record["app_only"] = dict(collections.Counter(check["status"] for check in checks))
        record["app_jsx"] = dict(collections.Counter(check["status"] for check in checks if check["kind"].startswith("jsx_")))
        record["app_blockers"] = dict(collections.Counter(check["reason"] for check in checks if check["status"] == "UNSUPPORTED"))
    summary["cases"][name] = record
    print(name, record["status"], record["median_ms"], record["coverage"])


sample("source", [])
sample("compiler", ["--compiler"])
sample("boundaries", ["--boundaries"])
sample("workspace", ["--boundaries", "--packages", "packages"])
sample("application", ["--application", "--packages", "packages"])
sample("react_events", ["--application", "--packages", "packages", "--react-events"])
linked = ["--application", "--packages", "packages", "--react-events", "--standard-globals"]
sample("standard_globals", linked)
collections_policy = [*linked, "--standard-collections"]
sample("standard_collections", collections_policy)
browser = [*collections_policy, "--browser-globals"]
sample("browser_globals", browser)
sample("closed_jsx", [*browser, "--closed-jsx", "--require-initialization"])
closed = [*browser, "--closed-jsx", "--closed-collections"]
sample("closed_collections", [*closed, "--require-initialization"])
host = [*closed, "--framework-startup"]
sample("framework", [*host, "--require-initialization"])
sample("deferred", [*host, "--deferred-loaders", "--require-initialization"])
if len(sys.argv) > 3:
    dependencies = [word for path in sys.argv[3:] for word in ("--dependency", path)]
    sample("dependencies", [*host[:3], *dependencies, *host[3:], "--require-initialization"])
summary["snapshot"] = snapshot
(out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
