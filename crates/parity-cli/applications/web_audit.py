import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
from time import monotonic

from jsonschema import ValidationError

from home_gate import CANDIDATE, ORIGINAL, ROOT, SNAPSHOTS, digest, git
from home_verdict import store
from home_witness import confirm_home
from loader_witness import observe_loaders
from pr_gate import SUCCESS, WEB, supplement, verify_results


ORIGIN = {"kind": "git", "commit": ORIGINAL, "candidate": CANDIDATE, "root": WEB}
FOUR = ["--assume-array-intrinsics", "--assume-data-props", "--assume-string-intrinsics=unicode-17",
        "--assume-global-undefined"]
MODELS = {"default": "isolated-esm-runtime-v3", "four": "isolated-esm-string-u17-callback-v2+data-props-v1+array-callbacks-v2"}
START = {"default": 598, "four": 467}
NAMED_REFERENCES = ("8530c5bb59dacf7bfa15605e48fa11264080f28ed6f1474be86f1a1574d3eb88",
                    "9a45488a502f7c5ea0379c2e08e044723831ec5d1867cc2bb3a35df4a9b6f774")


def caller_inventory(report):
    analysis = report["prop_links"]["analysis"]
    if analysis["skipped"] or analysis["truncated"]:
        raise ValueError("Incomplete historical caller scan")
    matches = analysis["matches"]
    sides = []
    for i, expected in enumerate(NAMED_REFERENCES):
        gaps = analysis["gaps"][i]
        refs = [(item["provider"], item["caller"], *item["sites"][i]["reference"]) for item in matches]
        refs.extend((item["provider"], item["caller"], *item["reference"]) for item in gaps)
        encoded = json.dumps(sorted(refs), ensure_ascii=False, separators=(",", ":")).encode()
        if len(set(refs)) != len(refs) or digest(encoded) != expected:
            raise ValueError("Direct named imports disagree with the independent historical inventory")
        sides.append({"references": len(refs), "inventory_sha256": expected,
                      "gaps": dict(Counter(item["reason"] for item in gaps))})
    plans = [item["entry"][0] for item in matches if "entry" in item]
    initialized = [item["initialization"] for item in matches if "initialization" in item]
    links = [decl["link"] for item in initialized for decl in item["plans"][0]["declarations"]]
    layouts = [item for item in matches if "capture_layout" in item]
    functions = [f for item in layouts for f in item["capture_layout"][0]["functions"]]
    targets = [c["target"] for f in functions for c in f["captures"]]
    return {"scope": "Direct named relative imports of detected components only. No Lean check or file credit.",
            "paired": len(matches), "sides": sides,
            "evaluation": dict(Counter(item["evaluation"] for item in matches)),
            "configs_lowered_on_both_sides": sum(all(site["config_lowered"] for site in item["sites"]) for item in matches),
            "allocation_only": sum(item.get("allocation_only", 0) for item in matches),
            "assumed_coercions": sum(item.get("assumed_coercions", 0) for item in matches),
            "flow": sum("flow" in item for item in matches),
            "flow_blockers": dict(Counter(item["flow_blocker"] for item in matches if "flow" not in item)),
            "entry_status": [dict(Counter(item["sites"][side]["entry_status"]["kind"] for item in matches))
                             for side in range(2)],
            "both_entries_planned": sum(all(site["entry_status"]["kind"] == "planned" for site in item["sites"])
                                        for item in matches),
            "flow_assumed_initializers": sum("call" in action["operation"] for item in matches if "flow" in item
                                              for action in item["entry"][0]["actions"]),
            "capture_layout": {
                "sites": len(layouts),
                "modules": len({item["caller"] for item in layouts}),
                "changed_sites": sum(item["caller_sha256"][0] != item["caller_sha256"][1] for item in layouts),
                "with_flow": sum("flow" in item for item in layouts),
                "functions": len(functions),
                "locals": sum("local" in t for t in targets),
                "imports": sum("imported" in t for t in targets),
                "module_cells": sum("module" in t for t in targets),
                "globals": targets.count("global")},
            "assumed_expression_calls": {
                "sites": sum(bool(item.get("assumed_expression_calls")) for item in matches),
                "occurrences": sum(item.get("assumed_expression_calls", 0) for item in matches)},
            "closures": {
                "sites": sum(bool(item.get("closures")) for item in matches),
                "occurrences": sum(item.get("closures", 0) for item in matches),
                "deferred_calls": sum(item.get("deferred_calls", 0) for item in matches)},
            "initializer_calls": {
                "linked": sum("linked" in link for link in links),
                "unresolved": dict(Counter(link["unresolved"] for link in links if "unresolved" in link)),
                "modules": sorted({link["linked"]["module"] for link in links if "linked" in link})},
            "initialization": {
                "without_fragments": sum(plan.get("remaining_fragments") == 0 for plan in initialized),
                "with_fragments": sum(bool(plan.get("remaining_fragments")) for plan in initialized),
                "assumed_remainder": sum("remaining_fragments" not in plan for plan in initialized),
                "missing": len(matches) - len(initialized)},
            "entry": {"without_fragments": sum(not plan["fragments"] for plan in plans),
                      "with_fragments": sum(bool(plan["fragments"]) for plan in plans),
                      "missing": len(matches) - len(plans)}}


