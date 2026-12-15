import argparse
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
from statistics import median
import tempfile

from jsonschema import ValidationError

from component_render_cases import native
from linked_render_cases import snapshot
from pr_gate import ROOT, gate, git, verify_results
from web_gate import WEB_TREE, baseline


CASES = {
    "safe": (0, "PROVEN_EQUIVALENT"),
    "regression": (1, "NOT_EQUIVALENT"),
    "opaque": (2, "UNSUPPORTED"),
    "mixed": (2, "UNSUPPORTED"),
}


def sources(case):
    parameter = '({ text = "empty", ...other }) {'
    local = '(input) { const { text = "empty", ...other } = input;'
    binding = parameter if case == "original" else local
    argument = "build(value)" if case != "opaque" else "globalThis.adjust(build(value))"
    section = "<section hidden>" if case in ("regression", "mixed") else "<section>"
    child = section if case == "mixed" else "<section>"
    return {
        "apps/web/labels.ts": 'export function label(value){return "Status: "+value}',
        "apps/web/Status.tsx": f'''import {{label}} from "./labels.js";
function build(value) {{return value ? {{text:label(value),id:1}} : {{id:2,text:"Ready"}};}}
function show{binding}return <span data-id={{other.id}}>{{text}}</span>;}}
export function Status({{value}}) {{return {child}{{show({argument})}}</section>}}
''',
        "apps/web/Banner.tsx": f'''import {{Status}} from "./Status.js";
function render{binding}return <aside>{{text}}<Status value={{other.value}}/></aside>;}}
function build(value) {{return {{text:"Queue", value}};}}
export function Banner({{value}}) {{return {section}{{render({argument})}}</section>}}
''',
    }


def tamper(report):
    for field in ["missing", "order", "overlap", "range", "name", "import"]:
        changed = deepcopy(report)
        row = changed["changes"][1]
        proof = row["closed"]
        producer = proof["sites"][0][0]["producer"]
        if field == "missing":
            producer["literals"].pop()
        elif field == "order":
            producer["literals"].reverse()
        elif field == "overlap":
            producer["declaration"] = proof["declarations"][0]
        elif field == "range":
            producer["literals"][0][0] += 1
        elif field == "name":
            producer["name"] = "unbound"
        else:
            producer["import"] = {"local": "build", "module": 0}
        data = [row["runtime_path"], row["emitted_sha256"], proof]
        row["closed_sha256"] = sha256(json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        try:
            verify_results(changed, 0)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(f"Accepted altered factory evidence for {field}")


def run(cli, repo, output, repeats, web=False):
    git(repo, "init", "-q")
    if web:
        (repo / "apps").mkdir()
        baseline(repo / "apps/web")
        git(repo, "add", "--force", "apps/web")
        if git(repo, "write-tree", "--prefix=apps/web/").decode().strip() != WEB_TREE:
            raise ValueError("Unexpected web baseline")
        if any((repo / name).exists() for name in sources("original")):
            raise ValueError("Control shadows application code")
    base = snapshot(repo, sources("original"))
    candidates = {case: snapshot(repo, sources(case)) for case in CASES}
    trials = []
    reference = {}
    for index in range(repeats):
        for case, (code, status) in CASES.items():
            path = output / str(index) / case
            summary = gate(cli, repo, base, candidates[case], path)
            if (summary["exit"], summary["status"]) != (code, status):
                raise RuntimeError(summary)
            report = json.loads((path / "runtime.json").read_bytes())
            rows = report["changes"]
            expected = {"regression": [status, "PROVEN_EQUIVALENT"], "mixed": [status, "NOT_EQUIVALENT"]}
            if (report["semantic_model"] != "isolated-esm-runtime-v3" or any(k.startswith("assume_") for k in report)
                    or [r["runtime_path"] for r in rows] != ["Banner.js", "Status.js"]
                    or summary["coverage"]["files"] != (2679 if web else 3)
                    or [r["status"] for r in rows] != expected.get(case, [status, status])):
                raise RuntimeError("Unexpected control scope")
            if code == 0:
                for count, row in enumerate(rows, 1):
                    if row["method"] != "closed_binding" or any(
                            len(sites) != 1 or len(sites[0]["producer"]["literals"]) != count
                            for sites in row["closed"]["sites"]):
                        raise RuntimeError("Incomplete branch evidence")
                if not index:
                    tamper(report)
            if case in ("mixed", "regression"):
                witnessed = [r for r in rows if r["status"] == "NOT_EQUIVALENT"]
                for row in witnessed:
                    left, right = row["replay"]["html"]
                    if "<section hidden" in left or "<section hidden" not in right:
                        raise RuntimeError("Missing visibility regression")
                if not index and not web:
                    native(path, dict(report, changes=witnessed), lambda side: sources(case if side else "original"))
            evidence = [(r["emitted_sha256"], r["method"], r.get("closed_sha256"),
                         r.get("replay", {}).get("html")) for r in rows]
            if reference.setdefault(case, evidence) != evidence:
                raise RuntimeError("Different record-flow evidence")
            trials.append(dict(case=case, iteration=index, **summary))
    result = {"scope": "Synthetic React controls" + (" alongside the pinned apps/web tree" if web else ""),
              "trials": trials, "median_s": {k: median(r["wall_s"] for r in trials if r["case"] == k) for k in CASES}}
    (output / "summary.json").write_text(json.dumps(result, indent=2) + "\n")
    print(result["scope"], result["median_s"])


def check_record_flow(cli, folder):
    repo = folder / "record-flow"
    repo.mkdir()
    run(cli, repo, folder / "record-reports", 1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Repeat the private record flow controls on immutable Git snapshots.")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--web", action="store_true")
    parser.add_argument("--repeats", type=int, default=10)
    args = parser.parse_args()
    if args.repeats < 1:
        parser.error("Expected positive repeats")
    with tempfile.TemporaryDirectory() as directory:
        run(ROOT / "target/release/parity", Path(directory), args.output, args.repeats, args.web)
