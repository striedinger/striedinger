import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from time import monotonic

from jsonschema import ValidationError

from browser_build import MODES, compare_pages, compile_web, dependencies, manifest, project, stage, validate_runs
from browser_home import browser_start, selection, serve
from home_gate import CANDIDATE, ENTRY, ROOT, digest, git
from home_locales import LOCALES, OPTIONS, visit
from home_verdict import store
from pr_gate import WEB, gate, git as repo_git
from web_gate import BASELINE, WEB_TREE, commit


FILE = "lib/values.ts"
PIN = "8b4ed107e11c12999e3c42aa0294c04108054f88995c1565c717d28777861079"
BEFORE = b'typeof value === "string" && value.length > 0'
AFTER = b'typeof value === "string" && value !== ""'


def replacement(raw):
    if digest(raw) != PIN or raw.count(BEFORE) != 1:
        raise ValueError("Unexpected hasText input")
    return raw.replace(BEFORE, AFTER)


def production(output, index):
    from playwright.sync_api import sync_playwright

    name = ("before", "after")[index]
    start = monotonic()
    with tempfile.TemporaryDirectory(dir=ROOT / "target") as tmp, tempfile.TemporaryDirectory() as home:
        root = Path(tmp) / name
        listing = stage(root, CANDIDATE)
        web = root / WEB
        path = web / FILE
        proposal = replacement(path.read_bytes())
        if index:
            path.write_bytes(proposal)
        source = digest(path.read_bytes())
        compile_web(web, output / f"{name}-build.log", home)
        if digest(path.read_bytes()) != source:
            raise ValueError("Build changed verified source")
        result = {"source_listing_sha256": listing, "source_sha256": source,
                  "build_s": monotonic() - start, **manifest(web)}
        result["projection"] = project(web, output / f"{name}.jsonl")
        with serve(web, output / f"{name}-server.log", home) as origin, sync_playwright() as driver:
            browser = browser_start(driver)
            try:
                result["chromium"] = browser.version
                result["runs"] = [selection(browser, origin, mode, output / f"{name}-{mode}.png") for mode in MODES]
                result["locales"] = [visit(browser, origin, locale) for locale in LOCALES]
            finally:
                browser.close()
        store(output / f"{name}.json", result)
        return result


def verify_patch(cli, output):
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp)
        repo_git(repo, "init", "-q")
        (repo / WEB).mkdir(parents=True)
        (repo / ".git/objects/info/alternates").write_bytes(
            git("rev-parse", "--path-format=absolute", "--git-path", "objects"))
        if git("rev-parse", CANDIDATE + ":" + WEB).decode().strip() != WEB_TREE:
            raise ValueError("Unreviewed base tree")
        source = WEB + "/" + FILE
        raw = git("cat-file", "blob", CANDIDATE + ":" + source)
        proposal = replacement(raw)
        repo_git(repo, "read-tree", CANDIDATE)
        oid = subprocess.run(["git", "hash-object", "-w", "--stdin"], cwd=repo, input=proposal,
                             capture_output=True, timeout=30, check=True).stdout.strip()
        repo_git(repo, "update-index", "--cacheinfo", "100644", oid, source)
        candidate = commit(repo, CANDIDATE)
        patch = repo_git(repo, "diff", "--no-ext-diff", "--no-textconv", CANDIDATE, candidate, "--", source)
        (output / "has-text.patch").write_bytes(patch)
        result = gate(cli, repo, CANDIDATE, candidate, output / "gate")
    if result.get("exit") != 0 or result["status"] != "SOLVER_VERIFIED":
        raise ValueError("Rewrite failed the Git gate")
    runtime = json.loads((output / "gate/runtime.json").read_bytes())
    change, = runtime["changes"]
    entry, = (row for row in runtime["routes"]["by_entry"] if row["path"] == ENTRY)
    selector, = runtime["selector_evidence"]["changes"]
    obligation, = selector["obligations"]
    if (runtime["snapshot_sha256"][0] != BASELINE or change["source_sha256"] != [PIN, digest(proposal)]
            or change["paths"] != [FILE, FILE] or change["status"] != "SOLVER_VERIFIED"
            or change["emitted_sha256"][0] == change["emitted_sha256"][1]
            or selector["sha256"] != change["emitted_sha256"]
            or obligation["name"] != "hasText" or obligation["status"] != "SOLVER_VERIFIED"
            or entry["changed"] != [change["runtime_path"]] or entry["unresolved"] or entry["different"]):
        raise ValueError("Expected one verified home dependency")
    return {"summary": result, "entry": entry, "source_sha256": change["source_sha256"],
            "affected_entries": sum(bool(r["changed"]) for r in runtime["routes"]["by_entry"]),
            "query_sha256": obligation["query_sha256"], "patch_sha256": digest(patch)}


MODEL = ROOT / "crates/parity-core/proofs/HasText.lean"
MODEL_PIN = "8a4efa8f85472837ed06ae0c21c43fc4a0bf170c871d8700f89e65097c2f6569"


