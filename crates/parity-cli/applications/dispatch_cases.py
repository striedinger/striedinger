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

    check_exec_override(compare, roots)


COERCION = """
const old = RegExp.prototype.exec;
const steps = [];
const x = {toString() {steps.push("coerce"); throw x}};
try {
    RegExp.prototype.exec = function (value) {steps.push(typeof value); return null};
    /a/.test("a");
    /a/.exec(x);
    /a/.test(x);
} catch (error) {
    if (error === x) steps.push("throw");
} finally {
    RegExp.prototype.exec = old;
}
if (steps.join() !== "string,object,coerce,throw") throw new Error(steps.join());
"""


EXEC_DRIVER = """
const standard = RegExp.prototype.exec;
const unicode = Object.getOwnPropertyDescriptor(RegExp.prototype, "unicode").get;
const off = {}, on = {};
let result;
try {
    RegExp.prototype.exec = function (value) {
        if (arguments.length !== 1 || value !== "a") throw new TypeError();
        throw unicode.call(this) ? on : off;
    };
    words("a");
} catch (error) {
    result = error === on ? 1 : error === off ? 0 : -1;
} finally {
    RegExp.prototype.exec = standard;
}
console.log(result);
"""


def check_exec_override(compare, objects):
    for engine in ("node", "bun"):
        subprocess.run([engine, "--input-type=module", "-e", COERCION], check=True, timeout=10)
    sources = {
        "test.mjs": "export function words(x) { if (!/a/.test(x)) return 0; return 1 }",
        "exec.mjs": "export function words(x) { return /a/.exec(x) === null }",
        "forward.mjs": "const r=/a/; function test(y) { return r.test(y) } export function words(x) { return test(x) }"
    }
    roots = [sources, {key: text.replace("/a/", "/a/u") for key, text in sources.items()}]
    for index, files in enumerate(roots):
        for text in files.values():
            for engine in ("node", "bun"):
                observed = subprocess.check_output([engine, "--input-type=module", "-e", text + EXEC_DRIVER], timeout=10)
                if int(observed) != index:
                    raise RuntimeError((engine, index, observed))
    for index, pair in enumerate((roots, roots[::-1])):
        report = compare(pair, 1)
        if report["dispatch_replay"]["confirmed_exports"] != len(sources):
            raise RuntimeError("Incomplete exec replay")
        for row in report["changes"]:
            replay = row["replay"]
            method = "exec" if row["runtime_path"] == "exec.mjs" else "test"
            if (replay["mode"] != "exec_override" or replay["methods"] != [method]
                    or [site["unicode"] for site in replay["sites"]] != [bool(index), not index]):
                raise RuntimeError(row)
    for change in ("missing", "mode", "method", "domain", "version"):
        bad = deepcopy(report)
        receipt = bad["dispatch_replay"]
        witness = bad["changes"][0]["replay"]
        if change == "missing":
            del witness["mode"]
        elif change == "mode":
            witness["mode"] = "own_methods"
        elif change == "method":
            witness["methods"] = ["replace"]
        elif change == "domain":
            receipt["input_domain"] = "standard realm"
        else:
            receipt["schema_version"] = "parity.dispatch-replay.v1"
        try:
            verify_results(bad, 1)
        except (ValidationError, ValueError):
            continue
        raise RuntimeError(change)
    mixed = compare([{**a, **b} for a, b in zip(roots, objects, strict=True)], 1)
    if [row["replay"]["mode"] for row in mixed["changes"]].count("exec_override") != len(sources):
        raise RuntimeError("Lost a dispatch mode")
    for flag in ("--assume-regexp-intrinsics", "--assume-string-intrinsics"):
        direct = [{k: v for k, v in tree.items() if k != "forward.mjs"} for tree in roots]
        verified = compare(direct, 0, flag)
        if "dispatch_replay" in verified or verified["coverage"]["regexp_equivalence"] != 2:
            raise RuntimeError("Override leaked into standard RegExp profile")
