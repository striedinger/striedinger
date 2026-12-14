from copy import deepcopy
from hashlib import sha256
import json
import subprocess

from jsonschema import ValidationError

from pr_gate import verify_results


SOURCE = """const trace: string[] = [];
function observe({ amount = 4, tag, ...rest }: Props) {
    return () => [amount, tag, rest, arguments[0]];
}
export function run(make: () => unknown, tag: unknown) {
    return observe({ tag, amount: make(), extra: trace.push("extra"), "2": tag });
}
export function other(tag: unknown) { return observe({ amount: undefined, tag }); }
export { trace };
"""
LOCAL = SOURCE.replace("({ amount = 4, tag, ...rest }: Props) {",
                       "(input: Props) { const { amount = 4, tag, ...rest } = input;")

DRIVER = """
import assert from "node:assert/strict";
import {run, other, trace} from "./out/helper.mjs";
const revoked = Proxy.revocable({}, {});
revoked.revoke();
const sentinel = {};
const descriptor = Object.getOwnPropertyDescriptor(Object.prototype, "amount");
Object.defineProperty(Object.prototype, "amount", {configurable:true,get(){throw sentinel}});
try {
  for (const x of [undefined, null, false, 0, -0, NaN, Infinity, -Infinity, 4n, "🎶", {}, Symbol(), revoked.proxy]) {
    trace.length = 0;
    const closure = run(() => {trace.push("make"); return x}, sentinel);
    const [amount, tag, rest, input] = closure();
    assert(Object.is(amount, x === undefined ? 4 : x));
    assert(Object.is(input.amount, x));
    assert(tag === sentinel && input.tag === sentinel && rest[2] === sentinel);
    assert.deepEqual(trace, ["make","extra"]);
    assert.deepEqual(Reflect.ownKeys(rest), ["2","extra"]);
    assert(rest.extra === 2 && rest !== input && closure()[2] === rest);
    assert(other(x)()[0] === 4);
    assert.throws(() => run(() => {throw sentinel}, x), e => e === sentinel);
    assert.deepEqual(trace, ["make","extra"]);
  }
} finally {
  if (descriptor) Object.defineProperty(Object.prototype, "amount", descriptor);
  else delete Object.prototype.amount;
}
"""


def tamper(report):
    for kind in ("rule", "count", "keys", "sites", "order", "extra", "digest", "canonical", "policy", "pattern"):
        bad = deepcopy(report)
        row = bad["changes"][0]
        proof = row["closed"]
        site = proof["sites"][0][0]
        if kind == "rule":
            bad["closed_binding_rule"]["checked_during_emission"] = True
        elif kind == "count":
            bad["coverage"]["closed_binding"] += 1
        elif kind == "keys":
            site["keys"].remove("amount")
        elif kind == "sites":
            proof["sites"][0].pop()
        elif kind == "order":
            site["keys"].reverse()
        elif kind == "extra":
            proof["rest"] = False
        elif kind == "digest":
            row["closed_sha256"] = "0"*64
        elif kind == "canonical":
            row["canonical_sha256"] = row["emitted_sha256"][1]
        elif kind == "policy":
            bad["evidence_kind"] = "runtime_data_props_equivalence"
        else:
            proof["patterns"][0][1] -= 1
        if kind in ("keys", "sites", "order", "extra", "pattern"):
            data = [row["runtime_path"], row["emitted_sha256"], proof]
            row["closed_sha256"] = sha256(json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        try:
            verify_results(bad, 0)
        except (ValidationError, ValueError):
            continue
        raise RuntimeError(f"Accepted changed binding evidence for {kind}")


def check_closed_bindings(cli, folder, emission):
    roots = []
    emitted = []
    for i, source in enumerate((SOURCE, LOCAL)):
        base = folder / "closed-binding" / str(i)
        root = base / "source"
        root.mkdir(parents=True)
        roots.append(root)
        (root / "helper.mts").write_text(source)
        config = base / "tsconfig.json"
        config.write_text(json.dumps({"files": ["source/helper.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        emitted.append((base / "out/helper.mjs").read_bytes())
        driver = base / "driver.mjs"
        driver.write_text(DRIVER)
        for engine in ("node", "bun"):
            subprocess.run([engine, driver], check=True, timeout=15)

    def compare(pair, expected, *flags):
        proc = subprocess.run([cli, "emission", "--runtime", *flags, *pair], timeout=60, capture_output=True)
        report = json.loads(proc.stdout)
        verify_results(report, proc.returncode)
        if proc.returncode != expected:
            raise RuntimeError((proc.returncode, report["coverage"]))
        return report

    for side, pair in enumerate([roots, roots[::-1]]):
        report = compare(pair, 0)
        row, = report["changes"]
        proof = row["closed"]
        if (report["evidence_kind"] != "runtime_closed_binding" or proof["parameter_side"] != side
                or report.get("assume_data_props") or proof["properties"] != ["amount", "tag"]
                or proof["defaults"] != 1 or not proof["rest"]):
            raise RuntimeError(row)
        for index, raw in enumerate(emitted[::1-2*side]):
            sites = proof["sites"][index]
            if (row["emitted_sha256"][index] != sha256(raw).hexdigest() or len(sites) != 2
                    or any(not raw[slice(*s["call"])].startswith(b"observe({") for s in sites)):
                raise RuntimeError(proof)
        tamper(report)
    for root, src in zip(roots, [SOURCE, LOCAL], strict=True):
        (root / "helper.mts").write_text(src + "export {observe};")
    report = compare(roots, 2)
    if report["data_props_obligations"][0]["binding"]["export"] != "observe":
        raise RuntimeError("Missing contract for separately exported declaration")
    if compare(roots, 0, "--assume-data-props")["changes"][0]["method"] != "data_props_equivalence":
        raise RuntimeError("Incorrect public contract")
    print("Checked private binding moves, own keys, closures, abrupt arguments, exports and ten evidence mutations on Node and Bun")
