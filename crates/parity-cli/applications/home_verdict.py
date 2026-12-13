import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from time import monotonic

from jsonschema import Draft202012Validator, ValidationError
from referencing import Registry, Resource

from home_boundary import boundary
from home_evidence import (ERROR, PICKER, REMAINING, SAVE, SCRIPT, SELECT, changed_modules,
                           check_action, check_boundary, compare_locales, link_proof, locale_witness)
from home_gate import CANDIDATE, ENTRY, HERE, ORIGINAL, ROOT, SNAPSHOTS, digest, replay

SCHEMA = "parity.home-verdict.v1"


def validators():
    schemas = {name: json.loads((HERE.parent / (name + ".schema.json")).read_bytes())
               for name in ("changes", "emission", "runtime", "script-proof", "loader-proof", "stderr-proof", "home-verdict")}
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas.values())
    return {name: Draft202012Validator(s, registry=registry) for name, s in schemas.items()}


def store(path, data):
    with path.open("x") as stream:
        json.dump(data, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def production(folder):
    proc = subprocess.run([sys.executable, "-B", HERE / "browser_home.py", "--locales", "--output", folder],
                          cwd=ROOT, stdout=subprocess.PIPE, timeout=2600)
    if proc.returncode != 1 or json.loads(proc.stdout)["status"] != "NOT_EQUIVALENT":
        raise RuntimeError("Expected fresh production replay. " + proc.stdout.decode(errors="replace")[:500])
    return json.loads((folder / "browser.json").read_bytes())


def prove(folder, name):
    proc = subprocess.run([ROOT / "target/release/parity", "prove-" + name + "s", "--emit-lean",
                           folder / (name + ".lean"), "--against", ORIGINAL, "--root", "apps/web"],
                          cwd=ROOT, stdout=subprocess.PIPE, timeout=300)
    (folder / (name + ".json")).write_bytes(proc.stdout)
    result = json.loads(proc.stdout)
    if proc.returncode:
        raise RuntimeError(result.get("diagnostic", "Proof failed for " + name))
    return result


def decision(folder, browser, runtime, node, mounted, proofs):
    validators_by_name = validators()
    validators_by_name["runtime"].validate(runtime)
    changes = changed_modules(runtime, node["emitted"])
    row, = [r for r in runtime["routes"]["by_entry"] if r["path"] == ENTRY]
    if (browser["runtime"]["runtime_sha256"] != digest((folder / "production/runtime.json").read_bytes())
            or browser["runtime"]["entry"] != row or browser["runtime"]["coverage"] != runtime["coverage"]
            or any(b["chromium"] != mounted["chromium"] for b in browser["builds"])):
        raise ValueError("Production and replay evidence do not match")
    observations = node["observations"]
    evidence = {SELECT: locale_witness(browser), ERROR: check_boundary(mounted),
                SAVE: check_action(observations["action"])}
    for path, name in ((SCRIPT, "script"), (PICKER, "loader")):
        validators_by_name[name + "-proof"].validate(proofs[name])
        evidence[path] = link_proof(runtime, changes, name, proofs[name], (folder / (name + ".lean")).read_bytes())
    locales = compare_locales(browser["builds"], observations["rendering"])
    modules = []
    for path, change in sorted(changes.items()):
        item = {key: change[key] for key in ("runtime_path", "status", "method", "source_sha256", "emitted_sha256")}
        if path in REMAINING:
            item.update(observation=evidence[path], residual=REMAINING[path])
        modules.append(item)
    files = ["production/browser.json", "production/runtime.json", "boundary.json", "node.json",
             "script.json", "script.lean", "loader.json", "loader.lean"]
    return {"schema_version": SCHEMA, "status": evidence[SELECT]["status"],
            "scope": "Observed homepage interactions in the two pinned production builds.",
            "commits": [ORIGINAL, CANDIDATE], "snapshot_sha256": SNAPSHOTS,
            "entry": ENTRY, "application_status": runtime["status"], "application_coverage": runtime["coverage"],
            "runtime_assumptions": runtime["assumptions"], "unresolved": row["unresolved"],
            "modules": modules, "locales": locales,
            "trusted_computing_base": [
                "Trusted historical checkout, pnpm installation, Git, SHA-256 and the pinned Parity executable.",
                "TypeScript, Oxc, runtime and proof correspondence assumptions in the linked reports and Lean kernel.",
                "Next production builds, React, Chromium, Playwright and the test environment for observations.",
                "Bundler, Node, jsdom and controlled framework adapters for isolated tests only."
            ],
            "limitations": [
                "One distinguishing production trace suffices to reject equivalence in the observed scenario.",
                "The mounted boundary and server cookie tests use controlled adapters. Route reachability remains open.",
                "Proofs apply only to their stated projections. No tested or partial outcome clears a module."
            ],
            "files_sha256": {name: digest((folder / name).read_bytes()) for name in files}}


def run(folder):
    start = monotonic()
    browser = production(folder / "production")
    runtime = json.loads((folder / "production/runtime.json").read_bytes())
    proofs = {name: prove(folder, name) for name in ("script", "loader")}
    with tempfile.TemporaryDirectory() as tmp:
        node = replay(runtime, Path(tmp))
        store(folder / "node.json", node)
        mounted = boundary(Path(tmp))
        store(folder / "boundary.json", mounted)
    result = decision(folder, browser, runtime, node, mounted, proofs)
    result["duration_ms"] = (monotonic() - start) * 1000
    return result


def main():
    parser = argparse.ArgumentParser(description="Run the two reviewed homepage builds, Lean checks and effect replays")
    parser.add_argument("--output", required=True, type=Path, help="Fresh evidence directory outside apps/web")
    folder = parser.parse_args().output.resolve()
    try:
        if folder.is_relative_to(ROOT / "apps/web"):
            raise ValueError("Output must be outside apps/web")
        folder.mkdir(parents=True)
        from playwright.sync_api import Error
        try:
            result = run(folder)
        except Error as error:
            raise RuntimeError("Chromium replay failed. " + str(error)) from error
        validators()["home-verdict"].validate(result)
        store(folder / "verdict.json", result)
    except (ImportError, OSError, ValueError, KeyError, IndexError, TypeError, RuntimeError,
            ValidationError, subprocess.SubprocessError) as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE",
                          "diagnostic": str(error)[:1000] or type(error).__name__}))
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
