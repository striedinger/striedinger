"""Check live declarations, their TypeScript emission, rewrites and regressions."""
import argparse
import hashlib
import json
from pathlib import Path
from statistics import median
import subprocess
import tempfile

from jsonschema import Draft202012Validator
from referencing import Registry, Resource


here = Path(__file__).resolve().parent
root = here.parents[2]
modules = json.loads((here / "modules.json").read_text())
schema = Draft202012Validator(json.loads((here.parent / "result.schema.json").read_text()))


def compile_modules(folder):
    project = folder / "tsconfig.json"
    options = {"target": "ESNext", "module": "ESNext", "noCheck": True, "noResolve": True,
               "types": [], "rootDir": str(root), "outDir": str(folder)}
    project.write_text(json.dumps({"compilerOptions": options, "files": [str(root / p) for p in modules]}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)


def compare(cli, path, candidate, name, case):
    args = [cli, "compare", path, candidate, "--function", name]
    records = name in {"getEpisodeDurationSeconds", "selectLimit"}
    if records:
        args.append("--assume-immutable-records")
    elif name != "bmiCategory":
        args.append("--assume-numeric-intrinsics")
    process = subprocess.run(args, cwd=root, capture_output=True, timeout=20)
    report = json.loads(process.stdout)
    schema.validate(report)
    expected = (1, "NOT_EQUIVALENT") if case == "regressions" else (0, "SOLVER_VERIFIED")
    if (process.returncode, report["status"]) != expected:
        raise RuntimeError(report)
    if report["function"] != name or report["domain_source"] != "default" or not report["input_domain"]:
        raise RuntimeError(report)
    for file, declaration in zip([path, candidate], report["declarations"], strict=True):
        data = (root / file).read_bytes()
        selected = data[declaration["start_byte"]:declaration["end_byte"]]
        if declaration["sha256"] != hashlib.sha256(data).hexdigest() or not selected.startswith(f"function {name}(".encode()):
            raise RuntimeError(report)
    if records:
        if report["semantic_model"] != "immutable-records-v1" or not report["record_layout"]["slots"]:
            raise RuntimeError(report)
        if case == "rewrites" and not report["declarations"][1]["helpers"]:
            raise RuntimeError(report)
        if schema.is_valid(dict(report, semantic_model="primitive-js-v2")):
            raise RuntimeError("record results must retain their input contract")
    if case == "emitted" and not report["structural_identity"]:
        raise RuntimeError(report)
    if case == "regressions":
        check_witness(name, report["counterexamples"][0])
    return report


def check_witness(name, witness):
    if name == "getEpisodeDurationSeconds":
        saved = witness["inputs"][1]["fields"]["durationSeconds"]
        if saved != {"kind": "number", "payload": "0000000000000000"}:
            raise RuntimeError(witness)
    if name == "bmiCategory":
        if (witness["inputs"][0]["payload"], witness["original"]["payload"], witness["candidate"]["payload"]) != ("4039000000000000", "overweight", "healthy"):
            raise RuntimeError(witness)
    if name == "getApcaLevel" and witness["inputs"][0]["payload"] not in ("4056800000000000", "c056800000000000"):
        raise RuntimeError(witness)
    if name in {"getApcaLevel", "bmiCategory"} and witness["origin"] != "solver-model":
        raise RuntimeError(witness)
    if name == "readNumber" and (witness["original"]["payload"], witness["candidate"]["payload"]) != ("8000000000000000", "0000000000000000"):
        raise RuntimeError(witness)


def module_schema():
    result = json.loads((here.parent / "result.schema.json").read_text())
    registry = Registry().with_resource(result["$id"], Resource.from_contents(result))
    contract = json.loads((here.parent / "module.schema.json").read_text())
    Draft202012Validator.check_schema(contract)
    registry = registry.with_resource(contract["$id"], Resource.from_contents(contract))
    build = json.loads((here.parent / "build.schema.json").read_text())
    Draft202012Validator.check_schema(build)
    return Draft202012Validator(contract, registry=registry), Draft202012Validator(build, registry=registry)


def check_build(cli, folder):
    source_tree = folder / "source"
    source_tree.mkdir()
    playback = source_tree / "playback.ts"
    playback.write_bytes((here / "playback.ts.fixture").read_bytes())
    project = folder / "playback.json"
    project.write_text(json.dumps({
        "compilerOptions": {"target": "ESNext", "module": "ESNext", "strict": True, "types": [],
                            "outDir": "emitted", "rootDir": "source"},
        "files": ["source/playback.ts"],
    }))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    percentage = next(Path(p) for p in modules if p.endswith("/percentage.ts"))
    cases = [
        ("playback-build", playback, folder / "emitted/playback.js", 0, (3, 0, 0)),
        ("playback-rewrite", playback, here / "playback-rewrite.js.fixture", 0, (3, 0, 0)),
        ("playback-regression", playback, here / "playback-regression.js.fixture", 1, (1, 2, 0)),
        ("percentage-build", percentage, (folder / percentage).with_suffix(".js"), 2, (4, 0, 2)),
    ]
    validator, build_schema = module_schema()
    output = subprocess.check_output([cli, "check", source_tree, folder / "emitted", "--assume-immutable-records"],
                                     cwd=root, timeout=30)
    build = json.loads(output)
    build_schema.validate(build)
    if build["coverage"]["verified"] != 1 or build["files"][0]["module"]["coverage"]["verified"] != 3:
        raise RuntimeError(build)
    (folder / "build.json").write_bytes(output)
    for case, source, candidate, code, (verified, different, unresolved) in cases:
        assumption = "--assume-numeric-intrinsics" if source == percentage else "--assume-immutable-records"
        process = subprocess.run([cli, "compare", source, candidate, assumption], cwd=root,
                                 capture_output=True, timeout=40)
        report = json.loads(process.stdout)
        validator.validate(report)
        expected = dict(total=verified + different + unresolved, verified=verified,
                        different=different, unresolved=unresolved)
        if process.returncode != code or report["coverage"] != expected:
            raise RuntimeError(report)
        if report["source_sha256"] != [hashlib.sha256((root / p).read_bytes()).hexdigest() for p in (source, candidate)]:
            raise RuntimeError("module evidence must bind both snapshots")
        entries = report["entries"]
        if [e["name"] for e in entries] != sorted({e["name"] for e in entries}) or len(entries) != expected["total"]:
            raise RuntimeError("duplicate, missing or unordered declarations")
        for entry in entries:
            if "observations" not in entry:
                continue
            shape = entry["shape"]
            paths = [[]]
            if shape["kind"] == "record":
                paths = [[key] for key in shape["keys"]]
            elif shape["kind"] == "array":
                paths = [[i] for i in range(shape["length"])]
            if [o["observation_path"] for o in entry["observations"]] != paths:
                raise RuntimeError("incomplete observation coverage")
            for observation in entry["observations"]:
                if observation["function"] != entry["name"] or observation["domain_source"] != "default":
                    raise RuntimeError(observation)
                if case.endswith("-build") and not observation["structural_identity"]:
                    raise RuntimeError(observation)
        if code and validator.is_valid(dict(report, status="SOLVER_VERIFIED")):
            raise RuntimeError("incomplete module accepted as verified")
        if code == 1:
            differences = [(e["name"], o["observation_path"]) for e in entries
                           for o in e["observations"] if o["status"] == "NOT_EQUIVALENT"]
            if differences != [("advance", ["playing"]), ("queuePreview", [0])]:
                raise RuntimeError(differences)
        (folder / f"{case}.json").write_text(json.dumps(report, indent=2) + "\n")
        print(f'{case:20} {report["status"]:16} {report["duration_ms"]:8.2f} ms   {expected}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", action="store_true")
    parser.add_argument("--output", type=Path, help="fresh directory for full JSON evidence and emitted modules")
    args = parser.parse_args()
    cli = root / "target" / ("release" if args.release else "debug") / "parity"
    if args.output:
        args.output.mkdir()
    timings = {}
    with tempfile.TemporaryDirectory() as tmp:
        folder = (args.output or Path(tmp)).resolve()
        compile_modules(folder)
        check_build(cli, folder)
        settings = (here / "settings.ts.fixture").relative_to(root)
        for path, functions in [*modules.items(), (settings, ["selectLimit"])]:
            for name in functions:
                for case in ("emitted", "rewrites", "regressions"):
                    if path == settings and case == "emitted":
                        continue
                    candidate = (folder / path).with_suffix(".js") if case == "emitted" else (here / f"{case}.ts.fixture").relative_to(root)
                    report = compare(cli, path, candidate, name, case)
                    if args.output:
                        (folder / f"{name}-{case}.json").write_text(json.dumps(report, indent=2) + "\n")
                    timings.setdefault(case, []).append(report["duration_ms"])
                    print(f'{name:20} {case:12} {report["status"]:16} {report["duration_ms"]:8.2f} ms')
    for case, values in timings.items():
        print(f"{case}   {len(values)} checks   median {median(values):.2f} ms")


if __name__ == "__main__":
    main()
