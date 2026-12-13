import hashlib
import json
from pathlib import Path
import subprocess

from jsonschema import Draft202012Validator


here = Path(__file__).resolve().parent


def check_props(cli, folder):
    base = folder / "prop-bindings"
    validator = Draft202012Validator(json.loads((here.parent / "changes.schema.json").read_text()))
    files = []
    for side, expr, guard in [
        ("before", "x ? x : y", "a.value !== read() ? (<i />) : null"),
        ("after", "x || y", "a.value === read() ? null : (<i />)"),
        ("mutant", "x ?? y", "a.value !== read() ? (<i />) : null"),
    ]:
        directory = base / side
        directory.mkdir(parents=True)
        (directory / "logic.ts").write_text(
            f"export function select({{value:x, other:y}}: {{value:number, other:number}}) {{return {expr}}}")
        (directory / "view.tsx").write_text(
            f'export function View({{a, read}}) {{return <b title="朝">{{{guard}}}</b>}}')
        files.extend([f"{side}/logic.ts", f"{side}/view.tsx"])
    for side, code in [("after", 0), ("mutant", 1)]:
        run = subprocess.run([cli, "changes", base / "before", base / side], capture_output=True, timeout=30)
        report = json.loads(run.stdout)
        validator.validate(report)
        if run.returncode != code or validator.is_valid(dict(report, semantic_model="selector-branches-v1")):
            raise RuntimeError(report)
        entry = report["changes"][0]["obligations"][0]
        if entry["object_input"] != [{"key": "value", "binding": "x"}, {"key": "other", "binding": "y"}]:
            raise RuntimeError(entry)
        if code:
            inputs = entry["counterexamples"][0]["inputs"]
            witness, = inputs
            inputs.clear()
            if validator.is_valid(report):
                raise RuntimeError("Missing record witness accepted")
        else:
            swap = report["changes"][1]["obligations"][0]["strict_swap"]
            for name, (start, end) in zip(["before", "after"], swap["arm_ranges"], strict=True):
                arm = (base / name / "view.tsx").read_bytes()[start:end]
                if arm != b"(<i />)" or hashlib.sha256(arm).hexdigest() != swap["arm_sha256"]:
                    raise RuntimeError(swap)
            swap["null_first"] = [True, True]
            if validator.is_valid(report):
                raise RuntimeError("Unchanged branch order accepted")
            del entry["object_input"]
            swap["null_first"] = [False, True]
            if validator.is_valid(report):
                raise RuntimeError("Missing parameter map accepted")
    project = base / "tsconfig.json"
    project.write_text(json.dumps({"files": files, "compilerOptions": {
        "module": "ESNext", "target": "ESNext", "jsx": "react", "jsxFactory": "make",
        "types": [], "noCheck": True, "rootDir": ".", "outDir": "output"}}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=here.parents[2], check=True, timeout=60)
    source = [f"const witness = {json.dumps(witness)};"]
    for path in files:
        side, file = path.split("/")
        name = "select" if file == "logic.ts" else "View"
        emitted = (base / "output" / side / Path(file).with_suffix(".js")).read_text()
        source.append(emitted.replace(f"function {name}(", f"function {side}{name}("))
    source.append((here / "props.js.fixture").read_text())
    for command in [["node", "--permission", "--input-type=module", "-"], ["bun", "-"]]:
        subprocess.run(command, input="\n".join(source).encode(), check=True, timeout=8)
    print("Checked object parameter replay and strict JSX swaps on Node and Bun")
