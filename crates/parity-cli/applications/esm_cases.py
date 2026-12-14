from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from jsonschema import ValidationError
from pr_gate import verify_results


BEFORE = """import "./early.mjs";
import inc, { value as x } from "./state.mjs";
import * as ns from "./state.mjs";
export { x as live };"""

AFTER = """import {} from "./early.mjs";
import { default as inc } from "./state.mjs";
import { value as x } from "./state.mjs";
export { value as live } from "./state.mjs";
import * as ns from "./state.mjs";"""

BODY = """
await Promise.resolve();
inc();
export function snapshot() { return [x, ns.value, ns.default === inc]; }
"""

STATE = """import { live } from "./entry.mjs";
try { globalThis.trace.push(typeof live); }
catch (error) { globalThis.trace.push(error.name); }
export let value = 7;
export default function inc() { ++value; }
"""

DRIVER = """globalThis.trace = [];
const entry = await import("./out/entry.mjs");
const state = await import("./out/state.mjs");
const first = [entry.live, ...entry.snapshot()];
state.default();
console.log(JSON.stringify([globalThis.trace, first, entry.live, ...entry.snapshot()]));
"""


def check_esm_links(cli, folder, emission):
    def build(label, prefix):
        base = folder / "esm" / label
        root = base / "source"
        root.mkdir(parents=True)
        for name, source in (("early", 'globalThis.trace.push("early");'), ("state", STATE),
                             ("entry", prefix + BODY)):
            (root / (name + ".mts")).write_text(source)
        config = base / "config.json"
        config.write_text(json.dumps({"include": ["source/*.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "-p", config], check=True, timeout=60)
        driver = base / "check.mjs"
        driver.write_text(DRIVER)
        trace = ["early", "ReferenceError"]
        if label == "reordered":
            trace.reverse()
        for engine in ("node", "bun"):
            observed = json.loads(subprocess.check_output([engine, driver], timeout=20))
            if observed != [trace, [8, 8, 8, True], 9, 9, 9, True]:
                raise RuntimeError((label, engine, observed))
        return root

    def compare(a, b, code):
        proc = subprocess.run([cli, "emission", "--runtime", a, b], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        verify_results(report, proc.returncode)
        if code != proc.returncode:
            raise RuntimeError(report)
        return report

    before = build("before", BEFORE)
    after = build("after", AFTER)
    reordered = build("reordered", AFTER[AFTER.index("\n")+1:] + '\nimport "./early.mjs";')
    for a, b in ((before, after), (after, before)):
        report = compare(a, b, 0)
        row, = report["changes"]
        links = row["links"]
        emitted = [(root.parent / "out/entry.mjs").read_bytes() for root in (a, b)]
        if (row["emitted_sha256"] != [sha256(code).hexdigest() for code in emitted]
                or report["evidence_kind"] != "runtime_esm_links"
                or links["requests"] != ["./early.mjs", "./state.mjs"]
                or links["indirect"] != [{"request": 1, "imported": "value", "exported": "live"}]
                or links["ranges"] != [[0, code.index(b"\nawait")] for code in emitted]
                or [i["imported"] for i in links["imports"]] != ["default", "value", None]):
            raise RuntimeError(report)
        verify_mutations(report)
    blocked = compare(before, reordered, 2)
    if "esm_rule" in blocked or blocked["coverage"]["unresolved"] != 1:
        raise RuntimeError(blocked)


def verify_mutations(report):
    for path, value in (
            (("coverage", "esm_links"), 2),
            (("esm_rule", "checked_during_emission"), True),
            (("esm_rule", "sha256"), "0" * 64),
            (("changes", 0, "links", "ranges", 0), [1, 1]),
            (("changes", 0, "links", "indirect", 0, "request"), 2),
            (("changes", 0, "links", "imports", 1, "local"), "inc"),
            (("changes", 0, "canonical_sha256"), "0" * 64)):
        changed = deepcopy(report)
        obj = changed
        for key in path[:-1]:
            obj = obj[key]
        obj[path[-1]] = value
        try:
            verify_results(changed, 0)
        except (ValueError, ValidationError):
            continue
        raise RuntimeError(path)
