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


def main():
    folder = Path(sys.argv[1])
    folder.mkdir()
    print("cli_sha256", hashlib.sha256(bench["CLI"].read_bytes()).hexdigest())
    full = bench["measure"](folder, "history", "UNSUPPORTED", "--bundler-urls", "--bundler-json", "--against",
                            bench["BASE"], "--candidate", REVISION, "--root", "apps/web")
    graph = full["graph"]
    analysis = graph["consumption"]
    sites = analysis["sites"]
    if analysis["truncated"] or analysis["skipped_modules"] or len(sites) != 72:
        raise ValueError("incomplete continuation inventory")
    print(len(sites), "sites,", sum(s["original"] is not None for s in sites), "aligned")
    tree = graph["trees"][1]
    for complete in (False, True):
        measure_graph(folder, tree, complete)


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
