import hashlib
import json
from pathlib import Path
import subprocess


PROOF = Path(__file__).resolve().parents[2] / "parity-core/proofs/RegExpGet.lean"
PIN = "7054208a196fff7a6c2d03277f38b8eac3a88e937853b10a09e19bec6aa39a1a"
READS = {
    "before": ("test", "/z/FLAG.test(fail())"),
    "computed": ("exec", "p['exec'](...fail())"),
    "optional": ("test", "p?.test(fail())"),
    "zero": ("exec", "p.exec"),
    "helper": ("exec", "read(p)"),
    "local": ("test", "normalize(x).length === 1 && p.test"),
    "match": ("symbol_match", "x.match(p)"),
    "lazy": ("symbol_match", "x.matchAll(p)"),
    "replaceAll": ("symbol_match", "x.replaceAll(p, '')"),
    "replace": ("symbol_replace", "x.replace(p, () => fail())"),
    "search": ("symbol_search", "x.search(p)"),
    "split": ("symbol_split", "x.split(p, 0)"),
    "nested": ("test", "x.replace(p, /z/FLAG.test(fail()))"),
}
STOPS = {
    "arguments": "x.replace(p, fail())",
    "caught": "(() => {try {return p.test} catch {return true}})()",
    "unreachable": "x || p.test",
    "shadow": "((p) => p.test)(x)",
    "tdz": "(() => {return r.test; const r = /z/FLAG})()",
    "early": "fail() || p.exec",
    "first": "/fixed/.test(x) || p.test",
}
DRIVER = """
const proto = RegExp.prototype;
const read = Object.getOwnPropertyDescriptor(proto, "unicode").get;
const keys = {symbol_match:Symbol.match, symbol_search:Symbol.search, symbol_replace:Symbol.replace,
              symbol_split:Symbol.split, test:"test", exec:"exec"};
const tokens = [{}, {}];
const output = [];
for (const [fn, property, args] of cases) {
    const key = keys[property];
    const saved = Object.getOwnPropertyDescriptor(proto, key);
    try {
        Object.defineProperty(proto, key, {configurable:true, get(){throw tokens[Number(read.call(this))]}});
        fn(...args);
        output.push(-2);
    } catch (error) {output.push(tokens.indexOf(error))}
    finally {Object.defineProperty(proto, key, saved)}
}
console.log(JSON.stringify(output));
"""


def check_proof():
    source = PROOF.read_bytes()
    if hashlib.sha256(source).hexdigest() != PIN:
        raise ValueError("Changed RegExp property model")
    result = subprocess.run(["lean", "-M2048", "-T200000", "--stdin"], input=source,
                            capture_output=True, timeout=20, check=True)
    expected = [f"'Parity.RegExpGet.{key}' does not depend on any axioms"
                for key in ("beforeArgs", "symbolAfterArgs", "reached", "distinguished")]
    if result.stderr or result.stdout.decode().splitlines() != expected:
        raise RuntimeError("Unaudited RegExp property proof dependencies")


def tree(flag, expressions):
    files = {"dep.mjs": "export const marker=1;"}
    for name, expression in expressions.items():
        params = "" if name == "zero" else "x=fail()"
        source = ('import {marker} from "./dep.mjs"; function fail(){throw marker} '
                  'function normalize(x){if(x)return x.trim();return ""} function read(p){return p.exec} '
                  'export function check(' + params + '){const p=/z/FLAG;return ' + expression + '}')
        files[name + ".mjs"] = source.replace("FLAG", flag)
    return files


def oracle(root, expected):
    imports, cases = [], []
    for i, (name, (prop, _)) in enumerate(READS.items()):
        imports.append(f'import {{check as f{i}}} from "./{name}.mjs";')
        args = [] if name == "zero" else ["a"]
        cases.append(f'[f{i},"{prop}",{json.dumps(args)}]')
    program = "\n".join(imports) + "\nconst cases=[" + ",".join(cases) + "];\n" + DRIVER
    for command in (["node", "--permission", f"--allow-fs-read={root}", "--input-type=module", "-"],
                    ["bun", "--no-install", "-"]):
        out = subprocess.check_output(command, cwd=root, input=program, text=True, timeout=10)
        if json.loads(out) != [expected] * len(cases):
            raise RuntimeError((command, out))


def check_regexp_get(run, tamper):
    check_proof()
    trees = [tree(flag, {name: expr for name, (_, expr) in READS.items()}) for flag in ("", "u")]
    for reverse in (False, True):
        report, roots = run(trees[::-1] if reverse else trees, 1)
        if (report["evidence_kind"] != "runtime_regexp_get_replay"
                or report["regexp_get_replay"]["confirmed_exports"] != len(READS)):
            raise RuntimeError(report["coverage"])
        for row in report["changes"]:
            name = row["runtime_path"].removesuffix(".mjs")
            witness = row["replay"]
            if (witness["property"] != READS[name][0] or witness["escaped_unicode"] != [reverse, not reverse]
                    or witness["inputs"] != ([] if name == "zero" else ["a"])
                    or [m["path"] for m in witness["dependencies"]] != ["dep.mjs"]
                    or witness["abstract_rule"]["sha256"] != PIN):
                raise RuntimeError(row)
        tamper(report, "regexp_get_replay")
        for side, root in enumerate(roots):
            oracle(root, side ^ reverse)
    report, _ = run([tree(flag, STOPS) for flag in ("", "u")], 2)
    if report["coverage"]["unresolved"] != len(STOPS) or "regexp_get_replay" in report:
        raise RuntimeError(report["coverage"])
    report, _ = run([{**t, "dep.mjs": "export const wrong=1;"} for t in trees], 2)
    if report["regexp_get_replay"]["status"] != "INCONCLUSIVE" or report["coverage"]["different"]:
        raise RuntimeError("Link failure counted as a witness")
    for flag in ("--assume-regexp-intrinsics", "--assume-string-intrinsics"):
        report, _ = run(trees, 2, flag)
        if "regexp_get_replay" in report:
            raise RuntimeError("Getter escaped default policy")
    print("Checked four Lean theorems, 13 access paths on Node and Bun, ordering, link failure and tampering")
