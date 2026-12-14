from copy import deepcopy
import json

from jsonschema import ValidationError

from pr_gate import WEB, gate, git, verify
from web_gate import CASES, CONDITION, commit, queue_witness


def check_commits(cli, folder):
    repo = folder / "git-input"
    web = repo / WEB
    web.mkdir(parents=True)
    git(repo, "init", "-q")
    source = web / "queue.tsx"
    original = b"export function View({queue}){return <section>{queue.length === 0 ? <i>Empty</i> : <ul/>}</section>}"
    source.write_bytes(original)
    fixed = web / "fixed.ts"
    fixed.write_text("export const fixed = 1")
    git(repo, "add", "-f", "--", WEB)
    base = commit(repo)
    cases = dict(CASES, mixed=(CASES["regression"][0], "UNSUPPORTED", 2),
                 structural=(CONDITION, "PROVEN_EQUIVALENT", 0))
    for name, (condition, status, code) in cases.items():
        fixed.write_text("export const fixed = " + ("globalThis.confirm()" if name == "mixed" else "1;"))
        source.write_bytes(original.replace(CONDITION, condition))
        git(repo, "add", "--", WEB)
        candidate = commit(repo, base)
        source.write_bytes(original)
        fixed.write_text("export const fixed = 1")
        git(repo, "add", "--", WEB)
        (web / "dirty.ts").write_text("throw Error()")
        output = folder / ("pr-" + name)
        result = gate(cli, repo, base, candidate, output)
        (web / "dirty.ts").unlink()
        if result["status"] != status or result["exit"] != code or result["coverage"]["files"] != 2:
            raise RuntimeError(result)
        report = json.loads((output / "runtime.json").read_bytes())
        if name in ("regression", "mixed"):
            if result["coverage"]["different"] != 1 or result["coverage"]["unresolved"] != int(name == "mixed"):
                raise RuntimeError(result)
            queue, = (row for row in report["selector_evidence"]["changes"] if row["paths"][0] == "queue.js")
            queue_witness(queue["obligations"][0])
        if name == "safe":
            for key, value in [("origin", dict(report["origin"], candidate=base)),
                               ("coverage", dict(report["coverage"], unresolved=1)),
                               ("assume_global_undefined", True), ("changes", [])]:
                changed = deepcopy(report)
                changed[key] = value
                try:
                    verify(changed, code, {"queue.tsx", "fixed.ts"}, base, candidate)
                except (ValidationError, ValueError):
                    continue
                raise RuntimeError("Accepted altered evidence for " + key)
    for name, command in [("outside", ["add", "other"]), ("mode", ["update-index", "--chmod=+x", WEB + "/queue.tsx"])]:
        git(repo, "read-tree", base)
        (repo / "other").write_text("unreviewed")
        git(repo, *command)
        result = gate(cli, repo, base, commit(repo, base), folder / ("pr-" + name))
        if result["status"] != "UNSUPPORTED" or result["exit"] != 2 or not result["blocked"]:
            raise RuntimeError(result)
    for name, ref in [("empty", base), ("mutable", "HEAD")]:
        result = gate(cli, repo, base, ref, folder / ("pr-" + name))
        if result["exit"] != 2:
            raise RuntimeError(result)
    print("Checked immutable web comparisons, counterexample replay and rejection of incomplete evidence")
