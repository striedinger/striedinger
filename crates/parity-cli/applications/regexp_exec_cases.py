from copy import deepcopy
import hashlib
from itertools import count
import json
from pathlib import Path
import subprocess

from jsonschema import ValidationError

from pr_gate import verify_results
from regexp_get_cases import check_regexp_get


PROOF = Path(__file__).resolve().parents[2] / "parity-core/proofs/RegExpExec.lean"
PIN = "b22253bc7fb667f6430359f8babe38189a9cb378a3cc2563475a808104d814af"
CALLS = {
    "test": "/z/gFLAG.test(t)",
    "exec": "/z/gFLAG.exec(t)",
    "replace": "t.replace(/z/gFLAG, 'q')",
    "replaceAll": "t.replaceAll(/z/gFLAG, () => 'q')",
    "match": "t.match(/z/gFLAG)",
    "matchAll": "t.matchAll(/z/gFLAG).next()",
    "split": "t.split(/z/gFLAG)",
    "search": "t.search(/z/gFLAG)",
}
DRIVER = """
const original = RegExp.prototype.exec;
const read = Object.getOwnPropertyDescriptor(RegExp.prototype, "unicode").get;
const tokens = [{}, {}];
const observations = [];
try {
    RegExp.prototype.exec = function (value) {
        if (arguments.length !== 1 || value !== "A") throw new TypeError();
        throw tokens[Number(read.call(this))];
    };
    for (const fn of functions) {
        try {fn("a", "a"); observations.push(-2)}
        catch (error) {observations.push(tokens.indexOf(error))}
    }
} finally {RegExp.prototype.exec = original}
console.log(JSON.stringify(observations));
"""


def check_theorems():
    source = PROOF.read_bytes()
    if hashlib.sha256(source).hexdigest() != PIN:
        raise ValueError("Changed RegExpExec model")
    result = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=source,
                            capture_output=True, timeout=20, check=True)
    expected = [f"'Parity.Dispatch.{key}' does not depend on any axioms"
                for key in ("escapedExactly", "distinguished")]
    if result.stderr or result.stdout.decode().splitlines() != expected:
        raise RuntimeError("Unaudited RegExpExec proof dependencies")


def pair(unicode):
    files = {"leaf.mjs": "export const marker = 1;",
             "outer.mjs": 'import {marker} from "./leaf.mjs"; export function value(){return marker}'}
    for name, expression in CALLS.items():
        files[name + ".mjs"] = ('import {value} from "./outer.mjs"; export function inspect(x,y) {'
                               'const t=y.trimStart().toUpperCase(); if(!t)return value(); return '
                               + expression.replace("FLAG", "u" if unicode else "") + ';}')
    return files


def tamper(report, method="regexp_exec_replay"):
    for change in ("missing", "worker", "input", "tokens", "dependency", "reused", "root", "profile", "span"):
        bad = deepcopy(report)
        replay = bad["changes"][0]["replay"]
        receipt = bad[method]
        if change == "missing":
            del bad[method]
        elif change == "worker":
            receipt["worker_sha256"] = "0" * 64
        elif change == "input":
            replay["inputs"][0] = "b"
        elif change == "tokens":
            replay["escaped_unicode"].reverse()
        elif change == "dependency":
            replay["dependencies"][0]["sha256"] = "0" * 64
        elif change == "reused":
            replay["dependencies"].append(replay["dependencies"][0])
        elif change == "root":
            bad["changes"][0]["emitted_sha256"][0] = "0" * 64
        elif change == "profile":
            bad["semantic_model"] = "isolated-esm-regexp-v1"
        else:
            replay["sites"][0]["operation" if method == "regexp_get_replay" else "call"].reverse()
        encoded = json.dumps(bad["changes"], sort_keys=True, separators=(",", ":")).encode()
        receipt["witnesses_sha256"] = hashlib.sha256(encoded).hexdigest()
        try:
            verify_results(bad, 1)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(f"Accepted edited {method} evidence {change}")