def inventory(report, confirmed):
    routes = report["routes"]
    statuses = {row["runtime_path"]: row["status"] for row in report["changes"]}
    if not all(statuses.get(key) == "UNSUPPORTED" for key in confirmed):
        raise ValueError("Replay does not correspond to an open change")
    trees = [tree["entries"] for tree in routes["trees"]]
    entries = sorted(set().union(*trees))
    if [row["path"] for row in routes["by_entry"]] != entries:
        raise ValueError("Incomplete entry list")
    remaining = set(statuses)
    result = []
    for row in routes["by_entry"]:
        path = row["path"]
        modules = set().union(*(tree.get(path, {}).get("modules", []) for tree in trees))
        changed = sorted(modules.intersection(statuses))
        different = [key for key in changed if statuses[key] == "NOT_EQUIVALENT"]
        pending = [key for key in changed if statuses[key] not in SUCCESS and key not in different]
        if (row["present"] != [path in tree for tree in trees] or row["modules"] != len(modules)
                or row["changed"] != changed or row["unresolved"] != pending or row["different"] != different):
            raise ValueError("Route attribution disagrees with native results")
        remaining.difference_update(changed)
        result.append({"path": path, "modules": len(modules), "changed": len(changed),
                       "equivalent": len(changed) - len(different) - len(pending),
                       "different": sorted(set(different).union(confirmed.keys() & set(pending))),
                       "unresolved": [name for name in pending if name not in confirmed]})
    if sorted(remaining) != routes["unattributed"]:
        raise ValueError("Incomplete unattributed changes")
    return {"scope": routes["scope"], "by_entry": result, "unattributed": sorted(remaining),
            "unresolved_without_entry": sorted(k for k in remaining if k not in confirmed
                                               and statuses[k] not in SUCCESS and statuses[k] != "NOT_EQUIVALENT")}


def scan(cli, output, profile, paths):
    start = monotonic()
    flags = FOUR if profile == "four" else []
    proc = subprocess.run([cli, "emission", "--runtime", "--routes", *flags, "--against", ORIGINAL,
                           "--candidate", CANDIDATE, "--root", WEB], cwd=ROOT, capture_output=True, timeout=300)
    (output / f"{profile}.json").write_bytes(proc.stdout)
    report = json.loads(proc.stdout)
    verify_results(report, proc.returncode)
    if (report["origin"] != ORIGIN or report["snapshot_sha256"] != SNAPSHOTS
            or report["semantic_model"] != MODELS[profile]
            or (not flags and any(k.startswith("assume_") for k in report))
            or {p for row in report["changes"] for p in row["paths"] if p} != paths):
        raise ValueError("Historical snapshot or profile mismatch")
    result = {"runtime_sha256": digest(proc.stdout), "native_status": report["status"],
              "native_coverage": report["coverage"], "flags": flags, "assumptions": report["assumptions"],
              "semantic_model": report["semantic_model"], "duration_ms": report["duration_ms"]}
    coverage = report["coverage"]
    status = report["status"]
    if status == "UNSUPPORTED" and not flags:
        result["prop_callers"] = caller_inventory(report)
        coverage = supplement(report, ROOT, output, result, home=confirm_home(report))
        registration = observe_loaders(report)
        artifact = output / "loader-registrations.json"
        store(artifact, registration)
        observations = registration["observations"]
        result["separate_registration_check"] = {
            "sha256": digest(artifact.read_bytes()), "scope": registration["scope"],
            "modules": len(observations), "registrations": sum(len(item["runs"][0]) for item in observations),
        }
        if not coverage["unresolved"]:
            status = "NOT_EQUIVALENT"
    routes = inventory(report, result.get("confirmed", {}))
    store(output / f"{profile}-routes.json", routes)
    result.update(coverage=coverage, status=status, equivalent=coverage["changed"] - coverage["unresolved"] - coverage["different"],
                  initial_unresolved=START[profile], reduction=START[profile] - coverage["unresolved"],
                  entries=len(routes["by_entry"]), pending_entries=sum(bool(r["unresolved"]) for r in routes["by_entry"]),
                  unresolved_without_entry=len(routes["unresolved_without_entry"]),
                  routes_sha256=digest((output / f"{profile}-routes.json").read_bytes()), wall_s=monotonic() - start)
    return result


def audit(output):
    output.mkdir(parents=True)
    start = monotonic()
    result = {"schema_version": "parity.web-audit.v1", "status": "INCONCLUSIVE", "exit": 2,
              "origin": ORIGIN, "snapshot_sha256": SNAPSHOTS,
              "scope": "Pinned emitted web changes only. Default determines exit. Four flags measured separately. No production or route equivalence claim."}
    try:
        raw = git("diff-tree", "-r", "-z", "--no-commit-id", "--no-renames", "--name-only",
                  "--ignore-submodules=none", ORIGINAL, CANDIDATE, "--", WEB)
        paths = {path.removeprefix(WEB + "/") for path in raw.decode().split("\0") if path}
        for key in MODELS:
            result[key] = scan(ROOT / "target/release/parity", output, key, paths)
        status = result["default"]["status"]
        result.update(status=status, exit=0 if status in SUCCESS else 1 if status == "NOT_EQUIVALENT" else 2)
    except subprocess.TimeoutExpired:
        result.update(status="TIMEOUT")
    except (ValueError, RuntimeError, OSError, KeyError, TypeError, subprocess.CalledProcessError, ValidationError) as error:
        result.update(error=type(error).__name__, diagnostic=str(error)[:400])
    result["wall_s"] = monotonic() - start
    store(output / "summary.json", result)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Measure both pinned apps/web comparisons with reviewed witnesses.")
    parser.add_argument("--output", type=Path, required=True)
    summary = audit(parser.parse_args().output)
    print(json.dumps({k: v for k, v in summary.items() if k not in MODELS}))
    for profile in MODELS:
        if profile in summary:
            row = summary[profile]
            print(profile, row["equivalent"], "equivalent,", row["coverage"]["different"], "different,",
                  row["coverage"]["unresolved"], "unresolved,", round(row["wall_s"], 3), "s")
    raise SystemExit(summary["exit"])
