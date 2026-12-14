from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from static_render_cases import check_fixture_markup


def check_mapped_returns(cli, folder, validator, proof_validator, emission):
    roots = [folder / "mapped" / name / "source" for name in ("before", "after")]
    data = []
    for side, root in enumerate(roots):
        root.mkdir(parents=True)
        role = 'aria-live="polite"' if side else 'role="status"'
        view = ('const rows = [0,1,2,3]; export function View({label}){ return <div aria-label={label} '
                + role + '>{rows.map(function cell(x){return <div key={x}><span/><span/></div>})}</div> }')
        nested = view.replace("rows", "nested").replace("View", "WithStatuses").replace("[0,1,2,3]", "[1,2]")
        nested = nested.replace("<span/>", '<span role="status"/>', 1)
        (root / "view.tsx").write_text(view + "\n" + nested)
        (root / "escape.tsx").write_text(view.replace("export function", "publish(rows);export function"))
        (root / "throw.tsx").write_text(view.replace("cell(x){", "cell(x){throw Error();"))
        project = root.parent / "config.json"
        project.write_text(json.dumps({"files": ["source/view.tsx"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", project], check=True, timeout=60)
        data.append((root.parent / "out/view.js").read_bytes())

    def run(options, expected, schema):
        proc = subprocess.run([cli, *options, *roots], capture_output=True, timeout=90)
        report = json.loads(proc.stdout)
        schema.validate(report)
        if (proc.returncode, report["status"]) != expected:
            raise RuntimeError(report)
        return report

    result = run(["emission", "--runtime"], (2, "UNSUPPORTED"), validator)
    check_fixture_markup(result, roots, 1)
    section = result["mapped_returns"]
    pair, nested_pair = section["pairs"]
    if nested_pair["witness"]["query"] != "status" or nested_pair["witness"]["matches"] != [3, 2]:
        raise RuntimeError(nested_pair)
    witness = pair["witness"]
    file = result["host_changes"]["files"][pair["file"]]
    if (file["runtime_path"] != "view.js" or result["coverage"]["unresolved"] != 2
            or witness["query"] != "status" or witness["matches"] != [1, 0]
            or witness["props"] != {"label": "sample"}):
        raise RuntimeError(section)
    visits = result["visit_checks"]["pairs"][pair["visit_pair"]]["check"]["observation"]
    if visits["visits"] != [4, 4] or {"role": "status", "matches": [1, 0]} not in visits["counts"]:
        raise RuntimeError(visits)
    driver = Path(__file__).with_name("mapped.js.fixture").read_text()
    testing_library = subprocess.check_output(
        ["node", "-p", "require.resolve('@testing-library/react')"], text=True, timeout=10)
    for i, code in enumerate(data):
        view = witness["sides"][i]
        if (hashlib.sha256(code).hexdigest() != file["emitted_sha256"][i]
                or not code[slice(*view["callback"])].startswith(b"function cell(")
                or not code[slice(*view["returned"])].startswith(b"return ")
                or not code[slice(*view["mapping"])].startswith(b"rows.map(")
                or json.loads(code[slice(*view["initializer"])]) != view["keys"]):
            raise RuntimeError(view)
        args = json.dumps({"witness": witness, "side": i})
        subprocess.run(["node", "--input-type=module", "-", args], check=True, timeout=20, text=True,
                       cwd=Path(testing_library.strip()).parent, input=code.decode() + driver)

    artifact = folder / "mapped.lean"
    expected = (1, "NOT_EQUIVALENT")
    proof = run(["prove-hosts", "--emit-lean", artifact], expected, proof_validator)
    verified = run(["prove-hosts", "--check-lean", artifact], expected, proof_validator)
    if (proof["binding"]["mapped_returns"] != section or proof["proof_artifact"]["mapped_theorems"] != 2
            or verified["binding_sha256"] != proof["binding_sha256"] or "theorem mapped0" not in artifact.read_text()):
        raise RuntimeError(proof)
    artifact.write_text(artifact.read_text().replace(" 1 0 := ⟨rfl", " 1 1 := ⟨rfl"))
    rejected = run(["prove-hosts", "--check-lean", artifact], (2, "INCONCLUSIVE"), proof_validator)
    if "proof_checking_ms" in rejected or "regenerated" not in rejected["diagnostic"]:
        raise RuntimeError(rejected)
    for key in ("rule", "matches", "keys", "props", "mapped_theorems", "mapped_returns", "visit_checks"):
        is_proof = key in ("mapped_theorems", "mapped_returns")
        invalid = deepcopy(proof if is_proof else result)
        if key == "mapped_theorems":
            del invalid["proof_artifact"][key]
        elif key == "mapped_returns":
            del invalid["binding"][key]
        elif key == "visit_checks":
            del invalid[key]
        elif key == "rule":
            del invalid["mapped_returns"][key]
        else:
            changed = invalid["mapped_returns"]["pairs"][0]["witness"]
            if key == "keys":
                changed["sides"][0]["keys"] = [0, 0]
            elif key == "matches":
                changed[key] = [1, 1]
            else:
                del changed[key]
        if (proof_validator if is_proof else validator).is_valid(invalid):
            raise RuntimeError(f"Accepted incomplete mapped evidence for {key}")
    print("Checked direct mapped returns, React DOM role counts, Lean replay and artifact tampering")
