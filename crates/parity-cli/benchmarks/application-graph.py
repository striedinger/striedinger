import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

BASE = "7a3cf79aa607462cf73782ca5bc2a707d70b080a"
CANDIDATE = "c67459fc59bb23edbadb230d3e4129dc9e45e2db"
CLI = Path("target/release/parity")


def measure(folder, name, expected, *args):
    result = subprocess.run([CLI, "emission", "--application", *args], capture_output=True, timeout=240)
    report = json.loads(result.stdout)
    (folder / (name + ".json")).write_bytes(result.stdout)
    if report["status"] != expected or result.returncode != {"PROVEN_EQUIVALENT":0,"NOT_EQUIVALENT":1,"UNSUPPORTED":2}[expected]:
        raise RuntimeError((name, report.get("diagnostic"), report.get("coverage")))
    print(name, report["status"], report["coverage"], round(report["duration_ms"], 1), "ms")
    return report


def sources(runtime, revision=BASE):
    prefix = revision + ":apps/web"
    files = subprocess.check_output(["git", "ls-tree", "-r", "-z", "--name-only", prefix]).decode().split("\0")
    emitted = {".ts":".js",".tsx":".js",".jsx":".js",".mts":".mjs"}
    mapping = {}
    for file in files:
        p = Path(file)
        key = str(p.with_suffix(emitted[p.suffix])) if p.suffix in emitted else file
        if key in runtime:
            if key in mapping or p.is_absolute() or ".." in p.parts:
                raise ValueError(file)
            mapping[key] = file
    return mapping


def dependencies(tree, roots):
    pending = list(roots)
    paths = set()
    while pending:
        path = pending.pop()
        if path in paths:
            continue
        paths.add(path)
        for edge in tree[path]["requests"]:
            if edge["target"]:
                pending.append(edge["target"])
            if "asset" in edge:
                paths.add(edge["asset"]["path"])
    return paths


def materialize(mapping, revisions):
    with subprocess.Popen(["git","cat-file","--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as git:
        for key, path in sorted(mapping.items()):
            if "\n" in path:
                raise ValueError(path)
            for revision, target, transform in revisions(key, path):
                git.stdin.write(f"{revision}:apps/web/{path}\n".encode())
                git.stdin.flush()
                _, kind, size = git.stdout.readline().split()
                if kind != b"blob" or int(size) > 8_388_608:
                    raise ValueError(path)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(transform(git.stdout.read(int(size))))
                if git.stdout.read(1) != b"\n":
                    raise ValueError(path)
        git.stdin.close()
        if git.wait(timeout=15):
            raise RuntimeError("Git read failed")


def compare(folder, tree, providers, roots, name, outcome):
    paths = dependencies(tree, roots)
    mapping = sources(paths)
    if set(mapping) != paths:
        raise ValueError(paths - mapping.keys())
    with TemporaryDirectory() as tmp:
        roots = [Path(tmp) / side for side in ("base","rewrite")]

        def revisions(key, path):
            for side, root in enumerate(roots):
                revision = CANDIDATE if side and key in providers else BASE
                yield revision, root / path, bytes

        materialize(mapping, revisions)
        flags = ["--bundler-urls"] if name == "workers" else []
        report = measure(folder, name, outcome, *flags, *roots)
        for side, index in enumerate(report["graph"]["trees"]):
            for key, row in index.items():
                expected = tree[key] if not side or key not in providers else providers[key]
                if row["sha256"] != expected["sha256"]:
                    raise ValueError(key)


def main():
    folder = Path(sys.argv[1])
    folder.mkdir()
    print("cli_sha256", hashlib.sha256(CLI.read_bytes()).hexdigest())
    graph = measure(folder, "full", "NOT_EQUIVALENT", "--against", BASE, "--candidate", CANDIDATE,
                    "--root", "apps/web")["graph"]
    before, after = graph["trees"]
    providers = {k:after[k] for k,v in graph["modules"].items() if v["rule"]=="relocation"}
    if len(providers) != 12:
        raise ValueError("unexpected provider set")
    callers = {p for p,m in before.items() if any(e["target"] in providers for e in m["requests"])}
    print("providers",len(providers),"direct importers",len(callers))
    compare(folder, before, providers, set(providers), "providers", "PROVEN_EQUIVALENT")
    compare(folder, before, providers, callers | set(providers), "callers", "UNSUPPORTED")
    compare(folder, before, providers, callers | set(providers), "workers", "PROVEN_EQUIVALENT")


if __name__ == "__main__":
    main()
