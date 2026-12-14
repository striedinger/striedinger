from copy import deepcopy
import json
import subprocess

from jsonschema import ValidationError

from pr_gate import verify_results


DIRECT = """export function words(text) {
    return text.trim().split(/ +/g);
}"""
INDIRECT = """const expression = / +/g;
function first(x) { for (const y of x.visit(expression)) return y; }
export function words(text) { return first(text); }"""
DRIVER = """
const tokens = [Object.freeze({}), Object.freeze({})];
const value = {
    trim() {return this},
    split(pattern) {throw pattern.unicode ? tokens[1] : tokens[0]},
    visit(pattern) {throw pattern.unicode ? tokens[1] : tokens[0]}
};
try { words(value); throw new Error("missing throw"); }
catch (error) { console.log(tokens.indexOf(error)); }
"""


def check_dispatch(cli, folder):
    sequence = iter(range(32))

    def compare(sources, expected, *options):
        case = next(sequence)
        trees = []
        for index, files in enumerate(sources):
            root = folder / "dispatch" / str(case) / str(index)
            root.mkdir(parents=True)
            trees.append(root)
            for k, text in files.items():
                (root / k).write_text(text)
        proc = subprocess.run([cli, "emission", "--runtime", *options, *trees],
                              capture_output=True, timeout=45)
        report = json.loads(proc.stdout)
        verify_results(report, proc.returncode)
        if proc.returncode != expected:
            raise RuntimeError(report)
        return report

    roots = [{"first.mjs": DIRECT, "second.mjs": INDIRECT},
             {"first.mjs": DIRECT.replace("/g", "/gu"), "second.mjs": INDIRECT.replace("/g", "/gu")}]
    for side, files in enumerate(roots):
        for text in files.values():
            for engine in ("node", "bun"):
                observed = subprocess.check_output([engine, "--input-type=module", "-e", text + DRIVER], timeout=10)
                if int(observed) != side:
                    raise RuntimeError((engine, side, observed))
    for index, pair in enumerate((roots, roots[::-1])):
        report = compare(pair, 1)
        if report["evidence_kind"] != "runtime_dispatch_replay" or report["coverage"]["different"] != 2:
            raise RuntimeError(report)
        for row, methods in zip(report["changes"], (["trim", "split"], ["visit"]), strict=True):
            replay = row["replay"]
            if (replay["export"] != "words" or replay["methods"] != methods
                    or [site["unicode"] for site in replay["sites"]] != [bool(index), not index]):
                raise RuntimeError(row)
    for change in ("methods", "worker", "digest", "missing", "flag", "path", "count"):
        bad = deepcopy(report)
        receipt = bad["dispatch_replay"]
        row = bad["changes"][0]
        if change == "methods":
            row["replay"]["methods"][0] = "other"
        elif change == "worker":
            receipt["worker_sha256"] = "0" * 64
        elif change == "digest":
            row["emitted_sha256"][0] = "0" * 64
        elif change == "missing":
            del bad["dispatch_replay"]
        elif change == "flag":
            row["replay"]["sites"][0]["unicode"] = False
        elif change == "path":
            row["runtime_path"] = "another.mjs"
        else:
            receipt["confirmed_exports"] = 1
        try:
            verify_results(bad, 1)
        except (ValidationError, ValueError):
            continue
        raise RuntimeError(change)

    blocked = [
        "try {return x.apply(/ +/g)} catch {return 0}",
        "if(typeof x === 'string') return x.split(/ +/g)",
        "return x.apply(/ +/g, y); const y = 0;",
        "return x.apply(/ +/g, x.unrelated())",
        "return x.apply(/ +/g, (()=>{throw true})())",
    ]
    inputs = [{f"skip{i}.mjs": "export function f(x) {" + body.replace("/g", suffix) + "}"
               for i, body in enumerate(blocked)} for suffix in ("/g", "/gu")]
    result = compare(inputs, 2)
    if result["coverage"]["unresolved"] != len(blocked) or result["dispatch_replay"]["status"] != "INCONCLUSIVE":
        raise RuntimeError(result)
    result = compare([{**a, **b} for a, b in zip(inputs, roots, strict=True)], 2)
    if result["coverage"]["different"] != 2 or result["coverage"]["unresolved"] != len(blocked):
        raise RuntimeError(result)
    if "dispatch_replay" in compare(roots, 2, "--assume-string-intrinsics"):
        raise RuntimeError("Invalid object input under a string assumption")
