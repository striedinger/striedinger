from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess


MODULE = """const label = "😀";
function visit(receiver, depth) {
    if (depth) visit(receiver, depth - 1);
    write(receiver, depth);
}
function write(receiver, depth) {
    receiver.push(depth);
}
export function start(receiver, depth) {
    visit(receiver, depth);
    return label;
}"""


def check_discarded_returns(cli, folder, validator, emission):
    changed = MODULE.replace(";\n}", ";\n    return receiver;\n}", 2)
    roots = [folder / "discard" / name / "source" for name in ("before", "after")]
    outputs = []
    driver = Path(__file__).with_name("discard.js.fixture").read_bytes()
    for source, root in zip((MODULE, changed), roots, strict=True):
        root.mkdir(parents=True)
        (root / "entry.mts").write_text(source)
        config = root.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        code = (root.parent / "out/entry.mjs").read_bytes()
        outputs.append(code)
        test = root.parent / "test.mjs"
        test.write_bytes(code + b"\n" + driver)
        for engine in ("node", "bun"):
            subprocess.run([engine, test], check=True, timeout=20)

    def compare(paths, expected):
        proc = subprocess.run([cli, "emission", "--runtime", *paths], capture_output=True, timeout=60)
        result = json.loads(proc.stdout)
        validator.validate(result)
        if (proc.returncode, result["status"]) != expected:
            raise RuntimeError(result)
        return result

    for reverse in (False, True):
        result = compare(roots[::-1] if reverse else roots, (0, "PROVEN_EQUIVALENT"))
        row, = result["changes"]
        side = row["discard"]["return_side"]
        helpers = row["discard"]["helpers"]
        if (row["method"] != "discarded_returns" or result["coverage"]["discarded_returns"] != 1
                or result["evidence_kind"] != "runtime_discarded_returns" or side != int(not reverse)
                or [h["name"] for h in helpers] != ["visit", "write"]):
            raise RuntimeError(row)
        for i, code in enumerate(outputs[::-1] if reverse else outputs):
            if hashlib.sha256(code).hexdigest() != row["emitted_sha256"][i]:
                raise RuntimeError("Unbound emitted bytes")
            canonical = bytearray(code)
            for helper in reversed(helpers):
                sites = helper["sides"][i]
                expected_calls = 2 if helper["name"] == "visit" else 1
                if (code[slice(*sites["binding"])] != helper["name"].encode()
                        or code[slice(*sites["parameter"])] != b"receiver"
                        or len(sites["calls"]) != expected_calls
                        or any(not code[slice(*call)].startswith(helper["name"].encode() + b"(")
                               for call in sites["calls"])):
                    raise RuntimeError(helper)
                if i == side:
                    span = slice(*helper["erased"])
                    if code[span].strip() != b"return receiver;":
                        raise RuntimeError(helper)
                    del canonical[span]
            if canonical != outputs[0] or hashlib.sha256(canonical).hexdigest() != row["canonical_sha256"]:
                raise RuntimeError("Discarded return reconstruction failed")

    for path in (("discard_rule",), ("coverage", "discarded_returns"), ("changes", 0, "discard"),
                 ("changes", 0, "discard", "helpers", 0, "sides", 0, "calls")):
        altered = deepcopy(result)
        target = altered
        for key in path[:-1]:
            target = target[key]
        del target[path[-1]]
        if validator.is_valid(altered):
            raise RuntimeError(f"Missing evidence accepted at {path}")
    for source, root in zip((MODULE, changed), roots, strict=True):
        (root / "entry.mts").write_text(source + "\nexport { write as exposed };")
    blocked = compare(roots, (2, "UNSUPPORTED"))
    if "discard_rule" in blocked or blocked["coverage"]["unresolved"] != 1:
        raise RuntimeError(blocked)
    print("Checked discarded returns, recursive effect order, thrown identities and export rejection on Node and Bun")
