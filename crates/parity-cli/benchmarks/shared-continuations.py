import hashlib
from pathlib import Path
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory

bench = runpy.run_path(str(Path(__file__).with_name("application-graph.py")))
REVISION = bench["CANDIDATE"]
HELPER = "lib/consume-result.js"


def callers(tree):
    reverse = {}
    for module, row in tree.items():
        for edge in row["requests"]:
            if edge["target"]:
                reverse.setdefault(edge["target"], set()).add(module)
    pending = [HELPER]
    seen = set()
    while pending:
        key = pending.pop()
        if key not in seen:
            seen.add(key)
            pending.extend(reverse.get(key, ()))
    return seen


def controlled(tree, roots, complete):
    reach = callers(tree)
    entries = {p for p in tree if not p.startswith("scripts/")} if complete else reach
    paths = bench["dependencies"](tree, entries)
    mapping = bench["sources"](paths, REVISION)
    if set(mapping) != paths:
        raise ValueError(paths - mapping.keys())
    provider = subprocess.check_output(["git", "show", f"{REVISION}:apps/web/{mapping[HELPER]}"])
    if not provider.startswith(b"export async function consumeResult"):
        raise ValueError(HELPER)
    local = provider.removeprefix(b"export ").rstrip()
    owners = set()

    def revisions(key, path):
        yield REVISION, roots[1] / path, bytes
        if key == HELPER:
            return
        imports = [edge["specifier"] for edge in tree[key]["requests"] if edge["target"] == HELPER] if key in tree else []
        if not imports:
            yield REVISION, roots[0] / path, bytes
            return
        specifier, = imports
        statement = f'import {{ consumeResult }} from "{specifier}";'.encode()

        def inline(source):
            if source.count(statement) != 1:
                raise ValueError(path)
            return source.replace(statement, local)

        owners.add(key)
        yield REVISION, roots[0] / path, inline

    bench["materialize"](mapping, revisions)
    print(len(owners), "direct owners,", len(reach), "reverse closure including provider")
    return owners, paths.intersection(tree)


def repair_control(folder):
    path = "app/[locale]/chat/message-crypto.ts"
    with TemporaryDirectory() as tmp:
        roots = [Path(tmp) / name for name in ("base","repair")]
        for revision, root in zip((bench["BASE"], REVISION), roots):
            files = subprocess.check_output(["git","ls-tree","-r","-z","--name-only",revision+":apps/web"]).decode().rstrip("\0").split("\0")
            if any(Path(item).is_absolute() or ".." in Path(item).parts for item in files):
                raise ValueError("invalid source path")
            def entries(_, name):
                yield revision, root / name, bytes
            bench["materialize"]({name:name for name in files}, entries)
        target = roots[1] / path
        source = target.read_bytes()
        token = b"export function importMessageKey("
        if source.count(token) != 1:
            raise ValueError(path)
        target.write_bytes(source.replace(token, b"export async function importMessageKey("))
        report = bench["measure"](folder, "restored", "NOT_EQUIVALENT", "--bundler-urls", "--bundler-json", *roots)
        if report["graph"]["modules"][str(Path(path).with_suffix(".js"))]["rule"] != "identity":
            raise ValueError("restoring the modifier did not recover the emitted module")
        if report["counterexample"]["export"] != "copyText":
            raise ValueError("missing independent clipboard witness")
        clipboard = Path("lib/copy-text.ts")
        (roots[1] / clipboard).write_bytes((roots[0] / clipboard).read_bytes())
        control = bench["measure"](folder, "restored-both", "NOT_EQUIVALENT", "--bundler-urls", "--bundler-json", *roots)
        remaining = [control["counterexample"], *control["additional_counterexamples"]]
        if not remaining or any(w["kind"] != "language_effect" for w in remaining):
            raise ValueError("expected independent language observations after both repairs")
        if control["graph"]["modules"]["lib/copy-text.js"]["rule"] != "identity":
            raise ValueError("clipboard control did not restore module identity")


def main():
    folder = Path(sys.argv[1])
    folder.mkdir()
    print("cli_sha256", hashlib.sha256(bench["CLI"].read_bytes()).hexdigest())
    full = bench["measure"](folder, "history", "NOT_EQUIVALENT", "--bundler-urls", "--bundler-json", "--against",
                            bench["BASE"], "--candidate", REVISION, "--root", "apps/web")
    witness = full["counterexample"]
    if (witness["kind"], witness["export"], witness["original"]["completion"], witness["candidate"]["completion"]) != (
        "async_export", "importMessageKey", "reject_type_error", "throw_type_error"
    ):
        raise ValueError("unexpected public entry witness")
    graph = full["graph"]
    analysis = graph["consumption"]
    sites = analysis["sites"]
    if analysis["truncated"] or analysis["skipped_modules"] or len(sites) != 72:
        raise ValueError("incomplete continuation inventory")
    print(len(sites), "sites,", sum(s["original"] is not None for s in sites), "aligned")
    pairs = [site["reactions"] for site in sites if site["reactions"]]
    print(sum(pair["aligned_void_handlers"] for pair in pairs), "aligned void handlers,",
          sum(bool(pair["conditional_rule"]) for pair in pairs), "conditional projections,",
          sum(any(c["cancellation"] for c in pair["observations"][1]["callbacks"]) for pair in pairs), "cleanup sites")
    tree = graph["trees"][1]
    for complete in (False, True):
        measure_graph(folder, tree, complete)
    repair_control(folder)


def measure_graph(folder, tree, complete):
    with TemporaryDirectory() as tmp:
        roots = [Path(tmp) / name for name in ("local", "shared")]
        owners, modules = controlled(tree, roots, complete)
        if len(owners) != 66 or len(modules) != (2644 if complete else 2364):
            raise ValueError("unexpected graph")
        flags = ["--bundler-urls", "--bundler-json"] if complete else ["--bundler-urls"]
        for i in range(3 if complete else 1):
            name = f"web-{i}" if complete else "shared"
            report = bench["measure"](folder, name, "PROVEN_EQUIVALENT", *flags, *roots)
            result = report["graph"]
            candidate = result["trees"][1]
            if candidate.keys() != modules or any(candidate[k]["sha256"] != tree[k]["sha256"] for k in modules):
                raise ValueError("candidate mismatch")
            if result["modules"][HELPER]["owners"] != sorted(owners):
                raise ValueError("missing owner")


if __name__ == "__main__":
    main()
