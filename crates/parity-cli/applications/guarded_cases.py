from copy import deepcopy
from hashlib import sha256
import json
import subprocess

from jsonschema import ValidationError
from pr_gate import verify_results


SOURCE = """const trace: unknown[] = [];
function render(value: string) {
  return typeof value === "string" ? value.trim() : unreachable();
}
function unreachable(): never { throw 42; }
function forward(x: string) { return render(x); }
export function checked(x: unknown) {
  if (typeof x !== "string") return null;
  return forward(x);
}
export function literal(x: unknown) { return render(`>${x}`); }
export function log() { return trace; }
"""

DRIVER = """
import {checked, literal, log} from './out/entry.mjs';
import assert from 'node:assert/strict';
const proxy = Proxy.revocable({}, {});
proxy.revoke();
for (const v of [undefined, null, true, false, 0, -0, NaN, Infinity, 1n, Symbol(),
                 new String("value"), {trim(){ throw 5 }}, [], function(){}, proxy.proxy]) {
  assert.equal(checked(v), null);
}
assert.equal(checked(" hello "), "hello");
const original = String.prototype.trim;
const token = {};
try {
  String.prototype.trim = function() {
    log().push(this);
    if (this === "throw") throw token;
    return this.length;
  };
  assert.equal(checked("😇"), 2);
  assert.throws(() => checked("throw"), error => error === token);
  assert.equal(literal({ toString(){ log().push("input"); return "a" }}), 2);
  assert.throws(() => literal(Symbol()), TypeError);
  assert.deepEqual(log(), ["😇", "throw", "input", ">a"]);
} finally { String.prototype.trim = original; }
"""


def check_guarded_calls(cli, folder, emission):
    def compare(roots, code):
        proc = subprocess.run([cli, "emission", "--runtime", *roots], timeout=60, capture_output=True)
        report = json.loads(proc.stdout)
        verify_results(report, proc.returncode)
        if code != proc.returncode:
            raise RuntimeError(report)
        return report

    roots = []
    emitted = []
    simple = SOURCE.replace('typeof value === "string" ? value.trim() : unreachable()', 'value.trim()')
    for i, text in enumerate([SOURCE, simple]):
        base = folder / "guarded" / str(i)
        root = base / "source"
        root.mkdir(parents=True)
        (root / "entry.mts").write_text(text)
        roots.append(root)
        config = base / "config.json"
        config.write_text(json.dumps({"include": ["source/*.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        emitted.append((base / "out/entry.mjs").read_bytes())
        driver = base / "caller.mjs"
        driver.write_text(DRIVER)
        for engine in ("node", "bun"):
            subprocess.run([engine, driver], check=True, timeout=15)
    for side, pair in enumerate([roots, roots[::-1]]):
        report = compare(pair, 0)
        row, = report["changes"]
        proof = row["guarded"]
        if (report["evidence_kind"] != "runtime_guarded_calls" or proof["guarded_side"] != side
                or proof["primitive"] != "string"
                or report["guarded_calls_rule"]["checked_during_emission"]):
            raise RuntimeError(report)
        for index, raw in enumerate(emitted[::1 - 2 * side]):
            start, end = proof["selected"][index]
            kinds = {call["origin"]["kind"] for call in proof["sides"][index]["calls"]}
            if (sha256(raw).hexdigest() != row["emitted_sha256"][index] or raw[start:end] != b"value.trim()"
                    or kinds != {"guard", "literal", "forward"}):
                raise RuntimeError(proof)

    for kind in ["side", "rule", "tag", "missing", "guard", "argument", "hash", "scope"]:
        bad = deepcopy(report)
        row = bad["changes"][0]
        proof = row["guarded"]
        calls = proof["sides"][0]["calls"]
        if kind == "side":
            proof["guarded_side"] = 0
        elif kind == "rule":
            bad["guarded_calls_rule"]["sha256"] = "0" * 64
        elif kind == "tag":
            proof["primitive"] = "number"
        elif kind == "missing":
            calls.pop()
        elif kind == "guard":
            next(c for c in calls if c["origin"]["kind"] == "guard")["origin"]["test"][0] += 1
        elif kind == "argument":
            calls[0]["index"] += 1
        elif kind == "hash":
            row["emitted_sha256"][1] = "0" * 64
        else:
            bad["guarded_calls_rule"]["checked_during_emission"] = True
        try:
            verify_results(bad, 0)
        except (ValidationError, ValueError):
            continue
        raise RuntimeError(kind)

    for suffix in ["export {render as unchecked}", "export {forward}", "export const cb = render",
                   "export function typed(v:string){return render(v)}"]:
        for root, text in zip(roots, [SOURCE, simple], strict=True):
            (root / "entry.mts").write_text(text + suffix)
        if compare(roots, 2)["changes"][0]["status"] != "UNSUPPORTED":
            raise RuntimeError(suffix)
    print("Checked private call domains, overridden trim, proxy and coercion effects, escaping callers and eight evidence mutations")