def prove(source):
    if digest(source) != MODEL_PIN:
        raise ValueError("Unexpected hasText theorem")
    proc = subprocess.run(["lean", "--stdin"], input=source, cwd=ROOT, capture_output=True, timeout=30, check=True)
    expected = "'Parity.HasText.equivalent' does not depend on any axioms"
    if proc.stderr or proc.stdout.decode().splitlines() != [expected]:
        raise ValueError("Unexpected Lean audit")
    return {"status": "PROVEN_EQUIVALENT", "model_sha256": MODEL_PIN, "audit": expected,
            "version": subprocess.check_output(["lean", "--version"], timeout=10).decode().strip(),
            "scope": "Abstract string guard over arbitrary UTF-16 lists and a single non-string case. Source correspondence trusted."}


def compare_builds(builds, verified):
    before, after = builds
    fixed = ("source_listing_sha256", "chromium", "entries", "react_compiler", "concurrent_router_queue")
    if (any(before[k] != after[k] for k in fixed)
            or [build["source_sha256"] for build in builds] != verified["source_sha256"]):
        raise ValueError("Different build inputs or environments")
    validate_runs(before["runs"], True)
    fields = ("events", "actions", "responses", "errors", "final")
    for mode, a, b in zip(MODES, before["runs"], after["runs"], strict=True):
        if b["blocked"] or any(a[k] != b[k] for k in ("mode", "store", "initial")):
            raise ValueError("Different initial conditions for " + mode)
        for field in fields:
            if a[field] != b[field]:
                return {"status": "NOT_EQUIVALENT", "mode": mode, "field": field,
                        "original": a[field], "candidate": b[field]}
    for locale, a, b in zip(LOCALES, before["locales"], after["locales"], strict=True):
        for sample in (a, b):
            view = sample["view"]
            if (sample["errors"] or sample["blocked"] or sample["locale"] != locale or view["lang"] != locale
                    or sample["path"] != ("/" if locale == "en" else "/" + locale)
                    or view["options"] != OPTIONS or not view["heading"] or not view["scripts"]):
                raise ValueError("Incomplete localized view")
        if a["view"] != b["view"]:
            return {"status": "NOT_EQUIVALENT", "locale": locale, "original": a["view"], "candidate": b["view"]}
    return {"status": "TESTED_ONLY", "locales": list(LOCALES), "modes": MODES,
            "scope": "Fresh Chromium homepage visits, picker options and three language-change scenarios. No pixel comparison."}


def run(output):
    start = monotonic()
    tools = dependencies()
    verified = verify_patch(ROOT / "target/release/parity", output)
    model = MODEL.read_bytes()
    proof = prove(model)
    (output / "HasText.lean").write_bytes(model)
    builds = [production(output, index) for index in range(2)]
    interactive = compare_builds(builds, verified)
    pages = compare_pages(output / "before.jsonl", output / "after.jsonl")
    different = "NOT_EQUIVALENT" in (pages["status"], interactive["status"])
    return {"schema_version": "parity.home-rewrite.v1", "status": "NOT_EQUIVALENT" if different else "TESTED_ONLY",
            "scope": "Single reviewed hasText rewrite over the pinned current web tree. Independent of historical coverage.",
            "tools": tools, "verification": verified, "proof": proof, "prerender": pages, "interactive": interactive,
            "builds": [digest((output / f"{name}.json").read_bytes()) for name in ("before", "after")],
            "trusted_computing_base": ["Trusted Git sources, lockfile, tools and patch generator",
                "Native assumptions and trusted components in gate/runtime.json",
                "Lean kernel and manual correspondence of the abstract model with JavaScript",
                "Next production compilation, page extractor, Chromium, Playwright and the comparison harness"],
            "wall_s": monotonic() - start}


def main():
    parser = argparse.ArgumentParser(description="Verify one pinned rewrite and test both fresh production builds")
    parser.add_argument("--output", type=Path, required=True)
    folder = parser.parse_args().output.resolve()
    try:
        from playwright.sync_api import Error
    except ImportError:
        print(json.dumps({"status": "INCONCLUSIVE", "diagnostic": "Python Playwright is required"}))
        return 2
    try:
        if folder.is_relative_to(ROOT / WEB):
            raise ValueError("Choose a fresh directory outside apps/web")
        folder.mkdir(parents=True)
        result = run(folder)
        store(folder / "summary.json", result)
    except (ValueError, KeyError, TypeError, Error, OSError, RuntimeError, subprocess.SubprocessError, ValidationError) as error:
        print(json.dumps({"status": "INCONCLUSIVE", "diagnostic": str(error)[:500]}))
        return 2
    print(json.dumps(result, indent=2))
    return int(result["status"] == "NOT_EQUIVALENT")


if __name__ == "__main__":
    raise SystemExit(main())
