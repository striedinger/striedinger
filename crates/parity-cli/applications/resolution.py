"""Cross-check candidate local edges with a trusted workspace TypeScript installation."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import tempfile


repo = Path(__file__).resolve().parents[3]
start = re.compile(r"======== Resolving module '(.+)' from '(.+)'\. ========")
success = re.compile(r"======== Module name '(.+)' was successfully resolved to '(.+?)'\.")


def trace(project):
    resolved = {}
    pending = None
    with tempfile.TemporaryFile(mode="w+", encoding="utf8") as output:
        subprocess.run(["pnpm", "exec", "tsc", "--project", project / "tsconfig.json", "--noEmit",
                        "--noCheck", "--incremental", "false", "--traceResolution", "--listFilesOnly"],
                       cwd=repo, stdout=output, check=True, timeout=120)
        output.seek(0)
        for line in output:
            opening = start.fullmatch(line.rstrip())
            if opening:
                pending = (opening[2], opening[1])
            elif line.startswith("======== Module name "):
                closing = success.match(line)
                if closing and pending and closing[1] == pending[1]:
                    if resolved.setdefault(pending, closing[2]) != closing[2]:
                        raise ValueError(f"Ambiguous compiler resolution for {pending}")
                pending = None
    return resolved


def audit(report, directory):
    project = directory.resolve()
    config = project / "tsconfig.json"
    evidence = report["project"]
    graph = evidence["graphs"][1]
    modules = graph["modules"]
    digests = {f["path"]: f["snapshots"][1] for f in report["files"] if f["snapshots"][1]}
    if sha256(config.read_bytes()).hexdigest() != evidence["config_sha256"][1]:
        raise ValueError("TypeScript configuration changed")
    compiler = trace(project)
    matched = 0
    for key, source in modules.items():
        path = project / source["source"]
        if not path.is_relative_to(project) or path.resolve() != path or source["source"] != digests[key]["path"]:
            raise ValueError(f"Invalid path for {key}")
        if sha256(path.read_bytes()).hexdigest() != digests[key]["sha256"]:
            raise ValueError(f"Changed source for {key}")
        for edge in source["requests"]:
            if edge["target"] is None:
                continue
            request = str(path), edge["specifier"]
            expected = str(project / modules[edge["target"]]["source"])
            if compiler.get(request) != expected:
                raise ValueError(f"Resolution mismatch for {request}, expected {expected}, got {compiler.get(request)}")
            matched += 1
    if matched == 0 or matched != graph["resolved"]:
        raise ValueError("Missing local dependencies")
    return {"typescript": subprocess.check_output(["pnpm", "exec", "tsc", "--version"], cwd=repo, text=True).strip(),
            "snapshot_sha256": report["snapshot_sha256"][1], "matched": matched, "unresolved": graph["unresolved"],
            "scope": "Candidate local targets only. TypeScript resolution is diagnostic evidence. Runtime bundling and unresolved imports remain outside this check."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("candidate", type=Path)
    args = parser.parse_args()
    print(json.dumps(audit(json.loads(args.report.read_bytes()), args.candidate), indent=2))
