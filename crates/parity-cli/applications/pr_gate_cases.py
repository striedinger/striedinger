from copy import deepcopy
import json

from jsonschema import ValidationError

from pr_gate import WEB, gate, git, verify
from script_cases import CHILD, RAW
from web_gate import CASES, CONDITION, commit, queue_witness


def check_commits(cli, folder):
    check_string_replay(cli, folder)
    check_descriptors(cli, folder)
    check_namespaces(cli, folder)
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


def check_string_replay(cli, folder):
    repo = folder / "git-exports"
    web = repo / WEB
    web.mkdir(parents=True)
    git(repo, "init", "-q")
    source = web / "app/test/route.ts"
    source.parent.mkdir(parents=True)
    helper = web / "helper.ts"
    helper.write_text("export const n = 0")
    original = 'export function infer(s: string){return /^false$/i.test(s) ? false : s}'
    source.write_text(original)
    git(repo, "add", "--", WEB)
    base = commit(repo)
    source.write_text(original.replace("/i.", "/iu."))
    for mixed in (False, True):
        if mixed:
            helper.write_text("export const n = globalThis.confirm()")
        git(repo, "add", "--", WEB)
        candidate = commit(repo, base)
        out = folder / ("export-mixed" if mixed else "export-single")
        result = gate(cli, repo, base, candidate, out)
        if (result["exit"] != (2 if mixed else 1) or result["coverage"]["different"] != 1
                or result["coverage"]["unresolved"] != int(mixed)):
            raise RuntimeError(result)
        report = json.loads((out / "runtime.json").read_bytes())
        if (report["routes"]["by_entry"][0]["different"] != ["app/test/route.js"]
                or report["selector_evidence"]["status"] != "UNSUPPORTED"
                or report["string_replay"]["confirmed_exports"] != 1):
            raise RuntimeError("Missing export replay or route attribution")
        if mixed:
            continue
        for field in ("missing", "module", "worker", "count", "entry", "equal", "engine"):
            changed = deepcopy(report)
            receipt = changed["string_replay"]
            if field == "missing":
                del changed["string_replay"]
            elif field == "module":
                changed["changes"][0]["emitted_sha256"].reverse()
            elif field == "worker":
                receipt["worker_sha256"] = "0" * 64
            elif field == "count":
                receipt["confirmed_exports"] += 1
            elif field == "entry":
                changed["changes"][0]["replay"]["entries"] = [1]
            elif field == "equal":
                example = changed["string_probes"]["files"][0]["entries"][0]["counterexamples"][0]
                example["candidate"] = example["original"]
            else:
                receipt["wasm_sha256"] = "0" * 64
            try:
                verify(changed, 1, {"app/test/route.ts"}, base, candidate)
            except (ValidationError, ValueError):
                continue
            raise RuntimeError("Accepted altered replay " + field)
    print("Checked raw ESM replay in the Git gate, route attribution, mixed patches and seven evidence mutations")


def check_descriptors(cli, folder):
    repo = folder / "git-descriptors"
    web = repo / WEB
    page = web / "app/page.tsx"
    page.parent.mkdir(parents=True)
    git(repo, "init", "-q")
    page.write_text(CHILD)
    git(repo, "add", "--", WEB)
    base = commit(repo)
    for i, text in enumerate((RAW, RAW + ";globalThis.confirm()", RAW.replace("JSON.", "other."))):
        page.write_text(text)
        git(repo, "add", "--", WEB)
        candidate = commit(repo, base)
        out = folder / f"descriptor-{i}"
        result = gate(cli, repo, base, candidate, out)
        report = json.loads((out / "runtime.json").read_bytes())
        if i:
            if result["exit"] != 2 or "descriptor_replay" in report:
                raise RuntimeError("Descriptor replay with unrecognized module")
            continue
        change, = report["changes"]
        if (result["exit"] != 1 or report["routes"]["by_entry"][0]["different"] != ["app/page.js"]
                or change["replay"]["original"] != "children" or change["replay"]["candidate"] != "raw"):
            raise RuntimeError(result)
        for field in ("missing", "module", "worker", "match", "prop", "channel", "runtime", "truncated"):
            changed = deepcopy(report)
            receipt = changed["descriptor_replay"]
            witness = changed["changes"][0]["replay"]
            if field == "missing":
                del changed["descriptor_replay"]
            elif field == "module":
                changed["changes"][0]["emitted_sha256"].reverse()
            elif field == "worker":
                receipt["worker_sha256"] = "0" * 64
            elif field == "match":
                witness["match"] += 1
            elif field == "prop":
                witness["inputs"] = [{"other": {}}]
            elif field == "channel":
                witness["candidate"] = witness["original"]
            elif field == "runtime":
                receipt["jsx_runtime_sha256"] = "0" * 64
            else:
                changed["script_checks"]["analysis"]["truncated"] = True
            try:
                verify(changed, 1, {"app/page.tsx"}, base, candidate)
            except (ValidationError, ValueError):
                continue
            raise RuntimeError("Accepted altered descriptor " + field)
    print("Checked JSX descriptor replay, route attribution, unsupported syntax and eight mutations")


