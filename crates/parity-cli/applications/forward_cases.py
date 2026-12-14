from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess


FLAG = "--assume-local-esm"
PROVIDER = "export function guard(value: unknown){return Array.isArray(value)}"
DIRECT = "export function view({value:x}){return Array.isArray(x) && Array.isArray(x)}"
WRAPPED = "import {guard as test} from './guard';\n" + DIRECT.replace("Array.isArray", "test")


def check_array_forward(cli, folder, validator, emission):
    base = folder / "forward"
    roots = [base / k / "source" for k in ("before", "after")]
    for path, text in zip(roots, [DIRECT, WRAPPED], strict=True):
        path.mkdir(parents=True)
        (path / "guard.ts").write_text(PROVIDER)
        (path / "view.ts").write_text(text)
        project = path.parent / "config.json"
        project.write_text(json.dumps({"files": ["source/guard.ts", "source/view.ts"],
                                       "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", project], timeout=60, check=True)

    def compare(options, verified=False, reverse=False):
        sources = roots[::-1] if reverse else roots
        proc = subprocess.run([cli, "emission", "--runtime", *options, *sources], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        validator.validate(report)
        if not options:
            if (proc.returncode != 1 or report["evidence_kind"] != "runtime_loading_replay"
                    or report["changes"][0]["replay"]["denied"] != "./guard"):
                raise RuntimeError("Expected observable loading under default assumptions")
            return report
        if (proc.returncode, report["status"]) != ((0, "PROVEN_EQUIVALENT") if verified else (2, "UNSUPPORTED")):
            raise RuntimeError(report)
        return report

    compare([])
    compare(["--assume-array-intrinsics"])
    full = [FLAG, "--assume-string-intrinsics=unicode-17", "--assume-data-props",
            "--assume-global-undefined", "--assume-array-intrinsics"]
    before, after = [(path.parent / "out/view.js").read_bytes() for path in roots]
    provider = (roots[1].parent / "out/guard.js").read_bytes()
    for flags, reverse in [([FLAG], False), (full, True)]:
        report = compare(flags, True, reverse)
        row, = report["changes"]
        evidence = row["array_forward"]
        if (report["coverage"]["array_forward_equivalence"] != 1 or evidence["helper_side"] != int(not reverse)
                or evidence["provider_sha256"] != hashlib.sha256(provider).hexdigest()
                or evidence["provider"] != "guard.js" or len(evidence["sites"]) != 2
                or row["canonical_sha256"] != hashlib.sha256(before).hexdigest()
                or not provider[slice(*evidence["declaration"])].startswith(b"function guard(")
                or not after[slice(*evidence["import"])].startswith(b"import { guard as test }")):
            raise RuntimeError(row)
        for site in evidence["sites"]:
            if (before[slice(*site["direct_call"])] != b"Array.isArray(x)"
                    or after[slice(*site["helper_call"])] != b"test(x)"
                    or before[slice(*site["direct_parameter"])] != b"x"
                    or after[slice(*site["helper_parameter"])] != b"x"):
                raise RuntimeError(site)
    for key in ("assume_local_esm", "provider_sha256", "sites", "array_forward_rule", "array_forward_scan",
                "assumptions", "coverage", "semantic_model"):
        altered = deepcopy(report)
        if key in ("provider_sha256", "sites"):
            del altered["changes"][0]["array_forward"][key]
        elif key == "assumptions":
            altered[key].pop()
        elif key == "coverage":
            altered[key]["array_forward_equivalence"] = 0
        elif key == "semantic_model":
            altered[key] = altered[key].removesuffix("+local-esm-v1")
        else:
            del altered[key]
        if validator.is_valid(altered):
            raise RuntimeError(f"Accepted incomplete forwarding evidence for {key}")

    (roots[0] / "guard.ts").write_text("export {};")
    partial = compare([FLAG])
    if partial["coverage"]["array_forward_equivalence"] != 1 or partial["coverage"]["unresolved"] != 1:
        raise RuntimeError(partial)
    (roots[1] / "guard.ts").write_text(PROVIDER.replace("return ", "return !"))
    changed = compare([FLAG])
    if changed["coverage"]["array_forward_equivalence"] != 0:
        raise RuntimeError("Forwarding evidence survived a provider mutation")
    script = Path(__file__).with_name("forward.js.fixture").read_text()
    for engine in ("node", "bun"):
        subprocess.run([engine, "-e", script], check=True, timeout=30)
    print("Checked local ESM forwarding, provider invalidation and lookup order on Node and Bun")
