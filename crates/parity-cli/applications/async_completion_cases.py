from copy import deepcopy
from hashlib import sha256
import json
import subprocess

from jsonschema import Draft202012Validator

from pr_gate import HERE, ROOT, validators


def execute(path, names, source):
    script = source + "\nconst operations = [" + ",".join(names) + "];\n"
    path.write_text(script + (HERE / "async-exit.mjs.fixture").read_text())
    results = []
    for runtime in (["node", "--permission", "--allow-fs-read=" + str(path)], ["bun", "--no-install"]):
        results.append(json.loads(subprocess.check_output([*runtime, path], timeout=10)))
    if results[0] != results[1]:
        raise RuntimeError("Async exit engines disagreed")
    return results[0]


def proof_check(cli, folder, name="AsyncExit"):
    proof = ROOT / f"crates/parity-core/proofs/{name}.lean"
    result = json.loads(subprocess.check_output([cli, "verify-proof", proof], timeout=25))
    Draft202012Validator(json.loads((HERE.parent / "result.schema.json").read_bytes())).validate(result)
    artifact, = result["proof_artifacts"]
    digest = sha256(proof.read_bytes()).hexdigest()
    if artifact["sha256"] != digest or artifact["axioms"] or result["status"] != "PROVEN_EQUIVALENT":
        raise RuntimeError(artifact)
    changed = folder / "changed.lean"
    changed.write_bytes(proof.read_bytes() + b"\n")
    if subprocess.run([cli, "verify-proof", changed], capture_output=True, timeout=25).returncode == 0:
        raise RuntimeError("Accepted changed async theorem")
    return digest


def expected_traces(op, depth):
    kind = "fulfilled" if op == "return" else "rejected"
    simple = ["returned", kind, depth, "input"]
    if op == "throw" and not depth:
        return [simple] * 16
    rejected = 1 if depth else 0
    return [simple] * 8 + [
        ["returned", kind, depth or 2, "4"],
        ["returned", "rejected", 1 if depth else 2, "5"],
        ["get", "returned", "rejected", rejected, "6"],
        ["get", "returned", "call", kind, depth + 1, "7"],
        ["returned", "call", "rejected", rejected + 1, "10"],
        ["returned", "call", "rejected", rejected + 1, "13"],
        ["returned", kind, depth, "14"] if depth else ["returned", "public", kind, 1, "15"],
        ["constructor", "returned", "rejected", 0, "12"] if depth else ["returned", "constructor", "rejected", 1, "12"],
    ]


def check_async_exits(cli, folder, compile_views):
    root = folder / "async-exits"
    roots = [root / side for side in ("before", "after", "mutant")]
    operations = [(op, depth) for op in ("return", "throw") for depth in range(9)]
    names = [op + str(depth) for op, depth in operations]
    files = []
    for path, expr in zip(roots, ["x || y", "x ? x : y", "x || y"], strict=True):
        path.mkdir(parents=True)
        target = path / "test.ts"
        source = []
        for name, (op, depth) in zip(names, operations, strict=True):
            waits = "await " * ((depth + 1) % 9 if path == roots[2] else depth)
            source.append(f"export async function {name}(x: number, y: number) {{ {op} {waits}({expr}); }}")
        target.write_text("\n".join(source))
        files.append(target)
    compile_views(root, files)
    emitted = [(root / "output" / p.name / "test.js").read_text() for p in roots]
    observations = [execute(root / "test.mjs", names, text) for text in emitted]
    if observations[0] != observations[1]:
        raise RuntimeError("Async selector trace difference")
    digest = proof_check(cli, root)
    validator = validators()["runtime"]
    for i in [1, 2]:
        proc = subprocess.run([cli, "emission", "--runtime", roots[0], roots[i]], capture_output=True, timeout=50)
        data = json.loads(proc.stdout)
        validator.validate(data)
        if proc.returncode != i - 1 or data["status"] != ("SOLVER_VERIFIED" if i == 1 else "NOT_EQUIVALENT"):
            raise RuntimeError(data["coverage"])
        report = data["selector_evidence"]
        change, = report["changes"]
        if (report["async_rule"]["sha256"] != digest or report["async_rule"]["checked_during_comparison"]
                or change["sha256"] != [sha256(emitted[j].encode()).hexdigest() for j in [0, i]]):
            raise RuntimeError("Async proof or emission mismatch")
        for index, (entry, (op, depth)) in enumerate(zip(change["obligations"], operations, strict=True)):
            exits = entry["ir"]["async_exits"]
            if entry["name"] != names[index] or exits[0] != {"completion": op, "awaits": depth}:
                raise RuntimeError(entry)
            for side, pos in enumerate([0, i]):
                rows = observations[pos][index]
                count = (depth + 1) % 9 if pos == 2 else depth
                expected = expected_traces(op, count)
                if rows != expected or exits[side] != {"completion": op, "awaits": count}:
                    raise RuntimeError((entry["name"], rows, expected))
                if i == 2:
                    witness, = entry["counterexamples"]
                    record = witness[["original", "candidate"][side]]
                    if [record["settlement"], record["checkpoints"]] != expected[0][1:3]:
                        raise RuntimeError(witness)
        bad = deepcopy(data)
        first = bad["selector_evidence"]["changes"][0]["obligations"][0]
        if i == 1:
            first["ir"]["async_exits"][0]["awaits"] = 1
        else:
            del first["counterexamples"][0]["original"]["checkpoints"]
        if validator.is_valid(bad):
            raise RuntimeError("Accepted inconsistent async evidence")
    print("Checked 18 async exits, 18 schedule mutations and 864 TypeScript calls per engine on Node and Bun")