def check_namespaces(cli, folder):
    repo = folder / "git-namespaces"
    root = repo / WEB
    page = root / "app/page.ts"
    page.parent.mkdir(parents=True)
    git(repo, "init", "-q")
    dep = root / "leaf.ts"
    leaf = "export function f({a}){return a}"
    dep.write_text(leaf)
    page.write_text("export function before(){throw Error()}")
    git(repo, "add", "--", WEB)
    base = commit(repo)
    after = "import { f } from '../leaf'; export function after(){return f({a:0})}"
    for case, source, dependency in (
            ("single", after, leaf), ("normalized", after, leaf.replace("{a}", "{a,}")),
            ("modified", after, leaf.replace("return a", "return !a")),
            ("missing", after.replace("leaf", "missing"), leaf),
            ("effect", after + ";globalThis.confirm()", leaf)):
        page.write_text(source)
        dep.write_text(dependency)
        git(repo, "add", "--", WEB)
        candidate = commit(repo, base)
        out = folder / ("namespace-" + case)
        result = gate(cli, repo, base, candidate, out)
        report = json.loads((out / "runtime.json").read_bytes())
        if case in ("modified", "effect", "normalized"):
            entry = report["changes"][0]
            if case == "normalized":
                other = report["changes"][1]
                graph = entry["replay"]["graphs"][1]
                if (other["method"] != "binding_identity" or graph[1]["path"] != "leaf.js"
                        or graph[1]["sha256"] != other["emitted_sha256"][1]
                        or graph[1]["sha256"] == other["canonical_sha256"]):
                    raise RuntimeError("Expected the original emitted dependency before normalization")
            if (result["exit"] != 1 or "namespace_replay" in report or entry["method"] != "loading_replay"
                    or entry["replay"]["denied"] != "../leaf"
                    or entry["replay"]["observations"]["restricted"] != ["linked", "denied"]):
                raise RuntimeError("Expected only a loading witness for the page")
            continue
        if case != "single":
            if result["exit"] != 2 or "namespace_replay" in report or report["changes"][0]["status"] != "UNSUPPORTED":
                raise RuntimeError(result)
            continue
        change, = report["changes"]
        if (result["exit"] != 1 or report["evidence_kind"] != "runtime_namespace_replay"
                or report["routes"]["by_entry"][0]["different"] != ["app/page.js"]
                or change["replay"]["original"] != ["before"] or change["replay"]["candidate"] != ["after"]
                or change["replay"]["dependencies"][1][0]["path"] != "leaf.js"):
            raise RuntimeError(result)
        for field in ("missing", "dependency", "equal", "worker", "selector", "count", "name", "engine"):
            changed = deepcopy(report)
            receipt = changed["namespace_replay"]
            witness = changed["changes"][0]["replay"]
            if field == "missing":
                del changed["namespace_replay"]
            elif field == "dependency":
                witness["dependencies"][1][0]["sha256"] = "0" * 64
            elif field == "equal":
                witness["candidate"] = witness["original"]
            elif field == "worker":
                receipt["worker_sha256"] = "0" * 64
            elif field == "selector":
                changed["selector_evidence"]["changes"][0]["sha256"].reverse()
            elif field == "count":
                receipt["confirmed_modules"] += 1
            elif field == "name":
                witness["candidate"] = ["invented"]
            else:
                receipt["wasm_sha256"] = "0" * 64
            try:
                verify(changed, 1, {"app/page.ts"}, base, candidate)
            except (ValidationError, ValueError):
                continue
            raise RuntimeError("Accepted altered namespace " + field)
    print("Checked namespace replay on linked ESM, changed and missing dependencies, effects and eight mutations")