def check_regexp_exec(cli, folder):
    check_theorems()
    counter = count()

    def run(trees, expected, *flags):
        index = next(counter)
        roots = [folder / "regexp-exec" / str(index) / str(i) for i in range(2)]
        for root, files in zip(roots, trees, strict=True):
            root.mkdir(parents=True)
            for path, source in files.items():
                (root / path).write_text(source)
        result = subprocess.run([cli, "emission", "--runtime", *flags, *roots], capture_output=True, timeout=45)
        report = json.loads(result.stdout)
        verify_results(report, result.returncode)
        if expected != result.returncode:
            raise RuntimeError((expected, result.returncode, report["coverage"]))
        return report, roots

    check_regexp_get(run, tamper)
    trees = [pair(False), pair(True)]
    for reverse in (False, True):
        report, roots = run(trees[::-1] if reverse else trees, 1)
        if (report["evidence_kind"] != "runtime_regexp_exec_replay"
                or report["regexp_exec_replay"]["confirmed_exports"] != len(CALLS)):
            raise RuntimeError(report["coverage"])
        for row in report["changes"]:
            witness = row["replay"]
            if (row["runtime_path"] != witness["method"] + ".mjs" or witness["inputs"] != ["a", "a"]
                    or witness["escaped_unicode"] != [reverse, not reverse] or witness["exec_argument"] != "A"
                    or [m["path"] for m in witness["dependencies"]] != ["leaf.mjs", "outer.mjs"]):
                raise RuntimeError(row)
        tamper(report)
        for side, root in enumerate(roots):
            imports = [f'import {{inspect as fn{i}}} from "./{name}.mjs";' for i, name in enumerate(CALLS)]
            program = "\n".join(imports) + "\nconst functions=[" + ",".join(f"fn{i}" for i in range(len(CALLS))) + "];\n" + DRIVER
            for command in (["node", "--permission", f"--allow-fs-read={root}", "--input-type=module", "-"],
                            ["bun", "--no-install", "-"]):
                out = subprocess.check_output(command, cwd=root, input=program, text=True, timeout=10)
                if json.loads(out) != [side ^ reverse] * len(CALLS):
                    raise RuntimeError((command, out))
    dispatch_cases = [
        "return t.matchAll(/z/gFLAG)",
        "return t.split(/z/gFLAG,0)",
        "return t.replaceAll(/z/FLAG,'')",
        "return t.matchAll(/z/FLAG).next()",
        "return /z/FLAG.test({toString(){throw t}})",
        "return false && t.match(/z/FLAG)",
        "try { return t.search(/z/FLAG) } catch {return 1}",
        "return /z/FLAG.exec(new String(t))",
    ]
    accessor = [{str(j)+".mjs": 'import {value} from "./outer.mjs"; export function f(x){const t=x.trim();'
                    + body.replace("FLAG", flag) + '}' for j, body in enumerate(dispatch_cases)} for flag in ("", "u")]
    mixed = [{**a, **b} for a, b in zip(trees, accessor, strict=True)]
    report, _ = run(mixed, 2)
    observed = {row["runtime_path"] for row in report["changes"] if row["method"] == "regexp_get_replay"}
    if (report["coverage"]["different"] != len(CALLS) + 6 or report["coverage"]["unresolved"] != 2
            or observed != {f"{j}.mjs" for j in (0, 1, 2, 3, 4, 7)}):
        raise RuntimeError(report["coverage"])
    for dep, method in (
        ("export const marker = 2;", None),
        ("export const marker = work();", None),
        ("import {value} from './outer.mjs';export const marker = 1;", "loading_replay"),
        ("export const missing = 1;", "namespace_replay"),
    ):
        report, _ = run([trees[0], {**trees[1], "leaf.mjs": dep}], 2)
        differences = [(r["runtime_path"], r["method"]) for r in report["changes"] if r["status"] == "NOT_EQUIVALENT"]
        expected = [("leaf.mjs", method)] if method else []
        if differences != expected or "regexp_exec_replay" in report:
            raise RuntimeError((dep, differences))
    broken = [{**t, "leaf.mjs": "export const missing = 1;"} for t in trees]
    report, _ = run(broken, 2)
    if report["regexp_exec_replay"]["status"] != "INCONCLUSIVE":
        raise RuntimeError("Missing ESM binding was accepted")
    active = [{**t, "leaf.mjs": "export const marker = work();"} for t in trees]
    report, _ = run(active, 2)
    if "regexp_exec_replay" in report or report["coverage"]["unresolved"] != len(CALLS):
        raise RuntimeError("Active initialization received replay credit")
    overflow = [{"outer.mjs": t["outer.mjs"], "leaf.mjs": t["leaf.mjs"],
                 **{f"work{i:02}.mjs": t["search.mjs"] for i in range(65)}} for t in trees]
    report, _ = run(overflow, 2)
    if (report["coverage"]["unresolved"] != 1 or report["coverage"]["different"] != 64
            or report["regexp_exec_replay"]["confirmed_exports"] != 64):
        raise RuntimeError("Replay limit failed to block partial coverage")
    for flag in ("--assume-regexp-intrinsics", "--assume-string-intrinsics"):
        report, _ = run(trees, 2, flag)
        if "regexp_exec_replay" in report:
            raise RuntimeError("Override escaped default policy")
    print("Checked two Lean theorems and eight RegExpExec entry paths on Node and Bun, transitive linkage, lazy dispatch and tampering")
