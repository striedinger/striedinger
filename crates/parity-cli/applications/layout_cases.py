from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess


DIRECT = """export const marker = "😀";
export function read({items: [value = "fallback"]}, receiver) {
    return receiver.read(value);
}"""
SPLIT = DIRECT.replace('"]}', '",],}').replace("receiver.read", "receiver\n        .read")


def check_layout(cli, folder, validator, emission):
    roots = [folder / "layout" / name / "source" for name in ("before", "after")]
    outputs = []
    for source, root in zip([DIRECT, SPLIT], roots, strict=True):
        root.mkdir(parents=True)
        (root / "entry.mts").write_text(source)
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        outputs.append((root.parent / "out/entry.mjs").read_bytes())

    def compare(paths, expect):
        proc = subprocess.run([cli, "emission", "--runtime", *paths], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        validator.validate(report)
        if (proc.returncode, report["status"]) != expect:
            raise RuntimeError(report)
        return report

    driver = Path(__file__).with_name("layout.js.fixture").read_bytes()
    for reverse in (False, True):
        report = compare(roots[::-1] if reverse else roots, (0, "PROVEN_EQUIVALENT"))
        row, = report["changes"]
        if (row["method"] != "layout_identity" or report["coverage"]["layout_identity"] != 1
                or report["evidence_kind"] != "runtime_syntax_identity"):
            raise RuntimeError(report)
        for i, code in enumerate(outputs[::-1] if reverse else outputs):
            canonical = bytearray(code)
            edits = row["layout"]["edits"][i]
            expected = ["array_comma", "object_comma", "member_break"] if code == outputs[1] else []
            if [e["kind"] for e in edits] != expected:
                raise RuntimeError(row)
            for edit in reversed(edits):
                start, end = edit["span"]
                if code[start:end] not in (b",", b"\n        "):
                    raise RuntimeError("Incorrect layout span")
                del canonical[start:end]
            if (canonical != outputs[0] or hashlib.sha256(canonical).hexdigest() != row["canonical_sha256"]
                    or hashlib.sha256(code).hexdigest() != row["emitted_sha256"][i]):
                raise RuntimeError("Incorrect canonical bytes")
            if not reverse:
                for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
                    subprocess.run(engine, input=code + driver, check=True, timeout=10)
    for key in ("layout", "coverage", "model", "edits", "method", "evidence_kind", "semantic_model"):
        invalid = deepcopy(report)
        change = invalid["changes"][0]
        if key == "coverage":
            del invalid[key]["layout_identity"]
        elif key in ("model", "edits"):
            del change["layout"][key]
        elif key == "method":
            change["method"] = "comment_identity"
        elif key == "layout":
            del change["layout"]
        elif key == "semantic_model":
            invalid[key] = "isolated-esm-runtime-v2"
        else:
            invalid[key] = "runtime_binding_identity"
        if validator.is_valid(invalid):
            raise RuntimeError(f"Incomplete layout evidence accepted for {key}")
    for mutation in (SPLIT.replace(",]", ",,]"), SPLIT.replace(".read", ".write"),
                     SPLIT.replace("return receiver", "return\n    receiver")):
        (roots[1] / "entry.mts").write_text(mutation)
        blocked = compare(roots, (2, "UNSUPPORTED"))
        if blocked["coverage"].get("layout_identity") or blocked["coverage"]["unresolved"] != 1:
            raise RuntimeError(blocked)
    print("Checked layout evidence, iterator closure, getter order and abrupt completion on Node and Bun")
